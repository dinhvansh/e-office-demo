export type DocumentStatusGroup = {
  value: string;
  label: string;
  description: string;
  statuses: readonly string[];
};

/** User-facing groups backed by current, technical, and legacy status codes. */
export const documentStatusGroups: readonly DocumentStatusGroup[] = [
  {
    value: 'draft',
    label: 'Nháp',
    description: 'Tài liệu chưa gửi vào quy trình',
    statuses: ['DRAFT'],
  },
  {
    value: 'pending_approval',
    label: 'Chờ phê duyệt',
    description: 'Đã gửi và đang chờ người có thẩm quyền duyệt',
    statuses: ['PENDING_APPROVAL', 'SUBMITTED'],
  },
  {
    value: 'in_progress',
    label: 'Chờ ký / Đang xử lý',
    description: 'Đang ký hoặc hệ thống đang hoàn thiện tài liệu',
    statuses: ['PENDING_SIGNATURE', 'IN_PROGRESS', 'GENERATING_ARTIFACT', 'ARTIFACT_FAILED'],
  },
  {
    value: 'completed',
    label: 'Hoàn tất',
    description: 'Đã duyệt hoặc hoàn thành ký',
    statuses: ['APPROVED', 'COMPLETED', 'SIGNED'],
  },
  {
    value: 'rejected',
    label: 'Từ chối',
    description: 'Quy trình bị từ chối',
    statuses: ['REJECTED'],
  },
  {
    value: 'cancelled',
    label: 'Đã hủy',
    description: 'Người có quyền đã hủy quy trình',
    statuses: ['CANCELLED'],
  },
  {
    value: 'archived',
    label: 'Lưu trữ',
    description: 'Tài liệu đã được đưa vào kho lưu trữ',
    statuses: ['ARCHIVED'],
  },
];

export function isDocumentStatusGroupSelected(statusLimit: readonly string[], group: DocumentStatusGroup) {
  return group.statuses.some((status) => statusLimit.includes(status));
}

export function toggleDocumentStatusGroup(
  statusLimit: readonly string[],
  group: DocumentStatusGroup,
  selected: boolean,
) {
  const groupStatuses = new Set(group.statuses);
  if (!selected) return statusLimit.filter((status) => !groupStatuses.has(status));
  return Array.from(new Set([...statusLimit, ...group.statuses]));
}

export function formatDocumentStatusGroups(statusLimit: readonly string[]) {
  if (statusLimit.length === 0) return 'Không giới hạn';

  const labels = documentStatusGroups
    .filter((group) => isDocumentStatusGroupSelected(statusLimit, group))
    .map((group) => group.label);
  const knownStatuses = new Set(documentStatusGroups.flatMap((group) => group.statuses));
  const unknownStatuses = statusLimit.filter((status) => !knownStatuses.has(status));

  return [...labels, ...unknownStatuses].join(', ');
}
