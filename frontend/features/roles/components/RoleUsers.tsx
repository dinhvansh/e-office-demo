import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { StatusTag } from '@/components/ui/status-tag';
import { useRoleUsers } from '../hooks/useRoles';
import { normalize, type Role } from '../model/roles';

export function RoleUsers({ role, close, restoreFocus }: { role: Role; close: () => void; restoreFocus: () => void }) {
  const [query, setQuery] = useState('');
  const users = useRoleUsers(role.id);
  const visible = users.data?.filter(user =>
    normalize([user.full_name, user.email, user.department?.name, user.position?.name].join(' ')).includes(normalize(query))) ?? [];
  return <Dialog open onOpenChange={open => { if (!open) close(); }}>
    <DialogContent className="flex max-h-[calc(100dvh-1.5rem)] flex-col gap-3 overflow-hidden p-4 sm:p-6"
      onCloseAutoFocus={event => { event.preventDefault(); restoreFocus(); }}>
      <DialogHeader className="pr-10 text-left">
        <DialogTitle className="text-xl">Người dùng có vai trò</DialogTitle>
        <DialogDescription className="line-clamp-2 [overflow-wrap:anywhere]">{role.name}</DialogDescription>
      </DialogHeader>
      {users.isPending ? <p role="status">Đang tải người dùng…</p> : users.isError
        ? <div role="alert">Không thể tải người dùng. <Button variant="outline" onClick={() => void users.refetch()}>Thử lại</Button></div>
        : <>
          <Input type="search" aria-label="Tìm người dùng có vai trò" placeholder="Tên, email, phòng ban hoặc chức danh" value={query} onChange={event => setQuery(event.target.value)} />
          <p role="status" className="text-sm text-slate-600">{visible.length}/{users.data.length} người dùng</p>
          <div className="min-h-0 divide-y overflow-y-auto">
            {visible.map(user => <div key={user.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
              <div className="min-w-0 text-sm [overflow-wrap:anywhere]">
                <p className="font-medium">{user.full_name || user.email}</p>
                {user.full_name && <p>{user.email}</p>}
                <p className="text-slate-600">{[user.department?.name, user.position?.name].filter(Boolean).join(' · ')}</p>
              </div>
              <StatusTag status={user.status} />
            </div>)}
            {!visible.length && <p className="py-3 text-sm">{users.data.length ? 'Không tìm thấy người dùng phù hợp.' : 'Chưa có người dùng'}</p>}
          </div>
        </>}
      <DialogFooter><Button variant="outline" onClick={close}>Đóng</Button></DialogFooter>
    </DialogContent>
  </Dialog>;
}
