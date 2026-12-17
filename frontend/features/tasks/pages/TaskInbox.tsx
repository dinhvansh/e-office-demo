'use client';

import { TaskList } from '../components/TaskList';
import { useTaskInbox } from '../hooks/useTaskInbox';
import { FileText, Clock, RefreshCw, RotateCcw, Search, ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight, CheckCircle, PenTool } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { AsyncStatus } from '@/components/ui/async-state';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs';
import { DashboardHeaderPortal } from '@/components/ui/dashboard-header-portal';

export function TaskInbox({ active = false }: { active?: boolean }) {
  const {
    hasData, filters, update, setPage, reset, tasks, pagination, statistics,
    documentTypes, isLoading, isError, isFetching, refetch, handleTaskClick,
  } = useTaskInbox(active);
  const { search, taskType, view, documentTypeId, sortBy, sortOrder, page, limit } = filters;

  return (
    <div className="min-w-0">
      <DashboardHeaderPortal icon={CheckCircle} title="Công việc của tôi" mobileTitle="Công việc" description="Phê duyệt và ký tài liệu" iconColor="text-orange-600" />

      <Tabs value={view} onValueChange={view => update({ view })} className="min-w-0 space-y-3">
        <div className="flex min-w-0 items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white p-1 shadow-sm">
          <TabsList aria-label="Nhóm công việc" className="grid h-auto min-w-0 flex-1 grid-cols-3 gap-1 bg-transparent p-0 sm:flex sm:flex-none">
            {([['all', 'Tất cả'], ['active', 'Cần xử lý'], ['history', 'Lịch sử']] as const).map(([value, label]) => (
              <TabsTrigger key={value} value={value}
                className="h-10 rounded-lg px-1 text-xs text-slate-600 data-[state=active]:bg-blue-50 data-[state=active]:text-blue-700 data-[state=active]:shadow-none sm:px-5 sm:text-sm">
                {label}
              </TabsTrigger>
            ))}
          </TabsList>
          <Button size="sm" variant="ghost" aria-label="Làm mới" className="size-10 shrink-0 p-0 sm:w-auto sm:gap-2 sm:px-3"
            disabled={isFetching} onClick={() => void refetch()}>
            <RefreshCw className={isFetching ? 'size-4 animate-spin' : 'size-4'} />
            <span className="hidden sm:inline">Làm mới</span>
          </Button>
        </div>
        <TabsContent value={view} className="min-w-0 space-y-3">
          <div className={'grid min-w-0 divide-x divide-slate-100 rounded-xl border border-slate-200 bg-white py-2 sm:gap-3 sm:divide-x-0 sm:border-0 sm:bg-transparent sm:py-0 ' +
            (view === 'history' ? 'grid-cols-2' : view === 'active' ? 'grid-cols-3' : 'grid-cols-4')} aria-label="Thống kê theo bộ lọc">
            {([
              ['Tổng công việc', statistics.total, FileText, 'bg-slate-100 text-slate-600', 'all'],
              ['Chờ duyệt', statistics.approval_pending, Clock, 'bg-orange-50 text-orange-600', 'active'],
              ['Chờ ký', statistics.signing_pending, PenTool, 'bg-blue-50 text-blue-600', 'active'],
              ['Hoàn thành', statistics.completed, CheckCircle, 'bg-emerald-50 text-emerald-600', 'history'],
            ] as const).filter(([, , , , group]) => view === 'all' || group === 'all' || group === view).map(([label, count, Icon, color]) => (
              <div key={label} className="flex min-w-0 items-center justify-center text-center sm:justify-start sm:gap-3 sm:rounded-xl sm:border sm:border-slate-200 sm:bg-white sm:p-3 sm:text-left xl:p-4">
                <span className={'hidden h-9 w-9 shrink-0 place-items-center rounded-lg md:grid xl:h-10 xl:w-10 ' + color}>
                  <Icon className="h-4 w-4 sm:h-5 sm:w-5" />
                </span>
                <div className="min-w-0">
                  <p className="text-[11px] text-slate-500 sm:text-xs">
                    <span className="sm:hidden">{label === 'Tổng công việc' ? 'Tổng số' : label}</span>
                    <span className="hidden sm:inline">{label}</span>
                  </p>
                  <strong className="text-base tabular-nums text-slate-900 sm:text-xl">{hasData && !isError ? count ?? 0 : '—'}</strong>
                </div>
              </div>
            ))}
          </div>

          <div className="min-w-0 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
            <div className="grid grid-cols-2 gap-2 border-b border-slate-100 p-3 sm:grid-cols-[1fr_1fr_1fr_auto] xl:grid-cols-[minmax(200px,2fr)_1fr_1fr_1fr_auto] xl:gap-3 xl:p-4">
              {/* Search */}
              <div className="relative col-span-2 sm:col-span-4 xl:col-span-1">
                <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-400 w-4 h-4" />
                <Input
                  aria-label="Tìm công việc" placeholder="Tìm tên hoặc số văn bản"
                  value={search}
                  onChange={(e) => update({ search: e.target.value })}
                  className="h-10 rounded-lg pl-10"
                />
              </div>

              {/* Task Type */}
              <Select value={taskType || 'all'} onValueChange={(value) => update({ taskType: value === 'all' ? '' : value })}>
                <SelectTrigger aria-label="Loại công việc" className="min-w-0 rounded-lg [&>span]:truncate">
                  <SelectValue placeholder="Loại công việc" />
                </SelectTrigger>
                <SelectContent className="max-w-[calc(100vw-1.5rem)] rounded-xl [overflow-wrap:anywhere] [&_[data-highlighted]]:bg-blue-50 [&_[data-highlighted]]:text-blue-700" collisionPadding={12}>
                  <SelectItem value="all">Mọi công việc</SelectItem>
                  <SelectItem value="approval">Phê duyệt</SelectItem>
                  <SelectItem value="signing">Ký tài liệu</SelectItem>
                </SelectContent>
              </Select>

              {/* Document Type */}
              <Select value={documentTypeId || 'all'} onValueChange={(value) => update({ documentTypeId: value === 'all' ? '' : value })}>
                <SelectTrigger aria-label="Loại văn bản" className="min-w-0 rounded-lg [&>span]:truncate">
                  <SelectValue placeholder="Loại văn bản" />
                </SelectTrigger>
                <SelectContent className="max-w-[calc(100vw-1.5rem)] rounded-xl [overflow-wrap:anywhere] [&_[data-highlighted]]:bg-blue-50 [&_[data-highlighted]]:text-blue-700" collisionPadding={12}>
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
                <SelectTrigger aria-label="Sắp xếp" className="min-w-0 rounded-lg [&>span]:truncate">
                  <SelectValue placeholder="Sắp xếp" />
                </SelectTrigger>
                <SelectContent className="max-w-[calc(100vw-1.5rem)] rounded-xl [overflow-wrap:anywhere] [&_[data-highlighted]]:bg-blue-50 [&_[data-highlighted]]:text-blue-700" collisionPadding={12}>
                  <SelectItem value="created_at-desc">Mới nhất</SelectItem>
                  <SelectItem value="created_at-asc">Cũ nhất</SelectItem>
                  <SelectItem value="document_number-asc">Số văn bản A-Z</SelectItem>
                  <SelectItem value="document_number-desc">Số văn bản Z-A</SelectItem>
                </SelectContent>
              </Select>
              <Button variant="ghost" onClick={reset} className="h-10 text-slate-600">
                <RotateCcw className="mr-2 h-4 w-4" />Đặt lại
              </Button>
            </div>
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
              <TaskList tasks={tasks} onOpen={handleTaskClick} />
            )}

            {/* Pagination */}
            {!isLoading && !isError && tasks.length > 0 && (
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
                    <SelectContent className="max-w-[calc(100vw-1.5rem)] rounded-xl [overflow-wrap:anywhere] [&_[data-highlighted]]:bg-blue-50 [&_[data-highlighted]]:text-blue-700" collisionPadding={12}>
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
