import type { DocumentType, DocumentTypePolicy } from '@/lib/types';

export type Visibility = DocumentTypePolicy['visibility'];
export const defaultVisibility: Visibility = {
  default_visibility_scope: 'department', default_security_level: 'normal',
  auto_assign_creator_department: true, force_private_on_create: false,
};

export const categories: Record<string, string> = {
  incoming: 'Văn bản đến', outgoing: 'Văn bản đi', internal: 'Nội bộ', contract: 'Hợp đồng',
};
export const scopes: Record<Visibility['default_visibility_scope'], string> = {
  private: 'Riêng tư', creator_only: 'Chỉ người tạo', department: 'Theo phòng ban',
  department_and_manager: 'Phòng ban và quản lý', workflow_only: 'Chỉ người trong quy trình',
  company: 'Toàn công ty', custom_acl: 'Theo ACL tùy chỉnh',
};

export function draftOf(type: DocumentType | null) {
  return {
    code: type?.code ?? '', name: type?.name ?? '', description: type?.description ?? '',
    category: type?.category ?? '', is_active: type?.is_active ?? true,
    numbering_pattern: type?.numbering_rules?.[0]?.pattern ?? '{TYPE}-{DAY}{MONTH}{YEAR}',
  };
}
export type Draft = ReturnType<typeof draftOf>;

export function changedFields(original: Draft, draft: Draft) {
  return Object.fromEntries(Object.entries(draft).filter(([key, value]) =>
    key !== 'code' && original[key as keyof Draft] !== value));
}

export function previewNumber(draft: Draft, date: Date, last: number) {
  const parts: Record<string, string> = {
    AUTO: String(last + 1).padStart(3, '0'), TYPE: draft.code.trim() || 'CV',
    YEAR: String(date.getFullYear()), MONTH: String(date.getMonth() + 1).padStart(2, '0'),
    DAY: String(date.getDate()).padStart(2, '0'), DEPT: '',
  };
  return draft.numbering_pattern.trim().replace(/\{([A-Z]+)\}/g, (token, name: string) => parts[name] ?? token);
}
