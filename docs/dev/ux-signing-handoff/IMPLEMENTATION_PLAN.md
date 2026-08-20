# Sign Request Runtime V2 — UX/UI Implementation Plan

> Trạng thái: **Đã triển khai và chốt verification/UAT — chưa commit**
>
> Baseline đã đối chiếu: `main` tại `0d77da8`; local/origin `0/0` trước phase.
>
> Phạm vi: dashboard, create wizard, review, field editor, detail và các entry point ký của Sign Request
>
> Nguyên tắc checklist: chỉ đánh dấu `[x]` sau khi có source diff và bằng chứng verification tương ứng.

## 1. Mục tiêu

Nâng toàn bộ trải nghiệm Sign Request lên contract Workflow Runtime V2, đồng thời làm lại UX/UI theo bộ tham chiếu trong thư mục này.

Kết quả cuối cần đạt:

- Workflow chỉ có phê duyệt không đi qua editor đặt vị trí ký.
- Workflow có bước ký chỉ đưa signing participant vào editor.
- Người dùng luôn có màn kiểm tra cuối trước khi gửi.
- CTA phản ánh đúng cấu hình: gửi phê duyệt, gửi ký, hoặc gửi phê duyệt và ký.
- Dashboard và detail hiển thị bước Runtime V2 đang chạy, actor hiện tại và action hợp lệ.
- Frontend không tự quyết định actor, signing method hoặc quyền thao tác từ status projection.
- Các route ký điện tử nội bộ được cutover rõ ràng, không duy trì hai UI cùng trách nhiệm lâu dài.
- Giảm kích thước route component và context AI bằng typed DTO, hook và component dùng chung.

## 2. Ngoài phạm vi

Phase này không triển khai:

- Parallel workflow.
- Conditional branching.
- `any_one`, `min_n` hoặc quorum.
- Delegation, escalation hoặc runtime reassignment.
- Thay đổi Agent, USB PIN/private-key boundary.
- Thay đổi Gateway/DSS, PAdES hoặc TSA nếu contract hiện tại không bị lỗi.
- Cho phép UI tự thêm internal signer trái workflow snapshot.
- Refactor database/signing không cần thiết cho UX này.

Runtime tiếp tục là sequential và completion policy `ALL`.

## 3. UI reference được sử dụng

### 3.1. Quy trình áp dụng

Tham chiếu: [01-workflow-approval-only.jpg](./images/01-workflow-approval-only.jpg)

Áp dụng:

- Stepper ngang rõ trạng thái.
- Timeline workflow có thứ tự, actor, action type và SLA.
- Cảnh báo ngắn khi workflow không có bước ký.
- CTA ghi rõ bước tiếp theo.

Điều chỉnh theo source hiện tại:

- Không dùng enum minh họa `APPROVE`/`SIGN`.
- Dùng bốn step type thật: `APPROVAL`, `INTERNAL_ELECTRONIC_SIGN`, `USB_TOKEN_SIGN`, `EXTERNAL_SIGN`.
- Actor hiển thị từ draft workflow snapshot trước khi gửi; sau khi gửi dùng Runtime V2 participant/task snapshot.
- Với `EXTERNAL_SIGN`, phải có khu vực hoàn thiện external placeholder.

### 3.2. Thông báo và đính kèm

Tham chiếu: [02-notification-attachments.jpg](./images/02-notification-attachments.jpg)

Áp dụng:

- CC dạng searchable picker và chip.
- Lời nhắn có bộ đếm ký tự.
- Attachment có dropzone, tiến độ, dung lượng và thao tác xóa.
- Giữ state khi back/next hoặc retry.

Điều chỉnh theo source hiện tại:

- Storage CC vẫn dùng email nếu backend contract chưa đổi; tên/avatar chỉ là presentation từ directory tenant-scoped.
- Không hard-code giới hạn lệch backend. Frontend và backend phải dùng cùng giới hạn.
- `sign_requests.message` phải được nối xuyên suốt create/update/send; hiện create wizard chưa gửi trường này.

### 3.3. Kiểm tra và gửi

Tham chiếu: [03-review-submit.jpg](./images/03-review-submit.jpg)

Áp dụng:

- Readiness banner.
- Tóm tắt tài liệu, thời hạn, workflow, CC, message và attachment.
- Timeline đầy đủ theo snapshot.
- CTA cuối thay đổi theo workflow profile.
- Có xác nhận trước submit.

Điều chỉnh theo source hiện tại:

- Review là bước cuối cho cả approval-only và workflow có ký.
- Workflow có ký đi qua editor như một bước xen giữa “Thông báo & đính kèm” và “Kiểm tra và gửi”.
- Backend vẫn là nguồn validation cuối; readiness ở frontend chỉ là presentation.

### 3.4. Editor đặt vị trí ký

Tham chiếu: [04-signature-editor.jpg](./images/04-signature-editor.jpg)

Áp dụng:

- Full-width workspace, ẩn dashboard sidebar.
- Header sticky có tiến độ, lưu nháp và tiếp tục kiểm tra.
- Trái: signing participant và field count.
- Giữa: PDF viewer.
- Phải: field tools/properties; discussion có thể thu gọn.
- Danh sách vị trí đã đặt có jump-to-field.

Điều chỉnh theo source hiện tại:

- Field type thật hiện có: `signature`, `text`, `date`, `checkbox`.
- “Họ và tên” là preset của `text`, không tạo field type/database enum mới.
- Chỉ participant thuộc ba signing step type xuất hiện trong signer rail.
- Không dựa `role` hoặc tên participant để quyết định signing method.

## 4. Source hiện tại đã xác minh

### Frontend routes

- `frontend/app/(dashboard)/sign-requests/page.tsx`: dashboard/list; hiện còn suy luận lượt ký từ signer status/order.
- `frontend/app/(dashboard)/sign-requests/create/page.tsx`: wizard bốn bước; hiện tạo draft xong luôn chuyển editor.
- `frontend/app/(dashboard)/sign-requests/[id]/page.tsx`: detail; đã có status summary nhưng chưa có Runtime V2 timeline đầy đủ.
- `frontend/app/(dashboard)/sign-requests/[id]/editor/page.tsx`: field placement editor.
- `frontend/app/(dashboard)/sign-requests/[id]/sign/page.tsx`: một UI ký nội bộ.
- `frontend/app/(dashboard)/sign-requests/[id]/internal-sign/page.tsx`: UI ký nội bộ đầy đủ hơn, đang cùng tồn tại với `/sign`.

### Shared frontend

- `frontend/components/workflow/WorkflowPreview.tsx`
- `frontend/components/workflow/WorkflowCustomizer.tsx`
- `frontend/components/workflow/AdhocWorkflowBuilder.tsx`
- `frontend/components/workflow/WorkflowStatusPanel.tsx`
- `frontend/components/workflow/WorkflowRunHistory.tsx`
- `frontend/components/documents/CCEmailsSection.tsx`
- `frontend/components/documents/AttachmentsSection.tsx`
- `frontend/components/documents/SignersSection.tsx`
- `frontend/components/sign-requests/sign-request-discussion.tsx`

### Backend read/write paths

- `backend/src/modules/signRequests/signRequestQuery.service.ts`: list DTO.
- `backend/src/modules/signRequests/signRequestQueries.service.ts`: detail DTO và draft workflow snapshot.
- `backend/src/modules/signRequests/signRequestDraft.service.ts`: draft sign-request creation.
- `backend/src/modules/signRequests/signRequestFields.service.ts`: editor participants và field validation.
- `backend/src/modules/signRequests/signRequests.service.ts`: send, signing, lifecycle và dispatch.
- `backend/src/modules/documents/documentWorkflowOrchestrator.service.ts`: validate draft, snapshot và begin runtime.
- `backend/src/modules/workflows/workflowRuntime.service.ts`: orchestration source of truth.

### Khoảng trống hiện tại

- Create wizard luôn điều hướng editor, kể cả approval-only.
- Editor data còn trả cả approver và signer trong participant list.
- List tự tính “đến lượt ký” từ `signers.status/signing_order`.
- Detail chưa trả full current runtime instance/step/task/participant view.
- `validateSignFieldsIfNeeded` bỏ qua khi field count bằng 0; field requirement chưa theo step type.
- CC chỉ nhập email thủ công.
- Lời nhắn chưa được nối vào payload create wizard.
- Frontend hard-code giới hạn attachment; backend mới xác minh chắc chắn giới hạn dung lượng.
- Hai internal signing route chưa có cutover owner rõ ràng.

## 5. Quyết định kiến trúc

### 5.1. Workflow profile

Tạo helper thuần dùng chung ở frontend và policy tương ứng ở backend:

```ts
type WorkflowProfile = {
  hasApproval: boolean;
  hasSigning: boolean;
  hasInternalElectronicSign: boolean;
  hasUsbTokenSign: boolean;
  hasExternalSign: boolean;
  submitIntent: 'APPROVAL_ONLY' | 'SIGN_ONLY' | 'APPROVAL_AND_SIGN';
};
```

Mapping bắt buộc:

```ts
hasApproval = steps.some(step => step.step_type === 'APPROVAL');
hasSigning = steps.some(step => [
  'INTERNAL_ELECTRONIC_SIGN',
  'USB_TOKEN_SIGN',
  'EXTERNAL_SIGN',
].includes(step.step_type));
```

Không suy luận từ workflow name, step name, signer count hoặc badge UI.

### 5.2. Source of truth theo lifecycle

| Thời điểm | Source hiển thị/cấu hình |
| --- | --- |
| Trước khi tạo draft | Workflow template hoặc customized/adhoc working copy |
| Draft đã tạo, chưa gửi | Per-document workflow snapshot + draft signer/field bindings |
| Đã gửi | Runtime V2 instance, instance step, participant và task |
| Trạng thái document/sign-request | Projection/lifecycle display, không quyết định actor/action |

### 5.3. Điều hướng mục tiêu

```text
/sign-requests/create
  1. Tài liệu
  2. Quy trình
  3. Thông báo & đính kèm
       |
       |-- approval-only --> persist draft --> 4. Kiểm tra và gửi
       |
       `-- có signing -----> persist draft --> /sign-requests/:id/editor
                                                  |
                                                  `--> /sign-requests/create?signRequestId=:id&step=review
                                                         4. Kiểm tra và gửi
```

CTA cuối:

| Profile | CTA |
| --- | --- |
| Approval only | `Gửi phê duyệt` |
| Sign only | `Gửi ký` |
| Approval + sign | `Gửi phê duyệt và ký` |

Sau submit thành công chuyển tới `/sign-requests/:id`, không quay về editor hoặc phụ thuộc toast.

### 5.4. Action contract

List/detail không tự dựng action từ projection. Backend trả presentation-neutral contract:

```ts
type AvailableAction =
  | 'EDIT_DRAFT'
  | 'PLACE_FIELDS'
  | 'SEND'
  | 'CANCEL'
  | 'ARCHIVE'
  | 'REMIND'
  | 'APPROVE'
  | 'REJECT'
  | 'INTERNAL_SIGN'
  | 'USB_TOKEN_SIGN'
  | 'RETRY_ARTIFACT'
  | 'VIEW';
```

Backend tính action từ tenant, authorization, request lifecycle và active Runtime V2 task. Frontend chỉ render.

### 5.5. Không lộ token

- Bỏ logic dashboard tải detail rồi copy raw `signing_token`.
- Nếu cần chia sẻ lại link external signing, tạo command backend có authorization và audit; không trả token của signer khác trong list DTO.
- Không log token, OTP, PIN, document bytes hoặc credential material.

## 6. Kế hoạch triển khai

## Batch 0 — Contract và characterization

Mục tiêu: khóa behavior hiện tại và tạo contract đủ cho UI mới trước khi đổi layout.

### Backend

- [ ] Thêm unit test cho workflow profile với đủ bốn Runtime V2 step type.
- [ ] Characterize ba flow: approval-only, sign-only, mixed.
- [ ] Characterize external placeholder resolution.
- [ ] Characterize field validation theo signing method hiện tại.
- [ ] Xác minh server-side idempotency của create draft/send.
- [ ] Nếu chưa có creation idempotency durable, đề xuất migration additive nullable key + tenant unique constraint trong PR riêng trước khi dùng.
- [ ] Bổ sung `available_actions` cho list/detail DTO.
- [ ] Bổ sung lightweight `execution_summary` cho list.
- [ ] Bổ sung full `runtime_execution` cho detail.
- [ ] Giữ mọi query tenant-scoped và kiểm tra authorization trước khi trả actor/task.

### Frontend

- [ ] Tạo typed DTO cho workflow profile, execution summary và available actions.
- [ ] Tạo helper CTA thuần, không phụ thuộc component.
- [ ] Tạo characterization test cho route hiện tại trước khi thay navigation.

### Verification

- [ ] Backend unit tests.
- [ ] PostgreSQL integration cho tenant/task/read-model.
- [ ] Frontend unit/Playwright contract tests.
- [ ] `git diff --check`.

### Exit criteria

- API có thể nói chính xác workflow profile, bước active, actor và action hợp lệ mà UI không cần suy luận.

## Batch 1 — Create wizard shell và state model

Mục tiêu: đưa create UX theo ba ảnh đầu, chưa thay editor.

### UI

- [ ] Stepper: `Tài liệu` → `Quy trình` → `Thông báo & đính kèm` → `Kiểm tra và gửi`.
- [ ] Đồng bộ visual token với Workflow Studio: header, step state, card, CTA và responsive spacing.
- [ ] Tách wizard state thành typed reducer/hook, không tiếp tục dồn logic vào route file.
- [ ] Back/next giữ toàn bộ file metadata, workflow working copy, external signer, CC, message và attachment.
- [ ] Có unsaved-change guard.
- [ ] Loading/error hiển thị tại vùng action.

### Tài liệu

- [ ] Giữ new/revision intake hiện tại.
- [ ] Hiển thị file name, size, type và validity.
- [ ] Không làm mất revision source khi chuyển bước.

### Quy trình

- [ ] Dùng layout từ `01-workflow-approval-only.jpg`.
- [ ] Hiển thị step name, actor, email/phòng ban/chức danh, action badge và SLA.
- [ ] Hiển thị ba signing badge riêng, không gom thành “SIGN”.
- [ ] Approval-only có callout “không có bước ký”.
- [ ] Flexible mode chỉ sửa working snapshot; template gốc không đổi.
- [ ] Strict mode chỉ preview.
- [ ] Adhoc chỉ xuất hiện khi document type policy cho phép.
- [ ] External placeholder có form hoàn thiện name/email/org/role.
- [ ] Internal participant không có nút thêm/xóa thủ công.

### Thông báo và đính kèm

- [ ] Nâng `CCEmailsSection` thành searchable tenant user picker + nhập external email.
- [ ] Chip hiển thị avatar/name/email nếu là internal user.
- [ ] CC không tạo task hoặc participant.
- [ ] Thêm `message` textarea và counter; xác định/enforce một giới hạn chung frontend/backend.
- [ ] Nâng attachment thành dropzone có upload/error state.
- [ ] Xác minh và enforce cùng giới hạn file count/size/type ở backend.

### Verification

- [ ] Wizard state component tests.
- [ ] Keyboard navigation và focus.
- [ ] Responsive 1920×1080, 1366×768, tablet và mobile.
- [ ] Frontend lint/typecheck/build.
- [ ] Targeted Playwright.

### Exit criteria

- Ba bước đầu dùng được, không mất state, workflow profile và external placeholder hiển thị đúng.

## Batch 2 — Conditional editor và review-before-send

Mục tiêu: sửa triệt để lỗi approval-only vào editor và đặt review sau editor cho signing flow.

### Persist draft

- [ ] Continue từ bước 3 tạo/cập nhật một draft package duy nhất.
- [ ] Chống double-click ở client.
- [ ] Retry sau network ambiguity không tạo duplicate nếu backend có idempotency key.
- [ ] Lưu CC, message và attachment cùng draft lifecycle.

### Routing

- [ ] Approval-only đi thẳng bước review.
- [ ] Signing flow đi editor.
- [ ] Editor “Tiếp tục kiểm tra” quay về đúng draft review.
- [ ] Back từ editor về wizard giữ field đã lưu và các state khác.
- [ ] Thay đổi document/workflow có khả năng invalid field phải cảnh báo trước khi clear/rebuild.

### Review

- [ ] Dùng layout từ `03-review-submit.jpg`.
- [ ] Hiển thị document metadata, validity, workflow timeline, CC, message và attachments.
- [ ] Hiển thị signing participant và field readiness nếu có signing.
- [ ] CTA theo `submitIntent`.
- [ ] Approval-only không hiển thị field count/error.
- [ ] Submit gọi backend send một lần và chuyển detail khi thành công.
- [ ] Không dùng toast làm navigation state.

### Field requirement decision gate

- [ ] Xác minh phương thức nào bắt buộc field placement.
- [ ] Backend trả field requirement theo signer/task/method.
- [ ] Không áp một rule chung nếu external/internal/USB contract khác nhau.
- [ ] Nếu method yêu cầu field: thiếu field phải trả signer cụ thể và stable error code.
- [ ] Nếu method không yêu cầu field: review không chặn giả.

### Verification

- [ ] Approval-only: không request editor route.
- [ ] Sign-only: editor → review → send.
- [ ] Mixed: editor chỉ có signer → review → send.
- [ ] Back/forward giữ state.
- [ ] Duplicate submit/retry test.
- [ ] Backend authoritative validation test.

### Exit criteria

- Không còn `0 người ký / 0 vị trí ký` với approval-only; mọi flow đều review trước send.

## Batch 3 — Signature editor UX

Mục tiêu: áp dụng `04-signature-editor.jpg` mà không phá field/storage/signing contract.

### Data boundary

- [ ] Editor DTO chỉ trả field-eligible signing participant cho signer rail.
- [ ] Có thể trả approval participant trong audit/context riêng nhưng không trộn vào signer list.
- [ ] Mỗi signer có explicit signing method từ snapshot/task binding.
- [ ] Field save tenant-scoped và signer-bound.

### Layout

- [ ] Ẩn dashboard sidebar ở editor route.
- [ ] Header: back, document, field progress, save draft, continue review.
- [ ] Left rail: signer identity, email, method, order, required field progress.
- [ ] PDF là vùng ưu tiên ở 1366px.
- [ ] Right panel: tools và selected field properties.
- [ ] Discussion dùng collapsible drawer/panel.
- [ ] “Vị trí đã đặt” jump đúng page/field.

### Field behavior

- [ ] Giữ `signature`, `text`, `date`, `checkbox`.
- [ ] “Họ và tên” dùng `text` preset.
- [ ] Drag, resize, delete và required flag giữ coordinate ratio hiện tại.
- [ ] Undo/redo là client working history; save vẫn gửi snapshot field hợp lệ.
- [ ] Không đặt field cho approver.
- [ ] Không đặt field signer A cho signer B.
- [ ] USB Token field giữ đúng workflow task binding.

### Verification

- [ ] Coordinate/bounds tests.
- [ ] Field access policy tests.
- [ ] Editor signer filtering test.
- [ ] 1366×768 không che CTA/tool.
- [ ] PDF multi-page, zoom, resize và jump-to-field.
- [ ] Frontend production build + Docker build.

### Exit criteria

- Editor chỉ hiển thị người ký thật, field readiness rõ và tất cả field binding được backend xác nhận.

## Batch 4 — Sign Request Dashboard Runtime V2

Mục tiêu: thay dashboard lớn hiện tại bằng read-model rõ, responsive và ít context.

### UI

- [ ] Header và primary CTA “Tạo trình ký”.
- [ ] KPI: nháp, chờ tôi, đang xử lý, hoàn tất, artifact lỗi.
- [ ] Filter theo runtime state, current step type, document type và thời gian.
- [ ] Search theo document number/title.
- [ ] Row/card hiển thị document, workflow run, current step, active actor, deadline và total progress.
- [ ] Desktop table; mobile cards dùng cùng data/component.
- [ ] Action menu chỉ render `available_actions`.
- [ ] Không fetch detail từng row để lấy token/action.
- [ ] Pagination stats lấy từ backend total, không tính từ page hiện tại.

### Component split

- [ ] `SignRequestDashboardHeader`
- [ ] `SignRequestKpis`
- [ ] `SignRequestFilters`
- [ ] `SignRequestTable`
- [ ] `SignRequestCard`
- [ ] `SignRequestActions`
- [ ] `useSignRequestListQuery`

### Verification

- [ ] List DTO contract tests.
- [ ] Filter/pagination test.
- [ ] Owner/participant role views.
- [ ] Không lộ signing token trong response/UI.
- [ ] Desktop/mobile Playwright.

### Exit criteria

- Dashboard không còn suy luận lượt ký từ signer order/status và route file giảm đáng kể kích thước.

## Batch 5 — Detail cockpit Runtime V2

Mục tiêu: `/sign-requests/:id` là màn canonical theo dõi và hành động.

### Layout

- [ ] Header: document, request ID, runtime state, current action.
- [ ] Document preview với loading/error/download phù hợp quyền.
- [ ] Runtime timeline gồm instance step, participant, task state và timestamps.
- [ ] Panel participant hiển thị avatar/name/email/org/method.
- [ ] Tabs: tổng quan, quy trình, phiên bản, thảo luận, audit/history.
- [ ] Artifact state/retry nằm trong detail.
- [ ] Action bar render từ `available_actions`.

### Route ownership

- [ ] List điều hướng mặc định tới `/sign-requests/:id`.
- [ ] `/documents/:id/flow` giữ compatibility trong giai đoạn chuyển đổi.
- [ ] Sau verification, xác định phần nào redirect hoặc chỉ còn document dossier history.
- [ ] Không xóa compatibility route khi chưa kiểm tra link/test/navigation.

### Verification

- [ ] Approval-only runtime timeline.
- [ ] Mixed approval/signing timeline.
- [ ] Rejected/cancelled/resubmitted runs.
- [ ] Artifact generating/failed/completed.
- [ ] Tenant/read authorization.

### Exit criteria

- Người dùng nhìn được “đang ở bước nào, ai đang xử lý, action nào hợp lệ” từ Runtime V2 truth.

## Batch 6 — Signing surface cutover

Mục tiêu: một entry point rõ cho mỗi signing method, không duy trì hai internal signing UI trùng trách nhiệm.

### Analysis gate

- [ ] Dùng import/route/test graph xác định callers của `/sign` và `/internal-sign`.
- [ ] So sánh capability: appearance, fields, reject, PDF viewer, task binding, success redirect.
- [ ] Chọn primary implementation.
- [ ] Tạo redirect/compatibility test trước khi xóa secondary implementation.

### Internal electronic sign

- [ ] Chỉ mở từ active `INTERNAL_ELECTRONIC_SIGN` task/action.
- [ ] Field hiển thị đúng signer binding.
- [ ] Sign/reject idempotent và tenant/task scoped.

### USB Token

- [ ] Chỉ mở từ active `USB_TOKEN_SIGN` task/action.
- [ ] Giữ Agent loopback, session/manifest và retry UX.
- [ ] Không hiển thị/log PIN hoặc raw agent token.

### External signing

- [ ] Giữ public token/OTP/session lifecycle.
- [ ] Pre-OTP metadata tối thiểu.
- [ ] Post-OTP chỉ trả current signer/document data cần thiết.

### Verification

- [ ] Internal electronic E2E.
- [ ] USB Token Agent mocked + Docker/backend tests.
- [ ] External OTP/order/session E2E.
- [ ] Route compatibility tests.

### Exit criteria

- Mỗi Runtime V2 signing task có đúng một primary UX path và boundary không bị nới.

## Batch 7 — Cleanup và phase closure

- [ ] Xóa component/helper dead chỉ sau import/route/test verification.
- [ ] Xóa route ký secondary sau cutover và compatibility window đã đạt.
- [ ] Tách route component lớn thành feature components/hooks.
- [ ] Chuẩn hóa Vietnamese labels và loại bỏ kỹ thuật ngữ `snapshot/editor` khỏi end-user copy.
- [ ] Cập nhật architecture/test docs và generated maps.
- [ ] Chụp UAT evidence theo ba workflow profile và bốn màn reference.
- [ ] Chạy code map hai lần và xác nhận deterministic nếu generated docs thay đổi.
- [ ] `git diff --check`.

## 7. API/read-model đề xuất

Ưu tiên mở rộng endpoint hiện có, không tạo endpoint mới nếu không cần.

### List item

```ts
type SignRequestListItem = {
  id: number;
  document: {
    id: number;
    title: string;
    document_number: string | null;
    document_type: string | null;
  };
  projection_status: string;
  execution_summary: {
    runtime_instance_id: number | null;
    run_number: number | null;
    runtime_status: string | null;
    current_step: {
      id: number;
      order: number;
      name: string;
      step_type: 'APPROVAL' | 'INTERNAL_ELECTRONIC_SIGN' | 'USB_TOKEN_SIGN' | 'EXTERNAL_SIGN';
    } | null;
    active_actors: Array<{ id: number | null; name: string; email: string | null }>;
    completed_tasks: number;
    total_tasks: number;
  };
  available_actions: AvailableAction[];
};
```

### Detail runtime execution

```ts
type RuntimeExecutionView = {
  instance_id: number;
  run_number: number;
  runtime_status: string;
  steps: Array<{
    id: number;
    order: number;
    name: string;
    step_type: string;
    status: string;
    participants: Array<{
      id: number;
      name: string;
      email: string | null;
      source_type: string;
      task_id: number;
      task_status: string;
      signing_method: string | null;
      acted_at: string | null;
    }>;
  }>;
};
```

DTO không trả PIN, OTP, signing token, agent token, storage key hoặc raw document bytes.

## 8. Test matrix cuối phase

| Scenario | Create | Editor | Review CTA | Runtime/detail | Artifact |
| --- | --- | --- | --- | --- | --- |
| Approval only | Có | Bỏ qua | Gửi phê duyệt | Approval tasks tuần tự | Final artifact sau runtime complete |
| Internal electronic only | Có | Có | Gửi ký | Internal sign task | Signed artifact |
| USB Token only | Có | Có | Gửi ký | USB task/Agent session | PAdES validated artifact |
| External only | Có external placeholder | Có nếu method yêu cầu field | Gửi ký | Public signer task | Signed artifact |
| Approval + internal sign | Có | Chỉ signer | Gửi phê duyệt và ký | Approval rồi signing | Final artifact sau runtime complete |
| Approval + USB + external | Có | Chỉ signing participants | Gửi phê duyệt và ký | Đúng step/order | Final artifact sau task cuối |
| Reject | Có | Theo draft state | Không duplicate | Runtime rejected | Không finalize |
| Cancel/resubmit | Resume | Field policy rõ | Send run mới | Giữ run cũ | Không mất history |
| Artifact failure | N/A | N/A | N/A | Runtime complete/projection failed | Retry có quyền |

## 9. Quality gates

Mỗi batch chạy gate theo phạm vi; trước phase closure chạy toàn bộ:

- [ ] Backend lint.
- [ ] Backend build/typecheck.
- [ ] Backend full unit/contract tests.
- [ ] PostgreSQL integration cho runtime/read-model/tenant/idempotency.
- [ ] Frontend lint.
- [ ] Frontend typecheck.
- [ ] Frontend production build.
- [ ] Targeted Playwright cho từng batch.
- [ ] Full sign-request golden paths.
- [ ] Docker backend/frontend build.
- [ ] Docker workflow E2E ít nhất hai lượt liên tiếp.
- [ ] HTTP health và runtime/module/hydration logs sạch.
- [ ] Accessibility: keyboard, focus, label, aria-live, contrast.
- [ ] Responsive: 1920×1080, 1366×768, tablet, mobile.
- [ ] Không có secret/token/PIN/local path trong output hoặc logs.
- [ ] `git diff --check`.

## 10. File impact dự kiến

### Chắc chắn chạm

- `frontend/app/(dashboard)/sign-requests/page.tsx`
- `frontend/app/(dashboard)/sign-requests/create/page.tsx`
- `frontend/app/(dashboard)/sign-requests/[id]/page.tsx`
- `frontend/app/(dashboard)/sign-requests/[id]/editor/page.tsx`
- `frontend/components/documents/CCEmailsSection.tsx`
- `frontend/components/documents/AttachmentsSection.tsx`
- `frontend/components/workflow/WorkflowPreview.tsx`
- `backend/src/modules/signRequests/signRequestQuery.service.ts`
- `backend/src/modules/signRequests/signRequestQueries.service.ts`
- `backend/src/modules/signRequests/signRequestFields.service.ts`
- `backend/src/modules/signRequests/signRequests.service.ts`
- Test tương ứng trong `backend/tests/` và `frontend/tests/`.

### Chỉ chạm khi contract verification yêu cầu

- `backend/src/modules/signRequests/signRequestDraft.service.ts`
- `backend/src/modules/documents/documentWorkflowOrchestrator.service.ts`
- `backend/src/modules/documents/documents.service.ts`
- `frontend/app/(dashboard)/sign-requests/[id]/sign/page.tsx`
- `frontend/app/(dashboard)/sign-requests/[id]/internal-sign/page.tsx`
- `frontend/app/(dashboard)/layout.tsx`
- Prisma schema/migration chỉ khi cần durable idempotency key hoặc invariant mới đã được review.

## 11. Các decision gate cần chốt trước khi code batch tương ứng

### Đã chọn trong plan

- [x] Dùng bốn Runtime V2 step type thật.
- [x] Approval-only bỏ qua editor.
- [x] Signing flow review sau editor.
- [x] External placeholder được hoàn thiện trong bước Quy trình.
- [x] “Họ và tên” dùng `text` preset.
- [x] Dashboard/detail render backend `available_actions`.
- [x] Editor ẩn dashboard sidebar.
- [x] `/sign-requests/:id` là detail canonical sau submit.

### Phải xác minh từ behavior/test trước khi quyết định implementation

- [x] Field placement: USB Token bắt buộc đúng một signature field; internal electronic/external đang optional theo contract hiện hành.
- [x] Phase này dùng transaction/runtime idempotency hiện có và client submit lock; không thêm migration idempotency key.
- [x] Attachment authoritative: backend và frontend cùng giới hạn 5 file, 10 MB/file và allow-list extension.
- [x] `/internal-sign` là primary route; `/sign` chỉ còn server compatibility redirect.
- [x] `/documents/:id/flow` tiếp tục giữ compatibility cho document dossier/history.

## 12. Definition of Done

Phase chỉ được đánh dấu hoàn tất khi:

- [x] Approval-only không bao giờ mở editor.
- [x] Editor không hiển thị approver trong signer rail.
- [x] CTA đúng cho approval-only, sign-only và mixed.
- [x] External placeholder được resolve rõ trước draft/send.
- [x] Back/next/editor/review không mất state đã lưu.
- [x] Backend chặn field/task/tenant mismatch.
- [x] Dashboard/detail không suy luận action từ projection.
- [x] Không lộ raw signing token.
- [x] Internal electronic, USB Token và external signing không regression.
- [x] Toàn bộ gate bắt buộc pass.
- [x] Có UAT evidence cho ba profile và bốn màn reference.
- [x] Không còn TODO hoặc route/component tạm phát sinh trong phase.
