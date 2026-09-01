'use client';

import { useEffect, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Eye, FileCheck2, FilePlus2, UploadCloud } from 'lucide-react';
import { toast } from 'sonner';
import { useAuth } from '@/components/providers/auth-provider';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';

type Version = { id: number; version_no: number; status: string; lock_version: number; source_sha256: string; source_size: number; placeholder_manifest_json: { scalar_keys?: string[]; section_keys?: string[] }; binding_config_json?: unknown; generation_config_json?: unknown };
type Template = { id: number; name: string; versions: Version[] };
type FormDefinition = { id: number; versions: Array<{ id: number; status: string }> };
type Release = { id: number; version_no: number; status: string; template_version_id?: number | null };
const base64 = (file: File) => new Promise<string>((resolve, reject) => { const reader = new FileReader(); reader.onload = () => resolve(String(reader.result).split(',')[1] || ''); reader.onerror = reject; reader.readAsDataURL(file); });

export function DocumentTemplateTab({ documentTypeId }: { documentTypeId: number }) {
  const { fetchJson, fetchMedia, hasPermission } = useAuth(); const queryClient = useQueryClient(); const input = useRef<HTMLInputElement>(null);
  const [sampleData, setSampleData] = useState('{}');
  const [releaseId, setReleaseId] = useState<number | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const query = useQuery({ queryKey: ['document-template', documentTypeId], queryFn: () => fetchJson<Template | null>(`/document-templates/by-document-type/${documentTypeId}`) });
  const formQuery = useQuery({ queryKey: ['form-definition', documentTypeId], queryFn: () => fetchJson<FormDefinition | null>(`/form-definitions/by-document-type/${documentTypeId}`) });
  const releasesQuery = useQuery({ queryKey: ['document-type-releases', documentTypeId], queryFn: () => fetchJson<Release[]>(`/document-types/${documentTypeId}/releases`) });
  const latest = query.data?.versions[0];
  const previewReleases = (releasesQuery.data ?? []).filter((release) => release.template_version_id === latest?.id);
  const selectedReleaseId = previewReleases.some((release) => release.id === releaseId) ? releaseId : previewReleases[0]?.id ?? null;
  useEffect(() => () => { if (previewUrl) URL.revokeObjectURL(previewUrl); }, [previewUrl]);
  const upload = useMutation({ mutationFn: async (file: File) => fetchJson('/document-templates/versions', { method: 'POST', body: JSON.stringify({ document_type_id: documentTypeId, file_name: file.name, file_base64: await base64(file) }) }), onSuccess: async () => { toast.success('Đã kiểm tra và tải DOCX Template'); await queryClient.invalidateQueries({ queryKey: ['document-template', documentTypeId] }); }, onError: (error: Error) => toast.error(error.message) });
  const bind = useMutation({ mutationFn: () => fetchJson(`/document-template-versions/${latest!.id}/binding`, { method: 'PUT', body: JSON.stringify({ expected_lock_version: latest!.lock_version, binding_config: { mode: 'FIELD_KEY' }, generation_config: { locale: 'vi-VN', date_format: 'dd/MM/yyyy' } }) }), onSuccess: async () => { toast.success('Placeholder khớp Form Schema'); await queryClient.invalidateQueries({ queryKey: ['document-template', documentTypeId] }); }, onError: (error: Error) => toast.error(error.message) });
  const generateFormDraft = useMutation({
    mutationFn: () => fetchJson<{ form_version: { id: number } }>(`/document-template-versions/${latest!.id}/generate-form-draft`, { method: 'POST', body: JSON.stringify({ idempotency_key: crypto.randomUUID() }) }),
    onSuccess: async () => {
      toast.success('Đã tạo Form Schema draft từ placeholder. Hãy rà soát mọi field trước khi compile.');
      await queryClient.invalidateQueries({ queryKey: ['form-definition', documentTypeId] });
    },
    onError: (error: Error) => toast.error(error.message),
  });
  const preview = useMutation({
    mutationFn: async () => {
      if (!latest || !selectedReleaseId) throw new Error('Hãy pin Template này vào một Release trước khi preview');
      let sample_data: unknown;
      try { sample_data = JSON.parse(sampleData); } catch { throw new Error('Dữ liệu mẫu không phải JSON hợp lệ'); }
      return fetchMedia(`/document-template-versions/${latest.id}/preview`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ release_id: selectedReleaseId, sample_data }) });
    },
    onSuccess: (blob) => {
      setPreviewUrl((current) => { if (current) URL.revokeObjectURL(current); return URL.createObjectURL(blob); });
      toast.success('Đã tạo PDF preview có watermark');
    },
    onError: (error: Error) => toast.error(error.message),
  });
  const hasDraftForm = formQuery.data?.versions.some((version) => version.status === 'DRAFT') === true;
  if (query.isLoading) return <Card><CardContent className="p-8 text-sm text-slate-500">Đang tải DOCX Template…</CardContent></Card>;
  if (query.isError) return <Card><CardContent className="p-8 text-sm text-red-700">Không thể tải DOCX Template.</CardContent></Card>;
  return <div className="space-y-4">
    <Card><CardHeader><CardTitle>DOCX Template</CardTitle><CardDescription>Template chỉ quyết định trình bày. Placeholder được kiểm tra an toàn và bind với stable field key.</CardDescription></CardHeader><CardContent className="space-y-4">
      {!latest ? <EmptyState icon={UploadCloud} title="Chưa có DOCX Template" description="Tải tệp .docx tối đa 10 MB. Macro, OLE, external relationship và ZIP bất thường sẽ bị từ chối." /> : <div className="rounded-xl border border-slate-200 p-4"><div className="flex flex-wrap items-center gap-2"><FileCheck2 className="h-5 w-5 text-emerald-600"/><strong>Template v{latest.version_no}</strong><Badge variant="outline">{latest.status}</Badge></div><p className="mt-2 text-xs text-slate-500">SHA-256 {latest.source_sha256.slice(0, 16)}… · {Math.ceil(latest.source_size / 1024)} KB</p><div className="mt-4 grid gap-3 md:grid-cols-2"><div className="rounded-lg bg-slate-50 p-3"><p className="text-xs font-semibold uppercase text-slate-500">Scalar</p><p className="mt-1 text-sm text-slate-700">{latest.placeholder_manifest_json.scalar_keys?.join(', ') || 'Không có'}</p></div><div className="rounded-lg bg-slate-50 p-3"><p className="text-xs font-semibold uppercase text-slate-500">Section / repeating</p><p className="mt-1 text-sm text-slate-700">{latest.placeholder_manifest_json.section_keys?.join(', ') || 'Không có'}</p></div></div></div>}
      <input ref={input} className="hidden" type="file" accept=".docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document" onChange={(event) => { const file = event.target.files?.[0]; if (file) upload.mutate(file); event.currentTarget.value = ''; }} />
      <div className="flex flex-wrap gap-2">{hasPermission('document_template:create') && <Button variant="outline" onClick={() => input.current?.click()} disabled={upload.isPending}><UploadCloud className="mr-2 h-4 w-4" />{upload.isPending ? 'Đang kiểm tra…' : 'Tải DOCX mới'}</Button>}{latest?.status === 'DRAFT' && <Button onClick={() => bind.mutate()} disabled={bind.isPending}>Kiểm tra & Bind placeholder</Button>}{latest?.status === 'DRAFT' && hasPermission('document_template:create') && hasPermission('form_definition:create') && hasPermission('form_definition:update_draft') && <Button variant="outline" onClick={() => generateFormDraft.mutate()} disabled={generateFormDraft.isPending || formQuery.isLoading || hasDraftForm} title={hasDraftForm ? 'Document Type đã có Form draft đang chỉnh sửa' : undefined}><FilePlus2 className="mr-2 h-4 w-4" />{generateFormDraft.isPending ? 'Đang tạo Form draft…' : 'Tạo Form từ DOCX'}</Button>}</div>
      {hasDraftForm && <p className="text-xs text-amber-700">Document Type đã có Form draft. Hoàn tất hoặc loại bỏ draft hiện tại trước khi tạo lại từ DOCX.</p>}
    </CardContent></Card>
    {latest && <Card><CardHeader><CardTitle>Preview dữ liệu mẫu</CardTitle><CardDescription>Dùng đúng Form Schema, Template và reference mapping đã pin trong Release. Backend tính lại computed field, xác minh DOCX/PDF và thêm watermark; không tạo Form Instance, Document hay outbox event.</CardDescription></CardHeader><CardContent className="space-y-4">
      <div className="space-y-2"><Label>Release dùng để test</Label><Select value={selectedReleaseId ? String(selectedReleaseId) : ''} onValueChange={(value) => setReleaseId(Number(value))}><SelectTrigger><SelectValue placeholder="Pin Template vào Release trước" /></SelectTrigger><SelectContent>{previewReleases.map((release) => <SelectItem key={release.id} value={String(release.id)}>Release v{release.version_no} · {release.status}</SelectItem>)}</SelectContent></Select></div>
      <div className="space-y-2"><Label htmlFor="template-preview-sample">Sample user_input (JSON)</Label><Textarea id="template-preview-sample" className="min-h-40 font-mono text-xs" value={sampleData} onChange={(event) => setSampleData(event.target.value)} /></div>
      <Button variant="outline" onClick={() => preview.mutate()} disabled={preview.isPending || !selectedReleaseId}><Eye className="mr-2 h-4 w-4" />{preview.isPending ? 'Đang dựng PDF…' : 'Tạo PDF preview'}</Button>
      {previewUrl && <div className="space-y-2"><div className="flex justify-end"><Button asChild variant="outline" size="sm"><a href={previewUrl} target="_blank" rel="noreferrer">Mở PDF trong tab mới</a></Button></div><iframe title="PDF preview từ dữ liệu mẫu" src={previewUrl} className="h-[680px] w-full rounded-xl border border-slate-200" /></div>}
    </CardContent></Card>}
  </div>;
}
