import { prisma } from "../../config/prisma";
import { asyncHandler } from "../../core/utils/asyncHandler";
import { authorizeAdmin, changeLibrary, denied, environment, invalid, readLibrary } from "./library";
import { rehearse } from "./providers";

export const admin = asyncHandler(async (req, res) => {
  if (req.auth?.credential !== "session") throw denied();
  const { tenantId, userId } = req.auth;
  const scope = { tenantId, userId };
  const env = environment.safeParse(req.params.environment);
  if (!env.success || Object.keys(req.query).length) throw invalid();
  const state = await prisma.$transaction(async tx => {
    await authorizeAdmin(tx, scope);
    const result = req.method === "PUT" ? await changeLibrary(tx, scope, env.data, String(req.params.id), req.body)
      : await readLibrary(tx, tenantId, env.data);
    const day = new Date();
    day.setUTCHours(0, 0, 0, 0);
    const used = await tx.platform_app_events.count({ where: { tenant_id: tenantId, environment: env.data,
      kind: "ai_checked", created_at: { gte: day } } });
    return { ...result, used };
  });
  if (req.method === "POST") {
    const profile = state.policy.profiles.find(p => p.id === req.params.id);
    if (!profile || Object.keys(req.body ?? {}).length) throw invalid();
    res.set("Cache-Control", "no-store").json({ success: true, data: await rehearse(profile) });
    return;
  }
  res.set("Cache-Control", "no-store").json({ success: true, data: state });
});
