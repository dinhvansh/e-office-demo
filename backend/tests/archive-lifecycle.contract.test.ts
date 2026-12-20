import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
const root=path.resolve(__dirname,"..",".."); const read=(p:string)=>fs.readFileSync(path.join(root,p),"utf8");
test("archive lifecycle preserves history, excludes operational queries, and restores the safe terminal status",()=>{
 const docs=read("src/modules/documents/documents.service.ts"), lifecycle=read("src/modules/documents/documentLifecycle.service.ts"), requests=read("src/modules/signRequests/signRequests.service.ts"), repo=read("src/modules/documents/documents.repository.ts"), signs=read("src/modules/signRequests/signRequests.repository.ts"), approvals=read("src/modules/approvals/approvals.repository.ts"), routes=read("src/modules/archive/archive.routes.ts"), archivePage=read("../frontend/app/(dashboard)/archive/page.tsx"), archiveWorkspace=read("../frontend/features/archive/pages/ArchiveWorkspace.tsx"), archiveRows=read("../frontend/features/archive/components/ArchiveRows.tsx"), archiveHook=read("../frontend/features/archive/hooks/useArchive.ts"), flowPage=read("../frontend/app/(dashboard)/documents/[id]/flow/page.tsx");
 assert.match(docs,/hasLifecycleHistory/); assert.match(docs,/getDocumentDeleteDisposition/); assert.match(docs,/documentLifecycleService\.archive/);
 assert.match(lifecycle,/status: "archived"/); assert.match(lifecycle,/DOCUMENT_ARCHIVED/); assert.match(lifecycle,/previous_status === "completed"/); assert.match(lifecycle,/DOCUMENT_DISPOSED/); assert.match(lifecycle,/DOCUMENT_RESTORED/);
 assert.match(lifecycle,/activeRunCount/); assert.match(lifecycle,/canArchiveDocumentStatus/); assert.doesNotMatch(lifecycle,/workflow_instances\.updateMany/);
 assert.match(requests,/documentsService\.deleteDocument\(document\.id, tenantId, userId\)/);
 assert.match(repo,/status: \{ not: 'archived' \}/); assert.match(signs,/status: \{ not: "archived" \}/); assert.match(approvals,/status: 'pending_approval'/);
 assert.match(routes,/requirePermission\("archive", "view"\)/); assert.match(routes,/requirePermission\("archive", "restore"\)/); assert.match(routes,/requirePermission\("archive", "delete_permanently"\)/);
 assert.match(routes,/\/documents\/:id\/permanent/); assert.match(routes,/archiveService\.permanentlyDelete/);
 assert.match(routes,/\/documents\/:id\/flow/); assert.match(routes,/\/documents\/:id\/view-signed/); assert.match(routes,/archiveService\.get\(req\.auth!\.tenantId, id\)/);
 assert.match(archivePage,/ArchiveWorkspace/); assert.match(archiveRows,/router\.push\(href\)/); assert.match(archiveRows,/const href = "\/documents\/" \+ item\.id \+ "\/flow"/); assert.match(archiveRows,/RowTitleLink/); assert.match(archiveHook,/user\?\.role === "super_admin"/); assert.match(archiveRows,/archive\.delete\.action/);
 assert.match(flowPage,/\/archive\/documents\/\$\{documentId\}\/flow/); assert.match(flowPage,/const isArchived = normalizedStatus === 'archived'/); assert.match(flowPage,/!isArchived && document\.sign_request_id/);
});
