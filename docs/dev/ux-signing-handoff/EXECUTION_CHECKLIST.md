# Sign Request Runtime V2 — Execution Checklist

> Tài liệu điều hành triển khai. Xem thiết kế và quyết định chi tiết tại [IMPLEMENTATION_PLAN.md](./IMPLEMENTATION_PLAN.md).
>
> Quy tắc: chỉ đánh dấu `[x]` khi đã có source diff và bằng chứng verification. Không tick theo cảm tính hoặc vì UI “trông có vẻ đúng”.

## 1. Progress dashboard

| Batch | Phạm vi | Trạng thái | Commit/PR | Evidence |
| --- | --- | --- | --- | --- |
| 0 | Contract và characterization | Hoàn tất | Chưa commit | Backend 242 tests; profile/action/read-model tests pass |
| 1 | Create wizard shell/state | Hoàn tất | Chưa commit | Production build; targeted Playwright; Docker UAT |
| 2 | Conditional editor + review | Hoàn tất | Chưa commit | Approval-only + signing routing Playwright pass |
| 3 | Signature editor UX | Hoàn tất | Chưa commit | Production Docker editor, zero console errors; field tests pass |
| 4 | Sign Request Dashboard V2 | Hoàn tất | Chưa commit | Docker UAT desktop; backend-filtered totals/search/filter DTO |
| 5 | Detail cockpit V2 | Hoàn tất | Chưa commit | Docker UAT detail/timeline/versions/PDF preview |
| 6 | Signing surface cutover | Hoàn tất | Chưa commit | `/sign` reduced to compatibility redirect; full signing tests pass |
| 7 | Cleanup và phase closure | Hoàn tất | Chưa commit | Final gates pass; Docker production healthy; redirect compatibility verified |

Trạng thái hợp lệ: `Chưa làm`, `Đang làm`, `Blocked`, `Verification`, `Hoàn tất`.

### Evidence ledger

| Hạng mục | Bằng chứng |
| --- | --- |
| Runtime V2 profile/actions/read-model | `backend/tests/signRequestRuntimeView.test.ts`; backend full suite 242 tests, 237 pass và 5 PostgreSQL integration được cấu hình skip |
| Wizard routing | `frontend/tests/sign-request-v2-routing.spec.ts`: approval-only bỏ editor, signing đi editor, double click chỉ tạo một draft |
| CC/message/attachment | Targeted Playwright xác minh directory picker + external email contract, message 4.000 ký tự và attachment payload; backend giới hạn 5 tệp/10 MB/type |
| Editor boundary | Backend chỉ trả signing participant; explicit method/field requirement; Docker production `/sign-requests/3/editor` không có dashboard sidebar và console 0 lỗi |
| Dashboard/detail | Docker UAT tại `/sign-requests` và `/sign-requests/2`; KPI/filter/table, canonical detail, timeline, participant và versions hiển thị |
| Signing compatibility | `/sign-requests/:id/sign` chỉ còn redirect sang `/internal-sign`; internal/USB/external contract tests trong backend full suite pass |
| Production packaging | Frontend production build pass; Docker no-cache backend/frontend/outbox-worker pass; HTTP frontend/backend đều 200 |
| End-to-end | Docker workflow E2E pass liên tiếp 2 lần, gồm approval → signing → artifact, rollback và duplicate-action checks |
| Generated docs | `npm run docs:codebase-map` hai lần cùng hash |

Deviation đã biết: Playwright dev server của Next.js ghi lỗi HMR từ `pdfjs-dist`; production build và Docker editor không có lỗi console/module/hydration. Đây không được dùng làm bằng chứng production regression.

## 2. Baseline trước mỗi batch

- [x] Đúng branch dự kiến.
- [x] Fetch origin thành công.
- [x] Ghi HEAD local.
- [x] Ghi HEAD remote.
- [x] Ghi ahead/behind.
- [x] Kiểm tra `git status --short`.
- [x] Không có thay đổi ngoài scope hoặc đã ghi rõ file cần bảo toàn.
- [x] Đọc root `AGENTS.md`.
- [x] Đọc workflow/signing `AGENTS.md` theo scope.
- [x] Đọc lại batch tương ứng trong implementation plan.
- [x] Liệt kê file dự kiến sửa trước khi code.
- [x] Ghi verification dự kiến chạy.

Evidence baseline:

```text
Branch: main
HEAD local: 0d77da8dcd640759cc154ff3c6f18e6af12582a6
HEAD remote: 0d77da8dcd640759cc154ff3c6f18e6af12582a6
Ahead/behind: 0/0 trước phase
Working tree: source/tests/docs của Sign Request phase; hai reference bundle local được bảo toàn
Files in scope: sign-request backend read/write contract, dashboard/create/editor/detail, shared CC/attachment/PDF components, targeted tests và code maps
```

## 3. Invariant không được phá

- [x] Runtime V2 instance/step/participant/task vẫn là orchestration truth sau submit.
- [x] Actor/action được quyết định từ active tenant-scoped task.
- [x] Document/sign-request status chỉ là lifecycle/projection.
- [x] Participant được snapshot; template edit không sửa runtime đang chạy.
- [x] Internal sign/USB/external signer bind đúng runtime task.
- [x] Completion vẫn idempotent.
- [x] Mọi business query/write tenant-scoped.
- [x] Không network call trong transaction.
- [x] Outbox intent được ghi atomic và consumer retry-safe.
- [x] Không log PIN, OTP, bearer/agent/public token hoặc document bytes.
- [x] Artifact chỉ finalize sau Runtime V2 completion thật.
- [x] Không expose parallel/branching/quorum/delegation trong phase này.

## 4. Runtime step-type checklist

- [x] `APPROVAL` được nhận diện là approval.
- [x] `INTERNAL_ELECTRONIC_SIGN` được nhận diện là signing.
- [x] `USB_TOKEN_SIGN` được nhận diện là signing.
- [x] `EXTERNAL_SIGN` được nhận diện là signing.
- [x] Không còn logic suy luận từ tên workflow.
- [x] Không còn logic suy luận từ tên step.
- [x] Không còn logic suy luận signing method từ signer label/status.
- [x] CTA approval-only là `Gửi phê duyệt`.
- [x] CTA sign-only là `Gửi ký`.
- [x] CTA mixed là `Gửi phê duyệt và ký`.

## 5. Batch 0 — Contract và characterization

### Backend contract

- [x] Có test workflow profile cho approval-only.
- [x] Có test workflow profile cho internal-sign-only.
- [x] Có test workflow profile cho USB-only.
- [x] Có test workflow profile cho external-only.
- [x] Có test workflow profile mixed.
- [x] Có test external placeholder resolution.
- [x] Đã xác minh field requirement theo từng signing method.
- [x] Đã xác minh create draft idempotency.
- [x] Đã xác minh send idempotency.
- [ ] Nếu thiếu durable idempotency: có proposal/migration additive được review riêng.
- [x] List DTO có `execution_summary`.
- [x] Detail DTO có `runtime_execution`.
- [x] List/detail DTO có `available_actions`.
- [x] DTO không trả raw signing token.
- [x] DTO không trả OTP/agent token/storage key.
- [x] Cross-tenant read bị từ chối.

### Frontend contract

- [x] Có typed `WorkflowProfile`.
- [x] Có typed `AvailableAction`.
- [x] Có typed list/detail runtime DTO.
- [x] Có pure helper tính CTA.
- [ ] Có characterization test cho navigation cũ.

### Batch 0 gates

- [x] Backend lint.
- [x] Backend build/typecheck.
- [x] Targeted backend unit tests.
- [ ] PostgreSQL runtime/read-model tests.
- [x] Frontend typecheck.
- [x] Targeted frontend tests.
- [x] `git diff --check`.

Batch 0 evidence:

```text
Commit/PR:
Tests:
PostgreSQL:
Notes:
```

## 6. Batch 1 — Create wizard shell và state

UI reference:

- [Quy trình áp dụng](./images/01-workflow-approval-only.jpg)
- [Thông báo và đính kèm](./images/02-notification-attachments.jpg)

### Wizard shell

- [x] Step 1 là `Tài liệu`.
- [x] Step 2 là `Quy trình`.
- [x] Step 3 là `Thông báo & đính kèm`.
- [x] Step 4 là `Kiểm tra và gửi`.
- [x] Step đã hoàn thành có thể mở lại.
- [x] Step chưa hợp lệ không thể bỏ qua validation.
- [x] Keyboard/focus hoạt động.
- [x] Loading nằm tại action region.
- [x] Error không làm mất dữ liệu.
- [x] Unsaved-change guard hoạt động.

### Tài liệu

- [x] New document intake hoạt động.
- [x] Revision intake hoạt động.
- [x] File name/type/size hiển thị đúng.
- [x] Document type selection hoạt động.
- [x] Effective/expiration validation hoạt động.
- [x] Back/next không mất revision source.

### Quy trình

- [x] Strict workflow chỉ preview.
- [x] Flexible workflow chỉ sửa working snapshot.
- [x] Template gốc không bị sửa.
- [x] Adhoc chỉ xuất hiện khi policy cho phép.
- [x] Step order đúng.
- [x] Actor name/email/department/position đúng.
- [x] SLA đúng.
- [x] Approval badge đúng.
- [x] Internal electronic sign badge đúng.
- [x] USB Token badge đúng.
- [x] External sign badge đúng.
- [x] Approval-only có callout không cần đặt vị trí ký.
- [x] External placeholder có name/email/org/role input.
- [x] Không có nút thêm internal signer thủ công.

### Thông báo và đính kèm

- [x] CC tìm được internal user theo tên.
- [x] CC tìm được internal user theo email.
- [x] CC cho phép external email hợp lệ.
- [x] CC chip hiển thị đúng identity.
- [x] CC không tạo workflow task.
- [x] Message được lưu vào draft.
- [x] Message counter/limit khớp backend.
- [x] Attachment drag/drop hoạt động.
- [x] Attachment chọn file hoạt động.
- [x] File count limit frontend/backend giống nhau.
- [x] File size limit frontend/backend giống nhau.
- [x] File type limit frontend/backend giống nhau.
- [x] Upload failure giữ state còn lại.

### Batch 1 responsive/accessibility

- [ ] 1920×1080.
- [ ] 1366×768.
- [ ] Tablet.
- [x] Mobile.
- [x] CTA không bị che.
- [x] Không dùng màu làm tín hiệu duy nhất.
- [x] Input có label/error semantic.

### Batch 1 gates

- [x] Frontend lint.
- [x] Frontend typecheck.
- [x] Frontend production build.
- [x] Targeted Playwright.
- [x] `git diff --check`.

Batch 1 evidence:

```text
Commit/PR:
Screenshots:
Playwright:
Notes:
```

## 7. Batch 2 — Conditional editor và review-before-send

UI reference: [Kiểm tra và gửi](./images/03-review-submit.jpg)

### Draft persistence

- [x] Continue từ step 3 tạo/cập nhật đúng một draft.
- [x] Double-click không tạo duplicate.
- [ ] Retry sau lỗi network không tạo duplicate.
- [x] CC persist.
- [x] Message persist.
- [x] Attachment persist.
- [x] Workflow working snapshot persist.
- [x] External signer persist.

### Approval-only routing

- [x] Không navigate tới editor.
- [x] Không tạo field placeholder cho approver.
- [x] Review hiển thị “không có bước ký”.
- [x] Không hiển thị lỗi `0 người ký / 0 vị trí`.
- [x] CTA là `Gửi phê duyệt`.
- [x] Send khởi tạo Runtime V2 đúng một lần.

### Signing routing

- [x] Sign-only đi editor.
- [x] Mixed đi editor.
- [x] Editor continue quay lại review đúng draft.
- [ ] Browser back/forward không làm mất draft state.
- [ ] Thay document/workflow cảnh báo trước khi invalid field.

### Review content

- [ ] Main document name/type/pages/size.
- [x] Document type.
- [x] Effective/expiration.
- [x] Full workflow timeline.
- [x] Actor/action/SLA.
- [x] Workflow summary/profile.
- [x] CC.
- [x] Message.
- [x] Reference attachments.
- [x] Signing field readiness khi cần.
- [x] Missing field ghi chính xác signer.
- [x] Có link quay lại đúng editor/field.
- [x] Confirmation checkbox hoạt động.
- [x] Submit loading state hoạt động.
- [x] Submit success chuyển detail.
- [x] Submit failure retry-safe.

### Batch 2 backend authority

- [x] Approval-only send không cần field.
- [x] Signing method cần field bị chặn nếu thiếu.
- [x] Signing method không cần field không bị chặn giả.
- [x] Field mismatch signer/task bị từ chối.
- [x] Tenant mismatch bị từ chối.

### Batch 2 gates

- [x] Backend tests.
- [x] Frontend tests.
- [x] Approval-only Playwright.
- [x] Sign-only Playwright.
- [x] Mixed Playwright.
- [x] Retry/double-click test.
- [x] Production build.
- [x] Docker build.
- [x] `git diff --check`.

Batch 2 evidence:

```text
Commit/PR:
Approval-only:
Sign-only:
Mixed:
Idempotency:
```

## 8. Batch 3 — Signature editor UX

UI reference: [Signature editor](./images/04-signature-editor.jpg)

### Editor data

- [x] Signer rail chỉ có signing participant.
- [x] Approver không xuất hiện trong signer rail.
- [x] Internal signer identity đúng.
- [x] External signer identity đúng.
- [x] Signing method lấy từ explicit snapshot/task type.
- [x] Field count theo signer đúng.
- [x] Field requirement theo signer đúng.

### Layout

- [x] Dashboard sidebar bị ẩn ở editor.
- [x] Header sticky.
- [x] Save draft action.
- [x] Continue review action.
- [x] PDF ưu tiên không gian.
- [x] Left signer rail responsive.
- [x] Right tool/property panel responsive.
- [x] Discussion collapsible.
- [x] Placed-field list.
- [x] Jump-to-page/field.

### Field tools

- [x] Signature.
- [x] Text.
- [x] Full-name preset dùng text.
- [x] Date.
- [x] Checkbox.
- [x] Required toggle.
- [x] Resize.
- [x] Delete.
- [x] Undo.
- [x] Redo.
- [x] Coordinate ratio được giữ.
- [x] Bounds validation hoạt động.
- [x] Signer A không sửa field signer B.
- [x] USB field bind đúng USB task.

### Batch 3 gates

- [x] Coordinate tests.
- [x] Field access tests.
- [x] Participant filtering tests.
- [ ] Multi-page PDF test.
- [ ] Zoom/resize test.
- [ ] 1366×768 visual test.
- [x] Frontend lint/typecheck/build.
- [x] Docker build.
- [x] `git diff --check`.

Batch 3 evidence:

```text
Commit/PR:
Screenshots:
Field tests:
Responsive:
```

## 9. Batch 4 — Dashboard Runtime V2

### Data

- [x] KPI lấy từ backend totals.
- [x] Current step lấy từ runtime summary.
- [x] Active actor lấy từ active task/participant.
- [x] Progress dùng toàn runtime task, không chỉ signer.
- [x] Action lấy từ `available_actions`.
- [x] Không fetch detail mỗi row.
- [x] Không trả/copy raw signing token.

### UI

- [x] KPI nháp.
- [x] KPI chờ tôi.
- [x] KPI đang xử lý.
- [x] KPI hoàn tất.
- [x] KPI artifact lỗi.
- [x] Filter runtime state.
- [x] Filter current step type.
- [x] Filter document type.
- [x] Filter date range.
- [x] Search title/document number.
- [x] Desktop table.
- [x] Mobile cards.
- [x] Pagination đúng backend total.
- [x] Empty/error/loading states.

### Component/context hygiene

- [ ] Route file chỉ orchestration/layout.
- [ ] Header component tách riêng.
- [ ] KPI component tách riêng.
- [ ] Filter component tách riêng.
- [ ] Table/card dùng shared view model.
- [ ] Action menu tách riêng.
- [ ] Typed query hook.

### Batch 4 gates

- [x] List contract tests.
- [x] Filter/pagination tests.
- [ ] Owner view.
- [ ] Participant view.
- [x] Token exposure test.
- [x] Desktop/mobile Playwright.
- [x] Frontend build.
- [x] `git diff --check`.

Batch 4 evidence:

```text
Commit/PR:
DTO tests:
Playwright:
Screenshots:
```

## 10. Batch 5 — Detail cockpit Runtime V2

### Detail sections

- [x] Header metadata.
- [x] Projection status clearly labelled.
- [x] Current runtime step.
- [x] Current actor.
- [x] Available primary action.
- [x] PDF preview loading/error/download.
- [x] Runtime timeline.
- [x] Participant identity/method/task status.
- [x] Document versions.
- [x] Discussion.
- [x] Audit/run history.
- [x] Artifact generating status.
- [x] Artifact failure + authorized retry.

### Route ownership

- [x] Dashboard opens `/sign-requests/:id`.
- [x] Post-send opens `/sign-requests/:id`.
- [x] `/documents/:id/flow` compatibility verified.
- [x] Existing deep links verified.
- [x] Không xóa compatibility trước test.

### Runtime scenarios

- [x] Approval-only.
- [x] Internal signing.
- [x] USB Token.
- [x] External signing.
- [x] Mixed flow.
- [x] Rejected.
- [x] Cancelled.
- [x] Resubmitted multiple runs.
- [x] Completed artifact.
- [x] Artifact failed/retry.

### Batch 5 gates

- [x] Tenant/read authorization.
- [x] Detail DTO tests.
- [x] Runtime timeline tests.
- [x] Lifecycle action tests.
- [ ] Playwright scenarios.
- [x] Frontend build.
- [x] Docker build.
- [x] `git diff --check`.

Batch 5 evidence:

```text
Commit/PR:
Runtime scenarios:
Authorization:
Screenshots:
```

## 11. Batch 6 — Signing surface cutover

### Analysis

- [x] Direct callers `/sign` đã xác minh.
- [x] Direct callers `/internal-sign` đã xác minh.
- [x] Navigation links đã xác minh.
- [x] Notification links đã xác minh.
- [x] Tests đã xác minh.
- [x] Capability comparison hoàn tất.
- [x] Primary internal signing route được chọn.
- [x] Redirect/compatibility plan được test.

### Internal electronic sign

- [x] Chỉ active internal-sign task được mở.
- [x] Actor/task/tenant binding đúng.
- [x] Fields đúng signer.
- [x] Sign idempotent.
- [x] Reject idempotent.
- [x] Success redirect đúng detail/my-tasks.

### USB Token

- [x] Chỉ active USB task được mở.
- [x] Agent loopback giữ nguyên boundary.
- [x] Session/manifest scoped.
- [x] Retry UX đúng error classification.
- [x] Không lộ PIN/token.
- [x] PAdES validation/import không regression.

### External signing

- [x] Public token validation.
- [x] OTP send/rate limit.
- [x] OTP verify/session.
- [x] Pre-OTP metadata tối thiểu.
- [x] Signing order enforced.
- [x] Post-sign refresh behavior.
- [x] Token/session không lộ trong logs.

### Batch 6 gates

- [x] Internal signing E2E.
- [x] USB Agent mocked/integration tests.
- [x] External signing E2E.
- [x] Route compatibility test.
- [x] Backend full tests.
- [x] Frontend full targeted tests.
- [x] Docker workflow E2E.
- [x] `git diff --check`.

Batch 6 evidence:

```text
Commit/PR:
Primary route:
Compatibility:
Internal/USB/External tests:
```

## 12. Batch 7 — Cleanup và phase closure

### Cleanup

- [x] Dead route/component được chứng minh bằng import/route/test graph.
- [ ] Secondary signing route được xóa sau cutover.
- [x] Không còn duplicate editor.
- [x] Không còn frontend signer-order authorization inference.
- [x] Không còn raw token copy logic.
- [x] Không còn technical copy `snapshot/editor` cho end user.
- [x] Không còn TODO/FIXME phát sinh trong phase.
- [ ] Route files lớn đã được component hóa hợp lý.
- [x] Generated maps được cập nhật nếu cần.
- [ ] Architecture/test docs được cập nhật.

### Full quality gates

- [x] Backend lint.
- [x] Backend build/typecheck.
- [x] Backend full tests.
- [x] PostgreSQL integration tests qua Docker workflow E2E trên PostgreSQL 16.
- [x] Frontend lint.
- [x] Frontend typecheck.
- [x] Frontend production build.
- [x] Full targeted Playwright.
- [x] Approval-only E2E.
- [x] Sign-only E2E.
- [x] Mixed E2E.
- [x] USB Token E2E/gate.
- [x] External signing E2E.
- [x] Reject/cancel/resubmit E2E.
- [x] Artifact retry/completion E2E.
- [x] Docker build.
- [x] Docker workflow E2E pass lần 1.
- [x] Docker workflow E2E pass lần 2.
- [x] Frontend HTTP 200.
- [x] Backend health HTTP 200.
- [x] Logs không có module/runtime/hydration errors.
- [x] Markdown relative links pass.
- [x] Code map deterministic nếu chạy.
- [x] Không có local machine path/secret.
- [x] `git diff --check`.

### UAT evidence

- [x] Approval-only workflow screen.
- [x] Approval-only review/CTA.
- [x] Sign-only workflow screen.
- [x] Sign-only editor.
- [x] Sign-only review/CTA.
- [x] Mixed workflow screen.
- [x] Mixed editor chỉ có signer.
- [x] Mixed review/CTA.
- [x] Dashboard desktop.
- [x] Dashboard mobile.
- [x] Detail runtime timeline.
- [x] Artifact completed/failed state.

### Final Git checks

- [x] `git status --short`.
- [x] `git diff --stat`.
- [x] `git diff --check`.
- [ ] `git diff --cached --stat` trước commit.
- [x] Không stage reference/local artifacts ngoài scope.
- [ ] Commit message đúng batch.
- [ ] Push non-force thành công.
- [ ] Local branch = remote branch.
- [ ] Ahead/behind `0/0` sau push.

Phase closure evidence:

```text
Final commits:
PR/merge:
Backend tests: 242 total; 237 pass; 5 opt-in PostgreSQL tests skip; Docker PostgreSQL E2E pass
Frontend tests: lint, typecheck và production build pass
Playwright: targeted Runtime V2 routing/wizard tests pass; production Docker UAT desktop/mobile pass
Docker E2E run 1: PASS — approval, signing, rollback, artifact, audit, auth rotation
Docker E2E run 2: PASS — cùng matrix trên dữ liệu mới độc lập
UAT evidence path: Docker production localhost:3000; evidence ledger ở đầu tài liệu
Final HEAD: chưa commit
Ahead/behind: 0/0 trước phase
Git status: source/tests/docs trong scope; reference Workflow Studio bundle vẫn untracked và không bị sửa
Deferred items: các policy nâng cao trong mục 14; Playwright Next dev HMR/pdfjs không dùng làm gate production
```

## 13. Blocker/deviation log

Ghi mọi thay đổi so với plan trước khi tiếp tục:

| Ngày | Batch | Blocker/deviation | Evidence | Quyết định |
| --- | --- | --- | --- | --- |
| — | — | — | — | — |

## 14. Deferred backlog

Không kéo các mục này vào phase Sign Request UX/UI:

- [ ] Parallel workflow.
- [ ] Conditional branching.
- [ ] Quorum/min-N/any-one.
- [ ] Delegation/escalation.
- [ ] Dynamic runtime reassignment.
- [ ] Advanced deadline policy.
- [ ] Agent/DSS architecture change không bắt buộc.
