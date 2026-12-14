# 01 — Target frontend architecture (ADR draft)
## Decision
Feature-first modules under frontend/features, thin routes in app, reusable UI primitives retained in components/ui during migration, core platform services extracted gradually. Do not create empty directories to simulate progress. Keep current URLs and deep links unless an explicit routing ADR and redirect plan is accepted.

```text
frontend/
  app/                  # route entry points; layouts and metadata
  features/
    requests/           # pilot
      api/
      hooks/
      model/
      components/
      pages/
    tasks/ documents/ signing/ workflows/
    form-builder/ applications/ integrations/ organization/ permissions/
  components/ui/        # existing authoritative primitives
  components/providers/ # existing auth/i18n adapters
  core/                # future transport, auth, query, navigation
  shared/              # future shared patterns, pure utils
  i18n/ tests/
```

## Dependency rules
app -> features -> core/shared/current primitives; core never imports features or app. Shared UI cannot import workflow/signing domain. Feature cross-import only through explicit public contracts, no deep private imports. Avoid a single giant barrel export that creates cycles or expands client bundles. Existing dependencies are grandfathered until migrated; do not move all files blindly. Prefer explicit exports and type-only imports. No global state library until an identified need.

## Responsibility contract
| Layer | Owns | Must not own |
|---|---|---|
| Route | params, layout entry, boundaries | data mutation logic, editor state |
| Feature page | composition, interaction coordination | transport headers, business truth |
| Component | props, accessible interactions | arbitrary API calls unless a dedicated smart boundary |
| Hook | query/mutation, client state lifecycle | authorization decision or server routing |
| Model | DTOs, pure adapters, draft UI validation | authoritative server validation |
| API | typed endpoint functions, response contract | visual rendering |
| Core | session/transport/query lifecycle | business-specific policies |
| Shared UI | tokens, primitive interaction contracts | domain-specific privileges |

## Target data flow
Page -> feature hook -> API adapter -> current authenticated fetchJson -> REST /api/v1 -> authoritative backend -> typed DTO -> query cache -> view model.
Client-only temporary interaction state stays local. TanStack Query owns server cache, query keys must include tenant/workspace where appropriate and be cleared on logout/context switch; assess existing cache lifecycle first. Editor drafts have explicit dirty state and lock_version when server exposes it. Do not cache secrets. Keep server snapshot and editable draft distinct. A server 403 cannot be translated into a successful optimistic action.

## API migration
Inventory callers of lib/api.ts (Axios), fetchJson, fetchMedia and raw fetch; document auth/refresh retry/abort behavior before changing. Adopt one typed transport after security review: support JSON envelope, binary download, multipart, request cancellation, 401 single-flight refresh, 403/409 handling, safe errors, tenant-aware cache invalidation. Never blindly retry non-idempotent writes. Preserve cookie and token semantics during architecture-only work; auth hardening gets separate PR. Do not change payloads or endpoints.

## Editor split design
Form Builder: palette, canvas, property inspector, repeating-table editor, formula editor, preview, toolbar, release panel. Pure schema helpers in model; hooks for draft autosave, preview queries, compile/publish commands. Preserve lock_version and source-of-truth compiler; no client-generated official schema accepted without backend compile.
Workflow Studio: metadata, block canvas, node/step editor, participants, completion policies, preview, activation; client layout state separated from persisted ordered block definition. No free graph/loop or runtime decision logic introduced.
Document signing: PDF viewer, field overlay, appearance, signing command adapter, status/task view. Keep page/rotation/coordinate mapping, task binding, USB Agent protocol, artifact revision and external OTP semantics. Do not combine public and internal sign security flows merely because UI looks similar.

## Quality rules
Prefer one responsibility per file; review >500 lines, no arbitrary hard limit or forced abstraction. No new any without reason; keep API DTOs distinct from view models. Write behavior tests before major extraction; source-string tests require explicit relocation plan, not deletion. Semantic tests preferred over string assertions. Accessibility: keyboard, visible focus, labels, error announcements, dialog focus return; drag alternative. Visual regression at 390x844, tablet, 1366x768, 1920x1080. Preserve approved design tokens and shell in Phase 1.
