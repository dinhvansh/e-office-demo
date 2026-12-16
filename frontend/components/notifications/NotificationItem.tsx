'use client';

import { useI18n } from '@/components/providers/i18n-provider';
import { Notification } from '@/lib/notifications';
import { formatDistanceToNow } from 'date-fns';
import { enGB, vi } from 'date-fns/locale';
import { 
  FileText, 
  CheckCircle, 
  XCircle, 
  Info, 
  PenTool, 
  CheckCheck,
  PartyPopper,
  X
} from 'lucide-react';


interface NotificationItemProps {
  notification: Notification;
  onMarkAsRead: (id: number) => void;
  onDelete: (id: number) => void;
}

const notificationIcons: Record<string, any> = {
  approval_request: FileText,
  approval_approved: CheckCircle,
  approval_rejected: XCircle,
  approval_info_requested: Info,
  sign_request: PenTool,
  sign_completed: CheckCheck,
  workflow_completed: PartyPopper,
};

const notificationColors: Record<string, string> = {
  approval_request: 'text-blue-500',
  approval_approved: 'text-green-500',
  approval_rejected: 'text-red-500',
  approval_info_requested: 'text-yellow-500',
  sign_request: 'text-purple-500',
  sign_completed: 'text-green-500',
  workflow_completed: 'text-green-500',
};

export function NotificationItem({ notification, onMarkAsRead, onDelete }: NotificationItemProps) {
  const { t, locale } = useI18n();

  const Icon = notificationIcons[notification.type] || FileText;
  const iconColor = notificationColors[notification.type] || 'text-gray-500';

  return (
    <div className="flex items-start rounded-lg hover:bg-gray-50">
      <button type="button" onClick={() => onMarkAsRead(notification.id)}
        className={'flex min-w-0 flex-1 items-start gap-3 rounded-lg p-3 text-left focus-visible:ring-2 ' +
          (!notification.is_read ? 'bg-blue-50/50' : '')}
        aria-label={`${notification.is_read ? t('workspace.read') : t('workspace.unread')}: ${notification.title}`}
      >
        {/* Icon */}
        <div className={`flex-shrink-0 mt-0.5 ${iconColor}`}>
          <Icon className="w-5 h-5" />
        </div>

        {/* Content */}
        <div className="flex-1 min-w-0 break-words">
          <div className="flex items-start justify-between gap-2">
            <p className={`text-sm font-medium ${!notification.is_read ? 'text-gray-900' : 'text-gray-700'}`}>
              {notification.title}
            </p>
            {!notification.is_read && (
              <div className="flex-shrink-0 w-2 h-2 bg-blue-500 rounded-full mt-1.5" />
            )}
          </div>
          {notification.message && (
            <p className="text-sm text-gray-600 mt-0.5 line-clamp-2">
              {notification.message}
            </p>
          )}
          <p className="text-xs text-gray-500 mt-1">
            {formatDistanceToNow(new Date(notification.created_at), {
              addSuffix: true,
              locale: locale === 'en' ? enGB : vi
            })}
          </p>
        </div>
      </button>
      <button
        onClick={() => onDelete(notification.id)}
        aria-label={t('workspace.delete')}
        className="flex-shrink-0 rounded p-3 text-gray-400 transition-opacity hover:text-gray-600 sm:opacity-0 sm:group-hover:opacity-100 sm:focus-visible:opacity-100"
      >
        <X className="w-4 h-4" />
      </button>
    </div>
  );
}
