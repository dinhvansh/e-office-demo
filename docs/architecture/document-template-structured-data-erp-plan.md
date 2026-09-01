# Kế hoạch Document Template, Structured Data và tích hợp ERP

## 1. Mục tiêu tài liệu

Tài liệu này dùng để thảo luận kiến trúc cho khả năng tạo văn bản từ template có placeholder, lưu dữ liệu nghiệp vụ có cấu trúc và đồng bộ dữ liệu sang hệ thống bên ngoài như ERP.

Mục tiêu dài hạn là chuyển E-Office từ mô hình chủ yếu nhận PDF đã soạn sẵn thành nền tảng có thể:

- quản lý template văn bản theo tenant;
- tạo form nhập liệu từ schema;
- sinh DOCX/PDF từ dữ liệu có cấu trúc;
- đưa văn bản đã sinh vào workflow phê duyệt/ký hiện tại;
- đồng bộ dữ liệu nghiệp vụ và PDF hoàn tất sang ERP;
- nhận danh mục và trạng thái nghiệp vụ từ ERP;
- retry và reconciliation an toàn khi hệ thống bên ngoài lỗi.

Use case tham chiếu đầu tiên là `PAYMENT_REQUEST` — Phiếu đề nghị thanh toán.

## 2. Phân biệt các khái niệm

### 2.1. Document template

Là file mẫu DOCX hoặc PDF form dùng để trình bày văn bản.

Ví dụ DOCX:

```text
PHIẾU ĐỀ NGHỊ THANH TOÁN

Nhà cung cấp: {{payment.vendor_name}}
Mã NCC: {{payment.vendor_code}}
Số hóa đơn: {{payment.invoice_number}}
Ngày hóa đơn: {{payment.invoice_date}}
Số tiền: {{payment.total_amount}}
Loại tiền: {{payment.currency}}
```

### 2.2. Structured data

Là dữ liệu nghiệp vụ canonical, được lưu độc lập với DOCX/PDF.

```json
{
  "payment": {
    "vendor_code": "NCC-00125",
    "vendor_name": "Công ty ABC",
    "invoice_number": "INV-2026-0088",
    "invoice_date": "2026-08-20",
    "due_date": "2026-09-20",
    "currency": "VND",
    "total_amount": 125000000,
    "cost_center": "CC-HCM-01",
    "description": "Thanh toán dịch vụ tháng 8"
  }
}
```

### 2.3. Generated document

Là DOCX/PDF được sinh từ:

```text
Template version + Data snapshot + Generation engine
```

### 2.4. Integration mapping

Là cấu hình chuyển structured data của E-Office sang contract của ERP.

```text
payment.vendor_code  → BusinessPartner
payment.invoice_no   → ReferenceDocument
payment.total_amount → GrossAmount
```

## 3. Nguyên tắc kiến trúc

### 3.1. JSON/schema là nguồn sự thật

DOCX và PDF chỉ là output trình bày. Không đọc ngược PDF để lấy dữ liệu gửi ERP.

```text
Structured data
    ├── Generate DOCX
    ├── Generate PDF
    ├── Workflow approval/signing
    ├── Reporting/search
    └── ERP integration
```

Không dùng kiến trúc:

```text
PDF → OCR/text extraction → ERP
```

### 3.2. Placeholder có key ổn định

Nhãn có thể đổi, key không được đổi tùy tiện.

```json
{
  "key": "payment.vendor_code",
  "label": "Mã nhà cung cấp",
  "type": "reference",
  "semantic_type": "ERP_VENDOR_CODE",
  "required": true
}
```

Admin có thể đổi label thành `Mã NCC`, nhưng mapping vẫn dùng `payment.vendor_code`.

### 3.3. Template và schema phải có version

Văn bản đã tạo không được tự thay đổi khi template được sửa.

```text
Template v1 → Document A
Template đổi thành v2
Document A vẫn thuộc v1
Document B tạo sau đó dùng v2
```

### 3.4. Snapshot khi submit workflow

Khi submit:

- khóa structured data snapshot;
- khóa template version;
- lưu output hash;
- không đọc lại template sống;
- muốn sửa phải tạo revision mới.

### 3.5. ERP không nằm trong transaction workflow

Hoàn tất phê duyệt/ký phải commit độc lập với việc ERP có đang hoạt động hay không.

```text
Workflow commit
    ↓
Outbox event
    ↓
Integration worker
    ↓
ERP
```

## 4. Hiện trạng hệ thống

Hệ thống hiện có:

- `documents`, `document_types`, `document_versions`;
- upload PDF để tạo tài liệu/sign request;
- Workflow Runtime V2 và task snapshot;
- ký điện tử, USB Token và external signing;
- immutable final artifact;
- outbox worker, webhook, retry và audit foundation;
- document revision và lifecycle;
- tenant settings và document-type policy.

Hệ thống chưa có:

- kho document template;
- template versioning;
- placeholder parser;
- structured document schema;
- form động từ schema;
- DOCX merge engine;
- DOCX-to-PDF worker;
- integration mapping theo ERP;
- integration delivery/reconciliation record;
- cache danh mục ERP.

Hiện UI chủ yếu yêu cầu tải PDF lên trước khi bắt đầu workflow. Document template nên được thêm như một nguồn tạo tài liệu mới, không thay thế upload thủ công.

## 5. Các loại template

### 5.1. DOCX template — hướng chính

Phù hợp:

- hợp đồng;
- quyết định;
- tờ trình;
- phiếu đề nghị thanh toán;
- báo giá;
- biên bản có nội dung dài hoặc bảng động.

Ưu điểm:

- Word tự xuống dòng và phân trang;
- hỗ trợ bảng, header, footer;
- người dùng doanh nghiệp quen thuộc;
- dễ quản lý mẫu ngoài hệ thống.

### 5.2. PDF fixed form — hướng phụ

Phù hợp biểu mẫu có layout cố định:

- đơn;
- phiếu;
- biểu mẫu nhà nước;
- form không có nội dung dãn động.

Ưu điểm là có thể tận dụng field editor hiện tại để đặt vùng dữ liệu theo tọa độ.

### 5.3. Web template editor — phase sau

Không nên làm trong MVP vì khó đảm bảo output PDF giống editor, đặc biệt với bảng, pagination, header và footer.

## 6. Template syntax đề xuất

### 6.1. Scalar placeholder

```text
{{payment.vendor_name}}
{{payment.invoice_number}}
{{payment.total_amount}}
```

### 6.2. System placeholder

```text
{{system.current_date}}
{{tenant.name}}
{{creator.full_name}}
{{creator.department_name}}
{{document.number}}
{{document.type_name}}
```

### 6.3. Repeating table

Payment request cần nhiều dòng hạch toán, vì vậy MVP nên hỗ trợ bảng lặp một cấp.

```text
{{#payment.lines}}
{{description}} | {{gl_account}} | {{cost_center}} | {{net_amount}} | {{tax_amount}}
{{/payment.lines}}
```

Structured data:

```json
{
  "payment": {
    "lines": [
      {
        "description": "Dịch vụ A",
        "gl_account": "642100",
        "cost_center": "CC01",
        "net_amount": 80000000,
        "tax_amount": 8000000
      },
      {
        "description": "Dịch vụ B",
        "gl_account": "642200",
        "cost_center": "CC02",
        "net_amount": 37000000,
        "tax_amount": 0
      }
    ]
  }
}
```

### 6.4. Conditional

MVP có thể hỗ trợ điều kiện boolean đơn giản:

```text
{{#payment.has_advance}}
Số tiền đã tạm ứng: {{payment.advance_amount}}
{{/payment.has_advance}}
```

Không hỗ trợ JavaScript hoặc expression tùy ý.

## 7. Schema form động

Ví dụ schema cho payment request:

```json
{
  "schema_code": "PAYMENT_REQUEST",
  "version": 1,
  "fields": [
    {
      "key": "payment.vendor_code",
      "label": "Nhà cung cấp",
      "type": "reference",
      "reference_source": "ERP_VENDOR",
      "required": true
    },
    {
      "key": "payment.invoice_number",
      "label": "Số hóa đơn",
      "type": "string",
      "required": true,
      "max_length": 100
    },
    {
      "key": "payment.invoice_date",
      "label": "Ngày hóa đơn",
      "type": "date",
      "required": true
    },
    {
      "key": "payment.currency",
      "label": "Loại tiền",
      "type": "reference",
      "reference_source": "ERP_CURRENCY",
      "required": true
    },
    {
      "key": "payment.lines",
      "label": "Chi tiết hạch toán",
      "type": "array",
      "required": true,
      "min_items": 1,
      "item_schema": {
        "fields": [
          { "key": "description", "type": "string", "required": true },
          { "key": "gl_account", "type": "reference", "reference_source": "ERP_GL_ACCOUNT", "required": true },
          { "key": "cost_center", "type": "reference", "reference_source": "ERP_COST_CENTER", "required": true },
          { "key": "net_amount", "type": "money", "required": true },
          { "key": "tax_amount", "type": "money", "required": false }
        ]
      }
    }
  ],
  "computed_fields": [
    {
      "key": "payment.total_amount",
      "operation": "SUM",
      "source": "payment.lines[].net_amount,payment.lines[].tax_amount"
    }
  ]
}
```

Computed field chỉ dùng operation allowlist. Không chạy code do admin cung cấp.

## 8. Data model đề xuất

### 8.1. `document_templates`

```text
id
tenant_id
document_type_id
code
name
description
template_format          DOCX | PDF_FORM
status                   DRAFT | ACTIVE | ARCHIVED
current_version_id
created_by
created_at
updated_at
```

Constraint:

- unique `(tenant_id, code)`;
- template chỉ bind document type cùng tenant;
- template `ARCHIVED` không dùng tạo tài liệu mới;
- không hard-delete template đã từng sinh document.

### 8.2. `document_template_versions`

```text
id
tenant_id
template_id
version_no
source_storage_key
source_sha256
source_size
variable_schema JSON
generation_config JSON
status                   DRAFT | PUBLISHED | RETIRED
published_at
published_by
created_at
```

Constraint:

- unique `(template_id, version_no)`;
- version đã publish là immutable;
- source file phải được đọc lại và kiểm tra hash sau upload;
- draft document mới chỉ dùng version `PUBLISHED`.

### 8.3. `document_structured_data`

```text
id
tenant_id
document_id
schema_code
schema_version
data_json
data_hash
status                   EDITABLE | LOCKED | SUPERSEDED
locked_at
created_at
updated_at
```

### 8.4. Lineage trên `documents`

Thêm additive fields hoặc relation tương đương:

```text
source_kind              UPLOAD | TEMPLATE
template_id
template_version_id
generation_status        NOT_REQUIRED | PENDING | PROCESSING | READY | FAILED
generated_source_key
generated_pdf_key
generation_hash
generated_at
```

### 8.5. `integration_connections`

```text
id
tenant_id
code
name
connector_type           SAP | ODOO | DYNAMICS | MISA | FAST | GENERIC_REST
status
base_url
credential_reference
config JSON
created_by
created_at
updated_at
```

Không lưu plaintext credential trong config JSON.

### 8.6. `integration_mappings`

```text
id
tenant_id
integration_connection_id
schema_code
schema_version
event_type
mapping_version
mapping_config JSON
status
created_at
updated_at
```

### 8.7. `integration_sync_records`

```text
id
tenant_id
document_id
document_revision
integration_connection_id
integration_mapping_id
event_type
idempotency_key
payload_hash
status
external_id
external_number
attempt_count
next_retry_at
last_error_code
last_error_message_sanitized
synced_at
created_at
updated_at
```

State:

```text
PENDING
PROCESSING
SYNCED
RETRYABLE_FAILED
PERMANENT_FAILED
RECONCILIATION_REQUIRED
CANCELLED
```

### 8.8. `integration_reference_data`

Cache master data lấy từ ERP:

```text
id
tenant_id
integration_connection_id
reference_type           VENDOR | COST_CENTER | GL_ACCOUNT | PROJECT | CURRENCY
external_code
display_name
payload JSON
status
source_updated_at
synced_at
```

## 9. Luồng quản trị template

```text
Admin tạo template
    ↓
Upload DOCX
    ↓
Virus/ZIP/macro/external-link validation
    ↓
Parse placeholder
    ↓
Thiết kế variable schema
    ↓
Upload sample data
    ↓
Generate preview DOCX/PDF
    ↓
Review
    ↓
Publish immutable version
    ↓
Bind với document type/workflow mặc định
```

Thay đổi template đã publish tạo version mới, không sửa version cũ.

## 10. Luồng tạo văn bản

```text
Người dùng chọn loại văn bản
    ↓
Chọn "Tải file" hoặc "Tạo từ template"
    ↓
Chọn template version đang publish
    ↓
Dynamic form tải schema
    ↓
Chọn ERP reference data và nhập dữ liệu
    ↓
Validate client + backend
    ↓
Lưu structured data draft
    ↓
DOCUMENT_GENERATION_REQUESTED
    ↓
Generation worker
    ├── tải đúng template version
    ├── kiểm tra source hash
    ├── merge JSON vào DOCX
    ├── chuyển DOCX → PDF
    ├── đọc lại output và hash
    └── lưu generated artifact
    ↓
Document READY
    ↓
Preview/chỉnh dữ liệu
    ↓
Submit workflow
    ↓
Lock structured data + template version + generated hash
```

## 11. Generation worker

Không chạy DOCX merge hoặc LibreOffice trong HTTP request.

Outbox event:

```json
{
  "event_type": "DOCUMENT_GENERATION_REQUESTED",
  "deduplication_key": "document-generation:<document-id>:<data-hash>:<template-version-id>",
  "payload": {
    "tenant_id": 1,
    "document_id": 100,
    "template_version_id": 12,
    "structured_data_id": 44,
    "expected_data_hash": "..."
  }
}
```

State:

```text
PENDING → PROCESSING → READY
                    ↘ RETRYABLE_FAILED
                    ↘ PERMANENT_FAILED
```

Retry idempotent với cùng template version và data hash phải trả cùng generation result hoặc thay canonical output atomically.

## 12. ERP integration flow cho Payment Request

### 12.1. Outbound

```text
Payment request COMPLETED
    ↓
Final PDF đã sẵn sàng
    ↓
PAYMENT_REQUEST_APPROVED event
    ↓
Integration worker resolve mapping version
    ↓
Validate ERP payload contract
    ↓
Create ERP voucher bằng idempotency key
    ↓
Nhận external_id / voucher_number
    ↓
Upload final signed PDF vào ERP
    ↓
Mark SYNCED
```

Idempotency key:

```text
erp-payment:<tenant-id>:<document-id>:<revision-no>
```

Timeout không đồng nghĩa thất bại. Worker phải query/reconcile bằng idempotency key hoặc external reference trước khi retry create.

### 12.2. Mapping example

```json
{
  "mapping_version": 1,
  "source_schema": "PAYMENT_REQUEST@1",
  "target_contract": "ERP_AP_INVOICE@2",
  "fields": [
    { "source": "payment.vendor_code", "target": "BusinessPartner", "required": true },
    { "source": "payment.invoice_number", "target": "ReferenceDocument", "required": true },
    { "source": "payment.invoice_date", "target": "DocumentDate", "required": true },
    { "source": "payment.currency", "target": "Currency", "required": true },
    { "source": "payment.total_amount", "target": "GrossAmount", "required": true }
  ],
  "arrays": [
    {
      "source": "payment.lines",
      "target": "Items",
      "fields": [
        { "source": "description", "target": "Text" },
        { "source": "gl_account", "target": "GLAccount" },
        { "source": "cost_center", "target": "CostCenter" },
        { "source": "net_amount", "target": "Amount" },
        { "source": "tax_amount", "target": "TaxAmount" }
      ]
    }
  ]
}
```

### 12.3. Inbound/master data

ERP là nguồn sự thật cho:

- vendor;
- GL account;
- cost center;
- project;
- currency;
- payment terms;
- ERP payment status.

E-Office cache danh mục định kỳ để form vẫn sử dụng được khi ERP tạm mất kết nối.

### 12.4. Ownership

| Dữ liệu | Nguồn sự thật |
| --- | --- |
| Vendor code/name | ERP |
| GL account | ERP |
| Cost center/project | ERP |
| Nội dung đề nghị | E-Office |
| Approval/signing evidence | E-Office |
| Workflow status | E-Office |
| ERP voucher number | ERP |
| Posted/paid status | ERP |
| Final signed PDF | E-Office |

Không để hai hệ thống cùng làm chủ một field nếu chưa có conflict policy rõ ràng.

## 13. Trigger integration

Cấu hình trigger theo document type/integration mapping:

```text
ON_DOCUMENT_READY
ON_SUBMITTED
ON_APPROVED
ON_SIGNED
ON_COMPLETED
MANUAL
```

Payment request mặc định nên dùng `ON_COMPLETED` để đảm bảo:

- workflow đã terminal thành công;
- chữ ký đã hoàn tất nếu bắt buộc;
- final PDF đã sẵn sàng;
- structured data đã locked;
- không gửi bản nháp sang ERP.

## 14. Reconciliation

Periodic reconciler cần kiểm tra:

- record `PROCESSING` quá lease;
- record retryable đến hạn;
- E-Office đã completed nhưng chưa có sync record;
- ERP đã tạo voucher nhưng local chưa lưu `external_id`;
- data hash đã đổi sau sync — đây phải là lỗi invariant;
- ERP voucher bị reject/cancel;
- final PDF chưa upload vào ERP;
- ERP reference cache quá stale.

Operator UI cần cho phép:

- xem payload sanitized;
- xem error code;
- retry;
- reconcile by external reference;
- mark operator-resolved có audit;
- không sửa idempotency key hoặc payload đã gửi thành công.

## 15. Security

### 15.1. DOCX upload

DOCX là ZIP. Phải kiểm tra:

- upload size;
- số lượng ZIP entry;
- tổng uncompressed size;
- compression ratio;
- path traversal;
- macro/OLE object;
- external relationship;
- remote image/link;
- embedded executable;
- placeholder count và length;
- malformed XML;
- conversion timeout.

### 15.2. Conversion

- LibreOffice chạy trong worker/container riêng;
- read-only source mount nếu có thể;
- temp directory riêng theo job;
- CPU/memory/time limit;
- no network hoặc network allowlist;
- cleanup temp qua finally và sweeper;
- output phải là PDF hợp lệ;
- hash/read-back trước publish.

### 15.3. ERP credential

- lưu secret trong secret manager hoặc encrypted credential store;
- DB chỉ lưu `credential_reference`;
- không log access token/API key;
- redact ERP response nhạy cảm;
- connector có outbound allowlist;
- TLS verification bắt buộc;
- audit mọi operator retry/reconcile.

## 16. Validation

Backend validate:

- schema code/version;
- required fields;
- type/format/range;
- enum/reference tồn tại;
- ERP reference thuộc đúng tenant/connection;
- array size;
- amount precision;
- currency compatibility;
- computed totals;
- duplicate vendor invoice theo policy;
- template placeholder phải tồn tại trong schema;
- required schema field cần được dùng hoặc được giải thích là integration-only.

Không tin form validation từ frontend.

## 17. Audit

Audit tối thiểu:

- template create/version/publish/archive;
- schema create/version/publish;
- document generated/regenerated/failed;
- template version và data hash;
- structured data locked;
- workflow submitted/completed;
- integration enqueued/sent/synced/retry/failed/reconciled;
- external ERP ID và sanitized status;
- operator action.

Không log:

- full structured data nếu chứa thông tin nhạy cảm;
- ERP credentials/token;
- raw DOCX/PDF bytes;
- raw ERP request/response chưa redact;
- bank account đầy đủ nếu policy yêu cầu masking.

## 18. API gợi ý

### Template admin

```text
GET    /document-templates
POST   /document-templates
GET    /document-templates/:id
POST   /document-templates/:id/versions
GET    /document-templates/:id/versions/:versionId
POST   /document-templates/:id/versions/:versionId/preview
POST   /document-templates/:id/versions/:versionId/publish
POST   /document-templates/:id/archive
```

### Document generation

```text
POST /documents/from-template
GET  /documents/:id/structured-data
PUT  /documents/:id/structured-data
POST /documents/:id/generate
GET  /documents/:id/generation-status
POST /documents/:id/generation-retry
```

### Integration

```text
GET  /integrations
POST /integrations
GET  /integration-mappings
POST /integration-mappings
GET  /documents/:id/integration-status
POST /documents/:id/integration-retry
POST /documents/:id/integration-reconcile
GET  /integration-reference-data
```

## 19. UX đề xuất

### 19.1. Tạo tài liệu

```text
Tạo tài liệu
    ├── Tải file PDF/DOCX
    └── Tạo từ mẫu
```

Flow `Tạo từ mẫu`:

1. Chọn loại văn bản.
2. Chọn template.
3. Nhập dữ liệu cơ bản.
4. Nhập bảng chi tiết.
5. Preview DOCX/PDF.
6. Lưu draft.
7. Chọn workflow.
8. Đặt vị trí ký nếu cần.
9. Review và submit.

### 19.2. Integration status card

Document detail hiển thị:

```text
ERP sync
Status: Đã đồng bộ
ERP voucher: AP-2026-001288
Đồng bộ lúc: 26/08/2026 10:30
PDF attachment: Đã tải lên ERP
```

Lỗi:

```text
Status: Cần đối soát
Code: ERP_TIMEOUT_AFTER_CREATE
Thao tác: Kiểm tra ERP / Đối soát / Retry
```

## 20. Test matrix

### 20.1. Template/schema

- placeholder hợp lệ/không hợp lệ;
- duplicate key;
- label đổi nhưng key giữ nguyên;
- schema version immutable;
- template version immutable;
- cross-tenant template denied;
- archived template không tạo document mới;
- DOCX macro/external link/ZIP bomb rejected;
- repeating table render đúng;
- Unicode Vietnamese giữ nguyên.

### 20.2. Generation

- template + data sinh đúng DOCX/PDF;
- browser đóng không ảnh hưởng worker;
- retry cùng hash không tạo output lineage mơ hồ;
- data đổi tạo generation mới;
- submit khi generation chưa `READY` bị chặn;
- submit lock data/template version/hash;
- sửa sau submit bị chặn;
- revision tạo snapshot mới;
- worker timeout/crash/reclaim;
- orphan temp/object cleanup.

### 20.3. Workflow/signing regression

- upload PDF cũ vẫn hoạt động;
- generated PDF đi qua approval-only;
- generated PDF đi qua signing-only;
- mixed approval/signing;
- internal electronic;
- internal USB Token;
- external OTP;
- external USB Token khi triển khai;
- immutable final artifact;
- cancel/archive/revision.

### 20.4. ERP integration

- mapping scalar và array;
- missing required mapping;
- ERP 400 permanent;
- ERP 401/403 operator action;
- ERP 429/5xx/timeout retryable;
- timeout sau create không tạo voucher trùng;
- duplicate outbox event idempotent;
- final PDF upload retry;
- external ID persistence;
- stale processing lease reclaim;
- master data pagination/sync/delete/deactivate;
- reconciliation local/ERP mismatch;
- cross-tenant connection/mapping/reference denied.

## 21. Metrics và alert

- generation count/latency/failure theo template version;
- conversion timeout;
- generation queue age;
- ERP sync count/latency/failure theo connector;
- retry count theo sanitized error code;
- reconciliation-required count/age;
- stale processing lease;
- duplicate prevention count;
- reference cache age;
- completed payment request chưa sync;
- ERP voucher đã tạo nhưng chưa upload PDF.

## 22. Rollout

### Phase 1 — Structured document foundation

- template/schema/version tables;
- upload/parse/publish DOCX;
- dynamic form;
- scalar placeholder;
- repeating table một cấp;
- DOCX/PDF generation worker;
- snapshot và revision;
- chưa tích hợp ERP production.

### Phase 2 — ERP-ready foundation

- integration connections;
- versioned mapping;
- outbox delivery;
- idempotency;
- retry/reconciliation;
- reference data cache;
- mock/generic REST connector.

### Phase 3 — Connector thực tế đầu tiên

Chọn đúng một ERP và một golden path:

```text
Payment request completed
→ Create ERP voucher
→ Upload final PDF
→ Save voucher number
→ Display ERP status in E-Office
```

### Phase 4 — Two-way integration

- vendor/cost center/GL/project sync;
- ERP posted/paid/rejected status;
- reconciliation dashboard;
- operator tooling;
- scheduled and bulk sync.

### Phase 5 — Advanced template

- nested tables;
- approved conditional rules;
- template marketplace;
- bulk generation;
- recurring documents;
- API-created structured documents;
- optional web template editor.

## 23. Ước lượng

### Document template MVP

Khoảng 20–30 ngày công:

| Hạng mục | Ước lượng |
| --- | ---: |
| Data model, migration, contract | 3–4 ngày |
| Template upload/version/publish | 3–4 ngày |
| Placeholder parser/schema | 3–4 ngày |
| Dynamic form và repeating rows | 4–5 ngày |
| DOCX merge engine | 3–4 ngày |
| LibreOffice PDF worker | 3–5 ngày |
| Document/workflow integration | 2–3 ngày |
| Security/regression/UAT | 3–4 ngày |

### ERP-ready foundation

Khoảng 15–25 ngày công, chưa gồm ERP-specific connector.

### Connector ERP đầu tiên

Khoảng 10–25 ngày công tùy API, authentication, sandbox, attachment API và chất lượng master data của ERP.

## 24. Giá trị sản phẩm

- chuẩn hóa mẫu văn bản toàn doanh nghiệp;
- giảm soạn lại và sai dữ liệu;
- dữ liệu có thể tìm kiếm/report thay vì chỉ nằm trong PDF;
- tự động tạo hợp đồng/quyết định/payment request;
- tích hợp ERP/CRM/HRM;
- giữ approval/signing evidence cùng dữ liệu nghiệp vụ;
- hỗ trợ bulk/recurring document trong tương lai;
- tăng giá trị enterprise và khả năng triển khai theo tenant.

Đánh giá sơ bộ:

- khả thi kỹ thuật: `8/10`;
- giá trị sản phẩm: `9/10`;
- rủi ro tích hợp: `medium-high`;
- rủi ro lớn nhất: versioning, DOCX conversion fidelity, ERP idempotency và ownership dữ liệu.

## 25. Quyết định đề xuất

1. Dùng DOCX template làm hướng chính.
2. Dùng structured JSON/schema làm nguồn sự thật.
3. Placeholder chỉ là binding trình bày.
4. Hỗ trợ repeating table một cấp trong MVP vì payment request cần line items.
5. Template/schema/mapping đều versioned và immutable sau publish.
6. Snapshot template version + schema version + data hash khi submit.
7. Generation và ERP delivery đều chạy qua worker/outbox.
8. Payment request chỉ sync ERP khi document `COMPLETED` và final PDF sẵn sàng.
9. Bắt buộc idempotency và reconciliation trước khi kết nối ERP production.
10. Chưa làm web editor tự do hoặc expression engine tùy ý trong MVP.

## 26. Các câu hỏi cần thảo luận/chốt

### Product

1. Template đầu tiên là Payment Request hay một loại văn bản khác?
2. Tenant có được tự tạo schema hay chỉ chọn field do hệ thống cung cấp?
3. Người dùng có được chỉnh DOCX sau khi hệ thống sinh không?
4. Nếu cho tải DOCX về chỉnh rồi upload lại, structured data còn là nguồn sự thật thế nào?
5. Một document type được có bao nhiêu template active?
6. Có cần template mặc định theo công ty/phòng ban không?

### Template engine

7. Chọn thư viện DOCX merge nào?
8. Có cần repeating table ngay MVP không?
9. Có cần conditional section không?
10. Có cần giữ output DOCX hay chỉ PDF?
11. LibreOffice chạy trong worker hiện tại hay container riêng?
12. Yêu cầu fidelity với Microsoft Word ở mức nào?

### Structured data

13. Schema được lưu JSON hay tách bảng field?
14. Field key có namespace và semantic registry không?
15. Computed field hỗ trợ những operation nào?
16. Có cần business validation cross-field không?
17. Có cần encrypt một số field nhạy cảm riêng không?

### Workflow

18. Structured data bị khóa ở lúc generate, submit hay runtime activate?
19. Nếu workflow yêu cầu bổ sung thông tin thì có mở khóa data và regenerate không?
20. Revision của document liên kết template/data lineage thế nào?
21. Final PDF và DOCX nguồn được retention bao lâu?

### ERP

22. ERP đầu tiên là SAP, Odoo, Dynamics, MISA, FAST hay API nội bộ?
23. ERP có hỗ trợ idempotency key không?
24. ERP có API upload attachment không?
25. ERP voucher được tạo ở bước approved hay completed?
26. Nếu upload PDF thất bại sau khi voucher đã tạo thì xử lý thế nào?
27. Hệ thống nào sở hữu vendor/cost center/GL/project?
28. Đồng bộ master data real-time hay scheduled?
29. Có sandbox/UAT ERP không?
30. Có API để query theo external reference khi request timeout không?

### Operations

31. Ai được retry/reconcile integration?
32. Có cần maker-checker cho operator reconcile không?
33. Error/payload nào được hiển thị cho người dùng?
34. Có cần dashboard integration riêng không?
35. SLA generation và ERP sync mong muốn là bao nhiêu?

## 27. Prompt gợi ý để tiếp tục thảo luận với GPT

```text
Hãy review kế hoạch Document Template, Structured Data và ERP Integration dưới góc nhìn kiến trúc enterprise.

Yêu cầu:
1. Tìm lỗ hổng về versioning, snapshot, idempotency, transaction và reconciliation.
2. Đánh giá data model có đủ cho Payment Request nhiều dòng hay không.
3. Đề xuất contract cho DOCX placeholder/schema/mapping.
4. Phân tích source-of-truth và conflict trong đồng bộ hai chiều E-Office ↔ ERP.
5. Đề xuất MVP nhỏ nhất nhưng không tạo technical debt chặn ERP sau này.
6. Đề xuất test matrix, rollout và failure recovery.
7. Không đề xuất đọc ngược PDF làm dữ liệu ERP.
8. Không cho template chạy JavaScript/HTML tùy ý.

Sau khi review, hãy trả về:
- findings theo severity;
- decisions cần chốt;
- kiến trúc đề xuất;
- schema/data contract mẫu;
- sequence flow;
- roadmap theo phase;
- estimate và risk register.
```
