'use client';

import { useI18n } from '@/components/providers/i18n-provider';
import { useState, useEffect, useRef } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Bell } from 'lucide-react';
import { useAuth } from '@/components/providers/auth-provider';
import { getNotifications, getUnreadCount, markAllAsRead, deleteNotification } from '@/lib/notifications';
import { NotificationDropdown } from './NotificationDropdown';
import { useNotificationOpen } from './useNotificationOpen';
import { toast } from 'sonner';

export function NotificationBell() {
  const { t } = useI18n();
  const { fetchJson, tenant, user } = useAuth();
  const [isOpen, setIsOpen] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const client = useQueryClient();
  const scope = ['notifications', tenant?.id, user?.id];
  const count = useQuery({
    queryKey: [...scope, 'unread'], queryFn: () => getUnreadCount(fetchJson), refetchInterval: 30000, retry: false,
  });
  const unreadCount = count.data ?? 0;
  const list = useQuery({
    queryKey: [...scope, 'recent'], queryFn: () => getNotifications(fetchJson, 1, 10),
    enabled: isOpen, retry: false,
  });
  const open = useNotificationOpen(() => setIsOpen(false));
  const refresh = () => client.invalidateQueries({ queryKey: scope });
  const all = useMutation({
    mutationFn: () => markAllAsRead(fetchJson), onSuccess: refresh,
    onError: () => toast.error(t('workspace.markError')),
  });
  const remove = useMutation({
    mutationFn: (id: number) => deleteNotification(fetchJson, id), onSuccess: refresh,
    onError: () => toast.error(t('workspace.deleteError')),
  });

  // Close dropdown when clicking outside
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (
        dropdownRef.current &&
        !dropdownRef.current.contains(event.target as Node) &&
        buttonRef.current &&
        !buttonRef.current.contains(event.target as Node)
      ) {
        setIsOpen(false);
      }
    };

    if (isOpen) {
      document.addEventListener('mousedown', handleClickOutside);
    }

    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [isOpen]);

  // Let keyboard users dismiss the notification panel without moving focus.
  useEffect(() => {
    if (!isOpen) return;

    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setIsOpen(false);
        buttonRef.current?.focus();
      }
    };

    document.addEventListener('keydown', handleEscape);
    return () => document.removeEventListener('keydown', handleEscape);
  }, [isOpen]);

  return (
    <div className="relative" onBlur={event => {
      if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) setIsOpen(false);
    }}>
      {/* Bell button */}
      <button
        ref={buttonRef}
        onClick={() => setIsOpen(value => !value)}
        className="relative grid size-10 place-items-center text-gray-600 focus-visible:ring-2 focus-visible:ring-blue-500 hover:text-gray-900 hover:bg-gray-100 rounded-lg transition-colors"
        aria-label={t('workspace.openNotifications')}
        aria-expanded={isOpen}
        aria-controls={isOpen ? "notification-dropdown" : undefined}
      >
        <Bell className="w-5 h-5" />
        {unreadCount > 0 && (
          <span className="absolute top-1 right-1 flex items-center justify-center w-5 h-5 text-xs font-bold text-white bg-red-500 rounded-full">
            {unreadCount > 9 ? '9+' : unreadCount}
          </span>
        )}
      </button>

      {/* Dropdown */}
      {isOpen && (
        <div
          id="notification-dropdown"
          role="region"
          aria-label={t('workspace.notifications')}
          ref={dropdownRef}
          className="fixed inset-x-3 top-[3.75rem] z-50 overflow-hidden rounded-lg border border-gray-200 bg-white shadow-lg sm:absolute sm:inset-x-auto sm:right-0 sm:top-auto sm:mt-2"
        >
          <NotificationDropdown
            notifications={list.data?.notifications ?? []}
            loading={list.isLoading}
            unreadCount={unreadCount}
            error={list.isError ? t('workspace.noticeError') : null}
            onRetry={() => void list.refetch()}
            onMarkAsRead={id => { if (!open.isPending) open.mutate(id); }}
            onMarkAllAsRead={() => all.mutate()}
            onDelete={id => remove.mutate(id)}
            onClose={() => setIsOpen(false)}
          />
        </div>
      )}
    </div>
  );
}
