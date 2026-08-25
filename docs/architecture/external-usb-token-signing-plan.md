# Kế hoạch hỗ trợ USB Token cho người ký bên ngoài

## 1. Mục tiêu

Cho phép người thiết kế workflow cấu hình một bước `EXTERNAL_SIGN` sử dụng một trong hai phương thức:

- ký điện tử qua public link và OTP;
- ký số bằng USB Token qua FlowDocker E-Office Agent.

Phương thức ký là policy của workflow và được snapshot khi submit. Người ký bên ngoài chỉ thực hiện phương thức đã được cấu hình, không được tự chuyển giữa ký điện tử và USB Token.

## 2. Quyết định kiến trúc

### 2.1. Giữ nguyên bốn loại step Runtime V2

Không thêm loại step `EXTERNAL_USB_TOKEN_SIGN`.

`EXTERNAL_SIGN` tiếp tục xác định loại participant là người bên ngoài. Phương thức thực hiện được lưu riêng bằng `external_signing_method` với hai giá trị:

- `electronic`;
- `usb_token`.

Cách này giữ nguyên mô hình Runtime V2 gồm `APPROVAL`, `INTERNAL_ELECTRONIC_SIGN`, `USB_TOKEN_SIGN` và `EXTERNAL_SIGN`, đồng thời không nhầm lẫn giữa loại actor và phương thức ký.

### 2.2. Workflow quyết định phương thức

- Người thiết kế workflow chọn phương thức tại property panel của bước `EXTERNAL_SIGN`.
- Giá trị mặc định là `electronic` để tương thích workflow hiện có.
- Giá trị được snapshot xuống runtime khi submit.
- Sửa template sau khi submit không làm thay đổi instance đang chạy.
- Public signing page không cung cấp radio, select hoặc API để external signer đổi phương thức.

### 2.3. OTP vẫn bắt buộc với external USB

Public invitation token xác định invitation; OTP xác minh người đang sử dụng invitation; chứng thư số xác định chủ thể của chữ ký PAdES. External signer chỉ được tạo USB session sau khi OTP đã được xác minh và public signing session còn hiệu lực.

### 2.4. Runtime V2 vẫn là nguồn sự thật

USB session, signer status hoặc PDF đã upload không tự hoàn thành workflow. Task external chỉ hoàn thành sau khi backend:

1. xác minh session, signer, field, task và source revision;
2. xác minh kết quả PAdES;
3. lưu object và đọc lại để kiểm tra hash;
4. tạo `document_versions` bất biến;
5. hoàn thành đúng task `EXTERNAL_SIGN` bằng completion key idempotent;
6. áp dụng completion policy của step và block.

## 3. Hiện trạng và khoảng trống

- Runtime hiện gán mọi signer của `EXTERNAL_SIGN` thành `signing_method = "electronic"` trong `backend/src/modules/workflows/workflowRuntime.service.ts`.
- USB session service hiện chỉ tìm signer có `user_id`, `is_internal = true` và task `USB_TOKEN_SIGN`.
- `usb_token_signing_sessions.initiated_by` hiện bắt buộc tham chiếu `users.id`, nên không biểu diễn được external actor.
- Các route USB hiện nằm dưới authenticated `signRequestsRouter`.
- Public route hiện chỉ hỗ trợ tải signing page/document, OTP, ký điện tử và từ chối.
- `UsbTokenSigningPanel` phụ thuộc `useAuth` và API profile của internal user.
- Runtime cleanup đã biết task/session USB, nhưng cần kiểm tra lại việc thu hồi đồng thời public invitation, OTP và USB session của external task.

## 4. Impact map

| Phạm vi | Tác động |
| --- | --- |
| Workflow Studio | Thêm lựa chọn phương thức cho `EXTERNAL_SIGN`; preview hiển thị rõ External OTP hoặc External USB Token |
| Workflow API | Create/update/get/clone phải round-trip `external_signing_method` và validate theo step type |
| Template database | Lưu policy phương thức trên `workflow_steps` |
| Runtime database | Snapshot policy trên `workflow_instance_steps`; signer lưu phương thức thực thi |
| Public API | Thêm create/status/cancel/import USB session, được bảo vệ bằng invitation token và public signing session sau OTP |
| USB service | Tách actor resolution để dùng chung cho internal user và external signer mà không hạ điều kiện kiểm tra |
| Windows Agent | Giữ nguyên nguyên tắc session activation/agent token; không nhận PIN hoặc private key từ browser/backend |
| Artifact | Tiếp tục artifact lane, source version/hash check, PAdES validation và immutable version import |
| Outbox | Cleanup invitation, OTP, USB session và object tạm khi skip/cancel/expire |
| Audit | Ghi actor kind, signer/task/session ID và certificate metadata; không ghi token/PIN/document bytes |
| Compatibility | Workflow và runtime external hiện có được backfill thành `electronic` |

## 5. Thiết kế dữ liệu và migration

### 5.1. Template và runtime snapshot

Thêm các cột nullable:

- `workflow_steps.external_signing_method`;
- `workflow_instance_steps.external_signing_method`.

Constraint đề xuất:

- step `EXTERNAL_SIGN` phải có giá trị `electronic` hoặc `usb_token`;
- step khác `EXTERNAL_SIGN` phải để `NULL`;
- mọi external step hiện có được backfill `electronic` trước khi validate constraint.

Khi submit, runtime copy giá trị từ template step sang instance step. Khi tạo signer external, runtime copy tiếp sang `signers.signing_method`.

### 5.2. External initiator cho USB session

Thay đổi additive cho `usb_token_signing_sessions`:

- cho phép `initiated_by` nullable;
- thêm `initiator_kind`, gồm `INTERNAL_USER` và `EXTERNAL_SIGNER`;
- giữ `signer_id` bắt buộc làm actor binding cho cả hai loại signer.
- thêm `finalize_attempt_count`, `next_finalize_at`, `finalize_locked_at`, `finalize_lock_owner` và `finalize_disposition` để worker claim/retry/reconcile mà không phụ thuộc browser;
- chuẩn hóa mọi query active dùng cùng một tập state; loại bỏ tên state `received` không tồn tại và dùng duy nhất `result_received`.

Backfill session hiện có:

- `initiator_kind = INTERNAL_USER`;
- giữ nguyên `initiated_by`.

Constraint đề xuất:

- `INTERNAL_USER` yêu cầu `initiated_by IS NOT NULL`;
- `EXTERNAL_SIGNER` yêu cầu `initiated_by IS NULL`;
- session luôn có `signer_id`, `workflow_task_id`, `tenant_id`, `document_id`, `sign_request_id` và `field_id` đúng scope.

Không sửa migration đã áp dụng. Migration mới phải có preflight/backfill/validate/postflight theo `docs/architecture/migration-policy.md`.

### 5.3. Public signing session có khả năng thu hồi

Thêm bảng `public_signing_sessions` để public authorization không chỉ phụ thuộc JWT stateless:

- `id` là session ID ngẫu nhiên, không tuần tự;
- `signer_id`, `sign_request_id`, `workflow_task_id` và `tenant_id` bắt buộc;
- `invitation_token_fingerprint` và `otp_generation_fingerprint` chỉ lưu hash/fingerprint, không lưu token hoặc OTP;
- `csrf_token_hash` lưu hash của CSRF secret;
- `status`: `ACTIVE`, `CONSUMED`, `REVOKED`, `EXPIRED`;
- `expires_at`, `consumed_at`, `revoked_at`, `revoke_reason`, `created_at` và `last_seen_at`;
- unique/index hỗ trợ tìm session active theo signer/task và cleanup theo expiry.

JWT trong cookie chỉ mang `sid` và các claim kiểm tra chéo. Mỗi mutation public phải đọc lại row session `ACTIVE`; vì vậy cancel/skip, reissue invitation hoặc phát OTP generation mới có thể thu hồi quyền ngay lập tức.

### 5.4. Tương thích runtime đang chạy

- Instance external đang chạy được backfill `external_signing_method = electronic`.
- Không chuyển một signer đang chờ ký điện tử sang USB Token.
- Chỉ runtime được submit sau khi template được lưu là `usb_token` mới sử dụng external USB.
- Rollback ứng dụng vẫn đọc được dữ liệu cũ; không drop cột trong cùng release.

## 6. Workflow API và Studio

### 6.1. API contract

Step payload bổ sung:

```json
{
  "step_type": "EXTERNAL_SIGN",
  "external_signing_method": "usb_token"
}
```

Validation backend:

- `EXTERNAL_SIGN`: chỉ nhận `electronic | usb_token`;
- step khác: từ chối giá trị khác `null`;
- thiếu giá trị trên payload legacy: normalize thành `electronic`;
- clone/template/list/detail phải giữ nguyên giá trị;
- backend không tin label hoặc state do frontend suy diễn.

### 6.2. Workflow Studio

Trong property panel của `EXTERNAL_SIGN`, thêm:

> Phương thức ký
>
> - Ký điện tử qua OTP
> - Ký số bằng USB Token

Yêu cầu UX:

- mặc định chọn ký điện tử;
- giải thích USB Token yêu cầu máy Windows, Agent và chứng thư số hợp lệ;
- card, preview, review-submit và execution view ghi rõ `Người ký ngoài · USB Token`;
- khi đổi step khỏi `EXTERNAL_SIGN`, xóa policy external khỏi form payload;
- khi đổi từ USB về electronic, runtime chưa submit không giữ cấu hình USB ẩn.

## 7. Submit và Runtime V2

Khi lập execution plan cho external step:

1. resolve external placeholder thành name/email/organization như hiện tại;
2. validate `external_signing_method` từ template;
3. tạo participant `EXTERNAL_SIGNER` và task của step `EXTERNAL_SIGN`;
4. tạo hoặc bind signer với `is_internal = false`;
5. snapshot `signing_method` thành `electronic` hoặc `usb_token`;
6. tạo invitation/outbox payload có phương thức ký;
7. khi task được kích hoạt, gửi email đúng nội dung và yêu cầu môi trường.

External USB finalize phải gọi completion handler của `EXTERNAL_SIGN`, không gọi handler của internal `USB_TOKEN_SIGN`.

Các điều kiện order, block policy, step policy, `ACTIVE` task và tenant predicate giữ nguyên.

## 8. Public USB API

Thêm các endpoint dưới public signing token:

```text
POST /public/sign/:token/usb-token-sessions
GET  /public/sign/:token/usb-token-session
POST /public/sign/:token/usb-token-session/cancel
POST /public/sign/:token/usb-token-session/import
```

### 8.1. Credential và actor resolution

Mỗi request phải resolve actor từ:

- invitation token trong path;
- public signing session được cấp sau OTP;
- signer liên kết với invitation;
- tenant, sign request, document, runtime participant và task lấy từ database.

Client không được truyền `tenant_id`, `signer_id`, `workflow_task_id` hoặc `document_id` để quyết định scope.

### 8.2. Điều kiện tạo session

- public signing session đã xác minh OTP và chưa hết hạn;
- invitation/signer/request/document chưa đóng hoặc archive;
- signer là external và `signing_method = usb_token`;
- task `EXTERNAL_SIGN` tương ứng đang `ACTIVE`;
- signer đang `pending` và signing order cho phép;
- field là signature field được gán đúng signer;
- source revision/hash hiện tại khớp;
- không có actor khác chiếm artifact lane.

Status, cancel và enqueue finalize cũng phải resolve lại toàn bộ binding; không chỉ dựa vào session ID do client gửi. Endpoint `import` là lệnh nudge idempotent cho worker, không chạy finalize đồng bộ trong request của browser.

### 8.3. Refactor service

Tách USB service thành core nhận actor context đã được xác minh:

```ts
type UsbSigningActorContext =
  | { kind: "INTERNAL_USER"; tenantId: number; userId: number; signerId: number; taskId: number }
  | { kind: "EXTERNAL_SIGNER"; tenantId: number; signerId: number; taskId: number; publicSessionId: string };
```

Hai adapter chịu trách nhiệm xác thực:

- authenticated internal adapter;
- public external adapter.

Core service chịu trách nhiệm session lifecycle, artifact lane, source snapshot, manifest và idempotency. Không nới lỏng internal endpoint để nhận public token.

## 9. Các contract bắt buộc trước implementation

### 9.1. Public signing session security contract

Public signing session là authorization credential ngắn hạn sau OTP, không phải chỉ là cờ UI `otpVerified`.

#### Credential format và persistence

- OTP thành công tạo một row `public_signing_sessions` và một JWT cookie chứa `sid` trỏ tới row đó.
- JWT bắt buộc có `iss`, `aud`, `sub`, `sid`, `jti`, `purpose = external_signing`, `iat` và `exp`; JWT không chứa OTP, invitation token hoặc dữ liệu tài liệu.
- Backend kiểm tra chữ ký JWT, algorithm allowlist, `iss`, `aud`, `purpose`, expiry, sau đó đọc row session theo `sid` và kiểm tra lại tenant/signer/request/task.
- Chỉ chấp nhận row `status = ACTIVE`, chưa hết hạn, invitation fingerprint và OTP generation fingerprint còn khớp signer hiện tại.
- Database chỉ lưu hash/fingerprint của invitation token, OTP generation, CSRF token và session secret; không lưu plaintext credential.
- Signing key phải hỗ trợ rotation bằng `kid`; key cũ chỉ được giữ trong cửa sổ tối đa bằng TTL session.

#### Cookie và CSRF

- TTL tuyệt đối là 15 phút, không sliding; `last_seen_at` chỉ phục vụ audit/monitoring.
- Cookie: `HttpOnly`, `SameSite=Lax`, `Path=/public/sign`, không có `Domain`; production bắt buộc `Secure`.
- Response sau OTP trả một CSRF secret riêng; browser giữ trong memory/session storage và gửi bằng `X-Public-Signing-CSRF` trên mọi mutation.
- Backend so sánh hash CSRF constant-time và kiểm tra `Origin`/`Referer` thuộc public web origin allowlist.
- Không bật credentialed CORS wildcard. Các response metadata/document/session đều có `Cache-Control: no-store` và `Referrer-Policy: no-referrer`.

#### Binding và thu hồi

Mỗi request public sau OTP phải đồng thời khớp:

- invitation token trong path;
- active public session cookie;
- CSRF header đối với mutation;
- `tenant_id`, `signer_id`, `sign_request_id`, `workflow_task_id` và `purpose` từ row session;
- signer/task/request/document lifecycle hiện tại.

Không hard-bind IP vì NAT/proxy có thể thay đổi; IP và user-agent dùng cho audit, anomaly detection và rate limit. Không tin các ID do client gửi.

Session bị revoke ngay khi:

- task hoàn thành, bị skip, cancel, reject hoặc expire;
- invitation token được rotate/reissue;
- OTP generation mới được phát hành;
- signer/request/document chuyển terminal;
- operator thu hồi invitation.

OTP vẫn single-use, tối đa 5 lần xác minh sai như contract hiện tại. Verify OTP đồng thời consume OTP generation và tạo tối đa một active public session cho signer/task. Retry cùng OTP sau commit không tạo session thứ hai.

#### Error và rate limit

- Token/session/tenant/task mismatch trả lỗi public ổn định, không tiết lộ signer hoặc tài liệu có tồn tại.
- Rate limit tách riêng cho send OTP, verify OTP, create session, status poll, cancel và enqueue finalize.
- Khóa rate limit kết hợp IP, invitation fingerprint và session/signer fingerprint; không ghi raw token vào key/log.
- Public session hết hạn trong lúc Agent đã upload không làm mất kết quả: browser mất quyền thao tác, nhưng worker vẫn được phép reconcile session đã `result_received` bằng system authority.

### 9.2. USB session state machine

Tập state canonical:

```text
issued
activated
uploading
result_received
validating
validation_failed
imported
failed
cancelled
expired
```

Không sử dụng alias `received`. Mọi query active, cleanup, index và DTO phải dùng cùng constants được export từ một module duy nhất.

| State | Được vào từ | Actor sở hữu transition | Transition hợp lệ tiếp theo |
| --- | --- | --- | --- |
| `issued` | create; retryable Agent failure | Backend session service | `activated`, `cancelled`, `expired`, `failed` |
| `activated` | `issued` bằng activation token one-time | Agent API | `uploading`, `issued` khi lỗi retryable, `failed`, `cancelled`, `expired` |
| `uploading` | Agent bắt đầu upload bằng agent token | Agent API | `result_received`, `issued` khi retryable và chưa commit result, `failed`, `cancelled`, `expired` |
| `result_received` | Storage object/hash/size đã ghi nhận và finalize event đã persist | Agent upload transaction | `validating`, `cancelled` trước khi worker claim |
| `validating` | Worker CAS claim | Reconciliation worker | `imported`, `validation_failed`, hoặc reclaim sau stale lease |
| `validation_failed` | Validation/enrichment lỗi retryable hoặc cần operator | Worker | `validating` khi due, `failed` khi permanent/exhausted, `cancelled` |
| `imported` | Version, signer, task và audit đã commit atomically | Worker finalize transaction | Terminal; retry trả cùng result |
| `failed` | Agent/validation permanent hoặc retry exhausted | Agent API/worker | Terminal; tạo phiên mới chỉ sau explicit retry policy |
| `cancelled` | User, workflow cleanup hoặc operator | Browser/system worker | Terminal |
| `expired` | TTL hết trước khi nhận result | Expiry reconciler | Terminal |

Quy tắc transition:

- Mọi transition dùng compare-and-set theo `id + current status + version`; update count khác 1 nghĩa là conflict/idempotent retry.
- Activation token chỉ dùng một lần, lưu hash và bị rotate ngay khi activation thành công.
- Agent token có TTL riêng, bind session và không dùng được sau terminal transition.
- Session TTL chỉ tự expire `issued`, `activated`, `uploading`. Khi đã `result_received`, kết quả phải được worker xử lý dù browser/public session đã hết hạn.
- Upload retry cùng result hash/size trên `result_received` trả idempotent success; upload khác hash bị từ chối.
- Không transition ngược từ `result_received` về `issued`; đã có result thì không yêu cầu ký lại chỉ vì validation/reconciliation lỗi.
- `validation_failed` lưu `finalize_disposition = RETRYABLE | OPERATOR_ACTION | PERMANENT`, error code sanitize, attempt count và `next_finalize_at`.
- Không state terminal nào được quay lại active. Explicit user retry tạo session ID mới sau khi session cũ đã terminal và artifact tạm được xử lý.

### 9.3. Quy tắc một active session và concurrency

Có hai invariant độc lập:

1. một active USB session cho mỗi runtime task/signer;
2. một session giữ artifact append lane cho mỗi sign request tại một thời điểm.

Tập state giữ lane:

```text
issued, activated, uploading, result_received, validating, validation_failed
```

Enforce ở PostgreSQL bằng partial unique index:

- unique `(tenant_id, workflow_task_id)` khi state giữ lane;
- unique `(tenant_id, sign_request_id)` khi state giữ lane.

Application check chỉ để trả lỗi thân thiện; unique index là hàng rào cuối chống race.

Quy tắc create/retry:

- Transaction lock theo thứ tự `workflow_instance → block → step → task → sign_request/document` rồi mới kiểm tra lane.
- Hai request create đồng thời cho cùng actor trả cùng session hoặc một request nhận conflict ổn định; không tạo hai activation secrets hợp lệ.
- Session `issued` chưa activate có thể rotate activation token atomically và tái sử dụng session ID.
- Session đã activate/upload/result không trả lại activation secret; browser chỉ poll/cancel.
- Appearance manifest hash là một phần idempotency. Thay appearance sau activation yêu cầu cancel session cũ và tạo session mới.
- Unique violation được map thành `USB_SIGNING_LANE_BUSY`, không trả raw database error.

Quy tắc finalize/cancel:

- Worker claim `result_received|validation_failed` bằng CAS sang `validating`, đồng thời ghi `finalize_lock_owner` và `finalize_locked_at`.
- Một worker chết được reclaim khi lease quá 5 phút; worker sống phải heartbeat nếu validation có thể vượt lease.
- Finalize kiểm tra lại source version/path/hash sau khi lấy runtime lock. Source stale chuyển `failed` hoặc `validation_failed/PERMANENT`, không append vào revision mới.
- Cancel/skip và finalize dùng cùng lock order. Transaction commit trước thắng; transaction sau đọc terminal state và không đảo kết quả.
- `imported` + cùng completion key trả idempotent success. `result_version_id` unique ngăn một session tạo nhiều version.
- `validation_failed` giữ lane cho đến khi retry thành công, operator cancel hoặc chuyển `failed`; không cho signer sau append lên nguồn chưa được phân xử.

### 9.4. Certificate và PAdES validation policy

External USB dùng policy fail-closed cho tính hợp lệ mật mã, trust và revocation. Header certificate do Agent gửi chỉ là expected correlation hint; báo cáo DSS trích từ chữ ký trong PDF mới là nguồn sự thật.

#### Kiểm tra bytes và PDF revision

- Source/result đều là PDF hợp lệ và nằm trong upload size limit của deployment.
- Source bytes phải khớp `source_storage_key`, `source_version_no`, SHA-256 và size đã snapshot.
- Result bytes phải khớp SHA-256/size Agent khai báo và object đọc lại từ storage.
- Result phải là incremental update của đúng source, không thay đổi nội dung revision cũ ngoài cấu trúc chữ ký được phép.
- Số chữ ký result phải bằng `source_signature_count + 1`; mọi chữ ký trước đó vẫn cryptographically valid.
- Chữ ký mới phải phủ revision cần ký; không chấp nhận unsigned trailing content sau signed byte range.
- Widget/signature field phải khớp page và rectangle manifest với tolerance tối đa 2 pt; field phải thuộc đúng signer/task.

#### Certificate policy

- Certificate tại thời điểm ký phải nằm trong `notBefore..notAfter`.
- Basic Constraints không cho phép CA certificate ký tài liệu.
- Key Usage phải có `digitalSignature` hoặc `contentCommitment/nonRepudiation`; nếu EKU hiện diện thì phải cho phép mục đích ký tài liệu theo trust policy.
- Fingerprint SHA-256 và serial trích từ PDF phải khớp certificate Agent đã dùng; subject/issuer chỉ là fallback khi thiếu fingerprint.
- `cryptographicValidity` của chữ ký mới và mọi chữ ký trước phải là `true`.
- `trustChainValidity` phải là `VALID` tới trust anchor do deployment quản lý.
- `revocationStatus = REVOKED` luôn permanent failure. `UNKNOWN`, `STALE`, `INVALID`, `NOT_CHECKED` không được import trong external strict policy.
- Không bắt buộc email invitation trùng certificate. Subject, organization identifier và fingerprint được hiển thị để external signer xác nhận và được lưu audit.

DSS report schema phải được mở rộng để trả certificate validity interval, key usage, basic constraints, signed byte-range coverage, incremental-update result và new-signature count; backend validate schema và policy, không chỉ tin `ok: true`.

#### PAdES level và timestamp

- Agent result tối thiểu phải đạt `PAdES_BASELINE_B`.
- `PADES_LT_ENRICHMENT_MODE=DISABLED`: import B chỉ khi cryptographic/trust/revocation strict checks đều đạt.
- `OPTIONAL`: final signer được thử enrich LT; lỗi TSA tạm thời có thể fallback về raw B đã đạt strict checks và phải ghi `FALLBACK_TO_RAW` cùng error code.
- `REQUIRED`: không import cho tới khi result và toàn bộ signatures đạt `PAdES_BASELINE_LT`, revocation `GOOD` và timestamp `VALID`.
- Với B không có trusted timestamp, `signing_time` trong certificate/PDF chỉ là claimed time; `signed_at` authoritative dùng server `result_received_at`. Khi timestamp `VALID`, dùng trusted timestamp và vẫn giữ server receipt time.

#### Phân loại lỗi

- Permanent: malformed PDF, source/hash/size/field/signature-count mismatch, invalid cryptography, certificate mismatch/expired/revoked/untrusted, forbidden PDF modification.
- Retryable: storage/validator unavailable, concurrency, TSA 429/5xx/timeout, OCSP/CRL tạm thời không truy cập được.
- Operator action: truststore/TSA/revocation configuration sai hoặc credential bị từ chối.
- Không tạo `document_versions`, không đổi signer/task và không promote `signed_file_path` nếu policy chưa đạt.

### 9.5. Worker và reconciliation flow

Browser không phải trigger bắt buộc của finalize.

#### Durable handoff sau Agent upload

Sau khi lưu result object và kiểm tra upload hash/size, backend thực hiện một database transaction:

1. CAS session `activated|uploading → result_received`;
2. persist result storage key/hash/size/certificate hints và `result_received_at`;
3. tạo outbox event `USB_TOKEN_RESULT_RECEIVED` với deduplication key `usb-token-finalize:<session-id>:<result-sha256>`.

Nếu transaction không commit, object vừa upload là orphan và được cleanup best-effort/sweeper. Nếu transaction commit, worker chắc chắn có durable intent để finalize.

#### Worker finalize

- Outbox worker nhận event và gọi actor-neutral finalize bằng `session_id`, không cần browser cookie, OTP hoặc `user_id`.
- Worker resolve lại tenant/signer/task/document/field từ session, claim lease bằng CAS và chạy toàn bộ validation/import contract.
- Import version, update signer/session/document projection, complete Runtime V2 task, audit và tạo downstream outbox intent trong cùng serializable transaction.
- Browser endpoint `/usb-token-session/import` không chạy DSS/storage-heavy finalize. Nó chỉ enqueue/nudge idempotent và trả `202 processing`; nếu đã `imported` trả `200` cùng kết quả cũ.
- Public UI chỉ poll status và hiển thị tiến trình; đóng tab sau upload không ảnh hưởng hoàn tất.

#### Periodic reconciler

Worker chạy sweep định kỳ, đề xuất mỗi 30 giây:

- `result_received` chưa có pending/processing finalize event: tạo lại event deduplicated;
- `validation_failed/RETRYABLE` có `next_finalize_at <= now`: enqueue retry;
- `validating` có lease quá 5 phút và chưa có version: release về retryable state rồi enqueue;
- `issued|activated|uploading` hết session TTL: chuyển `expired`, revoke token và enqueue cleanup;
- `imported` nhưng task còn active: kiểm tra toàn bộ binding/version proof rồi gọi completion idempotent với `usb-session:<id>`; mismatch tạo operator alert, không tự sửa dữ liệu mơ hồ;
- terminal session có result object nhưng không có `result_version_id`: enqueue storage cleanup theo retention policy.

Retry dùng exponential backoff hiện hành, tối đa 5 lần cho lỗi retryable; sau đó chuyển `failed` và phát operator alert. Lỗi `OPERATOR_ACTION` giữ state/lineage để operator sửa cấu hình rồi requeue; không yêu cầu external ký lại nếu result bytes còn nguyên và hợp lệ về hash.

Metrics/alert tối thiểu:

- age/count theo state;
- finalize latency từ `result_received_at` tới `imported_at`;
- stale leases và missing outbox repairs;
- retry/permanent/operator error count theo sanitized code;
- orphan cleanup failure;
- imported session nhưng task chưa complete.

## 10. Public signing UI

Sau OTP, public page đọc `signer.signing_method` từ response đã được backend xác thực:

- `electronic`: giữ nguyên flow chữ ký vẽ/upload/type hiện tại;
- `usb_token`: render USB Token flow và không render nút hoàn tất ký điện tử;
- không hiển thị control đổi phương thức.

### 10.1. Refactor component

Tách `frontend/components/signing/UsbTokenSigningPanel.tsx` thành:

- phần UI/state machine dùng chung;
- transport adapter cho authenticated API;
- transport adapter cho public API;
- optional profile appearance provider cho internal signer.

External signer không có user profile. Chữ ký hiển thị được cấu hình cho session hiện tại và không gọi `/users/profile/signature`.

### 10.2. Yêu cầu thiết bị

MVP hỗ trợ external USB trên Windows desktop có Agent.

Nếu mở trên mobile hoặc môi trường không hỗ trợ:

- không hạ cấp sang ký điện tử;
- hiển thị hướng dẫn tiếp tục trên Windows;
- giữ nguyên invitation link để mở lại trên máy tính;
- cho phép tải Agent nếu deployment đã cấu hình installer URL.

## 11. Windows Agent và giao thức

Mục tiêu là không thay đổi giao thức Agent nếu manifest/session hiện tại đã đủ actor-neutral.

Agent tiếp tục:

- probe loopback và kiểm tra origin;
- nhận session ID và kích hoạt bằng secret ngắn hạn;
- lấy scoped agent token/manifest từ backend;
- đọc certificate và gọi hardware key qua middleware;
- upload đúng PDF PAdES cùng hash/size/certificate headers;
- không trả PIN/private key về browser hoặc backend.

Cần rà soát các assumption đang ghi “authenticated user” trong manifest, message và telemetry. Agent không được suy diễn external thành internal user.

## 12. Certificate identity và organization matching

MVP bắt buộc:

- certificate còn hiệu lực;
- key usage phù hợp ký số;
- trust/validation đạt policy hiện hành;
- certificate metadata được lưu và hiển thị trước khi hoàn tất;
- external signer xác nhận certificate đang sử dụng.

Không ép email invitation trùng email certificate vì nhiều chứng thư tổ chức không có email chuẩn. OTP xác minh quyền sử dụng invitation; certificate subject xác định chủ thể ký số.

Phase sau có thể thêm tenant policy để đối chiếu mã số thuế/organization identifier từ certificate với external organization master data.

## 13. Artifact, transaction và idempotency

Giữ nguyên các invariant của internal USB:

- một artifact lane trên mỗi sign request;
- session snapshot source path, version, SHA-256 và size;
- finalize lấy runtime instance lock trước transition;
- source stale trả conflict và không import;
- object lưu trữ phải được đọc lại và kiểm tra hash;
- `document_versions` là bất biến;
- retry cùng session/completion key trả kết quả cũ;
- không tạo version hoặc complete task hai lần;
- artifact cuối chỉ phát sinh khi Runtime V2 hoàn tất.

Network, DSS/TSA và storage-heavy work không chạy trong business transaction. Outbox intent được ghi cùng transaction; worker thực hiện delivery/cleanup retry-safe.

## 14. Cleanup, cancel và skip

Khi task external bị `SKIPPED`, workflow bị cancel, invitation hết hạn hoặc policy đã đạt:

- revoke public signing session;
- invalidate OTP còn hiệu lực;
- cancel USB session active;
- từ chối agent upload đến muộn;
- cleanup object tạm qua outbox worker;
- giữ audit log, signer/task history và artifact bất biến đã commit.

Race giữa finalize và cancel/skip phải dùng cùng thứ tự lock Runtime V2. Transaction commit hợp lệ trước thắng; transaction sau đọc lại terminal state và fail closed.

## 15. Audit, bảo mật và rate limit

Audit tối thiểu:

- tenant/document/sign request/signer/task/session ID;
- actor kind `EXTERNAL_SIGNER`;
- event create/activate/upload/validate/import/cancel/expire;
- source/result hash;
- certificate subject, issuer, serial và fingerprint đã sanitize;
- IP/user-agent theo policy hiện hành;
- error code ổn định, không ghi raw exception nhạy cảm.

Không log:

- OTP;
- invitation/public/activation/agent token;
- PIN;
- private key;
- raw PDF hoặc signature bytes;
- full manifest nếu chứa dữ liệu nhạy cảm.

Public USB endpoints cần rate limit riêng theo IP, invitation fingerprint và signer/session. Lỗi token/task/tenant mismatch phải trả thông báo không tiết lộ sự tồn tại của tài liệu hoặc tenant.

## 16. Test matrix

### 16.1. Unit và contract

- workflow schema accept/reject đúng `external_signing_method`;
- legacy external step mặc định `electronic`;
- clone/get/update round-trip policy;
- external signer snapshot đúng method;
- external không được đổi method qua public payload;
- electronic signer không gọi được public USB endpoint;
- USB external không gọi được public electronic `/sign` command;
- actor context internal/external resolve đúng và fail closed;
- task handler completion đúng `EXTERNAL_SIGN`.
- public JWT reject sai signature/algorithm/`iss`/`aud`/`purpose`/`kid`, session hết hạn hoặc row đã revoke;
- mutation reject khi thiếu/sai CSRF hoặc `Origin`, kể cả cookie public session còn hợp lệ;
- mọi transition USB ngoài state table bị từ chối và alias `received` không còn được accept.

### 16.2. PostgreSQL integration

- migration backfill template/runtime/session hiện có, tạo persisted public session và finalize lease columns;
- tenant composite scope và FK/constraint;
- OTP verified → create session → agent upload → validate/import;
- immutable version và hash read-back;
- retry import không tạo version trùng;
- stale source, wrong field, wrong signer và wrong task;
- task inactive/skipped/cancelled;
- concurrent USB artifact lane;
- finalize cạnh tranh cancel/skip;
- hai create đồng thời bị chặn bởi partial unique index và chỉ có một activation secret hợp lệ;
- worker hoàn tất import/task khi browser đã đóng và public session đã hết hạn;
- reconciler sửa missing outbox event và reclaim `validating` lease quá 5 phút;
- completion policy `ALL`, `ANY`, `MINIMUM_N`;
- block kế tiếp chỉ kích hoạt sau import thành công.

### 16.3. Agent và DSS

- certificate hợp lệ/không hợp lệ/hết hạn;
- token bị rút, PIN sai, PIN bị hủy, middleware timeout;
- upload retry và agent token hết hạn;
- field/manifest/source correlation;
- reject CA certificate, Key Usage/EKU không phù hợp, signature count sai, byte range không phủ revision hoặc có unsigned trailing content;
- trust/revocation `UNKNOWN`, `STALE`, `NOT_CHECKED`, `REVOKED` đều fail closed theo external strict policy;
- B-level import và LT optional/required behavior.

### 16.4. Frontend E2E

- Workflow Studio cấu hình External OTP và External USB;
- preview/review hiển thị đúng method;
- public OTP page điều hướng đúng nhánh;
- external không có control đổi method;
- Agent unavailable/download/open/retry;
- ký thành công và chuyển thank-you/completed state;
- mobile hiển thị yêu cầu tiếp tục trên Windows;
- keyboard, focus, error recovery và responsive.

### 16.5. Regression

- internal electronic;
- internal USB Token;
- external electronic/OTP;
- workflow tuần tự/song song/kết hợp hiện tại;
- cancellation, archive, retry artifact và outbox cleanup.

## 17. Thứ tự triển khai

1. Chốt contract/ADR và migration design.
2. Thêm migration cho template/runtime policy, persisted public session, finalize lease fields; cập nhật Prisma schema, preflight/postflight và database tests.
3. Mở rộng Workflow API, clone và Workflow Studio.
4. Snapshot method trong Runtime V2 và signer projection.
5. Refactor USB session/finalize thành actor-neutral core với hai adapter.
6. Thêm public USB endpoints sau OTP.
7. Refactor USB panel và tích hợp public signing page.
8. Hoàn thiện finalize worker, reconciler, invitation email, cleanup/outbox và audit.
9. Chạy unit/contract/PostgreSQL/Agent/DSS/Playwright regression, gồm kịch bản đóng browser ngay sau Agent upload.
10. Rehearse migration, build Docker, deploy canary và UAT external USB thực tế.

Nên giữ mỗi nhóm trên thành commit/PR riêng để dễ review và rollback. Không gộp migration, protocol, UI và rollout vào một commit lớn.

## 18. Rollout và rollback

### 18.1. Rollout

- Feature flag tenant-level `external_usb_token_signing` mặc định tắt.
- Deploy schema/backend trước, frontend sau.
- Bật cho tenant UAT có Agent/USB Token thật.
- Health check phải bao gồm outbox worker/reconciler heartbeat, finalize queue age, stale lease và missing-event repair count.
- Theo dõi session failure codes, validation failure, stale source, finalize latency và abandoned session.
- Chỉ bật rộng sau golden path, public-session revocation, browser-closed finalize và cancellation/race tests đạt.

### 18.2. Rollback

- Tắt feature flag để không cho tạo workflow external USB mới.
- Runtime đã snapshot USB tiếp tục được version backend tương thích xử lý hoặc được operator cancel có audit; không âm thầm đổi sang electronic.
- Không drop cột hoặc xóa session/version trong rollback ứng dụng.
- Giữ worker cleanup và agent upload rejection cho session đã terminal.

## 19. Tiêu chí hoàn thành

Tính năng được coi là hoàn thành khi:

- workflow admin cấu hình được external USB và external không thể tự đổi method;
- policy round-trip và snapshot đúng qua template/runtime/signer;
- external chỉ tạo USB session sau OTP;
- public signing session có thể revoke tức thời, mutation được bảo vệ bằng CSRF/origin và không có cross-session replay;
- Agent ký và worker backend tự import PAdES thành version bất biến dù browser đóng sau upload;
- state machine, partial unique index, worker lease và reconciliation recovery đã được kiểm thử;
- certificate/PAdES strict policy fail closed cho hash/revision/field/cryptography/trust/revocation;
- Runtime hoàn thành đúng external task và kích hoạt bước kế tiếp đúng một lần;
- cancel/skip/expire thu hồi invitation, OTP và USB session an toàn;
- không có cross-tenant/token/task/field bypass;
- toàn bộ regression internal USB, internal electronic và external OTP đạt;
- migration rehearsal gồm persisted public session/finalize lease, Docker build, worker/reconciler health check và UAT với USB Token thật đạt.

## 20. Giới hạn MVP

- External USB chỉ hỗ trợ Windows desktop có FlowDocker E-Office Agent.
- Mỗi external USB task có đúng một signature field.
- Không cho external đổi phương thức ký.
- Không tự fallback từ USB sang ký điện tử khi Agent/certificate lỗi.
- Chưa bắt buộc đối chiếu email invitation với certificate subject.
- Chưa hỗ trợ ký USB hoàn toàn trên mobile hoặc remote/cloud signing service.
