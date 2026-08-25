# Roadmap ủy quyền phê duyệt và ủy quyền ký

## 1. Mục tiêu

Xây dựng cơ chế ủy quyền có thời hạn cho Runtime V2, gồm hai nghiệp vụ tách biệt:

1. `APPROVAL_DELEGATION`: cấp quyền cho một người khác phê duyệt thay trong phạm vi được cấu hình; mặc định không yêu cầu văn bản ký số, nhưng tenant có thể yêu cầu quy trình xác nhận nội bộ.
2. `SIGNING_AUTHORITY`: cho phép một người khác trở thành người ký thực tế bằng chứng thư của chính họ; chỉ có hiệu lực sau khi có văn bản ủy quyền đã ký và được backend xác minh.

Mục tiêu kiến trúc là giữ nguyên người được phân công gốc trong snapshot Runtime V2, đồng thời biểu diễn rõ:

- ai là người có thẩm quyền gốc;
- ai là người thực hiện thay;
- căn cứ ủy quyền nào cho phép hành động;
- phạm vi và thời điểm hành động;
- chứng thư nào đã thực hiện chữ ký thực tế.

Không cho phép người nhận ủy quyền sử dụng PIN, private key, USB Token hoặc giả lập chữ ký của người ủy quyền.

## 2. Giá trị sản phẩm

### 2.1. Giá trị vận hành

- Tránh treo hồ sơ khi người duyệt/người ký nghỉ phép, thai sản hoặc công tác.
- Không cần sửa workflow template rồi ghi nhớ sửa lại sau thời gian vắng mặt.
- Có thể xử lý task đang chờ theo policy rõ ràng, thay vì script hoặc chỉnh database thủ công.
- Giữ SLA phê duyệt, thanh toán, hợp đồng và phát hành văn bản.
- Hiển thị rõ “thực hiện thay ai” trong Công việc của tôi, lịch sử tài liệu và thông báo.

### 2.2. Giá trị kiểm soát và tuân thủ

- Không âm thầm đổi participant đã snapshot.
- Mọi hành động có principal, actual actor, grant, scope và thời điểm kiểm tra.
- Ủy quyền ký được liên kết với một `document_version` bất biến và hash đã xác minh.
- Chữ ký PAdES vẫn phản ánh đúng chứng thư của người ký thực tế.
- Thu hồi/hết hạn làm mất quyền ngay, nhưng không đảo ngược hành động đã commit hợp lệ.

### 2.3. Ước lượng ưu tiên

| Hạng mục | Giá trị | Khả thi | Thứ tự |
| --- | ---: | ---: | ---: |
| Ủy quyền phê duyệt có thời hạn | 9/10 | 8/10 | 1 |
| Chuyển task phê duyệt đang chờ | 8/10 | 6/10 | 2 |
| Self-service và phê duyệt yêu cầu ủy quyền | 7/10 | 8/10 | 3 |
| Ủy quyền ký nội bộ có văn bản căn cứ | 7/10 | 6/10 | 4 |
| Thay external signer/External USB | 5/10 | 4/10 | 5 |

## 3. Quyết định kiến trúc

### 3.1. Không thêm loại workflow step mới

Giữ nguyên bốn loại step Runtime V2:

- `APPROVAL`;
- `INTERNAL_ELECTRONIC_SIGN`;
- `USB_TOKEN_SIGN`;
- `EXTERNAL_SIGN`.

Ủy quyền là một lớp authorization/runtime actor binding, không phải một loại step.

### 3.2. Không sửa participant gốc

`workflow_instance_participants` tiếp tục là snapshot bất biến của người được phân công khi submit.

Ví dụ:

- principal gốc: chị Thanh;
- actual actor theo ủy quyền: anh Val;
- task vẫn thuộc participant của chị Thanh;
- một task delegation binding cấp quyền hành động cho anh Val trong thời gian hợp lệ.

Không update ngầm `workflow_instance_participants.user_id` từ Thanh sang Val.

### 3.3. Phê duyệt thay khác với ký thay

| Thuộc tính | Ủy quyền phê duyệt | Ủy quyền ký |
| --- | --- | --- |
| Mục đích | Quyền thao tác nghiệp vụ nội bộ | Thẩm quyền tạo chữ ký trên tài liệu |
| Bằng chứng mặc định | Grant + audit; có thể cần quản lý xác nhận | Văn bản ủy quyền đã ký và xác minh |
| Người xuất hiện trong hành động | Val phê duyệt thay Thanh | Val là người ký thực tế |
| Chứng thư sử dụng | Không áp dụng | Chứng thư của Val |
| Hiệu lực | Theo thời gian/scope của grant | Chỉ sau khi evidence đạt policy |
| Runtime | Actor binding trên task `APPROVAL` | Thay signer có kiểm soát trên signing task |

### 3.4. Default policy

- Chỉ hỗ trợ ủy quyền trực tiếp một cấp; không chain delegation trong MVP.
- Không cho tự ủy quyền cho chính mình.
- Không cho grant chồng lấn cùng principal, loại và scope trong cùng khoảng thời gian.
- Trong thời gian ủy quyền, delegate có quyền hành động; principal chỉ xem read-only và có thể yêu cầu thu hồi nếu policy cho phép.
- Quyền được kiểm tra lại tại thời điểm mutation, không chỉ khi task xuất hiện trên UI.
- Hành động commit hợp lệ trước thời điểm hết hạn vẫn giữ nguyên giá trị.

## 4. Phạm vi MVP và ngoài phạm vi

### 4.1. MVP ủy quyền phê duyệt

- Admin tạo, sửa trước hiệu lực, thu hồi và xem lịch sử grant.
- Principal và delegate là internal active user cùng tenant.
- Scope theo workflow, loại văn bản và phòng ban.
- Thời gian bắt đầu/kết thúc tuyệt đối.
- Lựa chọn áp dụng cho task đang chờ.
- Task được kích hoạt trong thời gian grant sẽ cấp quyền cho delegate.
- Công việc của tôi, notification, email và audit hiển thị “phê duyệt thay”.
- Hết hạn/thu hồi trả task chưa xử lý về principal.

### 4.2. MVP ủy quyền ký nội bộ

- Chỉ hỗ trợ `USB_TOKEN_SIGN` nội bộ trước.
- Văn bản ủy quyền được tạo từ mẫu hoặc upload PDF.
- Principal ký văn bản ủy quyền bằng USB Token/PAdES theo policy tenant.
- Grant chỉ `ACTIVE` sau khi evidence được import thành immutable version và validation đạt.
- Delegate ký tài liệu đích bằng USB Token/chứng thư của chính mình.
- Workflow/template phải cho phép thay thế người ký.
- Không thay signer nếu USB result đã `result_received` hoặc đang được worker xử lý.

### 4.3. Ngoài phạm vi ban đầu

- Chained delegation hoặc sub-delegation.
- Ủy quyền theo biểu thức dữ liệu tự do.
- Hạn mức tiền nếu tài liệu chưa có trường số tiền authoritative có cấu trúc.
- Tự suy diễn scope từ tiêu đề/nội dung PDF.
- Cho delegate dùng certificate/token của principal.
- Cloud/remote signing hoặc mobile USB signing.
- External signing authority trước khi external USB actor-neutral core hoàn tất.
- Tư vấn/kết luận pháp lý dùng chung cho mọi tenant; policy phải được tổ chức vận hành phê duyệt.

## 5. Vị trí menu và UX

### 5.1. Menu chính

Thêm mục:

> Tổ chức → Ủy quyền xử lý

Đặt cạnh `Cơ cấu tổ chức` và `Người dùng`, không đặt dưới `Quy trình phê duyệt`, vì grant là chính sách nhân sự/thẩm quyền có thời hạn và có thể áp dụng cho nhiều workflow.

### 5.2. Danh sách grant

Hiển thị:

- loại `Phê duyệt` hoặc `Ký tài liệu`;
- người ủy quyền;
- người nhận;
- scope;
- thời gian;
- trạng thái;
- evidence document đối với signing authority;
- số task đã áp dụng;
- người tạo/thu hồi.

Bộ lọc tối thiểu:

- trạng thái `DRAFT`, `PENDING_EVIDENCE`, `SCHEDULED`, `ACTIVE`, `EXPIRED`, `REVOKED`, `CANCELLED`;
- principal/delegate;
- loại grant;
- khoảng thời gian;
- workflow/document type/department.

### 5.3. Form tạo grant

Trường chung:

- loại ủy quyền;
- người ủy quyền;
- người nhận;
- ngày giờ bắt đầu/kết thúc theo timezone tenant;
- phạm vi;
- lý do;
- chuyển task đang chờ;
- ghi chú nội bộ.

Nếu chọn `Ký tài liệu`, hiển thị thêm:

- tạo văn bản từ mẫu hoặc upload PDF;
- phương thức ký evidence;
- những người phải ký/xác nhận;
- policy PAdES;
- trạng thái evidence;
- link xem immutable version đã ký.

Nút `Kích hoạt` không được bật cho signing authority khi evidence chưa đạt policy.

### 5.4. Công việc của tôi

Task của delegate hiển thị badge:

> Duyệt thay chị Thanh · Ủy quyền DLG-2026-0012

Task của principal hiển thị read-only:

> Đã ủy quyền cho anh Val đến 31/12/2026

Signing task hiển thị thêm link `Xem văn bản ủy quyền` trước khi người nhận tạo USB session.

### 5.5. Self-service phase sau

Thêm:

> Tài khoản → Ủy quyền của tôi

Tenant policy quyết định:

- grant phê duyệt có hiệu lực ngay;
- cần quản lý/admin phê duyệt;
- chỉ admin được tạo;
- signing authority luôn phải hoàn tất evidence workflow.

## 6. Data model đề xuất

### 6.1. `delegation_grants`

Các trường chính:

- `id`: UUID/random ID;
- `tenant_id`;
- `grant_type`: `APPROVAL_DELEGATION | SIGNING_AUTHORITY`;
- `principal_user_id`;
- `delegate_user_id`;
- `status`;
- `starts_at`, `ends_at`;
- `transfer_existing_tasks`;
- `reason`;
- `created_by`, `approved_by`, `revoked_by`;
- `activated_at`, `expired_at`, `revoked_at`, `revoke_reason`;
- `evidence_document_id`, `evidence_version_id`, `evidence_sha256` nullable;
- `version` cho compare-and-set;
- timestamps.

Tenant-aware FK phải ngăn principal, delegate, evidence và creator thuộc tenant khác.

### 6.2. `delegation_scopes`

Mỗi grant có một hoặc nhiều scope normalized:

- `delegation_grant_id`, `tenant_id`;
- `workflow_id` nullable;
- `document_type_id` nullable;
- `department_id` nullable;
- `step_type`;
- `max_amount`, `currency` chỉ bật khi có authoritative structured amount;
- `scope_hash` để chống scope trùng/chồng lấn và hỗ trợ idempotency.

Không lưu scope dưới dạng label do frontend gửi.

### 6.3. `workflow_task_delegations`

Binding runtime giữa grant và task:

- `tenant_id`;
- `workflow_task_id`;
- `delegation_grant_id`;
- `principal_participant_id`;
- `delegate_user_id`;
- `status`: `ACTIVE | CONSUMED | RELEASED | REVOKED`;
- `bound_at`, `consumed_at`, `released_at`, `release_reason`;
- `binding_key` unique/idempotent.

Một task chỉ có tối đa một binding `ACTIVE`.

### 6.4. Actual actor và evidence trên action

Giữ `document_approvals.approver_user_id` là principal tương thích hiện tại và bổ sung additive:

- `performed_by_user_id`;
- `delegation_grant_id`;
- `workflow_task_delegation_id`.

Đối với signing projection cần lưu:

- original/principal signer;
- actual/replacement signer;
- delegation grant/evidence version;
- certificate fingerprint của actual signer.

Audit/outbox payload snapshot các ID này, không chỉ resolve lại grant sau này.

## 7. State machine của grant

```text
DRAFT
  ├─ approval delegation hợp lệ → SCHEDULED | ACTIVE
  └─ signing authority → PENDING_EVIDENCE

PENDING_EVIDENCE
  ├─ evidence ký + validation đạt → SCHEDULED | ACTIVE
  ├─ evidence fail permanent → CANCELLED
  └─ người tạo hủy → CANCELLED

SCHEDULED
  ├─ đến starts_at → ACTIVE
  ├─ thu hồi trước hiệu lực → REVOKED
  └─ hủy → CANCELLED

ACTIVE
  ├─ đến ends_at → EXPIRED
  └─ thu hồi → REVOKED
```

Quy tắc:

- Mọi transition dùng CAS theo `id + status + version`.
- Không state terminal nào quay lại active; gia hạn tạo revision/grant mới hoặc dùng explicit amendment policy.
- `SIGNING_AUTHORITY` không được đi vào `ACTIVE` nếu thiếu evidence version/hash hoặc validation proof.
- Worker expiry chỉ chuyển grant theo database time, không tin thời gian client.
- Time boundary dùng `[starts_at, ends_at)` để tránh hai grant cùng hợp lệ tại đúng thời điểm kết thúc.

## 8. Luồng ủy quyền phê duyệt

### 8.1. Tạo grant

1. Actor có permission tạo grant gửi principal, delegate, time range và scope.
2. Backend derive tenant từ auth, resolve toàn bộ ID tenant-scoped.
3. Validate active users, không self/cycle/overlap và scope hợp lệ.
4. Lưu grant, scopes, audit và outbox notification cùng transaction.
5. Grant trở thành `SCHEDULED` hoặc `ACTIVE` tùy thời gian.

### 8.2. Task phát sinh hoặc được kích hoạt

1. Runtime tạo task/participant theo template snapshot như hiện tại.
2. Khi task `APPROVAL` chuyển `ACTIVE`, resolver tìm grant `ACTIVE` theo principal, tenant, step type và scope.
3. Nếu khớp, tạo `workflow_task_delegations` idempotent.
4. Notification/outbox gửi cho delegate; principal nhận thông báo read-only theo policy.
5. Nếu không khớp, task tiếp tục thuộc principal như hiện tại.

Task được submit trước khi grant bắt đầu nhưng chỉ `ACTIVE` trong thời gian grant vẫn được resolve cho delegate tại activation.

### 8.3. Chuyển task đang chờ

Nếu `transfer_existing_tasks = true`:

1. Lock grant rồi lock runtime theo thứ tự instance → block → step → task.
2. Tìm task `APPROVAL` `ACTIVE` phù hợp scope và principal.
3. Tạo binding idempotent; không sửa participant gốc.
4. Revoke notification/action authority cũ và gửi task cho delegate.
5. Task terminal hoặc không khớp bị bỏ qua với kết quả/audit rõ ràng.

Task `PENDING` chưa đến block không cần bind sớm; resolver xử lý khi activation để dùng đúng grant đang có hiệu lực lúc đó.

### 8.4. Delegate hành động

Approve/reject/request-info phải kiểm tra trong cùng transaction:

- task đúng tenant và `ACTIVE`;
- actual actor là delegate trong binding `ACTIVE`;
- grant còn `ACTIVE` và chưa hết `ends_at`;
- scope vẫn khớp task/document authoritative data;
- handler là `APPROVAL`;
- completion key chưa được dùng bởi action khác.

Action ghi principal, actual actor, grant và binding trước khi complete Runtime V2 task.

### 8.5. Hết hạn/thu hồi

- Ngừng resolve task mới cho delegate.
- Binding trên task chưa xử lý chuyển `RELEASED/REVOKED`.
- Quyền action trở lại principal nếu task còn `ACTIVE`.
- Notification/outbox phản ánh việc trả task.
- Action đã commit hợp lệ không bị đảo.

Expiry/revoke cạnh tranh approve/reject dùng cùng runtime lock order; transaction hợp lệ commit trước thắng.

Sơ đồ tham khảo: [approval-delegation-runtime-flow.drawio](./approval-delegation-runtime-flow.drawio).

## 9. Luồng ủy quyền ký

### 9.1. Tạo và ký evidence

1. Người có quyền tạo grant `SIGNING_AUTHORITY` và khai báo scope.
2. Hệ thống tạo/upload PDF văn bản ủy quyền.
3. Tạo sign request riêng cho evidence; principal bắt buộc ký, các approver/co-signer khác theo tenant policy.
4. USB Agent ký bằng certificate của principal.
5. Backend xác minh source/result/hash/PAdES/certificate và import immutable version.
6. Worker gắn `evidence_version_id` và `evidence_sha256` vào grant.
7. Chỉ khi evidence workflow hoàn tất, grant mới chuyển `SCHEDULED/ACTIVE`.

Evidence authorization không được hoàn thành bằng chính grant đang chờ kích hoạt, tránh vòng tự cấp quyền.

### 9.2. Bind signing task cho delegate

Chỉ thực hiện nếu:

- workflow instance step snapshot cho phép signer replacement;
- grant/evidence còn hiệu lực;
- task là loại signing được grant cho phép;
- signer/session/field/document cùng tenant và đúng runtime binding;
- task/sign request/document chưa terminal;
- không có result USB đã được nhận.

Khi bind:

- giữ principal participant trong Runtime V2;
- tạo replacement/actual signer record cho delegate;
- rebind signature field theo transaction có audit;
- lưu linkage đến original signer và evidence version;
- tạo USB session mới khi delegate bắt đầu ký.

### 9.3. USB session rule

- Session của principal ở `issued|activated|uploading` có thể bị cancel theo cùng runtime lock; token bị revoke và object tạm được cleanup.
- Session ở `result_received|validating|validation_failed` không được thay signer tự động; worker phải reconcile kết quả đã nhận.
- Session `imported` nghĩa là task đã có chữ ký; không được thay thế hồi tố.
- Delegate không dùng lại session ID, activation secret, appearance manifest hoặc agent token của principal.
- Certificate trong PDF phải khớp delegate/actual signer và signing authority evidence.

### 9.4. Finalize và audit

Finalize kiểm tra lại:

- grant `ACTIVE` tại authoritative signing time/policy time;
- evidence version/hash không bị thay đổi;
- scope khớp task/document;
- delegate là actual signer;
- certificate/PAdES đạt policy;
- source revision, field và artifact lane còn đúng.

Audit tối thiểu:

```text
Principal signer: chị Thanh
Actual signer: anh Val
Delegation grant: DLG-2026-0012
Evidence version/hash: ...
Actual certificate fingerprint: ...
Signed/received/imported time: ...
```

## 10. External signer và External USB

Chỉ triển khai sau khi `external-usb-token-signing-plan.md` hoàn tất actor-neutral USB core và persisted public signing session.

Thay external signer phải:

- tạo external identity/signer mới;
- revoke invitation, OTP generation và public signing session của signer cũ;
- cancel USB session cũ theo state policy;
- phát invitation/OTP mới cho signer thay thế;
- không reuse public token hoặc CSRF/session secret;
- giữ original external signer và evidence trong audit;
- hoàn thành đúng task `EXTERNAL_SIGN`, không gọi internal USB handler.

MVP external không cho external signer tự chuyển người nhận hoặc phương thức ký qua public page.

## 11. API contract dự kiến

### 11.1. Admin/self-service API

```text
GET    /delegations
POST   /delegations
GET    /delegations/:id
PATCH  /delegations/:id
POST   /delegations/:id/submit
POST   /delegations/:id/revoke
GET    /delegations/:id/tasks
POST   /delegations/:id/reconcile-tasks
```

Signing authority bổ sung:

```text
POST /delegations/:id/evidence
GET  /delegations/:id/evidence
POST /delegations/:id/evidence/sign-request
```

Client không được quyết định tenant hoặc gửi task IDs tùy ý để mở rộng scope. Backend resolve eligible tasks từ grant và database.

### 11.2. Permission đề xuất

- `delegations:read`;
- `delegations:create`;
- `delegations:update`;
- `delegations:revoke`;
- `delegations:approve`;
- `delegations:signing-authority`;
- `delegations:view-audit`.

Người nhận ủy quyền không tự có permission quản trị grant; quyền action đến từ active task binding và vẫn phải qua handler permission baseline.

## 12. Worker, outbox và reconciliation

Outbox event đề xuất:

- `DELEGATION_CREATED`;
- `DELEGATION_ACTIVATION_DUE`;
- `DELEGATION_ACTIVATED`;
- `DELEGATION_EXPIRED`;
- `DELEGATION_REVOKED`;
- `DELEGATION_TASK_BOUND`;
- `DELEGATION_TASK_RELEASED`;
- `SIGNING_AUTHORITY_EVIDENCE_COMPLETED`;
- `SIGNER_REPLACEMENT_REQUESTED`.

Periodic reconciler:

- activate grant due nhưng chưa active;
- expire grant quá `ends_at`;
- repair missing task binding/outbox intent;
- release binding trỏ tới grant không còn active;
- phát hiện action có delegation ID nhưng thiếu binding/evidence proof;
- phát hiện signing authority active nhưng evidence version/hash không hợp lệ;
- alert USB session/result đang tranh chấp với signer replacement.

Event có deduplication key ổn định và consumer retry-safe. Email/webhook không chạy trong business transaction.

## 13. Security và audit contract

- Mọi query/update tenant-scoped.
- Không tin principal/delegate/scope label từ frontend sau khi resolve.
- Origin actor, actual actor, grant và task phải được kiểm tra chéo.
- Không authorize chỉ vì grant `ACTIVE`; task phải đúng loại, scope và đang action-able trong Runtime V2.
- Không authorize từ document/sign-request status thay cho task.
- Evidence PDF/version/hash bất biến; không cho thay file dưới cùng grant active.
- Certificate subject/serial/fingerprint được sanitize trước khi audit.
- Không log PIN, private key, activation/agent/public token, OTP hoặc raw PDF bytes.
- Grant history và evidence đã dùng không bị xóa khi user bị deactivate.
- Deactivate principal/delegate phải fail hoặc yêu cầu xử lý grant/task active trước.

## 14. Migration strategy

Không sửa migration đã áp dụng. Dùng migration additive theo `migration-policy.md`:

1. Preflight tenant/user/workflow/task consistency.
2. Tạo enums/tables/nullable action columns và tenant-aware keys.
3. Tạo index cho active grant lookup và task binding.
4. Deploy backend dual-compatible; chưa expose UI/feature.
5. Backfill `performed_by_user_id = approver_user_id` cho approval history hiện có nếu contract chọn `NOT NULL` về sau.
6. Validate count/null/cross-tenant/duplicate binding.
7. Thêm constraint/index restrictive sau backfill.
8. Postflight và rehearsal trên PostgreSQL production-like.
9. Bật feature flag theo tenant.

Không backfill delegation cho lịch sử cũ và không suy đoán người đã thực hiện thay.

Index/invariant tối thiểu:

- active grant lookup theo `(tenant_id, principal_user_id, grant_type, starts_at, ends_at)`;
- unique active binding theo `(tenant_id, workflow_task_id)`;
- evidence version thuộc đúng document/tenant;
- principal khác delegate;
- `starts_at < ends_at`;
- signing authority active yêu cầu evidence IDs/hash.

## 15. Test matrix

### 15.1. Unit/contract

- validation grant type/status/time/scope;
- reject self, cycle, overlap và cross-tenant;
- task scope resolver chính xác;
- actual actor khác principal chỉ khi binding hợp lệ;
- grant hết hạn/thu hồi bị reject tại mutation;
- signing authority không active khi thiếu evidence;
- electronic/USB signing không dùng được approval-only grant.

### 15.2. PostgreSQL integration

- migration/backfill/action columns;
- concurrent create grant overlap;
- task activation cạnh tranh grant activation/expiry;
- approve cạnh tranh revoke/expire;
- chuyển task đang chờ idempotent;
- completion policy `ALL`, `ANY`, `MINIMUM_N` không bị thay đổi mẫu số;
- next block chỉ active một lần;
- tenant composite FK/index và no cross-tenant bypass.

### 15.3. Signing/USB/DSS

- evidence ký hợp lệ/không hợp lệ/hết hạn/revoked/untrusted;
- grant chỉ active sau immutable evidence import;
- cancel session principal rồi tạo session delegate;
- reject replacement từ `result_received` trở đi;
- certificate result đúng/sai delegate;
- source/field/hash/signature count/PAdES policy;
- expiry/revoke cạnh tranh upload/finalize;
- retry không tạo document version hoặc completion trùng.

### 15.4. Frontend E2E

- tạo approval delegation scheduled/active;
- filter/list/detail/revoke;
- transfer existing tasks;
- badge/read-only state của principal;
- delegate approve/reject/request-info;
- signing authority evidence flow;
- responsive, keyboard, focus và error recovery.

### 15.5. Regression

- approval không có delegation;
- internal electronic signing;
- internal USB Token;
- external electronic/OTP;
- external USB sau khi feature đó hoàn tất;
- cancellation, skip, archive, retry artifact và outbox cleanup.

## 16. Roadmap triển khai

### Phase 0 — Discovery và policy (1–2 tuần)

- Chốt định nghĩa approval delegation và signing authority.
- Chốt ai được tạo/phê duyệt/thu hồi.
- Chốt principal còn quyền action hay read-only.
- Chốt scope và xử lý task đang chờ.
- Thu thập mẫu văn bản ủy quyền ký và yêu cầu pháp lý theo tenant mục tiêu.
- Chốt policy ký/thu hồi evidence.

Deliverable: ADR, API/schema draft, UX wireframe, legal/policy sign-off cho tenant UAT.

### Phase 1 — Approval delegation MVP (4–6 tuần lịch; 6–10 person-weeks)

- Migration tables/action actor columns/index.
- Admin API và permission.
- Menu `Tổ chức → Ủy quyền xử lý`.
- Runtime task resolver/binding.
- Công việc của tôi, notification, email và audit.
- Activation/expiry/revoke worker.
- PostgreSQL integration + Playwright regression.
- Feature flag `approval_delegation` mặc định tắt.

### Phase 2 — Pending-task transfer và self-service (2–4 tuần)

- Reconcile task đang chờ với lock/idempotency.
- `Ủy quyền của tôi`.
- Optional manager/admin approval workflow.
- Dashboard/KPI và bulk operations.
- UAT nghỉ phép/công tác/thai sản thực tế.

### Phase 3 — Internal signing authority (6–10 tuần lịch; 10–16 person-weeks)

- Evidence template/upload/sign request.
- Immutable version/hash binding.
- Signing authority state machine.
- Signer/field replacement model.
- USB session cancellation/concurrency rule.
- Certificate/PAdES validation linkage.
- Revocation/amendment policy.
- Agent/DSS/PostgreSQL/Playwright regression.
- Feature flag `signing_authority_delegation` mặc định tắt.

### Phase 4 — External signer replacement/External USB (sau external USB core)

- External identity replacement.
- Invitation/OTP/public session rotation.
- External USB session cleanup/reissue.
- Evidence verification và public-safe audit.
- UAT với external organization và USB Token thật.

## 17. Rollout và rollback

### 17.1. Rollout

- Deploy schema/backend trước, UI sau.
- Flags tenant-level mặc định tắt.
- Bật approval delegation cho tenant UAT trước.
- Chỉ bật signing authority sau khi evidence, certificate và race tests đạt.
- Theo dõi active/expired grant, bound task, action latency, failed binding, stale task và revoke race.
- Kiểm tra worker/reconciler heartbeat và outbox queue age.

### 17.2. Rollback

- Tắt flag để không tạo grant/binding mới.
- Grant/task đã commit giữ lịch sử và audit.
- Application rollback vẫn đọc được task không có delegation.
- Không drop tables/columns trong cùng release.
- Worker vẫn phải expire/revoke/release binding và cleanup USB session đã terminal.
- Signing action đã import hợp lệ không bị đảo hoặc xóa artifact.

## 18. KPI và đo value

KPI trước/sau rollout:

- số task bị quá hạn do người xử lý vắng mặt;
- median/p95 approval cycle time;
- số lần admin sửa workflow để thay người tạm thời;
- số task được delegate và tỷ lệ hoàn thành đúng hạn;
- số grant hết hạn nhưng còn binding/task bất thường;
- số hành động bị chặn do grant hết hạn/scope mismatch;
- thời gian tạo và kích hoạt signing authority;
- số signer replacement và validation failure;
- số incident/audit finding liên quan sai thẩm quyền.

Công thức value tham khảo:

```text
Monthly value =
  delegated tasks × avoided delay days × cost per task-day
  + admin cases × hours saved × hourly cost
  + expected incident/audit cost avoided
```

Với doanh nghiệp khoảng 300 nhân sự, 100 task bị ảnh hưởng/tháng, tránh trung bình 0,5 ngày chờ và 200.000đ/task-day, giá trị vận hành sơ bộ khoảng 10 triệu/tháng; cộng thời gian admin và risk avoidance có thể đạt 12–25 triệu/tháng. Cần thay bằng số liệu thực tế trước khi lập business case chính thức.

## 19. Điều kiện hoàn thành

### Approval delegation hoàn thành khi

- principal snapshot không bị sửa;
- delegate chỉ hành động trên task/scope/time hợp lệ;
- actual actor và principal cùng xuất hiện trong audit;
- transfer pending task idempotent và an toàn concurrency;
- expiry/revoke trả quyền ngay;
- Runtime V2 completion/block policy không advance hai lần;
- cross-tenant, overlap, cycle và stale grant tests đạt;
- regression không delegation đạt.

### Signing authority hoàn thành khi

- không grant nào active khi thiếu evidence đã ký/validated;
- evidence version/hash bất biến và tenant-scoped;
- delegate dùng certificate của chính mình;
- session/field/signer cũ được xử lý đúng state policy;
- `result_received` trở đi không bị thay signer mù;
- artifact/version/task/audit commit idempotent;
- revocation/expiry/finalize race fail closed;
- Agent, DSS, PostgreSQL, Playwright và UAT USB Token thật đạt.

## 20. Các quyết định cần chốt trước implementation

1. Principal còn được approve trong thời gian delegation hay chỉ read-only? Khuyến nghị read-only/exclusive.
2. Ai được tạo approval delegation: principal, quản lý hay admin?
3. Self-service có cần phê duyệt trước khi active không?
4. Task `ACTIVE` có tự chuyển khi tạo grant hay cần checkbox? Khuyến nghị checkbox explicit.
5. Scope MVP dùng workflow, document type và department theo quan hệ AND/OR nào?
6. Evidence signing authority bắt buộc USB Token hay cho phép phương thức khác theo tenant?
7. Ai phải ký/xác nhận văn bản ủy quyền ngoài principal?
8. Thu hồi signing authority có bắt buộc văn bản thu hồi đã ký không?
9. Workflow nào được phép signer replacement và ai cấu hình policy đó?
10. Signing time authoritative dùng trusted timestamp hay server receipt time khi thiếu timestamp?

Không bắt đầu Phase 3 trước khi các quyết định pháp lý/policy của signing authority được tenant UAT phê duyệt.
