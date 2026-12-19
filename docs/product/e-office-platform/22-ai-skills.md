# Trung tâm AI

Phạm vi thử nghiệm Wave 7, EX13. Không dùng RAG, embedding, cơ sở dữ liệu vector hoặc dữ liệu hồ sơ thật. Kết nối mô hình ngoài mặc định tắt.

## Tác vụ trong Studio

1. Mở Ứng dụng, chọn ứng dụng trong môi trường Phát triển hoặc Kiểm thử rồi mở Trợ lý AI.
2. Chọn mẫu tác vụ từ danh sách. Xem nguồn dữ liệu và loại kết quả ngay cạnh tên tác vụ.
3. Với biểu mẫu, chọn Dùng ví dụ hoặc nhập mô tả giả lập. Chọn Tạo đề xuất thử, bỏ chọn trường không cần thiết rồi chọn Áp dụng vào bản nháp.
4. Kiểm tra lại trong Biểu mẫu. Khi áp dụng, máy chủ kiểm tra các mã trường và ghi bằng chứng. Chỉ Lưu bản nháp mới ghi cấu hình ứng dụng. Giữ nguyên quy trình kiểm tra và phát hành hiện tại.

| Skill | Khả năng trong bản mô phỏng |
| --- | --- |
| Phác thảo trường từ mô tả | Gợi ý trường cho nhóm hiện tại theo mẫu thanh toán, mua hàng và công tác. Không tạo ứng dụng độc lập. |
| Bổ sung trường cho biểu mẫu | Dùng cùng danh mục trường, loại mã và nhãn đã tồn tại. |
| Thiết kế quy trình | Thử điều kiện số tiền lớn hơn ngưỡng. Không thay đổi quy trình hoặc tạo nhiệm vụ. |
| Liên kết trường DOCX | Đối chiếu mã trong đoạn văn bản dán vào với trường đơn. Không tải lên hoặc sửa tệp. |
| Gợi ý công thức | Liệt kê biểu thức SUM cho các cột số có thể dùng. |
| Tóm tắt văn bản | Trích tối đa ba câu theo từ khóa, ưu tiên quyết định, thời hạn và số tiền. |
| Giải thích lỗi cấu hình | Hiển thị kết quả kiểm tra cục bộ hiện có của biểu mẫu. |

## Quản lý

Mở **Cấu hình → Trung tâm AI** tại `/settings/ai/skills`. Quản trị viên cần cả quyền đọc và cập nhật cài đặt. Vai trò super_admin dùng quyền quản trị hiện có. Quyền chủ ứng dụng không cấp quyền quản lý Skill.

Chọn Tạo Skill hoặc Sao chép. Mỗi lần lưu, bật hoặc tắt sẽ tăng phiên bản. Bảy mẫu gốc chỉ cho phép sao chép. Trong DEV và TEST, chủ ứng dụng và người thiết kế thấy tác vụ đã bật ở môi trường tương ứng. API tác vụ ẩn hướng dẫn và ví dụ nội bộ.

Chọn **Chạy thử** trên một trong bảy mẫu hoặc bản sao đang bật. Hai mẫu biểu mẫu nhận mô tả và hiển thị mã trường đề xuất. Mẫu DOCX và tóm tắt có nút Dùng ví dụ. Mẫu công thức dùng bảng chi phí giả lập. Mẫu giải thích lỗi dùng phiếu có nhãn trống và mã tiền sai. Đóng hộp thoại để bỏ kết quả. Thử nghiệm không mở ứng dụng hay ghi vào bản nháp.

- Với đề nghị thanh toán, sao chép mẫu bổ sung trường rồi chọn Số hóa đơn và Mã trung tâm chi phí. Bật mẫu và lưu. Người thiết kế mở lại Trợ lý AI, chọn tác vụ vừa tạo và nhập mô tả thanh toán.
- Với phân cấp duyệt, sao chép Thiết kế quy trình, nhập ngưỡng 500000000 và cấp duyệt CEO. Thử 500000000 để giữ luồng hiện tại và 500000001 để xem nhánh CEO.
- Hướng dẫn tự do dùng để đối chiếu. Bản mô phỏng chỉ xử lý các thông số đã cấu hình. Không nhập thông tin cá nhân, bí mật hoặc văn bản thật.

## Lưu trữ và giới hạn

Mỗi doanh nghiệp có hai thư viện DEV và TEST trên máy chủ. Các bản cục bộ trước đây không tự động chuyển sang thư viện chung. Khi hai người sửa cùng một phiên bản, người lưu sau phải mở lại bản mới. Tắt một mẫu để chặn lần áp dụng tiếp theo. Không thay đổi bản nháp đã lưu trước đó.

### Thiết lập nhà cung cấp

1. Mở **Cấu hình → Trung tâm AI** trong DEV hoặc TEST. Chọn dịch vụ ở **Tổng quan** hoặc chọn **Nhà cung cấp → Thêm nhà cung cấp**. Các mẫu gồm OpenAI, Claude, Gemini và API tùy chỉnh. Gemini cần cho phép https://generativelanguage.googleapis.com trên máy chủ.
2. Kiểm tra địa chỉ, nhập khóa rồi chọn **Tải model** khi máy chủ cho phép hoặc nhập tên thủ công. Danh sách chỉ lấy khi bấm nút. Kiểm tra vùng, giá USD mỗi triệu token, ngân sách ngày và tác vụ ở phần nâng cao. Giá ban đầu chỉ là ví dụ. Khóa đã lưu không hiển thị lại. Đổi giao thức hoặc địa chỉ cần nhập lại khóa.
3. Sau khi duyệt vùng, điều khoản không lưu dữ liệu và nhà cung cấp, người vận hành mới bật kết nối trên máy chủ. Quản trị viên chọn **Bật kết nối cho môi trường này**, lưu rồi chọn **Kiểm tra kết nối thật**. Lần thử dùng mẫu mua hàng và tính vào hạn mức. **Kiểm tra mô phỏng** chỉ kiểm tra định dạng tại chỗ.
4. Trong Trợ lý AI, chọn nguồn theo mã cấu hình, chọn Mua hàng, Công tác hoặc Thanh toán rồi bấm **Tạo đề xuất bằng AI**. Chỉ loại nghiệp vụ và mã trường mẫu đi đến mô hình. Chọn trường trước khi áp dụng. Năm nhóm còn lại vẫn chạy tại chỗ.

Mỗi lần kiểm tra đề xuất thêm trường thành công tiêu thụ một lượt chung của doanh nghiệp trong môi trường đó. Bộ đếm đặt lại lúc 00:00 UTC. Gửi lại cùng thao tác không tính hai lần. Thử mẫu ở trang quản trị, đọc gợi ý DOCX và xem chẩn đoán tại chỗ không tính lượt. Chi phí thực tế bằng 0 khi kết nối ngoài tắt.

Tab **Nhật ký** hiển thị tối đa 30 lượt gọi thành công hoặc thất bại gần nhất trong môi trường. Mở **Skills** để quản lý và thử các mẫu tại chỗ.

Trong **Phát hành**, xem mã xác thực đầu vào, đầu ra, phiên bản chính sách và trường đã thêm nếu cấu hình lưu trùng khớp toàn bộ đề xuất đã kiểm tra. Sửa tiếp trước khi lưu sẽ làm thay đổi mã xác thực. Việc xác nhận và xuất bản vẫn theo quyền hiện có. Không tự động duyệt, ký hoặc gọi ERP.

## Synthetic design acceptance in DEV and TEST

Use **Ứng dụng → Tạo với AI** to create an empty draft, or open an existing editable draft and select **Trợ lý AI**. Save pending edits before requesting a design. Choose an approved profile, describe a synthetic business case, inspect the proposed Word variables and confirm the input is synthetic. Review each change before applying it. Saving the draft is a separate action.

| Area | Acceptance check | Limit |
| --- | --- | --- |
| 7A | Describe a new equipment loan or travel application in Vietnamese | The creator selects the app code and environment |
| 7B | Inspect sections, field types and formulas. Test 51 million minus 10 million | The compiler validates the proposed schema |
| 7C | Test strict amounts, independent flight requests and alternative approval paths | Routing, HTTPS and email run in preview only |
| 7D | Load a synthetic DOCX with scalar markers split across runs and inspect field mappings | The existing published document binding remains authoritative |
| 7E | Inspect a grouped sum and role suggestions | Role suggestions grant no access |
| 7F | Ask for advice in Studio and review missing visible fields while filling the form | The record helper runs locally and shows the approved checklist |

Chrome evidence includes [travel](../../ux/evidence/ai-center/builder-flow.png), [equipment](../../ux/evidence/ai-center/builder-equipment.png), [calculation](../../ux/evidence/ai-center/builder-calculation.png) and [advice](../../ux/evidence/ai-center/builder-advice.png). Model output can vary. Verify the selected approval path for each input, including equality, missing values and the alternative path.
