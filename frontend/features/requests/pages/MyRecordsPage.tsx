'use client';

import Link from 'next/link';
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { FilePlus2, Files, ArrowRight, Search } from 'lucide-react';
import { useAuth } from '@/components/providers/auth-provider';
import { useDynamicFormCapabilities } from '@/components/dynamic-forms/use-dynamic-form-capabilities';
import { DashboardHeaderPortal } from '@/components/ui/dashboard-header-portal';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { AsyncErrorState, AsyncListSkeleton } from '@/components/ui/async-state';
import { formatRecordTime, recordStates, type RecordPage } from '../model/records';

const views = [
  ['all', 'Tất cả'], ['drafts', 'Bản nháp'], ['processing', 'Tạo PDF'],
  ['materialized', 'Đã tạo tài liệu'], ['closed', 'Đã đóng'],
];

export function MyRecordsPage() {
  const { user, tenant, fetchJson, hasPermission } = useAuth();
  const allowed = hasPermission('documents:create');
  const flags = useDynamicFormCapabilities(allowed);
  const [view, setView] = useState('all');
  const [page, setPage] = useState(1);
  const [text, setText] = useState('');
  const [q, setQuery] = useState('');
  const enabled = allowed && flags.capabilities.dynamic_forms && !flags.isError;
  const records = useQuery({
    queryKey: ['my-records', tenant?.id, user?.id, view, page, q],
    queryFn: () => fetchJson<RecordPage>('/form-instances/mine?' + new URLSearchParams({ view, page: String(page), q })),
    enabled, retry: false,
  });
  const data = records.data;
  const reset = () => { setText(''); setQuery(''); setView('all'); setPage(1); };
  return (
    <div className="min-w-0 space-y-4 pb-20">
      <DashboardHeaderPortal icon={Files} title="Hồ sơ của tôi" description="Theo dõi các yêu cầu tạo từ biểu mẫu" />
      {flags.isLoading ? <AsyncListSkeleton label="Đang tải" /> : flags.isError ? (
        <AsyncErrorState message="Không thể kiểm tra cấu hình." onRetry={() => void flags.refetch()} retryLabel="Thử lại" />
      ) : !enabled ? <p role="alert">Bạn chưa có quyền tạo hồ sơ hoặc biểu mẫu đang tắt.</p> : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <form className="flex w-full min-w-0 gap-2 sm:max-w-md" onSubmit={event => {
              event.preventDefault(); setQuery(text.trim()); setPage(1);
            }}>
              <Input type="search" className="min-w-0 bg-card" maxLength={100} value={text} onChange={event => setText(event.target.value)}
                placeholder="Tên, mã biểu mẫu hoặc số hồ sơ" aria-label="Tìm hồ sơ" />
              <Button variant="outline" type="submit"><Search className="mr-1 size-4" />Tìm</Button>
            </form>
            <Button asChild><Link href="/requests/create"><FilePlus2 className="mr-2 size-4" />Tạo yêu cầu</Link></Button>
          </div>
          <Tabs value={view} onValueChange={value => { setView(value); setPage(1); }}>
            <TabsList aria-label="Trạng thái hồ sơ" className="h-auto w-full flex-wrap justify-start sm:w-auto"
              onFocus={event => event.target.scrollIntoView({ block: 'nearest', inline: 'nearest' })}>
              {views.map(([key, label]) => <TabsTrigger className="min-h-9 flex-auto basis-[30%] px-2 sm:basis-auto sm:px-3" key={key} value={key}>{label}</TabsTrigger>)}
            </TabsList>
            <TabsContent value={view} className="mt-4 space-y-3">
              {records.isLoading ? <AsyncListSkeleton label="Đang tải hồ sơ" /> : records.isError || !data ? (
                <AsyncErrorState message="Không thể tải hồ sơ." retryLabel="Thử lại" onRetry={() => void records.refetch()} />
              ) : (
                <>
                  <div className="flex items-center justify-between gap-2">
                    <p className="min-w-0 break-words text-sm text-muted-foreground" role="status">{data.total} hồ sơ{q && ' · ' + q}</p>
                    <Button size="sm" variant="ghost" onClick={reset}>Đặt lại</Button>
                  </div>
                  <Card className="divide-y shadow-sm">
                    {!data.items.length && <p className="p-8 text-center text-muted-foreground">Không có hồ sơ phù hợp.</p>}
                    {data.items.map(item => (
                      <div key={item.id} className="flex flex-wrap items-center gap-3 p-4">
                        <div className="min-w-0 basis-full sm:flex-1">
                          <Link href={'/requests/' + item.id} prefetch={false} className="break-words font-semibold text-blue-700 hover:underline">
                            {item.document_type.name} · #{item.id}
                          </Link>
                          <p className="mt-1 break-words text-xs text-muted-foreground">
                            {item.document_type.code} · Lần {item.revision_no} · {formatRecordTime(item.updated_at)}
                          </p>
                        </div>
                        <Badge variant="secondary">{recordStates[item.status]}</Badge>
                        <Button className="ml-auto" variant={item.status === 'DRAFT' ? 'default' : 'outline'} asChild>
                          <Link prefetch={false} href={item.status === 'DRAFT' ? '/requests/drafts/' + item.id : '/requests/' + item.id}>
                            {item.status === 'DRAFT' ? 'Tiếp tục' : 'Chi tiết'}<ArrowRight className="ml-1 size-4" />
                          </Link>
                        </Button>
                      </div>
                    ))}
                  </Card>
                  {(page > 1 || data.totalPages > 1) && (
                    <div className="flex items-center justify-center gap-3">
                      <Button variant="outline" disabled={page <= 1} onClick={() => setPage(page - 1)}>Trang trước</Button>
                      <span className="text-sm">{page} / {Math.max(page, data.totalPages)}</span>
                      <Button variant="outline" disabled={page >= data.totalPages} onClick={() => setPage(page + 1)}>Trang sau</Button>
                    </div>
                  )}
                </>
              )}
            </TabsContent>
          </Tabs>
        </>
      )}
    </div>
  );
}
