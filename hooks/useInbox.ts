// Re-exports from NotificationProvider for backward compatibility
import { useNotifications, InboxItem, InboxChannel, InboxSeverity, InboxStatus, UnreadCounts } from '../context/NotificationProvider';

export type { InboxItem, InboxChannel, InboxSeverity, InboxStatus, UnreadCounts };

export function useInbox() {
  const { items, unread, loading, error, refetch, markRead, markAllRead } = useNotifications();
  return { items, unread, loading, error, refetch, markRead, markAllRead };
}
