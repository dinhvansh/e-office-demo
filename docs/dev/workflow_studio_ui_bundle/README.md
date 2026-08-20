# Workflow Studio UI Bundle

Bộ tham chiếu triển khai UI Workflow Studio cho E-Office.

## Nội dung

- `PROMPT_IMPLEMENTATION.md`: prompt đầy đủ để giao cho AI coding agent.
- `references/00-workflow-dashboard.png`: dashboard quản lý workflow bên ngoài, gồm danh sách, bộ lọc, trạng thái và nút tạo mới.
- `references/01-create-workflow-options-modal.png`: modal chọn cách tạo workflow.
- `references/02-step-1-workflow-information.png`: wizard bước 1 — Thông tin.
- `references/03-step-2-workflow-canvas.png`: wizard bước 2 — Thiết kế luồng dạng node canvas nhỏ gọn.
- `references/04-step-3-apply-and-activate.png`: wizard bước 3 — Áp dụng & kích hoạt.

## Thứ tự sử dụng

1. Đưa toàn bộ thư mục này cho AI coding agent.
2. Yêu cầu đọc `PROMPT_IMPLEMENTATION.md` trước.
3. Dùng năm ảnh trong `references/` làm source of truth về bố cục, mật độ thông tin và phong cách giao diện.
4. Không sao chép raw enum hoặc logic mock từ ảnh; phải nối API Runtime V2 thật của repository.
