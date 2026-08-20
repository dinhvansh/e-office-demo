# Task: Nền workflow song song và chính sách hoàn tất theo khối

## Mục tiêu

Nâng Workflow Runtime V2 từ một danh sách bước tuần tự thành mô hình **các khối xử lý có thứ tự**:

- các khối chạy tuần tự từ trái sang phải;
- các bước trong cùng một khối được kích hoạt song song;
- mỗi khối có chính sách hoàn tất `ALL`, `ANY` hoặc `MINIMUM_N`;
- mỗi bước có chính sách hoàn tất người được gán riêng: `ALL`, `ANY` hoặc `MINIMUM_N`;
- Runtime V2 vẫn là nguồn sự thật duy nhất cho quyền hành động và chuyển trạng thái.

Mô hình này phải biểu diễn được:

1. **Tuần tự:** mỗi khối có đúng một bước.
2. **Song song:** một khối có nhiều bước.
3. **Kết hợp:** nhiều khối, trong đó có khối một bước và khối nhiều bước.

Không triển khai đồ thị nối tự do hoặc rẽ nhánh theo điều kiện trong task này.

## Thuật ngữ và ngữ nghĩa

### Khối xử lý

Khối là một stage chứa một hoặc nhiều bước. Khi khối được kích hoạt, tất cả bước trong khối cùng chuyển sang `ACTIVE` và phát sinh/kích hoạt task tương ứng.

### Chính sách hoàn tất khối

Chính sách được tính trên **số bước đã hoàn tất trong khối**:

- `ALL`: tất cả bước trong khối phải hoàn tất;
- `ANY`: một bước bất kỳ hoàn tất là khối hoàn tất;
- `MINIMUM_N`: tối thiểu N bước hoàn tất.

Khi điều kiện khối đã đạt, các bước và task chưa hoàn tất còn lại phải chuyển sang `SKIPPED`, ghi lý do `BLOCK_POLICY_SATISFIED`. Không xóa dữ liệu lịch sử.

### Chính sách hoàn tất bước

Chính sách được tính trên **task của những người được gán trong một bước**:

- `ALL`: tất cả người được gán phải hoàn tất;
- `ANY`: một người bất kỳ hoàn tất;
- `MINIMUM_N`: tối thiểu N người hoàn tất.

Khi điều kiện bước đã đạt, task anh em chưa hoàn tất chuyển sang `SKIPPED`, ghi lý do `STEP_POLICY_SATISFIED`. Sau đó runtime mới đánh giá chính sách của khối.

`MINIMUM_N` phải thỏa `1 <= N <= số đối tượng được tính` tại lúc kích hoạt template và một lần nữa sau khi resolve participant khi submit.

### Từ chối

Giữ hành vi hiện tại: một hành động từ chối hợp lệ làm runtime/document đi vào nhánh từ chối. `REJECTED` không được tính như `COMPLETED` cho `ANY` hoặc `MINIMUM_N`. Chính sách từ chối tùy biến nằm ngoài task này.

## Sáu quyết định runtime bắt buộc

Các quyết định dưới đây là contract, không để từng phase tự chọn cách triển khai khác nhau.

### 1. Approve/reject đồng thời

Áp dụng quy tắc **giao dịch hợp lệ lấy instance lock và commit trước thắng**:

- mọi approve, reject, ký hoàn tất, cancel và artifact-finalize phải lấy cùng instance lock trước khi kiểm tra lại trạng thái;
- nếu reject lấy lock trước trên một task `ACTIVE`, runtime chuyển `REJECTED`; approve/ký đến sau nhìn thấy trạng thái terminal và nhận `WORKFLOW_INSTANCE_NOT_ACTIVE`;
- nếu approve/ký lấy lock trước, làm cho policy `ANY/MINIMUM_N` đạt ngưỡng và skip task còn lại, reject đến sau nhận `WORKFLOW_TASK_SKIPPED`;
- hai action trên cùng một task vẫn dùng CAS `ACTIVE -> COMPLETED|REJECTED`; chỉ một action được ghi nhận;
- response xung đột phải ổn định, không trả thành công giả và không thay đổi quyết định đã commit;
- không có luật “reject luôn thắng hồi tố” vì sẽ đảo một quyết định đã commit và có thể đã kích hoạt khối kế tiếp.

Notification/audit chỉ được tạo cho action thắng. Action thua có thể ghi security/diagnostic log nhưng không tạo business event approve/reject.

### 2. State-transition table

Mọi transition ngoài bảng phải bị từ chối. Retry đúng idempotency key trả lại kết quả đã có, không chạy transition lần hai.

| Aggregate | From | To hợp lệ | Tác nhân/điều kiện |
| --- | --- | --- | --- |
| Instance | `DRAFT` | `ACTIVE`, `CANCELLED` | submit hợp lệ hoặc hủy draft |
| Instance | `ACTIVE` | `COMPLETED` | block cuối đạt policy |
| Instance | `ACTIVE` | `REJECTED` | reject hợp lệ thắng instance lock |
| Instance | `ACTIVE` | `CANCELLED`, `FAILED` | lệnh hủy hoặc lỗi terminal được phân loại |
| Instance | terminal | không có | chỉ cho phép đọc/idempotent replay |
| Block | `PENDING` | `ACTIVE` | block trước hoàn tất; block đầu khi submit |
| Block | `ACTIVE` | `COMPLETED` | policy block đạt ngưỡng |
| Block | `ACTIVE` | `REJECTED` | một task reject hợp lệ trong block |
| Block | `ACTIVE` | `FAILED` | số step còn có thể hoàn tất không đủ đạt policy |
| Block | `PENDING`, `ACTIVE` | `CANCELLED` | instance bị reject/cancel/fail |
| Step | `PENDING` | `ACTIVE` | block chứa step được kích hoạt |
| Step | `ACTIVE` | `COMPLETED` | policy participant của step đạt ngưỡng |
| Step | `ACTIVE` | `REJECTED` | task reject hợp lệ |
| Step | `ACTIVE` | `SKIPPED` | policy của block đã thỏa bởi step khác |
| Step | `PENDING`, `ACTIVE` | `CANCELLED` | instance bị reject/cancel/fail |
| Step | `ACTIVE` | `FAILED` | số task còn có thể hoàn tất không đủ đạt policy |
| Task | `PENDING` | `ACTIVE` | step được kích hoạt |
| Task | `ACTIVE` | `COMPLETED`, `REJECTED` | actor command hợp lệ |
| Task | `ACTIVE` | `SKIPPED` | step/block policy đã thỏa |
| Task | `PENDING`, `ACTIVE` | `CANCELLED` | instance bị reject/cancel/fail |
| Task | `ACTIVE` | `EXPIRED`, `FAILED` | deadline hoặc lỗi terminal đã phân loại |

`SKIPPED` nghĩa là nhánh hợp lệ nhưng không còn cần thiết vì policy đã đạt. `CANCELLED` nghĩa là toàn runtime bị dừng. Hai trạng thái không được dùng thay nhau.

### 3. Cleanup qua outbox

Transaction quyết định policy chỉ làm hai việc liên quan cleanup:

1. **Vô hiệu hóa quyền ngay lập tức trong database:** chuyển task/step sang `SKIPPED` hoặc `CANCELLED`. Mọi public/internal signing command bắt buộc kiểm tra active runtime task nên session đến trễ mất quyền ngay khi commit.
2. Ghi một event `WORKFLOW_POLICY_CLEANUP_REQUESTED` cho mỗi policy decision, cùng transaction. Dùng deduplication key `workflow-policy-cleanup:{instanceId}:{scopeType}:{scopeId}:completed`, trong đó scope là `step` hoặc `block`. Vì mỗi scope chỉ được chuyển sang `COMPLETED` một lần, key này không cần version ngầm định. Payload snapshot chính xác `tenantId`, `instanceId`, scope và danh sách `skippedTaskIds`; worker không tự suy diễn lại “nhánh thua” từ template sống.

Outbox worker thực hiện idempotent sau commit:

- thu hồi invitation, OTP, signing token và signing session còn mở;
- hủy USB Token session chưa finalize;
- dọn object tạm chưa trở thành immutable artifact;
- đồng bộ trạng thái signer/approval projection và gửi thông báo “không còn yêu cầu xử lý” nếu sản phẩm bật chức năng này;
- không xóa approval, signer, chữ ký đã commit, audit hoặc immutable artifact.

Worker phải re-read instance/task trong đúng tenant trước side effect. Retry event không được gửi trùng thông báo hoặc xóa nhầm artifact. Cleanup thất bại không mở lại quyền hành động và được quan sát/retry bằng trạng thái outbox.

### 4. Đối tượng được tính vào policy

Policy chỉ tính trên **eligible set đã snapshot**, không tính động từ trạng thái hiện tại:

- cấp block: các `workflow_instance_steps` thuộc block có `counts_toward_policy = true`;
- cấp step: các `workflow_tasks` được tạo từ participant đã resolve và có `counts_toward_policy = true`;
- một internal user resolve trùng từ nhiều assignment trong cùng step chỉ tạo một participant/task và được tính một lần;
- external placeholder hợp lệ tạo đúng một participant/task;
- user inactive/missing hoặc external identity thiếu dữ liệu làm submit thất bại, không âm thầm loại khỏi mẫu số;
- `COMPLETED` được tính; `PENDING`, `ACTIVE`, `REJECTED`, `SKIPPED`, `CANCELLED`, `EXPIRED`, `FAILED` không được tính;
- `is_required` legacy không thay đổi mẫu số. Phase này mọi step/task được tạo đều `counts_toward_policy = true`; optional routing phải có thiết kế riêng;
- eligible count và `minimum_required` được lưu trong snapshot để template/org thay đổi sau submit không đổi kết quả.

`ALL` đạt khi `completed_count >= eligible_count`; `ANY` đạt khi `completed_count >= 1`; `MINIMUM_N` đạt khi `completed_count >= minimum_required`.

Sau mỗi terminal transition, runtime còn phải kiểm tra khả năng đạt ngưỡng:

- `required_count` lần lượt là `eligible_count`, `1` hoặc `minimum_required`;
- `reachable_count = completed_count + actionable_count`, với actionable chỉ gồm `PENDING/ACTIVE` thuộc eligible set;
- nếu `reachable_count < required_count`, step hoặc block chuyển `FAILED`, instance chuyển `FAILED`, các scope chưa terminal chuyển `CANCELLED` và cleanup được enqueue;
- `REJECTED` vẫn dùng luật reject terminal riêng, không đi qua phép tính khả năng đạt ngưỡng.

### 5. Một chiến lược lock duy nhất

Chọn **PostgreSQL row lock trên `workflow_instances`** làm điểm tuần tự hóa duy nhất cho runtime:

```sql
SELECT id
FROM workflow_instances
WHERE id = $instance_id AND tenant_id = $tenant_id
FOR UPDATE;
```

Quy tắc triển khai:

- mọi mutation runtime lấy instance row lock trước, sau đó re-read instance/block/step/task và mới validate/action;
- handler được phép lookup tenant-scoped task để tìm `workflow_instance_id`, nhưng không được mutate approval, signer, session, artifact hoặc task trước khi instance lock đã được lấy và task được re-read;
- chuẩn bị chữ ký/kiểm tra crypto có thể chạy ngoài transaction; bước finalize ghi database phải lấy instance lock và revalidate task/session ngay trước khi persist;
- thứ tự truy cập cố định: instance → block theo `block_order` → step theo `order_in_block,id` → task theo `id`;
- dùng transaction `READ COMMITTED` với row lock này; không trộn advisory lock, distributed lock hoặc dựa vào `SERIALIZABLE` như một chiến lược thứ hai;
- CAS trên task và unique/deduplication constraint vẫn giữ để bảo vệ idempotency, nhưng không thay thế instance lock;
- code path không lấy được tenant-scoped instance lock phải dừng trước side effect;
- thêm test concurrency chứng minh không deadlock và không double-advance.

### 6. Backfill runtime đang chạy

Backfill thực hiện theo maintenance gate: tạm dừng command mutation Runtime V2 và outbox consumer liên quan trong lúc backfill active runtime. Không chạy dual-write nửa vời.

Quy tắc chuyển đổi:

- mỗi instance step cũ trở thành một instance block riêng, giữ nguyên `step_order`, với block policy `ALL`, `eligible_count = 1`;
- step policy được backfill `ALL`; eligible task count lấy từ task/participant đã snapshot của step, không resolve lại từ template hoặc cơ cấu tổ chức hiện tại;
- trạng thái block copy từ step tương ứng: `PENDING -> PENDING`, `ACTIVE -> ACTIVE`, `COMPLETED -> COMPLETED`, `REJECTED -> REJECTED`, `CANCELLED -> CANCELLED`, `FAILED -> FAILED`;
- giữ nguyên toàn bộ timestamps, task status, `completion_key`, signer/session, document/sign-request status; migration không kích hoạt task, không gửi outbox và không tạo artifact;
- instance `ACTIVE` tuần tự phải có đúng một active step/block, mọi block trước terminal hợp lệ và mọi block sau `PENDING`;
- instance terminal không được có task `ACTIVE`;
- Runtime V2 có instance step nhưng `runtime_status`/tenant bị thiếu, nhiều active step, thứ tự trùng hoặc trạng thái không khớp phải xuất hiện trong preflight và làm migration dừng; không tự đoán/sửa;
- instance legacy không có snapshot Runtime V2 được giữ read-only theo đường tương thích, không tự nâng thành runtime block;
- sau backfill chạy postflight đối chiếu 1:1 số instance step/block, active task, completion key và trạng thái document/sign request trước khi mở lại traffic.

## Phạm vi nghiệp vụ

Mọi loại bước Runtime V2 hiện tại phải có thể nằm trong khối song song:

- `APPROVAL`;
- `INTERNAL_ELECTRONIC_SIGN`;
- `USB_TOKEN_SIGN`;
- `EXTERNAL_SIGN` (ký điện tử ngoài qua invitation/OTP hiện tại).

Ký số USB Token cho người bên ngoài là task riêng. Task này chỉ phải bảo đảm `EXTERNAL_SIGN` hiện tại hoạt động đúng trong khối và bị thu hồi an toàn nếu trở thành nhánh thua của `ANY/MINIMUM_N`.

### Nhiều USB Token trong cùng khối song song

Cho phép nhiều bước/người ký USB Token trong cùng một block. Đây là chữ ký PAdES nhiều người bình thường; không cấm ở validation template.

Cần tách hai khái niệm:

- các runtime task vẫn `ACTIVE` song song và người ký có thể nhận việc cùng lúc;
- việc cấp digest/manifest và append một chữ ký mật mã vào **cùng PDF** phải đi qua một artifact signing lane tuần tự, vì mỗi chữ ký sau phải ký trên revision chứa các chữ ký đã commit trước đó.

Artifact signing lane không phải một lock strategy thứ hai. Quyền cấp/release lane được quyết định trong transaction đã lấy `workflow_instances ... FOR UPDATE` và lưu thành durable database state.

Contract tối thiểu:

1. Revision hiện tại được biểu diễn bởi immutable `document_versions.version_no`; revision `0` là PDF nguồn trước version ký đầu tiên. `documents.signed_file_path` và `hash` trỏ tới revision đã commit mới nhất.
2. Trước khi phát manifest cho Agent, runtime lấy instance row lock và cấp lane cho đúng `workflow_task_id` nếu lane đang trống.
3. USB session snapshot `source_version_no`, source path, source hash và `workflow_task_id` giữ lane. Chỉ session giữ lane mới được nhận digest/manifest để mở PIN và ký.
4. Finalize lấy lại instance row lock, revalidate task còn `ACTIVE`, session/lane owner, revision và source hash trước khi persist.
5. Finalize hợp lệ lưu một immutable PDF revision mới với `version_no = latest + 1`, cập nhật document pointer/hash rồi release lane; task USB kế tiếp lấy manifest từ revision mới nhất.
6. Session hết hạn, bị skip/cancel hoặc finalize lỗi phải vô hiệu quyền lane ngay trong database; cleanup vật lý và đánh thức task chờ tiếp theo đi qua outbox idempotent.
7. Upload/finalize dựa trên revision cũ bị từ chối bằng `SIGNING_SOURCE_STALE`; hệ thống cấp session mới từ revision hiện tại và yêu cầu ký lại, không cố merge hai nhánh PDF đã ký độc lập.

UI phải hiển thị rõ task vẫn thuộc khối song song nhưng trạng thái ký số có thể là `Đang chờ lượt tạo chữ ký số`. Không yêu cầu người dùng nhập PIN hoặc ký trên một manifest khi chưa giữ lane.

## Thiết kế dữ liệu

Thực hiện impact map và ADR ngắn trước migration. Thiết kế đích ưu tiên hai thực thể first-class:

### Template

- Thêm `workflow_blocks` có tối thiểu: `id`, `tenant_id`, `workflow_id`, `block_order`, `name`, `completion_mode`, `minimum_required`, timestamps.
- `workflow_steps` thuộc đúng một block và có `order_in_block` ổn định.
- Thêm chính sách hoàn tất participant vào `workflow_steps`: `completion_mode`, `minimum_required`.
- Ràng buộc tenant-aware cho block, workflow và step; không dựa vào ID đơn lẻ.

### Runtime snapshot

- Thêm `workflow_instance_blocks` snapshot tên, thứ tự, chính sách, `minimum_required`, `eligible_count`, trạng thái và các mốc thời gian.
- `workflow_instance_steps` tham chiếu instance block; snapshot chính sách hoàn tất bước, `minimum_required`, `eligible_count` và `counts_toward_policy`.
- `workflow_tasks` snapshot `counts_toward_policy`; không tính mẫu số bằng cách query assignment/template sống.
- Thêm `SKIPPED` vào trạng thái instance step và task.
- Lưu `skipped_at` và `skip_reason` để audit được vì sao một nhánh không còn hành động.

### Tương thích dữ liệu cũ

- Migration phải additive; không sửa migration đã áp dụng.
- Backfill template tuần tự cũ thành một block riêng cho mỗi bước với `ALL`.
- Backfill runtime phải tuân thủ nguyên văn quyết định “Backfill runtime đang chạy” ở trên.
- Không tự suy diễn dữ liệu legacy `parallel` thành hành vi mới nếu không có cấu trúc block rõ ràng.
- Giữ `approval_mode` trong giai đoạn tương thích nếu code cũ còn đọc; xác định rõ khi nào nó chỉ là projection hoặc được loại bỏ.
- Rehearse migration trên PostgreSQL có dữ liệu giống production và có truy vấn preflight/postflight.

## Runtime và giao dịch

### Submit

- Validate cấu trúc block và policy trong tenant hiện tại.
- Resolve assignments như hiện tại.
- Snapshot block, step, participant và task trong cùng transaction.
- Chỉ block đầu tiên được kích hoạt; mọi block sau ở `PENDING`.
- Trong block đầu, tất cả bước và task đủ điều kiện được kích hoạt đồng thời.
- Notification/email intent ghi qua outbox trong cùng transaction, không gửi network trong transaction.

### Hoàn tất task

Trong transaction đã lấy tenant-scoped `workflow_instances ... FOR UPDATE`:

1. xác thực tenant, actor, task `ACTIVE` và đúng loại handler;
2. áp dụng `completion_key` idempotent như hiện tại;
3. hoàn tất task;
4. đánh giá chính sách hoàn tất bước;
5. nếu bước hoàn tất, đánh giá chính sách hoàn tất block;
6. nếu block hoàn tất, skip các nhánh thua và kích hoạt toàn bộ bước của block kế tiếp;
7. chỉ hoàn tất runtime và enqueue final artifact khi block cuối hoàn tất;
8. ghi audit và outbox intent nguyên tử với thay đổi trạng thái.

Hai task song song hoàn tất cùng lúc không được:

- kích hoạt block kế tiếp hai lần;
- tạo trùng task, notification hoặc artifact event;
- ghi đè `completion_key`;
- cho phép nhánh đã `SKIPPED` tiếp tục hành động.

### Dọn nhánh thua

Khi task ký bị `SKIPPED`:

- quyền bị vô hiệu ngay bằng active-task gate trong transaction quyết định;
- enqueue cleanup durable theo contract outbox ở trên;
- worker thu hồi invitation/session/OTP chưa dùng;
- worker hủy USB signing session chưa finalize;
- không xóa signer, approval hoặc audit đã có;
- command finalize đến trễ phải bị từ chối bằng mã lỗi ổn định;
- không phát sinh PDF cuối cho đến khi toàn runtime hoàn tất.

## API

API create/update/clone/get workflow phải round-trip được cấu trúc:

```json
{
  "blocks": [
    {
      "name": "Thẩm định song song",
      "order": 1,
      "completion_mode": "ANY",
      "minimum_required": null,
      "steps": [
        {
          "step_type": "APPROVAL",
          "completion_mode": "ALL",
          "minimum_required": null
        }
      ]
    }
  ]
}
```

Yêu cầu:

- Zod/API chỉ nhận enum được hỗ trợ thật;
- `minimum_required` chỉ được gửi với `MINIMUM_N`;
- clone phải copy block, step, assignment và policy, không copy runtime;
- response runtime trả block/step/task status đủ để UI dựng tiến trình;
- API cũ chỉ được giữ nếu có mapping không mất dữ liệu; nếu không phải version/retire rõ ràng;
- mọi lookup và mutation phải tenant-scoped.

## Workflow Studio UI

Canvas không cho nối cạnh tự do trong phase này. Thể hiện bằng các cột/khung block:

- nút thêm khối tuần tự;
- nút thêm bước song song trong một khối;
- kéo thả đổi thứ tự khối và thứ tự bước trong khối;
- chọn chính sách khối `Tất cả / Một nhánh bất kỳ / Tối thiểu N nhánh`;
- chọn chính sách bước `Tất cả / Một người bất kỳ / Tối thiểu N người`;
- chỉ hiện input N khi chọn `MINIMUM_N`;
- cảnh báo rõ các nhánh còn lại sẽ dừng khi `ANY/MINIMUM_N` đạt điều kiện;
- preview và màn hình chi tiết hiển thị block song song, nhánh đang chạy và nhánh bị bỏ qua;
- “Công việc của tôi” không tính task `SKIPPED` vào công việc chờ xử lý hoặc đã hoàn thành, nhưng vẫn giữ trong lịch sử với nhãn `Bỏ qua`, lý do dễ hiểu và chỉ cho phép xem;
- màn hình công việc polling/refetch để task vừa bị policy skip sớm mất nút hành động; backend active-task gate vẫn là lớp chặn có thẩm quyền;
- không hiển thị raw enum.

Màn hình Thông tin chung có preset “Cách vận hành của luồng”:

- `Tuần tự`: tách nguyên tử mỗi bước thành một block `ALL` riêng;
- `Song song`: gom nguyên tử toàn bộ bước vào một block `ALL`, để tất cả bước được kích hoạt cùng lúc và luồng hoàn tất khi tất cả bước hoàn tất;
- `Kết hợp`: chuyển người dùng sang canvas để tự chia block và cấu hình policy từng block.

Preset chỉ tổ chức lại cấu trúc block, giữ nguyên step, assignment và policy participant. Không lưu thêm enum loại luồng độc lập trong database vì giá trị đó có thể lệch với cấu trúc block thực tế.

Nhãn “Loại luồng” được suy ra từ cấu trúc:

- `Tuần tự`: mọi block có một bước;
- `Song song`: một block có nhiều bước;
- `Kết hợp`: có nhiều block và ít nhất một block có nhiều bước.

UI phải có unsaved-change warning, loading/disabled state, chống double submit, keyboard/focus state và responsive theo bundle Workflow Studio hiện tại.

## Phân quyền và audit

- Chỉ active runtime task trong đúng tenant mới cấp quyền hành động.
- Người thuộc nhánh bị skip mất quyền ngay lập tức.
- Ghi audit cho: kích hoạt block, hoàn tất step, đạt policy block/step, skip nhánh, kích hoạt block kế tiếp và hoàn tất runtime.
- Audit phải lưu policy và số đếm tại thời điểm quyết định để điều tra race condition.

## Kế hoạch triển khai

### Phase 1 — Domain và migration

- Impact map và ADR.
- Schema template/runtime block, policy và trạng thái `SKIPPED`.
- Migration, backfill, constraint và preflight/postflight.
- Repository/API read path tương thích dữ liệu cũ.

### Phase 2 — Runtime engine

- Snapshot block khi submit.
- Kích hoạt song song.
- Bộ đánh giá `ALL/ANY/MINIMUM_N` ở cả step và block.
- Skip/cancel nhánh thua, concurrency guard, audit và outbox.

### Phase 3 — Tích hợp các loại bước

- Approval.
- Ký điện tử nội bộ.
- USB Token nội bộ.
- Ký điện tử bên ngoài qua OTP.
- Artifact completion và reject/resubmit.

### Phase 4 — API và Workflow Studio

- CRUD/clone/preview/activate block-aware.
- Canvas khối song song và property panel.
- Runtime progress UI.
- Feature flag rollout; chỉ bật tạo flow mới khi backend/runtime đã hoàn chỉnh.

### Phase 5 — Migration rehearsal và UAT

- Chạy PostgreSQL integration với database thật.
- Rehearse upgrade/rollback application trên bản sao dữ liệu.
- UAT Docker golden paths và concurrency.
- Bật feature flag theo tenant hoặc môi trường.

## Test bắt buộc

### Unit/contract

- Validate `ALL`, `ANY`, `MINIMUM_N` và ngưỡng N.
- Chỉ eligible snapshot được tính; duplicate assignment, trạng thái skipped/rejected/failed không làm sai mẫu số.
- Mọi transition ngoài state-transition table bị từ chối bằng mã lỗi ổn định.
- Phân loại tuần tự/song song/kết hợp.
- Snapshot policy không đổi khi template bị sửa.
- Nhánh `SKIPPED` không còn quyền hành động.
- Clone và API round-trip không mất block/policy.

### PostgreSQL integration

- Backfill workflow/runtime tuần tự đang có.
- Preflight chặn active runtime bất thường và postflight chứng minh không đổi task/session/document projection.
- Một block `ALL` chỉ hoàn tất khi mọi step hoàn tất.
- Một block `ANY` hoàn tất đúng một lần và skip nhánh thua.
- `MINIMUM_N` hoàn tất đúng ngưỡng.
- Hai completion đồng thời chỉ kích hoạt block kế tiếp một lần.
- Race approve/reject kiểm tra cả hai thứ tự lấy lock: reject-first và approve-first.
- Mọi runtime mutation dùng instance row lock; test timeout chứng minh không có đường finalize đi vòng qua lock.
- Retry cùng `completion_key` không tăng bộ đếm.
- Cleanup event được enqueue cùng transaction, dedupe khi retry và worker retry an toàn.
- Task bị skip mất quyền ngay cả khi cleanup worker chưa chạy.
- Khi ngưỡng không còn reachable, runtime fail đúng một lần và không phát artifact.
- Hai USB task trong cùng block đều `ACTIVE`, nhưng chỉ một task được cấp artifact signing lane tại một thời điểm.
- USB finalize tạo chuỗi immutable revision tăng đơn điệu; chữ ký thứ hai dùng hash của revision đã chứa chữ ký thứ nhất.
- USB session stale/expired/skipped không finalize được, release lane idempotent và task kế tiếp tiếp tục được.
- Cross-tenant block/step/task ID bị từ chối trước side effect.

### E2E

- Hai phê duyệt song song với `ALL`.
- Hai phê duyệt song song với `ANY`.
- Khối kết hợp: phê duyệt song song → ký nội bộ → ký ngoài.
- Hai người ký USB Token trong cùng block hoàn tất thành một PDF chứa đủ hai chữ ký PAdES.
- `ANY` có nhánh ký ngoài: invitation nhánh thua bị thu hồi.
- Reload/polling hiển thị ổn định trạng thái song song và skipped.
- Người đã nhận task thấy task chuyển sang `Bỏ qua` trong “Công việc của tôi”, không còn nút phê duyệt/ký và không làm tăng bộ đếm chờ xử lý/hoàn thành.
- Workflow tuần tự cũ vẫn chạy không thay đổi.

## Tiêu chí hoàn tất

- Không còn đường code dùng document/sign-request status để thay Runtime V2 điều phối block.
- Workflow cũ chạy đúng như trước sau migration.
- Runtime mới hỗ trợ tuần tự, song song và kết hợp bằng cùng một mô hình block.
- `ANY/MINIMUM_N` hoạt động đúng ở cấp block và cấp người được gán.
- Race completion không tạo activation, notification hay artifact trùng.
- Approval và toàn bộ loại ký hiện tại hoạt động trong block song song.
- Backend build/test, PostgreSQL integration, frontend typecheck/lint/Playwright và Docker UAT đều đạt.
- Tài liệu kiến trúc Runtime V2 và giới hạn tính năng được cập nhật trước khi bật production.

## Ngoài phạm vi

- Rẽ nhánh theo biểu thức/điều kiện dữ liệu.
- Vòng lặp và nối cạnh tùy ý.
- Delegation, escalation và runtime reassignment.
- Chính sách từ chối tùy biến theo block.
- USB Token/chứng thư số dành cho người ký bên ngoài.
