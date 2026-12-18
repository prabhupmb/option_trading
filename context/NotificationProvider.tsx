import React, { createContext, useContext, useState, useEffect, useRef, useCallback, ReactNode } from 'react';
import { supabase } from '../services/supabase';
import { useAuth } from '../services/useAuth';
import { playSound, unlockAudio, SoundKind } from '../lib/notificationSounds';

// ─── Types ───────────────────────────────────────────────────

export type InboxChannel = 'ALERT' | 'MESSAGE';
export type InboxSeverity = 'CRITICAL' | 'WARN' | 'SUCCESS' | 'INFO';
export type InboxStatus = 'UNREAD' | 'READ' | 'ARCHIVED';

export interface InboxItem {
  id: string;
  channel: InboxChannel;
  kind: string;
  severity: InboxSeverity;
  title: string;
  body: string | null;
  symbol: string | null;
  system: string | null;
  ref_table: string | null;
  ref_id: string | null;
  action_url: string | null;
  status: InboxStatus;
  unread_count: number;
  created_at: string;
}

export interface UnreadCounts {
  total: number;
  alerts: number;
  messages: number;
}

export interface Toast {
  id: string;
  title: string;
  body?: string;
  severity: InboxSeverity;
  kind: string;
  ts: number;
}

interface NotificationContextType {
  items: InboxItem[];
  unread: UnreadCounts;
  loading: boolean;
  error: string | null;
  toasts: Toast[];
  muted: boolean;
  desktopPermission: NotificationPermission | 'default';
  refetch: () => Promise<void>;
  markRead: (id: string) => Promise<void>;
  markAllRead: (channel?: InboxChannel) => Promise<void>;
  dismissToast: (id: string) => void;
  toggleMute: () => void;
  setActiveGroupId: (id: string | null) => void;
  requestDesktopPermission: () => void;
}

const NotificationContext = createContext<NotificationContextType | undefined>(undefined);

// ─── Provider ────────────────────────────────────────────────

export const NotificationProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  const { user, dbUserId } = useAuth();
  const authUid = user?.id;

  const [items, setItems] = useState<InboxItem[]>([]);
  const [unread, setUnread] = useState<UnreadCounts>({ total: 0, alerts: 0, messages: 0 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [muted, setMuted] = useState(() => localStorage.getItem('tk_sound_muted') === '1');
  const [desktopPermission, setDesktopPermission] = useState<NotificationPermission | 'default'>(
    typeof Notification !== 'undefined' ? Notification.permission : 'default'
  );

  const activeGroupIdRef = useRef<string | null>(null);
  const alive = useRef(true);

  // Unlock audio on first user interaction
  useEffect(() => {
    const handler = () => { unlockAudio(); document.removeEventListener('click', handler); };
    document.addEventListener('click', handler);
    return () => document.removeEventListener('click', handler);
  }, []);

  // ── Compute unread counts from items ──
  const computeUnread = useCallback((rows: InboxItem[]): UnreadCounts => {
    let total = 0, alerts = 0, messages = 0;
    for (const r of rows) {
      if (r.status === 'UNREAD') {
        const count = r.unread_count || 1;
        total += count;
        if (r.channel === 'ALERT') alerts += count;
        if (r.channel === 'MESSAGE') messages += count;
      }
    }
    return { total, alerts, messages };
  }, []);

  // ── Fetch inbox via RPC ──
  const fetchInbox = useCallback(async () => {
    if (!authUid) {
      setLoading(false);
      return;
    }

    try {
      const { data, error: err } = await supabase.rpc('get_inbox', { p_limit: 50 });

      if (!alive.current) return;

      if (err) {
        // Fallback to direct query if RPC doesn't exist yet
        const { data: fallback, error: fbErr } = await supabase
          .from('notifications')
          .select('*')
          .neq('status', 'ARCHIVED')
          .order('created_at', { ascending: false })
          .limit(50);

        if (fbErr) {
          setError(fbErr.message);
          setLoading(false);
          return;
        }

        const safeFallback = Array.isArray(fallback) ? fallback : [];
        const rows = (safeFallback as InboxItem[]).map(r => ({ ...r, unread_count: r.unread_count ?? 1 }));
        setItems(rows);
        setUnread(computeUnread(rows));
        setError(null);
        setLoading(false);
        return;
      }

      const safeData = Array.isArray(data) ? data : [];
      const rows = (safeData as InboxItem[]).map(r => ({ ...r, unread_count: r.unread_count ?? 1 }));
      setItems(rows);
      setUnread(computeUnread(rows));
      setError(null);
    } catch (e: any) {
      if (alive.current) setError(e.message || 'Failed to load inbox');
    } finally {
      if (alive.current) setLoading(false);
    }
  }, [authUid, computeUnread]);

  // ── Show toast ──
  const showToast = useCallback((item: { title: string; body?: string | null; severity: InboxSeverity; kind: string }) => {
    const id = `toast_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const toast: Toast = {
      id,
      title: item.title,
      body: item.body ?? undefined,
      severity: item.severity,
      kind: item.kind,
      ts: Date.now(),
    };
    setToasts(prev => [toast, ...prev].slice(0, 5));
    // Auto-dismiss after 5s
    setTimeout(() => setToasts(prev => prev.filter(t => t.id !== id)), 5000);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts(prev => prev.filter(t => t.id !== id));
  }, []);

  // ── Desktop notification ──
  const fireDesktopNotification = useCallback((title: string, body?: string) => {
    if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return;
    if (!document.hidden) return; // Only when tab is hidden
    try { new Notification(title, { body: body || undefined, icon: '/favicon.ico' }); } catch {}
  }, []);

  const requestDesktopPermission = useCallback(() => {
    if (typeof Notification === 'undefined') return;
    Notification.requestPermission().then(perm => setDesktopPermission(perm));
  }, []);

  // ── Realtime subscription ──
  useEffect(() => {
    if (!authUid) return;

    alive.current = true;
    fetchInbox();

    const channel = supabase
      .channel(`inbox_${authUid}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'notifications',
          filter: `user_id=eq.${authUid}`,
        },
        (payload) => {
          const row = payload.new as any;
          if (!row || row.status !== 'UNREAD') return;

          // Suppress CHAT sounds when user is viewing that group
          const suppressSound =
            row.kind === 'CHAT' &&
            activeGroupIdRef.current &&
            row.ref_id === activeGroupIdRef.current;

          // Refresh inbox
          fetchInbox();

          // Play sound
          if (!muted && !suppressSound) {
            const soundKind: SoundKind = row.kind === 'MENTION' ? 'MENTION'
              : row.kind === 'ANNOUNCEMENT' ? 'ANNOUNCEMENT'
              : row.kind === 'CRITICAL' || row.severity === 'CRITICAL' ? 'CRITICAL'
              : 'CHAT';
            playSound(soundKind);
          }

          // Show toast
          showToast({
            title: row.title || 'New notification',
            body: row.body,
            severity: row.severity || 'INFO',
            kind: row.kind || 'CHAT',
          });

          // Desktop notification when tab hidden
          fireDesktopNotification(row.title || 'TradingKarna', row.body);
        }
      )
      .subscribe();

    return () => {
      alive.current = false;
      supabase.removeChannel(channel);
    };
  }, [authUid, fetchInbox, muted, showToast, fireDesktopNotification]);

  // ── Mark read via RPC with direct-table fallback ──
  const markRead = useCallback(async (id: string) => {
    // Optimistic update
    setItems(prev => prev.map(i => i.id === id ? { ...i, status: 'READ' as InboxStatus, unread_count: 0 } : i));
    setUnread(prev => {
      const item = items.find(i => i.id === id);
      if (!item || item.status !== 'UNREAD') return prev;
      const count = item.unread_count || 1;
      return {
        total: Math.max(0, prev.total - count),
        alerts: item.channel === 'ALERT' ? Math.max(0, prev.alerts - count) : prev.alerts,
        messages: item.channel === 'MESSAGE' ? Math.max(0, prev.messages - count) : prev.messages,
      };
    });

    const { error: rpcErr } = await supabase.rpc('mark_inbox_read', { p_notification_ids: [id] });
    if (rpcErr) {
      // Fallback to direct update
      const { error: err } = await supabase
        .from('notifications')
        .update({ status: 'READ' })
        .eq('id', id);
      if (err) fetchInbox(); // revert on failure
    }
  }, [items, fetchInbox]);

  const markAllRead = useCallback(async (channel?: InboxChannel) => {
    const prevState = { items: [...items], unread: { ...unread } };

    // Optimistic
    setItems(old => old.map(i => {
      if (i.status !== 'UNREAD') return i;
      if (channel && i.channel !== channel) return i;
      return { ...i, status: 'READ' as InboxStatus, unread_count: 0 };
    }));
    setUnread(old => {
      if (!channel) return { total: 0, alerts: 0, messages: 0 };
      if (channel === 'ALERT') return { ...old, total: Math.max(0, old.total - old.alerts), alerts: 0 };
      return { ...old, total: Math.max(0, old.total - old.messages), messages: 0 };
    });

    // Collect IDs to mark
    const ids = items
      .filter(i => i.status === 'UNREAD' && (!channel || i.channel === channel))
      .map(i => i.id);

    if (ids.length === 0) return;

    const { error: rpcErr } = await supabase.rpc('mark_inbox_read', { p_notification_ids: ids });
    if (rpcErr) {
      // Fallback to direct update
      let query = supabase
        .from('notifications')
        .update({ status: 'READ' })
        .eq('status', 'UNREAD');
      if (channel) query = query.eq('channel', channel);
      const { error: err } = await query;
      if (err) {
        setItems(prevState.items);
        setUnread(prevState.unread);
      }
    }
  }, [items, unread]);

  // ── Mute toggle ──
  const toggleMute = useCallback(() => {
    setMuted(prev => {
      const next = !prev;
      localStorage.setItem('tk_sound_muted', next ? '1' : '0');
      return next;
    });
  }, []);

  const setActiveGroupId = useCallback((id: string | null) => {
    activeGroupIdRef.current = id;
  }, []);

  return (
    <NotificationContext.Provider value={{
      items, unread, loading, error, toasts, muted, desktopPermission,
      refetch: fetchInbox, markRead, markAllRead, dismissToast, toggleMute,
      setActiveGroupId, requestDesktopPermission,
    }}>
      {children}
      {/* Toast overlay */}
      {toasts.length > 0 && (
        <div className="fixed top-4 right-4 z-[200] flex flex-col gap-2 pointer-events-none" style={{ maxWidth: 360 }}>
          {toasts.map(t => (
            <div
              key={t.id}
              className="pointer-events-auto bg-[#161B22] border border-[#30363D] rounded-xl shadow-2xl shadow-black/40 px-4 py-3 animate-in slide-in-from-right duration-300 cursor-pointer"
              onClick={() => dismissToast(t.id)}
            >
              <div className="flex items-start gap-2.5">
                <span className={`w-2 h-2 rounded-full mt-1.5 shrink-0 ${
                  t.severity === 'CRITICAL' ? 'bg-red-500' :
                  t.severity === 'WARN' ? 'bg-amber-400' :
                  t.severity === 'SUCCESS' ? 'bg-emerald-500' :
                  'bg-slate-500'
                }`} />
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-semibold text-zinc-200 truncate">{t.title}</p>
                  {t.body && <p className="text-[11px] text-zinc-500 mt-0.5 line-clamp-2">{t.body}</p>}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </NotificationContext.Provider>
  );
};

// ─── Hook ────────────────────────────────────────────────────

export function useNotifications() {
  const ctx = useContext(NotificationContext);
  if (!ctx) throw new Error('useNotifications must be used inside NotificationProvider');
  return ctx;
}
