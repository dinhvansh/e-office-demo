import { prisma } from "../../config/prisma";
import { asyncHandler } from "../../core/utils/asyncHandler";
import { authorizeAdmin, changeLibrary, denied, environment, invalid, readLibrary } from "./library";
import { canConnect, destinations, externalEnabled, readKeys } from "./providerSecrets";
import { liveInput, meter, runLive } from "./live";
import { discover, recentCalls } from "./providerAdmin";
import { rehearse } from "./providers";

export const admin = asyncHandler(async (req, res) => {
  if (req.auth?.credential !== "session") throw denied();
  const { tenantId, userId } = req.auth;
  const scope = { tenantId, userId };
  const env = environment.safeParse(req.params.environment);
  if (!env.success || Object.keys(req.query).length) throw invalid();
  if (req.method === "POST" && req.params.id === "models") {
    const data = await discover(scope, req.body);
    res.set("Cache-Control", "no-store").json({ success: true, data });
    return;
  }
  if (req.method === "POST" && req.body?.live === true) {
    const { live, ...rest } = req.body;
    const parsed = liveInput.safeParse(rest);
    if (!live || !parsed.success || parsed.data.profile !== req.params.id || parsed.data.scenario !== "PURCHASE") throw invalid();
    const data = await runLive({ ...scope, env: env.data }, parsed.data);
    res.set("Cache-Control", "no-store").json({ success: true, data });
    return;
  }
  const state = await prisma.$transaction(async tx => {
    await authorizeAdmin(tx, scope);
    const result = req.method === "PUT" ? await changeLibrary(tx, scope, env.data, String(req.params.id), req.body)
      : await readLibrary(tx, tenantId, env.data);
    const day = new Date();
    day.setUTCHours(0, 0, 0, 0);
    const used = await tx.platform_app_events.count({ where: { tenant_id: tenantId, environment: env.data,
      kind: "ai_checked", created_at: { gte: day } } });
    const credentials = await readKeys(tx, tenantId, env.data);
    return { ...result, used, history: await recentCalls(tx, tenantId, env.data), connections: { enabled: externalEnabled(), origins: destinations(), allowed: destinations().filter(canConnect),
      vault: !!process.env.AI_KEY_DIRECTORY, configured: credentials.map(k => k.id), usage: await meter(tx, tenantId, env.data) } };
  });
  if (req.method === "POST") {
    const profile = state.policy.profiles.find(p => p.id === req.params.id);
    if (!profile || Object.keys(req.body ?? {}).length) throw invalid();
    res.set("Cache-Control", "no-store").json({ success: true, data: await rehearse(profile) });
    return;
  }
  res.set("Cache-Control", "no-store").json({ success: true, data: state });
});
