import React, { useState, useRef, useCallback, useEffect } from 'react';

interface ComposerProps {
  onSend: (body: string) => Promise<void>;
}

const MAX_CHARS = 2000;
const WARN_CHARS = 1800;

const Composer: React.FC<ComposerProps> = ({ onSend }) => {
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const adjustHeight = useCallback(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = Math.min(el.scrollHeight, 120) + 'px';
  }, []);

  useEffect(() => {
    adjustHeight();
  }, [text, adjustHeight]);

  const handleSend = useCallback(async () => {
    const trimmed = text.trim();
    if (!trimmed || trimmed.length > MAX_CHARS || sending) return;
    setSending(true);
    try {
      await onSend(trimmed);
      setText('');
    } finally {
      setSending(false);
      textareaRef.current?.focus();
    }
  }, [text, sending, onSend]);

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };

  const charCount = text.length;

  return (
    <div className="border-t border-white/5 px-4 py-3 bg-[#0d1117]">
      <div className="flex items-end gap-2">
        <textarea
          ref={textareaRef}
          value={text}
          onChange={(e) => setText(e.target.value.slice(0, MAX_CHARS))}
          onKeyDown={handleKeyDown}
          placeholder="Type a message..."
          disabled={sending}
          rows={1}
          className="flex-1 bg-white/[0.04] border border-white/10 rounded-xl px-3 py-2 text-sm text-white placeholder-zinc-600 resize-none focus:outline-none focus:ring-1 focus:ring-emerald-500/30 focus:border-emerald-500/30 transition-all disabled:opacity-50"
        />
        <button
          onClick={handleSend}
          disabled={!text.trim() || text.trim().length > MAX_CHARS || sending}
          className="w-9 h-9 flex items-center justify-center rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-30 disabled:cursor-not-allowed transition-all flex-shrink-0"
        >
          {sending ? (
            <span className="material-symbols-outlined text-white text-lg animate-spin">progress_activity</span>
          ) : (
            <span className="material-symbols-outlined text-white text-lg">send</span>
          )}
        </button>
      </div>
      {charCount >= WARN_CHARS && (
        <p className={`text-[10px] mt-1 text-right font-mono ${charCount >= MAX_CHARS ? 'text-red-400' : 'text-zinc-500'}`}>
          {charCount}/{MAX_CHARS}
        </p>
      )}
    </div>
  );
};

export default Composer;
