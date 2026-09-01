'use client';

import { useQuery } from '@tanstack/react-query';
import { Braces, FileOutput, GitBranch } from 'lucide-react';
import { useAuth } from '@/components/providers/auth-provider';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';

type GenerationRun = { id: number; purpose: string; status: string; output_page_count?: number | null; output_size?: number | null; output_pdf_sha256?: string | null; attempt_count: number; last_error_code?: string | null };
type Resolution = { plan_hash: string; canonical_data_hash: string; resolved_plan_hash: string; result_summary_json: Array<{ condition_id?: string; result?: boolean; selected_branch?: string }> | unknown; engine_version: string };
type Context = { form_instance: { id: number; revision_no: number; status: string; data_hash: string; release_version: number; schema_version: number }; canonical_data: unknown; generation_runs: GenerationRun[]; workflow_plan_resolution?: Resolution | null };

export function DocumentFormContext({ documentId }: { documentId: number }) {
  const { fetchJson } = useAuth();
  const query = useQuery({ queryKey: ['document-form-context', documentId], queryFn: () => fetchJson<Context | null>(`/documents/${documentId}/form-context`), retry: false });
  if (!query.data || query.isError) return null;
  const context = query.data;
  const results = Array.isArray(context.workflow_plan_resolution?.result_summary_json) ? context.workflow_plan_resolution.result_summary_json as Array<{ condition_id?: string; result?: boolean; selected_branch?: string }> : [];
  return <div className="grid gap-3 lg:grid-cols-3">
    <Card><CardHeader><CardTitle className="flex items-center gap-2 text-base"><Braces className="h-4 w-4 text-blue-600" />Structured Data</CardTitle><CardDescription>Form #{context.form_instance.id} · revision {context.form_instance.revision_no} · Release v{context.form_instance.release_version}</CardDescription></CardHeader><CardContent><details><summary className="cursor-pointer text-sm font-medium text-blue-700">Xem canonical snapshot đã khóa</summary><pre className="mt-3 max-h-80 overflow-auto rounded-lg bg-slate-950 p-3 text-xs text-slate-100">{JSON.stringify(context.canonical_data, null, 2)}</pre></details><p className="mt-3 truncate font-mono text-xs text-slate-500">SHA-256 {context.form_instance.data_hash}</p></CardContent></Card>
    <Card><CardHeader><CardTitle className="flex items-center gap-2 text-base"><FileOutput className="h-4 w-4 text-emerald-600" />Generation</CardTitle><CardDescription>Preview và Official là artifact/key riêng.</CardDescription></CardHeader><CardContent className="space-y-2">{context.generation_runs.map((run) => <div key={run.id} className="rounded-lg border border-slate-200 p-3"><div className="flex items-center justify-between"><span className="text-sm font-medium">{run.purpose}</span><Badge variant="outline">{run.status}</Badge></div><p className="mt-1 text-xs text-slate-500">{run.output_page_count ? `${run.output_page_count} trang · ` : ''}attempt {run.attempt_count}</p>{run.last_error_code && <p className="mt-1 text-xs text-red-600">{run.last_error_code}</p>}</div>)}</CardContent></Card>
    <Card><CardHeader><CardTitle className="flex items-center gap-2 text-base"><GitBranch className="h-4 w-4 text-violet-600" />Condition Evidence</CardTitle><CardDescription>{context.workflow_plan_resolution ? `${context.workflow_plan_resolution.engine_version} · resolved trước Runtime` : 'Workflow không có Form Plan Condition'}</CardDescription></CardHeader><CardContent className="space-y-2">{results.map((result, index) => <div key={`${result.condition_id}-${index}`} className="flex items-center justify-between rounded-lg border border-slate-200 p-3"><span className="text-sm font-medium">{result.condition_id}</span><Badge className={result.result ? 'bg-emerald-100 text-emerald-700 hover:bg-emerald-100' : 'bg-amber-100 text-amber-700 hover:bg-amber-100'}>{result.selected_branch ?? String(result.result).toUpperCase()}</Badge></div>)}{context.workflow_plan_resolution && <p className="truncate font-mono text-xs text-slate-500">Plan {context.workflow_plan_resolution.plan_hash}</p>}</CardContent></Card>
  </div>;
}
