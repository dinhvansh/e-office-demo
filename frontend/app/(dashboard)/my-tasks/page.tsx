'use client';

import { Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import { useAuth } from '@/components/providers/auth-provider';
import { TaskInbox } from '@/features/tasks/pages/TaskInbox';

export default function MyTasksPage() {
  return <Suspense fallback={null}><ScopedInbox /></Suspense>;
}

function ScopedInbox() {
  const active = useSearchParams().get('view') === 'active';
  const { tenant, user } = useAuth();
  return <TaskInbox key={tenant?.id + '/' + user?.id + '/' + active} active={active} />;
}
