'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { Check, XCircle } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { useAuth } from '@/components/providers/auth-provider';
import {
  connectAgent,
  normalizeAgentLoopbackUrl,
  probeAgent,
  shouldPollSession,
  startBackgroundSigning,
  type UsbSigningUiState,
  uiMessage,
  uiStateForSession,
} from '@/lib/usb-token-signing-flow';
import { toast } from 'sonner';
import {
  DEFAULT_SIGNER_APPEARANCE,
  SignatureAppearancePicker,
  type SignatureAppearanceConfig,
} from './SignatureAppearancePicker';
import SignatureModal from '@/components/signature/SignatureModal';

type Field = { id: number; type: string; page?: number; pageIndex?: number; xPct: number; yPct: number; widthPct: number; heightPct: number };
type Session = {
  id: string;
  status: string;
  expires_at: string;
  error_code?: string | null;
  validation_status?: string | null;
  result_version_id?: number | null;
  certificate_subject?: string | null;
};

const POLL_INTERVAL_MS = 2000;
const AGENT_REPROBE_ATTEMPTS = 8;
const AGENT_REPROBE_INTERVAL_MS = 500;
const SUCCESS_POPUP_DURATION_MS = 1500;
const delay = (milliseconds: number) => new Promise(resolve => window.setTimeout(resolve, milliseconds));
const logDuration = (stage: string, startedAt: number) =>
  console.info('[usb-signing] duration', { stage, elapsedMs: Math.round(performance.now() - startedAt) });

function SigningSpinner({ size = 'md', className = '' }: { size?: 'sm' | 'md'; className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={`inline-flex shrink-0 items-center justify-center ${size === 'sm' ? 'h-4 w-4' : 'h-5 w-5'} ${className}`}
    >
      <span className="block h-full w-full origin-center animate-spin rounded-full border-2 border-current border-r-transparent" />
    </span>
  );
}

export function UsbTokenSigningPanel({ signRequestId, field, signerName, onComplete }: { signRequestId: number; field: Field; signerName: string; onComplete: () => void }) {
  const { fetchJson } = useAuth();
  const [session, setSession] = useState<Session | null>(null);
  const [uiState, setUiState] = useState<UsbSigningUiState>('LOADING_SESSION');
  const [agentUnavailable, setAgentUnavailable] = useState(false);
  const [connectionOrigin, setConnectionOrigin] = useState<string | null>(null);
  const [progressOpen, setProgressOpen] = useState(false);
  const [appearanceOpen, setAppearanceOpen] = useState(false);
  const [drawingOpen, setDrawingOpen] = useState(false);
  const [signatureSaving, setSignatureSaving] = useState(false);
  const [drawnSignaturePreview, setDrawnSignaturePreview] = useState<string | null>(null);
  const [appearance, setAppearance] = useState<SignatureAppearanceConfig>({ ...DEFAULT_SIGNER_APPEARANCE });
  const flowLock = useRef(false);
  const importing = useRef(false);
  const completed = useRef(false);
  const autoResumeAttempt = useRef<string | null>(null);
  const attentionSession = useRef<string | null>(null);
  const completionTimer = useRef<number | null>(null);
  const mounted = useRef(true);
  const loopbackUrl = normalizeAgentLoopbackUrl(process.env.NEXT_PUBLIC_AGENT_LOOPBACK_URL);

  const saveDrawnSignature = async (
    imageData: string,
    signatureType: 'drawn' | 'uploaded' | 'typed',
  ) => {
    setSignatureSaving(true);
    try {
      await fetchJson('/users/profile/signature', {
        method: 'POST',
        body: JSON.stringify({ image_data: imageData, signature_type: signatureType }),
      });
      setDrawnSignaturePreview(imageData);
      setAppearance((current) => ({
        ...current,
        appearanceType: current.appearanceType === 'IMAGE_ONLY' ? 'IMAGE_ONLY' : 'IMAGE_AND_TEXT',
        useSignerImage: true,
      }));
      toast.success('Đã lưu chữ ký hiển thị.');
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Không thể lưu chữ ký hiển thị.');
    } finally {
      setSignatureSaving(false);
    }
  };

  const markCompleted = useCallback(() => {
    if (completed.current) return;
    completed.current = true;
    setUiState('COMPLETED');
    setProgressOpen(true);
    toast.success('Ký số thành công');
    completionTimer.current = window.setTimeout(() => {
      setProgressOpen(false);
      onComplete();
    }, SUCCESS_POPUP_DURATION_MS);
  }, [onComplete]);

  const importResult = useCallback(async () => {
    if (importing.current) return null;
    importing.current = true;
    setProgressOpen(true);
    setUiState('IMPORTING');
    const importStartedAt = performance.now();
    try {
      await fetchJson(`/sign-requests/${signRequestId}/usb-token-session/import`, { method: 'POST' });
      const imported = await fetchJson<{ session: Session | null }>(`/sign-requests/${signRequestId}/usb-token-session`);
      if (!mounted.current) return imported.session;
      setSession(imported.session);
      if (imported.session?.status === 'imported') markCompleted();
      else setUiState(uiStateForSession(imported.session?.status));
      return imported.session;
    } catch (error) {
      if (mounted.current) {
        setUiState('FAILED');
        toast.error(error instanceof Error ? error.message : 'Không thể hoàn tất tài liệu đã ký.');
      }
      return null;
    } finally {
      logDuration('result_import', importStartedAt);
      importing.current = false;
    }
  }, [fetchJson, markCompleted, signRequestId]);

  const refresh = useCallback(async () => {
    const result = await fetchJson<{ session: Session | null }>(`/sign-requests/${signRequestId}/usb-token-session`);
    if (!mounted.current) return result.session;
    setSession(result.session);
    if (!result.session) {
      setUiState('IDLE');
      return null;
    }

    if (result.session.status === 'result_received' && !importing.current) {
      return importResult();
    }

    if (result.session.status === 'imported') markCompleted();
    else if (result.session.status === 'issued' && attentionSession.current === result.session.id)
      setUiState('NEEDS_USER_ATTENTION');
    else if (result.session.status === 'issued' && result.session.error_code)
      setUiState('FAILED');
    else
      setUiState(uiStateForSession(result.session.status));
    return result.session;
  }, [fetchJson, importResult, markCompleted, signRequestId]);

  useEffect(() => {
    mounted.current = true;
    const timer = window.setTimeout(() => void refresh().catch(() => { if (mounted.current) setUiState('FAILED'); }), 0);
    return () => {
      mounted.current = false;
      window.clearTimeout(timer);
      if (completionTimer.current !== null) window.clearTimeout(completionTimer.current);
    };
  }, [refresh]);

  useEffect(() => {
    if (!shouldPollSession(session?.status, session?.error_code)) return;
    const openTimer = window.setTimeout(() => setProgressOpen(true), 0);
    const timer = window.setInterval(() => void refresh().catch(() => undefined), POLL_INTERVAL_MS);
    return () => {
      window.clearTimeout(openTimer);
      window.clearInterval(timer);
    };
  }, [refresh, session?.error_code, session?.status]);

  const openProtocol = useCallback((uri: string) => {
    window.location.href = uri;
  }, []);

  const ensureAgentReady = useCallback(async () => {
    const startedAt = performance.now();
    const result = await connectAgent({
      probe: () => probeAgent(window.fetch.bind(window), loopbackUrl),
      open: () => {
        setUiState('OPENING_AGENT');
        openProtocol('flowdocker-eoffice-sign://health');
      },
      wait: async () => {
        await delay(AGENT_REPROBE_INTERVAL_MS);
        if (!mounted.current) throw new Error('COMPONENT_UNMOUNTED');
      },
      reprobeAttempts: AGENT_REPROBE_ATTEMPTS,
    }).catch(() => ({ ready: false, opened: false }));
    logDuration(result.ready ? (result.opened ? 'agent_open_and_reprobe' : 'agent_probe') : 'agent_probe_failed', startedAt);
    return result.ready;
  }, [loopbackUrl, openProtocol]);

  const begin = useCallback(async () => {
    if (flowLock.current || completed.current) return;
    flowLock.current = true;
    setProgressOpen(true);
    setAgentUnavailable(false);
    setConnectionOrigin(null);
    try {
      setUiState('CHECKING_AGENT');
      if (!await ensureAgentReady()) {
        setAgentUnavailable(true);
        setConnectionOrigin(window.location.origin);
        setUiState('FAILED');
        return;
      }

      setUiState('CREATING_SESSION');
      const createStartedAt = performance.now();
      const result = await fetchJson<{ session: Session; activation_token?: string; reused?: boolean }>(`/sign-requests/${signRequestId}/usb-token-sessions`, {
        method: 'POST',
        body: JSON.stringify({ appearance }),
      });
      logDuration('session_create_or_reuse', createStartedAt);
      if (!mounted.current) return;
      setSession(result.session);

      if (['activated', 'uploading', 'result_received', 'imported'].includes(result.session.status)) {
        setUiState(uiStateForSession(result.session.status));
        return;
      }
      if (result.session.status !== 'issued')
        throw new Error('Phiên ký không ở trạng thái có thể bắt đầu.');

      setUiState('STARTING_BACKGROUND_SIGNING');
      const startAt = performance.now();
      const agentResult = await startBackgroundSigning(window.fetch.bind(window), loopbackUrl, result.session.id);
      logDuration('localhost_start_command', startAt);
      if (!mounted.current) return;
      if (agentResult.status === 'accepted' || agentResult.status === 'already_running') {
        attentionSession.current = null;
        setUiState('WAITING_FOR_PIN');
      } else if (agentResult.status === 'needs_user_attention') {
        attentionSession.current = result.session.id;
        setUiState('NEEDS_USER_ATTENTION');
      } else if (agentResult.status === 'invalid_session') {
        throw new Error('Phiên ký không hợp lệ hoặc đã hết hạn.');
      } else if (agentResult.status === 'incompatible') {
        throw new Error('Phiên bản FlowDocker Agent không tương thích.');
      } else {
        throw new Error(agentResult.error_code || 'Agent không thể bắt đầu ký.');
      }
    } catch (error) {
      setUiState('FAILED');
      toast.error(error instanceof Error ? error.message : 'Không thể bắt đầu ký số USB Token.');
    } finally {
      flowLock.current = false;
    }
  }, [appearance, ensureAgentReady, fetchJson, loopbackUrl, signRequestId]);

  useEffect(() => {
    if (session?.status !== 'issued' || session.error_code ||
        attentionSession.current === session.id ||
        autoResumeAttempt.current === session.id)
      return;
    autoResumeAttempt.current = session.id;
    const timer = window.setTimeout(() => void begin(), 0);
    return () => window.clearTimeout(timer);
  }, [begin, session]);

  const cancel = async () => {
    if (!session || flowLock.current) return;
    flowLock.current = true;
    try {
      await fetchJson(`/sign-requests/${signRequestId}/usb-token-session/cancel`, { method: 'POST' });
      setSession(null);
      attentionSession.current = null;
      setUiState('CANCELLED');
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Không thể hủy phiên ký.');
    } finally {
      flowLock.current = false;
    }
  };

  const downloadUrl = process.env.NEXT_PUBLIC_AGENT_DOWNLOAD_URL?.trim();
  const busy = ['LOADING_SESSION', 'CHECKING_AGENT', 'OPENING_AGENT', 'CREATING_SESSION', 'STARTING_BACKGROUND_SIGNING', 'IMPORTING'].includes(uiState);
  const polling = shouldPollSession(session?.status, session?.error_code);
  const progressActive = [
    'CHECKING_AGENT',
    'OPENING_AGENT',
    'CREATING_SESSION',
    'STARTING_BACKGROUND_SIGNING',
    'WAITING_FOR_AGENT',
    'WAITING_FOR_PIN',
    'SIGNING',
    'RESULT_RECEIVED',
    'IMPORTING',
  ].includes(uiState);
  const progressStage =
    ['CHECKING_AGENT', 'OPENING_AGENT', 'CREATING_SESSION', 'STARTING_BACKGROUND_SIGNING', 'WAITING_FOR_AGENT'].includes(uiState) ? 1 :
    ['WAITING_FOR_PIN', 'SIGNING'].includes(uiState) ? 2 :
    ['RESULT_RECEIVED', 'IMPORTING'].includes(uiState) ? 3 :
    uiState === 'COMPLETED' ? 4 : 0;
  const progressDialog = (
    <Dialog
      open={progressOpen}
      onOpenChange={(open) => {
        if (!open && progressActive) return;
        setProgressOpen(open);
      }}
    >
      <DialogContent
        className="sm:max-w-lg"
        onEscapeKeyDown={(event) => { if (progressActive) event.preventDefault(); }}
        onPointerDownOutside={(event) => { if (progressActive) event.preventDefault(); }}
      >
        <DialogHeader>
          <DialogTitle>Tiến trình ký số USB Token</DialogTitle>
          <DialogDescription>
            Không đóng trình duyệt hoặc rút USB Token cho đến khi E-Office báo hoàn tất.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-5 py-2">
          <div className="grid grid-cols-4 gap-2 text-center text-xs">
            {[
              ['1', 'Kết nối'],
              ['2', 'PIN và ký'],
              ['3', 'Xác minh'],
              ['4', 'Hoàn tất'],
            ].map(([number, label], index) => {
              const step = index + 1;
              const reached = progressStage >= step;
              return <div key={number} className="space-y-1.5">
                <div className={`mx-auto flex h-8 w-8 items-center justify-center rounded-full font-semibold ${
                  reached ? 'bg-blue-600 text-white' : 'bg-slate-100 text-slate-400'
                }`}>
                  {progressStage > step || uiState === 'COMPLETED' ? <Check className="h-4 w-4" /> : number}
                </div>
                <p className={reached ? 'font-medium text-blue-700' : 'text-slate-400'}>{label}</p>
              </div>;
            })}
          </div>

          <div className={`flex items-start gap-3 rounded-lg border p-4 ${
            uiState === 'COMPLETED'
              ? 'border-green-200 bg-green-50 text-green-800'
              : ['FAILED', 'CANCELLED', 'EXPIRED'].includes(uiState)
                ? 'border-red-200 bg-red-50 text-red-800'
                : 'border-blue-200 bg-blue-50 text-blue-900'
          }`}>
            {progressActive && <SigningSpinner className="mt-0.5" />}
            {uiState === 'COMPLETED' && <Check className="mt-0.5 h-5 w-5 shrink-0" />}
            {['FAILED', 'CANCELLED', 'EXPIRED'].includes(uiState) && <XCircle className="mt-0.5 h-5 w-5 shrink-0" />}
            <div className="space-y-1">
              <p className="font-semibold">{uiMessage(uiState)}</p>
              {uiState === 'WAITING_FOR_PIN' && (
                <p className="text-sm">
                  Sau khi xác nhận PIN, Agent sẽ tiếp tục ký và gửi kết quả. Quá trình này có thể mất vài chục giây.
                </p>
              )}
              {uiState === 'NEEDS_USER_ATTENTION' && (
                <p className="text-sm">Hãy xử lý thông báo trong cửa sổ Agent rồi thử lại phiên hiện tại.</p>
              )}
            </div>
          </div>
        </div>

        <DialogFooter>
          {session && progressActive && (
            <Button variant="outline" onClick={() => void cancel()} disabled={busy}>Hủy phiên ký</Button>
          )}
          {!progressActive && uiState !== 'COMPLETED' && (
            <Button variant="outline" onClick={() => setProgressOpen(false)}>Đóng</Button>
          )}
          {uiState === 'COMPLETED' && (
            <Button onClick={() => setProgressOpen(false)}>Hoàn tất</Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );

  if (uiState === 'COMPLETED' || session?.status === 'imported') {
    return <><div className="rounded-lg border border-green-200 bg-green-50 p-4 text-green-800"><Check className="mb-2 h-6 w-6" /><p className="font-semibold">Ký số thành công</p><p className="text-sm">PDF PAdES đã được xác minh, lưu phiên bản và chuyển tiếp workflow.</p></div>{progressDialog}</>;
  }

  return <><div className="space-y-3 rounded-lg border border-blue-200 bg-blue-50 p-4">
    <p className="font-semibold text-blue-900">Yêu cầu ký số bằng USB Token</p>
    <p className="text-sm text-blue-800">Vùng ký trang {field.page ?? (field.pageIndex ?? 0) + 1} đã được workflow xác định. E-Office sẽ kết nối Agent; bạn chỉ nhập PIN trong middleware USB Token.</p>
    <div className="flex items-center gap-2 rounded-md bg-white/70 p-3 text-sm text-blue-900">
      {busy && <SigningSpinner size="sm" />}
      {(uiState === 'FAILED' || uiState === 'CANCELLED' || uiState === 'EXPIRED') && <XCircle className="h-4 w-4 shrink-0 text-red-600" />}
      <span>{uiMessage(uiState)}</span>
    </div>

    {session?.status === 'validation_failed' && (
      <p className="rounded-md border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
        Agent đã gửi tài liệu ký thành công. Bạn chỉ cần thử hoàn tất lại trên E-Office, không cần nhập PIN hoặc ký lại.
      </p>
    )}

    {agentUnavailable && <div className="space-y-3 rounded-lg border border-amber-300 bg-amber-50 p-3 text-amber-950">
      <p className="font-medium">Không thể kết nối FlowDocker E-Office Agent</p>
      {connectionOrigin && <p className="text-sm">
        Nếu Agent đang mở, website có thể chưa được cấp quyền. Trong Agent chọn <b>Mở cấu hình</b> và đặt Web Origin được phép là{' '}
        <code className="break-all rounded bg-white px-1.5 py-0.5 font-mono text-xs">{connectionOrigin}</code>, sau đó lưu và thử lại.
      </p>}
      <div className="grid grid-cols-2 gap-2">
        {downloadUrl ? <Button variant="outline" asChild><a href={downloadUrl}>Tải Agent</a></Button> : <Button variant="outline" disabled title="NEXT_PUBLIC_AGENT_DOWNLOAD_URL chưa được cấu hình">Tải Agent</Button>}
        <Button variant="outline" onClick={() => void begin()} disabled={busy}>Mở Agent</Button>
        <Button onClick={() => void begin()} disabled={busy}>Thử lại</Button>
        <Button variant="ghost" onClick={() => setAgentUnavailable(false)}>Đóng</Button>
      </div>
      {!downloadUrl && <p className="text-xs">Chưa cấu hình liên kết tải Agent; deployment chưa thể cung cấp file cài đặt.</p>}
    </div>}

    {!agentUnavailable && session?.status === 'validation_failed' ? (
      <Button className="w-full" onClick={() => void importResult()} disabled={busy}>
        {busy && <SigningSpinner size="sm" className="mr-2" />}
        Thử hoàn tất lại
      </Button>
    ) : !agentUnavailable && <Button className="w-full" onClick={() => setAppearanceOpen(true)} disabled={busy || polling}>
      {busy && <SigningSpinner size="sm" className="mr-2" />}
      {uiState === 'FAILED' || uiState === 'CANCELLED' || uiState === 'EXPIRED' ? 'Thử lại' : 'Ký'}
    </Button>}
    {session && polling && <Button variant="outline" className="w-full" onClick={() => void cancel()} disabled={busy}>Hủy phiên ký</Button>}
  </div>
    <Dialog open={appearanceOpen} onOpenChange={setAppearanceOpen}>
      <DialogContent className="max-h-[90vh] max-w-3xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Chọn cách hiển thị chữ ký số</DialogTitle>
          <DialogDescription>Chọn một mẫu đề xuất hoặc tùy chỉnh phần hiển thị trên PDF trước khi ký.</DialogDescription>
        </DialogHeader>
        <SignatureAppearancePicker
          value={appearance}
          onChange={setAppearance}
          signerName={signerName}
          digital
          disabled={busy || polling}
          signatureImageSrc={drawnSignaturePreview}
        />
        <Button type="button" variant="outline" onClick={() => setDrawingOpen(true)} disabled={busy || polling || signatureSaving}>
          {signatureSaving ? <SigningSpinner size="sm" className="mr-2" /> : null}
          Vẽ hoặc thay chữ ký tay
        </Button>
        <DialogFooter>
          <Button variant="outline" onClick={() => setAppearanceOpen(false)}>Hủy</Button>
          <Button onClick={() => {
            setAppearanceOpen(false);
            void begin();
          }} disabled={busy || polling || signatureSaving}>Tiếp tục ký</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
    <SignatureModal
      open={drawingOpen}
      onClose={() => setDrawingOpen(false)}
      onConfirm={(data, type) => { void saveDrawnSignature(data, type); }}
      signerName={signerName}
      title="Vẽ chữ ký hiển thị"
    />
    {progressDialog}
  </>;
}
