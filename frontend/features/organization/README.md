# Quản trị tổ chức

## Phạm vi

- `/organization` hiển thị cây phòng ban và cơ cấu nhân sự khi có đủ `departments:read`, `users:read` và `positions:read`. Thay đổi cơ cấu yêu cầu cả `departments:update` và `users:update`. Màn hình giữ nguyên các lệnh lưu, chuyển người và xác nhận xóa của hệ thống hiện tại.
- `/users` tìm trên máy chủ theo tên, email và trạng thái. Khi sửa thông tin liên hệ, ứng dụng bỏ qua email, mật khẩu trống và danh sách vai trò không thay đổi. Chọn “Không có” ở quản lý trực tiếp gửi `manager_id: null`.
- `/positions` lấy danh sách theo trạng thái. Tìm theo mã, tên hoặc mô tả trước khi phân trang để không bỏ qua kết quả ở các trang sau. Chức danh có nhân viên không thể xóa.

Hai danh sách dùng chung `components/DirectoryList.tsx` và `DirectoryPager.tsx`. Các lệnh HTTP nằm trong `api/directory.api.ts`. Hook `hooks/useDirectory.ts` quản lý quyền thao tác, truy vấn theo doanh nghiệp và người dùng, cập nhật bộ nhớ đệm và thông báo kết quả. Máy chủ vẫn kiểm tra quyền trên từng API.

## Giới hạn đã biết

Màn hình người dùng cũ có các thao tác duyệt và từ chối tài khoản ở trạng thái `pending`. Giao diện vẫn gọi `POST /users/:id/approve` và `POST /users/:id/reject`, nhưng `backend/src/modules/users/users.routes.ts` chưa đăng ký hai đường dẫn này. Không tính hai thao tác này là đã nghiệm thu đầu cuối. Cần thống nhất quy tắc nghiệp vụ và quyền cấp duyệt trước khi bổ sung API.

## Kiểm tra

Chạy từ thư mục `frontend` với máy chủ thử nghiệm của dự án đang hoạt động.

```sh
npx playwright test --config=playwright.request-picker.config.ts tests/admin-organization-v2.spec.ts
```

Bộ kiểm thử giả lập phản hồi API, kiểm tra ba màn hình ở tám độ rộng từ 360 đến 1920 px, quyền chỉ xem, tìm kiếm, cập nhật trạng thái chức danh và dữ liệu gửi khi sửa số điện thoại. Kiểm thử với máy chủ thật cho thao tác tạm dừng và kích hoạt lại chức danh nằm trong `tests/uat-master-data-position-status.spec.ts`.
