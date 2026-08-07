'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/components/providers/auth-provider';
import { useQuery } from '@tanstack/react-query';
import { Button } from '@/components/ui/button';
import { AsyncStatus } from '@/components/ui/async-state';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { 
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { MetricCard } from '@/components/ui/metric-card';
import { DashboardHeaderPortal as PageHeader } from '@/components/ui/dashboard-header-portal';
import { 
  CheckCircle2, 
  XCircle, 
  Clock,
  FileText,
  User,
  Search,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  ClipboardList,
} from 'lucide-react';
import dayjs from 'dayjs';
import { useI18n } from '@/components/providers/i18n-provider';
import { getApprovalStatusLabel } from '@/lib/status-localization';

interface Approval {
  id: number;
  action: string;
  created_at: string;
  document_id: number;
  document: {
    id: number;
    title: string;
    document_number: string;
    original_file_name: string;
    owner: {
      id: number;
      email: string;
      full_name: string;
    };
    document_type: {
      id: number;
      name: string;
      code: string;
    };
  };
  workflow_step: {
    id: number;
    step_name: string;
  };
}

interface Statistics {
  total: number;
  pending: number;
  approved: number;
  rejected: number;
  info_requested: number;
}

interface ApiResponse {
  approvals: Approval[];
  statistics: Statistics;
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}

export default function ApprovalsPage() {
  const { fetchJson } = useAuth();
  const { t } = useI18n();
  const router = useRouter();

  // State
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(10);
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');
  const [documentTypeId, setDocumentTypeId] = useState('');
  const [sortBy, setSortBy] = useState('created_at');
  const [sortOrder, setSortOrder] = useState('desc');
  const [creatorSearch, setCreatorSearch] = useState('');

  // Fetch approvals
  const { data, isLoading, isError, refetch } = useQuery<ApiResponse>({
    queryKey: ['approvals', page, limit, search, status, documentTypeId, sortBy, sortOrder, creatorSearch],
    queryFn: async () => {
      const params = new URLSearchParams();
      params.append('page', page.toString());
      params.append('limit', limit.toString());
      if (search) params.append('search', search);
      if (status) params.append('status', status);
      if (documentTypeId) params.append('document_type_id', documentTypeId);
      if (sortBy) params.append('sort_by', sortBy);
      if (sortOrder) params.append('sort_order', sortOrder);
      if (creatorSearch) params.append('creator_search', creatorSearch);

      const response = await fetchJson<ApiResponse>(`/approvals/my-pending?${params.toString()}`);
      return response;
    },
  });

  // Fetch document types for filter
  const { data: documentTypes } = useQuery({
    queryKey: ['document-types'],
    queryFn: async () => {
      const response = await fetchJson<any>('/document-types');
      return Array.isArray(response) ? response : [];
    },
  });

  const statistics = data?.statistics || {
    total: 0,
    pending: 0,
    approved: 0,
    rejected: 0,
    info_requested: 0,
  };

  const approvals = data?.approvals || [];
  const pagination = data?.pagination || {
    page: 1,
    limit: 10,
    total: 0,
    totalPages: 0,
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Phê duyệt của tôi"
        description="Theo dõi và xử lý các nhiệm vụ phê duyệt được giao cho bạn"
        icon={ClipboardList}
        iconColor="text-blue-600"
      />

      {/* Metric Cards */}
      <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5" aria-label="Tổng quan phê duyệt">
        <MetricCard
          title={t("approvals.metrics.total")}
          value={statistics.total}
          icon={FileText}
          iconColor="text-blue-600"
          iconBgColor="bg-blue-100"
        />
        <MetricCard
          title={getApprovalStatusLabel('pending', t)}
          value={statistics.pending}
          icon={Clock}
          iconColor="text-orange-600"
          iconBgColor="bg-orange-100"
        />
        <MetricCard
          title={getApprovalStatusLabel('approved', t)}
          value={statistics.approved}
          icon={CheckCircle2}
          iconColor="text-green-600"
          iconBgColor="bg-green-100"
        />
        <MetricCard
          title={getApprovalStatusLabel('rejected', t)}
          value={statistics.rejected}
          icon={XCircle}
          iconColor="text-red-600"
          iconBgColor="bg-red-100"
        />
        <MetricCard
          title={getApprovalStatusLabel('info_requested', t)}
          value={statistics.info_requested}
          icon={ClipboardList}
          iconColor="text-violet-600"
          iconBgColor="bg-violet-100"
        />
      </section>

      {/* Filters */}
      <section className="space-y-4 rounded-xl border bg-white p-4 shadow-sm">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-wrap gap-2">
            {[
              ['all', 'Tất cả'],
              ['pending', getApprovalStatusLabel('pending', t)],
              ['approved', getApprovalStatusLabel('approved', t)],
              ['rejected', getApprovalStatusLabel('rejected', t)],
              ['info_requested', getApprovalStatusLabel('info_requested', t)],
            ].map(([value, label]) => (
              <button key={value} type="button" onClick={() => { setStatus(value === 'all' ? '' : value); setPage(1); }} className={`rounded-lg px-3 py-2 text-sm font-medium transition-colors ${(status || 'all') === value ? 'bg-blue-600 text-white' : 'bg-slate-50 text-slate-600 hover:bg-slate-100'}`}>{label}</button>
            ))}
          </div>
          <div className="relative w-full lg:w-80">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <Input id="search" placeholder={t("approvals.filters.searchPlaceholder")} value={search} onChange={(event) => { setSearch(event.target.value); setPage(1); }} className="pl-9" disabled={isLoading} />
          </div>
        </div>

        <div className="grid gap-3 border-t bg-slate-50/60 p-3 sm:grid-cols-2 xl:grid-cols-4">
          {/* Search */}
          {/* Document Type Filter */}
          <div>
            <Select
              value={documentTypeId || "all"}
              onValueChange={(value) => {
                setDocumentTypeId(value === "all" ? "" : value);
                setPage(1);
              }}
              disabled={isLoading}
            >
              <SelectTrigger id="docType">
                <SelectValue placeholder={t("approvals.filters.allDocumentTypes")} />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">{t("approvals.filters.allDocumentTypes")}</SelectItem>
                {documentTypes?.map((type: any) => (
                  <SelectItem key={type.id} value={type.id.toString()}>
                    {type.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {/* Creator Filter */}
          <div>
            <Input
              id="creator"
              placeholder={t("approvals.filters.creatorPlaceholder")}
              value={creatorSearch}
              onChange={(e) => {
                setCreatorSearch(e.target.value);
                setPage(1);
              }}
              disabled={isLoading}
            />
          </div>
          <div>
            <Select
              value={`${sortBy}-${sortOrder}`}
              onValueChange={(value) => {
                const [newSortBy, newSortOrder] = value.split('-');
                setSortBy(newSortBy);
                setSortOrder(newSortOrder);
                setPage(1);
              }}
              disabled={isLoading}
            >
              <SelectTrigger id="sort">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="created_at-desc">{t("approvals.filters.newest")}</SelectItem>
                <SelectItem value="created_at-asc">{t("approvals.filters.oldest")}</SelectItem>
                <SelectItem value="document_number-asc">{t("approvals.filters.documentNumberAsc")}</SelectItem>
                <SelectItem value="document_number-desc">{t("approvals.filters.documentNumberDesc")}</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <Button variant="outline" onClick={() => void refetch()} disabled={isLoading} className="w-full">Làm mới danh sách</Button>
        </div>
      </section>

      {/* Approvals List */}
      <section className="overflow-hidden rounded-xl border bg-white shadow-sm">
        <AsyncStatus message={isLoading ? 'Đang tải yêu cầu phê duyệt...' : isError ? 'Không thể tải yêu cầu phê duyệt.' : approvals.length === 0 ? 'Không có yêu cầu phê duyệt.' : `${approvals.length} yêu cầu phê duyệt đã tải.`} />
        {isLoading ? (
          <div className="divide-y">
            {[1, 2, 3, 4, 5].map((i) => (
              <div key={i} className="p-4 animate-pulse">
                <div className="flex items-start justify-between">
                  <div className="flex-1 space-y-3">
                    <div className="flex items-center gap-3">
                      <div className="w-5 h-5 bg-gray-200 rounded"></div>
                      <div className="flex-1 space-y-2">
                        <div className="h-5 bg-gray-200 rounded w-3/4"></div>
                        <div className="h-4 bg-gray-200 rounded w-1/4"></div>
                      </div>
                    </div>
                    <div className="flex gap-4">
                      <div className="h-4 bg-gray-200 rounded w-24"></div>
                      <div className="h-4 bg-gray-200 rounded w-32"></div>
                      <div className="h-4 bg-gray-200 rounded w-28"></div>
                    </div>
                  </div>
                  <div className="ml-4">
                    <div className="h-6 bg-gray-200 rounded-full w-24"></div>
                  </div>
                </div>
              </div>
            ))}
          </div>
        ) : isError ? (
          <div className="p-12 text-center">
            <h3 className="text-lg font-medium text-gray-900 mb-2">Không thể tải yêu cầu phê duyệt</h3>
            <p className="text-gray-500 mb-4">Không thể tải yêu cầu phê duyệt. Vui lòng thử lại.</p>
            <Button onClick={() => void refetch()}>Thử lại</Button>
          </div>
        ) : approvals.length === 0 ? (
          <div className="p-12 text-center">
            <ClipboardList className="w-12 h-12 text-gray-400 mx-auto mb-4" />
            <h3 className="text-lg font-medium text-gray-900 mb-2">
              Không có yêu cầu phê duyệt
            </h3>
            <p className="text-gray-500">
              {search || status || documentTypeId || creatorSearch
                ? 'Không tìm thấy kết quả phù hợp với bộ lọc'
                : 'Bạn chưa có yêu cầu phê duyệt nào'}
            </p>
          </div>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                  <tr>
                    <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                      Mã yêu cầu
                    </th>
                    <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                      Tên tài liệu
                    </th>
                    <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                      Người tạo
                    </th>
                    <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                      Ngày tạo
                    </th>
                    <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                      Trạng thái
                    </th>
                    <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                      Hành động
                    </th>
                  </tr>
                </thead>
                <tbody className="bg-white divide-y divide-gray-200">
                  {approvals.map((item) => (
                    <tr key={item.id} className="transition-colors hover:bg-slate-50">
                      <td className="px-4 py-4 whitespace-nowrap">
                        <div className="flex items-center gap-2">
                          <FileText className="w-4 h-4 text-blue-600" />
                          <span className="text-sm font-medium text-gray-900">
                            {item.document.document_number || `#${item.document_id}`}
                          </span>
                        </div>
                      </td>
                      <td className="px-4 py-4">
                        <div className="flex flex-col gap-1">
                          <span 
                            className="text-sm font-medium text-gray-900 hover:underline cursor-pointer" 
                            onClick={() => router.push(`/approvals/${item.id}`)}
                          >
                            {item.document.original_file_name || item.document.title || `Document #${item.document_id}`}
                          </span>
                          <Badge variant="secondary" className="text-xs w-fit">
                            {item.document.document_type.name}
                          </Badge>
                        </div>
                      </td>
                      <td className="px-4 py-4 whitespace-nowrap">
                        <div className="flex items-center gap-2">
                          <User className="w-4 h-4 text-gray-400" />
                          <span className="text-sm text-gray-900">
                            {item.document.owner?.full_name || item.document.owner?.email}
                          </span>
                        </div>
                      </td>
                      <td className="px-4 py-4 whitespace-nowrap">
                        <div className="flex items-center gap-1 text-sm text-gray-500">
                          <Clock className="w-4 h-4" />
                          <span>{dayjs(item.created_at).format('DD/MM/YYYY')}</span>
                        </div>
                      </td>
                      <td className="px-4 py-4 whitespace-nowrap">
                        <Badge 
                          variant={
                            item.action === 'approved' ? 'default' :
                            item.action === 'rejected' ? 'destructive' :
                            'secondary'
                          }
                          className="text-xs"
                        >
                          {item.workflow_step.step_name}
                        </Badge>
                      </td>
                      <td className="px-4 py-4 whitespace-nowrap">
                        <Button 
                          size="sm" 
                          variant="outline"
                          onClick={() => router.push(`/approvals/${item.id}`)}
                        >
                          {t("common.view")}
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Pagination */}
            <div className="flex flex-col gap-3 border-t px-4 py-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-center gap-2">
                <span className="text-sm text-gray-700">
                  Hiển thị {((pagination.page - 1) * pagination.limit) + 1} - {Math.min(pagination.page * pagination.limit, pagination.total)} trong tổng số {pagination.total}
                </span>
                <Select
                  value={limit.toString()}
                  onValueChange={(value) => {
                    setLimit(parseInt(value));
                    setPage(1);
                  }}
                  disabled={isLoading}
                >
                  <SelectTrigger className="w-20">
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
                  onClick={() => setPage(1)}
                  disabled={page === 1 || isLoading}
                >
                  <ChevronsLeft className="w-4 h-4" />
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setPage(page - 1)}
                  disabled={page === 1 || isLoading}
                >
                  <ChevronLeft className="w-4 h-4" />
                </Button>
                <span className="text-sm text-gray-700 px-2">
                  Trang {pagination.page} / {pagination.totalPages || 1}
                </span>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setPage(page + 1)}
                  disabled={page >= pagination.totalPages || isLoading}
                >
                  <ChevronRight className="w-4 h-4" />
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setPage(pagination.totalPages)}
                  disabled={page >= pagination.totalPages || isLoading}
                >
                  <ChevronsRight className="w-4 h-4" />
                </Button>
              </div>
            </div>
          </>
        )}
      </section>
    </div>
  );
}
