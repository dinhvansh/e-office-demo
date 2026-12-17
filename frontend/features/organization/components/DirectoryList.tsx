import { useState, type ReactNode } from 'react';
import { Search } from 'lucide-react';
import { AsyncErrorState, AsyncListSkeleton } from '@/components/ui/async-state';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { DirectoryPager } from './DirectoryPager';

type Props<T extends { id: number }> = {
  label: string; search: string; onSearch: (value: string) => void;
  filter: string; onFilter: (value: string) => void; options: Record<string, string>;
  rows: T[]; columns: string[]; render: (row: T) => ReactNode;
  loading: boolean; error: boolean; retry: () => void;
};

export function DirectoryList<T extends { id: number }>(props: Props<T>) {
  const { label, search, filter, options, rows, columns, render, loading, error, retry } = props;
  const [current, setCurrent] = useState(1);
  const [size, setSize] = useState(10);
  const page = Math.min(current, Math.max(1, Math.ceil(rows.length / size)));
  return (
    <section className="min-w-0 overflow-hidden rounded-2xl border border-slate-200 bg-white">
      <div className="flex flex-col gap-3 border-b border-slate-100 p-4 sm:flex-row">
        <div className="relative min-w-0 flex-1">
          <Search className="absolute left-3 top-3 h-4 w-4 text-slate-400" />
          <Input type="search" aria-label={label} placeholder={label} className="pl-9" value={search}
            onChange={event => { setCurrent(1); props.onSearch(event.target.value); }} />
        </div>
        <Select value={filter || 'all'} onValueChange={value => { setCurrent(1); props.onFilter(value); }}>
          <SelectTrigger className="w-full sm:w-52" aria-label="Lọc theo trạng thái"><SelectValue /></SelectTrigger>
          <SelectContent collisionPadding={12}>
            <SelectItem value="all">Tất cả trạng thái</SelectItem>
            {Object.entries(options).map(([key, text]) => <SelectItem key={key} value={key}>{text}</SelectItem>)}
          </SelectContent>
        </Select>
      </div>
      {loading ? <AsyncListSkeleton label="Đang tải danh sách" /> :
        error ? <AsyncErrorState message="Không thể tải danh sách" onRetry={retry} retryLabel="Thử lại" /> :
        !rows.length ? <p className="p-10 text-center text-sm text-slate-500">Không có kết quả phù hợp</p> : <>
          <table className="block w-full table-fixed text-left text-sm [overflow-wrap:anywhere] lg:table">
            <thead className="hidden bg-slate-50 text-xs text-slate-600 lg:table-header-group">
              <tr>{columns.map(text => <th className="p-3 font-medium last:text-right" key={text}>{text}</th>)}</tr>
            </thead>
            <tbody className="block divide-y divide-slate-100 lg:table-row-group">
              {rows.slice((page - 1) * size, page * size).map(row =>
                <tr key={row.id} className="grid grid-cols-1 gap-2 p-4 hover:bg-slate-50 sm:grid-cols-2 lg:table-row lg:[&>td]:p-3">
                  {render(row)}
                </tr>)}
            </tbody>
          </table>
          <DirectoryPager total={rows.length} page={page} size={size} onPage={setCurrent} onSize={setSize} />
        </>}
    </section>
  );
}
