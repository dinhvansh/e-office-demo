'use client';

import { useState } from 'react';
import { DirectoryList } from '@/features/organization/components/DirectoryList';
import { usePositions } from '@/features/organization/hooks/useDirectory';
import type { Position } from '@/features/organization/model/directory';
import { useAuth } from '@/components/providers/auth-provider';
import { DashboardHeaderPortal as PageHeader } from '@/components/ui/dashboard-header-portal';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import { toast } from 'sonner';
import { Plus, Pencil, Trash2, Briefcase, Power } from 'lucide-react';

import { useDestructiveConfirmation } from '@/components/providers/destructive-confirmation-provider';

export default function PositionsPage() {
  const { tenant, user } = useAuth();
  return <Positions key={[tenant?.id, user?.id, user?.role].join('/')} />;
}

function Positions() {
  const confirmDestructive = useDestructiveConfirmation();
  
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [editingPosition, setEditingPosition] = useState<Position | null>(null);
  const [filter, setFilter] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [formData, setFormData] = useState({
    code: '',
    name: '',
    description: '',
    can_manage_department: false,
  });

  const { query, canRead, canCreate, canUpdate, canDelete, save, toggle, remove } = usePositions(filter);
  const term = searchQuery.trim().toLocaleLowerCase('vi');
  const rows = (query.data?.positions ?? []).filter(item =>
    [item.name, item.code, item.description].some(value => value?.toLocaleLowerCase('vi').includes(term)));
  const handleOpenDialog = (position?: Position) => {
    if (position) {
      setEditingPosition(position);
      setFormData({
        code: position.code,
        name: position.name,
        description: position.description || '',
        can_manage_department: !!position.can_manage_department,
      });
    } else {
      setEditingPosition(null);
      setFormData({ code: '', name: '', description: '', can_manage_department: false });
    }
    setIsDialogOpen(true);
  };

  const handleCloseDialog = () => {
    setIsDialogOpen(false);
    setEditingPosition(null);
    setFormData({ code: '', name: '', description: '', can_manage_department: false });
  };

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    if (save.isPending || !(editingPosition ? canUpdate : canCreate)) return;
    save.mutate({ id: editingPosition?.id ?? null, data: { ...formData, description: formData.description || undefined } },
      { onSuccess: handleCloseDialog });
  };

  const handleDelete = (position: Position) => {
    if (position._count?.users && position._count.users > 0) {
      toast.error(`Không thể xóa! Có ${position._count.users} nhân viên đang giữ chức danh này.`);
      return;
    }
    
    confirmDestructive({
      title: 'Xóa chức danh',
      targetName: position.name,
      description: 'Chức danh này sẽ bị xóa và không thể khôi phục từ màn hình này.',
      confirmLabel: 'Xóa chức danh',
      errorMessage: 'Không thể xóa chức danh. Vui lòng thử lại.',
    }, () => remove.mutateAsync(position.id));
  };

  if (!canRead) return <p>Bạn không có quyền xem chức danh.</p>;
  const busy = toggle.isPending || remove.isPending || save.isPending;
  return (
    <div className="min-w-0 space-y-4">
      <PageHeader title="Quản lý chức danh" mobileTitle="Chức danh" icon={Briefcase} iconColor="text-violet-600"
        description="Chức danh và quyền quản lý phòng ban"
        actions={canCreate && <Button onClick={() => handleOpenDialog()}><Plus size={16} />Thêm chức danh</Button>} />
      <DirectoryList label="Tìm theo tên, mã hoặc mô tả" search={searchQuery} onSearch={setSearchQuery}
        filter={filter} onFilter={setFilter} options={{ active: 'Hoạt động', inactive: 'Tạm dừng' }}
        loading={query.isLoading} error={query.isError} retry={() => void query.refetch()}
        rows={rows} columns={['Chức danh', 'Phạm vi quản lý', 'Nhân sự', 'Trạng thái', 'Thao tác']}
        render={item => <>
          <td><p className="font-medium">{item.name}</p><p className="text-xs text-slate-500">{item.code}</p>
            {item.description && <p className="mt-1 text-sm text-slate-600">{item.description}</p>}</td>
          <td>{item.can_manage_department ? 'Quản lý phòng ban' : 'Thành viên'}</td>
          <td>{item._count?.users ?? 0} nhân viên</td>
          <td><Badge variant="secondary" className={item.is_active ? 'bg-emerald-50 text-emerald-800' : ''}>
            {item.is_active ? 'Hoạt động' : 'Tạm dừng'}</Badge></td>
          <td><div className="flex flex-wrap lg:justify-end">
            {canUpdate && <>
              <Button variant="ghost" size="icon" aria-label={'Chỉnh sửa ' + item.name} disabled={busy}
                onClick={() => handleOpenDialog(item)}><Pencil size={16} /></Button>
              <Button variant="ghost" size="icon" aria-label={(item.is_active ? 'Tạm dừng ' : 'Kích hoạt ') + item.name}
                title={item.is_active ? 'Tạm dừng' : 'Kích hoạt'} disabled={busy} onClick={() => toggle.mutate(item)}><Power size={16} /></Button>
            </>}
            {canDelete && <Button variant="ghost" size="icon" aria-label={'Xóa ' + item.name}
              disabled={busy} onClick={() => handleDelete(item)}><Trash2 size={16} className="text-destructive" /></Button>}
          </div></td>
        </>} />
      {/* Dialog */}
      <Dialog open={isDialogOpen} onOpenChange={setIsDialogOpen}>
        <DialogContent className="max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>
              {editingPosition ? 'Chỉnh sửa chức danh' : 'Thêm chức danh mới'}
            </DialogTitle>
          </DialogHeader>
          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <Label htmlFor="code">Mã chức danh *</Label>
              <Input
                id="code"
                value={formData.code}
                onChange={(e) => setFormData({ ...formData, code: e.target.value })}
                placeholder="VD: CEO, MANAGER"
                required
                disabled={!!editingPosition}
              />
              <p className="text-xs text-gray-500 mt-1">Chỉ chữ in hoa, số và dấu gạch dưới</p>
            </div>

            <div>
              <Label htmlFor="name">Tên chức danh *</Label>
              <Input
                id="name"
                value={formData.name}
                onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                placeholder="VD: Giám đốc điều hành"
                required
              />
            </div>

            <div>
              <Label htmlFor="description">Mô tả</Label>
              <Textarea
                id="description"
                value={formData.description}
                onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                placeholder="Mô tả về chức danh này..."
                rows={3}
              />
            </div>

            <label className="flex items-start gap-3 rounded-lg border p-3 cursor-pointer hover:bg-muted/40">
              <input type="checkbox" className="mt-1" checked={formData.can_manage_department} onChange={(e) => setFormData({ ...formData, can_manage_department: e.target.checked })} />
              <span><span className="font-medium text-sm block">Có thể quản lý phòng ban</span><span className="text-xs text-muted-foreground">Cho phép nhân viên giữ chức danh này được gán làm Trưởng phòng hoặc Quản lý hỗ trợ.</span></span>
            </label>

            <DialogFooter>
              <Button type="button" variant="outline" onClick={handleCloseDialog}>
                Hủy bỏ
              </Button>
              <Button 
                type="submit" 
                disabled={save.isPending}
              >
                {editingPosition ? 'Cập nhật' : 'Tạo mới'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
