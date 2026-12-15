# EX04 · M1.03 · Role writes and revocation

IN_REVIEW against main 1c2949a. Scope from Authorization V2 CUR-08, AT16 and AT17. Preserve existing roles route permissions and the distinction between system and custom roles. Create the role and links together, lock the editable tenant role for replacements and single-permission removals, and reject malformed permission lists. Omission preserves grants, an empty list clears them and duplicates are coalesced. Only name, description and permission IDs are writable here.

Run the PostgreSQL CI step Verify transactional role writes and revocation. Five tests use synthetic roles and an HTTP role-list request in one authenticated session. Check rollback on database failure, concurrent replacement, protected and assigned roles, and permission removal. The existing role service is still the authority. These checks do not establish a new delegated grant ceiling, last-owner recovery, or a revocation SLA across all channels.

No schema, UI, signing, workflow or deployment change. Revert this PR independently for rollback. Security acceptance is pending. Do not expose a new grant policy without review.

Review follow-up. Scope effective role permissions to the current user tenant and exclude mismatched historical bindings from role counts and member reads. Role membership HTTP output now includes only id, email, full_name, status and tenant-checked department/position names used by the roles page. No account secrets or media paths. Reconcile historical data separately. The existing protected-role and assigned-role mutation checks remain in place.
