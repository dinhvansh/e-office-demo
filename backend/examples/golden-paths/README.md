# Three synthetic request templates

Run from `backend` with the project dependencies installed. The following offline commands print metadata with example workflow block IDs and write three blank Word templates into an existing directory. The Word generator refuses to overwrite an existing file.

```sh
node examples/golden-paths/prepare.cjs payment_request 11 12 13
node examples/golden-paths/prepare.cjs travel_expense 21 22
node examples/golden-paths/prepare.cjs purchase_request 31 32 33
node examples/golden-paths/docx.cjs ./output
```

Replace the example IDs with distinct block IDs from the same approved tenant workflow, in the order listed in each template's `blocks`. The JSON files use one-based slot numbers. The offline helper substitutes IDs only. It never creates users, grants authority, publishes, or sends a request.

1. In an isolated workspace with dynamic forms and workflow conditions enabled, configure the document type, active workflow and its assigned approval steps. For payment use manager, Finance and CEO. For travel use manager and Finance. For purchase use manager, Procurement and budget approver.
2. Use the prepared `form` as `definition_json` in the existing form version request. Compile it. Upload and bind the corresponding Word template, then pin the schema, Word version and workflow to a draft release.
3. Pass the prepared `plan` as `definition_json` to `POST /document-type-releases/:releaseId/workflow-plan-versions`. Compile and test the plan against the evaluated four-zone snapshot. Review assignments, thresholds and disclosure before publishing. Use the `sample` object as draft user input. Payment and travel require a real staged attachment before official generation.
4. Payment uses a strict threshold above VND 100 million. Purchase uses a synthetic threshold above VND 50 million. The line amount is the whole line subtotal. Quantity is recorded separately. Travel uses one declared currency for every row in the trip. Submit a separate request for another currency.

Vendor and item choices are synthetic. The purchase `mapping` is an optional sandbox example for the existing mapping compiler. Bind it only to an approved mock destination. It sends the vendor, budget code, item rows and computed total. The response requires an external purchase ID. If a create result is uncertain, use the integration lookup and reconciliation flow before any retry.

These examples have no tenant credentials, signers, live ERP connection, automatic installation or application-specific endpoints.
