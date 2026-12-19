import { browserProof } from "../tools/access/delegation";
import { remoteBoundary } from "../tools/access/remoteBoundary";
import { createHash, randomUUID } from "node:crypto";
import { rehearsal } from "../tools/access/draft";
import type { Actor, State } from "../src/modules/applications/lifecycle";
import assert from "node:assert/strict";
import test from "node:test";
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { cli, session } from "../tools/access/adapters";
import { metadata } from "../tools/access/metadata";
import { client, reads, type Audit, type Binding, type Grant } from "../tools/access/sdk";

function setup(channel: Grant["channel"] = "cli") {
  const events: Audit[] = [], paths: string[] = [];
  const grant: Grant = { issuer: "sandbox", audience: "eoffice-sandbox", tenant: 8, subject: 12,
    scopes: Object.values(reads).map(r => r[2]), revoked: false, kind: "human", channel, expiresAt: Date.now() + 60000 };
  const binding: Binding = { tenant: 8, actor: 12, current: () => grant, audit: e => events.push(e),
    get: async path => {
      paths.push(path);
      return Response.json({ success: true, data: path === "/auth/me" ? { user: { id: 12, email: "PRIVATE" }, tenant: { id: 8 } } :
        path === reads.types[1] ? [] : { dynamic_forms: true, erp_integration: false, docx_template: true, form_workflow_conditions: true, secret: "PRIVATE" } });
    } };
  return { grant, events, paths, binding, api: client(binding, channel) };
}

test("SDK paths and channel names match reviewed registry reads only", () => {
  const spec = JSON.parse(readFileSync(resolve("../docs/architecture/platform-access/capabilities.v1.json"), "utf8"));
  assert.deepEqual(spec.operations.filter(o => o.effect === "read").map(o =>
    [o.operationId, o.path, o.proposedScope, o.channels.cli, o.channels.mcp]), Object.values(reads));
});
test("grant checks occur before dispatch and again after the response", async () => {
  for (const patch of [{ issuer: "outside" }, { audience: "other" }, { subject: 9 }, { tenant: 2 }, { kind: "service" },
    { scopes: [] }, { expiresAt: Date.now() }, { revoked: true }, { channel: "mcp" }]) {
    const { grant, api, paths } = setup();
    Object.assign(grant, patch);
    await assert.rejects(api.read("types"), /DENIED/);
    assert.equal(paths.length, 0);
  }
  const { grant, api, binding, events } = setup();
  const get = binding.get;
  binding.get = async (...args) => {
    const result = await get(...args);
    if (args[0] === reads.types[1]) grant.revoked = true;
    return result;
  };
  await assert.rejects(api.read("types"), /DENIED/);
  assert.equal(events.at(-1)?.outcome, "DENIED");
});
test("CLI rejects profile fallback and unknown writes, redacts and never retries errors", async () => {
  const { api, binding, paths, events } = setup();
  for (const args of [["whoami"], ["--profile", "prod", "whoami", "--json"], ["--profile", "sandbox", "requests", "create-draft", "--json"]])
    assert.equal((await cli(api, args)).status, 2);
  assert.equal(paths.length, 0);
  const args = ["--profile", "sandbox", "whoami", "--json"];
  assert.doesNotMatch(JSON.stringify([await cli(api, args), events]), /PRIVATE/);
  for (const [status, exit] of [[401, 3], [403, 4], [404, 4], [409, 5], [500, 6], [200, 1]]) {
    let calls = 0;
    binding.get = async () => { calls++; return new Response("PRIVATE".repeat(20000), { status }); };
    const result = await cli(api, args);
    assert.equal(result.status, exit);
    assert.doesNotMatch(JSON.stringify(result), /PRIVATE/);
    assert.equal(calls, 1);
  }
});
const rpc = (method: string, params = {}) => JSON.stringify({ jsonrpc: "2.0", id: method.startsWith("notifications/") ? undefined : 1, method, params });
const start = [rpc("initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "fixture", version: "1" } }),
  rpc("notifications/initialized"), rpc("tools/list")];
test("AT38 revocation after discovery and injected tool arguments fail closed", async () => {
  const { api, paths, grant } = setup("mcp");
  const receive = session(api);
  assert.match(JSON.stringify(await receive(start[2])), /Initialize first/);
  for (const line of start.slice(0, 2)) await receive(line);
  const catalog = JSON.stringify(await receive(start[2]));
  assert.match(catalog, /eoffice_request_types_list/);
  assert.doesNotMatch(catalog, /whoami|PRIVATE/);
  const count = paths.length;
  const name = reads.types[4];
  for (const input of [{ name, arguments: { tenant: 9 } }, { name: "eoffice_sign" }, { name: "whoami" }, { name, url: "PRIVATE" }])
    assert.match(JSON.stringify(await receive(rpc("tools/call", input))), /-32602/);
  grant.revoked = true;
  assert.match(JSON.stringify(await receive(rpc("tools/call", { name }))), /DENIED/);
  assert.equal(paths.length, count);
  assert.match(JSON.stringify(await receive("x".repeat(8193))), /-32600/);
});
test("metadata plan uses Core, refuses stale versions, wrong environments and unbound dependencies", () => {
  const pkg = metadata("export");
  assert.ok("manifest" in pkg);
  const encode = (patch = {}) => JSON.stringify({ ...pkg, ...patch });
  const result = metadata("plan", encode({ manifest: { ...pkg.manifest, name: "Công tác mới" } }));
  assert.ok("changes" in result && Array.isArray(result.changes) && result.changes.some(change => change.path === "name"));
  for (const patch of [{ baseHash: "0".repeat(64) }, { environment: "PROD" }, { password: "PRIVATE" },
    { manifest: { ...pkg.manifest, workflowRef: "release:5" } }]) assert.throws(() => metadata("plan", encode(patch)));
  const base = { ...pkg.manifest, code: "EQUIPMENT" };
  const info = metadata("validate", JSON.stringify(base));
  assert.ok("candidateHash" in info);
  const pair = { format: "eoffice-local/v1", environment: "DEV", base, baseHash: info.candidateHash,
    manifest: { ...base, name: "Thiết bị" } };
  assert.match(JSON.stringify(metadata("plan", JSON.stringify(pair))), /"path":"name"/);
  assert.throws(() => metadata("plan", JSON.stringify({ ...pair, base: pkg.manifest })), /CONFLICT/);
  assert.deepEqual(metadata("export"), pkg);
});
test("real child processes keep JSONL stdout separate from audit and support offline roundtrip", () => {
  const run = (args: string[], input = "") => spawnSync(process.execPath, [resolve(__dirname, "../tools/access/sandbox.js"), "--profile", "sandbox", ...args],
    { input, timeout: 10000, encoding: "utf8", windowsHide: true });
  const child = run(["stdio"], [...start, rpc("tools/call", { name: reads.types[4] })].join("\n") + "\n");
  assert.equal(child.status, 0);
  const lines = child.stdout.trim().split("\n").map(line => JSON.parse(line));
  assert.equal(lines.length, 3);
  assert.equal(lines[1].result.tools.length, 2);
  assert.match(lines[2].result.content[0].text, /TRAVEL/);
  assert.match(child.stderr, /requestId/);
  const pkg = JSON.parse(run(["apps", "export", "--json"]).stdout).data;
  const plan = run(["apps", "plan", "--json"], JSON.stringify(pkg));
  assert.equal(plan.status, 0);
  assert.deepEqual(JSON.parse(plan.stdout).data.changes, []);
});

test("EX15 TEST draft rehearsal binds consent, version, actor and one-effect retries", () => {
  const pkg = metadata("export");
  assert.ok("manifest" in pkg);
  const actor: Actor = { userId: 3, role: "BUILDER" };
  const state: State = { scope: { appId: randomUUID(), tenantId: 8, environment: "TEST", code: "TRAVEL" },
    ownerId: 2, revision: 0, active: null, draft: null };
  const run = rehearsal(state, () => actor);
  const input = { operation: "draft", operationId: randomUUID(), version: 0, manifest: pkg.manifest };
  const preview = run.preview(input);
  assert.throws(() => run.apply(input), /DENIED/);
  assert.throws(() => run.confirm(input, "changed"), /CONFLICT/);
  run.confirm(input, preview.digest);
  actor.userId = 5;
  assert.throws(() => run.apply(input), /DENIED/);
  actor.userId = 3;
  const receipt = run.apply(input);
  assert.equal(receipt.version, 1);
  assert.deepEqual(run.apply(input), receipt);
  assert.throws(() => run.apply({ ...input, version: 1 }), /CONFLICT/);
  assert.throws(() => run.preview({ ...input, operationId: randomUUID() }), /Reload/);
  assert.throws(() => run.preview({ ...input, version: 1, operation: "publish" }));
  assert.throws(() => run.preview({ ...input, version: 1, manifest: { ...pkg.manifest, workflowRef: "release:2" } }));
  state.scope.environment = "PROD";
  assert.throws(() => rehearsal(state, () => actor).preview(input), /DENIED/);
  actor.role = "USER";
  assert.throws(() => run.apply(input));
  assert.equal(state.draft, null);
});

test("browser proof binds S256, redirect, state, expiry and a single exchange", () => {
  const redirect = "http://127.0.0.1:49152/callback";
  const { request, consume } = browserProof(redirect, 100);
  const url = new URL(redirect + "?state=" + request.state + "&code=fixture");
  assert.throws(() => consume(new URL(url.href.replace("49152", "49153")), 200));
  assert.throws(() => consume(new URL(url.href.replace(request.state, "other")), 200));
  assert.throws(() => consume(new URL(url.href + "&code=other"), 200));
  assert.throws(() => consume(url, 120100));
  const exchange = consume(url, 200);
  assert.equal(createHash("sha256").update(exchange.code_verifier).digest("base64url"), request.code_challenge);
  assert.equal(request.code_challenge_method, "S256");
  assert.throws(() => consume(url, 201));
  assert.throws(() => browserProof("https://example.test/callback"));
});
test("remote boundary rejects wrong origin, tenant, invalid audience and revoked access per call", async () => {
  const resource = "https://eoffice.invalid/mcp", origin = "https://console.invalid";
  const first = setup("mcp"), other = setup("mcp");
  other.binding.tenant = other.grant.tenant = 21;
  let verified: Binding | null = null;
  const receive = remoteBoundary(async (_req, aud, issuer) => {
    assert.equal(aud, resource);
    assert.equal(issuer, "https://issuer.invalid");
    return verified;
  });
  const post = (body: string, target = resource, from = origin) => receive(new Request(target,
    { method: "POST", headers: { origin: from, "content-type": "application/json" }, body }));
  const challenge = await post(start[0]);
  assert.equal(challenge.status, 401);
  assert.match(challenge.headers.get("www-authenticate")!, /oauth-protected-resource/);
  assert.equal((await post(start[0], resource, "https://other.invalid")).status, 403);
  assert.equal((await post(start[0], resource.replace("https:", "http:"))).status, 403);
  assert.equal((await post("x".repeat(8193))).status, 413);
  verified = first.binding;
  first.grant.audience = "wrong";
  assert.equal((await post(start[0])).status, 403);
  first.grant.audience = "eoffice-sandbox";
  assert.equal((await post(start[0])).status, 200);
  assert.equal((await post(start[1])).status, 202);
  assert.match(await (await post(start[2])).text(), /eoffice_capabilities_list/);
  verified = other.binding;
  assert.equal((await post(start[2])).status, 403);
  verified = first.binding;
  first.grant.revoked = true;
  assert.equal((await post(rpc("tools/call", { name: reads.types[4] }))).status, 403);
  assert.equal(other.paths.length, 0);
});
