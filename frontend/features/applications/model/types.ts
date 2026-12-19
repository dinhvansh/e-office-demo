export const environments = { DEV: 'Phát triển', TEST: 'Kiểm thử', PROD: 'Vận hành' };
export type Environment = keyof typeof environments;
export const roles = {
  OWNER: 'Chủ ứng dụng', BUILDER: 'Thiết kế', REVIEWER: 'Kiểm tra', PUBLISHER: 'Xuất bản',
  STEWARD: 'Quản lý danh mục', USER: 'Người dùng',
};
export type Role = keyof typeof roles;
export type App = { id: string; code: string; name: string; environment: Environment; role: Role; owner_id: number; active_release_id: string | null };
export const fieldTypes = {
  TEXT: 'Văn bản', LONG_TEXT: 'Đoạn văn', INTEGER: 'Số nguyên', DECIMAL: 'Số thập phân',
  MONEY: 'Tiền tệ', DATE: 'Ngày', DATETIME: 'Ngày và giờ', BOOLEAN: 'Có / Không', CHOICE: 'Một lựa chọn',
  MULTI_CHOICE: 'Nhiều lựa chọn', REFERENCE: 'Liên kết', ARRAY: 'Bảng lặp', COMPUTED: 'Công thức',
};
export type FieldType = keyof typeof fieldTypes;
export type Field = {
  key: string; label: string; type: FieldType; required?: boolean; sensitive?: boolean; unique?: boolean;
  indexed?: boolean; referenceEntity?: string; choices?: string[]; min?: number; max?: number; currency?: string;
  minRows?: number; maxRows?: number; children?: Field[];
  formula?: { op: 'SUM' | 'ADD' | 'SUBTRACT' | 'MULTIPLY' | 'DIVIDE'; args: { field: string }[] };
  visibleWhen?: { field: string; equals: boolean | string | number };
};
export type Entity = { key: string; label?: string; master?: boolean; fields: Field[] };
export type Section = { title: string; fields: string[] };
export const viewTypes = { LIST: 'Danh sách', DETAIL: 'Chi tiết', FORM: 'Biểu mẫu', REPORT: 'Báo cáo', KANBAN: 'Bảng trạng thái' };
export type View = {
  key: string; entity: string; type: keyof typeof viewTypes; label: string; fields: string[];
  groupBy?: string; aggregate?: { op: 'COUNT' | 'SUM'; field?: string };
};
export type Rule = { field: string; op: 'eq' | 'ne' | 'gt' | 'gte' | 'lt' | 'lte'; value: boolean | number | string };
export type Guidance = { entity: string; steps: { kind: 'APPROVAL' | 'NOTIFY' | 'EMAIL' | 'HTTPS'; target: string;
  match: 'ALL' | 'ANY'; when: Rule[]; otherwise?: string }[];
  mappings: { anchor: string; field: string }[]; roles: string[]; checklist: string[] };
export type Manifest = {
  guides?: Guidance[];
  schemaVersion: '1.0'; code: string; name: string; policyRef: 'owner'; entities: Entity[];
  forms: { entity: string; sections: Section[] }[]; views?: View[];
  workflowRef?: string; documentTemplateRef?: string; integrationRef?: string;
};
export type Values = Record<string, unknown>;
export type Candidate = { manifest: Manifest; lock_version: number; hash: string; author_id: number; reviewer_id: number | null };
export type Dependency = { id: number; document_type_id: number; name: string; version_no: number; workflow: boolean; documentTemplate: boolean; integration: boolean };
export type Workspace = {
  aiProof?: { inputHash: string; outputHash: string; taskId: string; version: number; policyVersion: number;
    entity: string; fields: string[]; profile: string; costCents: number };
  app: App; draft: Candidate | null; active: Manifest | null;
  releases: { id: string; version: number; hash: string; created_at: string }[];
  diff: { compatible: boolean; changes: { path: string; kind: string; breaking: boolean }[] } | null;
  members: { user_id: number; role: Role }[];
};
