# Quyết định lưu thư viện Skill theo doanh nghiệp

**Trạng thái** Đã chốt phạm vi phát triển DEV và TEST theo yêu cầu triển khai toàn bộ Wave 7. Chưa duyệt phát hành. Quyết định này độc lập với [ADR-08 về nhà cung cấp AI](19-ai-provider-adr.md).

## Phạm vi triển khai

Lưu tối đa 40 bản tùy chỉnh trong một mục tenant_settings cho từng môi trường DEV hoặc TEST. Dùng khóa riêng theo môi trường, lấy doanh nghiệp từ phiên đăng nhập. Không tự nhập dữ liệu cục bộ. Loại các khóa này khỏi API đọc cài đặt chung. Không thay đổi schema. Danh sách nhỏ phù hợp với cách lưu này. Đổi lại, hai người sửa các mục khác nhau vẫn phải chờ cùng một khóa ghi.

| Thao tác trong /api/v1 | Quyền và dữ liệu |
| --- | --- |
| GET /settings/ai/skills/:environment | Phiên quản trị có cả quyền đọc và sửa cài đặt hoặc super_admin của doanh nghiệp. Trả cấu hình và phiên bản. |
| PUT /settings/ai/skills/:environment/:id | Cùng điều kiện với GET. ID là UUID cho mẫu hoặc policy cho chính sách. Kiểm tra phiên bản kỳ vọng, dùng 0 khi tạo. Xung đột trả 409. |
| POST /settings/ai/skills/:environment/:id/test | Cùng quyền quản trị. Thân rỗng để mô phỏng. Với live=true, kiểm tra cấu hình đã bật bằng mẫu mua hàng và tính hạn mức. |
| GET /applications/:appId/:environment/tasks | Chỉ người có quyền sửa ứng dụng trong DEV và TEST. Chỉ trả tác vụ đang bật cùng tham số cần thiết. Không trả hướng dẫn nội bộ hay chức năng quản lý. |
| POST /applications/:appId/:environment/tasks/check | Quyền sửa DEV hoặc TEST. Nhận operationId, taskId, version, lock_version, activeId, entity và fields. Chỉ kiểm tra danh sách mã trường cố định. Trả bằng chứng và ghi sự kiện, không ghi bản nháp. |

Hợp đồng chính xác nằm ở [library.ts](../../../backend/src/modules/ai/library.ts) và [tasks.ts](../../../backend/src/modules/ai/tasks.ts). Dùng phiên đăng nhập, không chấp nhận API token. Phản hồi không được cache. Trả 400 khi cấu hình không hợp lệ, 403 khi thiếu quyền hoặc hết hạn mức, 404 khi không có ứng dụng trong phạm vi, 409 khi phiên bản đã thay đổi. Gửi lại cùng operationId và nội dung ở cùng phiên bản trả bằng chứng cũ. Một thay đổi bản nháp cần kiểm tra lại.

Bằng chứng trong platform_app_events dùng cùng hàm makeDraft với thao tác lưu. Khi đọc ứng dụng, máy chủ chỉ kèm bằng chứng trùng doanh nghiệp, ứng dụng, môi trường, tác giả, phiên bản kết quả và mã xác thực bản nháp. Không dùng bằng chứng để cấp quyền. Mỗi lần lưu cấu hình ghi dynamic_form_audit_events trong cùng giao dịch. Mục ai.library.DEV và ai.library.TEST bị loại khỏi danh sách cài đặt chung.

Kiểm tra lại vai trò, quyền và trạng thái trong giao dịch. Khóa bản ghi trước khi sửa. Kiểm tra tên trùng, loại tác vụ, trường hợp lệ và giới hạn kích thước. Ghi nhật ký cùng giao dịch với mã, phiên bản và giá trị băm. Không ghi nội dung hướng dẫn, dữ liệu thử hoặc tài liệu. Khi áp dụng đề xuất phải xác minh lại tác vụ và phiên bản. Nếu đã tắt hoặc quyền bị thu hồi, dừng và yêu cầu tải lại.

## Nghiệm thu và hoàn tác

Kiểm tra hai doanh nghiệp, hai môi trường, hai quản trị viên sửa đồng thời, thu hồi quyền, dữ liệu sai, ẩn khóa trong cài đặt chung và rollback khi ghi nhật ký thất bại. Tắt chức năng phân phối để quay về bảy mẫu có sẵn, giữ nguyên dữ liệu doanh nghiệp. Không thay đổi luồng ký, xuất bản hay ERP.

## Cấu hình và giới hạn kết nối

PUT policy nhận policy và credentials. Bỏ qua khóa để giữ nguyên khi cùng mã, giao thức và địa chỉ. Gửi null để xóa. ai.credentials.DEV và ai.credentials.TEST lưu bản mã AES-256-GCM ràng buộc với doanh nghiệp, môi trường, mã, giao thức và địa chỉ. Sao lưu volume ai_provider_keys riêng có kiểm soát truy cập. Mất provider.key thì phải nhập lại khóa của các nhà cung cấp. Không đưa khóa vào frontend, log hay tệp cấu hình triển khai.

AI_EXTERNAL_ENABLED mặc định false. Sau phê duyệt, cho phép địa chỉ HTTPS OpenAI, Anthropic hoặc tên miền do người vận hành khai báo trong AI_PROVIDER_ORIGINS, không kèm đường dẫn. Chỉ môi trường test có AI_LOCAL_TEST mới hỗ trợ gateway loopback cổng 5481. Máy chủ không đi theo chuyển hướng.

GET tasks/providers trả cấu hình đã bật theo quyền sửa. POST tasks/suggest chỉ nhận mã thao tác, cấu hình, phiên bản, tác vụ và một nghiệp vụ định sẵn. Khi áp dụng, tasks/check nhận generationId và đối chiếu bằng chứng, người dùng, phiên bản và trường. Bộ đếm gọi thật và bộ đếm kiểm tra đề xuất dùng cùng giới hạn số lượt nhưng tính riêng theo ngày UTC. Máy chủ giữ trước chi phí tối đa 4096 token mỗi chiều, quyết toán theo phản hồi hợp lệ và giữ mức dự phòng nếu không xác định được chi phí. Tắt AI_EXTERNAL_ENABLED để ngừng mọi cuộc gọi.

## Synthetic brief boundary

AI_EXTERNAL_ENABLED and AI_BRIEF_ENABLED default to false. The operator must approve the destination, data processing and retention before enabling hosted inference. The test-only loopback gateway can accept briefs in an isolated local test environment. The selected profile must be enabled for the requested purpose. Only authenticated DEV and TEST editors can request a design or advice.

The outbound request contains the confirmed synthetic brief, selected preset keys, scalar marker names and filtered field keys, labels and types. Never use personal or confidential information in these inputs. Pattern checks cannot identify every sensitive value. DOCX inspection happens on the E-Office server. The inspection route does not store the file or send its contents to the provider. The audit records identifiers, versions, usage and hashes. A saved draft contains the resulting manifest and any accepted design guidance.

Advice cannot return a writable candidate. Applying a design requires a matching user, tenant, application, revision, task, policy and candidate digest. Publication uses the existing human review process. Consumers receive the checklist only from the guidance section. Turning off external connections stops new calls without deleting previously saved drafts.
