# Wave 3D · Role details and permission selection

Baseline dd90dd9d4041e1a0fc49f8567ebac637b3726b44. Scope is the existing /roles system tab. The document policy tab remains DocumentTypePermissionsTab. Preserve the dashboard, role cards and shared dialogs. The previous flat detail, narrow editor, stale selection after removal and missing catalog error state are the targets.

| Layer | Contract and planned checks |
| --- | --- |
| Roles | GET /roles, /roles/permissions and /roles/:id/users. Scope queries to authenticated tenant and user. Read-only users and system roles have no write controls. |
| Writes | POST /roles and PUT /roles/:id use name, description and permission_ids. DELETE /roles/:id and /roles/:id/permissions/:permissionId require confirmation. No optimistic grants. Server role checks, grant ceiling, tenant scope and audit remain authoritative. |
| UI | Search by resource, action or description. Limit group operations to visible matches. Summaries count unique permissions independent of filters. Preserve selections and metadata on failed writes. |
| Verification | roles-detail-v2.spec.ts covers responsive dialogs, protected roles, pending changes, filters, error recovery and actual request bodies with browser fixtures. Existing admin-workspace-v2 and uat-roles-lifecycle remain relevant. |
| Other | No change to schema, flags, workflow, outbox, signing, storage, artifacts, service authorization or migrations. Roll back this frontend change as a unit. |

## Local checks

The running Next.js route with browser fixtures passed six focused Chromium tests including seven viewport sizes from 360 to 1920. [Mobile](../../../docs/ux/evidence/w3-roles/role-editor-390.png) and [desktop](../../../docs/ux/evidence/w3-roles/role-editor-1366.png) captures use fictitious accounts. Scoped ESLint passed. No real role or tenant writes during this check. No lock/version contract exists for this API. The editor detects changes reflected in the role query but cannot prevent concurrent server writes.
