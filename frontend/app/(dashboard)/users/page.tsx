'use client';

import { changedUserFields } from '@/features/organization/model/directory';
import { useState } from 'react';
import { DirectoryList } from '@/features/organization/components/DirectoryList';
import { useUsers } from '@/features/organization/hooks/useDirectory';
import type { User, UserWrite } from '@/features/organization/model/directory';
import { AsyncErrorState } from '@/components/ui/async-state';
import { Plus, Edit, Trash2, Users as UsersIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { DashboardHeaderPortal as PageHeader } from '@/components/ui/dashboard-header-portal';
import { useAuth } from '@/components/providers/auth-provider';
import { toast } from 'sonner';
import { ApproveRejectDialog } from '@/components/users/ApproveRejectDialog';
import { useDestructiveConfirmation } from '@/components/providers/destructive-confirmation-provider';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';

const MIN_PASSWORD_LENGTH = 6;
const statuses: Record<string, string> = {
  active: 'Hoạt động', inactive: 'Không hoạt động', pending: 'Chờ duyệt', rejected: 'Đã từ chối',
};

export default function UsersPage() {
  const { tenant, user } = useAuth();
  return <Users key={[tenant?.id, user?.id, user?.role].join('/')} />;
}

function Users() {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [editingUser, setEditingUser] = useState<User | null>(null);
  const [approveRejectDialog, setApproveRejectDialog] = useState<{
    open: boolean;
    user: User | null;
    action: 'approve' | 'reject';
  }>({ open: false, user: null, action: 'approve' });
  const [formData, setFormData] = useState({
    email: '',
    password: '',
    full_name: '',
    phone: '',
    department_id: '',
    position_id: '',
    manager_id: '',
    role_ids: [] as number[],
  });
  const confirmDestructive = useDestructiveConfirmation();
  const { query, canRead, canCreate, canUpdate, canDelete, save, remove, decision, canReadDepartments, canReadPositions, canReadRoles, managers,
    roles: roleQuery, positions: positionQuery, departments: departmentQuery } = useUsers(search, statusFilter, showCreateModal);
  const users = [...(query.data ?? [])].sort((a, b) => b.id - a.id);
  const departments = (departmentQuery.data ?? []).filter(item => item.is_active);
  const roles = roleQuery.data ?? [];
  const positions = (positionQuery.data?.positions ?? []).filter(item => item.is_active);
  const lookups = [managers, ...(canReadRoles ? [roleQuery] : []),
    ...(canReadDepartments ? [departmentQuery] : []), ...(canReadPositions ? [positionQuery] : [])];
  const lookupFailed = lookups.some(item => item.isError);
  const resetForm = () => {
    setShowCreateModal(false);
    setEditingUser(null);
    setFormData({ email: '', password: '', full_name: '', phone: '', department_id: '', position_id: '', manager_id: '', role_ids: [] });
  };
  const handleApproveReject = async (userId: number, reason?: string) => {
    if (canUpdate) await decision.mutateAsync({ id: userId, action: approveRejectDialog.action, reason });
  };
  const edit = (user: User) => {
    setEditingUser(user);
    setFormData({
      email: user.email, password: '', full_name: user.full_name || '', phone: user.phone || '',
      department_id: user.department?.id.toString() || '',
      position_id: (user.position_id ?? user.position?.id)?.toString() || '',
      manager_id: (user.manager_id ?? user.manager?.id)?.toString() || '',
      role_ids: user.user_roles.map(item => item.role.id),
    });
    setShowCreateModal(true);
  };
  const deleteUser = (user: User) => confirmDestructive({
    title: 'Xóa người dùng', targetName: user.full_name || user.email,
    description: 'Người dùng sẽ bị xóa khỏi workspace và không thể khôi phục từ màn hình này.',
    confirmLabel: 'Xóa người dùng', errorMessage: 'Không thể xóa người dùng. Vui lòng thử lại.',
  }, () => remove.mutateAsync(user.id));

  if (!canRead) return <p>Bạn không có quyền xem người dùng.</p>;
  return (
    <div className="min-w-0 space-y-4">
      <PageHeader title="Quản lý người dùng" mobileTitle="Người dùng" icon={UsersIcon} iconColor="text-indigo-600"
        description="Tài khoản, vai trò và phòng ban"
        actions={canCreate && canReadDepartments && canReadPositions && <Button onClick={() => setShowCreateModal(true)}><Plus size={16} />Thêm người dùng</Button>} />
      <DirectoryList label="Tìm theo email hoặc tên" search={search} onSearch={setSearch}
        filter={statusFilter} onFilter={value => setStatusFilter(value === 'all' ? '' : value)} options={statuses}
        loading={query.isLoading} error={query.isError} retry={() => void query.refetch()}
        rows={users} columns={['Người dùng', 'Đơn vị', 'Vai trò', 'Trạng thái', 'Thao tác']}
        render={user => <>
          <td><p className="font-medium">{user.full_name || user.email}</p>
            {user.full_name && <p className="text-slate-600">{user.email}</p>}
            {user.phone && <p>{user.phone}</p>}
            <p className="text-xs text-slate-500">Ngày tạo {new Date(user.created_at).toLocaleDateString('vi-VN')}</p></td>
          <td><p className="font-medium">{user.department?.name || 'Chưa có phòng ban'}</p>
            <p>{user.position?.name || 'Chưa có chức danh'}</p>
            {user.manager && <p className="text-xs text-slate-600">Quản lý · {user.manager.full_name || user.manager.email}</p>}
            <p className="text-xs text-slate-500">{[user.tenant?.name, user.tenant?.domain].filter(Boolean).join(' · ')}</p></td>
          <td><div className="flex flex-wrap gap-1">{user.user_roles.map(({ role }) =>
            <Badge key={role.id} variant="secondary" className="max-w-full whitespace-normal">{role.name}</Badge>)}</div></td>
          <td><Badge variant="secondary" className={user.status === 'active' ? 'bg-emerald-50 text-emerald-800' : 'whitespace-normal'}>
            {statuses[user.status] ?? user.status}</Badge></td>
          <td><div className="flex flex-wrap gap-1 lg:justify-end">
            {user.status === 'pending' ? canUpdate && <>
              <Button size="sm" onClick={() => setApproveRejectDialog({ open: true, user, action: 'approve' })}>Phê duyệt</Button>
              <Button size="sm" variant="outline" onClick={() => setApproveRejectDialog({ open: true, user, action: 'reject' })}>Từ chối</Button>
            </> : <>
              {canUpdate && <Button variant="ghost" size="icon" aria-label={'Chỉnh sửa ' + (user.full_name || user.email)}
                onClick={() => edit(user)}><Edit size={16} /></Button>}
              {canDelete && <Button variant="ghost" size="icon" aria-label={'Xóa ' + (user.full_name || user.email)}
                disabled={remove.isPending} onClick={() => deleteUser(user)}><Trash2 size={16} className="text-destructive" /></Button>}
            </>}
          </div></td>
        </>} />
      <Dialog open={showCreateModal} onOpenChange={open => { if (!open) resetForm(); }}>
        <DialogContent className="sm:max-w-[500px] max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{editingUser ? 'Chỉnh sửa người dùng' : 'Thêm người dùng mới'}</DialogTitle>
            <DialogDescription>
              {editingUser ? 'Cập nhật thông tin người dùng' : 'Tạo tài khoản người dùng mới'}
            </DialogDescription>
          </DialogHeader>
          {lookupFailed && <AsyncErrorState message="Không thể tải danh mục người dùng" retryLabel="Thử lại"
            onRetry={() => lookups.forEach(item => { if (item.isError) void item.refetch(); })} />}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (save.isPending || lookupFailed || !(editingUser ? canUpdate : canCreate)) return;
              if (!editingUser && !formData.department_id) {
                toast.error('Vui lòng chọn phòng ban');
                return;
              }
              if (!editingUser && !formData.position_id) {
                toast.error('Vui lòng chọn chức danh');
                return;
              }
              const submitData: UserWrite = {
                ...formData,
                department_id: canReadDepartments && formData.department_id ? Number(formData.department_id) : undefined,
                position_id: canReadPositions && formData.position_id ? Number(formData.position_id) : undefined,
                manager_id: formData.manager_id ? Number(formData.manager_id) : editingUser ? null : undefined,
              };
              if (!canReadRoles) delete submitData.role_ids;
              if (!editingUser && !submitData.password) {
                toast.error('Vui lòng nhập mật khẩu');
                return;
              }
              if (submitData.password && submitData.password.length < MIN_PASSWORD_LENGTH) {
                toast.error(`Mật khẩu phải có ít nhất ${MIN_PASSWORD_LENGTH} ký tự`);
                return;
              }
              if (editingUser && !submitData.password) {
                delete submitData.password;
              }
              save.mutate({ id: editingUser?.id ?? null, data: editingUser ? changedUserFields(submitData, editingUser) : submitData }, { onSuccess: resetForm });
            }}
            className="space-y-4"
          >
            <div className="space-y-2">
              <Label htmlFor="email">Email *</Label>
              <Input
                id="email"
                type="email"
                value={formData.email}
                onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                placeholder="user@example.com"
                required
                disabled={!!editingUser}
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="password">
                Mật khẩu {editingUser ? '(để trống nếu không đổi)' : '*'}
              </Label>
              <Input
                id="password"
                name="new-password"
                type="password"
                autoComplete="new-password"
                value={formData.password}
                onChange={(e) => setFormData({ ...formData, password: e.target.value })}
                placeholder="••••••••"
                required={!editingUser}
                minLength={MIN_PASSWORD_LENGTH}
                aria-invalid={formData.password.length > 0 && formData.password.length < MIN_PASSWORD_LENGTH}
                aria-describedby="password-help"
              />
              <p
                id="password-help"
                className={`text-xs ${
                  formData.password.length > 0 && formData.password.length < MIN_PASSWORD_LENGTH
                    ? 'text-destructive'
                    : 'text-muted-foreground'
                }`}
              >
                {editingUser
                  ? `Để trống nếu không đổi. Mật khẩu mới phải có ít nhất ${MIN_PASSWORD_LENGTH} ký tự.`
                  : `Mật khẩu phải có ít nhất ${MIN_PASSWORD_LENGTH} ký tự.`}
              </p>
            </div>

            <div className="space-y-2">
              <Label htmlFor="full_name">Họ và tên</Label>
              <Input
                id="full_name"
                value={formData.full_name}
                onChange={(e) => setFormData({ ...formData, full_name: e.target.value })}
                placeholder="Nguyễn Văn A"
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="phone">Số điện thoại</Label>
              <Input
                id="phone"
                value={formData.phone}
                onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                placeholder="0912345678"
              />
            </div>

            {canReadDepartments && <div className="space-y-2">
              <Label htmlFor="department_id">Phòng ban</Label>
              <Select value={formData.department_id || undefined} onValueChange={(department_id) => setFormData({ ...formData, department_id })} required={!editingUser}>
                <SelectTrigger id="department_id"><SelectValue placeholder="-- Chọn phòng ban --" /></SelectTrigger>
                <SelectContent>
                {departments.map((dept) => (
                  <SelectItem key={dept.id} value={String(dept.id)}>{dept.name}</SelectItem>
                ))}
                </SelectContent>
              </Select>
            </div>}

            {canReadPositions && <div className="space-y-2">
              <Label htmlFor="position_id">Chức danh</Label>
              <Select value={formData.position_id || undefined} onValueChange={(position_id) => setFormData({ ...formData, position_id })} required={!editingUser}>
                <SelectTrigger id="position_id"><SelectValue placeholder="-- Chọn chức danh --" /></SelectTrigger>
                <SelectContent>
                {positions.map((pos) => (
                  <SelectItem key={pos.id} value={String(pos.id)}>{pos.name} ({pos.code})</SelectItem>
                ))}
                </SelectContent>
              </Select>
              <p className="text-xs text-muted-foreground">
                Chức danh công việc của nhân viên
              </p>
            </div>}

            <div className="space-y-2">
              <Label htmlFor="manager_id">Quản lý trực tiếp</Label>
              <Select value={formData.manager_id || 'none'} onValueChange={(manager_id) => setFormData({ ...formData, manager_id: manager_id === 'none' ? '' : manager_id })}>
                <SelectTrigger id="manager_id"><SelectValue /></SelectTrigger>
                <SelectContent><SelectItem value="none">-- Không có --</SelectItem>
                {(managers.data ?? []).filter((u: User) => u.id !== editingUser?.id).map((user: User) => (
                  <SelectItem key={user.id} value={String(user.id)}>{user.full_name || user.email}</SelectItem>
                ))}
                </SelectContent>
              </Select>
              <p className="text-xs text-muted-foreground">
                Dùng cho workflow &quot;Quản lý trực tiếp&quot;
              </p>
            </div>

            {canReadRoles && <div className="space-y-2">
              <Label>Vai trò *</Label>
              <div className="border border-input rounded-md p-3 space-y-2 max-h-40 overflow-y-auto">
                {roles.map((role) => (
                  <label key={role.id} className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={formData.role_ids.includes(role.id)}
                      onChange={(e) => {
                        if (e.target.checked) {
                          setFormData({ ...formData, role_ids: [...formData.role_ids, role.id] });
                        } else {
                          setFormData({ ...formData, role_ids: formData.role_ids.filter(id => id !== role.id) });
                        }
                      }}
                      className="w-4 h-4"
                    />
                    <span className="text-sm">{role.name}</span>
                  </label>
                ))}
              </div>
            </div>}

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={resetForm}
              >
                Hủy
              </Button>
              <Button type="submit" disabled={save.isPending || lookupFailed || lookups.some(item => item.isLoading)}>
                {save.isPending
                  ? (editingUser ? 'Đang cập nhật...' : 'Đang tạo...')
                  : (editingUser ? 'Cập nhật' : 'Tạo')}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Approve/Reject Dialog */}
      <ApproveRejectDialog
        open={approveRejectDialog.open}
        onClose={() => setApproveRejectDialog({ open: false, user: null, action: 'approve' })}
        user={approveRejectDialog.user}
        action={approveRejectDialog.action}
        onConfirm={handleApproveReject}
      />
    </div>
  );
}
