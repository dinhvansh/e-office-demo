# Wave 3 · Consolidated implementation review

Baseline dd90dd9d4041e1a0fc49f8567ebac637b3726b44. This batch completes the scoped screens after the admin directory and Workflow Studio work. Track the tested head, merge and checks in the linked GitHub PR. Deployment and operator acceptance are separate.

| Work | Implementation record | Boundary |
| --- | --- | --- |
| EX06 and EX07 | [Workspace](Wave3A-workspace.md), [catalog](Wave3B-catalog.md), [records](Wave3B-record-views.md), [inbox](Wave3-task-inbox.md), [search](Wave3B-search-notifications.md) | Browser evidence for supported user journeys |
| EX08 | [Documents](Wave3-document-detail.md), [versions](Wave3C-versions-archive.md), [signing](Wave3-signer-workspace.md), [approval](Wave3-approval-workspace.md), [archive](Wave3-archive.md) | Physical signing devices and provider trust still require operator acceptance |
| Admin follow-ups | [Directory](Wave3D-admin.md), [Workflow Studio](Wave3D-workflow-studio.md), [type editor](Wave3D-document-type-editor.md), [roles](../../../../frontend/features/roles/README.md) | Existing users, roles and document type permissions remain authoritative |

## Impact and review

- Users can open a row with pointer, Enter or Space. Edit, delete and read-only actions remain separate. Editing a contact preserves unchanged assignments and credentials. The role filter retains selected items and the form asks before discarding edits. A pending account has read-only details. Neither legacy approval endpoint exists and no fallback status mutation is used.
- Role groups, selection counts and member search use the existing role directory. Confirm revocations. Document settings preserve ACL templates and legacy fields. A failure after saving metadata can retry the policy independently. Neither API supports atomic optimistic locking across simultaneous editors.
- M3.12 document history uses the original document-scoped audit endpoint. Tenant, user and document scope the query. Business events, technical logs and viewer statistics are separate. Denial or failure removes previous content. Search, event filters, pagination and localization run locally.
- No migrations, workflow state changes, new permissions, outbox writes, artifact changes, hardware operations or deployment configuration. Revert the batch to restore the prior frontend. Existing stored data remains compatible.

## Verification

Chrome with intercepted responses covers the seven standard viewports, including keyboard navigation, restricted accounts, retries, partial saves and pending changes. See [screenshots](../../../ux/evidence/w3-closure) and [role editor](../../../ux/evidence/w3-roles). The CI browser suite includes the new specifications.

Chrome with an isolated Express API and PostgreSQL covers the document policy round trip, user creation and contact edits, persisted role grants, audit access and denial, and workflow configuration. The audit fixture is a private document with a view event. Supply its ID via PLAYWRIGHT_AUDIT_DOCUMENT_ID. The admin owns it and the viewer has no audit grant. No production data is required.

The optional bulk, retention, independent verification and correspondence extensions remain separate packages. Manual USB Token, trust-chain validation and actual DOCX rendering remain outside this browser batch. ERP stays disabled. No acceptance of those integrations is implied.
