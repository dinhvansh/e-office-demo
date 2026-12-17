# Wave 3D · Organization chart

Baseline 82bee4cfd5cf4ee9a71a83e1bb7c5c8c8432c22e. Extend the existing organization workspace with a read-only department and reporting chart. Preserve the list editor, existing links, department creation and role filters.

The department tree supplies hierarchy, department heads and account totals. The existing structure response supplies active staff and direct manager IDs. Both reads remain scoped to the authenticated tenant and actor with the existing departments, users and positions read gates. No extra queries per branch. No mutations, new grants, persisted layout, dependencies, schema, workflow, signing, storage, artifact or outbox changes. Revert the frontend batch to restore the directory alone.

Check layout and open dialogs at 360, 390, 430, 768, 1366, 1648 and 1920 widths. Check search paths, collapse, missing managers, cycles, zoom, keyboard navigation, draft safety, error recovery and no writes on a read-only account.

Selecting a department opens a tree of its active members inside the chart. Only a direct manager in the same department creates a line. Department head assignments and job titles never create reporting links. People without a local manager appear as separate roots. The chart distinguishes external managers, missing records and circular assignments. Each manager can collapse their own branch. Select a person to see their manager and direct reports across departments. Use the staff view to trace cross-department relationships.

Chrome coverage includes a three-level team, folding a single branch, opening multiple departments, panning to the last of twelve reports and returning focus after closing a profile. [Desktop](../../../ux/evidence/organization-chart/department-team-1366.png) and [mobile](../../../ux/evidence/organization-chart/department-team-390.png) use fictional reporting lines. Two local Express and PostgreSQL tests cover a newly created member with a position, profile details, an empty team, deactivation, reactivation and deletion. The organization chart is read-only. Use the directory to edit assignments.
