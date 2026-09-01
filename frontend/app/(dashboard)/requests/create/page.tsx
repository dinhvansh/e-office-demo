'use client';

import { useMutation, useQuery } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { Braces, FileText } from 'lucide-react';
import { toast } from 'sonner';
import { useAuth } from '@/components/providers/auth-provider';
import { DashboardHeaderPortal } from '@/components/ui/dashboard-header-portal';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { Skeleton } from '@/components/ui/skeleton';
import { useDynamicFormCapabilities } from '@/components/dynamic-forms/use-dynamic-form-capabilities';

type AvailableType = { id: number; code: string; name: string; description?: string; creation_mode: 'FORM_ONLY' | 'UPLOAD_OR_FORM'; release_version: number };

export default function CreateRequestPage() {
  const { fetchJson } = useAuth();
  const capabilityQuery = useDynamicFormCapabilities();
  const router = useRouter();
  const query = useQuery({ queryKey: ['form-document-types'], queryFn: () => fetchJson<AvailableType[]>('/form-instances/available-document-types'), enabled: capabilityQuery.capabilities.dynamic_forms });
  const create = useMutation({ mutationFn: (documentTypeId: number) => fetchJson<{ id: number }>('/form-instances', { method: 'POST', body: JSON.stringify({ document_type_id: documentTypeId }) }), onSuccess: (instance) => router.push(`/requests/drafts/${instance.id}`), onError: (error: Error) => toast.error(error.message) });
  if (capabilityQuery.isLoading) return <div className="space-y-4"><Skeleton className="h-16" /><Skeleton className="h-48" /></div>;
  if (!capabilityQuery.capabilities.dynamic_forms) return <Card><CardContent className="py-12"><EmptyState icon={Braces} title="Dynamic Form chưa được bật" description="Luồng upload PDF hiện tại vẫn hoạt động bình thường." action={{ label: 'Upload PDF', onClick: () => router.push('/sign-requests/create') }} /></CardContent></Card>;
  return <div className="space-y-5 pb-20"><DashboardHeaderPortal icon={Braces} title="Tạo hồ sơ nghiệp vụ" description="Chọn loại hồ sơ đã publish Dynamic Form" />{query.isLoading ? <div className="grid gap-4 md:grid-cols-2"><Skeleton className="h-48" /><Skeleton className="h-48" /></div> : query.isError ? <Card><CardContent className="py-12"><EmptyState icon={FileText} title="Không thể tải loại hồ sơ" description="Kiểm tra quyền tạo hồ sơ hoặc thử tải lại." action={{ label: 'Thử lại', onClick: () => void query.refetch() }} /></CardContent></Card> : !query.data?.length ? <Card><CardContent className="py-12"><EmptyState icon={Braces} title="Chưa có Dynamic Form được publish" description="Luồng upload PDF hiện tại vẫn sử dụng bình thường. Admin cần hoàn tất Form, DOCX và publish release trước." action={{ label: 'Upload PDF', onClick: () => router.push('/sign-requests/create') }} /></CardContent></Card> : <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">{query.data.map((item) => <Card key={item.id}><CardHeader><div className="flex items-start justify-between gap-3"><div><CardTitle>{item.name}</CardTitle><CardDescription className="mt-1">{item.code}</CardDescription></div><Badge variant="outline">Release v{item.release_version}</Badge></div></CardHeader><CardContent className="space-y-4"><p className="min-h-10 text-sm text-slate-600">{item.description || 'Nhập dữ liệu có cấu trúc và tạo hồ sơ.'}</p><Button className="w-full" onClick={() => create.mutate(item.id)} disabled={create.isPending}><Braces className="mr-2 h-4 w-4" />Mở Dynamic Form</Button>{item.creation_mode === 'UPLOAD_OR_FORM' && <Button variant="outline" className="w-full" onClick={() => router.push('/sign-requests/create')}>Upload PDF</Button>}</CardContent></Card>)}</div>}</div>;
}
