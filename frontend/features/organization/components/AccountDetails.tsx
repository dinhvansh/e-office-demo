import { Badge } from '@/components/ui/badge';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import type { User } from '../model/directory';

export function AccountDetails({ account, status, close, restore }: {
  account: User; status: string; close: () => void; restore: () => void;
}) {
  const fields = [
    ['Phòng ban', account.department?.name], ['Chức danh', account.position?.name],
    ['Quản lý trực tiếp', account.manager?.full_name || account.manager?.email],
    ['Số điện thoại', account.phone], ['Trạng thái', status],
    ['Ngày tạo', new Date(account.created_at).toLocaleDateString('vi-VN')],
  ];
  return <Dialog open onOpenChange={open => { if (!open) close(); }}>
    <DialogContent className="min-w-0 [overflow-wrap:anywhere]" onCloseAutoFocus={event => { event.preventDefault(); restore(); }}>
      <DialogHeader className="min-w-0 pr-10 text-left">
        <DialogTitle>{account.full_name || account.email}</DialogTitle>
        <DialogDescription>{account.full_name ? account.email : 'Thông tin tài khoản'}</DialogDescription>
      </DialogHeader>
      <dl className="grid min-w-0 gap-4 rounded-xl bg-slate-50 p-4 sm:grid-cols-2">
        {fields.map(([label, value]) => <div key={label}><dt className="text-xs text-slate-500">{label}</dt>
          <dd className="mt-1 text-sm font-medium">{value || 'Chưa có'}</dd></div>)}
      </dl>
      <div className="min-w-0 space-y-2">
        <h3 className="text-sm font-semibold">Vai trò ({account.user_roles.length})</h3>
        <div className="flex flex-wrap gap-2">
          {account.user_roles.map(({ role }) => <Badge key={role.id} variant="secondary" className="max-w-full whitespace-normal">{role.name}</Badge>)}
          {!account.user_roles.length && <p className="text-sm text-slate-500">Chưa gán vai trò</p>}
        </div>
      </div>
      {account.status === 'pending' && <p className="text-sm text-slate-600">Chưa hỗ trợ duyệt tài khoản tại đây.</p>}
    </DialogContent>
  </Dialog>;
}
