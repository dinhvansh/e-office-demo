'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { DatabaseZap, RefreshCw, ShieldAlert } from 'lucide-react';
import { toast } from 'sonner';
import { useAuth } from '@/components/providers/auth-provider';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';

type Step = { id: number; step_type: string; status: string; attempt_count: number; last_error_code?: string | null };
type Reference = { id: number; reference_key: string; reference_value: string; classification: string };
type Status = { id: number; status: string; attempt_count: number; last_error_code?: string | null; last_error_sanitized?: string | null; external_document_id?: string | null; external_document_number?: string | null; steps: Step[]; references: Reference[] };

export function DocumentIntegrationStatus({ documentId }: { documentId: number }) {
  const { fetchJson } = useAuth();
  const queryClient = useQueryClient();
  const query = useQuery({ queryKey: ['document-integration-status', documentId], queryFn: () => fetchJson<Status | null>(`/documents/${documentId}/integration-status`), retry: false });
  const operation = useMutation({ mutationFn: ({ id, action }: { id: number; action: 'retry' | 'reconcile' }) => fetchJson(`/integration-sync-records/${id}/${action}`, { method: 'POST', body: '{}' }), onSuccess: async () => { toast.success('Đã xếp hàng thao tác ERP'); await queryClient.invalidateQueries({ queryKey: ['document-integration-status', documentId] }); }, onError: (error: Error) => toast.error(error.message) });
  if (query.isLoading || !query.data || query.isError) return null;
  const status = query.data;
  const retryable = status.status === 'RETRYABLE_FAILED';
  const reconcilable = ['UNKNOWN_COMMIT', 'RECONCILIATION_REQUIRED'].includes(status.status);
  return <Card className="border-cyan-200"><CardHeader><div className="flex flex-wrap items-start justify-between gap-2"><div><CardTitle className="flex items-center gap-2"><DatabaseZap className="h-5 w-5 text-cyan-700" />ERP Integration</CardTitle><CardDescription>Step-level status và reference Epicor đã persist theo pinned mapping.</CardDescription></div><Badge className={status.status === 'SYNCED' ? 'bg-emerald-100 text-emerald-700 hover:bg-emerald-100' : reconcilable ? 'bg-amber-100 text-amber-800 hover:bg-amber-100' : 'bg-slate-100 text-slate-700 hover:bg-slate-100'}>{status.status}</Badge></div></CardHeader><CardContent className="space-y-3">
    <div className="grid gap-2 md:grid-cols-3">{status.steps.map((step) => <div key={step.id} className="rounded-lg border border-slate-200 p-3"><p className="text-xs font-semibold text-slate-700">{step.step_type}</p><div className="mt-2 flex items-center justify-between"><Badge variant="outline">{step.status}</Badge><span className="text-xs text-slate-500">Lần {step.attempt_count}</span></div>{step.last_error_code && <p className="mt-2 text-xs text-red-600">{step.last_error_code}</p>}</div>)}</div>
    {status.references.length > 0 && <div><p className="mb-2 text-sm font-semibold">Epicor References</p><div className="flex flex-wrap gap-2">{status.references.map((reference) => <Badge key={reference.id} variant="outline" className="bg-white py-1.5">{reference.reference_key}: {reference.classification === 'SENSITIVE' ? '••••••' : reference.reference_value}</Badge>)}</div></div>}
    {status.last_error_code && <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900"><ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" /><div><p className="font-medium">{status.last_error_code}</p>{status.last_error_sanitized && <p className="text-xs">{status.last_error_sanitized}</p>}</div></div>}
    {(retryable || reconcilable) && <Button variant="outline" disabled={operation.isPending} onClick={() => operation.mutate({ id: status.id, action: retryable ? 'retry' : 'reconcile' })}><RefreshCw className={`mr-2 h-4 w-4 ${operation.isPending ? 'animate-spin' : ''}`} />{retryable ? 'Retry step thất bại' : 'Lookup và reconcile trước retry create'}</Button>}
  </CardContent></Card>;
}
