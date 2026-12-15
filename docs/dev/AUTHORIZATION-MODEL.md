# Authorization Model

This document describes the E-Office access-control model after the permission hardening work.

The goal is product-grade authorization for a tenant-based document workflow system. Route-level RBAC is still used, but document access is now also checked at resource level through the authorization engine.

## 1. Core Principles

- Tenant isolation is mandatory. A user can only access resources in `req.auth.tenantId`.
- Module RBAC answers: "Can this user generally perform this action?"
- Resource policy answers: "Can this user perform this action on this specific document?"
- Effective denies override allows on the ordinary resolver path. The current tenant super_admin path returns early.
- Owner/admin/participant access is evaluated before broad visibility rules.
- Document status can restrict mutations even when RBAC allows the module action.
- Authorization decisions should be auditable.

## 2. Decision Order

The current decision flow is implemented in `backend/src/modules/authorization/authorization.service.ts`.

1. Tenant isolation
2. Module RBAC permission
3. Resolve document permissions for the requested action using document-permission-resolver.service.ts. The tenant super_admin shortcut returns a full permission map at this layer. Domain commands still own their state and task checks.
4. On the ordinary path, combine ownership, participation, visibility, ACL snapshots and document type rules. Apply effective denies, state and participation restrictions. Download requires view.
5. The audited wrapper attempts to record the decision. Audit persistence is best effort.

## 3. Tenant Isolation

Every document lookup is scoped by:

```ts
{ id: documentId, tenant_id: tenantId }
```

If the document is not in the caller tenant, the request is denied as if the document is unavailable.

Cross-tenant regression is covered by:

```bash
cd backend
npm run test:auth-matrix
```

## 4. Module RBAC

RBAC uses:

- `roles`
- `permissions`
- `user_roles`
- `role_permissions`

Examples:

```text
documents:read
documents:create
documents:update
documents:delete
departments:update
document_types:create
audit_logs:read
```

Route-level middleware:

```ts
requirePermission("documents", "read")
```

This is necessary but not sufficient for document-specific access.

## 5. Resource-Level Document Access

Use:

```ts
authorizationService.canAccessDocument(userId, tenantId, documentId, action)
```

Supported document actions:

```text
read
edit
approve
share
delete
```

Shared route middleware:

```ts
requireDocumentAccess("read")
requireDocumentAccess("edit")
requireDocumentAccess("share")
requireDocumentAccess("delete")
```

The middleware is in:

```text
backend/src/middleware/document-access.ts
```

## 6. Explicit Document ACL

Document-level grants are stored in `document_permissions`.

Supported subject types:

```text
user
role
department
position_in_department (position ID and department scope)
```

Supported flags:

```text
can_read
can_edit
can_approve
can_share
can_delete
```

Policy behavior:

- A matched can_read=false denies both view and download. For edit, approve, share and delete, a false flag on a baseline or visibility snapshot does not constitute a separate deny. Missing permission_source defaults to baseline.
- Effective denies take precedence on the ordinary path.

Example:

```json
{
  "subject_type": "department",
  "subject_id": 12,
  "can_read": true,
  "can_edit": false,
  "can_approve": false,
  "can_share": false,
  "can_delete": false
}
```

## 7. Visibility Rules

`documents.visibility_scope` controls broad read visibility.

The resolver treats company and public as company visibility. Department and department_and_manager consider membership and department leadership. Creator_only checks ownership. Workflow_only, private and custom_acl do not grant broad visibility by themselves. Other grants and denies still apply.

## 8. Document classification

The resolver compares an active advanced rule's `condition_json.security_level` with the stored `documents.confidential_level` case-insensitively. A position level supplies no automatic clearance or denial. Use explicit policy for restricted documents. The default classification on a document type and the stored classification on an existing document are distinct inputs.

See `backend/tests/documentTypeAuthorization.hardening.test.ts` for high and low positions, private and company visibility, inactive and nonmatching conditions, and separate view/download decisions. These tests exercise the resolver. HTTP download enforcement must be verified separately.

## 9. Document Type Policy

Document type policies are stored in `tenant_settings` with key:

```text
doc_type_policy:{documentTypeId}
```

API:

```http
GET    /api/v1/settings/document-type-policy/:documentTypeId
POST   /api/v1/settings/document-type-policy/:documentTypeId
DELETE /api/v1/settings/document-type-policy/:documentTypeId
```

The settings routes require `document_types:read` for GET and `document_types:update` for POST and DELETE.

Example policy:

```json
{
  "allow_roles": ["Admin", "Finance reviewer"],
  "deny_roles": ["Viewer"],
  "allow_departments": [1, 2],
  "deny_departments": [5]
}
```

Policy behavior:

- `deny_roles` blocks matched roles.
- `deny_departments` blocks matched departments.
- `allow_roles` restricts access to listed roles when present.
- `allow_departments` restricts access to listed departments when present.

## 10. Workflow Participant Access

A user is considered a document participant if they are:

- assigned approver in `document_approvals`
- internal signer in `signers`
- matching signer email in `signers`
- CC recipient in `document_cc_emails`

Participation can contribute a read grant. Module permissions and applicable document denies still apply. A participant record alone does not establish an active task.

Mutations still require the relevant resource action.

## 11. Status-Based Restrictions

On the ordinary resolver path, owners may retain edit and delete only in DRAFT, REJECTED or CANCELLED. COMPLETED and ARCHIVED remove edit and delete for non-owners. The resolver does not impose a blanket status rule for share. Check domain commands for additional lifecycle constraints.

## 12. Sign Request and Field Editing

Sign request mutation now checks document-level edit access.

Protected operations include:

- add signer
- update signer
- remove signer
- reorder signer
- send request
- cancel request
- delete request
- revoke request
- open editor
- save fields
- delete field

These checks live in:

```text
backend/src/modules/signRequests/signRequests.service.ts
backend/src/modules/signRequests/signRequestFields.service.ts
```

## 13. Audit-Ready Decisions

The audited decision wrapper attempts to persist these events. Failure to write an audit entry does not change the decision.

```text
authz.document.{action}.allow
authz.document.{action}.deny
```

Decision details are stored in `audit_logs.ua` as JSON:

```json
{
  "reasons": ["RBAC_OK", "Matched visibility scope: COMPANY"],
  "deniedBy": null
}
```

Report API:

```http
GET /api/v1/audit/authz/decisions?user_id=&document_id=&action=&limit=
```

Required permission:

```text
audit_logs:read
```

## 14. Developer Checklist

When adding a new document-related route:

- Add module RBAC middleware first.
- Add `requireDocumentAccess(...)` for routes with `:id`.
- Use service-level checks for business rules such as status transitions.
- Scope every Prisma query by `tenant_id` or by a tenant-scoped parent.
- Emit audit events for state changes.
- Add a regression case to `backend/scripts/test-authorization-matrix.js` for high-risk routes.

## 15. Current Gaps

- Team/group policy is not modeled as a first-class table yet.
- Document type policy is stored in `tenant_settings` to avoid migration friction.
- Audit decision details currently use `audit_logs.ua`; a dedicated JSON column would be cleaner in a future migration.
- Some legacy routes still return mixed error envelope formats.

## 16. Verification

Run:

```bash
cd backend
npm run build
npm run test:auth-matrix
```

The matrix includes:

- role-based allow/deny
- department CRUD protection
- document type protection
- position update protection
- cross-tenant document denial
