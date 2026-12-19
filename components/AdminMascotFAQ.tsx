import React, { useState, useEffect, useCallback } from 'react';
import { supabase } from '../services/supabase';

/* ── Types ───────────────────────────────────────────────── */
interface KBRow {
  id: string;
  topic: string;
  question: string;
  answer: string;
  active: boolean;
  sort: number;
  updated_at: string;
}

type EditingRow = Partial<KBRow> & { _isNew?: boolean };

/* ═══════════════════════════════════════════════════════════
   Admin Mascot FAQ
   ═══════════════════════════════════════════════════════════ */
const AdminMascotFAQ: React.FC = () => {
  const [rows, setRows] = useState<KBRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState<EditingRow | null>(null);
  const [saving, setSaving] = useState(false);

  const fetchRows = useCallback(async () => {
    setLoading(true);
    const { data, error: err } = await supabase
      .from('mascot_kb')
      .select('*')
      .order('sort', { ascending: true });
    if (err) setError(err.message);
    else { setRows((data || []) as KBRow[]); setError(null); }
    setLoading(false);
  }, []);

  useEffect(() => { fetchRows(); }, [fetchRows]);

  const handleSave = async () => {
    if (!editing) return;
    setSaving(true);
    setError(null);

    try {
      if (editing._isNew) {
        const { topic, question, answer, active, sort } = editing;
        const { error: err } = await supabase.from('mascot_kb').insert({
          topic: topic || '',
          question: question || '',
          answer: answer || '',
          active: active ?? true,
          sort: sort ?? (rows.length + 1) * 10,
        });
        if (err) throw err;
      } else {
        const { id, topic, question, answer, active, sort } = editing;
        const { error: err } = await supabase.from('mascot_kb')
          .update({ topic, question, answer, active, sort, updated_at: new Date().toISOString() })
          .eq('id', id!);
        if (err) throw err;
      }
      setEditing(null);
      await fetchRows();
    } catch (e: any) {
      setError(e.message || 'Save failed');
    } finally {
      setSaving(false);
    }
  };

  const handleToggle = async (row: KBRow) => {
    const { error: err } = await supabase.from('mascot_kb')
      .update({ active: !row.active, updated_at: new Date().toISOString() })
      .eq('id', row.id);
    if (err) setError(err.message);
    else setRows(prev => prev.map(r => r.id === row.id ? { ...r, active: !r.active } : r));
  };

  const handleDelete = async (id: string) => {
    if (!confirm('Delete this FAQ entry?')) return;
    const { error: err } = await supabase.from('mascot_kb').delete().eq('id', id);
    if (err) setError(err.message);
    else setRows(prev => prev.filter(r => r.id !== id));
  };

  return (
    <div className="max-w-4xl mx-auto p-6">
      {/* Header */}
      <div className="flex items-center justify-between mb-6">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-emerald-500/15 flex items-center justify-center">
            <span className="material-symbols-outlined text-emerald-400 text-xl">psychology</span>
          </div>
          <div>
            <h2 className="text-lg font-black text-white tracking-tight">Mascot FAQ Knowledge Base</h2>
            <p className="text-xs text-zinc-500">Manage answers Karna uses to respond to users</p>
          </div>
        </div>
        <button
          onClick={() => setEditing({ _isNew: true, topic: '', question: '', answer: '', active: true, sort: (rows.length + 1) * 10 })}
          className="flex items-center gap-1.5 bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold px-4 py-2.5 rounded-xl transition-colors"
        >
          <span className="material-symbols-outlined text-sm">add</span>
          Add Entry
        </button>
      </div>

      {/* Error */}
      {error && (
        <div className="mb-4 px-4 py-2.5 rounded-xl bg-red-500/10 border border-red-500/20 text-xs text-red-300 flex items-center gap-2">
          <span className="material-symbols-outlined text-sm">error</span>
          {error}
          <button onClick={() => setError(null)} className="ml-auto text-red-400 hover:text-red-300">
            <span className="material-symbols-outlined text-sm">close</span>
          </button>
        </div>
      )}

      {/* Loading */}
      {loading ? (
        <div className="text-center py-16">
          <div className="w-8 h-8 border-2 border-zinc-700 border-t-emerald-500 rounded-full animate-spin mx-auto mb-3" />
          <p className="text-xs text-zinc-500">Loading FAQ entries...</p>
        </div>
      ) : rows.length === 0 ? (
        <div className="text-center py-16 bg-[#161b22] border border-white/5 rounded-2xl">
          <span className="material-symbols-outlined text-4xl text-zinc-700 mb-3">quiz</span>
          <p className="text-sm text-zinc-400 font-semibold">No FAQ entries yet</p>
          <p className="text-xs text-zinc-600 mt-1">Add entries so Karna can answer user questions.</p>
        </div>
      ) : (
        /* Table */
        <div className="bg-[#161b22] border border-white/5 rounded-2xl overflow-hidden">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-white/5">
                {['Sort', 'Topic', 'Question', 'Answer', 'Active', ''].map(h => (
                  <th key={h} className="px-4 py-3 text-left text-[9px] font-bold uppercase tracking-widest text-zinc-500">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map(row => (
                <tr key={row.id} className="border-b border-white/5 hover:bg-white/[0.02] transition-colors">
                  <td className="px-4 py-3 text-xs text-zinc-400 font-mono">{row.sort}</td>
                  <td className="px-4 py-3 text-xs text-zinc-300 font-semibold">{row.topic}</td>
                  <td className="px-4 py-3 text-xs text-zinc-300 max-w-[180px] truncate">{row.question}</td>
                  <td className="px-4 py-3 text-xs text-zinc-400 max-w-[200px] truncate">{row.answer}</td>
                  <td className="px-4 py-3">
                    <button onClick={() => handleToggle(row)} className={`w-9 h-5 rounded-full transition-colors relative ${row.active ? 'bg-emerald-600' : 'bg-zinc-700'}`}>
                      <span className={`absolute top-0.5 w-4 h-4 rounded-full bg-white shadow transition-transform ${row.active ? 'left-[18px]' : 'left-0.5'}`} />
                    </button>
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-1">
                      <button onClick={() => setEditing(row)} className="text-zinc-500 hover:text-zinc-300 transition-colors" title="Edit">
                        <span className="material-symbols-outlined text-base">edit</span>
                      </button>
                      <button onClick={() => handleDelete(row.id)} className="text-zinc-500 hover:text-red-400 transition-colors" title="Delete">
                        <span className="material-symbols-outlined text-base">delete</span>
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* ── Edit/Add Modal ──────────────────────────────── */}
      {editing && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/60 backdrop-blur-sm" onClick={() => setEditing(null)}>
          <div className="w-full max-w-lg bg-[#161b22] border border-white/10 rounded-2xl shadow-2xl shadow-black/50 overflow-hidden" onClick={e => e.stopPropagation()}>
            <div className="flex items-center justify-between px-5 py-4 border-b border-white/5">
              <h3 className="text-sm font-bold text-white">{editing._isNew ? 'Add FAQ Entry' : 'Edit FAQ Entry'}</h3>
              <button onClick={() => setEditing(null)} className="text-zinc-500 hover:text-zinc-300 transition-colors">
                <span className="material-symbols-outlined text-lg">close</span>
              </button>
            </div>
            <div className="px-5 py-4 space-y-3">
              <div className="flex gap-3">
                <div className="flex-1">
                  <label className="text-[9px] font-bold uppercase tracking-widest text-zinc-500 block mb-1">Topic</label>
                  <input
                    value={editing.topic || ''}
                    onChange={e => setEditing({ ...editing, topic: e.target.value })}
                    className="w-full bg-[#0d1117] border border-white/10 rounded-lg px-3 py-2 text-sm text-white placeholder-zinc-600 focus:outline-none focus:border-emerald-500/50"
                    placeholder="e.g. Trial, Alerts, Upgrade"
                  />
                </div>
                <div className="w-20">
                  <label className="text-[9px] font-bold uppercase tracking-widest text-zinc-500 block mb-1">Sort</label>
                  <input
                    type="number"
                    value={editing.sort ?? 0}
                    onChange={e => setEditing({ ...editing, sort: parseInt(e.target.value) || 0 })}
                    className="w-full bg-[#0d1117] border border-white/10 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-emerald-500/50 font-mono"
                  />
                </div>
              </div>
              <div>
                <label className="text-[9px] font-bold uppercase tracking-widest text-zinc-500 block mb-1">Question</label>
                <input
                  value={editing.question || ''}
                  onChange={e => setEditing({ ...editing, question: e.target.value })}
                  className="w-full bg-[#0d1117] border border-white/10 rounded-lg px-3 py-2 text-sm text-white placeholder-zinc-600 focus:outline-none focus:border-emerald-500/50"
                  placeholder="What the user might ask"
                />
              </div>
              <div>
                <label className="text-[9px] font-bold uppercase tracking-widest text-zinc-500 block mb-1">Answer</label>
                <textarea
                  value={editing.answer || ''}
                  onChange={e => setEditing({ ...editing, answer: e.target.value })}
                  rows={4}
                  className="w-full bg-[#0d1117] border border-white/10 rounded-lg px-3 py-2 text-sm text-white placeholder-zinc-600 focus:outline-none focus:border-emerald-500/50 resize-none"
                  placeholder="Karna's response"
                />
              </div>
              <div className="flex items-center gap-2">
                <button onClick={() => setEditing({ ...editing, active: !editing.active })} className={`w-9 h-5 rounded-full transition-colors relative ${editing.active ? 'bg-emerald-600' : 'bg-zinc-700'}`}>
                  <span className={`absolute top-0.5 w-4 h-4 rounded-full bg-white shadow transition-transform ${editing.active ? 'left-[18px]' : 'left-0.5'}`} />
                </button>
                <span className="text-xs text-zinc-400">{editing.active ? 'Active' : 'Inactive'}</span>
              </div>
            </div>
            <div className="px-5 py-4 border-t border-white/5 flex gap-3">
              <button onClick={() => setEditing(null)} className="flex-1 py-2.5 rounded-xl border border-white/10 text-zinc-400 text-sm font-bold hover:bg-white/5 transition-all">
                Cancel
              </button>
              <button
                onClick={handleSave}
                disabled={saving || !editing.question?.trim() || !editing.answer?.trim()}
                className="flex-1 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-bold transition-all disabled:opacity-30 disabled:cursor-not-allowed flex items-center justify-center gap-2"
              >
                {saving ? (
                  <><div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" /> Saving...</>
                ) : (
                  <><span className="material-symbols-outlined text-sm">save</span> Save</>
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default AdminMascotFAQ;
