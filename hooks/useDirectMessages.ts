import { useState, useEffect, useRef, useCallback } from 'react';
import { supabase } from '../services/supabase';
import { playSound } from '../lib/notificationSounds';

// ─── Types ───────────────────────────────────────────────────

export interface InboxRow {
  conversation_id: string;
  other_user_id: string;
  other_email: string;
  last_message_at: string | null;
  last_message_preview: string | null;
  last_sender_id: string | null;
  unread_count: number;
}

export interface DmMessage {
  id: string;
  conversation_id: string;
  sender_id: string;
  body: string;
  created_at: string;
  read_at: string | null;
  _optimistic?: boolean;
  _failed?: boolean;
}

export interface DmToast {
  id: string;
  name: string;
  preview: string;
  conversationId: string;
}

// ─── Hook ────────────────────────────────────────────────────

export function useDirectMessages(userId: string | undefined) {
  const [inbox, setInbox] = useState<InboxRow[]>([]);
  const [openConversationId, setOpenConversationId] = useState<string | null>(null);
  const [thread, setThread] = useState<DmMessage[]>([]);
  const [threadLoading, setThreadLoading] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [toast, setToast] = useState<DmToast | null>(null);
  const [error, setError] = useState<string | null>(null);

  const openConvRef = useRef(openConversationId);
  openConvRef.current = openConversationId;

  const drawerOpenRef = useRef(drawerOpen);
  drawerOpenRef.current = drawerOpen;

  const threadRef = useRef(thread);
  threadRef.current = thread;

  const totalUnread = inbox.reduce((sum, r) => sum + r.unread_count, 0);

  // ─── DM sound throttle (1.5s) ─────────────────────────
  const lastDmSoundRef = useRef(0);
  const DM_SOUND_GAP = 1500;

  const maybePlayDmSound = useCallback(() => {
    if (localStorage.getItem('tk_sound_muted') === '1') return;
    if (Date.now() - lastDmSoundRef.current < DM_SOUND_GAP) return;
    lastDmSoundRef.current = Date.now();
    playSound('DM');
  }, []);

  // ─── Title flash for unread DMs when tab hidden ───────
  const originalTitleRef = useRef(document.title);
  const hiddenUnreadRef = useRef(0);

  useEffect(() => {
    // Capture the base title once
    if (!document.hidden) originalTitleRef.current = document.title.replace(/^\(\d+\)\s/, '');
  }, []);

  useEffect(() => {
    const onVisibility = () => {
      if (!document.hidden) {
        hiddenUnreadRef.current = 0;
        document.title = originalTitleRef.current;
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, []);

  // ─── Mark read when tab regains focus with conversation open ──
  const markConversationReadRef = useRef<(id: string) => void>(() => {});

  useEffect(() => {
    const onFocusMarkRead = () => {
      if (document.hidden) return;
      const convId = openConvRef.current;
      if (convId) markConversationReadRef.current(convId);
    };
    document.addEventListener('visibilitychange', onFocusMarkRead);
    window.addEventListener('focus', onFocusMarkRead);
    return () => {
      document.removeEventListener('visibilitychange', onFocusMarkRead);
      window.removeEventListener('focus', onFocusMarkRead);
    };
  }, []);

  const bumpTitleUnread = useCallback(() => {
    hiddenUnreadRef.current += 1;
    document.title = `(${hiddenUnreadRef.current}) ${originalTitleRef.current}`;
  }, []);

  // ─── Browser notification helper ──────────────────────
  const openThreadRef = useRef<(id: string) => void>(() => {});

  const fireBrowserNotification = useCallback((senderName: string, body: string, conversationId: string) => {
    if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return;
    try {
      const n = new Notification(`${senderName} · TradingKarna`, {
        body: body.length > 80 ? body.slice(0, 80) + '...' : body,
        icon: '/favicon.ico',
      });
      n.onclick = () => {
        window.focus();
        setDrawerOpen(true);
        openThreadRef.current(conversationId);
        n.close();
      };
    } catch {}
  }, [setDrawerOpen]);

  // ─── Fetch inbox ────────────────────────────────────────
  const fetchInbox = useCallback(async () => {
    if (!userId) return;
    const { data, error: err } = await supabase.rpc('dm_inbox');
    if (err) {
      setError(err.message);
      return;
    }
    setInbox((data as InboxRow[]) || []);
  }, [userId]);

  // ─── Mark conversation read (shared helper) ───────────
  const markConversationRead = useCallback(async (conversationId: string) => {
    // Optimistic: zero out badge immediately
    setInbox(prev => prev.map(r =>
      r.conversation_id === conversationId ? { ...r, unread_count: 0 } : r
    ));
    const { error: err } = await supabase.rpc('dm_mark_read', { p_conversation: conversationId });
    if (err) {
      console.error('[DM] dm_mark_read failed for conversation', conversationId, err.message);
    }
    // Refetch inbox so badge state is authoritative from server
    await fetchInbox();
  }, [fetchInbox]);

  markConversationReadRef.current = markConversationRead;

  // ─── Open conversation ──────────────────────────────────
  const openThread = useCallback(async (conversationId: string) => {
    setOpenConversationId(conversationId);
    setThreadLoading(true);
    setThread([]);

    const { data, error: err } = await supabase
      .from('dm_messages')
      .select('*')
      .eq('conversation_id', conversationId)
      .order('created_at', { ascending: false })
      .limit(50);

    if (err) {
      setError(err.message);
      setThreadLoading(false);
      return;
    }

    setThread(((data as DmMessage[]) || []).reverse());
    setThreadLoading(false);

    // Mark read
    markConversationRead(conversationId);
  }, [markConversationRead]);

  openThreadRef.current = openThread;

  // ─── Load older messages ────────────────────────────────
  const loadOlder = useCallback(async () => {
    if (!openConversationId || thread.length === 0) return;
    const oldest = thread[0].created_at;
    const { data } = await supabase
      .from('dm_messages')
      .select('*')
      .eq('conversation_id', openConversationId)
      .lt('created_at', oldest)
      .order('created_at', { ascending: false })
      .limit(50);

    if (data && data.length > 0) {
      setThread(prev => [...(data as DmMessage[]).reverse(), ...prev]);
    }
    return (data?.length || 0) > 0;
  }, [openConversationId, thread]);

  // ─── Send message ───────────────────────────────────────
  const sendMessage = useCallback(async (body: string) => {
    if (!openConversationId || !userId) return;
    const trimmed = body.trim();
    if (!trimmed || trimmed.length > 2000) return;

    const tempId = `temp-${Date.now()}-${Math.random()}`;
    const optimistic: DmMessage = {
      id: tempId,
      conversation_id: openConversationId,
      sender_id: userId,
      body: trimmed,
      created_at: new Date().toISOString(),
      read_at: null,
      _optimistic: true,
    };

    setThread(prev => [...prev, optimistic]);

    const { error: err } = await supabase
      .from('dm_messages')
      .insert({ conversation_id: openConversationId, body: trimmed });

    if (err) {
      setThread(prev => prev.map(m =>
        m.id === tempId ? { ...m, _failed: true } : m
      ));
      setError(err.message);
    }
    // On success, the realtime INSERT will dedupe/replace the optimistic row
  }, [openConversationId, userId]);

  // ─── Retry failed message ──────────────────────────────
  const retryMessage = useCallback(async (tempId: string) => {
    const msg = threadRef.current.find(m => m.id === tempId);
    if (!msg) return;

    setThread(prev => prev.map(m =>
      m.id === tempId ? { ...m, _failed: false, _optimistic: true } : m
    ));

    const { error: err } = await supabase
      .from('dm_messages')
      .insert({ conversation_id: msg.conversation_id, body: msg.body });

    if (err) {
      setThread(prev => prev.map(m =>
        m.id === tempId ? { ...m, _failed: true } : m
      ));
      setError(err.message);
    } else {
      // Remove the temp row — realtime will add the real one
      setThread(prev => prev.filter(m => m.id !== tempId));
    }
  }, []);

  // ─── Start conversation (admin only) ───────────────────
  const startConversation = useCallback(async (otherUserId: string): Promise<string | null> => {
    const { data, error: err } = await supabase.rpc('dm_get_or_create', { p_other: otherUserId });
    if (err) {
      setError(err.message);
      return null;
    }
    const convId = data as string;
    await fetchInbox();
    return convId;
  }, [fetchInbox]);

  // ─── Close thread ──────────────────────────────────────
  const closeThread = useCallback(() => {
    setOpenConversationId(null);
    setThread([]);
  }, []);

  // ─── Dismiss toast ─────────────────────────────────────
  const dismissToast = useCallback(() => setToast(null), []);

  // ─── Clear error ───────────────────────────────────────
  const clearError = useCallback(() => setError(null), []);

  // ─── Realtime subscription ─────────────────────────────
  useEffect(() => {
    if (!userId) return;

    fetchInbox();

    const channel = supabase
      .channel('dm')
      .on('postgres_changes', {
        event: 'INSERT',
        schema: 'public',
        table: 'dm_messages',
      }, (payload) => {
        const msg = payload.new as DmMessage;
        const isOwn = msg.sender_id === userId;
        const isThreadOpen = msg.conversation_id === openConvRef.current;
        const tabHidden = document.visibilityState === 'hidden';

        // Helper: resolve sender name from inbox
        const getSenderName = (rows: InboxRow[]) => {
          const row = rows.find(r => r.conversation_id === msg.conversation_id);
          if (!row) return 'Someone';
          const name = row.other_email.split('@')[0];
          return name.charAt(0).toUpperCase() + name.slice(1);
        };

        if (isThreadOpen) {
          // Thread is open — append (dedupe optimistic)
          setThread(prev => {
            // Check if we already have a temp row with the same body from the same sender
            const isDupe = prev.some(m =>
              m._optimistic && m.sender_id === msg.sender_id && m.body === msg.body
            );
            if (isDupe) {
              // Replace the first matching optimistic message
              let replaced = false;
              return prev.map(m => {
                if (!replaced && m._optimistic && m.sender_id === msg.sender_id && m.body === msg.body) {
                  replaced = true;
                  return { ...msg, _optimistic: false, _failed: false };
                }
                return m;
              });
            }
            // Not a dupe — just append
            return [...prev, msg];
          });

          // Mark read if the message is from someone else and tab is visible
          if (!isOwn && !tabHidden) {
            markConversationReadRef.current(msg.conversation_id);
          }

          // Sound + notification only when tab is hidden (user not looking at thread)
          if (!isOwn && tabHidden) {
            maybePlayDmSound();
            bumpTitleUnread();
            setInbox(prev => {
              fireBrowserNotification(getSenderName(prev), msg.body, msg.conversation_id);
              return prev;
            });
          }
        } else {
          // Thread not open — refresh inbox and show toast
          fetchInbox();

          // Play sound for all incoming DMs when thread is not open
          if (!isOwn) {
            maybePlayDmSound();
            if (tabHidden) {
              bumpTitleUnread();
            }
          }

          if (!isOwn && drawerOpenRef.current) {
            // Find name from inbox
            setInbox(prev => {
              const name = getSenderName(prev);
              setToast({
                id: msg.id,
                name,
                preview: msg.body.length > 60 ? msg.body.slice(0, 60) + '...' : msg.body,
                conversationId: msg.conversation_id,
              });
              if (tabHidden) fireBrowserNotification(name, msg.body, msg.conversation_id);
              return prev;
            });
          } else if (!isOwn) {
            // Drawer closed — still show toast
            fetchInbox().then(() => {
              setInbox(prev => {
                const name = getSenderName(prev);
                setToast({
                  id: msg.id,
                  name,
                  preview: msg.body.length > 60 ? msg.body.slice(0, 60) + '...' : msg.body,
                  conversationId: msg.conversation_id,
                });
                if (tabHidden) fireBrowserNotification(name, msg.body, msg.conversation_id);
                return prev;
              });
            });
          }
        }
      })
      .on('postgres_changes', {
        event: 'UPDATE',
        schema: 'public',
        table: 'dm_messages',
      }, (payload) => {
        const updated = payload.new as DmMessage;
        // Patch read_at in open thread
        if (updated.conversation_id === openConvRef.current) {
          setThread(prev => prev.map(m =>
            m.id === updated.id ? { ...m, read_at: updated.read_at } : m
          ));
        }
      })
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [userId, fetchInbox]);

  // Auto-dismiss toast after 5s
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 5000);
    return () => clearTimeout(t);
  }, [toast]);

  return {
    inbox,
    totalUnread,
    drawerOpen,
    setDrawerOpen,
    openConversationId,
    thread,
    threadLoading,
    toast,
    error,
    fetchInbox,
    openThread,
    loadOlder,
    sendMessage,
    retryMessage,
    startConversation,
    closeThread,
    dismissToast,
    clearError,
  };
}
