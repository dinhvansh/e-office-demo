export const USB_SIGNING_TERMINAL_SESSION_STATUSES = new Set([
  'imported',
  'failed',
  'validation_failed',
  'cancelled',
  'expired',
]);

export type UsbSigningUiState =
  | 'LOADING_SESSION'
  | 'IDLE'
  | 'CHECKING_AGENT'
  | 'OPENING_AGENT'
  | 'CREATING_SESSION'
  | 'STARTING_BACKGROUND_SIGNING'
  | 'WAITING_FOR_AGENT'
  | 'WAITING_FOR_PIN'
  | 'SIGNING'
  | 'RESULT_RECEIVED'
  | 'IMPORTING'
  | 'COMPLETED'
  | 'NEEDS_USER_ATTENTION'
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
    case 'validation_failed': return 'FAILED';
    default: return 'IDLE';
  }
}

export function uiMessage(state: UsbSigningUiState): string {
  switch (state) {
    case 'LOADING_SESSION': return 'Đang đồng bộ trạng thái ký số…';
    case 'CHECKING_AGENT': return 'Đang kiểm tra FlowDocker Agent…';
    case 'OPENING_AGENT': return 'Đang mở FlowDocker Agent…';
    case 'CREATING_SESSION': return 'Đang tạo phiên ký…';
    case 'STARTING_BACKGROUND_SIGNING': return 'Đang kiểm tra USB Token và chứng thư số…';
    case 'WAITING_FOR_AGENT': return 'Đang chờ FlowDocker Agent nhận phiên ký…';
    case 'WAITING_FOR_PIN': return 'Vui lòng nhập mã PIN trong cửa sổ bảo mật của nhà cung cấp, sau đó chờ Agent hoàn tất ký.';
    case 'SIGNING': return 'Đang ký và gửi kết quả về E-Office…';
    case 'RESULT_RECEIVED': return 'E-Office đã nhận kết quả ký số…';
    case 'IMPORTING': return 'Đang hoàn tất tài liệu và workflow…';
    case 'COMPLETED': return 'Ký số thành công';
    case 'NEEDS_USER_ATTENTION': return 'FlowDocker Agent cần bạn xử lý trên máy này.';
    case 'FAILED': return 'Ký số không thành công.';
    case 'CANCELLED': return 'Thao tác ký đã được hủy.';
    case 'EXPIRED': return 'Phiên ký đã hết hạn.';
    default: return 'Sẵn sàng ký số bằng USB Token.';
  }
}

export type AgentStartStatus =
  | 'accepted'
  | 'already_running'
  | 'needs_user_attention'
  | 'invalid_session'
  | 'incompatible'
  | 'failed';

export type AgentStartResponse = {
  status: AgentStartStatus;
  error_code?: string | null;
};

const DEFAULT_AGENT_LOOPBACK_URL = 'http://127.0.0.1:17873';

export function normalizeAgentLoopbackUrl(value?: string): string {
  const candidate = new URL(value?.trim() || DEFAULT_AGENT_LOOPBACK_URL);
  if (candidate.protocol !== 'http:' ||
      candidate.hostname !== '127.0.0.1' ||
      candidate.port !== '17873' ||
      candidate.username ||
      candidate.password ||
      candidate.pathname !== '/' ||
      candidate.search ||
      candidate.hash)
    throw new Error('Cấu hình localhost FlowDocker Agent không hợp lệ.');
  return candidate.origin;
}

export async function probeAgent(
  fetcher: typeof fetch,
  baseUrl: string,
  timeoutMs = 900,
): Promise<boolean> {
  const cancellation = new AbortController();
  const timer = setTimeout(() => cancellation.abort(), timeoutMs);
  try {
    const response = await fetcher(`${baseUrl}/health`, {
      method: 'GET',
      cache: 'no-store',
      mode: 'cors',
      signal: cancellation.signal,
    });
    if (!response.ok) return false;
    const body = await response.json() as { status?: string; protocol_version?: string };
    return body.status === 'ready' && body.protocol_version === '1';
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

export async function startBackgroundSigning(
  fetcher: typeof fetch,
  baseUrl: string,
  sessionId: string,
  timeoutMs = 2500,
): Promise<AgentStartResponse> {
  const cancellation = new AbortController();
  const timer = setTimeout(() => cancellation.abort(), timeoutMs);
  try {
    const response = await fetcher(`${baseUrl}/signing-sessions/start`, {
      method: 'POST',
      cache: 'no-store',
      mode: 'cors',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sessionId }),
      signal: cancellation.signal,
    });
    const body = await response.json() as AgentStartResponse;
    if (!response.ok && body.status !== 'invalid_session') throw new Error(body.error_code || 'AGENT_START_FAILED');
    return body;
  } finally {
    clearTimeout(timer);
  }
}

export async function connectAgent(options: {
  probe: () => Promise<boolean>;
  open: () => void;
  wait: () => Promise<void>;
  reprobeAttempts: number;
}): Promise<{ ready: boolean; opened: boolean }> {
  if (await options.probe()) return { ready: true, opened: false };
  options.open();
  for (let attempt = 0; attempt < options.reprobeAttempts; attempt += 1) {
    await options.wait();
    if (await options.probe()) return { ready: true, opened: true };
  }
  return { ready: false, opened: true };
}

export function shouldPollSession(status?: string | null, errorCode?: string | null): boolean {
  if (status === 'issued' && errorCode) return false;
  return Boolean(status) && !USB_SIGNING_TERMINAL_SESSION_STATUSES.has(status!);
}
