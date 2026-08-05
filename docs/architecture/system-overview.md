# System overview

## Components and deployment

The browser runs the Next.js frontend and calls the Express/TypeScript backend API. The backend reads/writes PostgreSQL through Prisma, uses Redis for non-durable infrastructure concerns, and stores document objects through local or S3-compatible storage. A separate process built from the backend image polls PostgreSQL outbox rows and performs notifications, email, webhooks and signed-artifact work.

USB Token signing adds a Windows Agent reached by the browser through a loopback endpoint. The Agent owns local certificate selection and private-key/PIN interaction and uses its Java DSS bridge for PAdES work. The backend has a separate Java DSS validator for server-side validation/enrichment. Docker Compose deploys PostgreSQL, Redis, backend, outbox worker and frontend; the license server is profile-gated. Agent runs on the user's workstation, outside the server Compose topology.

```text
Browser/Next.js -> Backend API -> PostgreSQL
       |              |  |-----> Redis
       |              |  `-----> object storage
       |              `-> outbox row -> worker -> email/webhook/artifact network work
       `-> loopback Windows Agent -> USB Token / agent DSS bridge
                              backend -> DSS validator / optional TSA-revocation services
```

## Data flow and dependencies

1. Frontend submits a tenant-authenticated command; backend validates tenant, authorization and domain policy.
2. A workflow submission snapshots template steps and resolved participants into Runtime V2, creates tasks, and binds approval/signing details.
3. Actor commands operate against an active runtime task. State, audit and deduplicated outbox intent are committed together.
4. The worker claims outbox rows, performs non-transactional side effects, then marks processed or schedules bounded retry.
5. Signing produces immutable document versions and hash metadata. Overall finalization follows runtime completion, not a UI inference.

## Sources of truth and responsibility boundaries

| Concern | Owner / truth | Boundary |
| --- | --- | --- |
| Presentation, navigation | Next.js route/component source | Never authorizes or orchestrates |
| API/domain commands | Backend services and policies | Must tenant-scope and transact durable state |
| Workflow execution | Runtime V2 instance/step/participant/task | Template and legacy statuses cannot advance it |
| Persistence constraints | Prisma schema + migration history | PostgreSQL is durable truth |
| Document bytes | Storage object + version/hash metadata | DB points to verified immutable bytes |
| USB private-key operation | Agent/USB Token | PIN/private key never crosses loopback boundary |
| PAdES validation/enrichment | DSS boundaries | Network-heavy work stays outside DB transactions |
| Delivery/retry | Outbox rows and worker | At-least-once handling requires idempotency |

See [Workflow Runtime V2](workflow-runtime-v2.md), [signing flow](signing-flow.md), and [database model](database-model.md).
