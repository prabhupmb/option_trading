import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { supabase } from '../services/supabase';
import { useAuth } from '../services/useAuth';
import { useDM } from './dm/DMProvider';

/* ═══════════════════════════════════════════════════════════
   Types
   ═══════════════════════════════════════════════════════════ */
interface MascotMsg {
  id: string;
  role: 'user' | 'bot' | 'admin';
  body: string;
  status: 'PENDING' | 'ANSWERED' | 'HANDED_OFF' | 'ERROR';
  dm_conversation_id: string | null;
  created_at: string;
  _optimistic?: boolean;
  _typing?: boolean;
}

interface WebhookReply {
  ok: boolean;
  error: string | null;
  reply: { id: string; body: string } | null;
  handoff: boolean;
  dm_conversation_id: string | null;
}

/* ═══════════════════════════════════════════════════════════
   Constants
   ═══════════════════════════════════════════════════════════ */
const WEBHOOK_URL = 'https://prabhupadala01.app.n8n.cloud/webhook/ask-admin-mascot';
const TK_SECRET = (import.meta.env.VITE_TK_WEBHOOK_SECRET as string | undefined) ?? '';
const MAX_CHARS = 2000;

const QUICK_REPLIES = [
  'How long is the free trial?',
  'How do I get alerts?',
  'How do I upgrade?',
];

const GREETING: MascotMsg = {
  id: '__greeting',
  role: 'bot',
  body: "Hi! I'm Karna. Ask me anything about using TradingKarna \u2014 or tap Talk to Karna Team.",
  status: 'ANSWERED',
  dm_conversation_id: null,
  created_at: new Date().toISOString(),
};

/* ═══════════════════════════════════════════════════════════
   Karna Avatar SVG
   ═══════════════════════════════════════════════════════════ */
const KarnaAvatar: React.FC<{ size?: number }> = ({ size = 36 }) => (
  <svg width={size} height={size} viewBox="0 0 48 48" fill="none" xmlns="http://www.w3.org/2000/svg">
    <circle cx="24" cy="24" r="24" fill="#059669" />
    <circle cx="24" cy="24" r="21" fill="#0D1414" />
    {/* Face */}
    <circle cx="24" cy="26" r="12" fill="#059669" opacity="0.15" />
    {/* Eyes */}
    <circle cx="18.5" cy="23" r="2.5" fill="#34D399" />
    <circle cx="29.5" cy="23" r="2.5" fill="#34D399" />
    <circle cx="19" cy="22.5" r="1" fill="#fff" />
    <circle cx="30" cy="22.5" r="1" fill="#fff" />
    {/* Smile */}
    <path d="M18 29c2 3 10 3 12 0" stroke="#34D399" strokeWidth="1.5" strokeLinecap="round" fill="none" />
    {/* Headband */}
    <path d="M10 18c4-6 20-6 28 0" stroke="#F59E0B" strokeWidth="2" strokeLinecap="round" fill="none" />
    <circle cx="24" cy="13" r="2.5" fill="#F59E0B" />
  </svg>
);

/* ═══════════════════════════════════════════════════════════
   Auto-link URLs in text
   ═══════════════════════════════════════════════════════════ */
function autoLinkText(text: string): React.ReactNode[] {
  const urlRegex = /(https?:\/\/[^\s<]+)/g;
  const parts = text.split(urlRegex);
  return parts.map((part, i) =>
    urlRegex.test(part)
      ? <a key={i} href={part} target="_blank" rel="noopener noreferrer" className="underline text-emerald-400 hover:text-emerald-300 break-all">{part}</a>
      : <span key={i}>{part}</span>
  );
}

/* ═══════════════════════════════════════════════════════════
   Main Component
   ═══════════════════════════════════════════════════════════ */
const AskAdminMascot: React.FC = () => {
  const { user } = useAuth();
  const { setDrawerOpen, openThread } = useDM();

  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState<MascotMsg[]>([]);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [hasUnread, setHasUnread] = useState(false);
  const [loaded, setLoaded] = useState(false);

  const listRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const seenIds = useRef(new Set<string>());
  const alive = useRef(true);

  const authUid = user?.id;

  /* ── Scroll to bottom ───────────────────────────────── */
  const scrollBottom = useCallback(() => {
    requestAnimationFrame(() => {
      if (listRef.current) listRef.current.scrollTop = listRef.current.scrollHeight;
    });
  }, []);

  /* ── Load history ──────────────────────────────────── */
  useEffect(() => {
    if (!authUid) return;
    alive.current = true;
    (async () => {
      const { data } = await supabase
        .from('mascot_messages')
        .select('id, role, body, status, dm_conversation_id, created_at')
        .order('created_at', { ascending: true })
        .limit(50);
      if (!alive.current) return;
      const rows = (data || []) as MascotMsg[];
      rows.forEach(r => seenIds.current.add(r.id));
      setMessages(rows);
      setLoaded(true);
    })();
    return () => { alive.current = false; };
  }, [authUid]);

  /* ── Realtime subscription ─────────────────────────── */
  useEffect(() => {
    if (!authUid) return;
    const chan = supabase.channel('mascot-rt')
      .on('postgres_changes', {
        event: 'INSERT',
        schema: 'public',
        table: 'mascot_messages',
        filter: `user_id=eq.${authUid}`,
      }, (payload) => {
        const row = payload.new as MascotMsg;
        if (seenIds.current.has(row.id)) return;
        seenIds.current.add(row.id);
        setMessages(prev => {
          // Remove typing indicator if bot/admin replied
          const cleaned = prev.filter(m => !m._typing);
          return [...cleaned, row];
        });
        if (!open && row.role !== 'user') setHasUnread(true);
      })
      .subscribe();
    return () => { supabase.removeChannel(chan); };
  }, [authUid, open]);

  /* ── Auto-scroll on new messages ──────────────────── */
  useEffect(() => { scrollBottom(); }, [messages, scrollBottom]);

  /* ── Listen for external open event (e.g. trial expired page) */
  useEffect(() => {
    const handler = () => setOpen(true);
    window.addEventListener('open-ask-admin', handler);
    return () => window.removeEventListener('open-ask-admin', handler);
  }, []);

  /* ── Focus input when panel opens ─────────────────── */
  useEffect(() => {
    if (open) {
      setHasUnread(false);
      setTimeout(() => inputRef.current?.focus(), 100);
    }
  }, [open]);

  /* ── Display messages (with greeting if empty) ────── */
  const displayMessages = useMemo(() => {
    if (messages.length === 0 && loaded) return [GREETING];
    return messages;
  }, [messages, loaded]);

  const showQuickReplies = messages.length === 0 && loaded;

  /* ── Send message ──────────────────────────────────── */
  const sendMessage = useCallback(async (body: string, forceHandoff = false) => {
    if (!body.trim() && !forceHandoff) return;
    const finalBody = body.trim() || "I'd like to talk to the Karna Team.";
    setSending(true);
    setInput('');

    // Optimistic user bubble
    const tmpId = `_opt_${Date.now()}`;
    const userMsg: MascotMsg = {
      id: tmpId, role: 'user', body: finalBody, status: 'PENDING',
      dm_conversation_id: null, created_at: new Date().toISOString(), _optimistic: true,
    };
    setMessages(prev => [...prev, userMsg]);

    try {
      // Insert into DB
      const { data: ins, error: insErr } = await supabase
        .from('mascot_messages')
        .insert({ body: finalBody, force_handoff: forceHandoff })
        .select('id')
        .single();

      if (insErr || !ins) throw new Error(insErr?.message || 'Insert failed');

      const messageId = ins.id;
      seenIds.current.add(messageId);

      // Replace optimistic message with real id
      setMessages(prev => prev.map(m => m.id === tmpId ? { ...m, id: messageId, _optimistic: false } : m));

      // Add typing indicator
      const typingMsg: MascotMsg = {
        id: '_typing', role: 'bot', body: 'Karna is typing\u2026', status: 'PENDING',
        dm_conversation_id: null, created_at: new Date().toISOString(), _typing: true,
      };
      setMessages(prev => [...prev, typingMsg]);

      // Call webhook
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 60_000);

      const res = await fetch(WEBHOOK_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-TK-Secret': TK_SECRET },
        body: JSON.stringify({ message_id: messageId }),
        signal: ctrl.signal,
      });
      clearTimeout(timer);

      if (!res.ok) {
        const errBody = await res.json().catch(() => ({ error: `HTTP ${res.status}` }));
        throw new Error(errBody.error || `HTTP ${res.status}`);
      }

      const data: WebhookReply = await res.json();
      if (!data.ok) throw new Error(data.error || 'Unknown error');

      // Remove typing, add reply (dedupe with realtime)
      setMessages(prev => {
        let next = prev.filter(m => !m._typing);
        if (data.reply && !seenIds.current.has(data.reply.id)) {
          seenIds.current.add(data.reply.id);
          next = [...next, {
            id: data.reply.id, role: 'bot' as const, body: data.reply.body, status: 'ANSWERED',
            dm_conversation_id: data.dm_conversation_id, created_at: new Date().toISOString(),
          }];
        }
        // Update user message status if handed off
        if (data.handoff) {
          next = next.map(m => m.id === messageId ? { ...m, status: 'HANDED_OFF' as const, dm_conversation_id: data.dm_conversation_id } : m);
        }
        return next;
      });

    } catch (err: any) {
      // Remove typing, show error
      setMessages(prev => {
        let next = prev.filter(m => !m._typing);
        // If abort or fetch error, add inline error message
        const errMsg: MascotMsg = {
          id: `_err_${Date.now()}`, role: 'bot', body: '', status: 'ERROR',
          dm_conversation_id: null, created_at: new Date().toISOString(),
        };
        return [...next, errMsg];
      });
    } finally {
      setSending(false);
    }
  }, []);

  /* ── Retry (re-POST same message_id, no new insert) ── */
  const retryLast = useCallback(async () => {
    // Find last user message before the error
    const lastUser = [...messages].reverse().find(m => m.role === 'user' && !m._optimistic);
    if (!lastUser) return;
    setSending(true);

    // Remove error message, add typing
    setMessages(prev => {
      const next = prev.filter(m => m.status !== 'ERROR');
      return [...next, {
        id: '_typing', role: 'bot' as const, body: 'Karna is typing\u2026', status: 'PENDING' as const,
        dm_conversation_id: null, created_at: new Date().toISOString(), _typing: true,
      }];
    });

    try {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 60_000);
      const res = await fetch(WEBHOOK_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-TK-Secret': TK_SECRET },
        body: JSON.stringify({ message_id: lastUser.id }),
        signal: ctrl.signal,
      });
      clearTimeout(timer);

      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data: WebhookReply = await res.json();
      if (!data.ok) throw new Error(data.error || 'Unknown error');

      setMessages(prev => {
        let next = prev.filter(m => !m._typing);
        if (data.reply && !seenIds.current.has(data.reply.id)) {
          seenIds.current.add(data.reply.id);
          next = [...next, {
            id: data.reply.id, role: 'bot' as const, body: data.reply.body, status: 'ANSWERED',
            dm_conversation_id: data.dm_conversation_id, created_at: new Date().toISOString(),
          }];
        }
        if (data.handoff) {
          next = next.map(m => m.id === lastUser.id ? { ...m, status: 'HANDED_OFF' as const, dm_conversation_id: data.dm_conversation_id } : m);
        }
        return next;
      });
    } catch {
      setMessages(prev => {
        const next = prev.filter(m => !m._typing);
        return [...next, {
          id: `_err_${Date.now()}`, role: 'bot' as const, body: '', status: 'ERROR' as const,
          dm_conversation_id: null, created_at: new Date().toISOString(),
        }];
      });
    } finally {
      setSending(false);
    }
  }, [messages]);

  /* ── Open DM conversation ──────────────────────────── */
  const openDM = useCallback((convId: string) => {
    setOpen(false);
    setDrawerOpen(true);
    openThread(convId);
  }, [setDrawerOpen, openThread]);

  /* ── Key handler (Enter = send, Shift+Enter = newline) */
  const handleKeyDown = useCallback((e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      if (!sending && input.trim()) sendMessage(input);
    }
  }, [input, sending, sendMessage]);

  if (!authUid) return null;

  /* ═════════════════════════════════════════════════════
     RENDER
     ═════════════════════════════════════════════════════ */
  return (
    <>
      {/* ── Floating button ──────────────────────────── */}
      <button
        onClick={() => setOpen(!open)}
        className="fixed bottom-20 md:bottom-6 right-4 z-50 w-14 h-14 rounded-full shadow-lg shadow-black/40 hover:scale-105 active:scale-95 transition-transform flex items-center justify-center"
        style={{ background: '#059669' }}
        title="Ask Karna"
      >
        {open ? (
          <span className="material-symbols-outlined text-white text-2xl">close</span>
        ) : (
          <KarnaAvatar size={40} />
        )}
        {hasUnread && !open && (
          <span className="absolute -top-0.5 -right-0.5 w-4 h-4 bg-red-500 rounded-full border-2 border-[#0a0712] animate-pulse" />
        )}
      </button>

      {/* ── Chat panel ───────────────────────────────── */}
      {open && (
        <div className="fixed z-50 inset-0 md:inset-auto md:bottom-24 md:right-4 md:w-[380px] md:h-[560px] flex flex-col bg-[#0d1117] md:rounded-2xl md:border md:border-white/10 md:shadow-2xl md:shadow-black/60 overflow-hidden">
          {/* Header */}
          <div className="flex items-center gap-3 px-4 py-3 border-b border-white/5 flex-shrink-0 bg-[#161b22]">
            <KarnaAvatar size={28} />
            <div className="flex-1 min-w-0">
              <div className="text-xs font-black text-white tracking-wide">Karna <span className="text-zinc-500 font-bold">&middot;</span> <span className="text-zinc-400 font-semibold">Ask Admin</span></div>
            </div>
            <button onClick={() => setOpen(false)} className="text-zinc-500 hover:text-zinc-300 transition-colors">
              <span className="material-symbols-outlined text-lg">close</span>
            </button>
          </div>

          {/* Messages */}
          <div ref={listRef} className="flex-1 overflow-y-auto px-4 py-3 space-y-3 scroll-smooth">
            {displayMessages.map(msg => (
              <MessageBubble
                key={msg.id}
                msg={msg}
                onRetry={retryLast}
                onOpenDM={openDM}
              />
            ))}

            {/* Quick replies */}
            {showQuickReplies && (
              <div className="flex flex-wrap gap-2 mt-2">
                {QUICK_REPLIES.map(q => (
                  <button
                    key={q}
                    onClick={() => sendMessage(q)}
                    disabled={sending}
                    className="text-[11px] font-semibold px-3 py-1.5 rounded-full border border-emerald-500/30 text-emerald-400 bg-emerald-500/10 hover:bg-emerald-500/20 transition-colors disabled:opacity-40"
                  >
                    {q}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Footer */}
          <div className="flex-shrink-0 border-t border-white/5 bg-[#161b22]">
            <div className="flex items-end gap-2 px-3 py-2">
              <textarea
                ref={inputRef}
                value={input}
                onChange={e => setInput(e.target.value.slice(0, MAX_CHARS))}
                onKeyDown={handleKeyDown}
                placeholder="Ask Karna..."
                rows={1}
                className="flex-1 resize-none bg-[#0d1117] border border-white/10 rounded-xl px-3 py-2 text-sm text-white placeholder-zinc-600 focus:outline-none focus:border-emerald-500/50 max-h-24 scrollbar-thin"
                style={{ minHeight: 36 }}
                disabled={sending}
              />
              <button
                onClick={() => sendMessage(input)}
                disabled={sending || !input.trim()}
                className="w-9 h-9 flex items-center justify-center rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white transition-colors disabled:opacity-30 disabled:cursor-not-allowed flex-shrink-0"
              >
                <span className="material-symbols-outlined text-lg">send</span>
              </button>
            </div>
            <div className="flex items-center justify-between px-3 pb-2">
              <button
                onClick={() => sendMessage(input, true)}
                disabled={sending}
                className="text-[10px] font-bold text-amber-400/70 hover:text-amber-400 transition-colors disabled:opacity-40 flex items-center gap-1"
              >
                <span className="material-symbols-outlined text-xs">support_agent</span>
                Talk to Karna Team
              </button>
              <span className="text-[9px] text-zinc-600">Karna answers app questions only. Not financial advice.</span>
            </div>
          </div>
        </div>
      )}
    </>
  );
};

/* ═══════════════════════════════════════════════════════════
   Message Bubble
   ═══════════════════════════════════════════════════════════ */
const MessageBubble: React.FC<{
  msg: MascotMsg;
  onRetry: () => void;
  onOpenDM: (convId: string) => void;
}> = ({ msg, onRetry, onOpenDM }) => {
  const isUser = msg.role === 'user';
  const isAdmin = msg.role === 'admin';
  const isError = msg.status === 'ERROR' && msg.role === 'bot';
  const isTyping = msg._typing;

  if (isError) {
    return (
      <div className="flex items-start gap-2">
        <KarnaAvatar size={24} />
        <div className="bg-red-500/10 border border-red-500/20 rounded-xl px-3 py-2 max-w-[85%]">
          <p className="text-xs text-red-300">Couldn't reach Karna \u2014 try again</p>
          <button onClick={onRetry} className="text-[10px] font-bold text-red-400 hover:text-red-300 mt-1 underline">Retry</button>
        </div>
      </div>
    );
  }

  if (isUser) {
    return (
      <div className="flex flex-col items-end">
        <div className="bg-emerald-600 rounded-2xl rounded-br-sm px-3.5 py-2 max-w-[85%]">
          <p className="text-sm text-white whitespace-pre-wrap break-words">{autoLinkText(msg.body)}</p>
        </div>
        {msg.status === 'HANDED_OFF' && (
          <span className="text-[9px] text-zinc-500 mt-0.5 flex items-center gap-1">
            Sent to Karna Team <span className="text-emerald-500">&check;</span>
          </span>
        )}
      </div>
    );
  }

  // Bot or admin
  return (
    <div className="flex items-start gap-2">
      {isAdmin ? (
        <div className="w-6 h-6 rounded-full bg-amber-500/20 flex items-center justify-center flex-shrink-0">
          <span className="text-[10px] font-black text-amber-400">P</span>
        </div>
      ) : (
        <KarnaAvatar size={24} />
      )}
      <div className="flex flex-col max-w-[85%]">
        {isAdmin && <span className="text-[9px] font-bold text-amber-400/70 mb-0.5">Karna Team</span>}
        <div className={`rounded-2xl rounded-bl-sm px-3.5 py-2 ${isTyping ? 'bg-white/5' : 'bg-[#1a1f2e]'}`}>
          {isTyping ? (
            <p className="text-sm text-zinc-400 italic flex items-center gap-2">
              <span className="flex gap-0.5">
                <span className="w-1.5 h-1.5 bg-emerald-400 rounded-full animate-bounce" style={{ animationDelay: '0ms' }} />
                <span className="w-1.5 h-1.5 bg-emerald-400 rounded-full animate-bounce" style={{ animationDelay: '150ms' }} />
                <span className="w-1.5 h-1.5 bg-emerald-400 rounded-full animate-bounce" style={{ animationDelay: '300ms' }} />
              </span>
              Karna is typing&hellip;
            </p>
          ) : (
            <p className="text-sm text-zinc-200 whitespace-pre-wrap break-words">{autoLinkText(msg.body)}</p>
          )}
        </div>
        {/* Handoff DM button */}
        {msg.dm_conversation_id && msg.status === 'ANSWERED' && (
          <button
            onClick={() => onOpenDM(msg.dm_conversation_id!)}
            className="mt-1.5 self-start text-[10px] font-bold text-emerald-400 bg-emerald-500/10 border border-emerald-500/20 rounded-full px-3 py-1 hover:bg-emerald-500/20 transition-colors flex items-center gap-1"
          >
            <span className="material-symbols-outlined text-xs">chat</span>
            Open chat with Karna Team
          </button>
        )}
      </div>
    </div>
  );
};

export default AskAdminMascot;
