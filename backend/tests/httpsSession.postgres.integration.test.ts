import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import http from "node:http";
import https from "node:https";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test, { type TestContext } from "node:test";
import bcrypt from "bcryptjs";
import { app } from "../src/app";
import { env } from "../src/config/env";
import { prisma } from "../src/config/prisma";
import { redis } from "../src/config/redis";

async function listen(t: TestContext, server: http.Server | https.Server) {
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => { server.closeAllConnections(); server.close(); });
  const address = server.address();
  assert.ok(address && typeof address !== "string");
  return address.port;
}

test("HTTPS proxy and database-backed session lifecycle", {
  skip: process.env.RUN_HTTPS_SESSION_TEST !== "1", timeout: 30000,
}, async t => {
  assert.equal(env.NODE_ENV, "test");
  const [db] = await prisma.$queryRaw<{ db: string; ns: string }[]>
    `SELECT current_database() AS db, current_schema() AS ns`;
  assert.deepEqual(db, { db: "eoffice_test", ns: "tls29_ci" });
  const folder = mkdtempSync(join(tmpdir(), "eo-tls-"));
  const previous = env.AUTH_COOKIE_SECURE;
  env.AUTH_COOKIE_SECURE = "true";
  t.after(async () => {
    env.AUTH_COOKIE_SECURE = previous;
    rmSync(folder, { recursive: true, force: true });
    redis.disconnect();
    await prisma.$disconnect();
  });
  execFileSync("openssl", ["req", "-x509", "-newkey", "rsa:2048", "-nodes", "-days", "1",
    "-subj", "/CN=localhost", "-addext", "subjectAltName=DNS:localhost",
    "-keyout", "test.key", "-out", "test.crt"], { cwd: folder, stdio: "ignore" });
  const cert = readFileSync(join(folder, "test.crt"));
  const apiPort = await listen(t, http.createServer(app));
  const tlsPort = await listen(t, https.createServer({
    key: readFileSync(join(folder, "test.key")), cert, minVersion: "TLSv1.2",
  }, (req, res) => {
    const upstream = http.request({
      host: "127.0.0.1", port: apiPort, method: req.method, path: req.url,
      headers: { ...req.headers, "x-forwarded-proto": "https", "x-forwarded-for": "127.0.0.1" },
    }, reply => { res.writeHead(reply.statusCode!, reply.headers); reply.pipe(res); });
    upstream.on("error", () => { res.writeHead(502); res.end(); });
    req.pipe(upstream);
  }));
  const origin = "https://localhost:" + tlsPort;
  const plainPort = await listen(t, http.createServer((req, res) => {
    if (req.method !== "GET") { res.writeHead(403); res.end(); return; }
    res.writeHead(308, { Location: origin + req.url }); res.end();
  }));
  const path = "/api/v1/auth/";
  const redirect = await fetch("http://127.0.0.1:" + plainPort + path + "me", { redirect: "manual" });
  assert.equal(redirect.status, 308);
  assert.equal(redirect.headers.get("location"), origin + path + "me");
  const blocked = await fetch("http://127.0.0.1:" + plainPort + path + "login", { method: "POST" });
  assert.equal(blocked.status, 403);
  assert.equal(blocked.headers.get("set-cookie"), null);

  function call(action: string, headers: Record<string, string> = {}, body?: object, servername = "localhost") {
    return new Promise<{ status: number; headers: http.IncomingHttpHeaders; text: string }>((resolve, reject) => {
      const req = https.request({ host: "127.0.0.1", servername, port: tlsPort, ca: cert,
        rejectUnauthorized: true, agent: false, path: path + action, method: body ? "POST" : "GET",
        headers: { ...headers, "content-type": "application/json" } }, res => {
        let text = "";
        res.setEncoding("utf8");
        res.on("data", chunk => { text += chunk; });
        res.on("end", () => resolve({ status: res.statusCode!, headers: res.headers, text }));
      });
      req.on("error", reject);
      req.end(body ? JSON.stringify(body) : undefined);
    });
  }
  await assert.rejects(call("me", {}, undefined, "wrong.example.test"), { code: "ERR_TLS_CERT_ALTNAME_INVALID" });
  const tenant = await prisma.tenants.create({ data: { name: randomUUID(), status: "active" } });
  const email = randomUUID() + "@example.test";
  const password = randomUUID();
  const user = await prisma.users.create({ data: {
    email, password_hash: await bcrypt.hash(password, 4), tenant_id: tenant.id, status: "active", role: "user",
  } });
  try {
    const cookie = (response: Awaited<ReturnType<typeof call>>) => {
      assert.equal(response.status, 200);
      assert.equal(response.headers["cache-control"], "no-store");
      assert.match(response.headers["strict-transport-security"] ?? "", /max-age=31536000/);
      const parts = response.headers["set-cookie"]?.[0]?.split("; ") ?? [];
      for (const item of ["HttpOnly", "Secure", "SameSite=lax", "Path=/api/v1/auth"]) {
        assert.ok(parts.includes(item), "missing cookie attribute " + item);
      }
      assert.ok(!parts.some(part => part.startsWith("Domain=")));
      assert.ok(parts[0].startsWith(env.AUTH_COOKIE_NAME + "="));
      return parts[0];
    };
    const login = await call("login", {}, { email, password });
    const first = cookie(login);
    assert.ok(!login.text.includes(first.split("=")[1]));
    const access = JSON.parse(login.text).data.tokens.accessToken;
    const me = await call("me", { Authorization: "Bearer " + access });
    assert.equal(me.status, 200);
    assert.equal(JSON.parse(me.text).data.tenant.id, tenant.id);
    const refreshed = await call("refresh", { Cookie: first }, {});
    const second = cookie(refreshed);
    assert.ok(first !== second && !refreshed.text.includes(second.split("=")[1]));
    const logout = await call("logout", { Cookie: second }, {});
    assert.ok(cookie(logout) === env.AUTH_COOKIE_NAME + "=");
    assert.ok(logout.headers["set-cookie"]?.[0].includes("Expires=Thu, 01 Jan 1970"));
    assert.equal((await call("refresh", { Cookie: second }, {})).status, 401);
  } finally {
    await prisma.refresh_sessions.deleteMany({ where: { tenant_id: tenant.id, user_id: user.id } });
    await prisma.users.deleteMany({ where: { tenant_id: tenant.id, id: user.id } });
    await prisma.tenants.delete({ where: { id: tenant.id } });
  }
});
