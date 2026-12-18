# Quyết định lưu thư viện Skill theo doanh nghiệp

**Trạng thái** Đã chốt phạm vi phát triển DEV và TEST theo yêu cầu triển khai toàn bộ Wave 7. Chưa duyệt phát hành. Quyết định này độc lập với [ADR-08 về nhà cung cấp AI](19-ai-provider-adr.md).

## Phạm vi triển khai

Lưu tối đa 40 bản tùy chỉnh trong một mục tenant_settings cho từng môi trường DEV hoặc TEST. Dùng khóa riêng theo môi trường, lấy doanh nghiệp từ phiên đăng nhập. Không tự nhập dữ liệu cục bộ. Loại các khóa này khỏi API đọc cài đặt chung. Không thay đổi schema. Danh sách nhỏ phù hợp với cách lưu này. Đổi lại, hai người sửa các mục khác nhau vẫn phải chờ cùng một khóa ghi.

| Thao tác trong /api/v1 | Quyền và dữ liệu |
| --- | --- |
| GET /settings/ai/skills/:environment | Phiên quản trị có cả quyền đọc và sửa cài đặt hoặc super_admin của doanh nghiệp. Trả cấu hình và phiên bản. |
| PUT /settings/ai/skills/:environment/:id | Cùng điều kiện với GET. ID là UUID cho mẫu hoặc policy cho chính sách. Kiểm tra phiên bản kỳ vọng, dùng 0 khi tạo. Xung đột trả 409. |
| POST /settings/ai/skills/:environment/:id/test | Cùng quyền quản trị. Thân rỗng. Kiểm tra phản hồi giả lập cho giao thức của cấu hình đã lưu. Không thực hiện kết nối ngoài. |
| GET /applications/:appId/:environment/tasks | Chỉ người có quyền sửa ứng dụng trong DEV và TEST. Chỉ trả tác vụ đang bật cùng tham số cần thiết. Không trả hướng dẫn nội bộ hay chức năng quản lý. |
| POST /applications/:appId/:environment/tasks/check | Quyền sửa DEV hoặc TEST. Nhận operationId, taskId, version, lock_version, activeId, entity và fields. Chỉ kiểm tra danh sách mã trường cố định. Trả bằng chứng và ghi sự kiện, không ghi bản nháp. |

Hợp đồng chính xác nằm ở [library.ts](../../../backend/src/modules/ai/library.ts) và [tasks.ts](../../../backend/src/modules/ai/tasks.ts). Dùng phiên đăng nhập, không chấp nhận API token. Phản hồi không được cache. Trả 400 khi cấu hình không hợp lệ, 403 khi thiếu quyền hoặc hết hạn mức, 404 khi không có ứng dụng trong phạm vi, 409 khi phiên bản đã thay đổi. Gửi lại cùng operationId và nội dung ở cùng phiên bản trả bằng chứng cũ. Một thay đổi bản nháp cần kiểm tra lại.

Bằng chứng trong platform_app_events dùng cùng hàm makeDraft với thao tác lưu. Khi đọc ứng dụng, máy chủ chỉ kèm bằng chứng trùng doanh nghiệp, ứng dụng, môi trường, tác giả, phiên bản kết quả và mã xác thực bản nháp. Không dùng bằng chứng để cấp quyền. Mỗi lần lưu cấu hình ghi dynamic_form_audit_events trong cùng giao dịch. Mục ai.library.DEV và ai.library.TEST bị loại khỏi danh sách cài đặt chung.

Kiểm tra lại vai trò, quyền và trạng thái trong giao dịch. Khóa bản ghi trước khi sửa. Kiểm tra tên trùng, loại tác vụ, trường hợp lệ và giới hạn kích thước. Ghi nhật ký cùng giao dịch với mã, phiên bản và giá trị băm. Không ghi nội dung hướng dẫn, dữ liệu thử hoặc tài liệu. Khi áp dụng đề xuất phải xác minh lại tác vụ và phiên bản. Nếu đã tắt hoặc quyền bị thu hồi, dừng và yêu cầu tải lại.

## Nghiệm thu và hoàn tác

Kiểm tra hai doanh nghiệp, hai môi trường, hai quản trị viên sửa đồng thời, thu hồi quyền, dữ liệu sai, ẩn khóa trong cài đặt chung và rollback khi ghi nhật ký thất bại. Tắt chức năng phân phối để quay về bảy mẫu có sẵn, giữ nguyên dữ liệu doanh nghiệp. Không thay đổi luồng ký, xuất bản, ERP hay gọi nhà cung cấp AI.
