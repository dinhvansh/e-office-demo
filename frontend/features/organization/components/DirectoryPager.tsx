import { Button } from '@/components/ui/button';
import { ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight } from 'lucide-react';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';

type Props = { total: number; page: number; size: number; onPage: (page: number) => void; onSize: (size: number) => void };

export function DirectoryPager({ total, page, size, onPage, onSize }: Props) {
  const pages = Math.max(1, Math.ceil(total / size));
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 p-3 text-sm text-slate-600">
      <div className="flex items-center gap-2">
        <span>{(page - 1) * size + 1}–{Math.min(page * size, total)} / {total}</span>
        <Select value={String(size)} onValueChange={value => { onSize(Number(value)); onPage(1); }}>
          <SelectTrigger className="h-9 w-28" aria-label="Số dòng mỗi trang"><SelectValue /></SelectTrigger>
          <SelectContent collisionPadding={12}>{[10, 20, 30, 50].map(n => <SelectItem key={n} value={String(n)}>{n} / trang</SelectItem>)}</SelectContent>
        </Select>
      </div>
      {pages > 1 && <div className="flex flex-wrap items-center gap-1">
        <Button size="icon" variant="outline" aria-label="Trang đầu" disabled={page === 1} onClick={() => onPage(1)}><ChevronsLeft size={16} /></Button>
        <Button size="icon" variant="outline" aria-label="Trang trước" disabled={page === 1} onClick={() => onPage(page - 1)}><ChevronLeft size={16} /></Button>
        <span className="px-2">{page} / {pages}</span>
        <Button size="icon" variant="outline" aria-label="Trang sau" disabled={page === pages} onClick={() => onPage(page + 1)}><ChevronRight size={16} /></Button>
        <Button size="icon" variant="outline" aria-label="Trang cuối" disabled={page === pages} onClick={() => onPage(pages)}><ChevronsRight size={16} /></Button>
      </div>}
    </div>
  );
}
