# E-Office UI Design System và AI Implementation Rules

## 0. Trạng thái và phạm vi

- Loại tài liệu: UI source of truth cho dashboard, màn quản trị, form nghiệp vụ và studio cấu hình.
- Baseline: `main@a3b1e364df34eada03223042c54900128b496417` ngày 26/08/2026.
- Phiên bản: `1.0`.
- Trạng thái: `MANDATORY UI CONTRACT`.
- Áp dụng cho: toàn bộ thay đổi trong `frontend/`, đặc biệt Dynamic Form, DOCX Template, Form Workflow Plan Condition và ERP Integration.
- Không áp dụng máy móc cho: public signing workspace, trang auth/legal/docs có layout chuyên biệt. Các màn đó phải giữ layout hiện tại của chính domain mình.

Tài liệu này không đề xuất một phong cách mới. Nó chuẩn hóa ngôn ngữ UI đã tồn tại để AI/developer mở rộng sản phẩm mà không làm giao diện rời rạc.

<a id="hybrid-v2"></a>
## Quy tắc kết hợp giao diện V2 · 14/12/2026

Khi có khác biệt với prototype, giữ màu icon theo từng module trong `constants/sidebarItems.ts`, Tab Holder và Tab Header trong `components/ui/tabs.tsx`, Filter Tabs, Page Header và DashboardHeaderPortal. Đối chiếu màn hình đang chạy trước khi thay đổi. Áp dụng bố cục V2 theo từng màn hình đã được duyệt, ưu tiên công việc, tìm kiếm và thao tác nhanh.

Trên điện thoại, ưu tiên MobileBottomNav với đích đến trực tiếp. Dùng danh sách, form một cột và sheet khi phù hợp. Studio chuyển giữa canvas, bảng thành phần, thuộc tính và xem trước mà vẫn giữ bản nháp. Kiểm tra vùng an toàn, bàn phím ảo và nút chính khi cuộn.

Dùng [control dùng chung](e-office-ui-v2-controls.md), gồm Radix và combobox có tìm kiếm cho danh sách lớn. Kiểm tra menu, lịch và dialog khi mở, phím Escape, trả focus, cảm ứng và giới hạn viewport. Chụp màn hình Next.js thực ở các kích thước bên dưới, cả sáng và tối nếu hỗ trợ. Ghi rõ dữ liệu giả lập và các trạng thái chưa kiểm thử.

### EX06 · Kiểm tra vùng cuộn và bàn phím

- Đo riêng chiều rộng trang và vùng cuộn của từng tab, bảng, canvas. Ở 390 px, trang cấu hình có thể vừa màn hình trong khi nhãn cuối chỉ hiện một phần. Kiểm tra Home, End và phím mũi tên. Tab nhận focus phải cuộn vào tầm nhìn.
- Thử hộp thoại tạo quy trình ở 390 × 640. Cuộn tới lựa chọn thứ ba và nút Đóng. Kiểm tra Escape trả focus về nút đã mở. Khi chuyển sang chọn mẫu, focus vào ô tìm kiếm và chỉ trả về nút mở khi đóng hộp thoại cuối.
- Đối chiếu ảnh trang đã đăng nhập với prototype riêng. Trên màn hình nhỏ, kiểm tra nút nổi có che tên, trạng thái hoặc thao tác của dòng cuối sau khi cuộn hay không.

## 1. Bài toán business được bảo vệ

UI phải giúp người dùng cảm nhận Dynamic Form/DOCX/Condition/ERP là phần mở rộng tự nhiên của E-Office, không phải một sản phẩm khác được nhúng vào.

Các invariant business:

1. Admin nhận ra ngay vị trí hiện tại, Document Type đang cấu hình và trạng thái draft/published.
2. User không phải học lại cách tìm, lọc, nhập form, xác nhận, lưu draft hoặc xử lý lỗi.
3. Condition xuất hiện trong Workflow Designer hiện tại, không mở một “workflow app” thứ hai.
4. Form, Template, Workflow Plan và ERP Mapping thể hiện dependency/readiness rõ ràng trước publish.
5. Hành động nguy hiểm, publish, activate, retry và reconcile luôn có validation/confirmation/evidence.
6. Mobile không chỉ là desktop thu nhỏ; action chính, trạng thái và validation vẫn dùng được.

## 2. Thứ tự nguồn chuẩn

Khi các nguồn khác nhau, dùng thứ tự sau:

1. Business/security/accessibility invariant trong `AGENTS.md` và đặc tả kiến trúc.
2. Shared primitives trong `frontend/components/ui/`.
3. Dashboard shell trong `frontend/app/(dashboard)/layout.tsx`.
4. Pattern đã browser-verified trong `docs/ux/evidence/`.
5. Trang cùng loại gần nhất trong source hiện tại.
6. Tài liệu này.

Nếu source hiện tại và tài liệu này lệch vì source vừa được thay đổi có chủ đích, AI phải báo lệch và cập nhật tài liệu trong cùng task. Không tự chọn một phiên bản theo sở thích.

### Evidence chuẩn

- `docs/ux/evidence/auth-dashboard.png` — dashboard shell/card hierarchy.
- `docs/ux/evidence/workflow-dashboard-1366.png` — list/filter/table/action.
- `docs/ux/evidence/workflow-create-modal-1366.png` — dialog và card lựa chọn.
- `docs/ux/evidence/workflow-wizard-step1-1366.png` — form/wizard.
- `docs/ux/evidence/workflow-wizard-step2-1366.png` — studio ba vùng.
- `docs/ux/evidence/workflow-wizard-step3-1366.png` — review/activate.
- `docs/ux/evidence/workflow-studio-mobile-configure.png` — mobile wizard/navigation.
- `docs/ux/evidence/ux009-*.png` — loading/empty/error state.

## 3. Phân vùng giao diện

### 3.1. Dashboard shell

Áp dụng cho danh sách, detail và configuration thông thường:

- nền trang: gradient rất nhẹ `slate-50 → blue-50/30 → slate-50`;
- sidebar: trắng, border phải `slate-200`, shadow vừa;
- desktop rộng: sidebar `280px`;
- desktop/tablet thu gọn: rail `100px`;
- mobile: sidebar drawer + bottom navigation hiện có;
- top header: trắng, sticky, border dưới `slate-200`, `shadow-sm`;
- nội dung: `p-3` mobile, `p-4` desktop, `p-6` màn rất rộng;
- khoảng cách section: `space-y-3/4/6`, không tạo khoảng trắng tùy ý.

Page phải dùng `DashboardHeaderPortal` cho icon, title, description và action phù hợp. Không tạo thêm một global header thứ hai bên trong content.

### 3.2. Full-screen studio

Áp dụng cho Workflow configuration và editor có canvas lớn:

- shell nền trắng, không sidebar dashboard đầy đủ;
- top bar có Quay lại, tên entity, mô tả ngắn, badge trạng thái và user actions hiện có;
- wizard/step navigation ngay dưới header;
- desktop: left library, center canvas, right property panel;
- mobile: chuyển thành luồng tuần tự/tab/drawer; không ép ba cột vào 390px;
- giữ save draft trước review/publish/activate.

Dynamic Form Builder được phép dùng cùng geometry studio này khi cần canvas/property panel, nhưng phải dùng shared primitive và visual token hiện có.

### 3.3. Auth/public/special signing

Không lấy radial gradient, glass card hoặc full-screen signing chrome làm pattern cho dashboard quản trị. Không refactor các surface này chỉ để “đồng bộ” nếu task không đặt chúng trong scope.

## 4. Visual tokens hiện tại

### 4.1. Font và chữ

- Font: `Inter`, fallback system UI như `globals.css`.
- Page title content: `text-2xl` hoặc `text-3xl`, `font-bold`, `tracking-tight`, `text-slate-950`.
- Header portal title: `text-sm sm:text-base`, `font-bold`, `text-slate-900`.
- Section title: `text-lg` hoặc `text-xl`, `font-semibold`.
- Body: `text-sm`/`text-base`, `text-slate-600/700`.
- Supporting text: `text-xs`/`text-sm`, `text-slate-500`.
- Table header: `text-xs font-semibold uppercase tracking-wide text-slate-500`.
- Không dùng font mới, chữ display, gradient text hoặc all-caps dài.

### 4.2. Màu

| Vai trò | Token/class chuẩn |
| --- | --- |
| Primary action/active/focus | `blue-600`, hover `blue-700` |
| Primary soft surface | `blue-50`, border `blue-200`, text `blue-700` |
| Main text | `slate-900/950` |
| Secondary text | `slate-500/600/700` |
| Neutral surface | `white`, `slate-50`, border `slate-200` |
| Success/active | `emerald-50/100`, `emerald-600/700`, border `emerald-200` |
| Warning/draft/action required | `amber-50/100`, `amber-600/700`, border `amber-200` |
| Destructive/error | `red-50/100`, `red-600/700`, border `red-200` |
| Special secondary category | violet classes đã có; chỉ dùng cho category có nghĩa |

Màu luôn đi kèm label/icon/text; không biểu đạt trạng thái chỉ bằng màu.

### 4.3. Surface, border, radius và shadow

- Primary content card/list/table: `rounded-xl` hoặc `rounded-2xl border border-slate-200 bg-white shadow-sm`.
- Small control/node: `rounded-lg`.
- Badge/status/chip/avatar: `rounded-full`.
- Dialog: `rounded-2xl`, border `slate-200`, shadow sâu theo shared `DialogContent`.
- Studio node: `rounded-lg/xl border bg-white shadow-sm`, selected bằng `ring-2 ring-blue-500`.
- Không dùng radius/shadow mới nếu shared component đã có variant phù hợp.
- `rounded-3xl`, glass/backdrop blur mạnh chỉ dùng nơi baseline đã xác định; không đưa vào table/form quản trị thông thường.

### 4.4. Spacing và kích thước điều khiển

- Control chuẩn: cao `h-10`; form quan trọng/modal lớn có thể `h-12` hoặc `h-14` theo pattern hiện tại.
- Icon action: `h-9 w-9` hoặc shared `Button size="icon"`.
- Icon trong button: `h-4 w-4`; feature icon: `h-5/6 w-5/6`.
- Card padding: `p-4/5/6`; dialog content: `p-6/7`.
- Grid gap: `gap-3/4/5/6`.
- Không dùng magic spacing mới khi scale hiện có đáp ứng được.

## 5. Component contract

AI phải kiểm tra và tái sử dụng `frontend/components/ui/` trước khi viết markup mới.

| Nhu cầu | Component/pattern chuẩn |
| --- | --- |
| CTA/action | `Button` |
| Text/number/date input | `Input`, `Textarea`, `DatePicker` |
| Date/time behavior | Cấm native `input type="date"`, `datetime-local`, `time`; dùng `DatePicker` và shared select/input primitives |
| Select/reference | `Select`, `SearchableSelect`, `ComboboxSelect` |
| Surface | `Card` hoặc card classes chuẩn |
| Status | `StatusTag`/`Badge` với semantic mapping |
| Modal | Radix-based `Dialog` |
| Destructive confirmation | `DestructiveConfirmationDialog`/provider |
| Tabs | `Tabs` hoặc filter-tab pattern hiện có |
| Page header | `DashboardHeaderPortal` |
| Loading/empty/error | `AsyncListSkeleton`, `AsyncEmptyState`, `AsyncErrorState`, `InlineActionFeedback` |
| Toast | `sonner` |
| Icon | `lucide-react` |
| Dropdown/action menu | shared `DropdownMenu` |

Không tạo modal bằng `fixed inset-0` mới, không dùng `window.confirm` cho feature mới, không thêm icon pack hoặc component library khác nếu chưa được duyệt.

## 6. Page patterns

### 6.1. List/management page

Thứ tự chuẩn:

1. `DashboardHeaderPortal`.
2. Content heading + description + primary CTA khi cần.
3. Filter/search card.
4. Status tabs nếu domain có lifecycle.
5. White bordered table/list card.
6. Loading, error/retry, empty state ngay trong list surface.
7. Pagination/footer.

Desktop dùng table khi cần so sánh nhiều cột. Mobile phải dùng responsive row/card hoặc controlled horizontal scroll có `min-width`; không để action biến mất hoặc viewport tràn ngang.

### 6.2. Detail page

- Header có entity name, status, primary actions.
- Summary/status ở đầu; metadata và evidence tách thành card/section.
- Tab chỉ dùng khi có nhóm nội dung độc lập rõ ràng.
- Action theo quyền; UI không render action rồi trông chờ backend từ chối.

### 6.3. Configuration form

- Label luôn hiển thị; required bằng `*` và validation text.
- Help text ngay dưới field, không giấu rule quan trọng trong tooltip.
- Nhóm field bằng card/section có heading và mô tả.
- Save draft là action riêng; Publish/Activate không thay thế save.
- Sticky footer chỉ dùng khi form dài và phải theo shared dialog/studio pattern.

### 6.4. Wizard/studio

- Step number + label, active dùng blue-600, completed có text/icon.
- Không cho nhảy qua dependency/validation chưa đạt.
- Canvas node phải có accessible button fallback cho drag/reorder.
- Property panel chỉ sửa entity đang selected.
- Preview/review dùng dữ liệu thật đã lưu, không optimistic mock.

## 7. Async, validation và feedback

Mọi data surface phải có đủ:

```text
LOADING → SUCCESS có data | EMPTY | ERROR có retry
```

Mọi mutation phải có:

```text
idle → pending/disabled → success hoặc error
```

Rules:

- Không chỉ toast lỗi validation; lỗi field hiển thị sát field.
- Lỗi API cấp trang dùng error state có retry.
- Success quan trọng dùng toast/status và cập nhật dữ liệu thật.
- Không double-submit.
- Không xóa data khỏi UI trước khi backend xác nhận nếu rollback không được xử lý.
- Publish/activate/retry/reconcile/destructive action phải có confirmation phù hợp.

## 8. Responsive contract

Các viewport bắt buộc kiểm tra:

```text
360 × 800
390 × 844
430 × 932
768 × 1024
1366 × 768
1648 × 928
1920 × 1080
```

Quy tắc:

- Mobile: CTA có thể xuống dòng/full-width; bottom nav không che action/content.
- Tablet: sidebar rail `100px`; page không giả định sidebar `280px`.
- Desktop: dùng không gian để tăng khả năng so sánh, không kéo text line quá dài.
- Studio mobile: library/canvas/property panel thành các bước/tab/drawer.
- Table/grid có strategy rõ ràng; cấm horizontal overflow ngoài vùng scroll được thiết kế.
- Dialog luôn nằm trong viewport, có `max-height` và scroll nội dung.

## 9. Accessibility contract

- Button icon-only có accessible name.
- Dialog giữ focus trap, Esc, close và focus return.
- Focus visible bằng ring chuẩn.
- Field có label liên kết; error/status dùng `role`/`aria-live` phù hợp.
- Reorder/drag có keyboard/button fallback.
- Không dùng placeholder thay label.
- Không dùng màu làm tín hiệu duy nhất.
- Text và control phải đạt contrast thực dụng trên surface hiện tại.
- Target tương tác mobile tối thiểu khoảng 40–44px.

## 10. Blueprint cho Dynamic Form/DOCX/Workflow Plan/ERP

### 10.1. Document Type list

Giữ nguyên route/list hiện tại. Thêm action `Cấu hình nghiệp vụ` vào row action/overflow theo đúng `Button`/`DropdownMenu`; không thêm dashboard/menu cấp cao mới.

### 10.2. Document Type Configuration Studio

Route: `/document-types/[id]/configure`.

Giữ dashboard shell và header portal. Content gồm:

1. Summary card: Document Type, creation mode, current release, readiness.
2. Tab/step navigation: Tổng quan, Dynamic Form, DOCX Template, Workflow & Condition, ERP Integration, Test & Publish, Versions.
3. Tab content dùng white card/border/shadow hiện tại.
4. Mobile tab list scroll ngang có label đầy đủ; không biến thành icon-only.

Không tạo một sidebar điều hướng thứ hai cạnh dashboard sidebar.

### 10.3. Dynamic Form Builder

Desktop có thể dùng studio ba vùng đã có:

```text
Left: field/section library
Center: form canvas/preview
Right: property + validation/computation panel
```

- Node/field card dùng geometry của Workflow Studio.
- Selected state dùng `ring-blue-500`.
- Add/reorder có button fallback.
- Form preview phải dùng renderer production, không dựng preview giả.
- Mobile chuyển sang `Fields | Preview | Properties`, không hiển thị ba cột chật.

### 10.4. DOCX Template

- Upload surface: white card, dashed slate border, Lucide upload/file icon.
- File metadata/hash/version dùng compact rows/chips.
- Placeholder validation dùng semantic status list, không tô cả trang nhiều màu.
- Desktop preview/binding có thể split view; mobile stack.
- Preview và Official phải có label/badge phân biệt rõ.

### 10.5. Workflow Plan Condition

Condition phải nằm trong Workflow Designer hiện tại khi có release/schema context.

- Giữ top bar, wizard, left library, canvas và property panel hiện tại.
- Condition node dùng cùng node geometry: `rounded-xl border-2 bg-white/90 p-3 shadow-sm`.
- Icon category dùng palette violet đã tồn tại: soft violet surface + violet text; selected vẫn dùng blue ring chung.
- Node phải ghi chữ `Điều kiện`, summary rule và hai label `Nếu đúng`/`Nếu sai`; không chỉ dùng màu Yes/No.
- Branch editor là cấu trúc plan-time; Runtime preview sau resolve phải hiển thị một tuyến.
- Không thêm free-form connector, zoom library mới hoặc BPMN symbols.
- Assignee mode nằm trong property panel bằng `Select`/`Switch`/scope fields hiện có.

### 10.6. ERP Integration

- Connection/mapping/response mapping chia card có heading/mô tả.
- Mapping scalar/array dùng table/grid trên desktop, stacked rows trên mobile.
- Secret luôn masked; không có nút reveal nếu policy không cho phép.
- Test result hiển thị sanitized payload/status/evidence trong surface trung tính.
- Retry/Reconcile là operator action có confirmation và feedback.

### 10.7. Test & Publish

- Dùng checklist/readiness rows với icon + text + status badge.
- Dependency lỗi liên kết về đúng tab cần sửa.
- Primary CTA `Publish` dùng blue-600; destructive/retire tách riêng.
- Không enable publish nếu validation chưa đạt.

## 11. Legacy exception không được sao chép

Các điểm sau tồn tại trong một số file cũ nhưng không phải precedent cho feature mới:

- pagination active màu xanh lá trong component cũ;
- trộn `gray-*` và `slate-*` tùy tiện;
- `window.confirm`;
- modal tự dựng thay shared Radix dialog;
- gradient tím/xanh của dev banner hoặc feedback button;
- radial/glass auth/docs marketing surface;
- hard-coded raw enum/status khi đã có UX mapping.

Không mass-refactor legacy exception ngoài scope. Feature mới phải theo contract chuẩn trong tài liệu này.

## 12. AI no-invention rules

AI/developer không được tự ý:

1. Thêm màu brand/semantic mới.
2. Thêm font, icon pack, animation language, UI library hoặc design-system dependency mới.
3. Tạo shell/sidebar/header/tab/modal/toast/form-control khác với shared pattern.
4. Đổi radius/shadow/spacing scale để “trông hiện đại hơn”.
5. Dùng card glass, gradient mạnh, illustration hoặc decorative dashboard không có trong baseline.
6. Đổi navigation hierarchy, tên tab, thứ tự bước hoặc primary CTA khi chưa có business approval.
7. Ẩn validation/dependency phức tạp để làm UI “gọn”.
8. Render mock data/optimistic state như dữ liệu đã lưu.
9. Thu nhỏ desktop layout thành mobile mà không thiết kế responsive behavior.
10. Suy ra permission, condition result, workflow route hoặc signing method từ UI state.

Nếu không có pattern phù hợp, AI phải:

```text
Tìm component/page gần nhất
→ ghi rõ UI gap
→ đề xuất extension nhỏ nhất dùng token hiện tại
→ chờ User xác nhận nếu extension tạo visual pattern mới
```

Không được tự “sáng tạo” để lấp gap.

## 13. Quy trình bắt buộc cho mỗi UI task

Trước khi sửa:

1. Đọc `AGENTS.md`, `frontend/AGENTS.md`, file gần route và tài liệu này.
2. Xác định route tương tự và shared component sẽ tái sử dụng.
3. Ghi impact map: desktop/mobile, loading/empty/error, permission, accessibility, tests.
4. Chụp/ghi baseline khi route đang chạy.

Trong khi sửa:

1. Dùng component/token hiện tại.
2. Giữ data/permission source ở backend/API.
3. Hoàn thiện đủ async/mutation state.
4. Không thay unrelated visual pattern.

Sau khi sửa:

1. Chạy lint và typecheck.
2. Chạy focused Playwright cho behavior, keyboard và responsive.
3. Chụp evidence desktop/mobile vào `docs/ux/evidence/` khi UI thay đổi đáng kể.
4. So sánh shell, header, spacing, card, button, status và responsive với baseline.
5. Báo mọi intentional deviation và lý do business; không để deviation ẩn trong className.

## 14. UI review checklist

- [ ] Dùng đúng shell của route/domain.
- [ ] Dùng `DashboardHeaderPortal` hoặc studio header hiện tại.
- [ ] Primary action chỉ có một visual priority rõ ràng.
- [ ] Shared components được tái sử dụng trước custom markup.
- [ ] Màu/radius/shadow/spacing thuộc token hiện tại.
- [ ] Có loading/empty/error/retry và mutation pending/error/success.
- [ ] Permission-based action không bị lộ.
- [ ] Keyboard/focus/label/status semantic đầy đủ.
- [ ] 390, tablet, 1366 và 1920 không clip/overflow.
- [ ] Không sao chép legacy exception.
- [ ] Không thêm visual pattern/dependency khi chưa duyệt.
- [ ] Evidence và test liên quan đã cập nhật.

Một UI task chưa đạt checklist này thì chưa Done, dù màn hình đã “trông đẹp”.


## Dynamic Form — bảng thành phần có tìm kiếm

Bảng `Thành phần` trong Document Type Studio dùng shared `Input`, `Button` và `Select`. Tìm kiếm theo tên và mô tả, hỗ trợ tiếng Việt có/không dấu; không có kết quả phải hiển thị hướng dẫn và nút xóa tìm kiếm. Nhóm thành phần gồm Cơ bản, Danh mục & tổ chức và Chuyên dụng. Mỗi thành phần có mô tả nghiệp vụ ngắn. Trường Người dùng, Phòng ban và Chức danh chọn đúng loại dữ liệu riêng.

Hiển thị bộ chọn phần nhận trường ngay trước danh sách thành phần. Trên mobile, thêm trường tiếp tục mở tab Cấu hình hiện có. Thêm nhiều trường cùng nhãn tự tạo mã riêng; không đổi mã của các trường đã lưu. Không thay đổi schema, renderer, luồng Release hoặc giao diện ERP trong nâng cấp này.

Evidence: `docs/ux/evidence/dynamic-form-palette-upgrade-desktop.png` và `docs/ux/evidence/dynamic-form-palette-upgrade-mobile.png`. Browser test dùng dữ liệu API giả lập để kiểm tra UX và payload tự lưu; không chứng minh kết nối ERP thật.


## Dynamic Form — công tắc Admin theo workspace

Trang Loại văn bản hiển thị công tắc `Thiết kế biểu mẫu · Dynamic Form` cho tài khoản có role `admin` hoặc `super_admin`. Dùng shared Switch/Label, hiển thị trạng thái tải/lưu/thất bại và thử lại; chỉ cập nhật sau phản hồi server. Khi bật, nút Cấu hình nghiệp vụ hiện theo quyền hiện có. Khi tắt, không xóa dữ liệu. Evidence: `docs/ux/evidence/dynamic-form-admin-toggle-desktop.png` và `docs/ux/evidence/dynamic-form-admin-toggle-mobile.png`.
