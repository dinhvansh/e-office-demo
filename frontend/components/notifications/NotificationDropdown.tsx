'use client';

import { useI18n } from '@/components/providers/i18n-provider';
import { Notification } from '@/lib/notifications';
import { NotificationItem } from './NotificationItem';
import { Button } from '@/components/ui/button';
import Link from 'next/link';
import { AsyncErrorState, AsyncListSkeleton } from '@/components/ui/async-state';

interface NotificationDropdownProps {
  notifications: Notification[];
  loading: boolean;
  unreadCount: number;
  error?: string | null;
  onRetry?: () => void;
  onMarkAsRead: (id: number) => void;
  onMarkAllAsRead: () => void;
  onDelete: (id: number) => void;
  onClose: () => void;
}

export function NotificationDropdown({
  notifications,
  loading,
  unreadCount,
  error,
  onRetry,
  onMarkAsRead,
  onMarkAllAsRead,
  onDelete,
  onClose,
}: NotificationDropdownProps) {
  const { t } = useI18n();
  if (loading) {
    return (
      <div className="w-full p-4 sm:w-96">
        <AsyncListSkeleton rows={3} label={t('workspace.loadingNotices')} />
      </div>
    );
  }

  if (error && onRetry) {
    return <div className="w-full sm:w-96"><AsyncErrorState retryLabel={t('workspace.retry')} message={error} onRetry={onRetry} /></div>;
  }


  return (
    <div className="flex max-h-[calc(100dvh-4.5rem-env(safe-area-inset-bottom))] w-full flex-col sm:max-h-[min(500px,calc(100dvh-5rem))] sm:w-96">
      {/* Header */}
      <div className="flex items-center justify-between gap-2 border-b p-3 sm:p-4">
        <h3 className="shrink-0 font-semibold text-gray-900">{t('workspace.notifications')}</h3>
        {unreadCount > 0 && (
          <Button
            variant="ghost"
            size="sm"
            onClick={onMarkAllAsRead}
            className="h-auto min-w-0 whitespace-normal px-2 py-1 text-right text-xs text-blue-600 hover:text-blue-700"
          >
            {t('workspace.readAll')}
          </Button>
        )}
      </div>

      {/* Notifications list */}
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
        <div className="divide-y group">
          {!notifications.length && <p className="p-5 text-sm text-muted-foreground">{t('workspace.none')}</p>}
          {notifications.map((notification) => (
            <div key={notification.id} className="group">
              <NotificationItem
                notification={notification}
                onMarkAsRead={onMarkAsRead}
                onDelete={onDelete}
              />
            </div>
          ))}
        </div>
      </div>

      {/* Footer */}
      <div className="p-3 border-t bg-gray-50">
        <Button asChild variant="ghost" size="sm" className="w-full text-sm text-blue-600 hover:text-blue-700">
          <Link href="/notifications" onClick={onClose}>{t('workspace.viewAll')}</Link>
        </Button>
      </div>
    </div>
  );
}
