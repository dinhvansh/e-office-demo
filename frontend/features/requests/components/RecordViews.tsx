import { useState } from 'react';
import { Bookmark, Columns3, List, Trash2 } from 'lucide-react';
import { useI18n } from '@/components/providers/i18n-provider';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';

export type Layout = 'list' | 'status' | 'type';
type Filter = { layout: Layout; view: string; q: string };
type Saved = Filter & { name: string };

function load(key: string): Saved[] {
  try {
    const items: unknown = JSON.parse(localStorage.getItem(key) ?? '[]');
    if (!Array.isArray(items)) return [];
    return items.filter(item => item && typeof item.name === 'string' && item.name.trim() && item.name.length <= 40 &&
      typeof item.q === 'string' && item.q.length <= 100 && ['list', 'status', 'type'].includes(item.layout) &&
      ['all', 'drafts', 'processing', 'materialized', 'closed'].includes(item.view)).slice(0, 10);
  } catch { return []; }
}

export function RecordViews({ storageKey, current, onLayout, apply }: {
  storageKey: string; current: Filter; onLayout: (value: Layout) => void; apply: (value: Filter) => void;
}) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  const [saved, setSaved] = useState<Saved[]>([]);
  const [error, setError] = useState<'invalid' | 'error'>();
  const board = current.layout !== 'list';
  function persist(next: Saved[]) {
    try {
      localStorage.setItem(storageKey, JSON.stringify(next));
      setSaved(next);
      setError(undefined);
      return true;
    } catch { setError('error'); return false; }
  }
  return <div className="flex flex-wrap items-center gap-2">
    <div className="inline-flex gap-1 rounded-xl bg-slate-100 p-1">
      <Button size="sm" variant="ghost" aria-pressed={!board} className="aria-pressed:bg-white aria-pressed:shadow-sm" onClick={() => onLayout('list')}>
        <List />{t('recordViews.list')}
      </Button>
      <Button size="sm" variant="ghost" aria-pressed={board} className="aria-pressed:bg-white aria-pressed:shadow-sm" onClick={() => onLayout(board ? current.layout : 'status')}>
        <Columns3 />{t('recordViews.board')}
      </Button>
    </div>
    {board && <Select value={current.layout} onValueChange={v => onLayout(v === 'type' ? 'type' : 'status')}>
      <SelectTrigger className="w-auto gap-2 bg-white" aria-label={t('recordViews.group')}><SelectValue /></SelectTrigger>
      <SelectContent><SelectItem value="status">{t('recordViews.status')}</SelectItem>
        <SelectItem value="type">{t('recordViews.type')}</SelectItem></SelectContent>
    </Select>}
    <Dialog open={open} onOpenChange={value => {
      if (value) { setSaved(load(storageKey)); setError(undefined); setName(''); }
      setOpen(value);
    }}>
      <DialogTrigger asChild><Button variant="outline" className="sm:ml-auto"><Bookmark />{t('recordViews.saved')}</Button></DialogTrigger>
      <DialogContent className="max-h-[85dvh] overflow-y-auto">
        <DialogTitle className="pr-12">{t('recordViews.saved')}</DialogTitle>
        <DialogDescription>{t('recordViews.hint')}</DialogDescription>
        <form className="flex flex-wrap gap-2" onSubmit={event => {
          event.preventDefault();
          const label = name.trim();
          if (!label || saved.some(v => v.name.toLowerCase() === label.toLowerCase()) || saved.length >= 10) return setError('invalid');
          if (persist([...saved, { ...current, name: label }])) setName('');
        }}>
          <Input className="min-w-0 flex-auto sm:w-48" value={name} maxLength={40} onChange={e => setName(e.target.value)}
            aria-label={t('recordViews.name')} placeholder={t('recordViews.name')} />
          <Button disabled={!name.trim()}>{t('recordViews.save')}</Button>
        </form>
        {error && <p role="alert" className="text-sm text-destructive">{t(error === 'error' ? 'recordViews.error' : 'recordViews.invalid')}</p>}
        <ul className="divide-y">{saved.map(item => <li className="flex items-center gap-2 py-1" key={item.name}>
          <Button variant="ghost" className="h-auto min-h-11 min-w-0 flex-1 justify-start whitespace-normal break-all text-left"
            onClick={() => { apply(item); setOpen(false); }}>{item.name}</Button>
          <Button size="icon" variant="ghost" aria-label={t('recordViews.remove') + ' ' + item.name}
            onClick={() => persist(saved.filter(v => v.name !== item.name))}><Trash2 /></Button>
        </li>)}</ul>
      </DialogContent>
    </Dialog>
  </div>;
}
