'use client';

import { Braces, FileText } from 'lucide-react';
import { DashboardHeaderPortal } from '@/components/ui/dashboard-header-portal';
import { Card, CardContent } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { Skeleton } from '@/components/ui/skeleton';
import { RequestTypeCard } from '../components/RequestTypeCard';
import { useCreateRequest } from '../hooks/useCreateRequest';

export function CreateRequestPage() {
  const { capabilityQuery, query, create, openUpload } = useCreateRequest();

  if (capabilityQuery.isLoading) {
    return <div className="space-y-4"><Skeleton className="h-16" /><Skeleton className="h-48" /></div>;
  }

  if (!capabilityQuery.capabilities.dynamic_forms) {
    return (
      <Card><CardContent className="py-12">
        <EmptyState icon={Braces} title="Dynamic Form chưa được bật"
          description="Luồng upload PDF hiện tại vẫn hoạt động bình thường."
          action={{ label: 'Upload PDF', onClick: openUpload }} />
      </CardContent></Card>
    );
  }

  return (
    <div className="space-y-5 pb-20">
      <DashboardHeaderPortal icon={Braces} title="Tạo hồ sơ nghiệp vụ" description="Chọn loại hồ sơ đã publish Dynamic Form" />
      {query.isLoading ? (
        <div className="grid gap-4 md:grid-cols-2"><Skeleton className="h-48" /><Skeleton className="h-48" /></div>
      ) : query.isError ? (
        <Card><CardContent className="py-12">
          <EmptyState icon={FileText} title="Không thể tải loại hồ sơ"
            description="Kiểm tra quyền tạo hồ sơ hoặc thử tải lại."
            action={{ label: 'Thử lại', onClick: () => void query.refetch() }} />
        </CardContent></Card>
      ) : !query.data?.length ? (
        <Card><CardContent className="py-12">
          <EmptyState icon={Braces} title="Chưa có Dynamic Form được publish"
            description="Luồng upload PDF hiện tại vẫn sử dụng bình thường. Admin cần hoàn tất Form, DOCX và publish release trước."
            action={{ label: 'Upload PDF', onClick: openUpload }} />
        </CardContent></Card>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {query.data.map(item => (
            <RequestTypeCard key={item.id} item={item} isCreating={create.isPending}
              onCreate={create.mutate} onUpload={openUpload} />
          ))}
        </div>
      )}
    </div>
  );
}
