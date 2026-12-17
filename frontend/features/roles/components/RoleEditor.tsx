import { useState } from 'react';
import { useDestructiveConfirmation } from '@/components/providers/destructive-confirmation-provider';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { useRoleEditor } from '../hooks/useRoles';
import { uniquePermissions, type Role } from '../model/roles';
import { PermissionGroups } from './PermissionGroups';

type Props = { role: Role | null; current?: Role; close: () => void; restoreFocus: () => void };

export function RoleEditor({ role, current, close, restoreFocus }: Props) {
  const { catalog, save } = useRoleEditor(role?.id);
  const confirm = useDestructiveConfirmation();
  const [name, setName] = useState(role?.name ?? '');
  const [description, setDescription] = useState(role?.description ?? '');
  const assigned = role?.role_permissions.map(row => row.permission) ?? [];
  const initial = new Set(assigned.map(item => item.id));
  const [selected, setSelected] = useState(() => new Set(initial));
  const removed = [...initial].filter(id => !selected.has(id)).length;
  const added = [...selected].filter(id => !initial.has(id)).length;
  const dirty = added + removed > 0 || name !== (role?.name ?? '') || description !== (role?.description ?? '');
  const stale = role && (!current || current.is_system || current.name !== role.name || current.description !== role.description ||
    current.role_permissions.length !== role.role_permissions.length || current.role_permissions.some(row => !initial.has(row.permission.id)));
  const available = uniquePermissions(catalog.data ?? []);
  const knownIds = new Set(available.map(item => item.id));
  const missing = [...initial, ...selected].some(id => !knownIds.has(id));
  const blocked = save.isPending || !name.trim() || !!stale || !catalog.isSuccess || missing || !dirty;

  function requestClose() {
    if (save.isPending) return;
    if (!dirty) return close();
    confirm({
      title: 'Bỏ thay đổi chưa lưu?', targetName: name.trim() || 'Vai trò mới',
      description: 'Tên, mô tả và các quyền vừa chỉnh sửa sẽ bị bỏ.', confirmLabel: 'Bỏ thay đổi',
    }, async () => close());
  }

  return <Dialog open onOpenChange={open => { if (!open) requestClose(); }}>
    <DialogContent onCloseAutoFocus={event => { event.preventDefault(); restoreFocus(); }}
      className="flex max-h-[calc(100dvh-1.5rem)] max-w-3xl flex-col gap-4 overflow-hidden p-4 sm:p-6">
      <DialogHeader className="shrink-0 pr-10 text-left">
        <DialogTitle className="text-xl">{role ? 'Chỉnh sửa vai trò' : 'Tạo vai trò mới'}</DialogTitle>
        <DialogDescription>{role ? role._count.user_roles + ' người dùng đang có vai trò này.' : 'Chọn quyền cho vai trò mới.'}</DialogDescription>
      </DialogHeader>
      <form className="flex min-h-0 flex-col gap-3" onSubmit={event => {
        event.preventDefault();
        if (blocked) return;
        const input = { name: name.trim(), description, permission_ids: [...selected] };
        if (removed) {
          confirm({
            title: 'Xác nhận thay đổi quyền', targetName: name.trim(),
            description: 'Bỏ ' + removed + ' quyền và thêm ' + added + ' quyền. Thay đổi áp dụng cho ' + role?._count.user_roles + ' người dùng.',
            confirmLabel: 'Cập nhật', errorMessage: 'Không thể cập nhật. Hãy kiểm tra quyền được phép cấp và thử lại.',
          }, async () => { await save.mutateAsync(input); close(); });
        } else save.mutate(input, { onSuccess: close });
      }}>
        <div className="min-h-0 space-y-4 overflow-y-auto overscroll-contain px-1 py-1">
          <div className="grid min-w-0 gap-3 sm:grid-cols-2">
            <div className="min-w-0 space-y-2">
              <Label htmlFor="name">Tên vai trò *</Label>
              <Input id="name" value={name} disabled={save.isPending} maxLength={255}
                onChange={event => setName(event.target.value)} placeholder="Nhập tên vai trò" required />
              {name && !name.trim() && <p role="alert" className="text-sm text-destructive">Nhập tên vai trò.</p>}
            </div>
            <div className="min-w-0 space-y-2">
              <Label htmlFor="description">Mô tả</Label>
              <Textarea id="description" rows={2} disabled={save.isPending} value={description} className="min-h-10"
                onChange={event => setDescription(event.target.value)} placeholder="Nhập mô tả vai trò" />
            </div>
          </div>
          {catalog.isPending ? <p role="status">Đang tải danh mục quyền…</p>
            : catalog.isError || missing ? <div role="alert" className="space-y-2 text-sm">
              <p>{catalog.isError ? 'Không thể tải danh mục quyền.' : 'Danh mục thiếu quyền của vai trò hoặc bản nháp. Hãy tải lại trước khi lưu.'}</p>
              <Button variant="outline" type="button" disabled={catalog.isFetching} onClick={() => void catalog.refetch()}>Thử lại</Button>
            </div> : <PermissionGroups permissions={available} selected={selected} onChange={setSelected} disabled={save.isPending} />}
        </div>
        {stale ? <p role="alert" className="text-sm text-destructive">Vai trò đã thay đổi. Đóng và mở lại để xem dữ liệu mới.</p>
          : save.isError && <p role="alert" className="text-sm text-destructive">Không thể lưu vai trò. Kiểm tra tên và quyền được phép cấp rồi thử lại.</p>}
        <DialogFooter className="shrink-0 flex-row flex-wrap items-center justify-end gap-2 pt-3">
          {dirty && <span role="status" className="mr-auto text-xs text-slate-600">Thêm {added} · Bỏ {removed}</span>}
          <Button type="button" variant="outline" onClick={requestClose} disabled={save.isPending}>Hủy</Button>
          <Button type="submit" disabled={blocked}>{save.isPending ? 'Đang lưu…' : role ? 'Cập nhật' : 'Tạo'}</Button>
        </DialogFooter>
      </form>
    </DialogContent>
  </Dialog>;
}
