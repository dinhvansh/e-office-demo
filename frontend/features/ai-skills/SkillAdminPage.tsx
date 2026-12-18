'use client';

import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Picker } from '@/components/ui/field-controls';
import { ProviderSettings } from './ProviderSettings';
import type { Environment } from './api';
import { Bot } from 'lucide-react';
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
    <DashboardHeaderPortal icon={Bot} iconColor="text-violet-600" title="AI · Skills" description="Quản trị thư viện hướng dẫn nghiệp vụ" />
    <div className="flex flex-wrap items-center gap-3 rounded-xl border bg-white p-3 text-sm">
      <strong className="min-w-0 flex-1 break-words">{tenant.name}</strong>
      <div className="w-48 max-w-full"><Picker label="Môi trường AI" value={env}
        items={{ DEV: 'Phát triển · DEV', TEST: 'Kiểm thử · TEST' }} change={v => setEnv(v as Environment)} /></div>
    </div>
    <Administration key={[tenant.id, user.id, env].join(':')} env={env} />
  </div>;
}

function Administration({ env }: { env: Environment }) {
  const { query, save, configure, pending, test } = useSkillLibrary(env);
  if (query.isPending) return <p role="status">Đang tải thư viện…</p>;
  if (query.isError) return <div role="alert">Không thể tải cấu hình AI. <Button onClick={() => query.refetch()}>Thử lại</Button></div>;
  const { skills, policy, used } = query.data;
  return <>
    <ProviderSettings key={policy.version} policy={policy} used={used} connections={query.data.connections} configure={configure} pending={pending} test={test} />
    <SkillLibrary custom={skills} save={save} pending={pending} />
  </>;
}
