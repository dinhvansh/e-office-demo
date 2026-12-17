# Wave 4 · EX09 · M4.01 · Tenant connections

Baseline 5556605117b7191cb6494094c28854abcdeeb473. Integration mapping managers use existing GET/POST /integration-connections and PUT /integration-connections/:id. The operator retains exclusive custody of credential slots. Draft creation is disabled by default. A credential label alone cannot authorize a request.

Limit responses to display fields and reference source names required by the existing tab. Reject embedded URL credentials and malformed labels before persistence. Check the active destination against the operator registry. Match tenant and previous timestamp on edits so concurrent changes cannot replace a reviewed binding. Preserve disabled-state recovery for historical configurations.

No migration, new grant, workflow, artifact, external call or ERP activation. Exercise malformed and foreign bindings, redaction and stale updates locally and through isolated CI. Revert this branch independently of Wave 3.
