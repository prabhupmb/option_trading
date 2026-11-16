import React from 'react';
import { useDM } from './DMProvider';

function relativeTime(iso: string | null): string {
  if (!iso) return '';
  const diff = Date.now() - new Date(iso).getTime();
  if (diff < 0) return 'now';
  const mins = Math.floor(diff / 60_000);
  if (mins < 1) return 'now';
  if (mins < 60) return `${mins}m`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h`;
  const days = Math.floor(hrs / 24);
  return `${days}d`;
}

const InboxList: React.FC = () => {
  const { inbox, openThread, userId } = useDM();

  if (inbox.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-16">
        <span className="material-symbols-outlined text-4xl text-zinc-700 mb-3">chat_bubble_outline</span>
        <p className="text-xs text-zinc-500 font-bold uppercase tracking-widest">No messages yet</p>
      </div>
    );
  }

  return (
    <div className="flex-1 overflow-y-auto divide-y divide-white/5">
      {inbox.map(row => {
        const name = row.other_email.split('@')[0];
        const displayName = name.charAt(0).toUpperCase() + name.slice(1);
        const initials = name.slice(0, 2).toUpperCase();
        const isMyLastMsg = row.last_sender_id === userId;
        const preview = row.last_message_preview
          ? (isMyLastMsg ? 'You: ' : '') + row.last_message_preview
          : '';

        return (
          <button
            key={row.conversation_id}
            onClick={() => openThread(row.conversation_id)}
            className="w-full flex items-center gap-3 px-4 py-3 hover:bg-white/[0.03] transition-colors text-left"
          >
            {/* Avatar */}
            <div className="w-9 h-9 rounded-full bg-slate-800 border border-white/10 flex items-center justify-center text-xs font-black text-slate-300 flex-shrink-0">
              {initials}
            </div>

            {/* Content */}
            <div className="flex-1 min-w-0">
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-bold text-white truncate">{displayName}</span>
                {row.last_message_at && (
                  <span className="text-[10px] text-zinc-600 flex-shrink-0">{relativeTime(row.last_message_at)}</span>
                )}
              </div>
              <div className="flex items-center gap-2">
                <p className="text-[10px] font-mono text-zinc-500 truncate">{row.other_email}</p>
              </div>
              {preview && (
                <p className={`text-xs truncate mt-0.5 ${row.unread_count > 0 ? 'text-zinc-300' : 'text-zinc-500'}`}>
                  {preview}
                </p>
              )}
            </div>

            {/* Unread pill */}
            {row.unread_count > 0 && (
              <span className="min-w-[20px] h-5 flex items-center justify-center rounded-full bg-emerald-500 text-[10px] font-black text-white px-1.5 flex-shrink-0">
                {row.unread_count}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
};

export default InboxList;
