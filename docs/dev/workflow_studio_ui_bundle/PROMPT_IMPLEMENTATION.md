# PROMPT TRIỂN KHAI WORKFLOW STUDIO UI

Bạn đang triển khai hoàn chỉnh **Workflow Studio UI** cho dự án E-Office hiện tại.

Hãy đọc code, API contract và design system trong repository trước khi sửa. Không tự tạo một ứng dụng demo độc lập, không dùng mock data làm luồng production, không thay đổi kiến trúc backend khi không cần thiết.

## 1. Tài liệu thiết kế bắt buộc

Dùng các ảnh sau làm source of truth:

0. `references/00-workflow-dashboard.png`
   - Dashboard quản lý workflow bên ngoài.
   - Danh sách workflow, thanh tìm kiếm, bộ lọc, tabs trạng thái, action từng dòng và nút “Tạo quy trình mới”.
   - Đây là source of truth cho bố cục trang `/workflows` và cách modal tạo mới xuất hiện trên dashboard.

1. `references/01-create-workflow-options-modal.png`
   - Modal “Tạo quy trình mới”.
   - Ba lựa chọn: Tạo từ đầu, Dùng mẫu có sẵn, Nhân bản quy trình.

2. `references/02-step-1-workflow-information.png`
   - Wizard bước 1: Thông tin.
   - Form chính bên trái, tóm tắt workflow bên phải.

3. `references/03-step-2-workflow-canvas.png`
   - Wizard bước 2: Thiết kế luồng.
   - Node nhỏ gọn, canvas dạng n8n-inspired, thư viện bước bên trái, thuộc tính bước bên phải.

4. `references/04-step-3-apply-and-activate.png`
   - Wizard bước 3: Áp dụng & kích hoạt.
   - Preview flow, validation checklist, activation summary và confirmation.

Không tự đổi sang phong cách khác. Giữ layout sáng, gọn, nhiều khoảng trắng, border mảnh, shadow nhẹ, màu nhấn xanh dương, icon nhỏ gọn.

---

# 2. Mục tiêu sản phẩm

Triển khai luồng hoàn chỉnh:

```text
/workflows
→ modal chọn cách tạo
→ tạo workflow draft
→ /workflows/{id}/configure
→ Bước 1: Thông tin
→ Bước 2: Thiết kế luồng
→ Bước 3: Áp dụng & kích hoạt
```

Luồng phải dùng API thật và dữ liệu thật trong Runtime V2 hiện tại.

Không giữ modal legacy chỉ nhập tên/mô tả trong đường tạo mới.

---

# 3. Kiểm tra Git trước khi làm

Trước khi sửa:

- xác nhận repository path;
- branch hiện tại;
- HEAD;
- working tree;
- ahead/behind với remote;
- đọc diff chưa commit nếu có;
- không reset, không force push, không amend commit đã push;
- không trộn phase execution-policy backend chưa hoàn tất vào commit UI nếu chưa được yêu cầu.

Nếu API execution policy nâng cao chưa hỗ trợ `PARALLEL`, `ANY`, `MINIMUM_N`, UI không được gửi các mode đó. Có thể chuẩn bị component/feature flag, nhưng hành vi production hiện tại phải khớp backend thật.

---

# 4. Trang danh sách workflow

Route hiện tại:

```text
/workflows
```

Hoàn thiện dashboard gồm:

- tiêu đề trang;
- nút “Tạo quy trình mới”;
- ô tìm kiếm theo tên, mã, loại văn bản;
- filter loại văn bản;
- filter trạng thái;
- tabs:
  - Tất cả;
  - Đang hoạt động;
  - Bản nháp;
  - Tạm dừng;
- danh sách/table hiển thị:
  - tên workflow;
  - mã;
  - ngày cập nhật;
  - loại văn bản áp dụng;
  - execution mode;
  - số bước;
  - trạng thái;
  - edit action;
  - overflow menu;
- loading state;
- empty state;
- API error + retry;
- pagination.

Overflow menu tối thiểu:

- Xem chi tiết;
- Cấu hình quy trình;
- Nhân bản;
- Gán loại văn bản;
- Kích hoạt / Tạm dừng;
- Xóa nếu được phép.

Viewer/read-only user không được nhìn thấy action trái quyền.

---

# 5. Modal “Tạo quy trình mới”

Bấm nút tạo mới trên dashboard giống `00-workflow-dashboard.png` phải mở modal giống `01-create-workflow-options-modal.png`.

Ba card ngang:

## Tạo từ đầu

- Icon xanh dương.
- Mô tả ngắn.
- CTA “Chọn”.
- Khi chọn:
  1. gọi API tạo workflow draft/inactive tối thiểu;
  2. nhận workflow id;
  3. navigate tới `/workflows/{id}/configure`.

## Dùng mẫu có sẵn

- Icon tím.
- Mở giao diện chọn template.
- Có search, preview, số bước, loại văn bản.
- Tạo một draft riêng từ template.
- Không chỉnh trực tiếp template gốc.
- Navigate tới route configure.

## Nhân bản quy trình

- Icon xanh lá.
- Cho chọn workflow hiện hữu.
- Clone workflow, steps và assignments theo API/domain hiện tại.
- Workflow mới phải draft/inactive.
- Không copy runtime instances, tasks, sign request hoặc lịch sử.
- Navigate tới route configure.

Modal phải có:

- close button;
- keyboard Esc;
- focus trap;
- focus state;
- responsive card stack trên màn nhỏ.

---

# 6. Route cấu hình workflow

Triển khai hoặc hoàn thiện:

```text
/workflows/[id]/configure
```

Header cố định/gọn:

- Quay lại;
- tên workflow;
- mã workflow;
- badge Bản nháp/Đang hoạt động;
- Undo/Redo nếu có state history an toàn;
- Xem trước;
- Lưu nháp;
- action theo bước hiện tại;
- menu phụ nếu cần.

Wizard 3 bước nằm ngay dưới header:

```text
1. Thông tin
2. Thiết kế luồng
3. Áp dụng & kích hoạt
```

Cho phép quay lại bước trước. Không cho bỏ qua validation bắt buộc khi kích hoạt.

Có cảnh báo thay đổi chưa lưu khi rời trang.

---

# 7. Bước 1 — Thông tin

Bám theo `02-step-1-workflow-information.png`.

Khu vực chính:

- Tên quy trình — bắt buộc;
- Mã quy trình — theo API hiện tại, auto-generate hoặc editable;
- Mô tả;
- Loại tài liệu áp dụng;
- Đơn vị sở hữu;
- Nhãn/Danh mục nếu domain có hỗ trợ;
- Ghi chú nếu domain có hỗ trợ.

Panel “Tóm tắt quy trình” bên phải:

- trạng thái;
- số bước hiện tại;
- loại luồng;
- cách hoàn tất bước;
- người tạo;
- ngày tạo;
- cập nhật lần cuối.

Không hiển thị raw enum cho người dùng.

Ví dụ:

- `SEQUENTIAL` → “Tuần tự”;
- `ALL` → “Tất cả người được gán”.

Validation tiếng Việt rõ ràng, hiển thị sát field.

Action dưới cùng:

- Quay lại;
- Lưu nháp;
- Tiếp tục.

Disable double submit và hiển thị loading khi lưu.

---

# 8. Bước 2 — Thiết kế luồng

Bám theo `03-step-2-workflow-canvas.png`.

## 8.1 Bố cục

Ba vùng:

### Trái — Thư viện bước

Danh sách node Runtime V2:

- `APPROVAL` → Phê duyệt;
- `INTERNAL_ELECTRONIC_SIGN` → Ký điện tử nội bộ;
- `USB_TOKEN_SIGN` → Ký số bằng USB Token;
- `EXTERNAL_SIGN` → Ký bởi người bên ngoài.

Mỗi item nhỏ gọn:

- icon 16–20px;
- tên tiếng Việt;
- mô tả một dòng;
- drag handle nhỏ.

Không dùng icon khổng lồ.

### Giữa — Canvas

Canvas sáng, dotted grid nhẹ, n8n-inspired nhưng không sao chép n8n.

Node nhỏ gọn:

- width khoảng 150–190px trên desktop;
- icon nhỏ;
- số thứ tự;
- tên bước;
- assignment tóm tắt;
- SLA;
- validation badge;
- menu `...`;
- input/output connector nhỏ;
- nút `+` giữa các node;
- nút `+` cuối luồng.

Hỗ trợ:

- drag reorder;
- insert giữa hai bước;
- delete;
- select node;
- zoom in/out;
- fit canvas;
- pan;
- minimap nếu thực sự hữu ích;
- keyboard selection/delete với confirmation phù hợp.

Runtime hiện tại nếu chỉ sequential:

- chỉ cho một đường từ trái sang phải;
- không tạo branch;
- không nối vòng;
- không cho connection tự do gây sai contract.

### Phải — Thuộc tính bước

Khi chọn node, hiển thị:

- tên bước;
- loại bước;
- assignment;
- SLA;
- mô tả;
- validation state;
- xóa bước.

Assignment phải dùng API/source-of-truth hiện tại:

- người dùng;
- phòng ban;
- chức danh;
- external participant khi loại bước hỗ trợ.

Hiển thị rõ loại assignment, không chỉ mỗi tên.

Không lộ legacy fields như:

- `participant_role`;
- `signature_method`;
- raw completion enum.

## 8.2 Validation

Mỗi node phải báo:

- hợp lệ;
- thiếu assignment;
- thiếu tên;
- cấu hình signing chưa đủ;
- external signer thiếu thông tin nếu cần.

Workflow rỗng không được activate.

Action dưới cùng:

- Quay lại;
- Lưu nháp;
- Tiếp tục.

---

# 9. Bước 3 — Áp dụng & kích hoạt

Bám theo `04-step-3-apply-and-activate.png`.

## 9.1 Preview bên trái

Hiển thị timeline dọc các bước:

- số thứ tự;
- icon;
- tên bước;
- assignment;
- trạng thái validation;
- expand/collapse detail;
- nút quay lại sửa bước.

## 9.2 Khu vực tổng hợp

Các card:

- Loại văn bản áp dụng;
- Phạm vi sử dụng;
- Cảnh báo & kiểm tra hợp lệ;
- Trạng thái workflow.

Checklist validation:

- thứ tự bước hợp lệ;
- người thực hiện đã được phân quyền;
- loại chữ ký phù hợp;
- document types hợp lệ;
- không có cấu hình thiếu;
- không có conflict domain hiện hữu.

## 9.3 Tóm tắt kích hoạt

Hiển thị:

- tên quy trình;
- mã;
- số bước;
- áp dụng cho;
- hiệu lực.

## 9.4 Xác nhận

Checkbox:

```text
Tôi đã kiểm tra và xác nhận thông tin chính xác.
Tôi muốn kích hoạt quy trình này.
```

Chỉ enable nút kích hoạt khi:

- validation pass;
- checkbox đã chọn;
- API cho phép activate.

Khi kích hoạt:

- confirmation dialog;
- disable double click;
- loading;
- toast thành công;
- redirect hợp lý về list hoặc detail;
- lỗi backend phải được chuyển thành thông báo dễ hiểu.

---

# 10. Workflow detail drawer

Từ danh sách workflow, “Xem chi tiết” mở drawer bên phải:

- tên;
- mã;
- trạng thái;
- mô tả;
- document types;
- số bước;
- timeline;
- assignment từng bước;
- ngày tạo/cập nhật;
- nút “Cấu hình quy trình”;
- nút đóng.

Sửa triệt để lỗi đóng drawer/modal làm body vẫn bị blocked.

---

# 11. Execution policy UI

Tách rõ hai khái niệm:

## Workflow execution mode

- `SEQUENTIAL` — Tuần tự;
- `PARALLEL` — Song song, chỉ hiển thị/gửi nếu backend phase mới đã hỗ trợ.

## Step completion mode

- `ALL` — Tất cả người được gán;
- `ANY` — Một người bất kỳ;
- `MINIMUM_N` — Tối thiểu N người.

Nguyên tắc:

- Không mock hành vi backend chưa có.
- Không cho chọn option rồi backend reject.
- Nếu backend chưa hỗ trợ, giữ option ẩn sau feature flag hoặc disabled với nhãn “Sắp hỗ trợ”.
- Chỉ hiển thị `min_required` khi chọn `MINIMUM_N`.
- Validation `1 <= N <= số assignee`.

Không trộn orchestration backend chưa hoàn thành vào commit UI nếu scope hiện tại yêu cầu tách phase.

---

# 12. UX/UI quality

Bắt buộc có:

- skeleton loading;
- empty state;
- retry state;
- 403;
- 404;
- error boundary phù hợp;
- toast;
- unsaved changes warning;
- disabled state;
- loading state;
- chống double submit;
- confirmation cho delete/deactivate/activate;
- responsive;
- keyboard navigation;
- accessible labels;
- visible focus state;
- không chỉ dùng màu để truyền trạng thái.

Viewport kiểm tra:

- 1920×1080;
- 1366×768;
- 1024×768;
- 390×844.

Trên mobile:

- wizard header gọn;
- thư viện bước thành drawer/sheet;
- property panel thành bottom sheet hoặc full-screen panel;
- canvas có scroll/pan hợp lý;
- node không bị tràn.

---

# 13. API và state management

- Dùng API Runtime V2 hiện tại.
- Không duplicate business rule ở frontend nếu backend là source of truth.
- Dùng optimistic UI chỉ khi rollback an toàn.
- Sau reorder, lưu thứ tự idempotent.
- Khi tạo draft thất bại, không navigate.
- Khi clone/template thất bại, hiển thị lỗi và không tạo record nửa vời.
- Không dùng `networkidle` làm điều kiện ổn định nếu app có background polling.
- Chờ API response, locator state hoặc state transition cụ thể.

---

# 14. Test bắt buộc

## Component/UI

- modal 3 lựa chọn;
- field validation;
- node cards;
- property panel;
- activation checklist;
- responsive behavior quan trọng.

## Browser/Playwright

1. Bấm “Tạo quy trình mới”.
2. Modal có đúng ba lựa chọn.
3. Chọn “Tạo từ đầu”.
4. Draft được tạo.
5. URL chuyển `/workflows/{id}/configure`.
6. Bước 1 lưu thông tin.
7. Bước 2 thêm đủ bốn step type.
8. Gán assignment hợp lệ.
9. Reorder.
10. Lưu draft.
11. Workflow rỗng không activate được.
12. Workflow hợp lệ activate được.
13. Viewer không thấy action trái quyền.
14. Clone không copy runtime history.
15. Template tạo draft riêng.
16. Dialog/drawer đóng không block UI.
17. Mobile smoke test.

Không xóa assertion để làm test pass. Không thêm sleep tùy tiện.

---

# 15. Screenshot evidence

Sau khi chạy bằng browser thật, chụp:

- workflow dashboard;
- modal 3 lựa chọn;
- wizard bước 1;
- wizard bước 2;
- property panel của từng step type;
- wizard bước 3;
- activation success;
- drawer detail;
- responsive 1366;
- mobile.

Tên ảnh rõ ràng, dùng path tương đối, không chứa password/token/PIN/path máy local.

Đối chiếu trực tiếp với bốn ảnh reference và liệt kê khác biệt có chủ đích.

---

# 16. Quality gates

Chạy tối thiểu:

- frontend lint;
- frontend typecheck;
- frontend production build;
- targeted Playwright;
- full Playwright nếu thay đổi chạm flow workflow production;
- Docker frontend build;
- health HTTP 200;
- `git diff --check`;
- kiểm tra không có `.only`, test artifact, local path, secret.

Nếu thay đổi API/backend để phục vụ UI, chạy thêm backend lint/build/unit/integration tương ứng.

---

# 17. Git và commit

- Giữ commit UI độc lập.
- Không amend commit đã push.
- Không force push.
- Không merge nếu chưa được yêu cầu.
- Trước commit, review toàn bộ diff và loại scope creep.

Commit đề xuất:

```text
feat(workflow): implement workflow studio creation wizard
```

Nếu có fix riêng:

```text
fix(workflow-ui): align builder interactions with runtime v2
```

---

# 18. Báo cáo cuối

Báo cáo:

1. Git trước/sau.
2. File thay đổi.
3. Route triển khai.
4. API dùng.
5. Modal create flow.
6. Wizard bước 1.
7. Wizard bước 2.
8. Wizard bước 3.
9. Template/clone behavior.
10. RBAC.
11. Responsive/accessibility.
12. Tests.
13. Screenshots.
14. Commit SHA.
15. Remote status.
16. Các phần deferred có lý do.

Không chỉ đưa kế hoạch. Hãy triển khai, chạy browser test, chụp evidence và hoàn tất commit theo scope được giao.
