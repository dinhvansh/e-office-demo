# EX08 · M3.05–M3.12 workflow regression

Base ac1a976647f10276b30072d811c07dd56bf2a54e. Changes apply to the existing form plan compile and pre-submit assignment adapters. No route, schema, runtime snapshot, outbox, file or deployment changes. Revert this change to restore previous draft validation.

The compiler validates ordered block and step thresholds with the runtime policy. Date ranges use inclusive timestamps and monetary ranges retain decimal comparison. Draft owners may select distinct targets of the requested type only. Role matches are scoped to the authenticated tenant. Existing audit writes and draft refresh stay inside the same transaction.

Local npm test on Windows passed 381 cases with 41 skips. The isolated workflow_ci schema exercises sequential and parallel snapshots, approval races, archive/restore and USB finalization with simulated validation. Inspect the exact commit in Actions before acceptance. Real USB hardware, trusted PAdES validation, real DOCX conversion and end-user acceptance remain open.
