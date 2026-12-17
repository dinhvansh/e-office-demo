# Wave 3D · Document type details

Baseline dd90dd9d4041e1a0fc49f8567ebac637b3726b44. The /document-types directory retains the current dashboard, search, feature toggle and conditional navigation to the release editor.

| Area | Previous behavior | Change and verification |
| --- | --- | --- |
| Directory and editor | A long scrolling dialog offered a mutable code ignored by the server, a fixed number sample and hidden ACL forms. | Shared dialog tabs, keyboard and mobile checks, read-only saved code, explicit status confirmation and local example using the numbering service tokens. No number reservation. |
| Metadata | POST or PUT followed by unconditional settings replacement. | Only changed metadata is sent on edit. A successful first write is retained if settings fail. Retry only the pending operation. |
| Visibility | A failed read produced a writable default and reserialization omitted CREATE and legacy data. | Scope the policy read by tenant, actor and document type, block on read errors, re-read before a visibility change and preserve the server's ACL and legacy fields. Keep the server defaults for unchanged new types. The API provides no atomic lock across metadata and settings writes. |
| Permissions | Hidden ACL UI still fetched unrelated directories. | Use existing document_types read, create and update permissions. No role or ACL editor, no directory prefetches. Test restricted roles and denied writes. |
| Runtime | Existing authenticated API and document-type configuration route. | No new endpoints, credentials, migration, outbox effects, storage, signing or workflow changes. Revert the frontend change together. |

Browser fixtures in document-type-detail-v2.spec.ts cover permissions, policy failure/retry, numbering and responsive controls. Check the batch PR for exact test results and visual evidence.
