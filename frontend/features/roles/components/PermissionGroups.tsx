import { useState } from 'react';
import { Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Switch } from '@/components/ui/switch';
import { actionName, groupPermissions, matchesPermission, resourceName, uniquePermissions, type Permission } from '../model/roles';

type Props = {
  permissions: Permission[];
  selected?: Set<number>;
  onChange?: (next: Set<number>) => void;
  onRemove?: (permission: Permission) => void;
  disabled?: boolean;
};

export function PermissionGroups({ permissions, selected, onChange, onRemove, disabled }: Props) {
  const [query, setQuery] = useState('');
  const [onlySelected, setOnlySelected] = useState(false);
  const catalog = uniquePermissions(permissions);
  const groups = groupPermissions(catalog).map(([key, items]) => ({
    key, items, visible: items.filter(item =>
      (!onlySelected || selected?.has(item.id)) && matchesPermission(item, query)),
  })).filter(group => group.visible.length);
  function toggle(items: Permission[], checked: boolean) {
    const next = new Set(selected);
    for (const item of items) {
      if (checked) next.add(item.id);
      else next.delete(item.id);
    }
    onChange?.(next);
  }
  return <section className="min-w-0 space-y-3" aria-label="Quyền hạn">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h3 className="text-sm font-semibold">{selected ? 'Quyền hạn' : 'Danh sách quyền'}</h3>
      <Badge variant="secondary" role="status">{selected
        ? 'Đã chọn ' + selected.size + '/' + catalog.length + ' quyền'
        : catalog.length + ' quyền'}</Badge>
    </div>
    {catalog.length === 0 ? <p className="text-sm text-slate-600">{selected ? 'Danh mục quyền trống.' : 'Chưa gán quyền'}</p> : <>
      <div className="flex flex-wrap items-center gap-2">
        <Input type="search" aria-label="Tìm quyền" className="min-w-0 flex-1 basis-52"
          value={query} placeholder="Tìm nhóm, quyền hoặc mã quyền" onChange={event => setQuery(event.target.value)}
          onKeyDown={event => { if (event.key === 'Enter') event.preventDefault(); }} />
        {selected && <Button variant={onlySelected ? 'secondary' : 'outline'} size="sm" type="button"
          aria-pressed={onlySelected} onClick={() => setOnlySelected(!onlySelected)}>Chỉ hiện đã chọn</Button>}
      </div>
      {!groups.length && <div role="status" className="space-y-2 rounded-xl border p-4 text-sm">
        <p>Không tìm thấy quyền phù hợp.</p>
        <Button type="button" size="sm" variant="outline" onClick={() => { setQuery(''); setOnlySelected(false); }}>Xóa bộ lọc</Button>
      </div>}
      {groups.map(({ key, items, visible }) => {
        const all = visible.every(item => selected?.has(item.id));
        const name = resourceName(key);
        const action = (all ? 'Bỏ chọn' : 'Chọn') + (visible.length === items.length ? ' cả nhóm' : ' kết quả');
        return <div key={key} className="overflow-hidden rounded-xl border">
          <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-50 px-3 py-2">
            <h4 className="min-w-0 text-sm font-semibold [overflow-wrap:anywhere]">{name}
              <span className="ml-2 text-xs font-normal text-slate-600">{selected
                ? items.filter(item => selected.has(item.id)).length + '/' + items.length
                : items.length}</span>
            </h4>
            {onChange && <Button type="button" variant="ghost" size="sm" className="text-blue-700"
              aria-label={action + ' ' + name} disabled={disabled} onClick={() => toggle(visible, !all)}>{action} ({visible.length})</Button>}
          </div>
          <div className="divide-y">
            {visible.map(item => <div key={item.id} className="flex min-w-0 items-center justify-between gap-3 px-3 py-2">
              <div className="min-w-0 [overflow-wrap:anywhere]">
                <p className="text-sm font-medium">{actionName(item.action)}</p>
                <p className="text-xs text-slate-500">{item.resource}:{item.action}</p>
                {item.description && <p className="mt-1 text-xs text-slate-600">{item.description}</p>}
              </div>
              {onChange && <Switch aria-label={name + ' · ' + actionName(item.action)} checked={selected?.has(item.id)}
                disabled={disabled} onCheckedChange={checked => toggle([item], checked)} />}
              {onRemove && <Button variant="ghost" size="icon" className="shrink-0 text-destructive"
                aria-label={'Xóa quyền ' + item.resource + ':' + item.action} disabled={disabled}
                onClick={() => onRemove(item)}><Trash2 className="h-4 w-4" /></Button>}
            </div>)}
          </div>
        </div>;
      })}
    </>}
  </section>;
}
