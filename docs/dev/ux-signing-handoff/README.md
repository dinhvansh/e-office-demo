# E-Office — Cập nhật UX/UI luồng trình ký

## Vai trò của AI thực hiện

Bạn là Senior Product Engineer phụ trách E-Office Workflow Runtime V2. Hãy kiểm tra codebase hiện tại, xác định đúng component, route, API contract và state machine đang được sử dụng, sau đó triển khai thay đổi dưới đây theo hướng additive, không phá vỡ dữ liệu hoặc luồng ký hiện có.

Không đoán tên file, model, enum hoặc API. Trước khi sửa, phải đọc code và đối chiếu implementation hiện tại.

## Việc phải làm trước khi code

1. Kiểm tra Git branch, working tree, HEAD, remote divergence và thay đổi chưa commit.
2. Đọc các chỉ dẫn trong `AGENTS.md`, `.agents/`, `.codex/` nếu có.
3. Tìm toàn bộ route/component liên quan đến:
   - Wizard tạo yêu cầu phê duyệt/ký.
   - Workflow preview và workflow snapshot.
   - Participant, approval task, signing task.
   - PDF field placement editor.
   - Review/submit screen.
4. Xác nhận source of truth phân biệt bước `APPROVE` và `SIGN`.
5. Xác nhận Runtime V2 hiện chỉ chạy tuần tự; trong một bước, tất cả assignment phải hoàn thành.
6. Báo ngắn gọn phạm vi file dự kiến sửa trước khi triển khai.

## Mục tiêu nghiệp vụ

Sửa lỗi UX hiện tại: workflow chỉ có người phê duyệt nhưng hệ thống vẫn chuyển người dùng vào editor đặt vị trí ký với trạng thái `0 người ký / 0 vị trí ký`.

Kết quả mong muốn:

- Người phê duyệt và người ký được phân biệt rõ.
- Workflow không có bước ký không được mở editor đặt vị trí ký.
- Chỉ participant thuộc bước `SIGN` xuất hiện trong editor.
- Có màn hình kiểm tra toàn bộ dữ liệu trước khi gửi.
- Nhãn CTA thay đổi đúng theo cấu hình workflow.
- Không làm suy yếu invariant hoặc validation của Workflow Runtime V2.

## Luồng điều hướng bắt buộc

### Trường hợp 1 — Chỉ có bước phê duyệt

```text
Tài liệu
→ Quy trình
→ Thông báo & đính kèm
→ Kiểm tra và gửi
→ Gửi phê duyệt
```

Không khởi tạo hoặc điều hướng tới editor đặt vị trí ký.

### Trường hợp 2 — Chỉ có bước ký

```text
Tài liệu
→ Quy trình
→ Thông báo & đính kèm
→ Đặt vị trí ký
→ Kiểm tra và gửi
→ Gửi ký
```

### Trường hợp 3 — Có cả phê duyệt và ký

```text
Tài liệu
→ Quy trình
→ Thông báo & đính kèm
→ Đặt vị trí ký
→ Kiểm tra và gửi
→ Gửi phê duyệt và ký
```

## Quy tắc xác định loại workflow

Không suy luận từ tên bước, tên workflow, badge UI hoặc số participant tổng.

Phải xác định từ snapshot/runtime step type đã chốt:

```ts
const hasApprovalStep = snapshot.steps.some(step => step.stepType === 'APPROVE');
const hasSigningStep = snapshot.steps.some(step => step.stepType === 'SIGN');
```

Tên enum thực tế phải lấy từ codebase; đoạn trên chỉ mô tả ý nghĩa.

CTA cuối:

| Cấu hình | CTA |
|---|---|
| Chỉ APPROVE | `Gửi phê duyệt` |
| Chỉ SIGN | `Gửi ký` |
| APPROVE + SIGN | `Gửi phê duyệt và ký` |

## Màn hình 1 — Quy trình áp dụng

![Màn hình Quy trình áp dụng](./images/01-workflow-approval-only.jpg)

### Thay đổi

- Đổi tiêu đề bước thành `Quy trình` thay cho thuật ngữ tiếng Anh nếu UI hiện tại đang dùng `Workflow`.
- Hiển thị thứ tự bước, tên bước, người xử lý, loại hành động và SLA.
- Phân biệt badge `Phê duyệt`, `Ký điện tử`, `Ký số USB Token`.
- Nếu không có bước ký, hiển thị thông báo:

> **Quy trình này không có bước ký**
> Tài liệu sẽ được gửi phê duyệt và không cần đặt vị trí ký.

- Dòng dưới nút `Tiếp tục` phải ghi đúng bước kế tiếp: `Thông báo & đính kèm`.
- Không hiển thị từ `editor`, `snapshot` hoặc mô tả kỹ thuật cho người dùng cuối.

### Điều kiện

- `hasSigningStep === false`: sau màn hình này vẫn đi tới `Thông báo & đính kèm`, sau đó đi thẳng tới `Kiểm tra và gửi`.
- Không được tạo field placeholder cho approval participant.

## Màn hình 2 — Thông báo & đính kèm

![Màn hình Thông báo và đính kèm](./images/02-notification-attachments.jpg)

### Thành phần

1. **Người nhận bản sao (CC)**
   - Tìm theo tên hoặc email.
   - Hiển thị người đã chọn bằng chip.
   - CC chỉ nhận thông báo, không phát sinh approval/signing task.

2. **Lời nhắn khi gửi**
   - Textarea có giới hạn ký tự.
   - Dữ liệu phải được giữ khi quay lại bước trước hoặc tiếp tục bước sau.

3. **Tài liệu tham khảo**
   - Kéo thả hoặc chọn file.
   - Hiển thị tên, dung lượng, trạng thái tải và nút xoá.
   - Tuân thủ giới hạn file hiện có của backend; không hard-code giới hạn khác API.

### Bỏ khỏi UI

- Khối giải thích `workflow snapshot`.
- Cảnh báo dài về người ký ngoài nếu workflow không cấu hình người ký ngoài.
- Các empty state màu lớn không tạo hành động hữu ích.

## Màn hình 3 — Kiểm tra và gửi

![Màn hình Kiểm tra và gửi](./images/03-review-submit.jpg)

### Nội dung bắt buộc

- Tài liệu chính: tên, loại file, số trang, dung lượng và link xem.
- Loại văn bản và thời hạn hiệu lực.
- Toàn bộ thứ tự xử lý theo snapshot đã chốt.
- Loại hành động của từng bước.
- Tổng kết: số bước, tuần tự, có/không có bước ký.
- CC, lời nhắn và file tham khảo.
- Trạng thái số lượng field ký đã đặt nếu có bước `SIGN`.

### Validation

- Với workflow chỉ phê duyệt: hiển thị `Sẵn sàng gửi phê duyệt`.
- Với workflow có ký: chỉ sẵn sàng khi mọi signer có đủ field bắt buộc.
- Nếu thiếu field, hiển thị chính xác signer bị thiếu và link quay lại editor.
- Nút submit không được gọi API nếu validation client thất bại.
- Backend vẫn phải giữ validation authoritative; không chỉ dựa vào frontend.

### Sau khi gửi

- Không cho thay đổi participant snapshot của workflow instance.
- Xử lý double-click/idempotency theo cơ chế hiện có.
- Hiển thị trạng thái loading trên CTA, không dùng toast như một bước điều hướng.

## Màn hình 4 — Editor đặt vị trí ký

![Editor đặt vị trí ký](./images/04-signature-editor.jpg)

### Điều kiện mở editor

Chỉ mở khi `hasSigningStep === true` và có ít nhất một signing participant hợp lệ.

Nếu API trả về mâu thuẫn, ví dụ có bước `SIGN` nhưng không resolve được signer, phải chặn luồng và hiển thị lỗi cấu hình có thể xử lý; không âm thầm coi thành workflow chỉ phê duyệt.

### Bố cục

- Ẩn sidebar điều hướng chính để ưu tiên không gian PDF.
- Thanh trên gồm: quay lại, tên tài liệu, tiến độ đặt field, lưu nháp, tiếp tục kiểm tra.
- Cột trái chỉ hiển thị signer.
- Khu vực giữa là PDF viewer.
- Cột phải là công cụ và thuộc tính field.
- Thảo luận thu gọn thành panel/drawer.
- Danh sách `Vị trí đã đặt` cho phép điều hướng tới đúng trang và field.

### Danh sách signer

Mỗi signer hiển thị:

- Thứ tự bước ký.
- Tên và email.
- Phương thức `Ký điện tử` hoặc `Ký số USB Token`.
- Số vị trí đã đặt.
- Trạng thái `Đã hoàn tất` hoặc `Chưa đặt vị trí`.

Approval participant tuyệt đối không xuất hiện trong danh sách này.

### Công cụ field

- Chữ ký.
- Họ và tên.
- Ngày ký.
- Ô nhập chữ.
- Checkbox.
- Thuộc tính bắt buộc/không bắt buộc.
- Kích thước field.
- Xoá field.
- Undo/Redo.

Phải giữ tương thích với schema field hiện tại; không thêm loại field backend chưa hỗ trợ nếu chưa mở rộng contract và migration tương ứng.

### Quy tắc phương thức ký

- `Ký điện tử`: hỗ trợ field kéo/thả và resize theo chức năng hiện có.
- `Ký số USB Token`: sử dụng field đã được chỉ định cho đúng signing task; không cho signer chọn nhầm field của người khác.
- Không thay đổi kiến trúc Gateway/Local Agent/PAdES trong phase UX này nếu không có lỗi contract bắt buộc phải sửa.

## Trạng thái và hành vi dùng chung

### Quay lại

- Người dùng có thể mở lại các bước đã hoàn thành trước khi gửi.
- Không làm mất CC, lời nhắn, file đính kèm hoặc field đã đặt.
- Nếu thay đổi tài liệu hoặc workflow làm invalid field cũ, phải cảnh báo và yêu cầu xác nhận trước khi xoá/rebuild field.

### Loading

Sử dụng trạng thái tại vùng hành động:

- `Đang tải quy trình…`
- `Đang chuẩn bị tài liệu…`
- `Đang lưu vị trí…`
- `Đang gửi phê duyệt…`

Không dùng toast `Đang chuyển sang editor...` cho điều hướng bình thường.

### Lỗi

- Lỗi cấu hình workflow phải nêu rõ bước/assignment bị lỗi.
- Lỗi upload phải giữ các dữ liệu đã nhập khác.
- Lỗi submit cho phép retry an toàn và không tạo workflow instance trùng.
- Không nuốt lỗi backend hoặc tự nới validation để đi tiếp.

## Yêu cầu responsive

- Tối ưu desktop 1920×1080 và 1366×768.
- Ở 1366px, PDF vẫn là vùng ưu tiên.
- Sidebar editor phải ẩn; panel công cụ/thảo luận có thể thu gọn.
- Không để CTA quan trọng nằm ngoài viewport mà không có sticky footer/header.

## Yêu cầu triển khai

- Tái sử dụng design system, token, component và icon hiện có.
- Không tạo phiên bản component trùng chức năng nếu có thể mở rộng component hiện tại.
- Không giữ song song legacy editor và editor mới nếu cả hai phục vụ cùng route; xác định migration/cutover rõ ràng.
- Không hard-code tên người, email, workflow hoặc loại tài liệu trong UI.
- Tất cả dữ liệu hiển thị phải tenant-scoped.
- Giữ nguyên composite FK, invariant chống cross-tenant và Runtime V2 task binding.
- Không thay đổi policy tuần tự/ALL của Runtime V2 trong phase này.
- Không gán signing task ID thủ công để vượt validation.

## Test bắt buộc

### Unit/component test

- Suy ra đúng `hasApprovalStep` và `hasSigningStep`.
- Suy ra đúng CTA cho ba loại workflow.
- Filter participant đúng: editor chỉ nhận signer.
- Validation thiếu field trả đúng signer.
- Dữ liệu wizard được giữ khi back/next.

### Integration/backend test

- Approval-only workflow submit thành công mà không có signature field.
- Workflow có `SIGN` nhưng thiếu field bị từ chối.
- Signing field bind đúng participant/task/tenant.
- Submit retry không tạo instance hoặc task trùng.

### E2E

1. Tạo yêu cầu chỉ phê duyệt → không thấy editor → CTA `Gửi phê duyệt`.
2. Tạo yêu cầu chỉ ký → vào editor → đặt đủ field → CTA `Gửi ký`.
3. Tạo yêu cầu phê duyệt + ký → editor chỉ thấy signer → CTA `Gửi phê duyệt và ký`.
4. Quay lại nhiều bước → dữ liệu không mất.
5. Ở 1366px không có control quan trọng bị che hoặc tràn.

## Tiêu chí hoàn thành

- Không còn trường hợp `0 người ký / 0 vị trí ký` nhưng vẫn mở editor.
- Approval participant không xuất hiện trong editor.
- CTA và thông báo đúng với cấu hình workflow.
- Màn kiểm tra hiển thị đủ dữ liệu trước khi gửi.
- Validation frontend và backend nhất quán.
- Không có regression với ký điện tử và ký số USB Token.
- Lint, typecheck, backend test, frontend test và Playwright liên quan đều pass.
- Có ảnh UAT cho ba trường hợp: approval-only, sign-only, approval + sign.

## Cách bàn giao kết quả

Khi hoàn tất, báo cáo theo cấu trúc:

1. Git status trước và sau.
2. Nguyên nhân UX cũ.
3. File đã sửa và mục đích từng file.
4. Quyết định kiến trúc/state routing.
5. Test đã chạy và kết quả cụ thể.
6. Ảnh UAT theo từng trường hợp.
7. Rủi ro hoặc phần chưa hoàn tất; không được nói “hoàn tất” nếu còn test fail.
