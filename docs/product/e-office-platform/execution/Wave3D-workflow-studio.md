# Wave 3D · Workflow Studio

Baseline 07f5812b. The existing Workflow Studio route and Runtime V2 remain in use. No migration, new dependency, rollout switch or permission grant.

## Configuration and rehearsal

- Administrators can edit parallel branches, multiple assignments, step descriptions and completion policies. Step and assignment changes commit together.
- The existing read endpoint accepts `GET /workflows/:id?review=1`. The additional review contains counts and validation messages for each step in the current tenant. Activation repeats the check server-side. The normal response stays compatible.
- Rehearsal uses the saved base workflow. Votes remain in browser state. The next block opens once ALL, ANY or MINIMUM_N is met. Remaining branches are skipped. Rehearsal creates no requests, signatures or tasks.
- The submitter's manager and external identity are resolved at submission. Manager counts in the preview are upper bounds. Existing running requests retain their own snapshots.
- Conditional routing uses the existing release editor and test API. It requires both dynamic form flags, the corresponding permissions and a matching draft with a form schema. Data-driven paths are resolved separately at submission. Saving a workflow does not publish a release.

## Verification and rollback

Local Chrome UAT with Express and isolated PostgreSQL covered creation, saving two assignees, rehearsal, activation and viewer denial. PostgreSQL integration covered distinct active participants and actual two-of-three completion. Browser fixtures cover both outcomes of the condition test UI, unsaved edits, responsive layout and drag or keyboard ordering. No production writes or hardware signing.

The workflow backend passes scoped ESLint. Repository-wide backend lint reports 12 findings in untouched modules. Revert this change as a unit to restore the prior UI and service. Review newly configured drafts before activating them on an older build.
