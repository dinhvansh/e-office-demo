# EX04 · M1.03 · Document policy verification

Status IN_REVIEW. Independent branch test/ex04-document-classification from clean main at 1c2949a9bed4060752f227b31136748e2b7ae96c. Owner requested Wave 2. EX01 inventory and Authorization V2 CUR-12 identify a conflict between the document guide and the existing resolver.

## E0–E3 · Scope

Document the existing ordinary user path and its tenant super_admin exception, source-aware ACL denies, classification conditions, status restrictions and best-effort audit. The checked behavior comes from document-permission-resolver.service.ts, authorization.service.ts, settings.routes.ts and document-type-policy.helper.ts. No runtime code, grants, API, schema, workflow, signing, UI, storage or deployment change.

Five synthetic cases exercise a non-owner in the document tenant without participation or an explicit ACL. Verify private visibility at a high position level, an active classification deny, inactive and nonmatching policies, and separate view/download decisions. These provide resolver evidence toward AT11 and AT22. They do not verify HTTP file delivery, signed URLs or the full role matrix.

## E4–E8 · Review

Node 24. Compile backend with npx tsc -p tsconfig.tests.json --lib ES2022,DOM. Run the eight compiled test files listed in the CI step Verify document classification and resource permissions, using tests/.env.test.example locally. 32 passed, none skipped. CI evidence on the PR. Security review pending. No staging or release. Revert this documentation, test and CI change independently if required. Additional runtime enforcement needs separate approval.
