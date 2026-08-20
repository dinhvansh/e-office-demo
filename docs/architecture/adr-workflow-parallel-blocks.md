# ADR: Workflow song song theo khối có thứ tự

- Trạng thái: Accepted
- Ngày: 2026-08-19
- Phạm vi: Workflow Runtime V2, signing, artifact, API và Workflow Studio

## Bối cảnh

Runtime cũ là danh sách step tuần tự và policy `ALL`. Nhu cầu mới phải hỗ trợ nhiều nhánh chạy đồng thời, `ANY` và `MINIMUM_N`, nhưng chưa cần graph tự do hoặc conditional routing. Signing và artifact có side effect nên quyết định policy phải an toàn khi nhiều actor thao tác đồng thời.

## Quyết định

Chọn các block có thứ tự làm thực thể first-class. Block chạy tuần tự; step trong cùng block active song song. Policy được đánh giá trên eligible set đã snapshot.

Chọn PostgreSQL row lock tenant-scoped trên `workflow_instances` làm điểm tuần tự hóa duy nhất. CAS và unique key chỉ bảo vệ idempotency, không thay thế instance lock. Approve/reject dùng quy tắc giao dịch hợp lệ commit trước thắng.

Nhánh thua chuyển `SKIPPED` đồng bộ để mất quyền ngay. Side effect cleanup chạy idempotent qua outbox với danh sách task đã snapshot. Không xóa approval, signer, audit, chữ ký đã commit hoặc artifact bất biến.

Cho phép nhiều USB Token task song song về nghiệp vụ, nhưng tuần tự hóa append PAdES trên cùng sign request bằng artifact lane và source hash/revision. Không cấm nhiều USB step trong cùng block.

## Hệ quả

- Một mô hình biểu diễn được tuần tự, song song và kết hợp.
- Runtime quyết định quyền và tiến trình; projection không thể tự advance.
- Race không tạo block activation, notification hoặc artifact trùng.
- Schema, API và UI phức tạp hơn do block và hai cấp policy.
- Worker cleanup phải được giám sát/retry; lỗi worker không được mở lại quyền.
- Graph tùy ý và reject policy tùy biến tiếp tục ngoài phạm vi.
