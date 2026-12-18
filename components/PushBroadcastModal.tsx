import React, { useState } from 'react';
import { supabase } from '../services/supabase';

interface PushBroadcastModalProps {
  open: boolean;
  onClose: () => void;
}

const SEVERITY_OPTIONS = ['INFO', 'SUCCESS', 'WARN', 'CRITICAL'] as const;

const PushBroadcastModal: React.FC<PushBroadcastModalProps> = ({ open, onClose }) => {
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [severity, setSeverity] = useState<typeof SEVERITY_OPTIONS[number]>('INFO');
  const [sending, setSending] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; msg: string } | null>(null);

  if (!open) return null;

  const handleSend = async () => {
    if (!title.trim()) return;
    setSending(true);
    setResult(null);

    try {
      const { data, error } = await supabase.rpc('tk_push_broadcast', {
        p_title: title.trim(),
        p_body: body.trim() || null,
        p_severity: severity,
        p_kind: 'ANNOUNCEMENT',
      });

      if (error) {
        setResult({ ok: false, msg: error.message });
      } else {
        const count = typeof data === 'number' ? data : 0;
        setResult({ ok: true, msg: `Sent to ${count} user${count !== 1 ? 's' : ''}` });
        setTitle('');
        setBody('');
        setSeverity('INFO');
      }
    } catch (e: any) {
      setResult({ ok: false, msg: e.message || 'Failed to send' });
    } finally {
      setSending(false);
    }
  };

  const severityColors: Record<string, string> = {
    INFO: 'bg-slate-500/15 text-slate-400 border-slate-500/30',
    SUCCESS: 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30',
    WARN: 'bg-amber-500/15 text-amber-400 border-amber-500/30',
    CRITICAL: 'bg-red-500/15 text-red-400 border-red-500/30',
  };

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/60 backdrop-blur-sm" onClick={onClose}>
      <div className="w-full max-w-md bg-[#161B22] border border-[#30363D] rounded-2xl shadow-2xl shadow-black/50 overflow-hidden" onClick={e => e.stopPropagation()}>
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-[#30363D]">
          <div className="flex items-center gap-2">
            <span className="material-symbols-outlined text-amber-400 text-xl">campaign</span>
            <h3 className="text-sm font-bold text-white">Push Broadcast</h3>
          </div>
          <button onClick={onClose} className="text-gray-400 hover:text-white transition-colors">
            <span className="material-symbols-outlined text-lg">close</span>
          </button>
        </div>

        {/* Body */}
        <div className="px-5 py-4 space-y-4">
          <div>
            <label className="text-[10px] text-gray-400 font-bold uppercase tracking-widest block mb-1.5">Title</label>
            <input
              value={title}
              onChange={e => setTitle(e.target.value)}
              placeholder="Announcement title..."
              className="w-full bg-[#0D1117] border border-[#30363D] rounded-lg px-3 py-2 text-sm text-white placeholder-gray-600 focus:outline-none focus:border-amber-500/50"
              maxLength={200}
            />
          </div>

          <div>
            <label className="text-[10px] text-gray-400 font-bold uppercase tracking-widest block mb-1.5">Body (optional)</label>
            <textarea
              value={body}
              onChange={e => setBody(e.target.value)}
              placeholder="Additional details..."
              rows={3}
              className="w-full bg-[#0D1117] border border-[#30363D] rounded-lg px-3 py-2 text-sm text-white placeholder-gray-600 focus:outline-none focus:border-amber-500/50 resize-none"
              maxLength={500}
            />
          </div>

          <div>
            <label className="text-[10px] text-gray-400 font-bold uppercase tracking-widest block mb-1.5">Severity</label>
            <div className="flex gap-2">
              {SEVERITY_OPTIONS.map(s => (
                <button
                  key={s}
                  onClick={() => setSeverity(s)}
                  className={`flex-1 py-1.5 rounded-lg text-[10px] font-bold uppercase tracking-wide border transition-all ${
                    severity === s ? severityColors[s] : 'border-[#30363D] text-gray-500 hover:text-gray-300'
                  }`}
                >
                  {s}
                </button>
              ))}
            </div>
          </div>

          {/* Result message */}
          {result && (
            <div className={`rounded-lg px-3 py-2 text-xs font-medium ${
              result.ok ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20' : 'bg-red-500/10 text-red-400 border border-red-500/20'
            }`}>
              {result.msg}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-4 border-t border-[#30363D] flex gap-3">
          <button
            onClick={onClose}
            className="flex-1 py-2.5 rounded-xl border border-[#30363D] text-gray-400 text-sm font-bold hover:bg-[#0D1117] transition-all"
          >
            Cancel
          </button>
          <button
            onClick={handleSend}
            disabled={!title.trim() || sending}
            className="flex-1 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-black text-sm font-bold transition-all disabled:opacity-30 disabled:cursor-not-allowed flex items-center justify-center gap-2"
          >
            {sending ? (
              <><div className="w-4 h-4 border-2 border-black/30 border-t-black rounded-full animate-spin" /> Sending...</>
            ) : (
              <><span className="material-symbols-outlined text-sm">send</span> Broadcast</>
            )}
          </button>
        </div>
      </div>
    </div>
  );
};

export default PushBroadcastModal;
