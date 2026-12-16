'use client';

import Link from 'next/link';
import { useState } from 'react';
import { Braces, FileText, Search } from 'lucide-react';
import { DashboardHeaderPortal } from '@/components/ui/dashboard-header-portal';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { EmptyState } from '@/components/ui/empty-state';
import { Skeleton } from '@/components/ui/skeleton';
import { RequestTypeCard } from '../components/RequestTypeCard';
import { useCreateRequest } from '../hooks/useCreateRequest';

function searchable(value: string) {
  return value.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd');
}

export function CreateRequestPage() {
  const { canCreate, canReadTypes, capabilityQuery, query, create, start, openUpload } = useCreateRequest();
  const [search, setSearch] = useState('');
  const [mode, setMode] = useState('all');
  const busy = create.isPending || create.isSuccess;
  const fallback = canReadTypes ? { label: 'Upload PDF', onClick: () => openUpload() } : undefined;
  const term = searchable(search.trim());
  const items = (query.data ?? []).filter(item => {
    const form = item.creation_mode === 'FORM_ONLY' || item.creation_mode === 'UPLOAD_OR_FORM';
    const upload = canReadTypes && item.upload_target && item.creation_mode !== 'FORM_ONLY';
    if (!(mode === 'form' ? form : mode === 'pdf' ? upload : form || upload)) return false;
    return searchable([item.name, item.code, item.description].join(' ')).includes(term);
  });
  const failed = capabilityQuery.isError ? capabilityQuery : query;
  const disabled = !capabilityQuery.capabilities.dynamic_forms;

  return (
    <div className="min-w-0 space-y-4 pb-20">
      <DashboardHeaderPortal icon={Braces} title="Tạo hồ sơ nghiệp vụ" description="Chọn loại hồ sơ và cách bắt đầu" />
      {!canCreate ? (
        <EmptyState icon={FileText} title="Bạn chưa có quyền tạo hồ sơ" description="Liên hệ quản trị viên nếu bạn cần tạo hồ sơ." />
      ) : capabilityQuery.isLoading || (!disabled && query.isLoading) ? (
        <div role="status" className="grid gap-4 md:grid-cols-2">
          <span className="sr-only">Đang tải danh mục</span><Skeleton className="h-48" /><Skeleton className="h-48" />
        </div>
      ) : capabilityQuery.isError || (!disabled && query.isError) ? (
        <Card><CardContent role="alert">
          <EmptyState icon={FileText} title="Không thể tải loại hồ sơ"
            description="Kiểm tra quyền tạo hồ sơ hoặc thử tải lại."
            action={{ label: 'Thử lại', onClick: () => void failed.refetch() }} />
        </CardContent></Card>
      ) : disabled || !query.data?.length ? (
        <Card><CardContent>
          <EmptyState icon={Braces} title={disabled ? 'Dynamic Form chưa được bật' : 'Chưa có Dynamic Form được publish'}
            description={fallback ? 'Bạn có thể bắt đầu bằng cách tải tài liệu PDF.' : 'Liên hệ quản trị viên để kiểm tra cấu hình hồ sơ.'}
            action={fallback} />
        </CardContent></Card>
      ) : (
        <Tabs value={mode} onValueChange={setMode} className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <TabsList aria-label="Cách tạo hồ sơ" className="grid w-full grid-cols-3 sm:w-auto">
              <TabsTrigger value="all" className="px-1 sm:px-4">Tất cả</TabsTrigger>
              <TabsTrigger value="form" className="px-1 sm:px-4">Biểu mẫu</TabsTrigger>
              <TabsTrigger value="pdf" className="px-1 sm:px-4">Tải PDF</TabsTrigger>
            </TabsList>
            <div className="relative w-full sm:w-80">
              <Search className="absolute left-3 top-3 size-4 text-muted-foreground" />
              <Input aria-label="Tìm loại hồ sơ" className="bg-card pl-9" type="search" placeholder="Tìm theo tên, mã hoặc mô tả"
                value={search} onChange={event => setSearch(event.target.value)} />
            </div>
          </div>
          {create.isError && (
            <div role="alert" className="rounded-lg border border-destructive/30 bg-card p-3 text-sm text-destructive">
              {create.error.status === 403 ? 'Bạn không còn quyền tạo loại hồ sơ này.' :
                create.error.status === 409 ? 'Phiên bản đã thay đổi. Hãy kiểm tra lại danh mục.' :
                'Không thể tạo bản nháp. Kiểm tra lại trước khi thử lại.'}
            </div>
          )}
          <TabsContent value={mode} className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p role="status" className="text-sm text-muted-foreground">{items.length} loại hồ sơ</p>
              <Button variant="outline" asChild><Link href="/requests">Hồ sơ của tôi</Link></Button>
            </div>
            {items.length ? (
              <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
                {items.map(item => (
                  <RequestTypeCard key={item.id} item={canReadTypes ? item : { ...item, upload_target: null }}
                    disabled={busy || query.isFetching} creating={busy && create.variables === item.id}
                    onCreate={start} onUpload={openUpload} />
                ))}
              </div>
            ) : (
              <Card className="space-y-3 p-8 text-center">
                <p>Không tìm thấy loại hồ sơ phù hợp.</p>
                <Button variant="outline" onClick={() => { setSearch(''); setMode('all'); }}>Đặt lại bộ lọc</Button>
              </Card>
            )}
          </TabsContent>
        </Tabs>
      )}
    </div>
  );
}
