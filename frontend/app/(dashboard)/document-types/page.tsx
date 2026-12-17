'use client';

import { useState } from 'react';
import { Edit, FileText, FileType, Plus, Settings, Trash2 } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { useAuth } from '@/components/providers/auth-provider';
import { useDestructiveConfirmation } from '@/components/providers/destructive-confirmation-provider';
import { Button } from '@/components/ui/button';
import { DashboardHeaderPortal as PageHeader } from '@/components/ui/dashboard-header-portal';
import { EmptyState } from '@/components/ui/empty-state';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { DynamicFormFeatureToggle } from '@/components/dynamic-forms/dynamic-form-feature-toggle';
import { useDynamicFormCapabilities } from '@/components/dynamic-forms/use-dynamic-form-capabilities';
import { DocumentTypeEditor } from '@/features/document-types/components/DocumentTypeEditor';
import { useDocumentTypes } from '@/features/document-types/hooks/useDocumentTypes';
import { categories as categoryLabels } from '@/features/document-types/model/editor';
import type { DocumentType } from '@/lib/types';

export default function DocumentTypesPage() {
  const { hasPermission, tenant, user } = useAuth();
  return <Directory key={String(tenant?.id) + '/' + user?.id} hasPermission={hasPermission} />;
}

function Directory({ hasPermission }: Pick<ReturnType<typeof useAuth>, 'hasPermission'>) {
  const canCreate = hasPermission('document_types:create');
  const canEdit = hasPermission('document_types:update');
  const canDelete = hasPermission('document_types:delete');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const { capabilities } = useDynamicFormCapabilities();
  const router = useRouter();
  const confirmDestructive = useDestructiveConfirmation();
  const [editor, setEditor] = useState<{ type: DocumentType | null; opener: HTMLElement | null } | null>(null);
  const handleOpenDialog = (type: DocumentType | null) =>
    setEditor({ type, opener: document.activeElement instanceof HTMLElement ? document.activeElement : null });
  const configure = capabilities.dynamic_forms && hasPermission('document_type_release:read');
  const { query: { data: types = [], isLoading, isError: typesFailed, refetch: retryTypes }, remove: deleteTypeMutation } = useDocumentTypes();
  const typesWithCount = types.map((type) => ({
    ...type,
    _count: type._count || { documents: 0 },
    numbering_rules: type.numbering_rules || [],
  }));

  const visibleTypes = typesWithCount.filter(type =>
    (statusFilter === 'all' || type.is_active === (statusFilter === 'active')) &&
    [type.name, type.code, type.description].some(value => value?.toLocaleLowerCase('vi').includes(search.trim().toLocaleLowerCase('vi')))
  );

  const categoryColors: Record<string, string> = {
    incoming: 'bg-blue-100 text-blue-700',
    outgoing: 'bg-green-100 text-green-700',
    internal: 'bg-purple-100 text-purple-700',
    contract: 'bg-orange-100 text-orange-700',
  };

  const handleDelete = (type: (typeof typesWithCount)[number]) => {
    if (type._count.documents > 0) {
      toast.error('Không thể xóa loại văn bản đang được sử dụng');
      return;
    }

    confirmDestructive({
      title: 'Xóa loại văn bản',
      targetName: type.name,
      description: 'Loại văn bản này sẽ bị xóa và không thể khôi phục từ màn hình này.',
      confirmLabel: 'Xóa loại văn bản',
      errorMessage: 'Không thể xóa loại văn bản. Vui lòng thử lại.',
    }, () => deleteTypeMutation.mutateAsync(type.id));
  };

  return (
    <div className="space-y-6">
      <PageHeader
        icon={FileType}
        title="Loại văn bản"
        description="Quản lý phân loại và đánh số văn bản"
        iconColor="text-orange-600"
        actions={canCreate &&
          <Button onClick={() => handleOpenDialog(null)}>
            <Plus className="mr-2 h-4 w-4" />
            Thêm loại văn bản
          </Button>
        }
      />

      <DynamicFormFeatureToggle />

      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="flex flex-wrap items-center gap-3 border-b p-4">
          <Input className="min-w-0 flex-[1_1_16rem]" aria-label="Tìm loại văn bản" placeholder="Tìm theo tên, mã hoặc mô tả" value={search} onChange={event => setSearch(event.target.value)} />
          <Select value={statusFilter} onValueChange={setStatusFilter}>
            <SelectTrigger aria-label="Trạng thái" className="w-44"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Mọi trạng thái</SelectItem>
              <SelectItem value="active">Đang hoạt động</SelectItem>
              <SelectItem value="inactive">Ngừng hoạt động</SelectItem>
            </SelectContent>
          </Select>
          <span className="text-sm text-slate-600" role="status">{visibleTypes.length} kết quả</span>
          {(search || statusFilter !== 'all') && <Button variant="outline" onClick={() => { setSearch(''); setStatusFilter('all'); }}>Xóa bộ lọc</Button>}
        </div>
        {typesFailed ? <div role="alert" className="p-5">Không thể tải loại văn bản. <Button variant="outline" onClick={() => void retryTypes()}>Thử lại</Button></div> : isLoading ? (
          <div className="space-y-3 p-4">
            <Skeleton className="h-20" />
            <Skeleton className="h-20" />
            <Skeleton className="h-20" />
          </div>
        ) : types.length === 0 ? (
          <div className="p-6">
            <EmptyState
              icon={FileType}
              title="Chưa có loại văn bản"
              description="Tạo loại văn bản đầu tiên để phân loại và quản lý tài liệu"
              action={canCreate ? { label: 'Thêm loại văn bản', onClick: () => handleOpenDialog(null) } : undefined}
            />
          </div>
        ) : visibleTypes.length === 0 ? (
          <p className="p-8 text-center text-sm text-slate-600">Không tìm thấy loại văn bản phù hợp.</p>
        ) : (
          <>
            <div className="hidden grid-cols-[minmax(0,2.2fr)_140px_minmax(0,1.5fr)_110px_136px] gap-4 border-b border-slate-200 bg-slate-50 px-5 py-4 text-xs font-semibold uppercase tracking-[0.14em] text-slate-500 xl:grid">
              <div>Loại văn bản</div>
              <div>Danh mục</div>
              <div>Cấu hình</div>
              <div>Số lượng</div>
              <div className="text-right">Thao tác</div>
            </div>

            <div className="divide-y divide-slate-200">
              {visibleTypes.map((type) => (
                <div
                  key={type.id}
                  onClick={event => {
                    if (!(event.target as HTMLElement).closest('button,a')) {
                      event.currentTarget.querySelector('button')?.focus({ preventScroll: true });
                      handleOpenDialog(type);
                    }
                  }}
                  className="grid cursor-pointer gap-4 px-5 py-4 transition-colors hover:bg-slate-50 [overflow-wrap:anywhere] xl:grid-cols-[minmax(0,2.2fr)_140px_minmax(0,1.5fr)_110px_136px] md:items-center"
                >
                  <div className="min-w-0">
                    <div className="flex items-start gap-3">
                      <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-blue-100">
                        <FileText className="h-5 w-5 text-blue-600" />
                      </div>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="min-w-0 text-base font-semibold text-slate-900">
                            <button type="button" className="max-w-full text-left hover:text-blue-700 focus-visible:ring-2 focus-visible:ring-blue-500" onClick={() => handleOpenDialog(type)}>{type.name}</button>
                          </h3>
                          {!type.is_active && (
                            <span className="rounded-full bg-slate-100 px-2 py-1 text-[11px] font-medium text-slate-600">
                              Ngừng hoạt động
                            </span>
                          )}
                        </div>
                        <p className="mt-1 text-sm text-slate-500">{type.code}</p>
                        {type.description && (
                          <p className="mt-2 line-clamp-2 text-sm leading-6 text-slate-600">{type.description}</p>
                        )}
                      </div>
                    </div>
                  </div>

                  <div>
                    {type.category && (
                      <span
                        className={`inline-flex rounded-full px-3 py-1.5 text-xs font-medium ${
                          categoryColors[type.category] || 'bg-gray-100 text-gray-700'
                        }`}
                      >
                        {categoryLabels[type.category] || type.category}
                      </span>
                    )}
                  </div>

                  <div className="space-y-2">
                    <div className="flex flex-wrap gap-2 text-xs text-slate-600">
                      {type.require_numbering && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-1">
                          <Settings className="h-3 w-3" />
                          Đánh số
                        </span>
                      )}
                    </div>

                    {type.numbering_rules[0] && (
                      <p className="text-xs leading-5 text-slate-500">
                        Mẫu số: {type.numbering_rules[0].pattern}
                        <br />
                        Số cuối: {type.numbering_rules[0].last_number}
                      </p>
                    )}
                  </div>

                  <div className="text-sm font-medium text-slate-700">{type._count.documents} văn bản</div>

                  <div className="flex items-center justify-start gap-2 xl:justify-end">
                    {configure && (
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-9 w-9"
                        onClick={() => router.push(`/document-types/${type.id}/configure`)}
                        title="Cấu hình nghiệp vụ"
                        aria-label={`Cấu hình nghiệp vụ ${type.name}`}
                      >
                        <Settings className="h-4 w-4" />
                      </Button>
                    )}
                    {canEdit && <Button
                      variant="ghost"
                      size="icon"
                      className="h-9 w-9"
                      onClick={() => handleOpenDialog(type)}
                      title="Chỉnh sửa"
                    >
                      <Edit className="h-4 w-4" />
                    </Button>}
                    {canDelete && <Button
                      variant="ghost"
                      size="icon"
                      className="h-9 w-9 hover:bg-destructive/10 hover:text-destructive"
                      onClick={() => handleDelete(type)}
                      title="Xóa"
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>}
                  </div>
                </div>
              ))}
            </div>
          </>
        )}
      </div>

      {editor && <DocumentTypeEditor type={editor.type} opener={editor.opener} configure={configure}
        close={() => setEditor(null)} saved={id => {
          setEditor(null);
          if (!editor.type && configure) router.push('/document-types/' + id + '/configure');
        }} />}
    </div>
  );
}
