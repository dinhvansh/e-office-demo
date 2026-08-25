# Mô hình cơ sở dữ liệu hiện tại

> Snapshot ngày 2026-08-20 từ `backend/prisma/schema.prisma`: **43 bảng**, **8 enum**, **45 migration**.

PostgreSQL `public` có thể hiển thị 44 bảng vật lý: 43 bảng nghiệp vụ dưới đây và bảng metadata `_prisma_migrations` do Prisma quản lý.

Đây là mô hình **as-is** của ứng dụng, không phải thiết kế đích. Nguồn sự thật là Prisma schema cộng với chuỗi migration đã áp dụng. File ERD chỉnh sửa được: [`current-database-model.drawio`](current-database-model.drawio).

## Quy ước

- `?` là nullable; `[]` là quan hệ nhiều bản ghi.
- `PK`, `FK`, `UK` lần lượt là khóa chính, khóa ngoại và khóa duy nhất.
- `@relation(fields: [...], references: [...])` mô tả phía giữ khóa ngoại.
- Các cột `String status/type/mode` là miền mở nếu schema không có enum hoặc CHECK constraint tương ứng.
- Quan hệ chỉ có ở Prisma nhưng không có `fields/references` là phía inverse, không giữ FK.

## Toàn cảnh

| Domain | Số bảng | Bảng |
| --- | ---: | --- |
| Tenant, danh tính, tổ chức và RBAC | 12 | `tenants`, `users`, `departments`, `positions`, `department_support_managers`, `roles`, `permissions`, `role_permissions`, `user_roles`, `license`, `password_reset_tokens`, `refresh_sessions` |
| Hồ sơ, văn bản và phân loại | 9 | `documents`, `document_types`, `numbering_rules`, `external_organizations`, `document_tags`, `document_permissions`, `document_versions`, `document_cc_emails`, `document_attachments` |
| Workflow template và Runtime V2 | 10 | `workflows`, `workflow_blocks`, `workflow_steps`, `workflow_step_assignments`, `workflow_instances`, `workflow_instance_blocks`, `workflow_instance_steps`, `workflow_instance_participants`, `workflow_tasks`, `document_approvals` |
| Ký điện tử, trường ký và USB Token | 6 | `sign_requests`, `sign_request_comments`, `signers`, `sign_request_fields`, `sign_request_field_values`, `usb_token_signing_sessions` |
| Vận hành, audit, notification, webhook và outbox | 6 | `audit_logs`, `webhooks`, `webhook_logs`, `notifications`, `tenant_settings`, `outbox_events` |

## Các enum

| Enum | Giá trị |
| --- | --- |
| `WorkflowStepType` | `APPROVAL`, `INTERNAL_ELECTRONIC_SIGN`, `USB_TOKEN_SIGN`, `EXTERNAL_SIGN` |
| `WorkflowAssignmentType` | `USER`, `MANAGER`, `DEPARTMENT`, `POSITION`, `EXTERNAL_PLACEHOLDER` |
| `WorkflowParticipantType` | `INTERNAL_USER`, `EXTERNAL_SIGNER` |
| `WorkflowCompletionMode` | `ALL`, `ANY`, `MINIMUM_N` |
| `WorkflowBlockStatus` | `PENDING`, `ACTIVE`, `COMPLETED`, `REJECTED`, `CANCELLED`, `FAILED` |
| `WorkflowInstanceStatus` | `DRAFT`, `ACTIVE`, `COMPLETED`, `REJECTED`, `CANCELLED`, `FAILED` |
| `WorkflowInstanceStepStatus` | `PENDING`, `ACTIVE`, `COMPLETED`, `REJECTED`, `CANCELLED`, `FAILED`, `SKIPPED` |
| `WorkflowTaskStatus` | `PENDING`, `ACTIVE`, `COMPLETED`, `REJECTED`, `CANCELLED`, `EXPIRED`, `FAILED`, `SKIPPED` |

## Những điểm kiến trúc cần đọc đúng

- PostgreSQL là nguồn dữ liệu bền vững. Redis không thay thế workflow/document/signing state.
- Runtime V2 được điều phối bởi `workflow_instances` → `workflow_instance_blocks` → `workflow_instance_steps` → `workflow_tasks`; participant là snapshot actor của lần chạy.
- `workflow_instances.status`, `current_step_id` và `workflows.approval_mode` vẫn tồn tại để tương thích luồng cũ; với Runtime V2, `runtime_status` và snapshot block/step/task mới là trạng thái điều phối.
- `workflow_instances.tenant_id` và `outbox_events.tenant_id` hiện còn nullable. Đây là trạng thái schema hiện tại, không phải khuyến nghị cho dữ liệu Runtime V2 mới.
- Nhiều bảng con của signing/document không có `tenant_id` trực tiếp và đi theo tenant qua parent (`signers`, field/value, version, attachment, approval, audit). Mọi truy vấn phải tenant-scope parent trước.
- `users.email` đang unique toàn hệ thống, trong khi đa số mã nghiệp vụ dùng unique theo tenant.
- `license` chưa nối FK tới `tenants`; `refresh_sessions.tenant_id` và `outbox_events.tenant_id` cũng không có Prisma relation tới tenant ở schema hiện tại.
- Các self-FK của `documents` (`root_document_id`, `supersedes_document_id`) và một số FK legacy chỉ dựa trên ID; service phải giữ invariant không đi chéo tenant.

## Tenant, danh tính, tổ chức và RBAC

```mermaid
erDiagram
  tenants {
    int id PK
    string name
    string domain
    string logo_url
    string plan
    string status
    datetime created_at
  }
  users {
    int id PK
    int tenant_id FK,UK
    string email UK
    string password_hash
    string full_name
    string phone
    string avatar_url
    string signature_image_path
    string signature_type
    datetime signature_updated_at
    string seal_image_path
    datetime seal_updated_at
    int department_id FK
    int manager_id FK
    int position_id FK
    string role
    string status
    datetime created_at
  }
  departments {
    int id PK
    int tenant_id FK,UK
    string code UK
    string name
    int parent_id FK
    int manager_id FK
    string description
    boolean is_active
    datetime created_at
  }
  positions {
    int id PK
    int tenant_id FK,UK
    string code UK
    string name
    string description
    int level
    boolean is_active
    boolean can_manage_department
    datetime created_at
  }
  department_support_managers {
    int id PK
    int department_id FK,UK
    int user_id FK,UK
    datetime created_at
  }
  roles {
    int id PK
    int tenant_id FK,UK
    string name UK
    string description
    boolean is_system
    datetime created_at
  }
  permissions {
    int id PK
    string resource UK
    string action UK
    string description
  }
  role_permissions {
    int role_id PK,FK
    int permission_id PK,FK
  }
  user_roles {
    int user_id PK,FK
    int role_id PK,FK
    datetime assigned_at
  }
  license {
    int id PK
    string tenant
    string license_key
    datetime expire_date
    int limit_user
    int limit_docs
    string signature
  }
  password_reset_tokens {
    int id PK
    int user_id FK
    string token UK
    datetime expires_at
    datetime used_at
    datetime created_at
  }
  refresh_sessions {
    string id PK
    string family_id
    int user_id FK
    int tenant_id
    string token_hash UK
    datetime expires_at
    datetime revoked_at
    string replaced_by_id
    datetime created_at
  }
  users }o--|| tenants : "tenant_id"
  users }o--|| departments : "department_id"
  users }o--|| users : "manager_id"
  users }o--|| positions : "position_id"
  refresh_sessions }o--|| users : "user_id"
  department_support_managers }o--|| departments : "department_id"
  department_support_managers }o--|| users : "user_id"
  departments }o--|| tenants : "tenant_id"
  departments }o--|| departments : "parent_id"
  departments }o--|| users : "manager_id"
  roles }o--|| tenants : "tenant_id"
  role_permissions }o--|| roles : "role_id"
  role_permissions }o--|| permissions : "permission_id"
  password_reset_tokens }o--|| users : "user_id"
  user_roles }o--|| users : "user_id"
  user_roles }o--|| roles : "role_id"
  positions }o--|| tenants : "tenant_id"
```

### `tenants`

| Cột | Kiểu Prisma | Null | Khóa | Default / thuộc tính |
| --- | --- | :---: | --- | --- |
| `id` | `Int` | Không | PK | `@id @default(autoincrement())` |
| `name` | `String?` | Có | — | `—` |
| `domain` | `String?` | Có | — | `—` |
| `logo_url` | `String?` | Có | — | `—` |
| `plan` | `String?` | Có | — | `—` |
| `status` | `String?` | Có | — | `—` |
| `created_at` | `DateTime` | Không | — | `@default(now())` |

**Quan hệ**

| Field Prisma | Đích | FK cục bộ → cột đích | Xóa |
| --- | --- | --- | --- |
| `users` | `users[]` | Phía inverse / collection | — |
| `documents` | `documents[]` | Phía inverse / collection | — |
| `sign_requests` | `sign_requests[]` | Phía inverse / collection | — |
| `sign_request_comments` | `sign_request_comments[]` | Phía inverse / collection | — |
| `departments` | `departments[]` | Phía inverse / collection | — |
| `positions` | `positions[]` | Phía inverse / collection | — |
| `roles` | `roles[]` | Phía inverse / collection | — |
| `document_types` | `document_types[]` | Phía inverse / collection | — |
| `numbering_rules` | `numbering_rules[]` | Phía inverse / collection | — |
| `external_organizations` | `external_organizations[]` | Phía inverse / collection | — |
| `workflows` | `workflows[]` | Phía inverse / collection | — |
| `webhooks` | `webhooks[]` | Phía inverse / collection | — |
| `webhook_logs` | `webhook_logs[]` | Phía inverse / collection | — |
| `notifications` | `notifications[]` | Phía inverse / collection | — |
| `settings` | `tenant_settings[]` | Phía inverse / collection | — |
| `usb_token_signing_sessions` | `usb_token_signing_sessions[]` | Phía inverse / collection | — |
| `workflow_step_assignments` | `workflow_step_assignments[]` | Phía inverse / collection | — |
| `workflow_blocks` | `workflow_blocks[]` | Phía inverse / collection | — |
| `workflow_steps` | `workflow_steps[]` | Phía inverse / collection | — |
| `workflow_instances` | `workflow_instances[]` | Phía inverse / collection | — |
| `workflow_instance_blocks` | `workflow_instance_blocks[]` | Phía inverse / collection | — |
| `workflow_instance_steps` | `workflow_instance_steps[]` | Phía inverse / collection | — |
| `workflow_instance_participants` | `workflow_instance_participants[]` | Phía inverse / collection | — |
| `workflow_tasks` | `workflow_tasks[]` | Phía inverse / collection | — |

**Ràng buộc và index cấp bảng**

- Không khai báo `@@id`, `@@unique` hoặc `@@index` riêng.

### `users`

| Cột | Kiểu Prisma | Null | Khóa | Default / thuộc tính |
| --- | --- | :---: | --- | --- |
| `id` | `Int` | Không | PK | `@id @default(autoincrement())` |
| `tenant_id` | `Int` | Không | FK, UK | `—` |
| `email` | `String` | Không | UK | `@unique` |
| `password_hash` | `String` | Không | — | `—` |
| `full_name` | `String?` | Có | — | `—` |
| `phone` | `String?` | Có | — | `—` |
| `avatar_url` | `String?` | Có | — | `—` |
| `signature_image_path` | `String?` | Có | — | `—` |
| `signature_type` | `String?` | Có | — | `—` |
| `signature_updated_at` | `DateTime?` | Có | — | `—` |
| `seal_image_path` | `String?` | Có | — | `—` |
| `seal_updated_at` | `DateTime?` | Có | — | `—` |
| `department_id` | `Int?` | Có | FK | `—` |
| `manager_id` | `Int?` | Có | FK | `—` |
| `position_id` | `Int?` | Có | FK | `—` |
| `role` | `String?` | Có | — | `@default("user")` |
| `status` | `String?` | Có | — | `@default("active")` |
| `created_at` | `DateTime` | Không | — | `@default(now())` |

**Quan hệ**

| Field Prisma | Đích | FK cục bộ → cột đích | Xóa |
| --- | --- | --- | --- |
| `tenant` | `tenants` | `tenant_id` → `id` | — |
| `department` | `departments?` | `department_id` → `id` | — |
| `manager` | `users?` | `manager_id` → `id` | `SetNull` |
| `subordinates` | `users[]` | Phía inverse / collection | — |
| `position` | `positions?` | `position_id` → `id` | — |
| `documents` | `documents[]` | Phía inverse / collection | — |
| `audit_logs` | `audit_logs[]` | Phía inverse / collection | — |
| `user_roles` | `user_roles[]` | Phía inverse / collection | — |
| `managed_departments` | `departments[]` | Phía inverse / collection | — |
| `supported_departments` | `department_support_managers[]` | Phía inverse / collection | — |
| `workflow_step_assignments` | `workflow_step_assignments[]` | Phía inverse / collection | — |
| `workflow_instance_participants` | `workflow_instance_participants[]` | Phía inverse / collection | — |
| `workflow_instances_created` | `workflow_instances[]` | Phía inverse / collection | — |
| `approvals` | `document_approvals[]` | Phía inverse / collection | — |
| `signers` | `signers[]` | Phía inverse / collection | — |
| `password_reset_tokens` | `password_reset_tokens[]` | Phía inverse / collection | — |
| `refresh_sessions` | `refresh_sessions[]` | Phía inverse / collection | — |
| `notifications` | `notifications[]` | Phía inverse / collection | — |
| `sign_request_comments` | `sign_request_comments[]` | Phía inverse / collection | — |
| `uploaded_attachments` | `document_attachments[]` | Phía inverse / collection | — |
| `initiated_usb_token_sessions` | `usb_token_signing_sessions[]` | Phía inverse / collection | — |

**Ràng buộc và index cấp bảng**

- `@@unique([id, tenant_id], map: "users_id_tenant_key")`

### `departments`

| Cột | Kiểu Prisma | Null | Khóa | Default / thuộc tính |
| --- | --- | :---: | --- | --- |
| `id` | `Int` | Không | PK | `@id @default(autoincrement())` |
| `tenant_id` | `Int` | Không | FK, UK | `—` |
| `code` | `String?` | Có | UK | `@db.VarChar(50)` |
| `name` | `String` | Không | — | `—` |
| `parent_id` | `Int?` | Có | FK | `—` |
| `manager_id` | `Int?` | Có | FK | `—` |
| `description` | `String?` | Có | — | `—` |
| `is_active` | `Boolean` | Không | — | `@default(true)` |
| `created_at` | `DateTime` | Không | — | `@default(now())` |

**Quan hệ**

| Field Prisma | Đích | FK cục bộ → cột đích | Xóa |
| --- | --- | --- | --- |
| `tenant` | `tenants` | `tenant_id` → `id` | — |
| `parent` | `departments?` | `parent_id` → `id` | — |
| `children` | `departments[]` | Phía inverse / collection | — |
| `manager` | `users?` | `manager_id` → `id` | — |
| `users` | `users[]` | Phía inverse / collection | — |
| `workflow_step_assignments` | `workflow_step_assignments[]` | Phía inverse / collection | — |
| `support_managers` | `department_support_managers[]` | Phía inverse / collection | — |
| `documents` | `documents[]` | Phía inverse / collection | — |

**Ràng buộc và index cấp bảng**

- `@@unique([tenant_id, code], name: "departments_tenant_id_code_key")`
- `@@unique([id, tenant_id], map: "departments_id_tenant_key")`

### `positions`

| Cột | Kiểu Prisma | Null | Khóa | Default / thuộc tính |
| --- | --- | :---: | --- | --- |
| `id` | `Int` | Không | PK | `@id @default(autoincrement())` |
| `tenant_id` | `Int` | Không | FK, UK | `—` |
| `code` | `String` | Không | UK | `@db.VarChar(50)` |
| `name` | `String` | Không | — | `—` |
| `description` | `String?` | Có | — | `—` |
| `level` | `Int?` | Có | — | `—` |
| `is_active` | `Boolean` | Không | — | `@default(true)` |
| `can_manage_department` | `Boolean` | Không | — | `@default(false)` |
| `created_at` | `DateTime` | Không | — | `@default(now())` |

**Quan hệ**

| Field Prisma | Đích | FK cục bộ → cột đích | Xóa |
| --- | --- | --- | --- |
| `tenant` | `tenants` | `tenant_id` → `id` | — |
| `users` | `users[]` | Phía inverse / collection | — |
| `workflow_step_assignments` | `workflow_step_assignments[]` | Phía inverse / collection | — |

**Ràng buộc và index cấp bảng**

- `@@unique([tenant_id, code])`
- `@@unique([id, tenant_id], map: "positions_id_tenant_key")`
- `@@index([tenant_id])`

### `department_support_managers`

| Cột | Kiểu Prisma | Null | Khóa | Default / thuộc tính |
| --- | --- | :---: | --- | --- |
| `id` | `Int` | Không | PK | `@id @default(autoincrement())` |
| `department_id` | `Int` | Không | FK, UK | `—` |
| `user_id` | `Int` | Không | FK, UK | `—` |
| `created_at` | `DateTime` | Không | — | `@default(now())` |

**Quan hệ**

| Field Prisma | Đích | FK cục bộ → cột đích | Xóa |
| --- | --- | --- | --- |
| `department` | `departments` | `department_id` → `id` | `Cascade` |
| `user` | `users` | `user_id` → `id` | `Cascade` |

**Ràng buộc và index cấp bảng**

- `@@unique([department_id, user_id])`
- `@@index([user_id])`

### `roles`

| Cột | Kiểu Prisma | Null | Khóa | Default / thuộc tính |
| --- | --- | :---: | --- | --- |
| `id` | `Int` | Không | PK | `@id @default(autoincrement())` |
| `tenant_id` | `Int` | Không | FK, UK | `—` |
| `name` | `String` | Không | UK | `—` |
| `description` | `String?` | Có | — | `—` |
| `is_system` | `Boolean` | Không | — | `@default(false)` |
| `created_at` | `DateTime` | Không | — | `@default(now())` |

**Quan hệ**

| Field Prisma | Đích | FK cục bộ → cột đích | Xóa |
| --- | --- | --- | --- |
| `tenant` | `tenants` | `tenant_id` → `id` | — |
| `user_roles` | `user_roles[]` | Phía inverse / collection | — |
| `role_permissions` | `role_permissions[]` | Phía inverse / collection | — |

**Ràng buộc và index cấp bảng**

- `@@unique([tenant_id, name])`

### `permissions`

| Cột | Kiểu Prisma | Null | Khóa | Default / thuộc tính |
| --- | --- | :---: | --- | --- |
| `id` | `Int` | Không | PK | `@id @default(autoincrement())` |
| `resource` | `String` | Không | UK | `—` |
| `action` | `String` | Không | UK | `—` |
| `description` | `String?` | Có | — | `—` |

**Quan hệ**

| Field Prisma | Đích | FK cục bộ → cột đích | Xóa |
| --- | --- | --- | --- |
| `role_permissions` | `role_permissions[]` | Phía inverse / collection | — |

**Ràng buộc và index cấp bảng**

- `@@unique([resource, action])`

### `role_permissions`

| Cột | Kiểu Prisma | Null | Khóa | Default / thuộc tính |
| --- | --- | :---: | --- | --- |
| `role_id` | `Int` | Không | PK, FK | `—` |
| `permission_id` | `Int` | Không | PK, FK | `—` |

**Quan hệ**

| Field Prisma | Đích | FK cục bộ → cột đích | Xóa |
| --- | --- | --- | --- |
| `role` | `roles` | `role_id` → `id` | `Cascade` |
| `permission` | `permissions` | `permission_id` → `id` | `Cascade` |

**Ràng buộc và index cấp bảng**

- `@@id([role_id, permission_id])`

### `user_roles`

| Cột | Kiểu Prisma | Null | Khóa | Default / thuộc tính |
| --- | --- | :---: | --- | --- |
| `user_id` | `Int` | Không | PK, FK | `—` |
| `role_id` | `Int` | Không | PK, FK | `—` |
| `assigned_at` | `DateTime` | Không | — | `@default(now())` |

**Quan hệ**

| Field Prisma | Đích | FK cục bộ → cột đích | Xóa |
| --- | --- | --- | --- |
| `user` | `users` | `user_id` → `id` | `Cascade` |
| `role` | `roles` | `role_id` → `id` | `Cascade` |

**Ràng buộc và index cấp bảng**

- `@@id([user_id, role_id])`

### `license`

| Cột | Kiểu Prisma | Null | Khóa | Default / thuộc tính |
| --- | --- | :---: | --- | --- |
| `id` | `Int` | Không | PK | `@id @default(autoincrement())` |
| `tenant` | `String?` | Có | — | `—` |
| `license_key` | `String?` | Có | — | `—` |
| `expire_date` | `DateTime?` | Có | — | `—` |
| `limit_user` | `Int?` | Có | — | `—` |
| `limit_docs` | `Int?` | Có | — | `—` |
| `signature` | `String?` | Có | — | `—` |

**Quan hệ**

Không có Prisma relation.

**Ràng buộc và index cấp bảng**

- Không khai báo `@@id`, `@@unique` hoặc `@@index` riêng.

### `password_reset_tokens`

| Cột | Kiểu Prisma | Null | Khóa | Default / thuộc tính |
| --- | --- | :---: | --- | --- |
| `id` | `Int` | Không | PK | `@id @default(autoincrement())` |
| `user_id` | `Int` | Không | FK | `—` |
| `token` | `String` | Không | UK | `@unique` |
| `expires_at` | `DateTime` | Không | — | `—` |
| `used_at` | `DateTime?` | Có | — | `—` |
| `created_at` | `DateTime` | Không | — | `@default(now())` |

**Quan hệ**

| Field Prisma | Đích | FK cục bộ → cột đích | Xóa |
| --- | --- | --- | --- |
| `user` | `users` | `user_id` → `id` | `Cascade` |

**Ràng buộc và index cấp bảng**

- `@@index([user_id])`
- `@@index([token])`
- `@@index([expires_at])`

### `refresh_sessions`

| Cột | Kiểu Prisma | Null | Khóa | Default / thuộc tính |
| --- | --- | :---: | --- | --- |
| `id` | `String` | Không | PK | `@id` |
| `family_id` | `String?` | Có | — | `—` |
| `user_id` | `Int` | Không | FK | `—` |
| `tenant_id` | `Int` | Không | — | `—` |
| `token_hash` | `String` | Không | UK | `@unique` |
| `expires_at` | `DateTime` | Không | — | `—` |
| `revoked_at` | `DateTime?` | Có | — | `—` |
| `replaced_by_id` | `String?` | Có | — | `—` |
| `created_at` | `DateTime` | Không | — | `@default(now())` |

**Quan hệ**

| Field Prisma | Đích | FK cục bộ → cột đích | Xóa |
| --- | --- | --- | --- |
| `user` | `users` | `user_id` → `id` | `Cascade` |

**Ràng buộc và index cấp bảng**

- `@@index([user_id, revoked_at])`
- `@@index([family_id, revoked_at])`
- `@@index([tenant_id, expires_at])`

## Hồ sơ, văn bản và phân loại

```mermaid
erDiagram
  documents {
    int id PK
    int tenant_id FK,UK
    int owner_id FK
    int document_type_id FK
    int department_id FK
    string file_path
    string original_file_name
    string signed_file_path
    string hash
    json artifact_metadata
    string status
    int version
    int root_document_id FK
    int supersedes_document_id FK
    int revision_no
    string revision_comment
    string source_kind
    string external_signature_status
    string document_number
    int numbering_rule_id
    string title
    string summary
    string priority_level
    string confidential_level
    string visibility_scope
    datetime effective_date
    datetime expiration_date
    datetime issued_date
    int sign_request_id FK,UK
    datetime created_at
    datetime archived_at
    int archived_by
    string archive_reason
    string previous_status
  }
  document_types {
    int id PK
    int tenant_id FK,UK
    string code UK
    string name
    string description
    boolean require_numbering
    int default_workflow_id FK
    boolean allow_workflow_override
    string category
    boolean is_active
    datetime created_at
  }
  numbering_rules {
    int id PK
    int tenant_id FK,UK
    int document_type_id FK,UK
    string pattern
    boolean reset_yearly
    int last_number
    int last_reset_year
    boolean is_active
    datetime created_at
  }
  external_organizations {
    int id PK
    int tenant_id FK,UK
    string name
    string code UK
    string category
    string address
    string phone
    string email
    string contact_person
    boolean is_active
    datetime created_at
  }
  document_tags {
    int document_id PK,FK
    string tag PK
    datetime created_at
  }
  document_permissions {
    int id PK
    int document_id FK,UK
    string permission_source UK
    string subject_type UK
    int subject_id UK
    int scope_department_id UK
    string scope
    json permissions_json
    json status_limit_json
    boolean can_read
    boolean can_edit
    boolean can_approve
    boolean can_share
    boolean can_delete
    int granted_by
    datetime granted_at
  }
  document_versions {
    int id PK
    int document_id FK,UK
    int version_no UK
    string file_path
    int file_size
    int uploaded_by
    datetime uploaded_at
    string comment
    string sha256
    string source_sha256
    string signing_method
    int signer_id
    int sign_request_id
    string usb_token_session_id UK
    string certificate_fingerprint
    datetime signing_time
    string validation_status
    json validation_summary
  }
  document_cc_emails {
    int id PK
    int document_id FK
    string email
    datetime sent_at
    datetime created_at
  }
  document_attachments {
    int id PK
    int document_id FK
    string file_name
    string file_path
    bigint file_size
    string file_type
    string attachment_kind
    string status
    int uploaded_by FK
    int comment_id FK
    int withdrawn_by
    datetime withdrawn_at
    string withdraw_reason
    datetime uploaded_at
  }
  document_tags }o--|| documents : "document_id"
  document_versions }o--|| documents : "document_id"
  document_attachments }o--|| documents : "document_id"
  document_permissions }o--|| documents : "document_id"
  numbering_rules }o--|| document_types : "document_type_id"
  document_cc_emails }o--|| documents : "document_id"
  documents }o--|| document_types : "document_type_id,tenant_id"
  documents }o--|| documents : "root_document_id"
  documents }o--|| documents : "supersedes_document_id"
```

### `documents`

| Cột | Kiểu Prisma | Null | Khóa | Default / thuộc tính |
| --- | --- | :---: | --- | --- |
| `id` | `Int` | Không | PK | `@id @default(autoincrement())` |
| `tenant_id` | `Int` | Không | FK, UK | `—` |
| `owner_id` | `Int?` | Có | FK | `—` |
| `document_type_id` | `Int?` | Có | FK | `—` |
| `department_id` | `Int?` | Có | FK | `—` |
| `file_path` | `String` | Không | — | `—` |
| `original_file_name` | `String?` | Có | — | `—` |
| `signed_file_path` | `String?` | Có | — | `—` |
| `hash` | `String?` | Có | — | `—` |
| `artifact_metadata` | `Json?` | Có | — | `—` |
| `status` | `String?` | Có | — | `—` |
| `version` | `Int` | Không | — | `@default(1)` |
| `root_document_id` | `Int?` | Có | FK | `—` |
| `supersedes_document_id` | `Int?` | Có | FK | `—` |
| `revision_no` | `Int` | Không | — | `@default(1)` |
| `revision_comment` | `String?` | Có | — | `—` |
| `source_kind` | `String` | Không | — | `@default("native")` |
| `external_signature_status` | `String?` | Có | — | `—` |
| `document_number` | `String?` | Có | — | `—` |
| `numbering_rule_id` | `Int?` | Có | — | `—` |
| `title` | `String?` | Có | — | `—` |
| `summary` | `String?` | Có | — | `—` |
| `priority_level` | `String?` | Có | — | `@default("normal")` |
| `confidential_level` | `String?` | Có | — | `@default("normal")` |
| `visibility_scope` | `String?` | Có | — | `@default("public")` |
| `effective_date` | `DateTime?` | Có | — | `—` |
| `expiration_date` | `DateTime?` | Có | — | `—` |
| `issued_date` | `DateTime?` | Có | — | `—` |
| `sign_request_id` | `Int?` | Có | FK, UK | `@unique` |
| `created_at` | `DateTime` | Không | — | `@default(now())` |
| `archived_at` | `DateTime?` | Có | — | `—` |
| `archived_by` | `Int?` | Có | — | `—` |
| `archive_reason` | `String?` | Có | — | `—` |
| `previous_status` | `String?` | Có | — | `—` |

**Quan hệ**

| Field Prisma | Đích | FK cục bộ → cột đích | Xóa |
| --- | --- | --- | --- |
| `tenant` | `tenants` | `tenant_id` → `id` | — |
| `owner` | `users?` | `owner_id` → `id`, `tenant_id` → `tenant_id` | — |
| `document_type` | `document_types?` | `document_type_id` → `id`, `tenant_id` → `tenant_id` | — |
| `department` | `departments?` | `department_id` → `id`, `tenant_id` → `tenant_id` | — |
| `sign_request` | `sign_requests?` | `sign_request_id` → `id`, `tenant_id` → `tenant_id` | — |
| `sign_requests` | `sign_requests[]` | Phía inverse / collection | — |
| `audit_logs` | `audit_logs[]` | Phía inverse / collection | — |
| `tags` | `document_tags[]` | Phía inverse / collection | — |
| `permissions` | `document_permissions[]` | Phía inverse / collection | — |
| `versions` | `document_versions[]` | Phía inverse / collection | — |
| `workflow_instances` | `workflow_instances[]` | Phía inverse / collection | — |
| `approvals` | `document_approvals[]` | Phía inverse / collection | — |
| `sign_fields` | `sign_request_fields[]` | Phía inverse / collection | — |
| `cc_emails` | `document_cc_emails[]` | Phía inverse / collection | — |
| `attachments` | `document_attachments[]` | Phía inverse / collection | — |
| `root_document` | `documents?` | `root_document_id` → `id` | — |
| `revisions` | `documents[]` | Phía inverse / collection | — |
| `supersedes_document` | `documents?` | `supersedes_document_id` → `id` | — |
| `superseded_by` | `documents[]` | Phía inverse / collection | — |
| `usb_token_signing_sessions` | `usb_token_signing_sessions[]` | Phía inverse / collection | — |

**Ràng buộc và index cấp bảng**

- `@@unique([id, tenant_id], map: "documents_id_tenant_key")`
- `@@unique([sign_request_id, tenant_id], map: "documents_sign_request_id_tenant_key")`
- `@@index([department_id])`
- `@@index([sign_request_id])`
- `@@index([tenant_id, archived_at])`
- `@@index([tenant_id, root_document_id, revision_no])`
- `@@index([tenant_id, expiration_date])`

### `document_types`

| Cột | Kiểu Prisma | Null | Khóa | Default / thuộc tính |
| --- | --- | :---: | --- | --- |
| `id` | `Int` | Không | PK | `@id @default(autoincrement())` |
| `tenant_id` | `Int` | Không | FK, UK | `—` |
| `code` | `String` | Không | UK | `—` |
| `name` | `String` | Không | — | `—` |
| `description` | `String?` | Có | — | `—` |
| `require_numbering` | `Boolean` | Không | — | `@default(true)` |
| `default_workflow_id` | `Int?` | Có | FK | `—` |
| `allow_workflow_override` | `Boolean` | Không | — | `@default(false)` |
| `category` | `String?` | Có | — | `—` |
| `is_active` | `Boolean` | Không | — | `@default(true)` |
| `created_at` | `DateTime` | Không | — | `@default(now())` |

**Quan hệ**

| Field Prisma | Đích | FK cục bộ → cột đích | Xóa |
| --- | --- | --- | --- |
| `tenant` | `tenants` | `tenant_id` → `id` | — |
| `documents` | `documents[]` | Phía inverse / collection | — |
| `numbering_rules` | `numbering_rules[]` | Phía inverse / collection | — |
| `workflows` | `workflows[]` | Phía inverse / collection | — |
| `default_workflow` | `workflows?` | `default_workflow_id` → `id` | — |

**Ràng buộc và index cấp bảng**

- `@@unique([tenant_id, code])`
- `@@unique([id, tenant_id], map: "document_types_id_tenant_key")`

### `numbering_rules`

| Cột | Kiểu Prisma | Null | Khóa | Default / thuộc tính |
| --- | --- | :---: | --- | --- |
| `id` | `Int` | Không | PK | `@id @default(autoincrement())` |
| `tenant_id` | `Int` | Không | FK, UK | `—` |
| `document_type_id` | `Int` | Không | FK, UK | `—` |
| `pattern` | `String` | Không | — | `—` |
| `reset_yearly` | `Boolean` | Không | — | `@default(true)` |
| `last_number` | `Int` | Không | — | `@default(0)` |
| `last_reset_year` | `Int?` | Có | — | `—` |
| `is_active` | `Boolean` | Không | — | `@default(true)` |
| `created_at` | `DateTime` | Không | — | `@default(now())` |

**Quan hệ**

| Field Prisma | Đích | FK cục bộ → cột đích | Xóa |
| --- | --- | --- | --- |
| `tenant` | `tenants` | `tenant_id` → `id` | — |
| `document_type` | `document_types` | `document_type_id` → `id` | — |

**Ràng buộc và index cấp bảng**

- `@@unique([tenant_id, document_type_id])`

### `external_organizations`

| Cột | Kiểu Prisma | Null | Khóa | Default / thuộc tính |
| --- | --- | :---: | --- | --- |
| `id` | `Int` | Không | PK | `@id @default(autoincrement())` |
| `tenant_id` | `Int` | Không | FK, UK | `—` |
| `name` | `String` | Không | — | `—` |
| `code` | `String?` | Có | UK | `—` |
| `category` | `String?` | Có | — | `—` |
| `address` | `String?` | Có | — | `—` |
| `phone` | `String?` | Có | — | `—` |
| `email` | `String?` | Có | — | `—` |
| `contact_person` | `String?` | Có | — | `—` |
| `is_active` | `Boolean` | Không | — | `@default(true)` |
| `created_at` | `DateTime` | Không | — | `@default(now())` |

**Quan hệ**

| Field Prisma | Đích | FK cục bộ → cột đích | Xóa |
| --- | --- | --- | --- |
| `tenant` | `tenants` | `tenant_id` → `id` | — |

**Ràng buộc và index cấp bảng**

- `@@unique([tenant_id, code])`

### `document_tags`

| Cột | Kiểu Prisma | Null | Khóa | Default / thuộc tính |
| --- | --- | :---: | --- | --- |
| `document_id` | `Int` | Không | PK, FK | `—` |
| `tag` | `String` | Không | PK | `—` |
| `created_at` | `DateTime` | Không | — | `@default(now())` |

**Quan hệ**

| Field Prisma | Đích | FK cục bộ → cột đích | Xóa |
| --- | --- | --- | --- |
| `document` | `documents` | `document_id` → `id` | `Cascade` |

**Ràng buộc và index cấp bảng**

- `@@id([document_id, tag])`

### `document_permissions`

| Cột | Kiểu Prisma | Null | Khóa | Default / thuộc tính |
| --- | --- | :---: | --- | --- |
| `id` | `Int` | Không | PK | `@id @default(autoincrement())` |
| `document_id` | `Int` | Không | FK, UK | `—` |
| `permission_source` | `String` | Không | UK | `@default("baseline")` |
| `subject_type` | `String` | Không | UK | `—` |
| `subject_id` | `Int` | Không | UK | `—` |
| `scope_department_id` | `Int` | Không | UK | `@default(0)` |
| `scope` | `String?` | Có | — | `@db.VarChar(50)` |
| `permissions_json` | `Json?` | Có | — | `—` |
| `status_limit_json` | `Json?` | Có | — | `—` |
| `can_read` | `Boolean` | Không | — | `@default(true)` |
| `can_edit` | `Boolean` | Không | — | `@default(false)` |
| `can_approve` | `Boolean` | Không | — | `@default(false)` |
| `can_share` | `Boolean` | Không | — | `@default(false)` |
| `can_delete` | `Boolean` | Không | — | `@default(false)` |
| `granted_by` | `Int?` | Có | — | `—` |
| `granted_at` | `DateTime` | Không | — | `@default(now())` |

**Quan hệ**

| Field Prisma | Đích | FK cục bộ → cột đích | Xóa |
| --- | --- | --- | --- |
| `document` | `documents` | `document_id` → `id` | `Cascade` |

**Ràng buộc và index cấp bảng**

- `@@unique([document_id, permission_source, subject_type, subject_id, scope_department_id], name: "document_permissions_lookup_key")`

### `document_versions`

| Cột | Kiểu Prisma | Null | Khóa | Default / thuộc tính |
| --- | --- | :---: | --- | --- |
| `id` | `Int` | Không | PK | `@id @default(autoincrement())` |
| `document_id` | `Int` | Không | FK, UK | `—` |
| `version_no` | `Int` | Không | UK | `—` |
| `file_path` | `String` | Không | — | `—` |
| `file_size` | `Int?` | Có | — | `—` |
| `uploaded_by` | `Int?` | Có | — | `—` |
| `uploaded_at` | `DateTime` | Không | — | `@default(now())` |
| `comment` | `String?` | Có | — | `—` |
| `sha256` | `String?` | Có | — | `—` |
| `source_sha256` | `String?` | Có | — | `—` |
| `signing_method` | `String?` | Có | — | `—` |
| `signer_id` | `Int?` | Có | — | `—` |
| `sign_request_id` | `Int?` | Có | — | `—` |
| `usb_token_session_id` | `String?` | Có | UK | `@unique` |
| `certificate_fingerprint` | `String?` | Có | — | `—` |
| `signing_time` | `DateTime?` | Có | — | `—` |
| `validation_status` | `String?` | Có | — | `—` |
| `validation_summary` | `Json?` | Có | — | `—` |

**Quan hệ**

| Field Prisma | Đích | FK cục bộ → cột đích | Xóa |
| --- | --- | --- | --- |
| `document` | `documents` | `document_id` → `id` | `Cascade` |
| `imported_usb_token_session` | `usb_token_signing_sessions?` | Phía inverse / collection | — |

**Ràng buộc và index cấp bảng**

- `@@unique([document_id, version_no])`

### `document_cc_emails`

| Cột | Kiểu Prisma | Null | Khóa | Default / thuộc tính |
| --- | --- | :---: | --- | --- |
| `id` | `Int` | Không | PK | `@id @default(autoincrement())` |
| `document_id` | `Int` | Không | FK | `—` |
| `email` | `String` | Không | — | `—` |
| `sent_at` | `DateTime?` | Có | — | `—` |
| `created_at` | `DateTime` | Không | — | `@default(now())` |

**Quan hệ**

| Field Prisma | Đích | FK cục bộ → cột đích | Xóa |
| --- | --- | --- | --- |
| `document` | `documents` | `document_id` → `id` | `Cascade` |

**Ràng buộc và index cấp bảng**

- `@@index([document_id])`

### `document_attachments`

| Cột | Kiểu Prisma | Null | Khóa | Default / thuộc tính |
| --- | --- | :---: | --- | --- |
| `id` | `Int` | Không | PK | `@id @default(autoincrement())` |
| `document_id` | `Int` | Không | FK | `—` |
| `file_name` | `String` | Không | — | `—` |
| `file_path` | `String` | Không | — | `—` |
| `file_size` | `BigInt?` | Có | — | `—` |
| `file_type` | `String?` | Có | — | `—` |
| `attachment_kind` | `String` | Không | — | `@default("SUPPLEMENTAL")` |
| `status` | `String` | Không | — | `@default("ACTIVE")` |
| `uploaded_by` | `Int?` | Có | FK | `—` |
| `comment_id` | `Int?` | Có | FK | `—` |
| `withdrawn_by` | `Int?` | Có | — | `—` |
| `withdrawn_at` | `DateTime?` | Có | — | `—` |
| `withdraw_reason` | `String?` | Có | — | `—` |
| `uploaded_at` | `DateTime` | Không | — | `@default(now())` |

**Quan hệ**

| Field Prisma | Đích | FK cục bộ → cột đích | Xóa |
| --- | --- | --- | --- |
| `document` | `documents` | `document_id` → `id` | `Cascade` |
| `uploader` | `users?` | `uploaded_by` → `id` | `SetNull` |
| `comment` | `sign_request_comments?` | `comment_id` → `id` | `Cascade` |

**Ràng buộc và index cấp bảng**

- `@@index([document_id])`
- `@@index([comment_id])`
- `@@index([status])`

## Workflow template và Runtime V2

```mermaid
erDiagram
  workflows {
    int id PK
    int tenant_id FK,UK
    string name UK
    string description
    int document_type_id FK
    boolean is_template
    int created_for_doc
    int based_on_template
    boolean is_active
    string approval_mode
    int created_by
    datetime created_at
  }
  workflow_blocks {
    int id PK
    int tenant_id FK,UK
    int workflow_id FK,UK
    int block_order UK
    string name
    workflowcompletionmode completion_mode
    int minimum_required
    datetime created_at
    datetime updated_at
  }
  workflow_steps {
    int id PK
    int tenant_id FK,UK
    int workflow_id FK,UK
    int workflow_block_id FK,UK
    int step_order UK
    int order_in_block UK
    string step_name
    string description
    int due_in_days
    boolean is_required
    json conditions
    workflowcompletionmode completion_mode
    int minimum_required
    workflowsteptype step_type
    datetime created_at
  }
  workflow_step_assignments {
    int id PK
    int tenant_id FK,UK
    int workflow_step_id FK
    workflowassignmenttype assignment_type
    int user_id FK
    int department_id FK
    int position_id FK
    string role_label
    int quantity
    datetime created_at
    datetime updated_at
  }
  workflow_instances {
    int id PK
    int tenant_id FK,UK
    int document_id FK,UK
    int workflow_id FK
    int current_step_id FK
    string status
    int run_number UK
    datetime started_at
    datetime completed_at
    datetime cancelled_at
    int created_by FK
    int template_version
    int workflow_template_id FK
    workflowinstancestatus runtime_status
    datetime created_at
    datetime updated_at
  }
  workflow_instance_blocks {
    int id PK
    int tenant_id FK,UK
    int workflow_instance_id FK,UK
    int source_workflow_block_id FK
    int block_order UK
    string name
    workflowcompletionmode completion_mode
    int minimum_required
    int eligible_count
    workflowblockstatus status
    datetime activated_at
    datetime completed_at
    datetime created_at
    datetime updated_at
  }
  workflow_instance_steps {
    int id PK
    int tenant_id FK,UK
    int workflow_instance_id FK,UK
    int workflow_instance_block_id FK,UK
    int source_workflow_step_id FK
    workflowsteptype step_type
    int step_order UK
    int order_in_block UK
    string name
    string description
    workflowinstancestepstatus status
    workflowcompletionmode completion_mode
    int minimum_required
    int eligible_count
    boolean counts_toward_policy
    boolean is_required
    int due_in_days
    datetime activated_at
    datetime completed_at
    datetime skipped_at
    string skip_reason
    datetime created_at
    datetime updated_at
  }
  workflow_instance_participants {
    int id PK
    int tenant_id FK,UK
    int workflow_instance_id FK
    int workflow_instance_step_id FK,UK
    workflowparticipanttype participant_type
    int user_id FK,UK
    string external_name
    string external_email
    string external_organization
    string role_label
    int source_assignment_id FK
    datetime created_at
  }
  workflow_tasks {
    int id PK
    int tenant_id FK
    int workflow_instance_id FK
    int workflow_instance_step_id FK,UK
    int workflow_instance_participant_id FK,UK
    workflowtaskstatus status
    datetime activated_at
    datetime completed_at
    datetime rejected_at
    datetime cancelled_at
    datetime due_at
    int attempt_count
    string completion_key
    boolean counts_toward_policy
    datetime skipped_at
    string skip_reason
    int sign_request_id FK
    datetime created_at
    datetime updated_at
  }
  document_approvals {
    int id PK
    int document_id FK
    int workflow_id FK
    int workflow_step_id FK
    int workflow_instance_id FK
    int approver_user_id FK
    string action
    string comment
    string signature_data
    string signature_type
    datetime acted_at
    datetime due_date
    int workflow_task_id FK,UK
    datetime created_at
  }
  workflow_instance_participants }o--|| workflow_instances : "workflow_instance_id,tenant_id"
  workflow_instance_participants }o--|| workflow_instance_steps : "workflow_instance_step_id,tenant_id"
  workflow_instance_participants }o--|| workflow_step_assignments : "source_assignment_id,tenant_id"
  workflow_tasks }o--|| workflow_instances : "workflow_instance_id,tenant_id"
  workflow_tasks }o--|| workflow_instance_steps : "workflow_instance_step_id,tenant_id"
  workflow_tasks }o--|| workflow_instance_participants : "workflow_instance_participant_id,tenant_id"
  document_approvals }o--|| workflows : "workflow_id"
  document_approvals }o--|| workflow_steps : "workflow_step_id"
  document_approvals }o--|| workflow_instances : "workflow_instance_id"
  document_approvals o|--|| workflow_tasks : "workflow_task_id"
  workflow_instances }o--|| workflows : "workflow_id"
  workflow_instances }o--|| workflow_steps : "current_step_id"
  workflow_instances }o--|| workflows : "workflow_template_id"
  workflow_instance_blocks }o--|| workflow_instances : "workflow_instance_id,tenant_id"
  workflow_instance_blocks }o--|| workflow_blocks : "source_workflow_block_id"
  workflow_steps }o--|| workflows : "workflow_id,tenant_id"
  workflow_steps }o--|| workflow_blocks : "workflow_block_id,tenant_id"
  workflow_step_assignments }o--|| workflow_steps : "workflow_step_id,tenant_id"
  workflow_instance_steps }o--|| workflow_instances : "workflow_instance_id,tenant_id"
  workflow_instance_steps }o--|| workflow_instance_blocks : "workflow_instance_block_id,tenant_id"
  workflow_instance_steps }o--|| workflow_steps : "source_workflow_step_id"
  workflow_blocks }o--|| workflows : "workflow_id,tenant_id"
```

### `workflows`

| Cột | Kiểu Prisma | Null | Khóa | Default / thuộc tính |
| --- | --- | :---: | --- | --- |
| `id` | `Int` | Không | PK | `@id @default(autoincrement())` |
| `tenant_id` | `Int` | Không | FK, UK | `—` |
| `name` | `String` | Không | UK | `—` |
| `description` | `String?` | Có | — | `—` |
| `document_type_id` | `Int?` | Có | FK | `—` |
| `is_template` | `Boolean` | Không | — | `@default(true)` |
| `created_for_doc` | `Int?` | Có | — | `—` |
| `based_on_template` | `Int?` | Có | — | `—` |
| `is_active` | `Boolean` | Không | — | `@default(true)` |
| `approval_mode` | `String` | Không | — | `@default("sequential")` |
| `created_by` | `Int?` | Có | — | `—` |
| `created_at` | `DateTime` | Không | — | `@default(now())` |

**Quan hệ**

| Field Prisma | Đích | FK cục bộ → cột đích | Xóa |
| --- | --- | --- | --- |
| `tenant` | `tenants` | `tenant_id` → `id` | — |
| `document_type` | `document_types?` | `document_type_id` → `id` | — |
| `steps` | `workflow_steps[]` | Phía inverse / collection | — |
| `blocks` | `workflow_blocks[]` | Phía inverse / collection | — |
| `instances` | `workflow_instances[]` | Phía inverse / collection | — |
| `template_instances` | `workflow_instances[]` | Phía inverse / collection | — |
| `approvals` | `document_approvals[]` | Phía inverse / collection | — |
| `as_default` | `document_types[]` | Phía inverse / collection | — |

**Ràng buộc và index cấp bảng**

- `@@unique([tenant_id, name])`
- `@@unique([id, tenant_id], map: "workflows_id_tenant_key")`

### `workflow_blocks`

| Cột | Kiểu Prisma | Null | Khóa | Default / thuộc tính |
| --- | --- | :---: | --- | --- |
| `id` | `Int` | Không | PK | `@id @default(autoincrement())` |
| `tenant_id` | `Int` | Không | FK, UK | `—` |
| `workflow_id` | `Int` | Không | FK, UK | `—` |
| `block_order` | `Int` | Không | UK | `—` |
| `name` | `String` | Không | — | `—` |
| `completion_mode` | `WorkflowCompletionMode` | Không | — | `@default(ALL)` |
| `minimum_required` | `Int?` | Có | — | `—` |
| `created_at` | `DateTime` | Không | — | `@default(now())` |
| `updated_at` | `DateTime` | Không | — | `@updatedAt` |

**Quan hệ**

| Field Prisma | Đích | FK cục bộ → cột đích | Xóa |
| --- | --- | --- | --- |
| `tenant` | `tenants` | `tenant_id` → `id` | `Cascade` |
| `workflow` | `workflows` | `workflow_id` → `id`, `tenant_id` → `tenant_id` | `Cascade` |
| `steps` | `workflow_steps[]` | Phía inverse / collection | — |
| `instance_snapshots` | `workflow_instance_blocks[]` | Phía inverse / collection | — |

**Ràng buộc và index cấp bảng**

- `@@unique([workflow_id, block_order])`
- `@@unique([id, tenant_id], map: "workflow_blocks_id_tenant_key")`
- `@@index([tenant_id, workflow_id, block_order])`

### `workflow_steps`

| Cột | Kiểu Prisma | Null | Khóa | Default / thuộc tính |
| --- | --- | :---: | --- | --- |
| `id` | `Int` | Không | PK | `@id @default(autoincrement())` |
| `tenant_id` | `Int` | Không | FK, UK | `—` |
| `workflow_id` | `Int` | Không | FK, UK | `—` |
| `workflow_block_id` | `Int` | Không | FK, UK | `—` |
| `step_order` | `Int` | Không | UK | `—` |
| `order_in_block` | `Int` | Không | UK | `@default(1)` |
| `step_name` | `String` | Không | — | `—` |
| `description` | `String?` | Có | — | `—` |
| `due_in_days` | `Int` | Không | — | `@default(3)` |
| `is_required` | `Boolean` | Không | — | `@default(true)` |
| `conditions` | `Json?` | Có | — | `—` |
| `completion_mode` | `WorkflowCompletionMode` | Không | — | `@default(ALL)` |
| `minimum_required` | `Int?` | Có | — | `—` |
| `step_type` | `WorkflowStepType` | Không | — | `—` |
| `created_at` | `DateTime` | Không | — | `@default(now())` |

**Quan hệ**

| Field Prisma | Đích | FK cục bộ → cột đích | Xóa |
| --- | --- | --- | --- |
| `tenant` | `tenants` | `tenant_id` → `id` | `Cascade` |
| `workflow` | `workflows` | `workflow_id` → `id`, `tenant_id` → `tenant_id` | `Cascade` |
| `block` | `workflow_blocks` | `workflow_block_id` → `id`, `tenant_id` → `tenant_id` | `Cascade` |
| `approvals` | `document_approvals[]` | Phía inverse / collection | — |
| `instances` | `workflow_instances[]` | Phía inverse / collection | — |
| `assignments` | `workflow_step_assignments[]` | Phía inverse / collection | — |
| `instance_step_snapshots` | `workflow_instance_steps[]` | Phía inverse / collection | — |

**Ràng buộc và index cấp bảng**

- `@@unique([workflow_id, step_order])`
- `@@unique([workflow_block_id, order_in_block])`
- `@@unique([id, tenant_id], map: "workflow_steps_id_tenant_key")`
- `@@index([tenant_id, workflow_id])`

### `workflow_step_assignments`

| Cột | Kiểu Prisma | Null | Khóa | Default / thuộc tính |
| --- | --- | :---: | --- | --- |
| `id` | `Int` | Không | PK | `@id @default(autoincrement())` |
| `tenant_id` | `Int` | Không | FK, UK | `—` |
| `workflow_step_id` | `Int` | Không | FK | `—` |
| `assignment_type` | `WorkflowAssignmentType` | Không | — | `—` |
| `user_id` | `Int?` | Có | FK | `—` |
| `department_id` | `Int?` | Có | FK | `—` |
| `position_id` | `Int?` | Có | FK | `—` |
| `role_label` | `String?` | Có | — | `—` |
| `quantity` | `Int?` | Có | — | `—` |
| `created_at` | `DateTime` | Không | — | `@default(now())` |
| `updated_at` | `DateTime` | Không | — | `@updatedAt` |

**Quan hệ**

| Field Prisma | Đích | FK cục bộ → cột đích | Xóa |
| --- | --- | --- | --- |
| `tenant` | `tenants` | `tenant_id` → `id` | `Cascade` |
| `workflow_step` | `workflow_steps` | `workflow_step_id` → `id`, `tenant_id` → `tenant_id` | `Cascade` |
| `user` | `users?` | `user_id` → `id`, `tenant_id` → `tenant_id` | — |
| `department` | `departments?` | `department_id` → `id`, `tenant_id` → `tenant_id` | — |
| `position` | `positions?` | `position_id` → `id`, `tenant_id` → `tenant_id` | — |
| `participants` | `workflow_instance_participants[]` | Phía inverse / collection | — |

**Ràng buộc và index cấp bảng**

- `@@unique([id, tenant_id], map: "workflow_step_assignments_id_tenant_key")`
- `@@index([tenant_id, workflow_step_id])`
- `@@index([tenant_id, assignment_type])`

### `workflow_instances`

| Cột | Kiểu Prisma | Null | Khóa | Default / thuộc tính |
| --- | --- | :---: | --- | --- |
| `id` | `Int` | Không | PK | `@id @default(autoincrement())` |
| `tenant_id` | `Int?` | Có | FK, UK | `—` |
| `document_id` | `Int` | Không | FK, UK | `—` |
| `workflow_id` | `Int` | Không | FK | `—` |
| `current_step_id` | `Int?` | Có | FK | `—` |
| `status` | `String` | Không | — | `@default("in_progress")` |
| `run_number` | `Int` | Không | UK | `@default(1)` |
| `started_at` | `DateTime` | Không | — | `@default(now())` |
| `completed_at` | `DateTime?` | Có | — | `—` |
| `cancelled_at` | `DateTime?` | Có | — | `—` |
| `created_by` | `Int?` | Có | FK | `—` |
| `template_version` | `Int?` | Có | — | `—` |
| `workflow_template_id` | `Int?` | Có | FK | `—` |
| `runtime_status` | `WorkflowInstanceStatus?` | Có | — | `—` |
| `created_at` | `DateTime` | Không | — | `@default(now())` |
| `updated_at` | `DateTime` | Không | — | `@default(now()) @updatedAt` |

**Quan hệ**

| Field Prisma | Đích | FK cục bộ → cột đích | Xóa |
| --- | --- | --- | --- |
| `tenant` | `tenants?` | `tenant_id` → `id` | — |
| `document` | `documents` | `document_id` → `id` | — |
| `workflow` | `workflows` | `workflow_id` → `id` | — |
| `current_step` | `workflow_steps?` | `current_step_id` → `id` | — |
| `workflow_template` | `workflows?` | `workflow_template_id` → `id` | — |
| `creator` | `users?` | `created_by` → `id` | — |
| `approvals` | `document_approvals[]` | Phía inverse / collection | — |
| `instance_steps` | `workflow_instance_steps[]` | Phía inverse / collection | — |
| `instance_blocks` | `workflow_instance_blocks[]` | Phía inverse / collection | — |
| `participants` | `workflow_instance_participants[]` | Phía inverse / collection | — |
| `tasks` | `workflow_tasks[]` | Phía inverse / collection | — |

**Ràng buộc và index cấp bảng**

- `@@unique([document_id, run_number])`
- `@@unique([id, tenant_id], map: "workflow_instances_id_tenant_key")`
- `@@index([document_id, status])`
- `@@index([tenant_id, document_id])`
- `@@index([tenant_id, runtime_status])`

### `workflow_instance_blocks`

| Cột | Kiểu Prisma | Null | Khóa | Default / thuộc tính |
| --- | --- | :---: | --- | --- |
| `id` | `Int` | Không | PK | `@id @default(autoincrement())` |
| `tenant_id` | `Int` | Không | FK, UK | `—` |
| `workflow_instance_id` | `Int` | Không | FK, UK | `—` |
| `source_workflow_block_id` | `Int?` | Có | FK | `—` |
| `block_order` | `Int` | Không | UK | `—` |
| `name` | `String` | Không | — | `—` |
| `completion_mode` | `WorkflowCompletionMode` | Không | — | `—` |
| `minimum_required` | `Int?` | Có | — | `—` |
| `eligible_count` | `Int` | Không | — | `—` |
| `status` | `WorkflowBlockStatus` | Không | — | `@default(PENDING)` |
| `activated_at` | `DateTime?` | Có | — | `—` |
| `completed_at` | `DateTime?` | Có | — | `—` |
| `created_at` | `DateTime` | Không | — | `@default(now())` |
| `updated_at` | `DateTime` | Không | — | `@updatedAt` |

**Quan hệ**

| Field Prisma | Đích | FK cục bộ → cột đích | Xóa |
| --- | --- | --- | --- |
| `tenant` | `tenants` | `tenant_id` → `id` | `Cascade` |
| `workflow_instance` | `workflow_instances` | `workflow_instance_id` → `id`, `tenant_id` → `tenant_id` | `Cascade` |
| `source_workflow_block` | `workflow_blocks?` | `source_workflow_block_id` → `id` | `SetNull` |
| `steps` | `workflow_instance_steps[]` | Phía inverse / collection | — |

**Ràng buộc và index cấp bảng**

- `@@unique([workflow_instance_id, block_order])`
- `@@unique([id, tenant_id], map: "workflow_instance_blocks_id_tenant_key")`
- `@@index([tenant_id, workflow_instance_id, block_order])`
- `@@index([tenant_id, status])`

### `workflow_instance_steps`

| Cột | Kiểu Prisma | Null | Khóa | Default / thuộc tính |
| --- | --- | :---: | --- | --- |
| `id` | `Int` | Không | PK | `@id @default(autoincrement())` |
| `tenant_id` | `Int` | Không | FK, UK | `—` |
| `workflow_instance_id` | `Int` | Không | FK, UK | `—` |
| `workflow_instance_block_id` | `Int` | Không | FK, UK | `—` |
| `source_workflow_step_id` | `Int?` | Có | FK | `—` |
| `step_type` | `WorkflowStepType` | Không | — | `—` |
| `step_order` | `Int` | Không | UK | `—` |
| `order_in_block` | `Int` | Không | UK | `@default(1)` |
| `name` | `String` | Không | — | `—` |
| `description` | `String?` | Có | — | `—` |
| `status` | `WorkflowInstanceStepStatus` | Không | — | `@default(PENDING)` |
| `completion_mode` | `WorkflowCompletionMode` | Không | — | `@default(ALL)` |
| `minimum_required` | `Int?` | Có | — | `—` |
| `eligible_count` | `Int` | Không | — | `—` |
| `counts_toward_policy` | `Boolean` | Không | — | `@default(true)` |
| `is_required` | `Boolean` | Không | — | `@default(true)` |
| `due_in_days` | `Int?` | Có | — | `—` |
| `activated_at` | `DateTime?` | Có | — | `—` |
| `completed_at` | `DateTime?` | Có | — | `—` |
| `skipped_at` | `DateTime?` | Có | — | `—` |
| `skip_reason` | `String?` | Có | — | `—` |
| `created_at` | `DateTime` | Không | — | `@default(now())` |
| `updated_at` | `DateTime` | Không | — | `@updatedAt` |

**Quan hệ**

| Field Prisma | Đích | FK cục bộ → cột đích | Xóa |
| --- | --- | --- | --- |
| `tenant` | `tenants` | `tenant_id` → `id` | `Cascade` |
| `workflow_instance` | `workflow_instances` | `workflow_instance_id` → `id`, `tenant_id` → `tenant_id` | `Cascade` |
| `workflow_instance_block` | `workflow_instance_blocks` | `workflow_instance_block_id` → `id`, `tenant_id` → `tenant_id` | `Cascade` |
| `source_workflow_step` | `workflow_steps?` | `source_workflow_step_id` → `id` | — |
| `participants` | `workflow_instance_participants[]` | Phía inverse / collection | — |
| `tasks` | `workflow_tasks[]` | Phía inverse / collection | — |

**Ràng buộc và index cấp bảng**

- `@@unique([workflow_instance_id, step_order])`
- `@@unique([workflow_instance_block_id, order_in_block])`
- `@@unique([id, tenant_id], map: "workflow_instance_steps_id_tenant_key")`
- `@@index([tenant_id, workflow_instance_id, step_order])`
- `@@index([tenant_id, status])`

### `workflow_instance_participants`

| Cột | Kiểu Prisma | Null | Khóa | Default / thuộc tính |
| --- | --- | :---: | --- | --- |
| `id` | `Int` | Không | PK | `@id @default(autoincrement())` |
| `tenant_id` | `Int` | Không | FK, UK | `—` |
| `workflow_instance_id` | `Int` | Không | FK | `—` |
| `workflow_instance_step_id` | `Int` | Không | FK, UK | `—` |
| `participant_type` | `WorkflowParticipantType` | Không | — | `—` |
| `user_id` | `Int?` | Có | FK, UK | `—` |
| `external_name` | `String?` | Có | — | `—` |
| `external_email` | `String?` | Có | — | `—` |
| `external_organization` | `String?` | Có | — | `—` |
| `role_label` | `String?` | Có | — | `—` |
| `source_assignment_id` | `Int?` | Có | FK | `—` |
| `created_at` | `DateTime` | Không | — | `@default(now())` |

**Quan hệ**

| Field Prisma | Đích | FK cục bộ → cột đích | Xóa |
| --- | --- | --- | --- |
| `tenant` | `tenants` | `tenant_id` → `id` | `Cascade` |
| `workflow_instance` | `workflow_instances` | `workflow_instance_id` → `id`, `tenant_id` → `tenant_id` | `Cascade` |
| `workflow_instance_step` | `workflow_instance_steps` | `workflow_instance_step_id` → `id`, `tenant_id` → `tenant_id` | `Cascade` |
| `user` | `users?` | `user_id` → `id`, `tenant_id` → `tenant_id` | — |
| `source_assignment` | `workflow_step_assignments?` | `source_assignment_id` → `id`, `tenant_id` → `tenant_id` | — |
| `tasks` | `workflow_tasks[]` | Phía inverse / collection | — |

**Ràng buộc và index cấp bảng**

- `@@unique([workflow_instance_step_id, user_id])`
- `@@unique([id, tenant_id], map: "workflow_instance_participants_id_tenant_key")`
- `@@index([tenant_id, workflow_instance_id], map: "workflow_instance_participants_tenant_instance_idx")`
- `@@index([tenant_id, workflow_instance_step_id], map: "workflow_instance_participants_tenant_step_idx")`
- `@@index([tenant_id, user_id], map: "workflow_instance_participants_tenant_user_idx")`

### `workflow_tasks`

| Cột | Kiểu Prisma | Null | Khóa | Default / thuộc tính |
| --- | --- | :---: | --- | --- |
| `id` | `Int` | Không | PK | `@id @default(autoincrement())` |
| `tenant_id` | `Int` | Không | FK | `—` |
| `workflow_instance_id` | `Int` | Không | FK | `—` |
| `workflow_instance_step_id` | `Int` | Không | FK, UK | `—` |
| `workflow_instance_participant_id` | `Int` | Không | FK, UK | `—` |
| `status` | `WorkflowTaskStatus` | Không | — | `@default(PENDING)` |
| `activated_at` | `DateTime?` | Có | — | `—` |
| `completed_at` | `DateTime?` | Có | — | `—` |
| `rejected_at` | `DateTime?` | Có | — | `—` |
| `cancelled_at` | `DateTime?` | Có | — | `—` |
| `due_at` | `DateTime?` | Có | — | `—` |
| `attempt_count` | `Int` | Không | — | `@default(0)` |
| `completion_key` | `String?` | Có | — | `—` |
| `counts_toward_policy` | `Boolean` | Không | — | `@default(true)` |
| `skipped_at` | `DateTime?` | Có | — | `—` |
| `skip_reason` | `String?` | Có | — | `—` |
| `sign_request_id` | `Int?` | Có | FK | `—` |
| `created_at` | `DateTime` | Không | — | `@default(now())` |
| `updated_at` | `DateTime` | Không | — | `@updatedAt` |

**Quan hệ**

| Field Prisma | Đích | FK cục bộ → cột đích | Xóa |
| --- | --- | --- | --- |
| `tenant` | `tenants` | `tenant_id` → `id` | `Cascade` |
| `workflow_instance` | `workflow_instances` | `workflow_instance_id` → `id`, `tenant_id` → `tenant_id` | `Cascade` |
| `workflow_instance_step` | `workflow_instance_steps` | `workflow_instance_step_id` → `id`, `tenant_id` → `tenant_id` | `Cascade` |
| `participant` | `workflow_instance_participants` | `workflow_instance_participant_id` → `id`, `tenant_id` → `tenant_id` | `Cascade` |
| `sign_request` | `sign_requests?` | `sign_request_id` → `id` | `SetNull` |
| `approval_detail` | `document_approvals?` | Phía inverse / collection | — |
| `signer` | `signers?` | Phía inverse / collection | — |
| `usb_token_sessions` | `usb_token_signing_sessions[]` | Phía inverse / collection | — |

**Ràng buộc và index cấp bảng**

- `@@unique([workflow_instance_step_id, workflow_instance_participant_id])`
- `@@index([tenant_id, workflow_instance_id, status])`
- `@@index([tenant_id, workflow_instance_participant_id, status])`
- `@@index([tenant_id, status, due_at])`
- `@@index([tenant_id, sign_request_id])`

### `document_approvals`

| Cột | Kiểu Prisma | Null | Khóa | Default / thuộc tính |
| --- | --- | :---: | --- | --- |
| `id` | `Int` | Không | PK | `@id @default(autoincrement())` |
| `document_id` | `Int` | Không | FK | `—` |
| `workflow_id` | `Int` | Không | FK | `—` |
| `workflow_step_id` | `Int` | Không | FK | `—` |
| `workflow_instance_id` | `Int` | Không | FK | `—` |
| `approver_user_id` | `Int` | Không | FK | `—` |
| `action` | `String` | Không | — | `@default("pending")` |
| `comment` | `String?` | Có | — | `—` |
| `signature_data` | `String?` | Có | — | `—` |
| `signature_type` | `String?` | Có | — | `—` |
| `acted_at` | `DateTime?` | Có | — | `—` |
| `due_date` | `DateTime?` | Có | — | `—` |
| `workflow_task_id` | `Int?` | Có | FK, UK | `@unique` |
| `created_at` | `DateTime` | Không | — | `@default(now())` |

**Quan hệ**

| Field Prisma | Đích | FK cục bộ → cột đích | Xóa |
| --- | --- | --- | --- |
| `document` | `documents` | `document_id` → `id` | — |
| `workflow` | `workflows` | `workflow_id` → `id` | — |
| `workflow_step` | `workflow_steps` | `workflow_step_id` → `id` | — |
| `workflow_instance` | `workflow_instances` | `workflow_instance_id` → `id` | — |
| `approver` | `users` | `approver_user_id` → `id` | — |
| `workflow_task` | `workflow_tasks?` | `workflow_task_id` → `id` | `SetNull` |

**Ràng buộc và index cấp bảng**

- `@@index([workflow_instance_id])`

## Ký điện tử, trường ký và USB Token

```mermaid
erDiagram
  sign_requests {
    int id PK
    int tenant_id FK,UK
    int document_id FK
    string title
    string message
    string workflow_type
    string status
    datetime deadline
    boolean auto_created
    string cancellation_reason
    datetime cancelled_at
    int cancelled_by
    datetime created_at
    datetime archived_at
    int archived_by
    string archive_reason
    string previous_status
  }
  sign_request_comments {
    int id PK
    int tenant_id FK
    int sign_request_id FK
    int user_id FK
    string body
    datetime created_at
    datetime updated_at
    datetime edited_at
    datetime deleted_at
    int deleted_by
  }
  signers {
    int id PK
    int sign_request_id FK
    int workflow_task_id FK,UK
    int user_id FK
    string email
    string name
    string role
    int signing_order
    boolean is_internal
    string status
    string otp
    datetime otp_expire
    datetime otp_sent_at
    datetime otp_verified_at
    int otp_attempt_count
    datetime signed_at
    json position_data
    string signing_token UK
    string signature_data
    string signature_type
    string signing_method
    string ip_address
    string user_agent
  }
  sign_request_fields {
    int id PK
    int sign_request_id FK
    int document_id FK
    int assigned_signer_id FK
    string type
    int page
    float x
    float y
    float width
    float height
    boolean required
    string label
    string placeholder
    boolean read_only
    json appearance_config
    datetime created_at
  }
  sign_request_field_values {
    int id PK
    int field_id FK,UK
    int signer_id FK,UK
    json value
    datetime filled_at
  }
  usb_token_signing_sessions {
    string id PK
    int tenant_id FK
    int document_id FK
    int sign_request_id FK
    int signer_id FK
    int workflow_task_id FK
    int field_id FK
    int initiated_by FK
    string status
    string source_storage_key
    int source_version_no
    string source_sha256
    int source_size_bytes
    json appearance_manifest
    string appearance_manifest_sha256
    string activation_token_hash
    string agent_token_hash
    datetime agent_token_expires_at
    datetime expires_at
    string result_storage_key
    string result_sha256
    int result_size_bytes
    string certificate_subject
    string certificate_issuer
    string certificate_serial
    string certificate_fingerprint
    datetime signing_time
    string validation_status
    string validation_summary
    int attempt_count
    int version
    datetime created_at
    datetime updated_at
    datetime activated_at
    datetime result_received_at
    datetime validation_started_at
    datetime imported_at
    int result_version_id FK,UK
    datetime completed_at
    datetime failed_at
    datetime cancelled_at
    string error_code
    string error_message
  }
  signers }o--|| sign_requests : "sign_request_id"
  sign_request_comments }o--|| sign_requests : "sign_request_id"
  sign_request_fields }o--|| sign_requests : "sign_request_id"
  sign_request_fields }o--|| signers : "assigned_signer_id"
  usb_token_signing_sessions }o--|| sign_requests : "sign_request_id"
  usb_token_signing_sessions }o--|| signers : "signer_id"
  usb_token_signing_sessions }o--|| sign_request_fields : "field_id"
  sign_request_field_values }o--|| sign_request_fields : "field_id"
  sign_request_field_values }o--|| signers : "signer_id"
```

### `sign_requests`

| Cột | Kiểu Prisma | Null | Khóa | Default / thuộc tính |
| --- | --- | :---: | --- | --- |
| `id` | `Int` | Không | PK | `@id @default(autoincrement())` |
| `tenant_id` | `Int` | Không | FK, UK | `—` |
| `document_id` | `Int` | Không | FK | `—` |
| `title` | `String?` | Có | — | `—` |
| `message` | `String?` | Có | — | `—` |
| `workflow_type` | `String?` | Có | — | `—` |
| `status` | `String?` | Có | — | `—` |
| `deadline` | `DateTime?` | Có | — | `—` |
| `auto_created` | `Boolean` | Không | — | `@default(false)` |
| `cancellation_reason` | `String?` | Có | — | `—` |
| `cancelled_at` | `DateTime?` | Có | — | `—` |
| `cancelled_by` | `Int?` | Có | — | `—` |
| `created_at` | `DateTime` | Không | — | `@default(now())` |
| `archived_at` | `DateTime?` | Có | — | `—` |
| `archived_by` | `Int?` | Có | — | `—` |
| `archive_reason` | `String?` | Có | — | `—` |
| `previous_status` | `String?` | Có | — | `—` |

**Quan hệ**

| Field Prisma | Đích | FK cục bộ → cột đích | Xóa |
| --- | --- | --- | --- |
| `tenant` | `tenants` | `tenant_id` → `id` | — |
| `document` | `documents` | `document_id` → `id`, `tenant_id` → `tenant_id` | — |
| `linked_document` | `documents?` | Phía inverse / collection | — |
| `signers` | `signers[]` | Phía inverse / collection | — |
| `fields` | `sign_request_fields[]` | Phía inverse / collection | — |
| `comments` | `sign_request_comments[]` | Phía inverse / collection | — |
| `usb_token_signing_sessions` | `usb_token_signing_sessions[]` | Phía inverse / collection | — |
| `workflow_tasks` | `workflow_tasks[]` | Phía inverse / collection | — |

**Ràng buộc và index cấp bảng**

- `@@unique([id, tenant_id], map: "sign_requests_id_tenant_key")`
- `@@index([tenant_id, archived_at])`

### `sign_request_comments`

| Cột | Kiểu Prisma | Null | Khóa | Default / thuộc tính |
| --- | --- | :---: | --- | --- |
| `id` | `Int` | Không | PK | `@id @default(autoincrement())` |
| `tenant_id` | `Int` | Không | FK | `—` |
| `sign_request_id` | `Int` | Không | FK | `—` |
| `user_id` | `Int?` | Có | FK | `—` |
| `body` | `String` | Không | — | `—` |
| `created_at` | `DateTime` | Không | — | `@default(now())` |
| `updated_at` | `DateTime` | Không | — | `@updatedAt` |
| `edited_at` | `DateTime?` | Có | — | `—` |
| `deleted_at` | `DateTime?` | Có | — | `—` |
| `deleted_by` | `Int?` | Có | — | `—` |

**Quan hệ**

| Field Prisma | Đích | FK cục bộ → cột đích | Xóa |
| --- | --- | --- | --- |
| `tenant` | `tenants` | `tenant_id` → `id` | — |
| `sign_request` | `sign_requests` | `sign_request_id` → `id` | `Cascade` |
| `user` | `users?` | `user_id` → `id` | `SetNull` |
| `attachments` | `document_attachments[]` | Phía inverse / collection | — |

**Ràng buộc và index cấp bảng**

- `@@index([tenant_id, sign_request_id])`
- `@@index([user_id])`

### `signers`

| Cột | Kiểu Prisma | Null | Khóa | Default / thuộc tính |
| --- | --- | :---: | --- | --- |
| `id` | `Int` | Không | PK | `@id @default(autoincrement())` |
| `sign_request_id` | `Int` | Không | FK | `—` |
| `workflow_task_id` | `Int?` | Có | FK, UK | `@unique` |
| `user_id` | `Int?` | Có | FK | `—` |
| `email` | `String?` | Có | — | `—` |
| `name` | `String?` | Có | — | `—` |
| `role` | `String?` | Có | — | `—` |
| `signing_order` | `Int?` | Có | — | `—` |
| `is_internal` | `Boolean` | Không | — | `@default(false)` |
| `status` | `String?` | Có | — | `—` |
| `otp` | `String?` | Có | — | `—` |
| `otp_expire` | `DateTime?` | Có | — | `—` |
| `otp_sent_at` | `DateTime?` | Có | — | `—` |
| `otp_verified_at` | `DateTime?` | Có | — | `—` |
| `otp_attempt_count` | `Int` | Không | — | `@default(0)` |
| `signed_at` | `DateTime?` | Có | — | `—` |
| `position_data` | `Json?` | Có | — | `—` |
| `signing_token` | `String?` | Có | UK | `@unique` |
| `signature_data` | `String?` | Có | — | `—` |
| `signature_type` | `String?` | Có | — | `—` |
| `signing_method` | `String?` | Có | — | `—` |
| `ip_address` | `String?` | Có | — | `—` |
| `user_agent` | `String?` | Có | — | `—` |

**Quan hệ**

| Field Prisma | Đích | FK cục bộ → cột đích | Xóa |
| --- | --- | --- | --- |
| `sign_request` | `sign_requests` | `sign_request_id` → `id` | — |
| `workflow_task` | `workflow_tasks?` | `workflow_task_id` → `id` | `SetNull` |
| `user` | `users?` | `user_id` → `id` | — |
| `assigned_fields` | `sign_request_fields[]` | Phía inverse / collection | — |
| `field_values` | `sign_request_field_values[]` | Phía inverse / collection | — |
| `usb_token_signing_sessions` | `usb_token_signing_sessions[]` | Phía inverse / collection | — |

**Ràng buộc và index cấp bảng**

- Không khai báo `@@id`, `@@unique` hoặc `@@index` riêng.

### `sign_request_fields`

| Cột | Kiểu Prisma | Null | Khóa | Default / thuộc tính |
| --- | --- | :---: | --- | --- |
| `id` | `Int` | Không | PK | `@id @default(autoincrement())` |
| `sign_request_id` | `Int` | Không | FK | `—` |
| `document_id` | `Int` | Không | FK | `—` |
| `assigned_signer_id` | `Int?` | Có | FK | `—` |
| `type` | `String` | Không | — | `—` |
| `page` | `Int` | Không | — | `—` |
| `x` | `Float` | Không | — | `—` |
| `y` | `Float` | Không | — | `—` |
| `width` | `Float?` | Có | — | `—` |
| `height` | `Float?` | Có | — | `—` |
| `required` | `Boolean` | Không | — | `@default(true)` |
| `label` | `String?` | Có | — | `—` |
| `placeholder` | `String?` | Có | — | `—` |
| `read_only` | `Boolean` | Không | — | `@default(false)` |
| `appearance_config` | `Json?` | Có | — | `—` |
| `created_at` | `DateTime` | Không | — | `@default(now())` |

**Quan hệ**

| Field Prisma | Đích | FK cục bộ → cột đích | Xóa |
| --- | --- | --- | --- |
| `sign_request` | `sign_requests` | `sign_request_id` → `id` | `Cascade` |
| `document` | `documents` | `document_id` → `id` | `Cascade` |
| `assigned_signer` | `signers?` | `assigned_signer_id` → `id` | `SetNull` |
| `values` | `sign_request_field_values[]` | Phía inverse / collection | — |
| `usb_token_signing_sessions` | `usb_token_signing_sessions[]` | Phía inverse / collection | — |

**Ràng buộc và index cấp bảng**

- `@@index([sign_request_id])`
- `@@index([document_id])`

### `sign_request_field_values`

| Cột | Kiểu Prisma | Null | Khóa | Default / thuộc tính |
| --- | --- | :---: | --- | --- |
| `id` | `Int` | Không | PK | `@id @default(autoincrement())` |
| `field_id` | `Int` | Không | FK, UK | `—` |
| `signer_id` | `Int` | Không | FK, UK | `—` |
| `value` | `Json` | Không | — | `—` |
| `filled_at` | `DateTime` | Không | — | `@default(now())` |

**Quan hệ**

| Field Prisma | Đích | FK cục bộ → cột đích | Xóa |
| --- | --- | --- | --- |
| `field` | `sign_request_fields` | `field_id` → `id` | `Cascade` |
| `signer` | `signers` | `signer_id` → `id` | `Cascade` |

**Ràng buộc và index cấp bảng**

- `@@unique([field_id, signer_id], name: "field_id_signer_id")`
- `@@index([field_id])`
- `@@index([signer_id])`

### `usb_token_signing_sessions`

| Cột | Kiểu Prisma | Null | Khóa | Default / thuộc tính |
| --- | --- | :---: | --- | --- |
| `id` | `String` | Không | PK | `@id @default(cuid())` |
| `tenant_id` | `Int` | Không | FK | `—` |
| `document_id` | `Int` | Không | FK | `—` |
| `sign_request_id` | `Int` | Không | FK | `—` |
| `signer_id` | `Int` | Không | FK | `—` |
| `workflow_task_id` | `Int?` | Có | FK | `—` |
| `field_id` | `Int` | Không | FK | `—` |
| `initiated_by` | `Int` | Không | FK | `—` |
| `status` | `String` | Không | — | `@default("issued")` |
| `source_storage_key` | `String` | Không | — | `—` |
| `source_version_no` | `Int` | Không | — | `@default(0)` |
| `source_sha256` | `String` | Không | — | `—` |
| `source_size_bytes` | `Int` | Không | — | `—` |
| `appearance_manifest` | `Json` | Không | — | `—` |
| `appearance_manifest_sha256` | `String` | Không | — | `—` |
| `activation_token_hash` | `String` | Không | — | `—` |
| `agent_token_hash` | `String?` | Có | — | `—` |
| `agent_token_expires_at` | `DateTime?` | Có | — | `—` |
| `expires_at` | `DateTime` | Không | — | `—` |
| `result_storage_key` | `String?` | Có | — | `—` |
| `result_sha256` | `String?` | Có | — | `—` |
| `result_size_bytes` | `Int?` | Có | — | `—` |
| `certificate_subject` | `String?` | Có | — | `—` |
| `certificate_issuer` | `String?` | Có | — | `—` |
| `certificate_serial` | `String?` | Có | — | `—` |
| `certificate_fingerprint` | `String?` | Có | — | `—` |
| `signing_time` | `DateTime?` | Có | — | `—` |
| `validation_status` | `String?` | Có | — | `—` |
| `validation_summary` | `String?` | Có | — | `—` |
| `attempt_count` | `Int` | Không | — | `@default(0)` |
| `version` | `Int` | Không | — | `@default(1)` |
| `created_at` | `DateTime` | Không | — | `@default(now())` |
| `updated_at` | `DateTime` | Không | — | `@updatedAt` |
| `activated_at` | `DateTime?` | Có | — | `—` |
| `result_received_at` | `DateTime?` | Có | — | `—` |
| `validation_started_at` | `DateTime?` | Có | — | `—` |
| `imported_at` | `DateTime?` | Có | — | `—` |
| `result_version_id` | `Int?` | Có | FK, UK | `@unique` |
| `completed_at` | `DateTime?` | Có | — | `—` |
| `failed_at` | `DateTime?` | Có | — | `—` |
| `cancelled_at` | `DateTime?` | Có | — | `—` |
| `error_code` | `String?` | Có | — | `—` |
| `error_message` | `String?` | Có | — | `—` |

**Quan hệ**

| Field Prisma | Đích | FK cục bộ → cột đích | Xóa |
| --- | --- | --- | --- |
| `tenant` | `tenants` | `tenant_id` → `id` | `Cascade` |
| `document` | `documents` | `document_id` → `id` | `Cascade` |
| `sign_request` | `sign_requests` | `sign_request_id` → `id` | `Cascade` |
| `signer` | `signers` | `signer_id` → `id` | `Cascade` |
| `workflow_task` | `workflow_tasks?` | `workflow_task_id` → `id` | `SetNull` |
| `field` | `sign_request_fields` | `field_id` → `id` | `Restrict` |
| `initiator` | `users` | `initiated_by` → `id` | `Restrict` |
| `result_version` | `document_versions?` | `result_version_id` → `id` | `Restrict` |

**Ràng buộc và index cấp bảng**

- `@@index([tenant_id, sign_request_id])`
- `@@index([tenant_id, signer_id])`
- `@@index([tenant_id, workflow_task_id])`
- `@@index([document_id, source_version_no])`
- `@@index([agent_token_expires_at])`
- `@@index([expires_at])`
- `@@index([result_sha256])`

## Vận hành, audit, notification, webhook và outbox

```mermaid
erDiagram
  audit_logs {
    int id PK
    int document_id FK
    string event
    int user_id FK
    string ip
    string ua
    json metadata
    datetime created_at
  }
  webhooks {
    int id PK
    int tenant_id FK
    string url
    string events
    string secret
    boolean active
    int consecutive_failures
    datetime last_success_at
    datetime last_failure_at
    string last_error
    datetime deleted_at
    datetime created_at
    datetime updated_at
  }
  webhook_logs {
    int id PK
    int tenant_id FK
    int webhook_id FK,UK
    string delivery_id UK
    int attempt_no UK
    string event
    json payload
    string request_url
    string outcome
    int status_code
    int duration_ms
    string response
    string error_code
    string error
    datetime sent_at
  }
  notifications {
    int id PK
    int tenant_id FK
    int user_id FK
    string type
    string title
    string message
    string link
    boolean is_read
    datetime read_at
    datetime created_at
  }
  tenant_settings {
    int id PK
    int tenant_id FK,UK
    string setting_key UK
    json setting_value
    int updated_by
    datetime updated_at
  }
  outbox_events {
    string id PK
    int tenant_id
    string aggregate_type
    string aggregate_id
    string event_type
    json payload
    string deduplication_key UK
    string status
    int attempt_count
    datetime available_at
    datetime locked_at
    datetime processed_at
    string last_error
    datetime created_at
  }
  webhook_logs }o--|| webhooks : "webhook_id"
```

### `audit_logs`

| Cột | Kiểu Prisma | Null | Khóa | Default / thuộc tính |
| --- | --- | :---: | --- | --- |
| `id` | `Int` | Không | PK | `@id @default(autoincrement())` |
| `document_id` | `Int` | Không | FK | `—` |
| `event` | `String?` | Có | — | `—` |
| `user_id` | `Int?` | Có | FK | `—` |
| `ip` | `String?` | Có | — | `—` |
| `ua` | `String?` | Có | — | `—` |
| `metadata` | `Json?` | Có | — | `—` |
| `created_at` | `DateTime` | Không | — | `@default(now())` |

**Quan hệ**

| Field Prisma | Đích | FK cục bộ → cột đích | Xóa |
| --- | --- | --- | --- |
| `document` | `documents` | `document_id` → `id` | — |
| `user` | `users?` | `user_id` → `id` | — |

**Ràng buộc và index cấp bảng**

- Không khai báo `@@id`, `@@unique` hoặc `@@index` riêng.

### `webhooks`

| Cột | Kiểu Prisma | Null | Khóa | Default / thuộc tính |
| --- | --- | :---: | --- | --- |
| `id` | `Int` | Không | PK | `@id @default(autoincrement())` |
| `tenant_id` | `Int` | Không | FK | `—` |
| `url` | `String` | Không | — | `—` |
| `events` | `String[]` | Không | — | `—` |
| `secret` | `String?` | Có | — | `—` |
| `active` | `Boolean` | Không | — | `@default(true)` |
| `consecutive_failures` | `Int` | Không | — | `@default(0)` |
| `last_success_at` | `DateTime?` | Có | — | `—` |
| `last_failure_at` | `DateTime?` | Có | — | `—` |
| `last_error` | `String?` | Có | — | `—` |
| `deleted_at` | `DateTime?` | Có | — | `—` |
| `created_at` | `DateTime` | Không | — | `@default(now())` |
| `updated_at` | `DateTime` | Không | — | `@updatedAt` |

**Quan hệ**

| Field Prisma | Đích | FK cục bộ → cột đích | Xóa |
| --- | --- | --- | --- |
| `tenant` | `tenants` | `tenant_id` → `id` | `Cascade` |
| `logs` | `webhook_logs[]` | Phía inverse / collection | — |

**Ràng buộc và index cấp bảng**

- `@@index([tenant_id, deleted_at])`
- `@@index([tenant_id, active])`

### `webhook_logs`

| Cột | Kiểu Prisma | Null | Khóa | Default / thuộc tính |
| --- | --- | :---: | --- | --- |
| `id` | `Int` | Không | PK | `@id @default(autoincrement())` |
| `tenant_id` | `Int` | Không | FK | `—` |
| `webhook_id` | `Int` | Không | FK, UK | `—` |
| `delivery_id` | `String` | Không | UK | `—` |
| `attempt_no` | `Int` | Không | UK | `@default(1)` |
| `event` | `String` | Không | — | `—` |
| `payload` | `Json` | Không | — | `—` |
| `request_url` | `String` | Không | — | `—` |
| `outcome` | `String` | Không | — | `—` |
| `status_code` | `Int?` | Có | — | `—` |
| `duration_ms` | `Int?` | Có | — | `—` |
| `response` | `String?` | Có | — | `—` |
| `error_code` | `String?` | Có | — | `—` |
| `error` | `String?` | Có | — | `—` |
| `sent_at` | `DateTime` | Không | — | `@default(now())` |

**Quan hệ**

| Field Prisma | Đích | FK cục bộ → cột đích | Xóa |
| --- | --- | --- | --- |
| `tenant` | `tenants` | `tenant_id` → `id` | `Cascade` |
| `webhook` | `webhooks` | `webhook_id` → `id` | `Cascade` |

**Ràng buộc và index cấp bảng**

- `@@unique([webhook_id, delivery_id, attempt_no])`
- `@@index([tenant_id, sent_at])`
- `@@index([webhook_id, sent_at])`
- `@@index([delivery_id])`

### `notifications`

| Cột | Kiểu Prisma | Null | Khóa | Default / thuộc tính |
| --- | --- | :---: | --- | --- |
| `id` | `Int` | Không | PK | `@id @default(autoincrement())` |
| `tenant_id` | `Int` | Không | FK | `—` |
| `user_id` | `Int` | Không | FK | `—` |
| `type` | `String` | Không | — | `@db.VarChar(50)` |
| `title` | `String` | Không | — | `@db.VarChar(255)` |
| `message` | `String?` | Có | — | `—` |
| `link` | `String?` | Có | — | `@db.VarChar(500)` |
| `is_read` | `Boolean` | Không | — | `@default(false)` |
| `read_at` | `DateTime?` | Có | — | `—` |
| `created_at` | `DateTime` | Không | — | `@default(now())` |

**Quan hệ**

| Field Prisma | Đích | FK cục bộ → cột đích | Xóa |
| --- | --- | --- | --- |
| `tenant` | `tenants` | `tenant_id` → `id` | `Cascade` |
| `user` | `users` | `user_id` → `id` | `Cascade` |

**Ràng buộc và index cấp bảng**

- `@@index([user_id, is_read, created_at])`
- `@@index([tenant_id])`

### `tenant_settings`

| Cột | Kiểu Prisma | Null | Khóa | Default / thuộc tính |
| --- | --- | :---: | --- | --- |
| `id` | `Int` | Không | PK | `@id @default(autoincrement())` |
| `tenant_id` | `Int` | Không | FK, UK | `—` |
| `setting_key` | `String` | Không | UK | `@db.VarChar(100)` |
| `setting_value` | `Json` | Không | — | `—` |
| `updated_by` | `Int?` | Có | — | `—` |
| `updated_at` | `DateTime` | Không | — | `@default(now()) @updatedAt` |

**Quan hệ**

| Field Prisma | Đích | FK cục bộ → cột đích | Xóa |
| --- | --- | --- | --- |
| `tenant` | `tenants` | `tenant_id` → `id` | `Cascade` |

**Ràng buộc và index cấp bảng**

- `@@unique([tenant_id, setting_key])`
- `@@index([tenant_id])`

### `outbox_events`

| Cột | Kiểu Prisma | Null | Khóa | Default / thuộc tính |
| --- | --- | :---: | --- | --- |
| `id` | `String` | Không | PK | `@id @default(cuid())` |
| `tenant_id` | `Int?` | Có | — | `—` |
| `aggregate_type` | `String` | Không | — | `—` |
| `aggregate_id` | `String` | Không | — | `—` |
| `event_type` | `String` | Không | — | `—` |
| `payload` | `Json` | Không | — | `—` |
| `deduplication_key` | `String` | Không | UK | `@unique` |
| `status` | `String` | Không | — | `@default("pending")` |
| `attempt_count` | `Int` | Không | — | `@default(0)` |
| `available_at` | `DateTime` | Không | — | `@default(now())` |
| `locked_at` | `DateTime?` | Có | — | `—` |
| `processed_at` | `DateTime?` | Có | — | `—` |
| `last_error` | `String?` | Có | — | `—` |
| `created_at` | `DateTime` | Không | — | `@default(now())` |

**Quan hệ**

Không có Prisma relation.

**Ràng buộc và index cấp bảng**

- `@@index([status, available_at])`
- `@@index([aggregate_type, aggregate_id])`

## Chuỗi dữ liệu nghiệp vụ chính

1. Văn bản: `tenants` → `documents` → `document_versions`/attachment/tag/permission.
2. Workflow template: `workflows` → `workflow_blocks` → `workflow_steps` → `workflow_step_assignments`.
3. Runtime V2: `workflow_instances` → blocks → steps → participants → tasks.
4. Ký: task → `sign_requests`/`signers`/fields; USB dùng `usb_token_signing_sessions`, kết quả nhập thành `document_versions`.
5. Side effect: transaction ghi `outbox_events`; worker mới gửi notification/webhook hoặc finalize artifact.

## Cách cập nhật snapshot

```powershell
python scripts/generate-current-database-model.py
```

Sau khi schema thay đổi, chạy lại generator và validate file `.drawio` trước khi merge.
