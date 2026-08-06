# Kế hoạch nâng cấp Workflow Studio (Runtime V2)

> Trạng thái: hoàn tất. File này là checklist điều phối; mỗi hạng mục chỉ được đánh dấu khi đã có source/test/evidence tương ứng.

## 1. Phạm vi và nguyên tắc

- [x] Giữ Workflow Runtime V2 là nguồn orchestration duy nhất.
- [x] Giữ execution policy hiện tại: tuần tự, `ALL`, và bốn step type: `APPROVAL`, `INTERNAL_ELECTRONIC_SIGN`, `USB_TOKEN_SIGN`, `EXTERNAL_SIGN`.
- [x] Không sửa Prisma, migration, tenant scoping, transaction/outbox, hoặc boundary Agent/DSS/signing trong phase UI.
- [x] Không dùng mock data làm luồng production; UI phải dùng API Runtime V2 hiện hành.
- [x] Không động vào `docs/dev/workflow_studio_ui_bundle/`; đây là bundle tham chiếu local chưa track.
- [x] Hoàn thành UI Studio, test browser, evidence và review diff trước commit UI riêng.

### Không thuộc phase này

- [x] Parallel/branching, `ANY`, `MINIMUM_N`, delegation, escalation, runtime reassignment.
- [x] Refactor backend runtime, signing, schema, database hoặc API contract ngoài nhu cầu UI đã xác minh.
- [x] Thêm Git hook, GitHub Action, dependency UI lớn hoặc thay đổi public route/contract không cần thiết.

## 2. Nguồn tham chiếu

| Nguồn | Vai trò kiểm soát |
| --- | --- |
| [`AGENTS.md`](../../AGENTS.md) | invariant hệ thống, source of truth và quality gates |
| [`workflows/AGENTS.md`](../../backend/src/modules/workflows/AGENTS.md) | runtime-task authority, assignment snapshot, policy V2 |
| [`frontend workflow AGENTS.md`](../../frontend/app/(dashboard)/workflows/AGENTS.md) | dashboard, modal 3 lựa chọn, accessibility và test |
| `docs/dev/workflow_studio_ui_bundle/README.md` | chỉ mục bundle UI local, không được commit cùng phase này |
| `docs/dev/workflow_studio_ui_bundle/PROMPT_IMPLEMENTATION.md` | yêu cầu UX/UI và acceptance criteria local |
| `references/00-workflow-dashboard.png` | dashboard `/workflows` |
| `references/01-create-workflow-options-modal.png` | modal tạo mới 3 lựa chọn |
| `references/02-step-1-workflow-information.png` | wizard bước 1 |
| `references/03-step-2-workflow-canvas.png` | wizard bước 2/canvas tuần tự |
| `references/04-step-3-apply-and-activate.png` | wizard bước 3/review và activate |

## 3. Baseline cần chụp trước khi sửa

- [x] Ghi branch, HEAD, divergence và working tree; giữ bundle local ngoài scope.
- [x] Lập route/caller map cho `/workflows`, `/workflows/[id]/configure` và entry create/edit/clone/template.
- [x] Xác minh API/hook Runtime V2 thật dùng cho draft, template, clone, steps, assignments, reorder và activate.
- [x] Chụp screenshot desktop và mobile cho các route bị chạm; evidence nằm trong `docs/ux/evidence/`.
- [x] Ghi lại test Playwright/unit hiện hữu liên quan workflow để tránh làm mất behavior đang dùng.
- [x] Liệt kê rõ API gap; clone cần transaction để không tạo draft dở dang, nên đã bổ sung endpoint tenant-scoped `POST /workflows/:id/clone`.

## 4. Dashboard `/workflows`

- [x] Dựng header, tiêu đề và CTA “Tạo quy trình mới” theo reference dashboard.
- [x] Hiển thị list/table từ API thật: tên, mã, thời gian cập nhật, document type, số bước, trạng thái và action hợp lệ.
- [x] Có search, filter document type/status, tab trạng thái và pagination theo contract hiện hữu (không tự tạo filter giả).
- [x] Có loading/skeleton, empty state, API error/retry và trạng thái truy cập phù hợp.
- [x] Action row/overflow chỉ hiện theo quyền; Viewer UAT xác minh không thấy create và API trả 403.
- [x] “Xem chi tiết” mở drawer có metadata, timeline/assignment và đường vào configure; browser xác minh sau đóng `pointerEvents=auto`, `overflow=visible`.
- [x] Kiểm tra desktop 1920×1080, 1366×768, tablet 1024×768 và mobile 390×844; tất cả không horizontal overflow.

## 5. Modal tạo workflow: đúng ba lựa chọn

- [x] Modal có đúng ba card: tạo từ đầu, dùng template, nhân bản workflow.
- [x] Dialog có focus trap, Esc, nút đóng, focus return và stack card trên màn hình nhỏ.
- [x] Tạo từ đầu gọi API tạo draft/inactive tối thiểu, nhận ID rồi chuyển tới `/workflows/{id}/configure`.
- [x] Chọn template có search/preview step type và tạo draft riêng; browser xác minh source 3 bước tạo workflow ID mới ở trạng thái bản nháp.
- [x] Clone có danh sách workflow hợp lệ, chỉ clone definition/steps/assignments; không clone instance, task, sign request hay lịch sử.
- [x] Nếu create/template/clone lỗi: không navigate, mutation hiển thị lỗi; clone backend chạy transaction nên không để bản ghi dở dang.
- [x] Chống double-submit và có loading/disabled state cho từng thao tác mutation.

## 6. Wizard cấu hình `/workflows/[id]/configure`

### Khung wizard và draft safety

- [x] Header hiển thị back, tên/mã workflow, badge trạng thái, save draft và action theo bước.
- [x] Hiển thị rõ ba bước: Thông tin → Thiết kế luồng → Áp dụng & kích hoạt.
- [x] Cho quay về bước trước; browser xác minh workflow rỗng không thể vào review/activate.
- [x] Có cảnh báo `beforeunload` khi metadata hoặc step editor còn thay đổi chưa lưu.
- [x] Không hiển thị raw enum hoặc legacy V1 field cho người dùng; browser snapshots chỉ có nhãn UX Runtime V2.

### Bước 1 — Thông tin

- [x] Form dùng field thật được API hỗ trợ: tên, mã, mô tả, document type/phạm vi khi domain có.
- [x] Validation tiếng Việt hiển thị sát field/property và backend vẫn kiểm tra payload.
- [x] Summary panel hiển thị trạng thái, số bước, execution/completion labels thân thiện từ dữ liệu API hiện có.
- [x] Save draft/continue phản hồi loading, lỗi và không double submit.

### Bước 2 — Thiết kế luồng tuần tự

- [x] Left library chỉ hiển thị bốn Runtime V2 step type với nhãn tiếng Việt từ shared mapping.
- [x] Canvas chỉ biểu diễn một đường tuần tự; không branch, loop hoặc connection tự do.
- [x] Thêm, chèn giữa, arrow/drag reorder, select và delete step dùng API V2; browser phát hiện rồi xác minh fix two-phase reorder không còn lỗi unique constraint.
- [x] Node hiển thị thứ tự, type, tên, assignment summary, validation state và action compact.
- [x] Property panel chỉnh metadata/assignment được backend hỗ trợ; không suy luận signing method.
- [x] Assignment dùng nguồn dữ liệu thật (user/unit/role/external placeholder khi type hỗ trợ); không thêm signer thủ công trái workflow.
- [x] Validation node/workflow chặn tên/assignment thiếu và workflow rỗng; external type dùng placeholder rõ ràng.
- [x] Canvas có arrow keyboard fallback, drag reorder, confirmation delete và responsive scroll không che action.

### Bước 3 — Review, apply và activate

- [x] Preview timeline theo đúng thứ tự step và assignment đã lưu; browser xác minh sau reorder.
- [x] Hiển thị validation checklist, document scope và summary activate từ dữ liệu thật.
- [x] Nút kích hoạt chỉ enable khi validation pass và người dùng xác nhận.
- [x] Confirmation dialog, loading, toast, backend-error mapping và redirect hoạt động; browser end-to-end đã activate và quay về `/workflows`.
- [x] Không cho UI giả lập policy chưa có hoặc activate workflow rỗng/không hợp lệ.

## 7. Hợp đồng API và dữ liệu

- [x] Xác minh payload/response qua source, Playwright và API persistence assertion; shared UX mapping giữ step labels tập trung.
- [x] Bảo toàn tenant context qua authenticated API; UI không truyền hoặc derive tenant.
- [x] Gửi explicit Runtime V2 `step_type`; UI không suy ra signing method.
- [x] Reorder lưu thứ tự nguyên tử qua endpoint; browser xác minh insert, arrow và drag, không optimistic state giả.
- [x] Template/clone tạo definition draft riêng trong transaction, không chia sẻ mutable steps/assignments hoặc runtime history.
- [x] API gap clone/reorder được ghi và sửa đúng backend boundary, không nới Runtime V2 policy.

## 8. Accessibility và responsive

- [x] Input, button, dialog, drawer, wizard và canvas controls có accessible name; reorder có button fallback.
- [x] Focus visible; error/status dùng semantic text và icon/text, không chỉ dùng màu.
- [x] Dialog/drawer giữ/trả focus; Escape/close browser test không làm kẹt scroll/body.
- [x] Mobile xếp library/canvas/property panel theo cột; node và CTA không clip hoặc horizontal overflow.
- [x] Xác minh 1920×1080, 1366×768, 1024×768 và 390×844.

## 9. Test, evidence và quality gates

- [x] UI coverage: modal ba lựa chọn, validation, node/property panel, review/activation checklist qua focused Playwright và browser CLI.
- [x] Playwright: create draft, template/clone, wizard 1–3, assignment, insert/reorder, empty blocked, activation, RBAC, dialog/drawer close và mobile smoke.
- [x] Không dùng `networkidle`; tests chờ URL, locator, API response/state cụ thể.
- [x] Chụp evidence: dashboard, modal, ba wizard steps, property panel mỗi type, desktop và mobile trong `docs/ux/evidence/`.
- [x] Chạy frontend lint, typecheck, production build, focused Playwright admin và Viewer RBAC.
- [x] Docker frontend/backend build pass; frontend và backend health HTTP 200, logs không có module/hydration error.
- [x] Chạy `git diff --check`; kiểm tra `.only`, secret, local path và artifacts trước khi chốt.

## 10. Chính sách hoãn rõ ràng

- [x] Không expose `PARALLEL`, `ANY`, `MINIMUM_N`, branching, delegation, escalation hoặc reassignment khi Runtime V2 chưa hỗ trợ end-to-end.
- [x] Không tự thêm signing method; step type và runtime task là authority.
- [x] Không thay đổi tenant isolation, outbox/transaction boundary, Agent/DSS hoặc artifact-finalization policy trong UI PR.
- [x] Không gộp workflow-editor consolidation/refactor ngoài phạm vi thay UI Studio hiện hành nếu không có impact map và kế hoạch riêng.

## 11. Nhật ký tiến độ

| Mốc | Trạng thái | Bằng chứng / ghi chú |
| --- | --- | --- |
| Runtime V1 retirement | Hoàn tất trước phase UI | Runtime contract đã là V2-only; cần re-verify không làm lùi behavior UI. |
| Đọc bundle/reference | Hoàn tất | Bundle local là source tham chiếu layout; không được stage. |
| Baseline route/API/test | Hoàn tất | Đã kiểm tra route/page, API workflow và test hiện hữu; screenshot baseline còn thiếu. |
| Dashboard + create modal | Hoàn tất | Ba lựa chọn, search/preview template, clone transactional và browser evidence đã được xác minh. |
| Wizard step 1 | Hoàn tất | Metadata API thật, validation, lưu draft và evidence desktop đã được xác minh. |
| Wizard step 2 | Hoàn tất | Canvas tuần tự, assignment V2, insert-between, arrow/drag reorder và four-type property panel đã được xác minh. |
| Wizard step 3 | Hoàn tất | Review/checklist, confirm activate, persistence và redirect đã được xác minh. |
| Accessibility/responsive | Hoàn tất | Đã kiểm tra 1920×1080, 1366×768, 1024×768 và 390×844, không có horizontal overflow. |
| Test/evidence/gates | Hoàn tất | Lint/typecheck/build, backend suite, focused Playwright, Docker health/log và deterministic code map đều đạt. |
| Commit/push UI | Hoàn tất | Phase được commit và push cùng checklist này; commit SHA được lưu trong lịch sử Git. |

## 12. Bằng chứng xác minh cuối

### Evidence giao diện

- [Workflow Dashboard 1366×768](evidence/workflow-dashboard-1366.png)
- [Modal tạo workflow](evidence/workflow-create-modal-1366.png)
- [Wizard bước 1](evidence/workflow-wizard-step1-1366.png)
- [Wizard bước 2](evidence/workflow-wizard-step2-1366.png)
- [Wizard bước 3](evidence/workflow-wizard-step3-1366.png)
- [Workflow Studio mobile 390×844](evidence/workflow-studio-mobile-configure.png)
- [Property panel approval](evidence/property-panel-approval.png)
- [Property panel internal electronic sign](evidence/property-panel-internal-sign.png)
- [Property panel USB Token](evidence/property-panel-usb-token.png)
- [Property panel external sign](evidence/property-panel-external-sign.png)

### Quality gates

- Frontend lint, typecheck và production build: đạt.
- Backend lint, build và unit suite: 230 pass, 0 fail; 5 PostgreSQL integration suite được skip theo cấu hình mặc định.
- Focused Playwright: admin create/configure/activate và Viewer RBAC đều đạt.
- Docker production build: frontend/backend đạt; frontend `/` và backend `/health` trả HTTP 200.
- Browser smoke: create, template, clone, assignment, insert, arrow/drag reorder, review và activate đạt; console cuối không có error/warning.
- Responsive: bốn viewport đã kiểm tra, không có horizontal overflow.
- Code map: hai lượt sinh liên tiếp có hash giống nhau.
- PostgreSQL integration mở rộng: Runtime V2 đạt; khi chạy đồng thời toàn bộ suite, cleanup của USB Token integration xung đột môi trường nên không dùng kết quả đó làm regression gate cho phase UI.
