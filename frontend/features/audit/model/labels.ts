import type { Locale } from '@/i18n';
import type { AuditLogRecord } from '@/lib/types';

const events: Record<string, [string, string]> = {
  'document.viewed': ['Mở tài liệu', 'Viewed document'],
  'document.downloaded': ['Tải tài liệu', 'Downloaded document'],
  'document.signed_viewed': ['Mở bản đã ký', 'Viewed signed copy'],
  'document.signed_downloaded': ['Tải bản đã ký', 'Downloaded signed copy'],
  'document.attachment_downloaded': ['Tải tệp đính kèm', 'Downloaded attachment'],
  'document.cancelled': ['Đã hủy tài liệu', 'Document cancelled'],
  'workflow.approval.approved': ['Đã phê duyệt tài liệu', 'Document approved'],
  'workflow.approval.rejected': ['Đã từ chối tài liệu', 'Document rejected'],
  'workflow.block.activated': ['Bắt đầu khối xử lý', 'Block started'],
  'workflow.instance.completed': ['Quy trình hoàn tất', 'Workflow completed'],
  'workflow.step.policy_satisfied': ['Bước đủ điều kiện hoàn tất', 'Step threshold met'],
  'workflow.block.policy_satisfied': ['Khối đủ điều kiện hoàn tất', 'Block threshold met'],
  'sign.internal_signed': ['Đã ký điện tử', 'Signed electronically'],
  'sign.external_signed': ['Người ký bên ngoài đã ký', 'External signer signed'],
  'sign.external_rejected': ['Người ký bên ngoài từ chối', 'External signer declined'],
  'sign.internal_rejected': ['Người ký nội bộ từ chối', 'Internal signer declined'],
  'sign.rejected': ['Đã từ chối ký', 'Signing declined'],
  'sign.sent': ['Đã gửi yêu cầu ký', 'Signing request sent'],
  'sign.started': ['Bắt đầu trình ký', 'Signing started'],
  'sign.completed': ['Đã hoàn tất ký', 'Signing completed'],
  'sign.submitted_for_approval': ['Đã trình duyệt', 'Submitted for approval'],
  'sign.external_link_accessed': ['Mở liên kết ký ngoài', 'External link opened'],
  'sign.external_invite_resent': ['Đã gửi lại lời mời ký', 'Signing invitation resent'],
  'sign.reminded': ['Đã nhắc ký', 'Signing reminder sent'],
  'sign.cancelled': ['Đã hủy yêu cầu ký', 'Signing request cancelled'],
  'artifact.generation_succeeded': ['Đã tạo bản PDF hoàn tất', 'Final PDF generated'],
  'artifact.generation_failed': ['Tạo bản PDF hoàn tất thất bại', 'Final PDF generation failed'],
};

export function describe(log: AuditLogRecord, locale: Locale) {
  const en = locale === 'en';
  const event = log.event || '';
  const label = Object.hasOwn(events, event) ? events[event][en ? 1 : 0] : event || (en ? 'Event' : 'Sự kiện');
  const email = log.user?.email || (typeof log.metadata?.actor_email === 'string' ? log.metadata.actor_email : '');
  const actor = log.user?.full_name || (typeof log.metadata?.actor_name === 'string' ? log.metadata.actor_name : '') ||
    email || (log.user_id ? (en ? 'Unknown user' : 'Người dùng không xác định') : (en ? 'System' : 'Hệ thống'));
  const comment = typeof log.metadata?.comment === 'string' ? log.metadata.comment : '';
  const technical = event.startsWith('authz.');
  const category = technical ? 'technical' : event.startsWith('workflow.') ? 'workflow'
    : event.startsWith('sign.') ? 'sign' : event.startsWith('artifact.') ? 'pdf' : 'document';
  return { log, label, actor, email, comment, category };
}

export function browserName(ua?: string | null) {
  if (!ua || ua.trim().startsWith('{')) return '';
  if (ua.includes('Edg/')) return 'Microsoft Edge';
  if (ua.includes('Chrome/')) return 'Google Chrome';
  if (ua.includes('Firefox/')) return 'Mozilla Firefox';
  return ua.includes('Safari/') ? 'Safari' : '';
}
