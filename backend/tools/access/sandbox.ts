import { cli, session } from "./adapters";
import { metadata } from "./metadata";
import { Failure, client, reads, type Binding, type Channel } from "./sdk";

// Offline fixtures only. No token, network or filesystem configuration is accepted.
function fixture(channel: Channel): Binding {
  const data = new Map<string, unknown>([
    [reads.identity[1], { user: { id: 7 }, tenant: { id: 19 } }],
    [reads.capabilities[1], { dynamic_forms: true, docx_template: true, form_workflow_conditions: true, erp_integration: false }],
    [reads.types[1], [{ id: 1, code: "TRAVEL", name: "Công tác", release_version: 1, creation_mode: "FORM_ONLY" }]],
  ]);
  const expiresAt = Date.now() + 300000;
  return { tenant: 19, actor: 7, current: () => ({ tenant: 19, subject: 7, issuer: "sandbox", audience: "eoffice-sandbox",
    kind: "human", channel, scopes: Object.values(reads).map(r => r[2]), expiresAt, revoked: false }),
    get: async path => Response.json({ success: true, data: data.get(path) }),
    audit: event => { process.stderr.write(JSON.stringify(event) + "\n"); } };
}
async function main(args: string[]) {
  const command = (["export", "validate", "plan"] as const).find(k =>
    JSON.stringify(args) === JSON.stringify(["--profile", "sandbox", "apps", k, "--json"]));
  if (command) {
    try {
      let input = "";
      if (command !== "export") {
        process.stdin.setEncoding("utf8");
        for await (const chunk of process.stdin) {
          input += chunk;
          if (Buffer.byteLength(input) > 1048576) throw new Failure("INVALID_INPUT");
        }
      }
      process.stdout.write(JSON.stringify({ sandbox: true, ok: true, data: metadata(command, input) }) + "\n");
    } catch (error) {
      const code = error instanceof Failure ? error.code : "INVALID_INPUT";
      process.exitCode = code === "DENIED" ? 4 : code === "CONFLICT" ? 5 : 2;
      process.stdout.write(JSON.stringify({ sandbox: true, ok: false, error: { code } }) + "\n");
    }
    return;
  }
  if (JSON.stringify(args) !== JSON.stringify(["--profile", "sandbox", "stdio"])) {
    const { status, body } = await cli(client(fixture("cli"), "cli"), args);
    process.exitCode = status;
    process.stdout.write(JSON.stringify({ sandbox: true, ...body }) + "\n");
    return;
  }
  const receive = session(client(fixture("mcp"), "mcp"));
  let line = "";
  process.stdin.setEncoding("utf8");
  for await (const chunk of process.stdin) {
    const lines = (line + chunk).split("\n");
    line = lines.pop()!;
    if (Buffer.byteLength(line) > 8192) { process.exitCode = 2; return; }
    for (const item of lines) {
      const result = await receive(item);
      if (result) process.stdout.write(JSON.stringify(result) + "\n");
    }
  }
}
void main(process.argv.slice(2)).catch(() => { process.exitCode = 1; });
