# EX05 · M1.06 / M1.07 · Operator-approved ERP connections

Review draft based on main 1c2949a. EX04 acceptance, operator review and a separate release decision are required. ERP_INTEGRATION_ENABLED remains false by default. No database migration or deployment.

## Contract and migration impact

Create a disabled connection first. The operator approves an exact tenant ID, connection ID, HTTPS origin and credential label in ERP_CONNECTION_BINDINGS on the API and worker. The default empty array denies every destination. An example using a synthetic domain is shown below.

~~~json
[{"tenantId":7,"connectionId":12,"origin":"https://erp.example","reference":"env:EXAMPLE","slot":"TENANT_7_ERP","header":"X-API-Key"}]
~~~

The registry contains no secret values. The operator supplies a dedicated EOFFICE_ERP_SECRET_ slot via the runtime secret provider. The example slot suffix is TENANT_7_ERP. Supported headers are Authorization (Bearer) and X-API-Key. For an approved anonymous destination use reference none and omit slot. Tenant-supplied env labels are opaque. Existing literal environment lookups, custom auth headers, base URLs with paths and custom idempotency header names require migration. Only Idempotency-Key and X-Idempotency-Key are supported. Put paths in operations.

Verify active connections again on edits, and check the current binding on each document create, lookup, upload and reference page. Disabled or ambiguous bindings fail closed. Missing slots block delivery. Existing connections must be inventoried and matched before enablement. Restart consumers after registry changes. Review failed sync records manually before resuming. Roll back with the connector off.

## Evidence and limits

Eleven local tests with PostgreSQL and loopback endpoints covered matching, mismatched, disabled, missing, ambiguous and invalid configuration, synthetic headers, mapping, reference data and mock document sync. HTTP is restricted to test loopback. No customer secrets or external ERP calls. The approval unit is an origin, not a path. Network-level egress restrictions, DNS controls, managed vault lifecycle, rotation and operator audit still require independent acceptance. No claim of complete M1.06 or M1.07.
