# E-Office Dynamic Form, DOCX Template, Workflow Conditions và ERP Integration

## 0. Trạng thái tài liệu

- Loại tài liệu: đặc tả nghiệp vụ, kiến trúc và kế hoạch triển khai cho AI/developer.
- Dự án: `dinhvansh/e-office-demo`.
- Baseline đã review: `main@a3b1e364df34eada03223042c54900128b496417` ngày 25/08/2026.
- Ngày chốt hướng: 26/08/2026.
- Revision tài liệu: `5.0` - resolve Workflow Condition trước Runtime V2.
- Trạng thái: `APPROVED DIRECTION / IMPLEMENTATION SPEC`.
- Phạm vi thay đổi: additive extension quanh E-Office Core hiện tại.
- Use case đầu tiên: `PAYMENT_REQUEST` - Đề nghị thanh toán.

Tài liệu này là nguồn định hướng triển khai. Trước mỗi phase, AI/developer phải đọc lại code hiện tại, migration, test và `AGENTS.md`; không được giả định baseline vẫn không đổi.

Revision 5 giữ nguyên mục tiêu nghiệp vụ và trải nghiệm `CONDITION` kiểu Power Automate trong Workflow Designer hiện tại, nhưng chuyển quyền sở hữu Condition sang Form Workflow Plan của Document Type Release. Condition chỉ áp dụng cho hồ sơ tạo từ Dynamic Form/DOCX Template, được compile khi publish và evaluate/resolve trên canonical Form snapshot trước khi Runtime V2 được activate. Runtime V2 chỉ nhận một Workflow clone tuyến tính gồm các Block/Step đã được chọn; không bổ sung branch/join/gateway/token semantics vào Protected Core.

### 0.1. Ý định nghiệp vụ AI phải hiểu trước khi code

Business thay đổi liên tục nên Admin cần tự cấu hình field, validation, công thức, bố cục DOCX, Condition và ERP Mapping. Dynamic Form cung cấp stable field catalog; Workflow Studio cho Admin thêm `CONDITION` với nhiều dòng/nhóm `AND/OR`, hai nhánh `If yes/If no`, sau đó tiếp tục Workflow hiện tại.

Mô hình tư duy bắt buộc:

1. Dynamic Form thu thập và tính dữ liệu có cấu trúc.
2. DOCX Template chỉ trình bày dữ liệu; không sở hữu công thức nghiệp vụ.
3. Release đóng gói đúng một cấu hình hiện hành của một Document Type.
4. PDF official đã verify mới được materialize thành Document Core.
5. Materialization chuẩn bị hồ sơ/sign package ở trạng thái draft; User vẫn review và đặt vị trí ký theo luồng hiện tại trước khi submit để Runtime V2 activate.
6. Khi materialize hồ sơ Form, backend đánh giá Condition trên canonical Form snapshot, chọn `If yes` hoặc `If no` và tạo một Workflow clone tuyến tính; Runtime V2 chạy clone đó bằng semantics hiện tại.
7. Sau terminal success và Final Artifact sẵn sàng, Integration Layer mới đồng bộ Epicor.
8. Mọi ID, PO hoặc số chứng từ Epicor trả về phải được lưu thành external references có mapping/version/audit để tra cứu và dùng cho bước tích hợp sau.

### 0.2. Cách dùng kết quả code review

| Code-review insight | Quyết định Revision 2 | Lý do |
| --- | --- | --- |
| Release publish như một aggregate | Nhận | Tránh schema/template/rule bị publish lệch version |
| Canonical data split + optimistic lock | Nhận | Autosave an toàn, backend giữ nguồn sự thật |
| Attachment staging và copy policy | Nhận | Có scan, lineage và revision rõ ràng |
| Preview/official, converter profile, verification | Nhận | Không ký nhầm preview hoặc artifact hỏng |
| Transaction-aware materialization | Nhận nhưng tách khỏi Runtime activation | Phù hợp code Core hiện tại và UX đặt vị trí ký |
| Reconciler, feature-flag draining, UNKNOWN_COMMIT | Nhận | At-least-once không làm mất event hoặc tạo trùng |
| `CONDITION` kiểu Power Automate trong cùng Workflow Designer | Nhận | Đúng nhu cầu UX: nhiều dòng/nhóm AND/OR, If yes/If no; backend resolve thành Workflow tuyến tính trước Runtime |
| Full BPMN/gateway/token engine | Loại khỏi scope | Quá lớn so với case thực tế và trùng khả năng Workflow hiện có |
| Nhiều form/template variant và selection policy | Loại khỏi scope | Mâu thuẫn quyết định một current release/form |
| `REQUEST_CHANGES` trong Runtime | Loại khỏi scope | Là thay đổi Workflow Core lớn, chưa có ADR nghiệp vụ |
| Tạo `document_versions` v1 khi materialize | Loại | Phá signing contract source v0/first signed v1 |
| Authorized API Input | Để future scope | Chưa có yêu cầu nghiệp vụ xác nhận |
| Accounting Date là ERP projection | Không kết luận | Actor/thời điểm nhập vẫn là câu hỏi nghiệp vụ mở |
| Placeholder syntax mới | ADR/POC trước khi chốt | Phải chứng minh tương thích DOCX/parser hiện tại |

### 0.3. Baseline code facts phải được revalidate

Code review tại baseline ghi nhận các seam sau; AI phase sau phải mở lại code và test để xác nhận, không chỉ dựa vào tài liệu:

| Vị trí | Hành vi baseline | Hệ quả thiết kế |
| --- | --- | --- |
| `backend/src/modules/documents/documents.service.ts` | `createDocument()` lưu file, lấy số, tạo Document/ACL/package/audit/outbox qua nhiều boundary và có compensation delete | Không dùng nguyên command này như atomic materialization; tách primitive transaction-aware rồi giữ wrapper cũ |
| `backend/src/modules/documents/documentWorkflowOrchestrator.service.ts` | `prepareDraftPackage()` tạo draft sign request + cloned workflow trong transaction; `beginRuntimeFlow()` activate riêng | Materialize resolve Form Workflow Plan và prepare draft package với Workflow clone tuyến tính; Core submit chỉ validate/snapshot clone đã resolve rồi begin Runtime |
| `backend/src/modules/numbering/numbering.service.ts` | Numbering service chưa nhận transaction client | Bổ sung internal primitive nhận `Prisma.TransactionClient`, không duplicate numbering rule |
| `docs/architecture/workflow-runtime-v2.md` và signing tests | Source PDF là revision/version 0; first signature tạo version 1 | Không insert `document_versions` v1 khi materialize |

Nếu HEAD mới đã thay đổi hành vi trên, AI phải báo diff và cập nhật impact map trước khi thiết kế tiếp.

---

## 1. Mục tiêu sản phẩm

Mở rộng E-Office từ mô hình chủ yếu nhận PDF do người dùng chuẩn bị thành nền tảng có thể:

1. Cho Admin cấu hình loại hồ sơ nghiệp vụ mà không phải hard-code từng form.
2. Cho Admin thiết kế Dynamic Form hoặc bắt đầu từ DOCX có placeholder.
3. Cho User nhập dữ liệu trên web, lưu draft, tính toán và kiểm tra dữ liệu.
4. Sinh DOCX/PDF từ dữ liệu có cấu trúc.
5. Đưa PDF đã sinh vào Document Core, Workflow Runtime V2 và signing hiện tại.
6. Giữ luồng upload PDF hiện tại hoạt động song song.
7. Dùng structured data làm nguồn dữ liệu cho báo cáo và ERP.
8. Đồng bộ dữ liệu và Final PDF sang ERP sau khi workflow hoàn tất.
9. Nhận số chứng từ ERP và trạng thái nghiệp vụ từ ERP.
10. Nhận và lưu các tham chiếu Epicor trả về như Epicor ID, PO và các reference mở rộng.
11. Hỗ trợ retry, idempotency và reconciliation an toàn.
12. Cho Admin thêm `CONDITION` trong Workflow dựa trên Dynamic Field đã publish.
13. Condition hỗ trợ nhiều dòng, nhóm lồng `AND/OR`, `If yes/If no`; mỗi nhánh chứa Step/Block hiện có.

Nguyên tắc sản phẩm cốt lõi:

> Dynamic Form thay thế công đoạn người dùng tự soạn PDF. Admin vẫn cấu hình `CONDITION` trong Workflow Designer hiện tại, nhưng Condition thuộc Form Workflow Plan và được resolve thành Workflow tuyến tính trước Runtime. Document/Approval/Signing Core không trở thành graph engine mới.

---

## 2. Các quyết định đã xác nhận

### DEC-001 - Protected Core

Các thành phần sau là Core ổn định và phải được tái sử dụng:

1. `document_types`.
2. Numbering.
3. User/department/position.
4. ACL và permission resolver.
5. Workflow Runtime V2.
6. Document revision.
7. `document_versions`.
8. Storage service.
9. Audit.
10. Notifications.
11. Webhook.
12. Outbox worker.
13. Final artifact/signing.

Thay đổi Core chỉ được phép khi:

- additive và backward-compatible;
- có impact map;
- có migration an toàn;
- có regression test chứng minh luồng upload, approval và signing cũ không bị ảnh hưởng;
- được review riêng trước khi triển khai.

### DEC-002 - Một Form active cho một Document Type

Tại một thời điểm, mỗi Document Type chỉ có một release/form version đang `PUBLISHED`.

- Hồ sơ mới dùng release hiện hành.
- Hồ sơ cũ tiếp tục dùng release đã snapshot.
- Version đã publish là immutable.

### DEC-003 - Revision khi hồ sơ bị trả lại

Khi hồ sơ tạo từ Dynamic Form bị trả lại:

- không sửa dữ liệu hoặc PDF cũ;
- copy dữ liệu thành Form Instance revision mới;
- User sửa revision mới;
- generate PDF mới;
- tạo Document revision mới bằng logic hiện tại;
- workflow history cũ được giữ nguyên.

Mặc định revision mới giữ release/schema/template version cũ. Nâng lên release mới phải là thao tác migrate riêng, có preview và audit.

### DEC-004 - Creation mode

Admin chọn một trong ba chế độ cho từng Document Type release:

```text
UPLOAD_ONLY
FORM_ONLY
UPLOAD_OR_FORM
```

### DEC-005 - Hai cách Admin tạo form

Admin có thể cấu hình theo hai hướng:

- `FORM_FIRST`: thiết kế form trước, sau đó upload/map DOCX.
- `TEMPLATE_FIRST`: upload DOCX có placeholder, hệ thống tạo Form Schema draft để Admin hoàn thiện.

Hai hướng đều tạo cùng output: Form Schema Version + DOCX Template Version + Document Type Release.

### DEC-006 - Structured data là nguồn sự thật

- Structured JSON là nguồn dữ liệu nghiệp vụ.
- DOCX/PDF là output trình bày.
- Không OCR hoặc đọc ngược PDF để tạo payload ERP.
- Computed field do backend tính lại.

### DEC-007 - Workflow Condition nằm trong trải nghiệm thiết kế Workflow, không nằm trong Runtime

Workflow Condition là một action kiểu Power Automate được cấu hình trong cùng Workflow Designer và cùng một kế hoạch xử lý hồ sơ. Nó không dùng để chọn/chuyển sang Workflow khác và không trở thành runtime block.

Luồng đúng:

```text
Document Type + draft Release tồn tại
→ Dynamic Form compile stable field catalog
→ Admin mở Workflow Designer trong context Release/Form Schema
→ Thêm CONDITION vào Form Workflow Plan dựa trên Workflow hiện tại
→ Tạo nhiều row/group AND/OR
→ Cấu hình If yes / If no bằng Step/Block hiện có
→ Publish compile/pin Form Workflow Plan
→ Materialize khóa canonical Form snapshot
→ Evaluate compiled Condition và resolve đúng một nhánh
→ Tạo Workflow clone tuyến tính + evidence/hash
→ User review, đặt vị trí ký và chọn assignee tại step được phép
→ Core submit validate/snapshot Workflow clone đã resolve
→ Runtime V2 chạy tuần tự bằng semantics hiện tại
```

Condition engine không eval JavaScript/string expression và không đọc Form Instance sống. Form Workflow Plan được backend compile/validate; resolution giữ plan hash, condition hash, canonical data hash, kết quả nhánh và evidence để audit. Runtime V2 không biết `IF_YES/IF_NO` và không cần branch/join semantics.

### DEC-008 - Thuật ngữ ERP

UI và tài liệu luôn dùng `Số chứng từ ERP`; không dùng thuật ngữ “voucher”.

Tên field trung lập:

```text
external_document_id
external_document_number
external_document_type
company_code
fiscal_year
```

### DEC-009 - Release là aggregate publish duy nhất

Mỗi Document Type có đúng một `current PUBLISHED release` cho hồ sơ mới. Không triển khai nhiều form/template variant hoặc selection policy trong scope này.

- Form version, template version và ERP mapping version được pin trong release; Form Workflow Plan version được pin khi release có Condition.
- Publish compile toàn bộ dependency, tạo manifest/hash và chuyển current release atomically.
- Các bảng identity/version không có current pointer cạnh tranh với release.
- Published artifact immutable; sửa bằng clone thành draft release mới.

### DEC-010 - Materialization không đồng nghĩa submit Workflow

Code hiện tại tách việc chuẩn bị draft sign package khỏi việc activate Runtime. Vì vậy:

- `materializeGeneratedDocument()` tạo Document, Number, ACL, attachment lineage, form link và draft sign request bằng các primitive transaction-aware;
- command không activate Runtime ngay;
- sau materialization, User review hồ sơ/đặt vị trí ký theo UI hiện tại;
- materialization evaluate/resolve pinned Form Workflow Plan, tạo Workflow clone tuyến tính và draft sign package;
- existing submit command validate resolved-plan hash, canonical data hash, assignee policy và draft sign package, sau đó snapshot clone tuyến tính, gọi `beginRuntimeFlow()` và activate Runtime đúng một lần.

Không gọi chồng `createDocument()` rồi compensation-delete như contract cuối cùng. Cần refactor additive các primitive nhận `Prisma.TransactionClient`, đồng thời giữ API/wrapper cũ backward-compatible.

### DEC-011 - Giữ nguyên semantics `document_versions`

Generated official PDF là source revision/version `0` theo signing contract hiện tại. Materialization không tạo `document_versions` version 1. Lần ký đầu tiên mới tạo `document_versions` version 1 như Core hiện tại.

Lineage trước ký nằm tại `form_instances`, `document_generation_runs` và `documents.file_path/hash` hoặc metadata Core hiện có. Không thêm `document_versions.generation_run_id` trong phase đầu.

### DEC-012 - Canonical snapshot và optimistic concurrency

Form data trước materialization được chuẩn hóa thành bốn vùng:

```text
user_input
computed
references
system_context
```

Backend luôn tính lại `computed`, resolve lại `references/system_context`, canonicalize và hash. `form_instances.lock_version` dùng optimistic concurrency cho autosave; generate/materialize phải gửi expected version và idempotency key.

### DEC-013 - Preview và official generation tách biệt

- Preview có watermark/TTL, không materialize.
- Official artifact immutable và chỉ READY sau read-back, MIME/magic, size, page count và SHA-256 verification.
- Generation key bao gồm instance/release/data/template/converter profile/purpose.
- Converter chạy isolated, có timeout/resource limit và profile hash.

### DEC-014 - Attachment staging có lineage

Attachment của form được upload/scan ở staging trước materialization. Khi tạo Document, từng attachment áp dụng policy đã cấu hình: `COPY`, `REFERENCE_IMMUTABLE` hoặc `REQUIRE_REUPLOAD`; mọi copy/reference đều lưu lineage và audit. Không copy ngầm.

### DEC-015 - Epicor response reference mapping

Epicor response không chỉ có một “ERP ID”. Admin phải cấu hình response mapping theo version để lấy các giá trị như:

```text
EPICOR_ID
PO_NUMBER
ERP_DOCUMENT_NUMBER
<CUSTOM_REFERENCE_KEY>
```

Hệ thống lưu các reference theo key/value, nguồn response path, sync step và mapping version. `external_document_id` và `external_document_number` là canonical shortcut nếu có, không thay thế kho external references mở rộng.

### DEC-016 - Quyền sửa field sau submit thuộc Workflow policy

Vị trí cột trong database không quyết định nơi sở hữu nghiệp vụ UI. Quy tắc đã chốt:

- khi Form Instance còn DRAFT, schema + Form ACL quyết định User được nhập field nào;
- sau materialization/submit, canonical snapshot không được sửa trực tiếp;
- nếu một Workflow task được phép bổ sung/sửa business field, quyền đó phải được cấu hình trên Workflow task/binding và tham chiếu stable field key đã publish;
- correction sau return tạo revision mới, không mutate snapshot cũ;
- không đặt `User có được thay đổi field không` thành flag nghiệp vụ trên Document Type release.

Dynamic Form/schema phải có trước để Workflow Studio có field catalog làm condition. Task field permission vẫn thuộc Workflow về mặt nghiệp vụ nhưng là nâng cấp riêng; không gộp vào phase CONDITION này.

### DEC-017 - Scope guard cho Form Workflow Plan Condition

Phase CONDITION chỉ gồm:

- một action `CONDITION` hiển thị trong Workflow Designer khi có Release/Form Schema context;
- nhiều condition row;
- `AND/OR` và group lồng nhau;
- typed operator theo field;
- hai nhánh `IF_YES` và `IF_NO`;
- mỗi nhánh tham chiếu/cấu thành Step/Block/Parallel/completion mode hiện có;
- compile plan tại publish, evaluate/resolve tại materialization;
- tạo đúng một Workflow clone tuyến tính đã bỏ nhánh không chọn;
- snapshot/hash/evidence và idempotent resolution;
- Runtime V2 tiếp tục dùng ordered Block, parallel Step và `ALL/ANY/MINIMUM_N` hiện tại.

Không thêm `block_type = CONDITION`, parent/branch/join column hoặc condition evaluation state vào Runtime V2. Không xây exclusive/inclusive gateway, generic token engine, arbitrary graph, nested split/join framework, task field editing hoặc PDF revision giữa Workflow trong phase này.

### DEC-018 - Dependency gate và quyền chọn assignee trước submit

Dependency bắt buộc:

```text
Document Type
→ Draft Document Type Release
→ Form Schema field catalog
→ DOCX Template/binding
→ Base Workflow binding
→ Optional Form Workflow Plan nếu có Condition
→ Aggregate publish
```

- Không có Document Type thì không tạo configuration/release.
- Không có Form Schema thì Workflow Designer không cho thêm Dynamic Field Condition.
- `FORM_ONLY` và nhánh Form của `UPLOAD_OR_FORM` chỉ publish khi Form Schema, DOCX Template và base Workflow binding hợp lệ. Nếu có Condition thì release bắt buộc pin thêm compiled Form Workflow Plan; nếu không có plan thì dùng base Workflow nguyên trạng.
- `UPLOAD_ONLY` và nhánh Upload của `UPLOAD_OR_FORM` tiếp tục dùng base Workflow, không evaluate Form Condition.

Mỗi Step trong plan có chính sách cấu hình assignee trước submit:

```text
LOCKED
SELECT_BEFORE_SUBMIT
```

`SELECT_BEFORE_SUBMIT` phải có allowlist về assignment type, department/role, self-assignment và min/max assignee. Sau resolution, User chỉ được chọn assignee cho Step còn tồn tại trong Workflow tuyến tính và được policy cho phép; backend revalidate tenant, active status, scope và số lượng trước khi snapshot. Reassignment/delegation sau Runtime activation là capability khác, không nằm trong scope này.

---

## 3. Non-goals và domain constraints

Không nằm trong scope sản phẩm hiện tại:

- web editor thay thế Microsoft Word;
- JavaScript hoặc expression tùy ý do Admin cung cấp;
- HTML template tự do;
- nested repeating table không giới hạn độ sâu;
- đọc PDF bằng OCR để gửi ERP;
- full BPMN/gateway/token engine;
- exclusive/inclusive/nested split-join framework;
- condition chạy JavaScript hoặc gọi network/database ngoài snapshot;
- task-level field editing và document regeneration trong active Workflow;
- sửa trực tiếp version đã publish;
- mutate structured data sau materialization/submit;
- đồng bộ ERP trong transaction workflow;
- cho User tự sửa condition hoặc chọn nhánh/tuyến duyệt;
- cho template tự tính tổng;
- lưu plaintext ERP credential;
- hard-code `PAYMENT_REQUEST` vào Dynamic Form renderer.

---

## 4. Kiến trúc tổng thể

```text
ADMIN CONFIGURATION
Document Type
├── Release
├── Form Schema Version
├── DOCX Template Version
├── Base Workflow
├── Form Workflow Plan + CONDITION action
└── ERP Mapping Version

USER INTAKE
├── Upload PDF → base Workflow clone ───────────────────────────┐
└── Dynamic Form → Validate → DOCX → PDF                        │
    → canonical snapshot → optional Form Plan resolution        │
    → resolved/base linear Workflow clone ──────────────────────┤
                                                               ↓
PROTECTED CORE
Document → Numbering/ACL → Workflow Runtime V2
→ Approval/Signing → Document Versions → Final Artifact
                                             ↓
NEW INTEGRATION LAYER
ERP Mapping → ERP Document → Final PDF Attachment
→ Số chứng từ ERP → Status/Reconciliation
```

### Ranh giới trách nhiệm

| Thành phần | Trách nhiệm |
| --- | --- |
| Form Schema | Field, type, layout, validation, visibility, computation |
| Form Instance | Dữ liệu draft/revision của User |
| DOCX Template | Bố cục văn bản và placeholder |
| Generation worker | Merge DOCX, convert PDF, hash và lưu artifact |
| Document Core | Hồ sơ/file đã hình thành và lifecycle hiện tại |
| Form Workflow Plan Compiler | Validate/compile row/group AND/OR theo Form Schema và tạo dependency/hash |
| Form Workflow Plan Resolver | Evaluate plan trên canonical snapshot, chọn nhánh và tạo Workflow clone tuyến tính |
| Workflow Runtime V2 | Chạy ordered Block/parallel Step và `ALL/ANY/MINIMUM_N` hiện tại; không biết Condition |
| Signing Core | Tạo immutable signed versions/final artifact |
| ERP Integration | Mapping, delivery, retry, reconciliation |

---

## 5. Mô hình nghiệp vụ của Document Type

Document Type là điểm liên kết các cấu hình, không phải bảng chứa toàn bộ JSON.

```text
Document Type: Đề nghị thanh toán
│
├── Core hiện tại
│   ├── Numbering
│   ├── ACL/visibility
│   ├── Workflows
│   └── Document lifecycle
│
└── Extension mới
    └── Current Published Release
        ├── Creation Mode
        ├── Form Schema Version
        ├── DOCX Template Version
        ├── Form Workflow Plan Version (nullable nếu không có Condition)
        └── ERP Mapping Version
```

Quan hệ Core hiện tại được giữ: một Document Type có thể có nhiều Workflow template, mỗi Workflow thuộc một Document Type. Release pin một Form Workflow Plan Version tham chiếu đúng một base Workflow và đúng Form Schema Version. Condition được cấu hình bằng UI Workflow Designer hiện tại nhưng persistence/compiler thuộc plan extension; materialization resolve plan thành Workflow clone tuyến tính trước khi Runtime được activate.

Quyền User/Admin có được đổi Workflow không là policy của binding Document Type–Workflow, không phải Workflow Condition. Nếu upload flow cũ đang cho phép override theo policy hiện tại thì tiếp tục backward-compatible, nhưng không dùng nó để thay cho condition bên trong Workflow.

### Creation mode behavior

| Mode | User behavior |
| --- | --- |
| `UPLOAD_ONLY` | Dùng màn hình upload/sign request hiện tại |
| `FORM_ONLY` | Mở Dynamic Form, generate PDF rồi vào Core |
| `UPLOAD_OR_FORM` | User chọn nhập form hoặc upload file |

Dependency behavior:

| Trạng thái | Hành vi |
| --- | --- |
| Chưa có Document Type | Không tạo được configuration/release/form/template/plan |
| Có Document Type, chưa có Form Schema | Tạo base Workflow được; chưa thêm được Dynamic Field Condition |
| Có Form Schema draft | Có thể thiết kế/test Condition trong đúng release context; chưa dùng cho hồ sơ production |
| Form + Template + base Workflow hợp lệ | Có thể aggregate publish `FORM_ONLY`/`UPLOAD_OR_FORM` không Condition |
| Có Condition | Chỉ publish khi Form Workflow Plan compile hợp lệ và được pin trong release |
| Hồ sơ Upload | Dùng base Workflow; không chạy Form Workflow Plan |
| Hồ sơ Form | Resolve pinned plan trên canonical snapshot rồi mới tạo draft package |

### Upload flow và ERP

Upload PDF không có structured data đầy đủ. Với hồ sơ upload, ERP chỉ được phép:

- nhận metadata hệ thống được xác định rõ;
- nhận Final PDF;
- hoặc integration bị tắt.

Không được suy diễn payload ERP từ nội dung PDF.

---

## 6. Admin View

### 6.1. Danh sách Document Type

Giữ route và chức năng hiện tại. Bổ sung hành động:

```text
Cấu hình nghiệp vụ
```

Không nhét Form Builder vào modal hiện tại.

### 6.2. Document Type Configuration Studio

Route đề xuất:

```text
/document-types/[id]/configure
```

Các tab:

1. Tổng quan.
2. Dynamic Form.
3. DOCX Template.
4. Workflow Designer & Conditions.
5. ERP Integration.
6. Test & Publish.
7. Versions.

### 6.3. Tab Tổng quan

Admin cấu hình:

- creation mode;
- tên/mô tả release;
- form setup mode: Form-first hoặc Template-first;
- trạng thái readiness của từng phần;
- current published release;
- dependency errors.

Numbering, ACL và Workflow Core chỉ được liên kết hoặc điều hướng tới màn hình hiện có; không tạo cấu hình trùng.

### 6.4. Tab Dynamic Form

Admin có thể:

- tạo section;
- tạo/sắp xếp field;
- cấu hình layout;
- tạo array/repeating table một cấp;
- đặt required/default/read-only;
- chọn reference source;
- cấu hình validation;
- cấu hình visibility;
- cấu hình computed rule;
- preview User Form;
- xem dependency của field.

### 6.5. Tab DOCX Template

Admin có thể:

- upload DOCX;
- xem hash, size và version;
- parse placeholder;
- phát hiện placeholder lạ/trùng/sai;
- map placeholder với field;
- upload sample data;
- generate DOCX/PDF preview;
- publish template version qua release.

### 6.6. Tab Workflow Designer & Conditions

Admin có thể:

- xem Workflow thuộc Document Type;
- giữ nguyên cách tạo/sắp xếp Step, Block, participant và completion mode hiện có;
- mở Designer trong context `releaseId/formSchemaVersionId`; nếu thiếu context thì chỉ chỉnh base Workflow;
- chọn `+ Add action → Condition`;
- thêm nhiều condition row;
- chọn connector `AND` hoặc `OR`;
- thêm group lồng nhau bằng `+ Add group`;
- chọn left operand là Dynamic Field/computed/system field allowlist;
- chọn typed operator;
- chọn right operand là constant hoặc field tương thích;
- cấu hình Step/Block hiện có trong `If yes` và `If no`;
- cấu hình từng Step là `LOCKED` hoặc `SELECT_BEFORE_SUBMIT` cùng allowlist assignee;
- test condition bằng sample data;
- xem kết quả TRUE/FALSE và nhánh sẽ chạy;
- lưu Form Workflow Plan draft và publish atomically qua Document Type Release.

Không có rule chọn Workflow A/B theo field và không có gateway/token designer mới.

### 6.7. Tab ERP Integration

Admin có thể:

- chọn connection;
- chọn external document type;
- map scalar/array field;
- chọn trigger;
- kiểm tra required target field;
- preview sanitized payload;
- cấu hình Final PDF attachment;
- khai báo response contract/sample đã loại dữ liệu nhạy cảm;
- map response path sang `EPICOR_ID`, `PO_NUMBER`, `ERP_DOCUMENT_NUMBER` hoặc custom reference key;
- đánh dấu reference required/optional/primary và canonical target;
- test parser bằng sample response;
- xem reference nào sẽ được dùng cho upload file/query status ở bước sau;
- test sandbox connection khi phase ERP được triển khai.

### 6.8. Test & Publish

Trước publish, hệ thống phải chạy:

1. Form schema compile.
2. Field key/type validation.
3. Circular computed dependency detection.
4. DOCX placeholder validation.
5. Sample DOCX/PDF generation.
6. Workflow CONDITION row/group/operator compile.
7. Validate Dynamic Field dependency và If yes/If no branch structure.
8. Test TRUE/FALSE fixtures, deterministic branch pruning và resolution idempotency.
9. Workflow tenant/document type/schema-version validation.
10. ERP mapping contract validation nếu bật.
11. ERP response mapping/reference validation nếu bật.
12. Cross-tenant foreign-key validation.
13. Dependency manifest và deterministic release hash generation.
14. Validate assignee policy, allowed scope và min/max participant cho mọi Step có thể được resolve.

Publish phải atomic ở mức release: hoặc toàn bộ release được publish, hoặc không phần nào trở thành current.

Mọi Admin draft mutation dùng optimistic `lock_version`. Publish lock release/document-type configuration, compile lại dependency từ DB, verify expected hashes rồi mới atomically chuyển current; không tin manifest do browser gửi.

---

## 7. User View

### 7.1. Chọn loại hồ sơ

Route đề xuất:

```text
/requests/create
```

Chỉ hiển thị Document Type active, published và User có quyền create.

### 7.2. Chọn phương thức tạo

- `UPLOAD_ONLY`: chuyển vào create flow hiện tại.
- `FORM_ONLY`: mở Dynamic Form.
- `UPLOAD_OR_FORM`: hiển thị hai lựa chọn rõ ràng.

### 7.3. Dynamic Form Runtime

Route đề xuất:

```text
/requests/create/[documentTypeId]
/requests/drafts/[formInstanceId]
```

User có thể:

- nhập dữ liệu;
- thêm/xóa repeating rows;
- chọn master data;
- upload attachment;
- xem computed value;
- lưu draft;
- mở lại draft;
- preview output;
- chọn `Tạo hồ sơ/Tiếp tục` để generate official và materialize sang Core.

### 7.4. Review

Hiển thị:

- dữ liệu đã nhập;
- computed totals;
- validation result;
- attachments;
- generated PDF preview;
- Workflow đã chọn theo binding/policy hiện tại;
- kết quả CONDITION có thể preview từ snapshot hiện tại nếu User có quyền xem;
- các bước/người xử lý dự kiến theo quyền được xem;
- chỉ cho đổi assignee tại Step đã resolve và có policy `SELECT_BEFORE_SUBMIT`.

### 7.5. Tạo hồ sơ và submit Workflow

Command `Tạo hồ sơ/Tiếp tục` của Dynamic Form phải:

1. Lock đúng Form Instance revision.
2. Validate schema version.
3. Tính lại computed fields.
4. Validate references.
5. Tạo canonical data hash.
6. Generate/verify official PDF.
7. Verify Workflow binding và pinned Form Workflow Plan dependency với Form Schema.
8. Evaluate compiled Condition trên canonical snapshot và resolve đúng một nhánh.
9. Tạo resolved-plan hash và Workflow clone tuyến tính; persist resolution evidence idempotently.
10. Materialize Document bằng command transaction-aware dùng business primitive hiện tại.
11. Apply Numbering, ACL, attachment lineage và chuẩn bị draft sign package với clone tuyến tính.
12. Điều hướng sang Document/Sign Request detail để User review/đặt vị trí ký và chọn assignee được phép.

Sau đó existing Core submit command mới:

13. Validate draft sign package, canonical data hash, plan/resolution hash và assignee policy.
14. Snapshot resolved linear Workflow theo contract hiện tại.
15. Activate Runtime V2 đúng một lần.
16. Ghi audit và outbox intent atomically ở business boundary submit.

### 7.6. Detail view

Sau materialization, User dùng Document/Sign Request detail hiện tại. Bổ sung tab/card đọc-only:

```text
Structured Data
Generation
Workflow Plan Resolution Evidence
ERP Status
Epicor References (Epicor ID / PO / Số chứng từ ERP / custom)
```

Workflow status không được duplicate thành nguồn sự thật trong Form Instance.

---

## 8. Form-first và Template-first

### 8.1. Form-first

Phù hợp Payment Request và form nghiệp vụ phức tạp.

```text
Thiết kế Form
→ Compile Schema
→ Upload DOCX
→ Bind placeholder
→ Test
→ Publish Release
```

### 8.2. Template-first

Phù hợp hợp đồng, quyết định, xác nhận hoặc văn bản chỉ điền vài thông tin.

```text
Upload DOCX
→ Parse placeholder
→ Tạo Form Schema draft
→ Admin sửa type/label/required/reference
→ Test
→ Publish Release
```

Mọi placeholder mới được tạo field kiểu `TEXT` ở trạng thái `NEEDS_REVIEW`; không tự publish.

Ví dụ:

```text
{{employee_name}}  → đề xuất TEXT → Admin đổi EMPLOYEE_REFERENCE
{{date_of_birth}}  → đề xuất TEXT → Admin đổi DATE
{{salary}}         → đề xuất TEXT → Admin đổi MONEY
```

### 8.3. System-only template

DOCX có thể chỉ dùng system fields:

```text
{{system.document_number}}
{{system.current_date}}
{{creator.full_name}}
{{creator.department_name}}
```

Trường hợp không có user-input field, hệ thống vẫn tạo một schema rỗng/hệ thống và cho User review trước submit.

---

## 9. Field contract

### 9.1. Field types production baseline

```text
TEXT
LONG_TEXT
NUMBER
MONEY
DATE
DATETIME
BOOLEAN
CHOICE
MULTI_CHOICE
USER
DEPARTMENT
POSITION
REFERENCE
FILE
ARRAY
COMPUTED
SYSTEM
```

### 9.2. Stable key

- Field key là machine contract.
- Label là presentation và được đổi ở version mới.
- Published key không được rename in-place.
- Key dùng lowercase dot notation.
- Array child dùng schema nesting, không dùng index trong key.

Ví dụ:

```text
payment.payment_for
payment.vendor_code
payment.expense_lines
payment.expense_lines[].invoice_reference
payment.expense_lines[].amount
payment.total_payment
```

### 9.3. Field definition example

```json
{
  "key": "payment.vendor_code",
  "label": "Nhà cung cấp",
  "type": "REFERENCE",
  "reference_source": "ERP_VENDOR",
  "required": true,
  "read_only": false,
  "sensitive": false,
  "semantic_type": "ERP_VENDOR_CODE"
}
```

### 9.4. Operator allowlist

| Type | Operators |
| --- | --- |
| Number/Money | EQ, NE, GT, GTE, LT, LTE, BETWEEN |
| Choice/Reference | EQ, NE, IN, NOT_IN, IS_EMPTY |
| Boolean | IS_TRUE, IS_FALSE |
| Date | BEFORE, AFTER, ON_OR_BEFORE, ON_OR_AFTER, BETWEEN |
| Text | EQ, NE, CONTAINS, STARTS_WITH, ENDS_WITH, IS_EMPTY |
| User/Department/Position | EQ, IN, IS_EMPTY |

---

## 10. Rule engine

### 10.1. Không chạy arbitrary code

Rule được biểu diễn bằng AST/JSON allowlist. Cấm:

- `eval`;
- JavaScript string;
- dynamic SQL;
- network call từ expression;
- template function tùy ý.

### 10.2. Computed operations production baseline

```text
ADD
SUBTRACT
MULTIPLY
DIVIDE
SUM
MIN
MAX
COUNT
ROUND
IF
AND
OR
DATE_DIFF
```

### 10.3. Payment Request computation

```text
line.payment_amount_vnd = line.amount × line.exchange_rate
payment.total_payment_vnd = SUM(lines.payment_amount_vnd)
payment.difference_amount = payment.total_advance - payment.total_payment_vnd
```

Backend phải:

- dùng decimal-safe arithmetic;
- quy định scale/rounding;
- không dùng JavaScript floating point trực tiếp cho tiền;
- kiểm tra division by zero;
- phát hiện circular dependency;
- tính theo dependency order đã compile.

### 10.4. Frontend/backend consistency

- Frontend dùng compiled rule để hiển thị tức thời.
- Backend tính lại độc lập.
- Payload frontend không được quyết định computed field chính thức.
- Nếu frontend/backend mismatch, backend trả canonical values và audit error metric.

---

## 11. DOCX template contract

### 11.1. Scalar

```text
{{payment.vendor_name}}
{{payment.total_payment_vnd}}
```

### 11.2. System field

```text
{{system.document_number}}
{{system.current_date}}
{{creator.full_name}}
{{creator.department_name}}
{{document.type_name}}
```

### 11.3. Repeating table một cấp

```text
{{#payment.expense_lines}}
{{invoice_date}}
{{invoice_reference}}
{{description}}
{{amount}}
{{payment_amount_vnd}}
{{/payment.expense_lines}}
```

### 11.4. Conditional section đơn giản

```text
{{#payment.has_advance}}
Số tiền đã tạm ứng: {{payment.total_advance}}
{{/payment.has_advance}}
```

Chỉ hỗ trợ boolean field. Không hỗ trợ expression trong DOCX.

### 11.5. Format

Formatting phải được cấu hình qua field/template binding allowlist:

```text
DATE: dd/MM/yyyy
MONEY: vi-VN, 0 decimal
NUMBER: configured scale
TEXT: plain escaped text
```

Không cho placeholder inject OOXML.

### 11.6. Placeholder syntax compatibility gate

Syntax ở trên là contract đề xuất, chưa phải lý do để thay parser/template đang chạy. Trước khi implementation, Phase 0/POC phải:

- kiểm tra DOCX run-splitting khi placeholder bị Word chia thành nhiều XML run;
- thử scalar, loop, condition, Vietnamese Unicode và table row trên LibreOffice/Microsoft Word samples;
- xác định escaping, unknown/duplicate marker và backward compatibility;
- lập ADR nếu chọn syntax/namespacing khác.

Không publish syntax mới chỉ dựa trên vẻ dễ đọc của template.

---

## 12. Data model additive

Tên model có thể được điều chỉnh theo convention repo, nhưng trách nhiệm và constraint không được mất.

### 12.1. `document_type_configurations`

```text
id
tenant_id
document_type_id
current_release_id nullable
created_at
updated_at
```

Constraint:

- unique `(tenant_id, document_type_id)`;
- document type phải cùng tenant;
- current release phải thuộc cùng document type/tenant.

### 12.2. `document_type_releases`

```text
id
tenant_id
document_type_id
version_no
status DRAFT | PUBLISHED | RETIRED
creation_mode UPLOAD_ONLY | FORM_ONLY | UPLOAD_OR_FORM
form_schema_version_id nullable
template_version_id nullable
form_workflow_plan_version_id nullable
integration_mapping_version_id nullable
dependency_manifest_json
compiler_version
release_hash
lock_version default 1
published_by nullable
published_at nullable
created_at
updated_at
```

Rules:

- unique `(document_type_id, version_no)`;
- partial unique `(tenant_id, document_type_id)` khi `status = PUBLISHED`;
- nội dung/dependency/hash của published release immutable; chỉ lifecycle transition `PUBLISHED → RETIRED` được phép;
- `UPLOAD_ONLY` không bắt buộc form/template/plan;
- `UPLOAD_ONLY` không được pin Form Workflow Plan;
- `FORM_ONLY` bắt buộc form schema, template và base Workflow binding; Form Workflow Plan chỉ bắt buộc khi có Condition;
- `UPLOAD_OR_FORM` bắt buộc form schema/template/base Workflow cho nhánh Form; plan là optional dependency khi không có Condition và nhánh Upload luôn dùng base Workflow;
- chỉ một release published/current tại một thời điểm;
- publish validate và pin toàn bộ dependency trong một transaction;
- publish atomically retire current cũ, publish release mới và đổi `current_release_id`;
- không có selection policy chọn form/template khác theo từng User.

### 12.3. `form_definitions`

```text
id
tenant_id
document_type_id
code
name
created_at
updated_at
```

Constraint: unique `(tenant_id, document_type_id)`; một form definition cho một document type. Release là nơi duy nhất chọn version hiện hành; không thêm `current_version_id` tại identity này.

### 12.4. `form_definition_versions`

```text
id
tenant_id
form_definition_id
version_no
status DRAFT | PUBLISHED | RETIRED
definition_json
compiled_schema_json
definition_hash
dependency_manifest_json
lock_version default 1
published_by nullable
published_at nullable
created_at
updated_at
```

Form version chỉ trở thành immutable published dependency khi aggregate release publish thành công; không có thao tác đổi “current form version” độc lập.

### 12.5. `document_templates`

```text
id
tenant_id
document_type_id
code
name
created_at
updated_at
```

Release là nơi duy nhất chọn template version hiện hành.

Constraint: unique `(tenant_id, document_type_id)` trong scope này; không tạo nhiều template identity/variant cho cùng Document Type. Lịch sử thay đổi nằm ở version.

### 12.6. `document_template_versions`

```text
id
tenant_id
template_id
version_no
status DRAFT | PUBLISHED | RETIRED
source_storage_key
source_sha256
source_size
placeholder_manifest_json
binding_config_json
generation_config_json
lock_version default 1
published_by nullable
published_at nullable
created_at
```

Template version chỉ trở thành immutable published dependency khi aggregate release publish thành công; không có thao tác đổi “current template version” độc lập.

### 12.7. `form_instances`

```text
id
tenant_id
document_type_id
document_type_release_id
form_schema_version_id
template_version_id nullable
form_workflow_plan_version_id nullable
owner_id
root_instance_id nullable
supersedes_instance_id nullable
revision_no default 1
user_input_json
computed_json
references_json
system_context_json
canonical_data_json
data_hash
lock_version default 1
status
document_id nullable
locked_at nullable
created_at
updated_at
materialized_at nullable
cancelled_at nullable
```

Status:

```text
DRAFT
GENERATION_PENDING
GENERATING
READY
GENERATION_FAILED
MATERIALIZED
SUPERSEDED
CANCELLED
```

Rules:

- một instance chỉ materialize thành một document;
- unique partial `(tenant_id, document_id)` khi `document_id` khác null;
- unique `(tenant_id, root_instance_id, revision_no)` theo lineage;
- chỉ DRAFT được sửa;
- autosave dùng `lock_version`; stale write trả conflict, không last-write-wins;
- client không được ghi trực tiếp `computed/references/system_context`;
- backend canonicalize bốn vùng data và tính `data_hash`;
- READY chỉ được tạo khi verified PDF tồn tại;
- MATERIALIZED không được sửa;
- revision mới copy data thành instance mới;
- không duplicate workflow status vào form instance.

Không thêm lineage column dư vào `document_versions`: quan hệ unique từ `form_instances.document_id` và generation run là canonical lineage trước ký. Nếu benchmark/invariant chứng minh cần Core column, phải có ADR và regression signing riêng; không thêm sẵn một cột mơ hồ rồi bỏ đó.

### 12.8. `document_generation_runs`

```text
id
tenant_id
form_instance_id
template_version_id
purpose PREVIEW | OFFICIAL
input_canonical_hash
template_hash
converter_profile_hash
generation_key
status
attempt_count
lease_owner nullable
lease_expires_at nullable
source_docx_key nullable
output_pdf_key nullable
output_pdf_sha256 nullable
output_size nullable
output_mime_type nullable
output_page_count nullable
watermark_applied default false
expires_at nullable
last_error_code nullable
last_error_message_sanitized nullable
created_at
started_at nullable
completed_at nullable
```

Status:

```text
PENDING
PROCESSING
READY
RETRYABLE_FAILED
PERMANENT_FAILED
SUPERSEDED
CANCELLED
```

Constraint và invariant:

- unique `(tenant_id, generation_key)`;
- `generation_key` xác định từ purpose + instance/release + canonical hash + template hash + converter profile hash;
- PREVIEW có TTL, không bao giờ materialize;
- OFFICIAL READY chỉ sau storage read-back và verify magic/MIME/size/page count/SHA-256;
- worker lease/reclaim giữ semantics at-least-once hiện có.

### 12.9. `form_instance_attachments`

```text
id
tenant_id
form_instance_id
field_key nullable
storage_key
file_name
mime_type
size_bytes
sha256
scan_status PENDING | CLEAN | REJECTED | ERROR
copy_policy COPY | REFERENCE_IMMUTABLE | REQUIRE_REUPLOAD
copied_to_document_attachment_id nullable
created_by
created_at
withdrawn_at nullable
```

Chỉ attachment `CLEAN` và chưa withdrawn mới được materialize. Revision áp dụng `copy_policy` từng attachment và lưu audit/lineage.

### 12.10. `form_workflow_plan_versions`

Model này là extension dành riêng cho nhánh tạo hồ sơ bằng Form. Nó dùng Workflow Designer/UI component hiện tại nhưng không thêm shape phân nhánh vào bảng Runtime V2.

```text
id
tenant_id
document_type_id
base_workflow_id
form_schema_version_id
version_no
status DRAFT | PUBLISHED | RETIRED
definition_json
compiled_plan_json
dependency_manifest_json
plan_hash
compiler_version
assignment_policy_json
lock_version default 1
published_by nullable
published_at nullable
created_at
updated_at
```

Rules:

- `definition_json` biểu diễn ordered action tree cho UI, gồm Block/Step hiện có và `CONDITION` với `IF_YES/IF_NO`;
- `compiled_plan_json` là typed AST đã normalize, không phải JavaScript và không phải Runtime graph;
- field key phải tồn tại trong pinned Form Schema cùng Document Type/tenant;
- base Workflow phải thuộc cùng Document Type/tenant;
- unique `(tenant_id, document_type_id, base_workflow_id, version_no)`;
- published plan immutable và chỉ trở thành current dependency qua aggregate release publish;
- compiler tạo deterministic dependency manifest/plan hash;
- mọi đường resolve phải tạo được ordered Block/Step hợp lệ theo contract Runtime V2;
- compiler kiểm tra `ALL/ANY/MINIMUM_N` sau branch pruning và từ chối đường nào có completion policy bất khả thi;
- assignment policy chỉ cho `LOCKED` hoặc `SELECT_BEFORE_SUBMIT` cùng allowlist có giới hạn.

Không thêm các cột sau vào `workflow_blocks` hoặc `workflow_instance_blocks`:

```text
block_type = CONDITION
parent_condition_block_id
condition_branch
branch_order
runtime_condition_block_id
```

### 12.11. `form_workflow_plan_resolutions`

```text
id
tenant_id
form_instance_id
plan_version_id
base_workflow_id
resolved_workflow_id
canonical_data_hash
plan_hash
resolved_plan_hash
result_summary_json
evidence_json
engine_version
idempotency_key
resolved_at
created_at
```

Rules:

- unique `(tenant_id, idempotency_key)` và unique `(tenant_id, form_instance_id)` vì một Form Instance revision chỉ materialize một lần;
- resolution chỉ đọc published compiled plan + canonical snapshot đã khóa;
- evaluate mọi Condition cần thiết, chọn đúng một nhánh tại mỗi Condition và flatten thành ordered Block/Step;
- tạo resolved Workflow clone bằng primitive transaction-aware của Core;
- persist resolution, clone link, evidence, audit và deduplicated outbox intent trong cùng transaction materialization;
- retry cùng plan hash/data hash trả lại cùng resolution, không tạo clone/task/audit trùng;
- Runtime không đọc bảng này để quyết định nhánh; bảng chỉ phục vụ lineage, review và audit;
- evidence chỉ lưu field/operator/type/result cần thiết và redact sensitive value.

### 12.12. ERP models - phase sau

```text
integration_connections
integration_mapping_versions
integration_sync_records
integration_sync_steps
integration_external_references
integration_reference_data
```

Credential chỉ lưu `credential_reference`.

`integration_mapping_versions` tối thiểu có:

```text
request_mapping_json
response_mapping_json
required_response_references_json
mapping_hash
connector_contract_version
```

`response_mapping_json` dùng expression/JSON-path allowlist do hệ thống cung cấp, không chạy arbitrary code. Nó ánh xạ response Epicor sang canonical fields và external reference keys.

`integration_sync_records` tối thiểu có:

```text
id
tenant_id
document_id
integration_connection_id
mapping_version_id
trigger_event_id
idempotency_key
status PENDING | PROCESSING | PARTIAL | SYNCED | RETRYABLE_FAILED | PERMANENT_FAILED | UNKNOWN_COMMIT | RECONCILIATION_REQUIRED
external_document_id nullable
external_document_number nullable
attempt_count
lease_owner nullable
lease_expires_at nullable
last_error_code nullable
last_error_message_sanitized nullable
created_at
updated_at
completed_at nullable
```

Unique `(tenant_id, idempotency_key)`. Canonical shortcut columns được cập nhật từ external references trong cùng transaction, không nhận trực tiếp từ browser.

`integration_sync_steps` tối thiểu có:

```text
id
tenant_id
integration_sync_record_id
step_key
sequence_no
status
attempt_count
request_hash nullable
response_hash nullable
response_contract_version nullable
started_at nullable
completed_at nullable
last_error_code nullable
last_error_message_sanitized nullable
```

Step result, external references, audit và outbox intent cho bước kế tiếp phải commit atomically sau khi network call kết thúc.

`integration_external_references`:

```text
id
tenant_id
integration_sync_record_id
integration_sync_step_id
mapping_version_id
reference_key
reference_value
normalized_value nullable
source_response_path
is_primary default false
first_seen_at
last_seen_at
created_at
updated_at
```

Rules:

- unique theo sync record + `reference_key` + normalized value;
- key hệ thống gồm `EPICOR_ID`, `PO_NUMBER`, `ERP_DOCUMENT_NUMBER`; Admin được thêm key có namespace;
- cùng một response có thể trả nhiều reference;
- giá trị reference không được ghi đè âm thầm; thay đổi từ Epicor phải tạo audit/reconciliation evidence;
- response snapshot chỉ lưu sanitized metadata hoặc encrypted object có retention, không log raw secret/full payload mặc định;
- reference phải truy vấn được từ Document detail và API integration status.

---

## 13. Form Instance và revision

### 13.1. Draft

```text
Create instance
→ Snapshot release/schema/template IDs
→ status DRAFT
→ User save nhiều lần
```

Không tự nâng draft sang release mới.

### 13.2. Generate preview

- Preview không tạo Document.
- Preview có watermark `DRAFT/PREVIEW` nếu policy bật.
- Preview artifact có TTL và được cleanup.
- Preview không được dùng làm official source cho signing.
- Preview và official dùng generation key/purpose riêng; preview READY không thỏa điều kiện materialize.

### 13.3. Official generation

```text
DRAFT
→ validate/compute
→ lock canonical snapshot + expected lock_version
→ GENERATION_PENDING
→ PROCESSING
→ verify artifact read-back/hash/MIME/page count
→ READY
```

Nếu data hash thay đổi trước lúc publish output:

```text
generation run → SUPERSEDED
form instance không chuyển READY
```

### 13.4. Materialization

```text
READY
→ verify PDF/hash/storage
→ materializeGeneratedDocument() atomically
→ evaluate pinned Form Workflow Plan trên canonical snapshot
→ resolve nhánh + tạo Workflow clone tuyến tính
→ Document + Numbering + ACL + staged attachments
→ draft Sign Request + resolved-plan evidence/hash
→ link form_instance/document/generation lineage
→ MATERIALIZED
→ User review/đặt vị trí ký/chọn assignee được phép bằng UI hiện tại
→ existing submit command activate Runtime đúng một lần
```

Transaction boundary của `materializeGeneratedDocument()`:

1. Lock Form Instance và official Generation Run READY.
2. Re-verify tenant, release IDs, canonical data hash, artifact hash và materialization key.
3. Consume numbering bằng primitive nhận `Prisma.TransactionClient`.
4. Insert Document source PDF theo semantics source revision/version 0.
5. Tạo ACL bằng primitive transaction-aware hiện có/refactor additive.
6. Copy/reference attachment staging và ghi lineage.
7. Nếu release có plan: load pinned compiled AST, verify plan/schema/base Workflow hash, evaluate Condition, prune nhánh và validate completion policy; nếu không có plan thì dùng base Workflow nguyên trạng.
8. Tạo Workflow clone tuyến tính bằng primitive Core transaction-aware; không tạo Runtime instance/task.
9. Khi có plan, persist `form_workflow_plan_resolutions`, evidence và resolved-plan hash.
10. Gọi primitive chuẩn bị draft sign package với resolved/base Workflow clone.
11. Link `form_instances.document_id`, đánh dấu MATERIALIZED.
12. Ghi audit và deduplicated outbox intent trong cùng transaction.

Không gọi network/converter trong transaction. Storage artifact phải được tạo và verify trước; DB chỉ tham chiếu immutable object. Nếu DB transaction rollback, reconciler cleanup orphan artifact theo TTL. API/service cũ vẫn dùng wrapper tương thích để upload flow không đổi.

Không tạo `document_versions` version 1 ở bước này và không gọi `beginRuntimeFlow()` trong materialization.

### 13.5. Returned revision

```text
Old Form Instance MATERIALIZED
Old Document/Workflow returned/rejected
→ POST revision command
→ New Form Instance DRAFT
→ copy data + attachments policy
→ revision_no + 1
→ User edit
→ generate PDF mới
→ create Document revision qua Core hiện tại
```

Không thêm trạng thái `REQUEST_CHANGES` vào Runtime V2 trong feature này. Command tạo revision kiểm tra trạng thái returned/rejected/terminal hiện có và quyền trên Document; nếu semantics hiện tại chưa đủ rõ thì phải làm ADR Workflow riêng trước.

Không mutation data/PDF/workflow history cũ. Mặc định pin release cũ; migrate release là command riêng có preview/mapping/validation/audit.

---

## 14. Form Workflow Plan `CONDITION` kiểu Power Automate

### 14.1. Mục tiêu

Admin vẫn thêm action `CONDITION` trong Workflow Designer hiện tại, nhưng chỉ khi Designer được mở trong context của Document Type Release/Form Schema:

```text
CONDITION
├── If yes → Step/Block hiện có
└── If no  → Step/Block hiện có
             ↓
       Bước chung tiếp theo
```

Condition chỉ chọn đúng một nhánh trong cùng kế hoạch xử lý. Nó không chọn Workflow khác, không được persist thành Runtime block và không thay thế Parallel/`ALL/ANY/MINIMUM_N` hiện có.

### 14.2. Condition Builder

Mỗi row có dạng:

```text
[Left operand] [Typed operator] [Right operand]
```

Admin có thể:

- `+ Add row`;
- chọn connector `AND` hoặc `OR`;
- `+ Add group` để lồng nhóm điều kiện;
- xóa/đổi thứ tự row hoặc group;
- dùng Dynamic Field, computed field và system field allowlist;
- so sánh với constant hoặc field có type tương thích;
- preview TRUE/FALSE bằng sample data.

Ví dụ:

```text
(
  Total Payment >= 100.000.000
  AND Payment Scope = Overseas
)
OR
(
  Payment Type = Urgent
  AND Department = Finance
)
```

### 14.3. Typed operators

| Field type | Operator |
| --- | --- |
| Text | Equals, Not equals, Contains, Starts with, Ends with, Is empty |
| Number/Money | `=`, `≠`, `>`, `>=`, `<`, `<=`, Between |
| Date | Equals, Before, After, Between |
| Boolean | Is true, Is false |
| Choice/Reference | Equals, Not equals, In, Not in |
| Repeating rows | Any row matches, All rows match, Count |

Compiler kiểm tra stable field key, operator/type, null semantics, decimal/date normalization và tạo deterministic condition hash. Missing field hoặc type mismatch là `ERROR`, không tự coi là FALSE.

### 14.4. Compile, evaluate và resolve

Ba thao tác phải được tách rõ:

```text
Compile  = validate/normalize cấu hình của Admin khi publish
Evaluate = dùng canonical Form snapshot để tính TRUE/FALSE
Resolve  = chọn nhánh và tạo ordered Workflow clone tuyến tính
```

Luồng chuẩn:

1. Release publish compile plan, field dependency, typed AST và deterministic plan hash.
2. Official generation khóa canonical Form snapshot và data hash.
3. Materialization load đúng published plan đã pin trong release.
4. Resolver evaluate Condition; TRUE chọn `IF_YES`, FALSE chọn `IF_NO`, ERROR dừng materialization.
5. Resolver loại nhánh không chọn, flatten các Block theo thứ tự và giữ Step song song/completion mode hiện có.
6. Backend validate lại assignment policy và `ALL/ANY/MINIMUM_N` trên kết quả.
7. Backend tạo đúng một resolved Workflow clone, resolution evidence và resolved-plan hash.
8. User review clone, đặt vị trí ký và chọn assignee tại Step `SELECT_BEFORE_SUBMIT`.
9. Submit revalidate hash/policy rồi Runtime V2 snapshot và activate clone tuyến tính theo contract hiện tại.

Resolution + Workflow clone creation + draft package + evidence + audit/outbox intent phải atomic tại materialization. Retry cùng Form Instance/plan hash/data hash không được tạo clone trùng. Không có “selected branch activation” trong Runtime.

### 14.5. IF/ELSE-IF

`IF/ELSE-IF/ELSE` trên UI được biểu diễn bằng CONDITION lồng trong nhánh `If no`:

```text
IF Amount >= 100 triệu
├── Yes → CFO
└── No
    └── IF Overseas
        ├── Yes → CEO
        └── No  → Kế toán
```

UI có thể cung cấp `Add else-if` như thao tác tiện dụng, nhưng compiler vẫn lưu cùng một typed AST lồng và resolver flatten thành một kết quả tuyến tính; không tạo engine thứ hai.

### 14.6. Assignee policy trước submit

Mỗi Step trong plan dùng một trong hai mode:

```text
LOCKED
SELECT_BEFORE_SUBMIT
```

Với `SELECT_BEFORE_SUBMIT`, policy tối thiểu gồm:

```json
{
  "allowed_assignment_types": ["USER"],
  "allowed_department_ids": [12],
  "allowed_role_codes": ["ACCOUNTANT"],
  "allow_self": false,
  "minimum_assignees": 1,
  "maximum_assignees": 1
}
```

UI chỉ hiển thị Step thuộc nhánh đã resolve. Backend không tin danh sách assignee từ browser: phải kiểm tra tenant, user active, department/role, self-assignment và min/max trước snapshot. Đổi người xử lý sau Runtime activation không thuộc capability này.

### 14.7. Snapshot, audit và bảo mật

Plan resolution lưu:

- plan version/base Workflow/resolved Workflow ID;
- condition/plan hash và compiler/engine version;
- Form Instance/release/canonical data hash;
- TRUE/FALSE/ERROR;
- selected branch;
- resolved-plan hash;
- field/operator/result evidence đã redact;
- resolved timestamp.

Compiler/resolver không eval JavaScript, không gọi network/ERP và không tin condition result, branch, resolved blocks, data hash hoặc assignee eligibility do browser gửi.

### 14.8. Backward compatibility

- Base Workflow và hồ sơ Upload chạy y như hiện tại.
- Step, Block, Parallel, participant, signing method và `ALL/ANY/MINIMUM_N` không đổi semantics.
- Runtime V2 không có Condition block/branch/join state; in-flight instance cũ không đổi schema hoặc behavior.
- Published plan và resolution immutable; sửa template/plan không đổi hồ sơ đã materialize/submit.
- Feature flag tắt thì không cho tạo/publish/resolve plan mới; resolved draft và Runtime instance đã snapshot vẫn đọc/hoàn tất an toàn.

---

## 15. API contract đề xuất

### 15.1. Admin release

```text
GET    /document-types/:id/configuration
POST   /document-types/:id/releases
GET    /document-types/:id/releases/:releaseId
PUT    /document-types/:id/releases/:releaseId
POST   /document-types/:id/releases/:releaseId/validate
POST   /document-types/:id/releases/:releaseId/publish
POST   /document-types/:id/releases/:releaseId/clone
GET    /document-types/:id/releases
```

### 15.2. Form definition

```text
GET    /form-definitions/:id
POST   /form-definitions/:id/versions
GET    /form-definition-versions/:id
PUT    /form-definition-versions/:id
POST   /form-definition-versions/:id/compile
POST   /form-definition-versions/:id/preview
GET    /form-definition-versions/:id/dependencies
```

### 15.3. Template

```text
POST   /document-templates
POST   /document-templates/:id/versions
GET    /document-template-versions/:id
POST   /document-template-versions/:id/parse
POST   /document-template-versions/:id/generate-form-draft
POST   /document-template-versions/:id/preview
```

### 15.4. Form Workflow Plan và `CONDITION`

```text
POST   /document-type-releases/:releaseId/workflow-plan-versions
GET    /form-workflow-plan-versions/:id
PUT    /form-workflow-plan-versions/:id
POST   /form-workflow-plan-versions/:id/compile
POST   /form-workflow-plan-versions/:id/test
GET    /form-workflow-plan-versions/:id/dependencies
GET    /form-instances/:id/workflow-plan-resolution
PUT    /sign-requests/:id/pre-submit-assignments
```

Workflow Designer có thể dùng route hiện tại, ví dụ `/workflows/:id/configure?releaseId=...`, nhưng API condition phải mang release/plan context rõ ràng. Các endpoint dùng Workflow ACL/version contract hiện tại. `test` dùng sample data, không tạo resolution/Runtime/task/outbox. Endpoint assignment chỉ nhận Step thuộc resolved clone và backend revalidate policy. API cuối cần bám route convention hiện có sau Phase 0 impact map.

### 15.5. User form instance

```text
POST   /form-instances
GET    /form-instances/:id
PUT    /form-instances/:id/data
POST   /form-instances/:id/validate
POST   /form-instances/:id/preview
POST   /form-instances/:id/generate
GET    /form-instances/:id/generation-status
GET    /form-instances/:id/generation-runs
POST   /form-instances/:id/attachments
DELETE /form-instances/:id/attachments/:attachmentId
POST   /form-instances/:id/materialize
POST   /form-instances/:id/revisions
POST   /form-instances/:id/release-migrations
POST   /form-instances/:id/cancel
```

Mutation save/generate/materialize/revision phải dùng `expected_lock_version` và/hoặc idempotency key theo contract; existing Core submit giữ concurrency contract hiện tại. Tenant, owner, Document Type và Workflow binding lấy từ server context/database, không tin client.

### 15.6. ERP mapping và integration status

```text
POST   /integration-mapping-versions/:id/validate
POST   /integration-mapping-versions/:id/test-response-mapping
GET    /documents/:id/integration-status
GET    /documents/:id/external-references
POST   /integration-sync-records/:id/retry
POST   /integration-sync-records/:id/reconcile
```

Response của integration status trả step-level status và external references theo key. Endpoint test response mapping dùng sample sanitized payload, không gọi production Epicor nếu Admin chỉ test compiler.

### 15.7. Command idempotency

Các command sau bắt buộc idempotency key:

```text
generate
materialize
existing Core submit
create revision
publish release
save/compile Form Workflow Plan
resolve CONDITION + create linear Workflow clone
save pre-submit assignments
ERP create document
ERP upload attachment
ERP persist response references
```

---

## 16. Outbox và worker

### 16.1. Events mới

```text
DOCUMENT_GENERATION_REQUESTED
DOCUMENT_GENERATION_CLEANUP_REQUESTED
ERP_DOCUMENT_SYNC_REQUESTED
ERP_ATTACHMENT_UPLOAD_REQUESTED
ERP_RECONCILIATION_REQUESTED
REFERENCE_DATA_SYNC_REQUESTED
```

Plan evaluation, deterministic branch pruning, resolved Workflow clone, resolution evidence, audit và deduplicated outbox intent happen trong transaction materialization. Outbox không thực hiện resolution và không thay thế atomic clone/package creation.

### 16.2. Generation payload

```json
{
  "tenant_id": 1,
  "form_instance_id": 100,
  "generation_run_id": 20,
  "template_version_id": 12,
  "purpose": "OFFICIAL",
  "expected_canonical_data_hash": "...",
  "expected_template_hash": "...",
  "expected_converter_profile_hash": "..."
}
```

### 16.3. Worker change rule

Giữ nguyên:

- claim;
- stale lock reclaim;
- retry scheduling;
- attempt count;
- permanent/retryable failure;
- at-least-once semantics.

Nên refactor dispatch sang handler registry trước hoặc cùng phase generation, nhưng không thay đổi semantics của event cũ.

### 16.4. Reconciler và durable event draining

Reconciler định kỳ kiểm tra tối thiểu:

- generation run READY nhưng Form Instance chưa READY/materialized;
- Form Instance MATERIALIZED nhưng thiếu Document link;
- stale processing lease;
- outbox intent thiếu hoặc event đã claim nhưng business state chưa tiến;
- resolution đã ghi nhưng thiếu resolved Workflow clone hoặc draft package;
- Form Instance MATERIALIZED nhưng resolved-plan/data hash không khớp link đã pin;
- official artifact orphan quá TTL;
- completed/final Document chưa có ERP sync khi integration bật;
- Epicor step `UNKNOWN_COMMIT` hoặc thiếu required external reference.

Feature flag không được làm worker bỏ vĩnh viễn durable event. Khi tắt consumer mới, event giữ pending/paused có lý do và resume được khi bật lại; rollout/rollback phải có drain plan cho event đang chạy.

---

## 17. ERP integration

### 17.1. Trigger

Payment Request mặc định:

```text
ON_COMPLETED
```

Điều kiện:

- Runtime terminal success;
- signing đã hoàn tất nếu bắt buộc;
- Final PDF đã sẵn sàng;
- canonical structured data snapshot đã khóa;
- không gửi draft.

### 17.2. Outbound flow

```text
Document completed
→ enqueue ERP sync
→ resolve pinned mapping version
→ load canonical Form snapshot + matching Final Artifact
→ validate target contract
→ create ERP document idempotently
→ parse response bằng pinned response mapping
→ persist Epicor ID/PO/Số chứng từ ERP/external references
→ upload Final PDF
→ mark SYNCED
```

Không đánh dấu step create thành công trước khi các response reference bắt buộc được parse và persist atomically với kết quả step. Reference tùy chọn có thể thiếu nhưng phải ghi warning evidence.

ERP request mapping dùng canonical Form snapshot làm structured-data source of truth. Phase CONDITION không cho sửa structured data trong active Workflow.

### 17.3. Step-level status

Một sync record có nhiều step:

```text
CREATE_EXTERNAL_DOCUMENT
PERSIST_EXTERNAL_REFERENCES
UPLOAD_FINAL_PDF
FETCH_EXTERNAL_STATUS
```

Không dùng một status duy nhất để che mất trường hợp chứng từ đã tạo nhưng attachment thất bại.

### 17.4. Timeout after create

Timeout không đồng nghĩa create thất bại.

Worker phải:

1. query ERP bằng idempotency/external reference;
2. nếu tìm thấy, persist external ID và tiếp tục;
3. chỉ create lại khi chứng minh chưa tồn tại;
4. nếu không thể xác định, chuyển `RECONCILIATION_REQUIRED`.

Khi query reconciliation tìm thấy chứng từ, chạy lại cùng response mapping version để lấy và upsert Epicor ID/PO/Số chứng từ ERP; không yêu cầu operator nhập tay nếu ERP đã trả dữ liệu.

### 17.5. Master data ownership

| Data | Source of truth |
| --- | --- |
| Vendor | ERP |
| GL Account | ERP |
| Cost Center/Project | ERP |
| Currency/payment term | ERP |
| Request content | E-Office canonical Form snapshot |
| Approval/signing evidence | E-Office |
| Workflow status | E-Office Runtime V2 |
| Số chứng từ/posted/paid status | ERP |
| Final signed PDF | E-Office |

### 17.6. Epicor response mapping và external references

Ví dụ cấu hình minh họa; JSON path thực tế phải xác nhận bằng Epicor contract/sandbox:

```json
{
  "connector": "EPICOR",
  "response_contract_version": "v1",
  "references": [
    {
      "key": "EPICOR_ID",
      "source": "$.result.sysRowId",
      "required": true,
      "canonical_target": "external_document_id"
    },
    {
      "key": "PO_NUMBER",
      "source": "$.result.poNum",
      "required": false
    },
    {
      "key": "ERP_DOCUMENT_NUMBER",
      "source": "$.result.documentNumber",
      "required": false,
      "canonical_target": "external_document_number"
    }
  ]
}
```

Mục đích của thiết kế key/value thay vì thêm cột cho từng trường:

- Epicor module/API khác nhau có thể trả `SysRowID`, `PONum`, invoice number hoặc ID khác;
- business có thể cần dùng PO/ID đó cho API upload file, tra trạng thái, báo cáo hoặc mapping tiếp theo;
- mapping version giữ bằng chứng hồ sơ nào đã đọc response theo contract nào;
- thêm reference mới không cần sửa Core hoặc migration mỗi lần.

Reference đã lưu được đưa vào namespace chỉ đọc cho các integration step sau, ví dụ:

```json
{
  "step": "UPLOAD_FINAL_PDF",
  "request_mapping": {
    "parentId": { "from_external_reference": "EPICOR_ID" },
    "poNumber": { "from_external_reference": "PO_NUMBER" }
  }
}
```

Nếu reference được khai báo là input bắt buộc của step sau nhưng chưa tồn tại, worker không gọi Epicor; nó dừng ở `RECONCILIATION_REQUIRED` với error code có thể vận hành được.

Quy tắc:

1. `EPICOR_ID`, `PO_NUMBER`, `ERP_DOCUMENT_NUMBER` là tên chuẩn trong E-Office; UI Việt hóa nhãn, không đổi key lưu trữ.
2. Admin chọn source path từ sample/schema và đánh dấu required/optional/primary.
3. Compiler kiểm tra key trùng, path không hợp lệ, kiểu/độ dài và canonical target trùng.
4. Worker parse response bằng allowlist; không eval JavaScript.
5. Persist step result + external references + audit/outbox intent trong một DB transaction sau network call.
6. Raw response không ghi log. Nếu cần lưu để đối soát, lưu object mã hóa/redacted có retention và hash.
7. Nếu response 2xx nhưng thiếu required reference, step vào `RECONCILIATION_REQUIRED`, không create lại mù quáng.
8. Nếu Epicor trả reference khác giá trị đã lưu, không overwrite âm thầm; tạo mismatch evidence và yêu cầu reconciliation.
9. Connector có thể dùng reference đã lưu làm input cho step tiếp theo, ví dụ lấy `EPICOR_ID` để upload Final PDF hoặc `PO_NUMBER` để query status.

### 17.7. Trạng thái commit không xác định

Network timeout/connection reset sau request có thể xảy ra khi Epicor đã commit. Sync record phải phân biệt `RETRYABLE_FAILED` với `UNKNOWN_COMMIT`. Với `UNKNOWN_COMMIT`, worker ưu tiên lookup bằng idempotency key/external reference; chỉ create lại khi connector chứng minh không tồn tại.

---

## 18. Payment Request golden path

### 18.1. Form shape

```json
{
  "payment": {
    "payment_for": "SUPPLIER",
    "accounting_date": null,
    "expense_lines": [
      {
        "line_no": 1,
        "invoice_date": "2026-08-24",
        "invoice_reference": "1509",
        "description": "Chi phí nước",
        "expense_type_code": "ADM04_OTHER_EXPENSES",
        "expense_type_name": "ADM04_Other expenses",
        "currency": "VND",
        "amount": 4865000,
        "exchange_rate": 1,
        "payment_amount_vnd": 4865000
      }
    ],
    "advances": [],
    "total_advance": 0,
    "total_payment_vnd": 4865000,
    "difference_amount": -4865000
  }
}
```

### 18.2. System snapshot

Không yêu cầu User nhập:

- document number;
- created date;
- creator identity;
- creator department;
- approval history;
- signature status;
- Final PDF hash.

Các giá trị này lấy từ Core/system snapshot.

### 18.3. Accounting Date

Field có thể được Accounting bổ sung ở task được phân quyền. Đây là business rule chưa được xác nhận đầy đủ; không hard-code actor hoặc thời điểm cập nhật trước khi BA xác nhận.

### 18.4. Difference display

Canonical formula theo mẫu hiện tại:

```text
difference = total_advance - total_payment
```

UI nên hiển thị semantic label để tránh hiểu nhầm số âm, nhưng sign/formula phải được Finance xác nhận trước production.

---

## 19. Permissions

### Admin permissions mới

```text
form_definition:read
form_definition:create
form_definition:update_draft
form_definition:publish
document_template:read
document_template:create
document_template:publish
document_type_release:publish
form_workflow_plan:read
form_workflow_plan:manage
form_workflow_plan:test
form_workflow_plan_resolution:read
workflow_pre_submit_assignment:update
integration_mapping:manage
integration_reference:read_all
integration_operation:retry
integration_operation:reconcile
```

### User permissions

Form Instance create/view/edit phải kết hợp:

- tenant;
- Document Type create policy hiện tại;
- owner;
- revision status;
- release active status;
- current document ACL sau materialization.

Không authorize từ frontend state.

Phase này không cho sửa structured field tại Workflow task. Condition resolver chỉ đọc canonical Form snapshot đã khóa trước materialization. Pre-submit assignment chỉ chọn participant trong policy của Step đã resolve; task sau activation tiếp tục dùng assignment/delegation và Document ACL hiện tại.

External reference hiển thị cho User phải đồng thời thỏa Document ACL và classification của reference key trong mapping version. `integration_reference:read_all` chỉ dành cho Operator/Admin; không mặc định lộ mọi Epicor ID/custom reference cho người tạo hồ sơ.

---

## 20. Security

### 20.1. DOCX upload

DOCX là ZIP. Kiểm tra:

- size limit;
- entry count;
- total uncompressed size;
- compression ratio;
- path traversal;
- macro/OLE;
- external relationship;
- remote link/image;
- embedded executable;
- malformed XML;
- placeholder count/length;
- conversion timeout.

### 20.2. Conversion

- chạy trong worker/container riêng;
- no network hoặc allowlist;
- temp directory riêng theo job;
- CPU/memory/time limit;
- cleanup qua finally và sweeper;
- source hash verification;
- output PDF structural validation;
- read-back/hash trước publish.

### 20.3. Structured data

- request size/depth/array limit;
- prototype pollution protection;
- key allowlist từ compiled schema;
- redact sensitive values khỏi log/audit;
- optional field-level encryption để phase riêng;
- không log full data JSON mặc định.

### 20.4. Workflow Conditions

- JSON AST/operator allowlist; không eval code/string expression;
- giới hạn số row, độ sâu group và evaluation cost;
- tenant/schema/field dependency re-resolve ở backend khi publish;
- resolver chỉ đọc pinned compiled plan và canonical Form snapshot đã khóa;
- Runtime chỉ đọc resolved Workflow clone tuyến tính, không đọc Condition config/Form snapshot để route;
- evidence redact/mask theo field classification;
- test condition trong Admin là read-only, rate-limited và không có side effect;
- server từ chối condition result, selected branch, resolved blocks, next task, data hash hoặc assignee eligibility do client gửi lên.

### 20.5. ERP

- secret manager/encrypted credential store;
- TLS verification bắt buộc;
- outbound host allowlist;
- token/API key redaction;
- sanitized response logging;
- response mapping path/key allowlist và output length/type limit;
- raw Epicor response không ghi application log;
- operator action audit.

---

## 21. Audit events

```text
document_type.release_created
document_type.release_published
document_type.release_retired
form_definition.version_created
form_definition.version_published
document_template.version_uploaded
document_template.version_published
form_instance.created
form_instance.saved
form_instance.validated
form_instance.revision_created
document.generation_requested
document.generation_completed
document.generation_failed
document.materialized_from_form
form_workflow_plan.created
form_workflow_plan.compiled
form_workflow_plan.resolved
form_workflow_plan.resolution_failed
workflow.pre_submit_assignments_updated
erp.sync_requested
erp.external_document_created
erp.external_references_persisted
erp.external_reference_mismatch
erp.final_pdf_uploaded
erp.sync_failed
erp.reconciliation_required
erp.reconciled
```

Audit metadata dùng IDs, versions, reference keys và hash; không mặc định lưu full sensitive payload hoặc secret reference value. Khi giá trị không nhạy cảm cần hiển thị, áp dụng field classification/masking policy.

---

## 22. Notifications và Webhook

### Notifications

- generation failed;
- revision available after return;
- ERP sync failed cần operator;
- ERP reconciliation required;
- số chứng từ ERP/PO/Epicor ID đã được nhận nếu business cần.

### Webhook events mới

```text
form.instance_created
document.generated
document.generation_failed
form_workflow_plan.resolved
form_workflow_plan.resolution_failed
erp.sync_completed
erp.sync_failed
erp.references_updated
```

Event mới dùng outbox, idempotent delivery và tenant scope hiện tại.

---

## 23. Migration strategy

### Nguyên tắc

- additive tables trước;
- không sửa migration đã applied;
- nullable/backfill/validate/constraint theo phase;
- composite tenant-aware keys;
- production-like PostgreSQL rehearsal;
- rollback bằng disable feature flag, không xóa data mới;
- không backfill hồ sơ upload cũ thành structured form giả.

### Existing data

- Document Type cũ không có configuration extension: behavior mặc định là `UPLOAD_ONLY`.
- Không bắt buộc tạo release cho tất cả Document Type ngay migration.
- Admin chỉ tạo release khi bật Dynamic Form.
- Upload/signing flow cũ không được đổi route hoặc payload bắt buộc.
- Base Workflow và Runtime tiếp tục chạy nguyên trạng; không migrate sang graph hay engine mới.
- CONDITION tồn tại trong Form Workflow Plan extension, không thêm block type/cột branch vào Workflow Runtime tables.
- Runtime instance đang chạy trước cutover không bị sửa. Plan mới chỉ áp dụng cho hồ sơ Form materialize sau khi release được publish hợp lệ.

---

## 24. Feature flags

```text
DYNAMIC_FORMS_ENABLED
DOCX_TEMPLATE_ENABLED
FORM_WORKFLOW_CONDITIONS_ENABLED
ERP_INTEGRATION_ENABLED
```

Khuyến nghị thêm tenant-scoped capability setting để rollout từng tenant.

`FORM_WORKFLOW_CONDITIONS_ENABLED` chỉ được bật sau khi toàn bộ Phase 3 và regression gate hoàn tất.

Khi flag tắt:

- route/UI mới ẩn;
- upload/sign request cũ hoạt động;
- base Workflow, hồ sơ Upload và Runtime instance cũ tiếp tục behavior hiện tại; hồ sơ Form mới chỉ resolve Condition khi plan đã compile/publish hợp lệ;
- worker không xử lý business action mới khi capability tắt nhưng durable event phải ở trạng thái pending/paused có thể resume, không bị acknowledge rồi mất;
- rollout/rollback có drain plan cho job đang PROCESSING và UNKNOWN_COMMIT;
- dữ liệu đã tạo vẫn đọc được cho operator/admin theo policy.

---

## 25. Test matrix

### 25.1. Release/schema

- một current release;
- không có nhiều default form/template variant hoặc selection policy;
- publish atomic;
- dependency manifest/release hash deterministic;
- published immutable;
- clone release;
- cross-tenant denied;
- invalid dependency blocks publish;
- delete/rename used field blocked;
- archived/retired release không dùng cho hồ sơ mới;
- old instance vẫn đọc đúng old schema.

### 25.2. Form renderer

- mọi field type;
- required/min/max/regex;
- nested object;
- repeating table min/max rows;
- conditional show/hide;
- computed dependency order;
- circular formula rejected;
- decimal/rounding;
- Vietnamese Unicode;
- mobile layout/accessibility;
- save/resume draft.
- optimistic lock conflict không ghi đè dữ liệu mới hơn;
- backend recalculates computed và canonicalizes bốn data zones;

### 25.3. Template-first

- parse scalar;
- parse table marker;
- unknown placeholder;
- duplicate placeholder;
- malformed marker;
- default TEXT/NEEDS_REVIEW;
- no auto-publish;
- system-only template.

### 25.4. Generation

- same hash idempotent;
- preview và official có key/artifact riêng;
- preview không materialize;
- data changed while processing → superseded;
- worker crash/reclaim;
- conversion timeout;
- corrupt output rejected;
- output hash/read-back;
- MIME/magic/page count/converter profile verification;
- no Document on generation failure;
- one Document on repeated materialize;
- materialization transaction rollback không để DB partial state;
- source PDF giữ version 0; không tạo `document_versions` v1 trước ký;
- materialization chỉ tạo draft sign package, Runtime chưa activate;
- release không có plan clone base Workflow; release có plan resolve thành clone tuyến tính;
- existing submit activate Runtime đúng một lần;
- temp/orphan cleanup.

### 25.5. Form Workflow Plan CONDITION

Builder/compiler:

- nhiều condition row trong một group;
- group `AND`/`OR`, nested group và giới hạn độ sâu;
- left operand là field hợp lệ trong pinned Form Schema;
- right operand là constant đúng type hoặc field tương thích;
- operator đúng theo Text/Number/Money/Date/Boolean/Choice/Reference/Repeating rows;
- null/empty/error semantics rõ ràng;
- unknown/renamed field, invalid operator/type và cross-tenant dependency bị chặn;
- deterministic condition/dependency hash;
- nested CONDITION trong `If no` biểu diễn ELSE-IF;
- published plan không đổi hồi tố hồ sơ đã materialize/submit;
- mọi đường resolve compile ra ordered Block/Step hợp lệ;
- mọi đường resolve giữ completion policy khả thi sau pruning;
- `LOCKED`/`SELECT_BEFORE_SUBMIT` và allowlist assignee được validate.

Resolution/materialization:

- TRUE chỉ giữ `IF_YES`, FALSE chỉ giữ `IF_NO`; nhánh không chọn không xuất hiện trong clone;
- nested Condition/ELSE-IF resolve deterministic;
- output là Workflow clone tuyến tính dùng Step/Block/Parallel và ALL/ANY/MINIMUM_N hiện tại;
- evaluate + prune + create clone/package + evidence + audit/outbox là atomic;
- duplicate materialize/retry không tạo resolution/clone/audit trùng;
- resolution chỉ đọc pinned compiled plan và canonical Form snapshot đã khóa;
- client-supplied Workflow ID, condition result, selected branch, resolved blocks hoặc data hash bị từ chối;
- chỉ Step đã resolve với `SELECT_BEFORE_SUBMIT` mới cho chọn assignee;
- assignee sai tenant/inactive/ngoài department-role scope/sai min-max bị từ chối;
- sensitive evidence được redact/mask;
- submit phát hiện canonical/plan/resolved-plan hash thay đổi và từ chối;
- Runtime snapshot/activate resolved clone đúng một lần;
- Runtime schema không có Condition/branch/join column;
- base Workflow, hồ sơ Upload và in-flight Runtime cũ giữ nguyên behavior.

### 25.6. Revision

- returned old instance immutable;
- copy data into new revision;
- correct root/supersedes links;
- old release retained;
- new PDF and Document revision;
- attachments copy policy;
- old workflow history preserved.

### 25.7. Core regression

- upload PDF cũ;
- document upload purpose filtering;
- sign request create/edit;
- sequential workflow;
- parallel block;
- ALL/ANY/MINIMUM_N;
- approval-only;
- electronic signing;
- USB Token signing;
- external signing;
- final artifact immutable;
- document revision cũ;
- archive;
- ACL/permission;
- webhook/notification/outbox cũ.

### 25.8. ERP

- mapping scalar/array;
- missing target required;
- 400 permanent;
- 401/403 operator action;
- 429/5xx retry;
- timeout after create;
- duplicate event;
- external number persistence;
- Epicor ID persistence;
- PO number persistence;
- nhiều external reference trong cùng response;
- required reference missing sau 2xx → reconciliation required;
- optional reference missing → warning nhưng không create trùng;
- response path/type/length validation;
- reference value mismatch không overwrite âm thầm;
- saved Epicor ID/PO dùng được cho upload/status step sau;
- PDF upload retry;
- stale processing lease;
- local/ERP mismatch;
- reference pagination/deactivate;
- cross-tenant denied;
- Document ACL/reference classification masking;
- `UNKNOWN_COMMIT` lookup trước khi retry create;

---

## 26. Metrics và alert

```text
form_draft_count
form_validation_failure_count
generation_count/latency/failure
generation_queue_age
conversion_timeout_count
superseded_generation_count
document_materialization_failure
form_workflow_plan_condition_evaluation_count/latency/error
form_workflow_plan_condition_result_true_false
form_workflow_plan_resolution_count/latency/failure
form_workflow_plan_resolution_duplicate_prevented_count
form_workflow_plan_hash_mismatch_count
pre_submit_assignment_validation_failure_count
erp_sync_count/latency/failure
erp_reconciliation_required_count/age
erp_unknown_commit_count/age
erp_required_reference_missing_count
erp_external_reference_mismatch_count
reference_cache_age
completed_document_without_erp_sync
external_document_created_without_pdf
```

---

## 27. Rollout phases

Thứ tự dưới đây là dependency gate, không chỉ là lịch ưu tiên:

```text
Phase 0: chốt contract trên code hiện tại
→ Phase 1A: nâng cấp Document Type + Release foundation
→ Phase 1B: tạo stable Form Schema field catalog
→ Phase 1C: nhập/lưu/khóa canonical Form data
→ Phase 2: DOCX Template + verified PDF + materialization
→ Phase 3: Form Workflow Plan CONDITION + pre-submit assignment
→ Phase 4–5: ERP
```

Phase sau không được tự tạo schema/contract tạm để bỏ qua dependency của phase trước.

### Phase 0 - Impact map và contract

Deliverables:

- codebase impact map;
- final naming;
- Prisma ERD proposal;
- API contract;
- state transition table;
- tenant/security review;
- feature flag plan;
- durable-event drain/reconciler plan;
- exact materialization transaction boundary và reusable transaction-aware primitive plan;
- xác nhận semantics source PDF version 0/first signed `document_versions` version 1;
- impact map chứng minh không thêm block/branch/join semantics vào Workflow Runtime V2;
- ADR gọn cho typed Form Workflow Plan AST, aggregate publish, materialization-time resolution, resolved linear clone và backward compatibility;
- dependency gate Document Type → Release → Form Schema/Template/base Workflow → optional Condition Plan → publish;
- pre-submit assignment policy contract;
- Epicor request/response mapping và external-reference contract;
- regression test inventory.

Không code UI trong phase này.

### Phase 1A - Data foundation

- additive migration;
- Document Type configuration + aggregate Release repositories/services;
- identity/version foundation cho schema, template và plan dependency;
- dependency gate/creation mode/default `UPLOAD_ONLY` backward compatibility;
- form instance/revision persistence foundation;
- revision relation;
- audit;
- unit/PostgreSQL tests.

### Phase 1B - Admin Form Builder

- configuration studio;
- field/section/repeating rows;
- validation/computed rule builder;
- schema compile;
- preview;
- lưu/compile draft schema và preview Form Runtime;
- chưa activate `FORM_ONLY`/`UPLOAD_OR_FORM` current release trước khi Phase 2 có template + official generation.

### Phase 1C - User Form Runtime

- create/save/resume;
- validation/computation;
- attachments;
- revision copy;
- responsive/accessibility;
- no Core workflow change.

### Phase 2 - DOCX/PDF

- template upload/security;
- placeholder parser;
- Form-first binding;
- Template-first form draft;
- generation worker;
- preview/official PDF;
- materialize Document qua `materializeGeneratedDocument()` và transaction-aware primitives;
- permanent clone/package seam nhận base Workflow trong Phase 2 và resolved Workflow output khi Phase 3 bật; không tạo implementation tạm khác schema;
- draft sign package trước, existing submit activate Runtime sau;
- reconciler/orphan cleanup.

### Phase 3 - Power Automate-style Form Workflow Plan CONDITION

Đây là scope production hoàn chỉnh nhưng giới hạn: bổ sung Condition vào trải nghiệm Workflow Designer cho hồ sơ Form và resolve trước Runtime. `FORM_WORKFLOW_CONDITIONS_ENABLED` giữ OFF cho production cho đến khi toàn bộ danh sách và regression gate hoàn tất.

- xác minh model/builder/clone boundary hiện tại và chứng minh Runtime V2 giữ nguyên ordered execution;
- thêm Form Workflow Plan Version gắn Document Type + Form Schema + base Workflow và được Release pin khi có Condition;
- dùng lại Workflow Designer/page/component hiện tại; chỉ hiện `+ Condition` khi có release/schema context;
- thêm action `CONDITION` với hai vùng `IF_YES`/`IF_NO` trong plan definition, không thêm Runtime block type;
- builder cho nhiều row, nested group `AND`/`OR`, typed operator và constant/compatible-field operand;
- compiler tạo typed AST, dependency manifest, deterministic plan hash và kiểm tra mọi đường resolve;
- resolver evaluate trên canonical Form snapshot tại materialization, prune nhánh và flatten thành Workflow tuyến tính;
- tạo/persist resolved clone, evidence, resolved-plan hash, draft package, audit/outbox atomic/idempotent;
- thêm `LOCKED`/`SELECT_BEFORE_SUBMIT`, allowed scope và backend validation trước snapshot;
- submit chỉ validate hash/assignment/package rồi activate Runtime V2 bằng contract hiện tại;
- Admin test condition không có side effect và evidence được mask theo classification;
- backward compatibility: base Workflow, upload flow và in-flight runtime cũ không đổi;
- failure injection, concurrency, security, metrics, diagnostics, runbook và full Core regression;
- không còn correctness TODO hoặc implementation tạm phải viết lại.

### Phase 4 - ERP foundation

- connection/credential reference;
- mapping versions;
- response mapping compiler;
- external reference store (`EPICOR_ID`, `PO_NUMBER`, `ERP_DOCUMENT_NUMBER`, custom);
- reference cache;
- sync/step records;
- generic REST mock connector;
- operator monitor/reconciliation.

### Phase 5 - First ERP connector

Một golden path:

```text
Payment Request completed
→ Epicor tạo chứng từ
→ parse/lưu Epicor ID, PO và Số chứng từ ERP
→ upload Final PDF
→ hiển thị Epicor status/references
```

---

## 28. Definition of Done

Một phase chỉ hoàn tất khi:

- migration và rollback/disable strategy được review;
- tenant scoping đầy đủ;
- API validation backend đầy đủ;
- audit/outbox boundary đúng;
- unit/integration tests pass;
- relevant frontend lint/typecheck/Playwright pass;
- Core regression pass;
- docs business/architecture cập nhật;
- không còn TODO làm thay đổi correctness;
- không có schema/engine tạm sẽ phải migrate hoặc viết lại ở phase kế tiếp;
- mọi failure state có retry/reconcile/operator path;
- evidence before/after được lưu;
- không commit/push/deploy nếu User chưa cho phép.

Riêng Workflow CONDITION chỉ được bật production sau khi toàn bộ Phase 3 và acceptance matrix pass.

---

## 29. Hướng dẫn bắt buộc cho AI phát triển

Trước mỗi task/phase:

1. Kiểm tra repo, branch, HEAD, working tree, `origin/main`, divergence và conflict.
2. Nếu có commit mới hoặc divergence, dừng và báo trước khi tiếp tục.
3. Đọc `AGENTS.md` root và file `AGENTS.md` gần module thay đổi.
4. Nếu đổi frontend, đọc và tuân thủ `frontend/AGENTS.md` cùng `docs/ux/e-office-ui-design-system.md`; không tạo visual pattern mới khi chưa được duyệt.
5. Đọc Prisma schema, migration policy và test hiện có.
6. Tạo impact map cho API/UI/schema/runtime/storage/outbox/tests.
7. Phân loại business facts thành Confirmed/Inferred/Unknown.
8. Hỏi lại blocking unknown; không tự invent rule về tiền, approval, signing, quyền hoặc ERP.
9. Chỉ triển khai đúng một phase/checkpoint.
10. Không sửa unrelated user changes.
11. Không commit/push/deploy khi chưa được yêu cầu rõ.

AI phải giải thích trước khi code theo chuỗi: `business goal → invariant cần giữ → code hiện tại đang làm gì → additive seam → tests chứng minh`. Không được đưa một pattern “production-grade” vào chỉ vì pattern đó hay nếu nó làm đổi quyết định nghiệp vụ.

Các điều cấm trong scope này:

- không mở rộng thành nhiều form/template variant cho một Document Type;
- không thêm release selection policy;
- không thay Workflow Condition bằng rule chọn/chuyển nguyên Workflow;
- không mở rộng CONDITION thành BPMN, exclusive/inclusive gateway, generic token engine hoặc arbitrary graph;
- không thêm Condition/branch/join column hoặc state vào Runtime V2;
- không eval JavaScript/string expression hoặc đọc Form Instance sống; resolver chỉ đọc canonical snapshot đã khóa;
- không thêm task field permission/editing, Workflow-time data revision hoặc PDF regeneration vào Phase 3;
- không tin condition result, selected branch, resolved blocks hoặc assignee eligibility từ client;
- không activate Runtime trong materialization;
- không tạo `document_versions` version 1 cho source PDF;
- không tin Workflow ID, tenant ID hoặc computed field từ browser;
- không hard-code một cột cho mỗi loại ID Epicor trả về;
- không coi HTTP 2xx là hoàn tất nếu thiếu required Epicor reference;
- không retry create Epicor khi trạng thái commit chưa xác định.

### Protected Core guard

Nếu task đụng một trong 13 Core, AI phải nêu:

- lý do không thể làm additive bên ngoài;
- file và behavior bị ảnh hưởng;
- regression matrix;
- migration/compatibility plan;
- phương án ít xâm lấn hơn;
- chờ xác nhận trước thay đổi lớn ngoài phạm vi đã duyệt.

Revision 5 chỉ duyệt extension Form Workflow Plan dùng chung Workflow Designer và resolve thành Workflow clone tuyến tính theo mục 14/Phase 3. Không được thêm block `CONDITION` hoặc branch/join engine vào Runtime V2. AI phải giữ nguyên Workflow semantics, signing/final-artifact invariants và chứng minh backward compatibility bằng regression tests.

---

## 30. Prompt triển khai Phase 0

```text
Hãy triển khai Phase 0 cho tính năng Dynamic Form + DOCX Template trong repo dinhvansh/e-office-demo.

Nguồn yêu cầu: docs/architecture/e-office-dynamic-form-docx-erp-development-spec.md.

Yêu cầu bắt buộc:
1. Trước tiên kiểm tra branch, HEAD, working tree, origin/main và divergence. Nếu có commit mới/conflict/divergence thì báo và dừng.
2. Đọc toàn bộ AGENTS.md liên quan, Prisma schema, migration policy, Workflow Runtime V2, Document lifecycle, outbox worker và các regression tests.
3. Không sửa code production trong Phase 0.
4. Tạo impact map chi tiết cho backend, frontend, Prisma, migrations, storage, worker, permissions, audit và tests.
5. Đề xuất Prisma models additive, tenant-aware constraints và state transitions.
6. Xác định chính xác service/API hiện tại liên quan materialization. Code review baseline cho thấy createDocument(), numbering, ACL, attachment, audit/outbox và prepareDraftPackage() chưa cùng một transaction; hãy xác minh lại bằng file/line/tests, rồi đề xuất primitive nhận Prisma.TransactionClient và wrapper backward-compatible.
7. Xác định các vị trí code đang giả định documents.file_path luôn có giá trị; không đổi field này trong Phase 0.
8. Thiết kế idempotency cho generate, materialize, submit và revision.
9. Thiết kế release publish atomic.
10. Xác minh signing contract: source PDF là version/revision 0 và first signed artifact mới là document_versions version 1. Không đề xuất tạo version 1 khi materialize.
11. Tách materialize khỏi submit: materialize dùng base Workflow nếu không có plan hoặc evaluate/resolve pinned Form Workflow Plan nếu có, sau đó tạo linear Workflow clone + draft sign package; existing submit chỉ revalidate và activate Runtime.
12. Thiết kế canonical snapshot bốn vùng, lock_version, attachment staging, preview/official generation key, converter profile hash và reconciler.
13. Thiết kế Epicor response mapping/version và external reference store cho Epicor ID, PO, Số chứng từ ERP và custom keys; chưa hard-code JSON path khi chưa có contract.
14. Thiết kế Form Workflow Plan `CONDITION` trong Workflow Designer hiện tại: nhiều row/nested group AND/OR, typed operator, constant/compatible-field operand và `IF_YES`/`IF_NO`; persistence nằm ngoài Runtime tables.
15. Thiết kế compiler/resolver để mọi kết quả được flatten thành ordered Block/Step, tái sử dụng Step/Block/Parallel và ALL/ANY/MINIMUM_N hiện tại; không thiết kế gateway/token engine hoặc task field editing.
16. Thiết kế transaction materialization gồm evaluate + prune + resolved linear clone + draft package + evidence + audit/outbox atomic/idempotent trên canonical Form snapshot đã khóa.
17. Thiết kế `LOCKED`/`SELECT_BEFORE_SUBMIT` và allowed assignee scope; phân biệt rõ với reassignment sau Runtime.
18. Chứng minh backward compatibility với base Workflow/upload flow/Runtime V2, signing và final artifact semantics.
19. Không đề xuất rule dùng Form field để chọn/chuyển nguyên Workflow như thay thế cho internal condition.
20. Trả về findings theo severity, file impact map, proposed schema, API contract, transaction boundaries, plan/resolution state model, test plan, rollout/rollback và blocking questions.
21. Cập nhật tài liệu dự án nhưng không commit/push nếu chưa được yêu cầu.
```

---

## 31. Prompt triển khai từng phase sau

```text
Hãy triển khai đúng Phase <PHASE_ID> trong e-office-dynamic-form-docx-erp-development-spec.md.

Trước khi sửa:
- kiểm tra Git/repo và báo divergence;
- đọc AGENTS.md và tài liệu business/architecture;
- nếu đổi frontend, đọc `frontend/AGENTS.md` và `docs/ux/e-office-ui-design-system.md`, xác định page/component tương tự trước khi thiết kế;
- kiểm tra kết quả/checkpoint phase trước;
- nêu impact map và acceptance tests của phase này;
- hỏi blocking business unknown.

Trong khi sửa:
- chỉ thay đổi additive;
- tenant scope mọi query/write;
- chỉ Phase 3 được thêm Form Workflow Plan `CONDITION` đúng contract mục 14; không thêm Runtime block/branch/join semantics;
- không dùng implementation tạm sẽ phải rewrite ở checkpoint sau;
- Form Workflow Plan resolver chỉ đọc compiled plan + canonical Form snapshot đã khóa;
- condition resolution + linear clone/package + evidence + audit/outbox phải atomic;
- business state + audit + deduplicated outbox intent phải atomic;
- network/conversion/ERP chạy ngoài DB transaction;
- materialization không activate Runtime và không tạo document_versions v1;
- Epicor response được parse theo pinned mapping version và persist external references atomically với step result;
- UNKNOWN_COMMIT phải reconcile trước retry create;
- giữ upload PDF flow backward-compatible;
- giữ unrelated changes của User.

Sau khi sửa:
- chạy narrow tests trước;
- chạy PostgreSQL integration tests nếu đổi persistence;
- chạy lint/typecheck/Playwright liên quan nếu đổi frontend;
- chạy Core regression matrix;
- báo file thay đổi, migration, tests, known risks và rollback/feature flag;
- không commit/push/deploy nếu chưa được yêu cầu.
```

---

## 32. Các câu hỏi nghiệp vụ còn mở

Không được hard-code trước khi xác nhận:

1. Accounting Date do actor nào nhập và ở bước nào?
2. Công thức chênh lệch và cách hiển thị số âm được Finance xác nhận thế nào?
3. Payment Request có thể chứa nhiều invoice với nhiều accounting lines hay một dòng tương ứng một invoice/expense?
4. Attachment nào được copy tự động khi tạo revision?
5. Workflow returned/rejected semantics cụ thể đang dùng trạng thái nào cho phép revision?
6. User có được cancel Form draft không và retention bao lâu?
7. Draft đang dùng release retired có được submit tiếp hay phải migrate?
8. SLA preview/official generation?
9. Epicor API/module đầu tiên, sandbox, idempotency/lookup capability và response sample/schema là gì?
10. Ai có quyền retry/reconcile ERP, có maker-checker không?
11. Trong Epicor response đầu tiên, reference nào bắt buộc để coi sync thành công: Epicor ID, PO, Số chứng từ ERP hay tổ hợp nào?
12. Epicor ID/PO nào cần hiển thị cho User, loại nào chỉ Operator/Admin được xem?
13. User/Approver được xem kết quả CONDITION/evidence tới mức nào, hay chỉ thấy task được giao?
14. Các ngưỡng và approver thật của Payment Request Workflow Condition là gì? Mọi số tiền trong ví dụ mục 14 chỉ là fixture kỹ thuật.

Các câu hỏi này phải được cập nhật vào `docs/business/` khi được xác nhận.

---

## 33. Kết luận kiến trúc

Giải pháp không thay E-Office Core bằng một hệ thống form mới. Nó bổ sung một intake/generation layer phía trước và integration layer phía sau:

```text
Dynamic Form / DOCX Template
→ Verified generated PDF
→ Nếu có Condition: resolve Form Workflow Plan thành Workflow tuyến tính
→ Existing Document Core
→ Existing Workflow Runtime V2 không đổi
→ Existing Signing/Final Artifact
→ ERP Integration
```

Thiết kế thành công khi:

- business có thể thay đổi Form/Template và CONDITION config theo immutable version/snapshot;
- hồ sơ cũ không thay đổi hồi tố;
- upload PDF cũ vẫn hoạt động;
- Condition được resolve trước Runtime; Runtime chỉ chạy resolved linear Workflow bằng behavior hiện tại và signing/final artifact invariants không bị phá;
- condition route bên trong cùng Workflow, không bị đánh tráo thành chọn Workflow khác;
- nhiều row/group AND/OR tạo đúng hai nhánh `If yes`/`If no`; ELSE-IF dùng nested CONDITION trong `If no`, sau đó resolver flatten thành một tuyến;
- ERP dùng structured data và nhận Final PDF;
- Epicor ID, PO, Số chứng từ ERP và reference tương lai được lưu/mapping theo version, không hard-code theo một response;
- retry không tạo Document, Workflow hoặc chứng từ ERP trùng.
