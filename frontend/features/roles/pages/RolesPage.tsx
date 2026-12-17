'use client';

import { useRef, useState } from 'react';
import { RoleEditor } from '@/features/roles/components/RoleEditor';
import { RoleUsers } from '@/features/roles/components/RoleUsers';
import { PermissionGroups } from '@/features/roles/components/PermissionGroups';
import { groupPermissions, normalize, resourceName, type Role } from '@/features/roles/model/roles';
import { useRoles } from '@/features/roles/hooks/useRoles';
import { Plus, Shield, Users, Edit, Trash2 } from 'lucide-react';
import { DashboardHeaderPortal as PageHeader } from '@/components/ui/dashboard-header-portal';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '@/components/ui/card';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import { EmptyState } from '@/components/ui/empty-state';
import { StatusTag } from '@/components/ui/status-tag';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useAuth } from '@/components/providers/auth-provider';
import { DocumentTypePermissionsTab } from '@/components/roles/DocumentTypePermissionsTab';
import { toast } from 'sonner';
import { useDestructiveConfirmation } from '@/components/providers/destructive-confirmation-provider';

export default function RolesPage() {
  const { tenant, user } = useAuth();
  return <RoleWorkspace key={tenant?.id + '/' + user?.id} />;
}

function RoleWorkspace() {
  const [activeTab, setActiveTab] = useState<'document-permissions' | 'system-roles'>('document-permissions');
  const [detailId, setDetailId] = useState<number | null>(null);
  const [usersId, setUsersId] = useState<number | null>(null);
  const [editor, setEditor] = useState<{ role: Role | null } | null>(null);
  const [roleSearch, setRoleSearch] = useState('');
  const opener = useRef<HTMLElement | null>(null);
  function rememberOpener() {
    opener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  }
  function restoreFocus() { opener.current?.focus(); }
  function openEditor(role: Role | null) {
    rememberOpener();
    setEditor({ role });
  }
  const { fetchJson, user, permissions } = useAuth();
  const canCreateRoles = user?.role === 'super_admin' || permissions.includes('roles:create');
  const canUpdateRoles = user?.role === 'super_admin' || permissions.includes('roles:update');
  const canDeleteRoles = user?.role === 'super_admin' || permissions.includes('roles:delete');
  const confirmDestructive = useDestructiveConfirmation();
  const { roles: query, remove, revoke } = useRoles();
  const { isLoading, isError: rolesFailed, refetch: retryRoles } = query;
  const roles = (Array.isArray(query.data) ? [...query.data] : []).sort((a, b) => b.id - a.id);
  const visibleRoles = roles.filter(role => normalize([role.name, role.description].join(' ')).includes(normalize(roleSearch)));
  const selectedRole = roles.find(role => role.id === detailId);
  const viewingRoleUsers = roles.find(role => role.id === usersId);
  return (
    <div className="space-y-6">
      <PageHeader
        icon={Shield}
        title="Vai trò & Quyền" mobileTitle="Phân quyền"
        description="Tra cứu quyền tài liệu và quản trị vai trò hệ thống"
        iconColor="text-rose-600"
        actions={
          activeTab === 'system-roles' && canCreateRoles ? (
            <Button onClick={() => openEditor(null)} className="bg-blue-600 hover:bg-blue-700 shadow-lg shadow-blue-600/30">
              <Plus className="w-4 h-4 mr-2" />
              Tạo vai trò mới
            </Button>
          ) : undefined
        }
      />

      <Tabs value={activeTab} onValueChange={(value) => setActiveTab(value as 'document-permissions' | 'system-roles')} className="space-y-6">
        <TabsList className="grid w-full max-w-md grid-cols-2">
        <TabsTrigger value="document-permissions">Quyền tài liệu</TabsTrigger>
          <TabsTrigger value="system-roles">Vai trò hệ thống</TabsTrigger>
        </TabsList>

        <TabsContent value="document-permissions" className="space-y-6">
          <DocumentTypePermissionsTab fetchJson={fetchJson} />
        </TabsContent>

        <TabsContent value="system-roles" className="space-y-6">
          <div className="flex flex-wrap items-center gap-3">
            <Input className="max-w-md" aria-label="Tìm vai trò" placeholder="Tìm theo tên hoặc mô tả vai trò" value={roleSearch} onChange={event => setRoleSearch(event.target.value)} />
            <span role="status" className="text-sm text-slate-600">{visibleRoles.length} vai trò</span>
          </div>
      <div className="grid grid-cols-1 md:grid-cols-2 2xl:grid-cols-3 gap-4">
        {isLoading ? (
          <>
            <Card className="p-6 space-y-4">
              <Skeleton className="h-12 w-12 rounded-lg" />
              <Skeleton className="h-6 w-3/4" />
              <Skeleton className="h-4 w-full" />
              <Skeleton className="h-4 w-2/3" />
            </Card>
            <Card className="p-6 space-y-4">
              <Skeleton className="h-12 w-12 rounded-lg" />
              <Skeleton className="h-6 w-3/4" />
              <Skeleton className="h-4 w-full" />
              <Skeleton className="h-4 w-2/3" />
            </Card>
            <Card className="p-6 space-y-4">
              <Skeleton className="h-12 w-12 rounded-lg" />
              <Skeleton className="h-6 w-3/4" />
              <Skeleton className="h-4 w-full" />
              <Skeleton className="h-4 w-2/3" />
            </Card>
          </>
        ) : rolesFailed ? (
          <div className="col-span-full" role="alert">Không thể tải vai trò. <Button variant="outline" onClick={() => void retryRoles()}>Thử lại</Button></div>
        ) : roles.length === 0 ? (
          <div className="col-span-full">
            <EmptyState
              icon={Shield}
              title="Chưa có vai trò"
              description="Tạo vai trò đầu tiên để phân quyền cho người dùng trong hệ thống"
              action={canCreateRoles ? {
                label: "Tạo vai trò mới",
                onClick: () => openEditor(null),
              } : undefined}
            />
          </div>
        ) : (
          visibleRoles.length === 0 ? <div className="col-span-full">Không tìm thấy vai trò. <Button variant="outline" onClick={() => setRoleSearch('')}>Xóa bộ lọc</Button></div> :
          visibleRoles.map((role) => {
            const groups = groupPermissions(role.role_permissions.map(row => row.permission));
            return (
              <Card key={role.id} className="hover:shadow-lg hover:border-primary/50 transition-all duration-200">
                <CardHeader>
                  <div className="flex items-start gap-3">
                    <div className="p-2 bg-primary/10 rounded-lg">
                      <Shield className="w-6 h-6 text-primary" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <CardTitle className="text-lg flex flex-wrap items-center gap-2 [overflow-wrap:anywhere]">
                        {role.name}
                        {role.is_system && (
                          <StatusTag
                            status="Hệ thống"
                            variant="info"
                            className="text-xs"
                          />
                        )}
                      </CardTitle>
                      {role.description && (
                        <CardDescription className="mt-1 [overflow-wrap:anywhere]">
                          {role.description}
                        </CardDescription>
                      )}
                    </div>
                  </div>
                </CardHeader>

                <CardContent className="space-y-4">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2 text-sm text-muted-foreground">
                      <Users className="w-4 h-4" />
                      <span>{role._count.user_roles} người dùng</span>
                    </div>
                    {role._count.user_roles > 0 && (
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => { rememberOpener(); setUsersId(role.id); }}
                        className="text-xs"
                      >
                        Xem danh sách
                      </Button>
                    )}
                  </div>

                  <div className="space-y-2">
                    <div className="text-sm font-medium">Quyền:</div>
                    <div className="flex flex-wrap gap-1">
                      {groups.length === 0 && <span className="text-xs text-slate-500">Chưa gán quyền</span>}
                      {groups.slice(0, 3).map(([resource]) => (
                        <Badge key={resource} variant="outline" className="text-xs">
                          {resourceName(resource)}
                        </Badge>
                      ))}
                      {groups.length > 3 && (
                        <Badge className="text-xs bg-blue-50 text-blue-600 border-blue-100 hover:bg-blue-100">
                          +{groups.length - 3} nhóm khác
                        </Badge>
                      )}
                    </div>
                  </div>
                </CardContent>

                <CardFooter className="flex flex-wrap gap-2 pt-4 border-t">
                  <Button
                    variant="outline"
                    size="sm"
                    className="flex-1"
                    onClick={() => { rememberOpener(); setDetailId(role.id); }}
                  >
                    Xem chi tiết
                  </Button>
                  {!role.is_system && (canUpdateRoles || canDeleteRoles) && (
                    <>
                      {canUpdateRoles && <Button
                        variant="ghost"
                        size="icon"
                        className="hover:bg-primary/10 hover:text-primary transition-colors"
                        aria-label={'Chỉnh sửa vai trò ' + role.name}
                        onClick={() => openEditor(role)}
                      >
                        <Edit className="w-4 h-4" />
                      </Button>}
                      {canDeleteRoles && <Button
                        aria-label={'Xóa vai trò ' + role.name}
                        variant="ghost"
                        size="icon"
                        className="hover:bg-destructive/10 hover:text-destructive transition-colors"
                        onClick={() => {
                          if (role._count.user_roles > 0) {
                            toast.error('Không thể xóa vai trò đang được sử dụng');
                            return;
                          }
                          confirmDestructive({
                            title: 'Xóa vai trò',
                            targetName: role.name,
                            description: 'Vai trò này sẽ bị xóa và không thể khôi phục từ màn hình này.',
                            confirmLabel: 'Xóa vai trò',
                            errorMessage: 'Không thể xóa vai trò. Vui lòng thử lại.',
                          }, () => remove.mutateAsync(role.id));
                        }}
                      >
                        <Trash2 className="w-4 h-4 text-destructive" />
                      </Button>}
                    </>
                  )}
                </CardFooter>
              </Card>
            );
          })
        )}
      </div>
        </TabsContent>
      </Tabs>


      {selectedRole && <Dialog open onOpenChange={open => { if (!open) setDetailId(null); }}>
        <DialogContent className="flex max-h-[calc(100dvh-1.5rem)] flex-col gap-4 overflow-hidden p-4 sm:p-6"
          onCloseAutoFocus={event => { event.preventDefault(); restoreFocus(); }}>
          <DialogHeader className="pr-10 text-left">
            <DialogTitle className="line-clamp-2 text-xl [overflow-wrap:anywhere]">{selectedRole.name}</DialogTitle>
            <DialogDescription>{selectedRole.is_system ? 'Vai trò hệ thống' : 'Vai trò tùy chỉnh'} · {selectedRole._count.user_roles} người dùng</DialogDescription>
          </DialogHeader>
          <div className="min-h-0 space-y-4 overflow-y-auto px-1 py-1">
            {selectedRole.description && <p className="text-sm [overflow-wrap:anywhere]">{selectedRole.description}</p>}
            <PermissionGroups permissions={selectedRole.role_permissions.map(row => row.permission)}
              disabled={revoke.isPending} onRemove={!selectedRole.is_system && canUpdateRoles ? permission =>
                confirmDestructive({
                  title: 'Xóa quyền khỏi vai trò',
                  targetName: permission.resource + ':' + permission.action + ' — ' + selectedRole.name,
                  description: 'Quyền này sẽ không còn được cấp qua vai trò đã chọn.',
                  confirmLabel: 'Xóa quyền',
                  errorMessage: 'Không thể xóa quyền. Vui lòng thử lại.',
                }, () => revoke.mutateAsync({ id: selectedRole.id, permissionId: permission.id })) : undefined} />
          </div>
          <DialogFooter><Button variant="outline" onClick={() => setDetailId(null)}>Đóng</Button></DialogFooter>
        </DialogContent>
      </Dialog>}
      {editor && (editor.role ? canUpdateRoles && !editor.role.is_system : canCreateRoles) &&
        <RoleEditor role={editor.role} current={roles.find(role => role.id === editor.role?.id)}
          close={() => setEditor(null)} restoreFocus={restoreFocus} />}
      {viewingRoleUsers && <RoleUsers role={viewingRoleUsers} close={() => setUsersId(null)} restoreFocus={restoreFocus} />}
    </div>
  );
}
