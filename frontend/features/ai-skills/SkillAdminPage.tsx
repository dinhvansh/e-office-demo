'use client';

import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Picker } from '@/components/ui/field-controls';
import { ProviderSettings } from './ProviderSettings';
import type { Environment } from './api';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { History, Overview } from './Overview';
import { Bot, LayoutDashboard, Plug, Layers, Clock3 } from 'lucide-react';
import { useAuth } from '@/components/providers/auth-provider';
import { DashboardHeaderPortal } from '@/components/ui/dashboard-header-portal';
import { hasRequiredPermissions, hasRequiredRole } from '@/lib/permissions';
import { skillAccess } from '@/constants/sidebarItems';
import { SkillLibrary } from './SkillLibrary';
import { useSkillLibrary } from './useSkillLibrary';

export function SkillAdminPage() {
  const { user, tenant, permissions, isLoading } = useAuth();
  const [env, setEnv] = useState<Environment>('DEV');
  if (isLoading) return <p role="status">Đang kiểm tra quyền…</p>;
  if (!user?.id || !tenant?.id || !hasRequiredRole(user.role, skillAccess.requiredRoles)
    || !hasRequiredPermissions(user.role, permissions, skillAccess.requiredPermissions)) {
    return <p role="alert" className="rounded-xl border bg-white p-4">Bạn không có quyền quản lý Skill AI.</p>;
  }
  return <div className="min-w-0 space-y-3 pb-6">
    <DashboardHeaderPortal icon={Bot} iconColor="text-violet-600" title="Trung tâm AI" description={tenant.name ?? undefined} />
    <Administration key={[tenant.id, user.id, env].join(':')} env={env} setEnv={setEnv} />
  </div>;
}

function Administration({ env, setEnv }: { env: Environment; setEnv: (value: Environment) => void }) {
  const [tab, select] = useState('overview');
  const state = useSkillLibrary(env);
  const { query, save, pending } = state;
  if (query.isPending) return <p role="status">Đang tải thư viện…</p>;
  if (query.isError) return <div role="alert">Không thể tải cấu hình AI. <Button onClick={() => query.refetch()}>Thử lại</Button></div>;
  const data = query.data;
  return <Tabs value={tab} onValueChange={select} className="min-w-0 space-y-4">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <TabsList aria-label="Quản trị AI" className="grid h-auto w-full grid-cols-2 gap-1 rounded-xl border bg-white p-1 sm:flex sm:w-auto">
        {([['overview', 'Tổng quan', LayoutDashboard], ['providers', 'Nhà cung cấp', Plug],
          ['skills', 'Skills', Layers], ['history', 'Nhật ký', Clock3]] as const).map(([id, title, Icon]) =>
          <TabsTrigger key={id} value={id} className="gap-2 rounded-lg py-2 data-[state=active]:bg-blue-50 data-[state=active]:text-blue-700 data-[state=active]:shadow-none">
            <Icon size={16} />{title}</TabsTrigger>)}
      </TabsList>
      <div className="w-full sm:w-44"><Picker label="Môi trường AI" value={env} disabled={pending}
        items={{ DEV: 'Phát triển · DEV', TEST: 'Kiểm thử · TEST' }} change={v => setEnv(v as Environment)} /></div>
    </div>
    <TabsContent value="overview" className="space-y-4">
      <Overview data={data} select={select} />
      <ProviderSettings state={state} data={data} compact />
      <History data={data} compact select={select} />
    </TabsContent>
    <TabsContent value="providers"><ProviderSettings state={state} data={data} /></TabsContent>
    <TabsContent value="skills"><SkillLibrary custom={data.skills} save={save} pending={pending} /></TabsContent>
    <TabsContent value="history"><History data={data} refresh={() => void query.refetch()} busy={query.isFetching} /></TabsContent>
  </Tabs>;
}
