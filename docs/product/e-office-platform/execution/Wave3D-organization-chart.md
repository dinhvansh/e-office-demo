# Wave 3D · Organization chart

Baseline 82bee4cfd5cf4ee9a71a83e1bb7c5c8c8432c22e. Extend the existing organization workspace with a read-only department and reporting chart. Preserve the list editor, existing links, department creation and role filters.

The department tree supplies hierarchy, department heads and account totals. The existing structure response supplies active staff and direct manager IDs. Both reads remain scoped to the authenticated tenant and actor with the existing departments, users and positions read gates. No extra queries per branch. No mutations, new grants, persisted layout, dependencies, schema, workflow, signing, storage, artifact or outbox changes. Revert the frontend batch to restore the directory alone.

Check layout and open dialogs at 360, 390, 430, 768, 1366, 1648 and 1920 widths. Check search paths, collapse, missing managers, cycles, zoom, keyboard navigation, draft safety, error recovery and no writes on a read-only account.

Chrome passed 13 directory and chart checks with intercepted API responses. The local Express and PostgreSQL department lifecycle test passed after retrying a cold login. The test covers redirect, details, inactive state, reactivation and deletion. TypeScript and lint passed. [Visual evidence](../../../ux/evidence/organization-chart) uses fictional departments. Reporting links in the screenshots are browser fixtures. The organization chart is read-only. Use the directory to edit assignments.
