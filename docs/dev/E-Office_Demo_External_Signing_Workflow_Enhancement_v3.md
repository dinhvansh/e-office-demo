# E-OFFICE DEMO — ENHANCEMENT DESIGN

## Unified Workflow Orchestrator & External Signing

| Thuộc tính | Giá trị |
|---|---|
| Repository | `dinhvansh/e-office-demo` |
| Baseline reviewed | `6e9d77a02f4655f10d7105cfc5cb6514a432f2a5` |
| Document type | Technical Enhancement / Detailed Refactoring Plan |
| Status | Final Design Proposal — chưa sửa code |
| Version | 3.0 |
| Date | 04/08/2026 |

---

# 1. Executive Summary

Hiện tại E-Office Demo đang có hai mô hình thực thi song song:

1. **Workflow nội bộ** điều phối phê duyệt và các bước ký gắn với người dùng nội bộ.
2. **Sign Request** quản lý người ký, OTP, signing token, trường ký và kết quả ký, bao gồm cả người ký bên ngoài.

Hai mô hình này chưa được kết nối bằng một runtime task thống nhất. Đồng thời, màn hình Loại văn bản đang dùng nhãn **“Cho phép gửi ra bên ngoài để ký điện tử”** nhưng dữ liệu backend thực tế lại lưu vào `require_digital_signing`, khiến UI thể hiện sai nghĩa nghiệp vụ.

Enhancement này đề xuất:

> **Workflow trở thành bộ điều phối duy nhất về thứ tự và trạng thái quy trình. Sign Request và USB Token Session tiếp tục là các module chuyên môn, được workflow gọi thông qua Workflow Task.**

Mục tiêu chính:

- Loại bỏ việc suy diễn loại bước từ `participant_role + signature_method`.
- Đưa `step_type` trở thành nguồn sự thật duy nhất.
- Biểu diễn được bước ký điện tử nội bộ, ký USB Token và ký bên ngoài trong cùng một workflow.
- Không đưa OTP, signing token, PKCS#11 hoặc PAdES vào workflow engine.
- Resolve và snapshot toàn bộ workflow, step và participant một cách atomic tại thời điểm submit.
- Sau submit, workflow instance và participant snapshot là immutable trong phạm vi release này.
- Nếu chọn sai người hoặc quy trình không thể tiếp tục, người dùng hủy workflow và tạo/trình lại.
- Kiến trúc dữ liệu vẫn để đường mở cho `reassign` trong tương lai, nhưng API, UI và business rule reassign không thuộc scope refactor hiện tại.
- Migration theo hướng additive, có compatibility layer, feature flag, rollback và cleanup rõ ràng.

---

# 2. Hiện trạng hệ thống

## 2.1 Document Type

`document_types` hiện có các field chính:

```text
require_numbering
require_digital_signing
require_approval
default_workflow_id
allow_workflow_override
```

### Vấn đề

`require_digital_signing` chỉ thể hiện rằng loại văn bản có yêu cầu chữ ký. Tuy nhiên UI đang diễn giải thành quyền gửi bên ngoài để ký.

Hai khái niệm này khác nhau:

- **Yêu cầu chữ ký:** điều kiện đầu ra của hồ sơ.
- **Cho phép gửi bên ngoài:** capability hoặc cấu trúc của quy trình.

Do đó, UI hiện tại đang tạo ra một policy không tồn tại trong backend.

## 2.2 Workflow template và execution hiện tại

`workflow_steps` hiện gộp nhiều khái niệm:

```text
approver_type
approver_id
assignee_type
assignee_user_id
assignee_department_id
assignee_position_id
participant_role = approver | signer
signature_method = electronic | usb_token
completion_mode
min_required
is_parallel
```

### Vấn đề

- Không có `step_type` rõ ràng.
- Loại bước phải được suy diễn từ nhiều field.
- Nhiều field nullable có thể tạo ra tổ hợp dữ liệu mâu thuẫn.
- `document_approvals` bắt buộc `approver_user_id`, nên execution model chỉ phù hợp với người dùng nội bộ.
- Template và runtime chưa được tách đủ rõ.

## 2.3 Sign Request

Các model `sign_requests`, `signers`, `sign_request_fields` đã hỗ trợ:

```text
signers.user_id?
signers.email?
signers.name?
signers.is_internal
signers.signing_order
signers.signing_token
OTP
signature_data
signature_type
signing_method
```

### Điểm mạnh hiện tại

- Người ký ngoài đã được biểu diễn bằng `is_internal = false`.
- Có sẵn OTP, signing token, signing order, field assignment và kết quả ký.
- Có thể tái sử dụng cho internal electronic sign, USB Token sign và external sign.

### Khoảng trống

Sign Request chưa được workflow quản lý như một task chính thức. Vì vậy hệ thống chưa biểu diễn sạch được:

- Bước ký ngoài xảy ra ở vị trí nào.
- Workflow chờ ký bao lâu.
- Từ chối hoặc hết hạn xử lý thế nào.
- Khi nào được chuyển bước tiếp theo.

---

# 3. Danh sách vấn đề

| ID | Vấn đề | Hiện trạng | Ảnh hưởng |
|---|---|---|---|
| P01 | Sai nghĩa UI | Checkbox ký ngoài map vào `require_digital_signing` | Người dùng hiểu sai cấu hình |
| P02 | Hai execution model | Approval chạy trong workflow, external signing chạy độc lập | Không kiểm soát được thứ tự end-to-end |
| P03 | Suy diễn loại bước | Dùng `participant_role + signature_method` | Code nhiều nhánh và khó mở rộng |
| P04 | Assignment chồng chéo | Nhiều field approver/assignee nullable | Dữ liệu có thể mâu thuẫn |
| P05 | Thiếu runtime task chung | `document_approvals` chỉ phù hợp internal user | Không biểu diễn external task sạch sẽ |
| P06 | Thiếu snapshot đầy đủ | Participant và step vẫn có nguy cơ đọc reference sống | Sửa template có thể ảnh hưởng instance đang chạy |
| P07 | Chưa có migration contract | Chưa rõ dual-write, backfill và unresolved handling | Dễ lệch dữ liệu giữa schema cũ và mới |
| P08 | Chưa định nghĩa parallel semantics | `ALL/ANY/MINIMUM` và task còn lại chưa rõ | Race condition và sai trạng thái |
| P09 | Chưa có rollback vận hành | Chỉ có risk mitigation chung | Khó xử lý sự cố production |
| P10 | Thiếu feature rollout model | Feature flag mới chỉ là ý tưởng | Không kiểm soát rollout theo tenant |
| P11 | Thiếu index strategy | Runtime table dự kiến tăng nhanh | Nguy cơ chậm dashboard, inbox và scheduler |

---

# 4. Quyết định kiến trúc

## 4.1 Nguyên tắc cốt lõi

> **Một Workflow Orchestrator duy nhất điều phối thứ tự và trạng thái. Mỗi step runtime tạo ra task. Module Approval, Sign Request và USB Token Session chỉ thực thi nghiệp vụ chuyên môn của task đó.**

```text
Document Type
    ↓
Workflow Template
    ↓ snapshot
Workflow Instance
    ↓
Workflow Instance Step
    ↓
Workflow Task
    ├── APPROVAL → Approval Handler
    ├── INTERNAL_ELECTRONIC_SIGN → Sign Request Handler
    ├── USB_TOKEN_SIGN → Sign Request + USB Token Session
    └── EXTERNAL_SIGN → Sign Request + External Signer
```

## 4.2 Phân trách nhiệm

| Thành phần | Chịu trách nhiệm | Không chịu trách nhiệm |
|---|---|---|
| Document Type | Policy đầu ra, workflow mặc định, override | Không định nghĩa chi tiết phương thức ký |
| Workflow Template | Thứ tự, loại step, assignment rule, completion rule | Không lưu người ký ngoài cụ thể |
| Workflow Instance | Một lần chạy của workflow | Không đọc trực tiếp template sống để ra quyết định |
| Workflow Instance Step | Snapshot immutable của step | Không xử lý OTP hoặc file ký |
| Workflow Task | Trạng thái runtime của một participant/task | Không chứa logic PKCS#11/PAdES |
| Instance Participant | Snapshot người thực tế tham gia hồ sơ | Không định nghĩa template dùng chung |
| Sign Request | Signer, OTP, token, fields, signing result | Không tự quyết định vị trí trong workflow |
| USB Token Session | PKCS#11, certificate, PAdES, import artifact | Không điều phối quy trình nghiệp vụ |

## 4.3 Nguyên tắc source of truth

- `workflow_steps.step_type` là nguồn sự thật của template.
- `workflow_instance_steps.step_type` là snapshot nguồn sự thật khi runtime.
- `workflow_tasks` không lưu thêm `task_type` nếu có thể suy ra trực tiếp từ `workflow_instance_step_id`.
- Field legacy chỉ tồn tại trong giai đoạn migration và không được dùng làm nguồn ghi chính.

---

# 5. Thiết kế dữ liệu mục tiêu

## 5.1 Enum loại step

```prisma
enum WorkflowStepType {
  APPROVAL
  INTERNAL_ELECTRONIC_SIGN
  USB_TOKEN_SIGN
  EXTERNAL_SIGN
  NOTIFICATION
}
```

Không thêm loại step mà runtime chưa hỗ trợ thực tế.

## 5.2 Enum completion mode

```prisma
enum StepCompletionMode {
  ALL
  ANY
  MINIMUM
}
```

## 5.3 Enum trạng thái task

```prisma
enum WorkflowTaskStatus {
  PENDING
  ACTIVE
  COMPLETED
  REJECTED
  EXPIRED
  CANCELLED
  CANCELLED_BY_STEP_COMPLETION
  CANCELLED_BY_THRESHOLD_REACHED
  FAILED
  CANCELLED_REASSIGNED
}
```

## 5.4 Enum assignment subject

```prisma
enum AssignmentSubjectType {
  USER
  MANAGER
  DEPARTMENT
  POSITION
  EXTERNAL_PLACEHOLDER
}
```

Chỉ thêm `ROLE`, `DOCUMENT_OWNER` hoặc `DEPARTMENT_MANAGER` khi resolver tương ứng được implement và test.

## 5.5 Workflow template step

```prisma
model workflow_steps {
  id               Int                @id @default(autoincrement())
  workflow_id      Int
  step_order       Int
  step_name        String
  step_type        WorkflowStepType
  completion_mode  StepCompletionMode @default(ALL)
  min_required     Int?
  due_in_days      Int?
  is_required      Boolean            @default(true)
  is_parallel      Boolean            @default(false)
  config           Json?
  created_at       DateTime           @default(now())

  workflow         workflows          @relation(fields: [workflow_id], references: [id], onDelete: Cascade)
  assignments      workflow_step_assignments[]

  @@unique([workflow_id, step_order])
  @@index([workflow_id, step_type])
}
```

### Validation

- `MINIMUM` bắt buộc có `min_required > 0`.
- `ALL` và `ANY` không được có `min_required`.
- `EXTERNAL_SIGN` phải có ít nhất một `EXTERNAL_PLACEHOLDER`.
- `USB_TOKEN_SIGN` không được gán external placeholder.

## 5.6 Assignment template

```prisma
model workflow_step_assignments {
  id                  Int                   @id @default(autoincrement())
  workflow_step_id    Int
  subject_type        AssignmentSubjectType
  user_id             Int?
  department_id       Int?
  position_id         Int?
  external_role_label String?
  created_at          DateTime              @default(now())

  workflow_step       workflow_steps        @relation(fields: [workflow_step_id], references: [id], onDelete: Cascade)

  @@index([workflow_step_id])
}
```

### Validation theo subject type

| Subject type | Field bắt buộc | Field phải null |
|---|---|---|
| USER | `user_id` | department, position, external role |
| MANAGER | Không cần ID cố định | user, department, position, external role |
| DEPARTMENT | `department_id` | user, position, external role |
| POSITION | `position_id` | user, department, external role |
| EXTERNAL_PLACEHOLDER | `external_role_label` | user, department, position |

Validation phải thực hiện ở domain service, không chỉ dựa vào frontend.

## 5.7 Snapshot step runtime

```prisma
model workflow_instance_steps {
  id                    Int                @id @default(autoincrement())
  workflow_instance_id  Int
  source_step_id        Int?
  step_order            Int
  step_name             String
  step_type             WorkflowStepType
  completion_mode       StepCompletionMode
  min_required          Int?
  due_in_days            Int?
  is_required           Boolean
  is_parallel           Boolean
  config_snapshot       Json?
  status                String             @default("PENDING")
  activated_at          DateTime?
  completed_at          DateTime?

  @@unique([workflow_instance_id, step_order])
  @@index([workflow_instance_id, status])
}
```

Runtime không được đọc lại `workflow_steps` để quyết định logic sau khi instance đã start.

## 5.8 Snapshot participant

```prisma
model workflow_instance_participants {
  id                         Int      @id @default(autoincrement())
  tenant_id                  Int
  workflow_instance_id       Int
  workflow_instance_step_id  Int
  source_assignment_id       Int?
  participant_type           String
  user_id                    Int?
  name                       String?
  email                      String?
  phone                      String?
  organization               String?
  role_label                 String?
  created_at                 DateTime @default(now())

  @@index([tenant_id, workflow_instance_id])
  @@index([tenant_id, workflow_instance_step_id])
  @@index([tenant_id, user_id])
}
```

### Quy tắc resolve

- Toàn bộ assignment phải được resolve tại thời điểm người dùng bấm **Submit**.
- Backend phải kiểm tra participant nội bộ còn active, thuộc đúng tenant và đủ điều kiện thực hiện step.
- External participant bắt buộc có dữ liệu nhận diện tối thiểu theo policy, bao gồm email hợp lệ.
- Nếu bất kỳ participant required nào không resolve được, transaction submit bị rollback và workflow instance không được tạo.
- Không resolve lại participant khi step kích hoạt.
- Không tự động đổi sang manager, position holder hoặc user mới sau khi workflow đã submit.

### Tính bất biến

Participant snapshot là immutable sau submit trong phạm vi enhancement này.

Không cho phép:

- sửa participant trực tiếp;
- thay participant ở step chưa chạy;
- tự động re-resolve participant;
- cập nhật đè participant cũ;
- reassign thông qua API hoặc UI hiện tại.

Nếu participant được chọn sai hoặc không còn khả năng xử lý, người dùng phải hủy workflow hiện tại và tạo/trình lại hồ sơ theo lifecycle mới.

## 5.9 Workflow task runtime

```prisma
model workflow_tasks {
  id                               Int                @id @default(autoincrement())
  workflow_instance_id             Int
  workflow_instance_step_id        Int
  workflow_instance_participant_id Int?
  status                           WorkflowTaskStatus @default(PENDING)
  assigned_user_id                 Int?
  sign_request_id                  Int?
  due_at                           DateTime?
  activated_at                     DateTime?
  completed_at                     DateTime?
  outcome                          String?
  metadata                         Json?
  task_key                         String             @unique
  created_at                       DateTime           @default(now())
  previous_task_id                 Int?
  updated_at                       DateTime           @updatedAt

  @@index([workflow_instance_id, status])
  @@index([workflow_instance_step_id, status])
  @@index([assigned_user_id, status, due_at])
  @@index([sign_request_id])
  @@index([status, due_at])
}
```

`task_key` được tạo deterministic, ví dụ:

```text
<workflow_instance_id>:<workflow_instance_step_id>:<participant_snapshot_id>
```

Mục đích:

- Ngăn tạo task trùng khi retry.
- Hỗ trợ idempotency ở mức database.

## 5.10 Liên kết Signer với participant snapshot

Bổ sung vào `signers`:

```prisma
workflow_instance_participant_id Int?
```

Ý nghĩa:

- `workflow_instance_participants` giữ danh tính và vai trò nghiệp vụ tại thời điểm chạy.
- `signers` là execution entity của Sign Request.
- Liên kết này cho phép audit signer được sinh từ participant placeholder nào.

---

# 6. Runtime semantics

## 6.1 Submit và khởi tạo workflow

Toàn bộ quá trình submit phải chạy trong một transaction atomic:

1. Người dùng chọn Document Type và workflow hợp lệ.
2. Backend validate policy Document Type với workflow.
3. Backend resolve toàn bộ assignment cho tất cả step.
4. Backend validate toàn bộ participant required.
5. Backend tạo `workflow_instance` với `engine_version` được snapshot.
6. Backend snapshot toàn bộ template step vào `workflow_instance_steps`.
7. Backend snapshot toàn bộ participant vào `workflow_instance_participants`.
8. Backend tạo task ban đầu theo execution plan.
9. Backend khóa instance ở trạng thái immutable.
10. Engine kích hoạt step đầu tiên.

Nếu bất kỳ bước nào thất bại, transaction rollback toàn bộ. Không được để tồn tại instance nửa vời.

Sau submit:

- Không đổi workflow.
- Không sửa step snapshot.
- Không thêm, xóa hoặc thay participant.
- Không reassign trong phạm vi release này.
- Không tự động re-resolve assignment khi tổ chức hoặc chức danh thay đổi.

## 6.2 External Sign step

1. Engine kích hoạt `workflow_instance_step` có `step_type = EXTERNAL_SIGN`.
2. Tạo một hoặc nhiều `workflow_tasks` từ participant snapshot.
3. Handler tạo `sign_request` và `signers`.
4. Gắn `sign_request_id` vào task.
5. Sign Request xử lý email, OTP, token, fields và signing result.
6. Sign Request phát event terminal.
7. Workflow consumer cập nhật task trong transaction idempotent.
8. Step evaluator tính lại trạng thái step.
9. Nếu step complete, engine kích hoạt bước tiếp theo.

## 6.3 USB Token step

- Workflow chỉ tạo task và Sign Request.
- USB Token Session xử lý Agent, PKCS#11, certificate, PAdES và import artifact.
- Task complete khi Sign Request/USB Token Session trả kết quả terminal hợp lệ.


## 6.4 Participant không còn khả năng xử lý

Nếu participant bị khóa tài khoản, nghỉ việc, mất quyền hoặc không thể tiếp tục sau submit:

1. Task chuyển `FAILED` hoặc `BLOCKED` theo implementation detail được chốt ở phase runtime.
2. Workflow không tự đổi sang người khác.
3. UI hiển thị rõ nguyên nhân không thể tiếp tục.
4. Người dùng có quyền phải hủy workflow hiện tại.
5. Hồ sơ mới hoặc revision mới được tạo và submit lại với participant đúng.
6. Toàn bộ instance, task, approval và chữ ký cũ vẫn được giữ để audit.

Không update đè hoặc xóa lịch sử workflow đã chạy.

---

# 7. Parallel và completion semantics

## 7.1 ALL

Step hoàn tất khi tất cả task required ở trạng thái `COMPLETED`.

- Task optional không chặn completion nếu policy cho phép.
- Một task `REJECTED` hoặc `FAILED` được xử lý theo reject/failure policy của step.
- Không tự cancel các task còn lại.

## 7.2 ANY

Step hoàn tất khi task đầu tiên hoàn thành thành công.

Sau khi threshold đạt:

- Task chưa terminal chuyển `CANCELLED_BY_STEP_COMPLETION`.
- Signing link chưa sử dụng phải bị revoke.
- Event đến muộn không được làm thay đổi trạng thái step.
- Audit log phải ghi rõ task bị cancel do step đã hoàn tất.

## 7.3 MINIMUM

Step hoàn tất khi số task `COMPLETED` đạt `min_required`.

Sau khi threshold đạt:

- Task chưa terminal chuyển `CANCELLED_BY_THRESHOLD_REACHED`.
- Sign Request liên quan phải được cancel hoặc revoke theo contract.

### Early failure

Nếu:

```text
completed + active + pending < min_required
```

thì step không còn khả năng đạt threshold và phải chuyển sang failure/rejection path ngay, không chờ hết hạn.

## 7.4 Nhiều signer trong một Sign Request

Không mặc định coi một Sign Request nhiều signer là một task duy nhất.

Quy tắc đề xuất:

- Mỗi participant runtime có một `workflow_task`.
- Có thể dùng chung một `sign_request` nếu module Sign Request hỗ trợ nhiều signer.
- Mỗi signer phải link về participant snapshot.
- Step evaluator đánh giá task theo từng signer, không chỉ trạng thái tổng của Sign Request.

Điều này tránh trường hợp một signer hoàn thành làm toàn bộ step bị hiểu sai.

---

# 8. Event contract và idempotency

## 8.1 Event envelope

```json
{
  "eventId": "uuid",
  "eventType": "SIGNER_COMPLETED",
  "eventVersion": 1,
  "tenantId": 1,
  "workflowInstanceId": 100,
  "workflowTaskId": 200,
  "signRequestId": 300,
  "signerId": 400,
  "correlationId": "uuid",
  "occurredAt": "2026-08-04T03:00:00Z",
  "payload": {}
}
```

## 8.2 Event chính

```text
SIGNER_COMPLETED
SIGNER_REJECTED
SIGNER_EXPIRED
SIGN_REQUEST_CANCELLED
USB_TOKEN_SIGNING_COMPLETED
USB_TOKEN_SIGNING_FAILED
```

Workflow nên ưu tiên event theo signer/task thay vì chỉ event tổng của Sign Request.

## 8.3 Inbox idempotency

Đề xuất bảng:

```prisma
model event_inbox {
  id            Int      @id @default(autoincrement())
  consumer_name String
  event_id      String
  processed_at  DateTime @default(now())

  @@unique([consumer_name, event_id])
  @@index([processed_at])
}
```

Consumer flow:

1. Begin transaction.
2. Insert inbox record.
3. Nếu unique conflict, bỏ qua event lặp.
4. Lock task hoặc step cần cập nhật.
5. Validate transition hợp lệ.
6. Update task và evaluate step.
7. Commit transaction.

---

# 9. UX/UI mục tiêu

## 9.1 Màn Loại văn bản

Đổi nhãn:

```text
require_digital_signing
→ Yêu cầu chữ ký trước khi hoàn tất
```

Không hiển thị checkbox “Cho phép gửi bên ngoài”.

Các cấu hình chính:

- Yêu cầu đánh số.
- Yêu cầu phê duyệt.
- Yêu cầu chữ ký trước khi hoàn tất.
- Workflow mặc định.
- Cho phép chọn workflow khác.

Khi chọn workflow, hiển thị summary chỉ đọc:

```text
2 bước phê duyệt
1 bước ký USB Token
1 bước ký bên ngoài
```

## 9.2 Màn thiết kế Workflow

Mỗi step chọn trực tiếp một loại:

```text
Phê duyệt
Ký điện tử nội bộ
Ký số USB Token
Ký điện tử bên ngoài
Thông báo
```

Không yêu cầu người dùng chọn `participant_role` rồi chọn thêm `signature_method` để hệ thống suy ra.

### External Sign configuration

- Tên step.
- Vai trò người ký ngoài.
- Số lượng participant.
- Completion mode.
- Minimum required nếu áp dụng.
- Hạn xử lý.
- Reject policy.
- Expiry policy.

Không lưu email cụ thể trong template.

## 9.3 Màn tạo hồ sơ

Sau khi chọn workflow, UI tự sinh participant form:

```text
Đại diện khách hàng *
- Họ tên
- Email
- Số điện thoại
- Tổ chức
```

Nếu workflow không có external placeholder thì không hiển thị phần người ký ngoài.

## 9.4 Màn theo dõi workflow

Timeline hiển thị thống nhất:

```text
Trưởng phòng phê duyệt — Hoàn tất
Giám đốc ký USB Token — Hoàn tất
Đại diện khách hàng ký ngoài — Đang chờ
```

Không tách external signing thành một khu vực không liên quan đến workflow timeline.

---

# 10. Validation rules

## 10.1 Document Type với Workflow

- `require_approval = true` → workflow phải có ít nhất một `APPROVAL`.
- `require_digital_signing = true` → workflow phải có ít nhất một step thuộc nhóm ký:
  - `INTERNAL_ELECTRONIC_SIGN`
  - `USB_TOKEN_SIGN`
  - `EXTERNAL_SIGN`
- Workflow inactive không được gán làm mặc định.
- Workflow khác tenant không được gán.

## 10.2 Start workflow

- Tất cả required participant phải resolve được.
- External participant phải có email hợp lệ.
- `MINIMUM` không được lớn hơn số task có thể tạo.
- Không tạo instance nếu workflow đang có step unresolved hoặc cấu hình invalid.

## 10.3 Runtime transition

- Chỉ `ACTIVE` task mới được complete/reject.
- Terminal task không nhận transition mới.
- Event đến muộn chỉ được audit, không thay đổi workflow.
- Step chỉ complete một lần.
- Step activation và task creation phải idempotent.

---

# 11. Migration strategy

## 11.1 Nguyên tắc

- Additive trước, cleanup sau.
- Model mới là source of truth cho mọi write mới sau khi Phase 1 được bật.
- Field legacy chỉ được mirror bởi compatibility mapper.
- Không cho controller/repository ghi trực tiếp đồng thời vào hai model.

## 11.2 Dual-write contract

Trong giai đoạn transition:

```text
API/UI mới
   ↓
WorkflowStepDomainService
   ↓
write step_type + model mới
   ↓
CompatibilityMapper
   ↓
mirror participant_role + signature_method legacy
```

### Quy tắc

- Code mới chỉ đọc `step_type`.
- Code legacy nếu còn tồn tại phải đọc qua compatibility adapter.
- Có consistency checker phát hiện record lệch giữa model mới và legacy.
- Không hỗ trợ hai nguồn ghi độc lập.

## 11.3 Mapping legacy sang step_type

| Legacy combination | Kết quả |
|---|---|
| `participant_role = approver` | `APPROVAL` |
| `participant_role = signer`, `signature_method = electronic` | `INTERNAL_ELECTRONIC_SIGN` |
| `participant_role = signer`, `signature_method = usb_token` | `USB_TOKEN_SIGN` |
| Combination thiếu hoặc mâu thuẫn | `UNRESOLVED` |
| Giá trị lạ | `UNRESOLVED` |

`EXTERNAL_SIGN` không được tự suy ra từ dữ liệu legacy vì schema cũ chưa biểu diễn loại này.

## 11.4 Quy trình backfill

1. Chạy audit-only script.
2. Sinh báo cáo theo tenant, workflow và step.
3. Ghi rõ mapped, unresolved và inconsistent.
4. Không bật engine mới cho tenant còn unresolved.
5. Sửa dữ liệu thủ công hoặc bằng migration rule chuyên biệt.
6. Chạy lại audit.
7. Chỉ rollout khi unresolved bằng 0.

Không dùng default fallback âm thầm.

---

# 12. Feature flag và engine version

## 12.1 Tenant feature flags

Tận dụng `tenant_settings` hiện có:

```text
workflow_task_engine_v2 = false
external_signing_workflow = false
```

### Quy tắc

- Default `false` khi deploy schema mới.
- Chỉ admin hệ thống được thay đổi.
- Flag được kiểm tra khi start workflow instance mới.
- Không thay đổi engine của instance đang chạy.

## 12.2 Engine version snapshot

Bổ sung:

```prisma
workflow_instances.engine_version Int @default(1)
```

- Instance V1 tiếp tục chạy theo runtime cũ.
- Instance V2 chạy theo workflow task engine mới.
- Không chuyển engine giữa chừng.

---

# 13. Kế hoạch triển khai

## Phase 0 — Audit và test baseline

- Chụp schema, count và dữ liệu workflow hiện tại.
- Chạy test hiện có.
- Lập báo cáo legacy combination.
- Xác nhận không có record bất thường chưa biết.

### Exit criteria

- Có baseline test và migration report.
- Không sửa behavior production.

## Phase 1 — Additive schema

- Thêm enum và `step_type` nullable.
- Thêm `workflow_step_assignments`.
- Thêm `workflow_instance_steps`.
- Thêm `workflow_instance_participants`.
- Thêm `workflow_tasks`.
- Thêm `engine_version`.
- Thêm inbox idempotency.
- Chưa bật engine V2.

### Exit criteria

- Migration deploy thành công.
- App V1 vẫn hoạt động.
- Rollback code không cần rollback schema.

## Phase 2 — Compatibility và backfill

- Implement domain mapper.
- Implement consistency checker.
- Backfill `step_type`.
- Resolve toàn bộ unresolved record.
- API mới ghi model mới và mirror legacy.

### Exit criteria

- Unresolved bằng 0 cho tenant pilot.
- Consistency checker không còn mismatch.

## Phase 3 — Workflow task engine V2

- Snapshot instance step.
- Resolve participant.
- Tạo task idempotent.
- Implement `ALL/ANY/MINIMUM`.
- Chạy internal approval và internal signing trước.

### Exit criteria

- E2E parity với engine cũ.
- Không có double task hoặc double transition.

## Phase 4 — External Sign integration

- Thêm `EXTERNAL_SIGN` UI và API.
- Tạo Sign Request từ task.
- Link signer với participant snapshot.
- Implement event consumer.
- Revoke link khi task bị cancel bởi completion rule.

### Exit criteria

- External signing chạy đúng thứ tự.
- Reject, expire, cancel và retry có test.
- Audit timeline đầy đủ.

## Phase 5 — UX consolidation

- Sửa nhãn Loại văn bản.
- Workflow designer dùng `step_type` trực tiếp.
- Form tạo hồ sơ sinh participant động.
- Timeline hợp nhất workflow và signing.

## Phase 6 — Cleanup legacy

Chỉ thực hiện sau thời gian ổn định đã thống nhất.

- Dừng mirror field legacy.
- Xóa code đọc `participant_role + signature_method`.
- Migrate hoặc retire `document_approvals` theo quyết định cuối.
- Xóa field legacy sau backup và rehearsal.

---

# 14. Rollback và forward recovery

## 14.1 Nguyên tắc

Signing có audit và giá trị pháp lý. Không được rollback bằng cách xóa Sign Request, signer, document version hoặc audit history đã phát sinh.

Rollback ưu tiên:

- Dừng tạo mới.
- Tắt traffic vào feature mới.
- Giữ nguyên dữ liệu đã tạo.
- Forward recovery bằng reconciliation và manual intervention.

## 14.2 Rollback theo phase

| Phase | Rollback |
|---|---|
| Phase 1 | Rollback code; giữ schema additive chưa sử dụng |
| Phase 2 | Tắt write path mới; quay về model cũ nếu consistency còn nguyên |
| Phase 3 | Tắt `workflow_task_engine_v2` cho instance mới; instance V2 đang chạy tiếp tục theo engine version |
| Phase 4 | Tắt `external_signing_workflow`; không tạo request mới; request đã gửi được xử lý hoặc chuyển recovery queue |
| Phase 5 | Rollback frontend độc lập |
| Phase 6 | Chỉ cleanup sau backup, rehearsal và thời gian ổn định; ưu tiên forward fix thay vì rollback destructive |

## 14.3 Recovery queue

Các trường hợp không thể tự phục hồi phải đưa vào queue quản trị:

- Task ACTIVE nhưng Sign Request không tồn tại.
- Sign Request complete nhưng task chưa complete.
- Signer complete nhưng event chưa được consume.
- Instance step đạt threshold nhưng task còn active.

Reconciliation job phải phát hiện và báo cáo các trạng thái này.

---

# 15. Performance và index strategy

## 15.1 Truy vấn chính cần tối ưu

- Inbox nhiệm vụ của người dùng.
- Workflow timeline theo document/instance.
- Scheduler tìm task quá hạn.
- Event consumer tìm task bằng `sign_request_id`.
- Admin tìm instance lỗi hoặc đang chờ.

## 15.2 Index tối thiểu

### workflow_tasks

```text
UNIQUE(task_key)
INDEX(workflow_instance_id, status)
INDEX(workflow_instance_step_id, status)
INDEX(assigned_user_id, status, due_at)
INDEX(sign_request_id)
INDEX(status, due_at)
```

### workflow_instance_steps

```text
UNIQUE(workflow_instance_id, step_order)
INDEX(workflow_instance_id, status)
```

### workflow_instance_participants

```text
INDEX(workflow_instance_id)
INDEX(workflow_instance_step_id)
INDEX(user_id)
```

Không index email nếu chưa có use case search global rõ ràng.

## 15.3 Query design

- Dùng eager loading có kiểm soát cho timeline.
- Tránh N+1 khi load steps, tasks, participants và signers.
- Audit log phải phân trang.
- Scheduler query theo `status + due_at`.

---

# 16. Testing strategy

## 16.1 Unit tests

- Legacy mapper.
- Assignment validation.
- Participant resolver.
- Task key generation.
- Step evaluator cho `ALL/ANY/MINIMUM`.
- Early failure calculation.
- Event transition validation.

## 16.2 Integration tests

- Start workflow V2.
- Snapshot không đổi khi template bị sửa.
- Internal approval flow.
- Internal electronic sign flow.
- USB Token sign flow.
- External sign flow.
- Signer reject/expire/cancel.
- Duplicate event.
- Retry task creation.

## 16.3 Migration tests

- Mapping đầy đủ các combination hợp lệ.
- Unresolved record bị report và không fallback.
- Dual-write consistency.
- Rollback code với schema additive.

## 16.4 Concurrency tests

- Hai event hoàn tất tới cùng lúc.
- ANY mode có hai task complete gần đồng thời.
- MINIMUM đạt threshold trong khi event khác đang xử lý.
- Template sửa khi instance đang chạy.
- Cancel task và signer complete cùng lúc.

## 16.5 Acceptance criteria

- Không có double task.
- Không có double step transition.
- Workflow đang chạy không bị ảnh hưởng khi template thay đổi.
- External signing xuất hiện đúng vị trí timeline.
- Task bị cancel phải revoke signing link.
- Mọi transition terminal có audit log.
- Engine V1 và V2 có thể tồn tại song song trong rollout.

---

# 17. Observability

Bổ sung structured log và metric:

```text
workflow_instance_started
workflow_step_activated
workflow_task_created
workflow_task_completed
workflow_task_transition_rejected
sign_request_linked
workflow_event_duplicate
workflow_reconciliation_mismatch
```

Metric tối thiểu:

- Số instance active theo engine version.
- Task overdue.
- Event duplicate.
- Event processing failure.
- Reconciliation mismatch.
- External Sign completion time.

Mọi log phải có:

```text
tenant_id
workflow_instance_id
workflow_instance_step_id
workflow_task_id
sign_request_id
correlation_id
```

---

# 18. Future capability — Task Reassignment

Kiến trúc dữ liệu phải cho phép bổ sung task reassignment trong tương lai mà không phá vỡ snapshot hoặc audit trail.

Thiết kế dự phòng:

```text
Task cũ
→ CANCELLED_REASSIGNED
→ giữ nguyên participant và lịch sử cũ

Task mới
→ previous_task_id trỏ về task cũ
→ participant snapshot mới
→ tiếp tục workflow theo policy được định nghĩa sau
```

Tuy nhiên, trong đợt refactor này **không triển khai**:

- API reassign;
- UI reassign;
- permission reassign;
- rule chọn người thay thế;
- revoke/reissue signing link do reassign;
- rule giữ hay chạy lại các step đã hoàn thành;
- participant mutation sau submit.

Behavior chính thức của release hiện tại vẫn là:

> **Submit xong thì immutable. Nếu sai người hoặc không thể tiếp tục, hủy workflow và tạo/trình lại.**

---

# 19. Phạm vi không thực hiện


Enhancement này không mở rộng Signature Gateway thành:

- Document Management System.
- Workflow portal riêng.
- Billing.
- Organization management.
- Evidence vault riêng.
- Document repository riêng.

Không thay đổi trách nhiệm của Gateway:

```text
Signing Session
Local Agent
PKCS#11
DSS/PAdES
Validation
Return signed PDF
```

Business workflow tiếp tục thuộc E-Office Demo.


## 19.1 Scope reassign trong đợt refactor này

| Nội dung | Phạm vi hiện tại |
|---|---|
| Snapshot participant khi submit | Có |
| Immutable sau submit | Có |
| Hủy và trình lại khi sai participant | Có |
| Schema mở rộng được cho reassign tương lai | Có |
| `previous_task_id` / trạng thái kế nhiệm | Có thể thêm nullable |
| API reassign | Không |
| UI reassign | Không |
| Business rule reassign | Không |
| Revoke/reissue external signing khi reassign | Không |

---

# 20. Quyết định cuối cùng

Phương án được chốt:

> **Workflow Orchestrator là nguồn điều phối duy nhất. Workflow Template định nghĩa loại step và thứ tự. Workflow Instance Step snapshot toàn bộ rule. Workflow Task quản lý runtime. Sign Request và USB Token Session là module thực thi chuyên môn.**

Phân lớp cuối:

| Lớp | Trách nhiệm |
|---|---|
| Document Type | Policy đầu ra và workflow mặc định |
| Workflow Template | Định nghĩa quy trình dùng chung |
| Workflow Instance Step | Snapshot immutable của step |
| Instance Participant | Snapshot người thực tế, immutable sau submit |
| Workflow Task | Trạng thái runtime và orchestration |
| Sign Request | OTP, token, signer, fields và kết quả ký |
| USB Token Session | PKCS#11, certificate và PAdES |

Không tiếp tục giải pháp chắp vá bằng cách:

- Đặt checkbox ký ngoài ở nhiều màn hình.
- Nối Sign Request vào workflow bằng các `if` rời rạc.
- Dùng `participant_role + signature_method` làm domain model lâu dài.
- Đọc template sống cho instance đang chạy.
- Cho nhiều code path tự dual-write schema cũ và mới.
- Tự động thay người xử lý sau submit.
- Đưa reassign vào scope refactor khi business rule chưa được chốt.

---

# 21. Next Implementation Deliverables

Trước khi bắt đầu code cần tạo các deliverable sau:

1. Prisma migration draft cho Phase 1.
2. Legacy mapping report từ database hiện tại.
3. Domain state machine cho Workflow Instance Step và Workflow Task.
4. API contract cho workflow template V2.
5. Event schema version 1.
6. Sequence diagram cho External Sign.
7. Test matrix cho `ALL/ANY/MINIMUM`.
8. Rollout checklist cho tenant pilot.
9. Recovery runbook cho signing mismatch.
10. Submit-time validation matrix cho participant.
11. Immutability contract cho workflow instance.
12. Future reassign ADR, chỉ ở mức kiến trúc, không triển khai trong release này.

Tài liệu này là nguồn định hướng kiến trúc. Mỗi phase cần một PR riêng, scope nhỏ, có migration và test đi kèm; không triển khai toàn bộ enhancement trong một PR lớn.
