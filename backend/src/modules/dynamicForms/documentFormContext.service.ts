import { prisma } from "../../config/prisma";

function maskPath(source: unknown, key: string) {
  if (!source || typeof source !== "object" || Array.isArray(source)) return;
  const parts = key.replace(/\[\]/g, "").split(".");
  const visit = (value: unknown, index: number): void => {
    if (Array.isArray(value)) { value.forEach((item) => visit(item, index)); return; }
    if (!value || typeof value !== "object") return;
    const record = value as Record<string, unknown>; const part = parts[index];
    if (!(part in record)) return;
    if (index === parts.length - 1) record[part] = "••••••";
    else visit(record[part], index + 1);
  };
  visit(source, 0);
}

export const documentFormContextService = {
  async get(tenantId: number, documentId: number) {
    const instance = await prisma.form_instances.findFirst({ where: { tenant_id: tenantId, document_id: documentId }, include: { release: { select: { version_no: true, release_hash: true } }, form_schema_version: { select: { version_no: true, compiled_schema_json: true } } } });
    if (!instance) return null;
    const [runs, resolution] = await Promise.all([
      prisma.document_generation_runs.findMany({ where: { tenant_id: tenantId, form_instance_id: instance.id }, orderBy: { created_at: "desc" }, select: { id: true, purpose: true, status: true, input_canonical_hash: true, output_pdf_sha256: true, output_size: true, output_page_count: true, watermark_applied: true, attempt_count: true, last_error_code: true, last_error_message_sanitized: true, created_at: true, completed_at: true, expires_at: true } }),
      prisma.form_workflow_plan_resolutions.findUnique({ where: { tenant_id_form_instance_id: { tenant_id: tenantId, form_instance_id: instance.id } }, select: { id: true, plan_hash: true, canonical_data_hash: true, resolved_plan_hash: true, result_summary_json: true, evidence_json: true, engine_version: true, resolved_at: true } }),
    ]);
    const canonical = structuredClone(instance.canonical_data_json) as unknown;
    const schema = instance.form_schema_version.compiled_schema_json as { field_catalog?: Array<{ key: string; sensitive?: boolean }> } | null;
    for (const field of schema?.field_catalog ?? []) if (field.sensitive) {
      if (canonical && typeof canonical === "object" && !Array.isArray(canonical)) {
        for (const zone of ["user_input", "computed", "references"] as const) maskPath((canonical as Record<string, unknown>)[zone], field.key);
      }
    }
    return { form_instance: { id: instance.id, revision_no: instance.revision_no, status: instance.status, data_hash: instance.data_hash, materialized_at: instance.materialized_at, release_version: instance.release.version_no, release_hash: instance.release.release_hash, schema_version: instance.form_schema_version.version_no }, canonical_data: canonical, generation_runs: runs, workflow_plan_resolution: resolution };
  },
};
