'use client';

import { KeyboardEvent, MouseEvent, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '@/components/providers/auth-provider';
import { FileText, User, Clock, RefreshCw, Search, ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight, CheckCircle, PenTool } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Badge } from '@/components/ui/badge';
import { useRouter } from 'next/navigation';
import { AsyncStatus } from '@/components/ui/async-state';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs';
import { DashboardHeaderPortal } from '@/components/ui/dashboard-header-portal';

interface Task {
  task_type: 'approval' | 'signing';
  task_id: number;
  sign_request_id?: number;
  document_id: number;
  document_number: string;
  document_title: string;
  document_type: { id: number; name: string; code: string };
  owner: { id: number; email: string; full_name: string };
  status: string;
  workflow_step?: string;
  signing_order?: number;
  created_at: string;
  due_date?: string;
  next_action?: string;
  skip_reason?: string | null;
}

type TaskPage = {
  tasks: Task[];
  pagination: { total: number; totalPages: number };
  statistics: { total: number; approval_pending: number; signing_pending: number; completed: number };
};

const defaults = {
  search: '', taskType: '', view: 'all', documentTypeId: '',
  sortBy: 'created_at', sortOrder: 'desc', page: 1, limit: 10,
};

function actionable(task: Task) {
  return task.task_type === 'approval'
    ? task.next_action === 'REVIEW_APPROVAL' && task.status === 'pending'
    : task.next_action === 'SIGN_NOW' && ['pending', 'otp_sent'].includes(task.status);
}

export default function MyTasksPage() {
  const { tenant, user } = useAuth();
  return <TaskInbox key={tenant?.id + '/' + user?.id} />;
}

function TaskInbox() {
  const { fetchJson, tenant, user } = useAuth();
  const router = useRouter();
  const cache = useQueryClient();
  const scope = [tenant?.id, user?.id];
  // Keep the search text out of URLs and persistent storage. Only this history
  // entry can recover the in-memory filters when returning from a detail page.
  const [filters, setFilters] = useState<typeof defaults>(() => {
    const entry = typeof window !== 'undefined' && window.history.state?.taskEntry;
    return (entry && cache.getQueryData<typeof defaults>(['inbox-filters', ...scope, entry])) || defaults;
  });
  const { search, taskType, view, documentTypeId, sortBy, sortOrder, page, limit } = filters;
  const update = (patch: Partial<typeof defaults>) =>
    setFilters(previous => ({ ...previous, page: 1, ...patch }));
  const setPage = (page: number) => update({ page });

  // Fetch combined tasks
  const { data, isLoading, isError, isFetching, refetch } = useQuery({
    queryKey: ['my-tasks', 'inbox', ...scope, filters],
    queryFn: async () => {
      const params = new URLSearchParams();
      params.append('page', page.toString());
      params.append('limit', limit.toString());
      if (search) params.append('search', search);
      if (taskType) params.append('task_type', taskType);
      if (view !== 'all') params.append('view', view);
      if (documentTypeId) params.append('document_type_id', documentTypeId);
      params.append('sort_by', sortBy);
      params.append('sort_order', sortOrder);

      const response = await fetchJson<TaskPage>(`/approvals/my-tasks?${params.toString()}`);
      return response;
    },
    staleTime: 0,
    refetchInterval: 5000,
    refetchOnWindowFocus: true,
  });

  // Fetch document types for filter
  const { data: documentTypes } = useQuery({
    queryKey: ['document-types', 'inbox', ...scope],
    queryFn: async () => {
      const response = await fetchJson<{ id: number; name: string }[]>('/document-types');
      return Array.isArray(response) ? response : [];
    },
  });

  const tasks = data?.tasks || [];
  const pagination = data?.pagination || { page: 1, limit: 10, total: 0, totalPages: 0 };
  const statistics = data?.statistics || { total: 0, approval_pending: 0, signing_pending: 0, completed: 0 };

  const handleTaskClick = (task: Task) => {
    const target = task.task_type === 'approval' ? task.task_id : task.sign_request_id;
    if (!target) return;
    const taskEntry = window.history.state?.taskEntry || crypto.getRandomValues(new Uint32Array(2)).join('-');
    cache.setQueryData(['inbox-filters', ...scope, taskEntry], filters);
    window.history.replaceState({ ...window.history.state, taskEntry }, '');
    router.push(task.task_type === 'approval'
      ? '/approvals/' + target
      : '/sign-requests/' + target + (actionable(task) ? '/internal-sign' : ''));
  };

  const stopRowNavigation = (event: MouseEvent<HTMLElement>) => {
    event.stopPropagation();
  };

  const handleRowKeyDown = (event: KeyboardEvent<HTMLElement>, task: Task) => {
    if (event.target !== event.currentTarget) return;
    if (event.key !== 'Enter' && event.key !== ' ') {
      return;
    }

    event.preventDefault();
    handleTaskClick(task);
  };

  const getStatusBadge = (task: Task) => {
    if (task.status === 'skipped') {
      return <Badge className="bg-slate-200 text-slate-700 hover:bg-slate-200 text-xs whitespace-nowrap">Bỏ qua</Badge>;
    }
    if (task.task_type === 'approval') {
      switch (task.status) {
        case 'pending': return <Badge className="bg-orange-500 text-xs whitespace-nowrap">Chờ duyệt</Badge>;
        case 'approved': return <Badge className="bg-green-500 text-xs whitespace-nowrap">Đã duyệt</Badge>;
        case 'rejected': return <Badge className="bg-red-500 text-xs whitespace-nowrap">Từ chối</Badge>;
        case 'request_info':
        case 'info_requested': return <Badge className="bg-blue-500 text-xs whitespace-nowrap">Yêu cầu BS</Badge>;
        default: return <Badge className="text-xs">Đang cập nhật</Badge>;
      }
    } else {
      switch (task.status) {
        case 'pending':
        case 'otp_sent': return <Badge className="bg-orange-500 text-xs whitespace-nowrap">Chờ ký</Badge>;
        case 'signed':
        case 'completed': return <Badge className="bg-green-500 text-xs whitespace-nowrap">Đã ký</Badge>;
        case 'rejected': return <Badge className="bg-red-500 text-xs whitespace-nowrap">Từ chối</Badge>;
        default: return <Badge className="text-xs">Đang cập nhật</Badge>;
      }
    }
  };

  const getActionButton = (task: Task, isMobile = false) => {
    const canAct = actionable(task);
    const approval = task.task_type === 'approval';
    const Icon = approval ? CheckCircle : PenTool;
    return (
      <Button size="sm" variant={canAct ? 'default' : 'outline'}
        disabled={!(approval ? task.task_id : task.sign_request_id)}
        onClick={() => handleTaskClick(task)}
        className={isMobile ? 'w-full h-10' : 'whitespace-nowrap'}>
        {canAct && <Icon className="mr-1 size-4" />}
        {canAct ? (approval ? 'Phê duyệt' : 'Ký ngay') : 'Xem'}
      </Button>
    );
  };

  const getNextAction = (task: Task) => task.status === 'skipped'
    ? 'Không còn cần xử lý vì quy trình đã đạt điều kiện hoàn tất.'
    : !actionable(task) ? 'Xem trạng thái xử lý.'
    : task.task_type === 'signing'
      ? 'Bạn cần ký tài liệu này.'
      : 'Bạn cần xem và phê duyệt tài liệu này.';

  return (
    <div className="min-w-0 space-y-4 pb-16 md:pb-6">
      <DashboardHeaderPortal icon={CheckCircle} title="Công việc của tôi" description="Quản lý phê duyệt và ký tài liệu" iconColor="text-orange-600" />

      <Tabs value={view} onValueChange={view => update({ view })} className="min-w-0 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <TabsList aria-label="Nhóm công việc" className="grid min-w-0 flex-1 grid-cols-3 sm:flex-none">
            {['Tất cả', 'Cần xử lý', 'Lịch sử'].map((label, i) => (
              <TabsTrigger key={label} value={['all', 'active', 'history'][i]} className="px-0 text-xs sm:px-4 sm:text-sm">{label}</TabsTrigger>
            ))}
          </TabsList>
          <Button size="sm" variant="outline" aria-label="Làm mới" className="size-10 p-0 sm:w-auto sm:gap-2 sm:px-3"
            disabled={isFetching} onClick={() => void refetch()}>
            <RefreshCw className={isFetching ? 'size-4 animate-spin' : 'size-4'} />
            <span className="hidden sm:inline">Làm mới</span>
          </Button>
        </div>
        <TabsContent value={view} className="space-y-4">
        {data && !isError && (
          <div className={'grid gap-2 md:gap-4 ' + (view === 'history' ? 'grid-cols-2' : view === 'active' ? 'grid-cols-2 sm:grid-cols-3' : 'grid-cols-2 md:grid-cols-4')}>
            {([
              ['Tổng công việc', statistics.total, FileText, 'all', 'bg-slate-100 text-slate-600'],
              ['Chờ duyệt', statistics.approval_pending, Clock, 'active', 'bg-orange-50 text-orange-700'],
              ['Chờ ký', statistics.signing_pending, PenTool, 'active', 'bg-blue-50 text-blue-700'],
              ['Hoàn thành', statistics.completed, CheckCircle, 'history', 'bg-emerald-50 text-emerald-700'],
            ] as const).filter(([, , , group]) => view === 'all' || group === 'all' || group === view)
              .map(([label, count, Icon, group, color]) => (
              <div key={label} className={'flex items-center gap-2 rounded-xl border bg-card p-3 sm:gap-3 sm:p-4 ' +
                (view === 'active' && group === 'all' ? 'col-span-2 sm:col-span-1' : '')}>
                <span className={'rounded-lg p-2 ' + color}><Icon className="size-4" /></span>
                <div><div className="text-xs text-muted-foreground">{label}</div>
                  <strong className="text-xl tabular-nums">{count ?? 0}</strong></div>
              </div>
            ))}
          </div>
        )}

      <div className="rounded-xl border bg-card p-3 md:p-4">
        <div className="grid grid-cols-2 gap-2 lg:grid-cols-[2fr_1fr_1fr_1fr_auto] lg:gap-3">
          {/* Search */}
          <div className="relative col-span-2 lg:col-span-1">
            <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-400 w-4 h-4" />
            <Input
              aria-label="Tìm công việc" placeholder="Tìm tên hoặc số văn bản"
              value={search}
              onChange={(e) => update({ search: e.target.value })}
              className="pl-10"
            />
          </div>

          {/* Task Type */}
          <Select value={taskType || 'all'} onValueChange={(value) => update({ taskType: value === 'all' ? '' : value })}>
            <SelectTrigger aria-label="Loại công việc" className="min-w-0 [&>span]:truncate">
              <SelectValue placeholder="Loại công việc" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Mọi công việc</SelectItem>
              <SelectItem value="approval">Phê duyệt</SelectItem>
              <SelectItem value="signing">Ký tài liệu</SelectItem>
            </SelectContent>
          </Select>

          {/* Document Type */}
          <Select value={documentTypeId || 'all'} onValueChange={(value) => update({ documentTypeId: value === 'all' ? '' : value })}>
            <SelectTrigger aria-label="Loại văn bản" className="min-w-0 [&>span]:truncate">
              <SelectValue placeholder="Loại văn bản" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Tất cả loại</SelectItem>
              {documentTypes?.map(type => (
                <SelectItem key={type.id} value={type.id.toString()}>
                  {type.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          {/* Sort */}
          <Select value={`${sortBy}-${sortOrder}`} onValueChange={(value) => {
            const [newSortBy, newSortOrder] = value.split('-');
            update({ sortBy: newSortBy, sortOrder: newSortOrder });
          }}>
            <SelectTrigger aria-label="Sắp xếp" className="min-w-0 [&>span]:truncate">
              <SelectValue placeholder="Sắp xếp" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="created_at-desc">Mới nhất</SelectItem>
              <SelectItem value="created_at-asc">Cũ nhất</SelectItem>
              <SelectItem value="document_number-asc">Số văn bản A-Z</SelectItem>
              <SelectItem value="document_number-desc">Số văn bản Z-A</SelectItem>
            </SelectContent>
          </Select>
          <Button variant="ghost" onClick={() => setFilters(defaults)}>Đặt lại</Button>
        </div>
      </div>

      {/* Tasks Table */}
      <div className="bg-white rounded-lg border">
        <AsyncStatus message={isLoading ? 'Đang tải công việc...' : isError ? 'Không thể tải công việc.' : tasks.length === 0 ? 'Không có công việc.' : `${tasks.length} công việc đã tải.`} />
        {isLoading ? (
          <div className="p-8 text-center text-muted-foreground">Đang tải...</div>
        ) : isError ? (
          <div className="p-8 text-center text-muted-foreground">
            <p className="mb-3">Không thể tải công việc. Vui lòng thử lại.</p>
            <Button variant="outline" onClick={() => void refetch()}>Thử lại</Button>
          </div>
        ) : tasks.length === 0 ? (
          <div className="p-8 text-center text-muted-foreground">Không có công việc nào
            {page > 1 && <Button className="ml-2" variant="outline" onClick={() => setPage(1)}>Về trang đầu</Button>}
          </div>
        ) : (
          <>
          {/* Desktop Table View */}
          <div className="overflow-x-auto hidden lg:block">
            <table className="w-full">
              <thead className="bg-gray-50 border-b">
                <tr>
                  <th className="px-2 py-2 text-left text-xs font-medium text-gray-500 uppercase">Mã VB</th>
                  <th className="px-2 py-2 text-left text-xs font-medium text-gray-500 uppercase">Tên tài liệu</th>
                  <th className="px-2 py-2 text-left text-xs font-medium text-gray-500 uppercase">Loại</th>
                  <th className="px-2 py-2 text-left text-xs font-medium text-gray-500 uppercase">Người tạo</th>
                  <th className="px-2 py-2 text-left text-xs font-medium text-gray-500 uppercase">Ngày</th>
                  <th className="px-2 py-2 text-left text-xs font-medium text-gray-500 uppercase">Trạng thái</th>
                  <th className="px-2 py-2 text-left text-xs font-medium text-gray-500 uppercase whitespace-nowrap">Hành động</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {tasks.map((task: Task) => (
                  <tr
                    key={`${task.task_type}-${task.task_id}`}
                    className="cursor-pointer hover:bg-gray-50"
                    onClick={() => handleTaskClick(task)}
                    onKeyDown={(event) => handleRowKeyDown(event, task)}
                    tabIndex={0}
                  >
                    <td className="px-2 py-3">
                      <div className="flex items-center gap-1.5">
                        <FileText className="w-3.5 h-3.5 text-gray-400 flex-shrink-0" />
                        <span className="font-medium text-sm whitespace-nowrap">{task.document_number}</span>
                      </div>
                    </td>
                    <td className="px-2 py-3">
                      <div>
                        <div className="font-medium text-sm">{task.document_title || 'Chưa đặt tên'}</div>
                        <div className="text-xs text-muted-foreground">{task.document_type?.name}</div>
                      </div>
                    </td>
                    <td className="px-2 py-3">
                      {task.task_type === 'approval' ? (
                        <Badge variant="outline" className="bg-blue-50 text-blue-700 border-blue-200 text-xs whitespace-nowrap">
                          <CheckCircle className="w-3 h-3 mr-1" />
                          Phê duyệt
                        </Badge>
                      ) : (
                        <Badge variant="outline" className="bg-green-50 text-green-700 border-green-200 text-xs whitespace-nowrap">
                          <PenTool className="w-3 h-3 mr-1" />
                          Ký
                        </Badge>
                      )}
                    </td>
                    <td className="px-2 py-3">
                      <div className="flex items-center gap-1.5">
                        <User className="w-3.5 h-3.5 text-gray-400 flex-shrink-0" />
                        <span className="text-xs truncate max-w-[120px]">{task.owner?.full_name || task.owner?.email}</span>
                      </div>
                    </td>
                    <td className="px-2 py-3">
                      <div className="flex items-center gap-1.5">
                        <Clock className="w-3.5 h-3.5 text-gray-400 flex-shrink-0" />
                        <span className="text-xs whitespace-nowrap">{new Date(task.created_at).toLocaleDateString('vi-VN')}</span>
                      </div>
                    </td>
                    <td className="px-2 py-3">
                      {getStatusBadge(task)}
                      <p className="mt-1 max-w-52 text-xs text-muted-foreground">{getNextAction(task)}</p>
                    </td>
                    <td className="px-2 py-3">
                      <div onClick={stopRowNavigation}>
                        {getActionButton(task)}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Mobile Card View */}
          <div className="lg:hidden grid gap-3 p-3 sm:grid-cols-2">
            {tasks.map((task: Task) => (
              <div
                key={`${task.task_type}-${task.task_id}`}
                className="rounded-lg border bg-card p-3 space-y-3 cursor-pointer transition-shadow hover:shadow-md"
                onClick={() => handleTaskClick(task)}
                onKeyDown={(event) => handleRowKeyDown(event, task)}
                tabIndex={0}
              >
                {/* Header */}
                <div className="flex items-start justify-between gap-2">
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 mb-1">
                      {task.task_type === 'approval' ? (
                        <Badge variant="outline" className="bg-blue-50 text-blue-700 border-blue-200 text-xs">
                          <CheckCircle className="w-3 h-3 mr-1" />
                          Phê duyệt
                        </Badge>
                      ) : (
                        <Badge variant="outline" className="bg-green-50 text-green-700 border-green-200 text-xs">
                          <PenTool className="w-3 h-3 mr-1" />
                          Ký
                        </Badge>
                      )}
                      {getStatusBadge(task)}
                    </div>
                    <div className="font-medium text-sm break-words">{task.document_title || 'Chưa đặt tên'}</div>
                    <div className="text-xs text-muted-foreground break-all font-mono">{task.document_number}</div>
                    <p className="mt-2 text-xs text-muted-foreground">{getNextAction(task)}</p>
                  </div>
                </div>

                {/* Info Grid */}
                <div className="grid grid-cols-2 gap-2 text-xs">
                  <div>
                    <span className="text-muted-foreground">Loại:</span>
                    <p className="font-medium truncate">{task.document_type?.name}</p>
                  </div>
                  <div>
                    <span className="text-muted-foreground">Người tạo:</span>
                    <p className="font-medium truncate">{task.owner?.full_name || task.owner?.email}</p>
                  </div>
                  <div className="col-span-2">
                    <span className="text-muted-foreground">Ngày tạo:</span>
                    <p className="font-medium">{new Date(task.created_at).toLocaleDateString('vi-VN')}</p>
                  </div>
                </div>

                {/* Action Button */}
                <div className="pt-2 border-t" onClick={stopRowNavigation}>
                  {getActionButton(task, true)}
                </div>
              </div>
            ))}
          </div>
          </>
        )}

        {/* Pagination */}
        {!isLoading && tasks.length > 0 && (
          <>
          {/* Desktop Pagination */}
          <div className="hidden lg:flex items-center justify-between px-4 py-3 border-t">
            <div className="flex items-center gap-2">
              <span className="text-sm text-muted-foreground">
                Hiển thị {(page - 1) * limit + 1} - {Math.min(page * limit, pagination.total)} trong tổng số {pagination.total}
              </span>
              <Select value={limit.toString()} onValueChange={(value) => update({ limit: Number(value) })}>
                <SelectTrigger aria-label="Số dòng mỗi trang" className="w-20">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="10">10</SelectItem>
                  <SelectItem value="20">20</SelectItem>
                  <SelectItem value="30">30</SelectItem>
                  <SelectItem value="50">50</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="flex items-center gap-2">
              <Button
                variant="outline"
                size="sm"
                aria-label="Trang đầu"
                onClick={() => setPage(1)}
                disabled={page === 1}
              >
                <ChevronsLeft className="w-4 h-4" />
              </Button>
              <Button
                variant="outline"
                size="sm"
                aria-label="Trang trước"
                onClick={() => setPage(page - 1)}
                disabled={page === 1}
              >
                <ChevronLeft className="w-4 h-4" />
              </Button>
              <span className="text-sm">
                Trang {page} / {pagination.totalPages}
              </span>
              <Button
                variant="outline"
                size="sm"
                aria-label="Trang sau"
                onClick={() => setPage(page + 1)}
                disabled={page >= pagination.totalPages}
              >
                <ChevronRight className="w-4 h-4" />
              </Button>
              <Button
                variant="outline"
                size="sm"
                aria-label="Trang cuối"
                onClick={() => setPage(pagination.totalPages)}
                disabled={page >= pagination.totalPages}
              >
                <ChevronsRight className="w-4 h-4" />
              </Button>
            </div>
          </div>

          {/* Mobile Pagination */}
          <div className="lg:hidden flex items-center justify-between px-3 py-3 border-t">
            <span className="text-xs text-muted-foreground">
              {(page - 1) * limit + 1}-{Math.min(page * limit, pagination.total)} / {pagination.total}
            </span>
            <div className="flex items-center gap-1">
              <Button variant="outline" size="sm" aria-label="Trang đầu" onClick={() => setPage(1)} disabled={page === 1} className="h-8 w-8 p-0">
                <ChevronsLeft className="w-4 h-4" />
              </Button>
              <Button variant="outline" size="sm" aria-label="Trang trước" onClick={() => setPage(page - 1)} disabled={page === 1} className="h-8 w-8 p-0">
                <ChevronLeft className="w-4 h-4" />
              </Button>
              <span className="text-xs px-2">{page}/{pagination.totalPages}</span>
              <Button variant="outline" size="sm" aria-label="Trang sau" onClick={() => setPage(page + 1)} disabled={page >= pagination.totalPages} className="h-8 w-8 p-0">
                <ChevronRight className="w-4 h-4" />
              </Button>
              <Button variant="outline" size="sm" aria-label="Trang cuối" onClick={() => setPage(pagination.totalPages)} disabled={page >= pagination.totalPages} className="h-8 w-8 p-0">
                <ChevronsRight className="w-4 h-4" />
              </Button>
            </div>
          </div>
          </>
        )}
      </div>
        </TabsContent>
      </Tabs>
    </div>
  );
}
