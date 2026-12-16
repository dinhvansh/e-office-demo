'use client';

import { useI18n } from '@/components/providers/i18n-provider';
import { useRef } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Camera, FileImage, Paperclip, Trash2, Upload } from 'lucide-react';
import { toast } from 'sonner';
import { useAuth } from '@/components/providers/auth-provider';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';

type Attachment = { id: number; file_name: string; mime_type: string; size_bytes: number; scan_status: string; copy_policy: string };
const base64 = (file: File) => new Promise<string>((resolve, reject) => { const reader = new FileReader(); reader.onload = () => resolve(String(reader.result).split(',')[1] || ''); reader.onerror = reject; reader.readAsDataURL(file); });

export function FormAttachments({ instanceId, editable }: { instanceId: number; editable: boolean }) {
  const { t } = useI18n();
  const { fetchJson, user, tenant } = useAuth();
  const client = useQueryClient();
  const fileInput = useRef<HTMLInputElement>(null);
  const cameraInput = useRef<HTMLInputElement>(null);
  const query = useQuery({ queryKey: ['form-attachments', instanceId, tenant?.id, user?.id], queryFn: () => fetchJson<Attachment[]>(`/form-instances/${instanceId}/attachments`) });
  const upload = useMutation({ mutationFn: async (file: File) => fetchJson(`/form-instances/${instanceId}/attachments`, { method: 'POST', body: JSON.stringify({ file_name: file.name, mime_type: file.type || 'application/octet-stream', file_base64: await base64(file), copy_policy: 'COPY' }) }), onSuccess: async () => { toast.success(t('workspace.uploaded')); await client.invalidateQueries({ queryKey: ['form-attachments', instanceId, tenant?.id, user?.id] }); }, onError: (error: Error) => toast.error(error.message) });
  const remove = useMutation({ mutationFn: (id: number) => fetchJson(`/form-instances/${instanceId}/attachments/${id}`, { method: 'DELETE' }), onSuccess: async () => { toast.success(t('workspace.removed')); await client.invalidateQueries({ queryKey: ['form-attachments', instanceId, tenant?.id, user?.id] }); }, onError: (error: Error) => toast.error(error.message) });
  const pick = (file?: File) => { if (file) upload.mutate(file); };

  return <Card><CardHeader><div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between"><div><CardTitle className="flex items-center gap-2 text-base"><Paperclip className="h-4 w-4" />{t('workspace.attachments')}</CardTitle><CardDescription className="mt-1">{t('workspace.attachHint')}</CardDescription></div>{editable && <div className="grid grid-cols-2 gap-2 sm:flex"><input ref={cameraInput} type="file" className="hidden" accept="image/*" capture="environment" onChange={(event) => { pick(event.target.files?.[0]); event.currentTarget.value = ''; }} /><input ref={fileInput} type="file" className="hidden" accept=".pdf,.docx,.xlsx,.png,.jpg,.jpeg,.txt,.csv,image/*" onChange={(event) => { pick(event.target.files?.[0]); event.currentTarget.value = ''; }} /><Button size="sm" variant="outline" onClick={() => cameraInput.current?.click()} disabled={upload.isPending}><Camera className="mr-2 h-4 w-4" />{t('workspace.photo')}</Button><Button size="sm" variant="outline" onClick={() => fileInput.current?.click()} disabled={upload.isPending}><Upload className="mr-2 h-4 w-4" />{t('workspace.uploadFile')}</Button></div>}</div></CardHeader><CardContent>{query.isLoading ? <p className="text-sm text-slate-500">{t('workspace.uploading')}</p> : query.data?.length ? <div className="grid gap-2 sm:grid-cols-2">{query.data.map((file) => <div key={file.id} className="flex min-w-0 items-center gap-3 rounded-xl border border-slate-200 p-3"><span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-blue-50 text-blue-600"><FileImage className="h-5 w-5" /></span><div className="min-w-0 flex-1"><p className="truncate text-sm font-medium">{file.file_name}</p><p className="text-xs text-slate-500">{Math.ceil(file.size_bytes / 1024)} KB · {file.copy_policy}</p><Badge className="mt-1" variant="outline">{file.scan_status}</Badge></div>{editable && <Button size="icon" variant="ghost" aria-label={`${t('workspace.remove')} ${file.file_name}`} onClick={() => remove.mutate(file.id)} disabled={remove.isPending}><Trash2 className="h-4 w-4" /></Button>}</div>)}</div> : <button type="button" disabled={!editable} onClick={() => fileInput.current?.click()} className="flex min-h-28 w-full flex-col items-center justify-center rounded-xl border border-dashed border-slate-300 px-4 text-center text-sm text-slate-500 transition hover:border-blue-400 hover:bg-blue-50/40 disabled:cursor-default disabled:hover:border-slate-300 disabled:hover:bg-transparent"><Upload className="mb-2 h-5 w-5" /><span>{t('workspace.noAttachments')}</span></button>}</CardContent></Card>;
}
