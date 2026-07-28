'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { Check, ExternalLink, Loader2, XCircle } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/components/providers/auth-provider';
import { toast } from 'sonner';

type Field = { id: number; type: string; page?: number; pageIndex?: number; xPct: number; yPct: number; widthPct: number; heightPct: number };
type Session = { id: string; status: string; expires_at: string; validation_status?: string | null; result_version_id?: number | null; certificate_subject?: string | null };

export function UsbTokenSigningPanel({ signRequestId, field, signerName, onComplete }: { signRequestId: number; field: Field; signerName: string; onComplete: () => void }) {
  const { fetchJson } = useAuth();
  const [session, setSession] = useState<Session | null>(null);
  const [activation, setActivation] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [opening, setOpening] = useState(false);
  const [agentUnavailable, setAgentUnavailable] = useState(false);
  const launched = useRef(false);
  const importing = useRef(false);

  const refresh = useCallback(async () => {
    const result = await fetchJson<{ session: Session | null }>(`/sign-requests/${signRequestId}/usb-token-session`);
    setSession(result.session);
    if (result.session?.status === 'result_received' && !importing.current) {
      importing.current = true;
      try {
        await fetchJson(`/sign-requests/${signRequestId}/usb-token-session/import`, { method: 'POST' });
        const imported = await fetchJson<{ session: Session | null }>(`/sign-requests/${signRequestId}/usb-token-session`);
        setSession(imported.session);
        if (imported.session?.status === 'imported') onComplete();
      } finally {
        importing.current = false;
      }
      return;
    }
    if (result.session?.status === 'imported') onComplete();
  }, [fetchJson, onComplete, signRequestId]);

  useEffect(() => {
    const timer = window.setTimeout(() => void refresh().catch(() => undefined), 0);
    return () => window.clearTimeout(timer);
  }, [refresh]);

  useEffect(() => {
    if (!session || ['imported', 'failed', 'cancelled', 'expired'].includes(session.status)) return;
    const timer = window.setInterval(() => void refresh().catch(() => undefined), 2000);
    return () => window.clearInterval(timer);
  }, [refresh, session]);

  const create = async () => {
    setBusy(true);
    try {
      const result = await fetchJson<{ session: Session; activation_token?: string; reused?: boolean }>(`/sign-requests/${signRequestId}/usb-token-sessions`, {
        method: 'POST',
        body: JSON.stringify({ appearance: { signer_name: signerName, display_text: `Ký số USB Token - ${signerName}` } }),
      });
      setSession(result.session);
      if (result.activation_token) setActivation(result.activation_token);
      toast.success('Đã tạo phiên ký USB Token.');
    } catch (error) { toast.error(error instanceof Error ? error.message : 'Không thể tạo phiên ký USB Token.'); }
    finally { setBusy(false); }
  };

  // Custom protocols do not expose a reliable browser API. Visibility/blur is
  // intentionally only a local availability probe; the backend remains the
  // authority for session activation and the Agent validates the launch.
  const probeAgent = async () => new Promise<boolean>((resolve) => {
    let observed = false;
    const observe = () => { observed = true; };
    window.addEventListener('blur', observe, { once: true });
    document.addEventListener('visibilitychange', observe, { once: true });
    window.location.href = 'flowdocker-eoffice-sign://health';
    window.setTimeout(() => {
      window.removeEventListener('blur', observe);
      document.removeEventListener('visibilitychange', observe);
      resolve(observed || document.visibilityState === 'hidden');
    }, 1200);
  });

  const begin = async () => {
    setBusy(true); setAgentUnavailable(false);
    try {
      if (!await probeAgent()) { setAgentUnavailable(true); return; }
      await create();
    } finally { setBusy(false); }
  };

  const openAgent = () => {
    if (!session || !activation) { toast.error('Hãy tạo phiên ký trước.'); return; }
    launched.current = true;
    setOpening(true);
    window.location.href = `flowdocker-eoffice-sign://start?session=${encodeURIComponent(session.id)}&activation=${encodeURIComponent(activation)}`;
    window.setTimeout(() => setOpening(false), 1500);
  };

  const cancel = async () => {
    if (!session) return;
    setBusy(true);
    try {
      await fetchJson(`/sign-requests/${signRequestId}/usb-token-session/cancel`, { method: 'POST' });
      setSession(null); setActivation(null); toast.success('Đã hủy phiên ký.');
    } catch (error) { toast.error(error instanceof Error ? error.message : 'Không thể hủy phiên ký.'); }
    finally { setBusy(false); }
  };

  const downloadUrl = process.env.NEXT_PUBLIC_AGENT_DOWNLOAD_URL?.trim();
  if (session?.status === 'imported') return <div className="rounded-lg border border-green-200 bg-green-50 p-4 text-green-800"><Check className="mb-2 h-6 w-6" /><p className="font-semibold">Đã ký số bằng USB Token</p><p className="text-sm">PDF PAdES đã được xác minh và gửi về E-Office.</p></div>;
  if (session?.status === 'failed' || session?.status === 'expired' || session?.status === 'cancelled') return <div className="space-y-3 rounded-lg border border-red-200 bg-red-50 p-4"><XCircle className="h-6 w-6 text-red-600" /><p className="font-semibold text-red-900">Phiên ký {session.status === 'failed' ? 'thất bại' : session.status === 'expired' ? 'hết hạn' : 'đã hủy'}</p><Button onClick={() => { setSession(null); setActivation(null); }}>Tạo phiên mới</Button></div>;

  return <div className="space-y-3 rounded-lg border border-blue-200 bg-blue-50 p-4">
    <p className="font-semibold text-blue-900">Ký số bằng USB Token</p>
    <p className="text-sm text-blue-800">Field trang {field.page ?? (field.pageIndex ?? 0) + 1} đã được khóa. Agent sẽ chọn chứng thư và gọi PIN từ middleware.</p>
    {agentUnavailable && <div className="space-y-3 rounded-lg border border-amber-300 bg-amber-50 p-3 text-amber-950"><p className="font-medium">Không thể kết nối FlowDocker E-Office Agent</p><div className="grid grid-cols-2 gap-2"><Button variant="outline" onClick={() => { window.location.href = 'flowdocker-eoffice-sign://health'; }}>Mở Agent</Button>{downloadUrl ? <Button variant="outline" asChild><a href={downloadUrl}>Tải Agent</a></Button> : <Button variant="outline" disabled title="NEXT_PUBLIC_AGENT_DOWNLOAD_URL chưa được cấu hình">Tải Agent</Button>}<Button onClick={() => void begin()} disabled={busy}>{busy && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Thử lại</Button><Button variant="ghost" onClick={() => setAgentUnavailable(false)}>Đóng</Button></div>{!downloadUrl && <p className="text-xs">Chưa cấu hình liên kết tải Agent.</p>}</div>}
    {!session ? <Button className="w-full" onClick={() => void begin()} disabled={busy}>{busy && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Ký</Button> : <><p className="text-sm text-blue-800">Trạng thái: <strong>{session.status}</strong></p><Button className="w-full" onClick={openAgent} disabled={opening}>{opening ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <ExternalLink className="mr-2 h-4 w-4" />}Mở FlowDocker Agent</Button><Button variant="outline" className="w-full" onClick={cancel} disabled={busy}>Hủy phiên ký</Button></>}
  </div>;
}
