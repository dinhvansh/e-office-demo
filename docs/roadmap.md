# FlowDocker E-Office — Master Product & Engineering Roadmap

## 1. Mục đích của file này

Đây là roadmap chung để lưu các hướng phát triển tương lai của FlowDocker E-Office, kể cả những hạng mục chưa triển khai ngay.

File này chỉ trả lời năm câu hỏi:

1. Hệ thống hiện đã có nền tảng gì?
2. Những capability nào dự kiến làm tiếp?
3. Giá trị, độ lớn và dependency của từng capability là gì?
4. Plan/ADR chi tiết nằm ở đâu?
5. Điều kiện nào phải đạt trước khi chuyển capability sang production?

Không đặt toàn bộ implementation detail vào đây. Mỗi hạng mục lớn phải có plan riêng trong `docs/architecture/`, còn roadmap này là trang chỉ mục và nơi giữ thứ tự ưu tiên để không quên.

Roadmap là tài liệu sống, không phải cam kết ngày phát hành. Chỉ tối đa một đến hai workstream lớn được `IN_PROGRESS` cùng lúc.

## 2. Quy ước trạng thái

| Trạng thái | Ý nghĩa |
| --- | --- |
| `BASELINE` | Capability hiện có; vẫn phải re-verify bằng source/test trước release |
| `DISCOVERY` | Đang làm rõ nghiệp vụ, policy, legal hoặc kiến trúc |
| `PLANNED` | Đã có plan đủ rõ nhưng chưa bắt đầu implementation |
| `READY` | Contract, migration, UX và acceptance criteria đã chốt; có thể vào sprint |
| `IN_PROGRESS` | Đang triển khai |
| `UAT` | Đã triển khai, đang kiểm thử với tenant/thiết bị thực tế |
| `RELEASED` | Đã rollout và có monitoring/runbook |
| `PAUSED` | Giữ lại để phát triển sau; lý do/dependency phải được ghi |
| `IDEA` | Ý tưởng đã ghi nhận, chưa cam kết làm |

Quy ước độ lớn:

- `S`: tối đa khoảng 2 person-weeks;
- `M`: khoảng 3–6 person-weeks;
- `L`: khoảng 6–10 person-weeks;
- `XL`: trên 10 person-weeks hoặc có dependency pháp lý/hạ tầng phức tạp.

Các con số chỉ dùng để so sánh tương đối; phải estimate lại khi hạng mục chuyển sang `READY`.

## 3. Baseline hiện tại

Các capability nền tảng đã có trong kiến trúc/source hiện tại:

- authentication, tenant và RBAC/permission;
- quản lý người dùng, phòng ban, chức danh và cơ cấu tổ chức;
- tài liệu, PDF viewer/editor, signing field và immutable document version;
- Workflow Studio và Runtime V2 với ordered blocks, parallel steps, `ALL`, `ANY`, `MINIMUM_N`;
- bốn step type `APPROVAL`, `INTERNAL_ELECTRONIC_SIGN`, `USB_TOKEN_SIGN`, `EXTERNAL_SIGN`;
- external electronic signing qua invitation/OTP;
- internal USB Token qua Windows Agent và DSS boundary;
- outbox worker cho notification, email, webhook và artifact work;
- audit, tenant-scoped authorization, storage hash và idempotent task completion;
- Docker/self-host topology cơ bản và license-server profile.

Nguồn kiến trúc baseline:

- [System overview](architecture/system-overview.md)
- [Workflow Runtime V2](architecture/workflow-runtime-v2.md)
- [Signing flow](architecture/signing-flow.md)
- [Database model](architecture/database/CURRENT_DATABASE_MODEL.md)
- [Test strategy](architecture/test-strategy.md)
- [Migration policy](architecture/migration-policy.md)

`BASELINE` không có nghĩa là mọi production gate đã hoàn tất. Mỗi release vẫn phải chạy đúng quality gates của phạm vi thay đổi.

## 4. Nguyên tắc ưu tiên

Một hạng mục được ưu tiên cao khi đồng thời:

- giải quyết pain point xảy ra thường xuyên;
- giảm task bị treo hoặc giảm thao tác admin thủ công;
- có khách hàng/tenant UAT xác nhận nhu cầu;
- tận dụng được Runtime V2, Agent/DSS và outbox hiện tại;
- không tạo rủi ro pháp lý/bảo mật lớn hơn giá trị;
- có thể rollout bằng feature flag và rollback không phá dữ liệu.

Thứ tự ưu tiên đề xuất:

1. Giữ baseline ổn định và có production observability.
2. Hoàn thiện capability đã có plan/nhu cầu rõ.
3. Làm approval delegation trước signing authority nếu cần value nhanh.
4. Chỉ làm signing authority khi policy/văn bản căn cứ được tenant UAT chốt.
5. Chỉ làm external signer delegation sau external USB actor-neutral core.
6. SaaS/commercial layer không được làm suy yếu tenant isolation hoặc self-host deployment.

## 5. Portfolio tổng thể

| ID | Workstream | Trạng thái | Giá trị | Độ lớn | Dependency chính | Plan chi tiết |
| --- | --- | --- | ---: | ---: | --- | --- |
| FND-01 | Runtime/outbox/storage/observability hardening | `BASELINE`/liên tục | 10/10 | L | Không | Architecture + test strategy |
| SIGN-01 | External USB Token cho người ký bên ngoài | `PLANNED` | 8/10 | XL | Public session, actor-neutral USB core, DSS policy | [External USB plan](architecture/external-usb-token-signing-plan.md) |
| DLG-01 | Ủy quyền phê duyệt có thời hạn | `PLANNED` | 9/10 | L | Runtime actor binding, worker expiry | [Delegation roadmap](architecture/delegation-and-signing-authority-roadmap.md) |
| DLG-02 | Chuyển task đang chờ + self-service delegation | `DISCOVERY` | 8/10 | M | DLG-01 | [Delegation roadmap](architecture/delegation-and-signing-authority-roadmap.md) |
| DLG-03 | Ủy quyền ký nội bộ có văn bản căn cứ | `DISCOVERY` | 7/10 | XL | DLG-01, internal USB, legal/policy sign-off | [Delegation roadmap](architecture/delegation-and-signing-authority-roadmap.md) |
| DLG-04 | Thay external signer/External USB theo ủy quyền | `PAUSED` | 5/10 | XL | SIGN-01, DLG-03 | Hai plan SIGN-01 và DLG-03 |
| WF-01 | Deadline, reminder và escalation policy | `IDEA` | 8/10 | M–L | Runtime timers/reconciler | Chưa có |
| WF-02 | Runtime reassignment có kiểm soát | `IDEA` | 7/10 | L | DLG-01 actor binding/audit | Chưa có |
| WF-03 | Conditional routing và business rules | `IDEA` | 7/10 | XL | Runtime V2 policy extension | Chưa có |
| SIGN-02 | Remote/cloud signing hoặc HSM | `IDEA` | 6/10 | XL | Trust provider, legal/security review | Chưa có |
| SIGN-03 | Organization/certificate identity matching | `IDEA` | 6/10 | M | Structured organization master data | External USB plan phase sau |
| SEC-01 | Enterprise SSO/LDAP/SCIM | `IDEA` | 8/10 | L–XL | Identity provider contracts | Chưa có |
| SEC-02 | Retention, legal hold và compliance export | `IDEA` | 8/10 | XL | Storage/version/audit policy | Chưa có |
| INT-01 | Public API/webhook hardening và integration catalog | `IDEA` | 7/10 | L | API token/webhook baseline | Chưa có |
| DATA-01 | Workflow/SLA/audit analytics | `IDEA` | 7/10 | L | Stable event/audit schema | Chưa có |
| UX-01 | Mobile/PWA task experience | `IDEA` | 6/10 | M–L | Responsive baseline; không gồm USB mobile | Chưa có |
| SaaS-01 | Billing, plans, usage limits và subscription | `PAUSED` | 6/10 | XL | Commercial model, metering | Chưa có plan mới |
| OPS-01 | On-prem installer, offline license và admin console | `IDEA` | 7/10 | XL | Packaging/support model | Chưa có plan mới |

## 6. Horizon phát triển

Các horizon mô tả thứ tự tương đối, không phải quý/ngày cam kết.

### Horizon 0 — Làm nền tảng đủ tin cậy

Mục tiêu: mọi feature tương lai có thể dựa lên Runtime V2 và worker mà không tạo đường orchestration riêng.

- Chuẩn hóa source of truth Runtime V2.
- Hoàn thiện PostgreSQL integration cho concurrency/race quan trọng.
- Theo dõi outbox queue age, retries, stale leases và orphan storage.
- Rehearse migration trên database production-like.
- Chuẩn hóa error code, audit payload và tenant predicate.
- Có backup/restore, incident runbook và health check cho worker/DSS/storage.

Exit gate:

- runtime/task/artifact không advance trùng khi retry;
- worker failure có recovery/reconciliation;
- migration policy và tenant isolation tests đạt;
- metrics/alerts đủ để canary feature mới.

### Horizon 1 — Hai capability mang value gần nhất

Hai workstream có thể được ưu tiên theo khách hàng/UAT, không bắt buộc chạy song song.

#### SIGN-01 — External USB Token

Mục tiêu:

- workflow admin chọn external electronic hoặc external USB;
- external signer chỉ tạo USB session sau invitation + OTP;
- Windows Agent ký bằng hardware key;
- worker tự finalize dù browser đóng;
- PAdES/certificate/trust/revocation fail closed;
- task `EXTERNAL_SIGN` hoàn tất đúng một lần.

Contract, migration, state machine, test và rollout nằm trong [External USB Token signing plan](architecture/external-usb-token-signing-plan.md).

#### DLG-01 — Approval delegation

Mục tiêu:

- `Tổ chức → Ủy quyền xử lý`;
- principal snapshot không bị sửa;
- delegate được cấp quyền bằng runtime task binding;
- có scope, thời hạn, audit, notification, expiry và revoke;
- task chưa xử lý trở về principal khi hết hiệu lực.

Plan đầy đủ nằm trong [Delegation and signing authority roadmap](architecture/delegation-and-signing-authority-roadmap.md).

Quy tắc lựa chọn:

- ưu tiên `DLG-01` nếu pain point lớn nhất là nghỉ phép/công tác/task treo;
- ưu tiên `SIGN-01` nếu có tenant cam kết UAT external organization + USB Token thật;
- không mở cả hai nếu team chưa đủ capacity cho hai migration/runtime-heavy streams.

### Horizon 2 — Mở rộng delegation và vận hành workflow

- DLG-02: chuyển task phê duyệt đang chờ.
- DLG-02: self-service `Ủy quyền của tôi`, optional manager/admin approval.
- WF-01: reminder, deadline và escalation.
- Workflow/SLA dashboard cho task overdue, delegated và escalated.
- Bulk administration với audit và idempotency.

Dependency:

- chỉ làm runtime reassignment sau khi actor binding/audit của DLG-01 đã chứng minh ổn định;
- escalation không được âm thầm đổi principal hoặc bỏ qua completion policy.

### Horizon 3 — Signing authority có văn bản căn cứ

- DLG-03: tạo/upload văn bản ủy quyền.
- Principal ký evidence bằng USB Token/PAdES theo tenant policy.
- Grant chỉ active sau immutable version/hash validation.
- Delegate ký bằng certificate của chính họ.
- Rebind signer/field có audit và xử lý đúng USB session state.
- Revocation/amendment policy và legal UAT.

Exit gate:

- evidence và actual certificate truy vết được;
- không signer replacement từ `result_received` trở đi;
- expiry/revoke/finalize race fail closed;
- Agent/DSS/PostgreSQL/UAT Token thật đạt.

### Horizon 4 — External signing authority và enterprise identity

- DLG-04: thay external signer có invitation/OTP/public-session rotation.
- SIGN-03: matching organization identifier/tax code với certificate.
- SEC-01: SSO/LDAP/SCIM.
- SIGN-02: đánh giá HSM/remote/cloud signing.
- SEC-02: retention, legal hold và compliance export.

DLG-04 không bắt đầu trước khi cả SIGN-01 và DLG-03 đạt production gate.

### Horizon 5 — Platform, analytics và commercial layer

- public API/integration catalog;
- workflow/SLA/audit analytics;
- mobile/PWA task experience;
- billing, subscription, plans và usage metering;
- on-prem installer/offline activation/admin console;
- support/upgrade/backup lifecycle cho self-host enterprise.

## 7. Dependency map

```text
Runtime V2 + outbox + immutable artifact
          ├── External USB core (SIGN-01)
          │          └── External signer delegation (DLG-04)
          │
          └── Approval delegation (DLG-01)
                     ├── Pending-task transfer/self-service (DLG-02)
                     ├── Escalation/reassignment (WF-01/WF-02)
                     └── Signing authority evidence (DLG-03)
                                      └── External signer delegation (DLG-04)
```

Dependency là gate kỹ thuật, không chỉ là thứ tự UI. Không expose capability ở frontend trước khi schema, runtime, API, cleanup, audit và tests đã cùng hỗ trợ end-to-end.

## 8. Chi tiết các workstream ưu tiên

### 8.1. External USB Token

Status hiện tại: `PLANNED`.

Các milestone chính:

1. Chốt ADR/security/migration contract.
2. Persisted public signing session sau OTP.
3. Snapshot `external_signing_method` template/runtime/signer.
4. Actor-neutral USB core với internal/public adapters.
5. Public USB endpoints và shared UI panel.
6. Durable upload handoff, finalize worker và reconciler.
7. Strict PAdES/certificate/trust/revocation validation.
8. External USB UAT, canary và operational monitoring.

Feature flag: `external_usb_token_signing` mặc định tắt.

### 8.2. Approval delegation

Status hiện tại: `PLANNED`.

Các milestone chính:

1. Chốt policy principal/delegate/scope/overlap.
2. Additive migration cho grant, scope, task binding và actual actor.
3. Admin menu/API/permission.
4. Runtime resolver khi task activation.
5. Approve/reject authorization và audit.
6. Activation/expiry/revoke worker.
7. Pending-task transfer và self-service ở phase sau.
8. Tenant UAT theo case nghỉ phép/thai sản/công tác.

Feature flag: `approval_delegation` mặc định tắt.

### 8.3. Signing authority

Status hiện tại: `DISCOVERY`.

Các milestone chính:

1. Chốt mẫu văn bản, người phải ký và policy pháp lý.
2. Evidence document/sign request/immutable version.
3. Grant state `PENDING_EVIDENCE → ACTIVE`.
4. Workflow policy cho phép signer replacement.
5. Signer/field/USB-session replacement contract.
6. Certificate/PAdES/audit linkage.
7. Revocation/amendment và race reconciliation.
8. UAT với USB Token thật.

Feature flag: `signing_authority_delegation` mặc định tắt.

## 9. Parking lot — ghi lại để không quên

Các ý tưởng dưới đây chưa được cam kết. Khi có nhu cầu rõ, tạo impact map/plan riêng rồi cập nhật ID và status.

### Workflow

- Conditional routing theo structured document data.
- Deadline, reminder, escalation và backup approver.
- Runtime reassignment có kiểm soát.
- Workflow versioning/diff/publish schedule.
- Reusable subprocess và workflow composition.
- Dynamic forms và validation rule builder.

### Signing

- External USB Token.
- Signing authority có evidence.
- External signer replacement.
- Remote/cloud signing provider.
- HSM/corporate seal.
- Certificate organization/tax-code matching.
- Long-term archival/timestamp renewal.
- Mobile signing không phụ thuộc USB desktop.

### Document và compliance

- Retention policy, legal hold và defensible deletion.
- Records classification và disposition workflow.
- Audit export/compliance package.
- Version comparison và tamper-evidence verification portal.
- Watermark/redaction policy nâng cao.

### Identity và enterprise

- SAML/OIDC SSO.
- LDAP/Active Directory sync.
- SCIM provisioning/deprovisioning.
- MFA/passkey và session management policy.
- Fine-grained admin delegation.

### Integration và data

- Public API versioning và developer portal.
- Connector catalog cho ERP/HRM/CRM/storage.
- Webhook subscription management/replay.
- BI export, workflow/SLA dashboard và audit analytics.
- Structured metadata/search/indexing.

### Product và operations

- Mobile/PWA “Công việc của tôi”.
- Notification preference và digest.
- Tenant onboarding/template marketplace.
- Billing, plans, limits và usage metering.
- On-prem installer, offline license và upgrade assistant.
- Backup/restore verification và disaster recovery drill.
- Multi-region/high availability khi có nhu cầu thực tế.

## 10. Cách thêm một ý tưởng mới

Khi phát sinh ý tưởng mới:

1. Thêm một dòng vào `Portfolio tổng thể` hoặc `Parking lot`.
2. Gán ID, status `IDEA`, value sơ bộ và dependency.
3. Không ghi ngày release nếu chưa có owner/capacity.
4. Khi chuyển sang `DISCOVERY`, tạo impact map gồm API/UI, data, tenant, runtime, transaction/outbox, storage, migration, security và tests.
5. Khi chuyển sang `PLANNED`, tạo plan riêng trong `docs/architecture/` và link từ roadmap.
6. Chỉ chuyển `READY` khi các quyết định blocking đã chốt.
7. Chỉ chuyển `RELEASED` sau canary/UAT/monitoring/runbook, không chỉ vì code đã merge.

Mẫu dòng portfolio:

```text
| ID | Tên capability | IDEA | value/10 | S/M/L/XL | dependency | link plan |
```

## 11. Quality gate áp dụng cho mọi roadmap item

### Kiến trúc và dữ liệu

- Runtime V2 là orchestration source of truth.
- Tenant isolation được enforce bằng query và key/constraint phù hợp.
- Không sửa migration đã áp dụng; migration mới có preflight/backfill/validate/postflight.
- Immutable artifact/version/hash không bị thay thế tại chỗ.
- Idempotency và race winner được định nghĩa trước implementation.

### Security

- Không tin tenant/actor/task/document ID từ client để quyết định scope.
- Token/OTP/PIN/private key/document bytes không vào log.
- Authorization được kiểm tra lại tại mutation/finalize.
- Public surface có rate limit, revocation và stable non-enumerating errors.
- Threat model/security review cho auth/signing/public API changes.

### Delivery

- Unit/contract tests.
- PostgreSQL integration cho persistence/runtime/concurrency.
- Frontend lint/typecheck và Playwright cho UI flow.
- Agent/DSS tests cho USB/PAdES boundary.
- Docker build, migration rehearsal và production-like UAT.
- Feature flag, canary, metrics, alert và rollback runbook.

## 12. KPI để điều chỉnh ưu tiên

Theo dõi các số liệu sau để quyết định roadmap bằng dữ liệu:

- task overdue và nguyên nhân;
- median/p95 approval/signing cycle time;
- số lần admin sửa workflow hoặc database thủ công;
- tỷ lệ external invitation/OTP/signing thành công;
- USB session failure code và finalize latency;
- outbox queue age/retry/stale lease/orphan cleanup;
- số incident cross-tenant/permission/audit;
- số khách hàng yêu cầu từng capability;
- số giờ vận hành tiết kiệm và business delay avoided;
- adoption theo tenant sau rollout.

## 13. Quyết định ưu tiên hiện tại

Tại thời điểm roadmap này được tạo:

- Giữ `SIGN-01 External USB Token` trong danh sách `PLANNED` với plan chi tiết đã có.
- Giữ `DLG-01 Approval delegation` trong danh sách `PLANNED` vì value cao và độc lập với external USB.
- Giữ `DLG-03 Signing authority` ở `DISCOVERY` cho tới khi có policy/văn bản/legal UAT cụ thể.
- Giữ `DLG-04 External signer delegation` ở `PAUSED` cho tới khi SIGN-01 và DLG-03 hoàn tất nền tảng.
- Các hạng mục enterprise/SaaS còn lại nằm trong parking lot; không bị quên nhưng chưa chiếm capacity triển khai.

Khi chọn sprint lớn tiếp theo, product owner cần quyết định giữa SIGN-01 và DLG-01 dựa trên tenant cam kết UAT, capacity và value thực tế; không mặc định triển khai đồng thời.

## 14. Change log

| Thay đổi | Nội dung |
| --- | --- |
| Khởi tạo master roadmap | Thay roadmap cũ theo phase chung bằng portfolio/horizon/dependency; thêm External USB Token, approval delegation, signing authority và parking lot |
