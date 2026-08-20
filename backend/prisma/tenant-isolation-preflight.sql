-- Read-only preflight for tenant-aware foreign keys. Every mismatch count must be zero
-- before adding or validating composite (resource_id, tenant_id) constraints.
SELECT 'documents.owner' AS relation, count(*) AS mismatches
FROM documents d JOIN users u ON u.id = d.owner_id
WHERE u.tenant_id <> d.tenant_id
UNION ALL
SELECT 'documents.document_type', count(*)
FROM documents d JOIN document_types t ON t.id = d.document_type_id
WHERE t.tenant_id <> d.tenant_id
UNION ALL
SELECT 'documents.department', count(*)
FROM documents d JOIN departments p ON p.id = d.department_id
WHERE p.tenant_id <> d.tenant_id
UNION ALL
SELECT 'documents.root_document', count(*)
FROM documents d JOIN documents parent ON parent.id = d.root_document_id
WHERE parent.tenant_id <> d.tenant_id
UNION ALL
SELECT 'documents.supersedes_document', count(*)
FROM documents d JOIN documents parent ON parent.id = d.supersedes_document_id
WHERE parent.tenant_id <> d.tenant_id
UNION ALL
SELECT 'documents.sign_request', count(*)
FROM documents d JOIN sign_requests request ON request.id = d.sign_request_id
WHERE request.tenant_id <> d.tenant_id
UNION ALL
SELECT 'sign_requests.document', count(*)
FROM sign_requests request JOIN documents d ON d.id = request.document_id
WHERE d.tenant_id <> request.tenant_id
UNION ALL
SELECT 'sign_request_comments.request', count(*)
FROM sign_request_comments comment JOIN sign_requests request ON request.id = comment.sign_request_id
WHERE request.tenant_id <> comment.tenant_id
UNION ALL
SELECT 'workflows.document_type', count(*)
FROM workflows workflow JOIN document_types t ON t.id = workflow.document_type_id
WHERE t.tenant_id <> workflow.tenant_id
UNION ALL
SELECT 'workflow_instances.document', count(*)
FROM workflow_instances instance JOIN documents d ON d.id = instance.document_id
WHERE instance.tenant_id IS NOT NULL AND d.tenant_id <> instance.tenant_id
UNION ALL
SELECT 'workflow_instances.workflow', count(*)
FROM workflow_instances instance JOIN workflows workflow ON workflow.id = instance.workflow_id
WHERE instance.tenant_id IS NOT NULL AND workflow.tenant_id <> instance.tenant_id
UNION ALL
SELECT 'workflow_step_assignments.workflow', count(*)
FROM workflow_step_assignments assignment
JOIN workflow_steps step ON step.id = assignment.workflow_step_id
JOIN workflows workflow ON workflow.id = step.workflow_id
WHERE workflow.tenant_id <> assignment.tenant_id
UNION ALL
SELECT 'usb_sessions.document', count(*)
FROM usb_token_signing_sessions session JOIN documents d ON d.id = session.document_id
WHERE d.tenant_id <> session.tenant_id
UNION ALL
SELECT 'usb_sessions.sign_request', count(*)
FROM usb_token_signing_sessions session JOIN sign_requests request ON request.id = session.sign_request_id
WHERE request.tenant_id <> session.tenant_id;
