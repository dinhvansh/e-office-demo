export const USB_SIGNING_TERMINAL_SESSION_STATUSES = new Set([
  'imported',
  'failed',
  'cancelled',
  'expired',
]);

export type UsbSigningUiState =
  | 'IDLE'
  | 'CHECKING_AGENT'
  | 'OPENING_AGENT'
  | 'CREATING_SESSION'
  | 'WAITING_FOR_AGENT'
  | 'WAITING_FOR_PIN'
  | 'SIGNING'
  | 'RESULT_RECEIVED'
  | 'IMPORTING'
  | 'COMPLETED'
  | 'FAILED'
  | 'CANCELLED'
  | 'EXPIRED';

export function uiStateForSession(status?: string | null): UsbSigningUiState {
  switch (status) {
    case 'issued': return 'WAITING_FOR_AGENT';
    case 'activated': return 'WAITING_FOR_PIN';
    case 'uploading': return 'SIGNING';
    case 'result_received': return 'RESULT_RECEIVED';
    case 'imported': return 'COMPLETED';
    case 'cancelled': return 'CANCELLED';
    case 'expired': return 'EXPIRED';
    case 'failed': return 'FAILED';
    default: return 'IDLE';
  }
}

export function uiMessage(state: UsbSigningUiState): string {
  switch (state) {
    case 'CHECKING_AGENT': return 'Đang kiểm tra FlowDocker Agent…';
    case 'OPENING_AGENT': return 'Đang mở FlowDocker Agent…';
    case 'CREATING_SESSION': return 'Đang tạo phiên ký…';
    case 'WAITING_FOR_AGENT': return 'Đang chờ FlowDocker Agent nhận phiên ký…';
    case 'WAITING_FOR_PIN': return 'Vui lòng nhập mã PIN trong cửa sổ bảo mật của nhà cung cấp.';
    case 'SIGNING': return 'Đang ký và gửi kết quả về E-Office…';
    case 'RESULT_RECEIVED': return 'E-Office đã nhận kết quả ký số…';
    case 'IMPORTING': return 'Đang hoàn tất tài liệu và workflow…';
    case 'COMPLETED': return 'Ký số thành công';
    case 'FAILED': return 'Ký số không thành công.';
    case 'CANCELLED': return 'Thao tác ký đã được hủy.';
    case 'EXPIRED': return 'Phiên ký đã hết hạn.';
    default: return 'Sẵn sàng ký số bằng USB Token.';
  }
}

export function shouldPollSession(status?: string | null, errorCode?: string | null): boolean {
  if (status === 'issued' && errorCode) return false;
  return Boolean(status) && !USB_SIGNING_TERMINAL_SESSION_STATUSES.has(status!);
}
