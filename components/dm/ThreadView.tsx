import React, { useEffect, useRef, useState, useCallback } from 'react';
import { useDM } from './DMProvider';
import Composer from './Composer';

// ─── Helpers ─────────────────────────────────────────────

function formatDayLabel(iso: string): string {
  const d = new Date(iso);
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const msgDay = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const diff = today.getTime() - msgDay.getTime();
  if (diff === 0) return 'Today';
  if (diff === 86_400_000) return 'Yesterday';
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: d.getFullYear() !== now.getFullYear() ? 'numeric' : undefined });
}

function formatTime(iso: string): string {
  return new Date(iso).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
}

// ─── Component ───────────────────────────────────────────

interface ThreadViewProps {
  conversationId: string;
}

const ThreadView: React.FC<ThreadViewProps> = ({ conversationId }) => {
  const { thread, threadLoading, sendMessage, retryMessage, loadOlder, closeThread, inbox, userId } = useDM();
  const scrollRef = useRef<HTMLDivElement>(null);
  const bottomRef = useRef<HTMLDivElement>(null);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [hasOlder, setHasOlder] = useState(true);
  const isAtBottomRef = useRef(true);
  const prevThreadLenRef = useRef(0);

  const row = inbox.find(r => r.conversation_id === conversationId);
  const otherName = row ? row.other_email.split('@')[0] : '';
  const displayName = otherName.charAt(0).toUpperCase() + otherName.slice(1);
  const initials = otherName.slice(0, 2).toUpperCase();

  // Auto-scroll to bottom on new messages
  useEffect(() => {
    if (thread.length > prevThreadLenRef.current && isAtBottomRef.current) {
      bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
    prevThreadLenRef.current = thread.length;
  }, [thread.length]);

  // Scroll to bottom on first load
  useEffect(() => {
    if (!threadLoading && thread.length > 0) {
      bottomRef.current?.scrollIntoView();
    }
  }, [threadLoading]);

  const handleScroll = useCallback(() => {
    const el = scrollRef.current;
    if (!el) return;
    isAtBottomRef.current = el.scrollHeight - el.scrollTop - el.clientHeight < 50;
  }, []);

  const handleScrollTop = useCallback(async () => {
    const el = scrollRef.current;
    if (!el || el.scrollTop > 50 || loadingOlder || !hasOlder) return;
    setLoadingOlder(true);
    const prevHeight = el.scrollHeight;
    const hasMore = await loadOlder();
    if (!hasMore) setHasOlder(false);
    // Preserve scroll position
    requestAnimationFrame(() => {
      el.scrollTop = el.scrollHeight - prevHeight;
    });
    setLoadingOlder(false);
  }, [loadOlder, loadingOlder, hasOlder]);

  // Find last message sent by me (for read receipt)
  const myLastMsg = [...thread].reverse().find(m => m.sender_id === userId && !m._optimistic);

  // Group messages by day
  const dayGroups: { label: string; messages: typeof thread }[] = [];
  let currentLabel = '';
  for (const msg of thread) {
    const label = formatDayLabel(msg.created_at);
    if (label !== currentLabel) {
      currentLabel = label;
      dayGroups.push({ label, messages: [msg] });
    } else {
      dayGroups[dayGroups.length - 1].messages.push(msg);
    }
  }

  return (
    <div className="flex flex-col h-full">
      {/* Header */}
      <div className="flex items-center gap-3 px-4 py-3 border-b border-white/5 flex-shrink-0">
        <button
          onClick={closeThread}
          className="w-8 h-8 flex items-center justify-center rounded-lg hover:bg-white/5 text-zinc-400 hover:text-white transition-colors"
        >
          <span className="material-symbols-outlined text-xl">arrow_back</span>
        </button>
        <div className="w-8 h-8 rounded-full bg-slate-800 border border-white/10 flex items-center justify-center text-[10px] font-black text-slate-300">
          {initials}
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-bold text-white truncate">{displayName}</p>
          {row && <p className="text-[10px] font-mono text-zinc-600 truncate">{row.other_email}</p>}
        </div>
      </div>

      {/* Messages */}
      <div
        ref={scrollRef}
        onScroll={(e) => { handleScroll(); handleScrollTop(); }}
        className="flex-1 overflow-y-auto px-4 py-3 space-y-1"
      >
        {threadLoading ? (
          <div className="flex items-center justify-center py-16">
            <span className="material-symbols-outlined text-2xl text-zinc-600 animate-spin">progress_activity</span>
          </div>
        ) : (
          <>
            {/* Load older */}
            {hasOlder && thread.length >= 50 && (
              <div className="text-center py-2">
                {loadingOlder ? (
                  <span className="material-symbols-outlined text-sm text-zinc-600 animate-spin">progress_activity</span>
                ) : (
                  <button
                    onClick={handleScrollTop}
                    className="text-[10px] font-bold text-zinc-600 hover:text-zinc-400 uppercase tracking-wide transition-colors"
                  >
                    Load older
                  </button>
                )}
              </div>
            )}

            {dayGroups.map((group) => (
              <React.Fragment key={group.label}>
                {/* Day divider */}
                <div className="flex items-center gap-3 py-3">
                  <div className="flex-1 h-px bg-white/5" />
                  <span className="text-[10px] font-bold text-zinc-600 uppercase tracking-widest">{group.label}</span>
                  <div className="flex-1 h-px bg-white/5" />
                </div>

                {group.messages.map((msg) => {
                  const isMine = msg.sender_id === userId;
                  const isLastMine = msg.id === myLastMsg?.id;

                  return (
                    <div
                      key={msg.id}
                      className={`flex ${isMine ? 'justify-end' : 'justify-start'} mb-1`}
                    >
                      <div className={`max-w-[80%] ${isMine ? 'order-2' : ''}`}>
                        <div
                          className={`px-3 py-2 rounded-2xl text-sm break-words ${
                            msg._failed
                              ? 'bg-red-500/10 border border-red-500/20 text-red-300'
                              : isMine
                                ? 'bg-emerald-500/15 text-emerald-100 rounded-br-md'
                                : 'bg-white/[0.06] text-zinc-200 rounded-bl-md'
                          } ${msg._optimistic && !msg._failed ? 'opacity-60' : ''}`}
                        >
                          {msg.body}
                        </div>
                        <div className={`flex items-center gap-1 mt-0.5 ${isMine ? 'justify-end' : ''}`}>
                          <span className="text-[9px] text-zinc-700 font-mono">{formatTime(msg.created_at)}</span>
                          {isMine && isLastMine && !msg._failed && (
                            <span className="text-[9px] text-zinc-600">
                              {msg.read_at ? '✓✓' : '✓'}
                            </span>
                          )}
                          {msg._failed && (
                            <button
                              onClick={() => retryMessage(msg.id)}
                              className="text-[9px] font-bold text-red-400 hover:text-red-300 ml-1 transition-colors"
                            >
                              Retry
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </React.Fragment>
            ))}

            <div ref={bottomRef} />
          </>
        )}
      </div>

      {/* Composer */}
      <Composer onSend={sendMessage} />
    </div>
  );
};

export default ThreadView;
