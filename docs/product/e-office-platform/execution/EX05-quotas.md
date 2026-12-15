# EX05 M1.11 · Shared quotas

Draft from 829bf17. Redis admission counters for login and authenticated requests. Opt in per deployment. Existing endpoint limits remain. No changes to roles, account authority, workflow, signing, schema or storage. Disable the switch on all API replicas for rollback.

SHARED_QUOTAS_ENABLED=true on all API replicas sharing Redis and JWT configuration. Fixed windows of 60 seconds from first use. Proposed defaults per minute: tenant 1200, user 240, API token 100, non-read requests per user 60, login per IP 60 and login per normalized email/IP pair 10 including successes. Counters use keyed digests, no raw credentials. HTTP 429 with Retry-After for a full bucket. HTTP 503 for Redis failure when enabled. Counters reset on Redis data loss or key rotation. Existing body limits and local endpoint throttles still apply. Edge admission, public signing, service quotas and multi-host capacity testing require separate review.

Node 24 with real disposable Redis 7, compiled tests sharedQuotas and auth.controller passed 3/3. Two client connections, concurrent reservations, independent tenants, repeated guard calls, 429 and connection shutdown were checked. No deployment.
