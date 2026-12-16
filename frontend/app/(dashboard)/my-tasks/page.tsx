'use client';

import { useAuth } from '@/components/providers/auth-provider';
import { TaskInbox } from '@/features/tasks/pages/TaskInbox';

export default function MyTasksPage() {
  const { tenant, user } = useAuth();
  return <TaskInbox key={tenant?.id + '/' + user?.id} />;
}
