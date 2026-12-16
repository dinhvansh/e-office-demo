# Wave 3B review follow-up

Baseline f6d93f6. FE-001, FE-002, FE-008, FE-011, FE-017. No new endpoint, permission, persistence, dependency or signing operation.

| Review | Change | Regression coverage |
| --- | --- | --- |
| #41 | Resume the second demo signing turn from request details. Keep reminder and invitation restrictions. | Prototype navigation through list, detail, entry and both confirmations |
| #42 | Move task reads, navigation and filters to features/tasks. Store the last 20 filter snapshots in memory per query client, keyed by tenant, user and browser history entry. Reload clears snapshots. | My Tasks keyboard, skipped items and return after six simulated minutes |
| #44 | Keep validation, preview and cancellation in the header below 768 px. Save and generate remain on the sticky bar. | Draft controls at 390, 640, 767 and 768 px |
| #46 | Verify translation keys, both catalogs and safe-area positioning. Run both studio contracts in the frontend gate. | Mobile and reference-data contracts |
| #47 | Move record transport to requests.api and React Query state into useMyRecords and useCancelDrafts. Keep selection and confirmation in RecordResults. | Partial failures, lock version, draft-only request, refresh and scoped views |

The backend reminder policy from #45 is handled independently in #49. Revert the frontend follow-up to roll back this change. No live signing, deployment or user acceptance is implied.
