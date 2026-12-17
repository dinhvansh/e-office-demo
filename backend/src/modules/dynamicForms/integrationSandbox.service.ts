import { prisma } from "../../config/prisma";
import { ApiError } from "../../core/errors/api-error";
import { dynamicFormAuditService } from "./dynamicFormAudit.service";
import { approvedDestination, approvedHeaders } from "./integrationDestination";

export async function testSandbox(tenantId: number, connectionId: number, actorId: number) {
  const row = await prisma.integration_connections.findFirst({
    where: { id: connectionId, tenant_id: tenantId, status: "ACTIVE" },
    select: { base_url: true, credential_reference: true },
  });
  if (!row?.base_url) throw ApiError.notFound("Sandbox unavailable", "INTEGRATION_SANDBOX_UNAVAILABLE");
  const destination = { tenantId, connectionId, baseUrl: row.base_url, credentialReference: row.credential_reference };
  const binding = approvedDestination(destination);
  if (!binding.sandbox) throw ApiError.forbidden("Sandbox unavailable", "INTEGRATION_SANDBOX_UNAVAILABLE");
  const headers = approvedHeaders(destination);
  let reachable = false;
  try {
    // Operator-approved origin only. Never use the configured business paths or a caller-supplied payload.
    const response = await fetch(new URL("/health", binding.origin), {
      method: "HEAD", headers, redirect: "error", signal: AbortSignal.timeout(5000),
    });
    reachable = response.ok;
  } catch {
    // Do not retain remote messages or URLs.
  }
  await dynamicFormAuditService.record(prisma, {
    tenantId, actorId, aggregateType: "integration_connection", aggregateId: connectionId,
    event: "erp.sandbox_tested", metadata: { reachable },
  });
  return { reachable };
}
