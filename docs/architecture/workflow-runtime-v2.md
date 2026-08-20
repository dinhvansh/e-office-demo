# Workflow Runtime V2

## Mô hình thực thi

Workflow dùng một mô hình duy nhất gồm các khối có thứ tự:

- `workflow_blocks` là khối trong template; các khối chạy tuần tự theo `block_order`;
- `workflow_steps` thuộc đúng một khối; các step trong khối được kích hoạt song song;
- `workflow_instance_blocks`, `workflow_instance_steps`, participant và task là snapshot bất biến của một lần chạy;
- template thay đổi sau khi submit không làm thay đổi policy, mẫu số hoặc participant của runtime đang chạy.

Mỗi block và step có `completion_mode` là `ALL`, `ANY` hoặc `MINIMUM_N`. Policy block tính trên step đủ điều kiện; policy step tính trên task đủ điều kiện. Tập đủ điều kiện và `eligible_count` được snapshot lúc submit, không truy vấn lại template hoặc cơ cấu tổ chức sống.

Mô hình này biểu diễn ba dạng: tuần tự khi mỗi block có một step; song song khi một block có nhiều step; kết hợp khi có nhiều block và ít nhất một block có nhiều step. Không hỗ trợ cạnh nối tự do, vòng lặp hoặc rẽ nhánh theo biểu thức.

## Quyền hành động và chuyển trạng thái

Runtime V2 là nguồn sự thật duy nhất cho quyền hành động. Một lệnh approve, reject hoặc ký chỉ hợp lệ khi task đúng tenant, đúng actor, đúng loại handler và đang `ACTIVE`.

Mọi mutation runtime lấy row lock tenant-scoped trên `workflow_instances` rồi đọc lại block, step và task. Thứ tự truy cập cố định là instance → block → step → task. Với approve/reject đồng thời, giao dịch hợp lệ lấy lock và commit trước thắng; quyết định đã commit không bị đảo hồi tố.

`completion_key` bảo đảm idempotency. Retry đúng key trả kết quả cũ kể cả khi task cuối đã làm instance chuyển terminal. Retry khác key hoặc transition ngoài bảng trạng thái bị từ chối bằng mã lỗi ổn định.

Khi policy đạt ngưỡng:

1. task anh em hoặc step nhánh thua chuyển `SKIPPED` ngay trong transaction;
2. quyền hành động mất hiệu lực ngay khi commit;
3. runtime ghi `WORKFLOW_POLICY_CLEANUP_REQUESTED` cùng transaction;
4. worker thu hồi invitation, OTP, session và object tạm theo payload snapshot, không xóa lịch sử hay artifact bất biến;
5. block kế tiếp được kích hoạt đúng một lần, hoặc instance hoàn tất nếu đây là block cuối.

`SKIPPED` là nhánh hợp lệ không còn cần thiết vì policy đã đạt. `CANCELLED` là runtime bị dừng. Hai trạng thái không được dùng thay nhau.

## Participant và policy snapshot

Assignment được resolve khi submit: `USER` là user active đã cấu hình; `MANAGER` là quản lý của người submit; `DEPARTMENT` là quản lý phòng ban; `POSITION` là các user active giữ chức vụ; `EXTERNAL_PLACEHOLDER` là danh tính ngoài gồm tên và email hợp lệ.

Một internal user trùng trong cùng step chỉ tạo một participant/task. Participant thiếu hoặc inactive làm submit thất bại; runtime không âm thầm giảm mẫu số. `COMPLETED` được tính vào policy, các trạng thái còn lại không được tính.

## Signing và artifact

Bốn loại step được hỗ trợ trong mọi block: `APPROVAL`, `INTERNAL_ELECTRONIC_SIGN`, `USB_TOKEN_SIGN` và `EXTERNAL_SIGN` qua invitation/OTP.

Signer, approval và USB session đều bind vào runtime task tương ứng. Với nhiều USB Token signer trên cùng PDF, task có thể active song song nhưng append PAdES được tuần tự hóa bằng một artifact lane: tại một thời điểm chỉ có một USB session active cho sign request. Session snapshot `source_version_no`, source path và SHA-256; revision `0` là PDF nguồn trước version ký đầu tiên. Mỗi finalize kiểm tra lại instance lock, revision và hash; nguồn cũ bị từ chối bằng `SIGNING_SOURCE_STALE`, còn session mới luôn lấy immutable `document_versions` vừa commit trước đó.

Artifact cuối chỉ được tạo khi Runtime V2 thực sự hoàn tất. Trạng thái document, sign request hoặc signer chỉ là lifecycle/projection, không được dùng để tự điều phối block.

## Migration và tương thích

Migration song song là additive. Workflow tuần tự cũ được backfill thành một block `ALL` cho mỗi step. Runtime đang chạy được backfill dưới maintenance gate, giữ nguyên task, completion key, signer/session, timestamp và document/sign-request projection. Preflight dừng khi gặp tenant thiếu, thứ tự trùng, nhiều active step hoặc trạng thái không nhất quán; postflight đối chiếu 1:1 trước khi mở traffic.

`approval_mode` được giữ trong cửa sổ tương thích nhưng không còn là nguồn mô hình thực thi. Loại luồng được suy ra từ cấu trúc block. Runtime legacy không có snapshot V2 tiếp tục theo read path tương thích và không được tự suy diễn thành block song song.

## Giới hạn còn lại

Chưa hỗ trợ conditional routing, graph tùy ý, delegation, escalation, runtime reassignment, reject policy tùy biến theo block và USB Token cho người ký bên ngoài.
