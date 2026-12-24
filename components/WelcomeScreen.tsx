import React, { useState, useEffect, useCallback } from 'react';
import { supabase } from '../services/supabase';

// ─── Types ──────────────────────────────────────────────────────

interface Pick {
  symbol: string;
  note: string | null;
  price: number | null;
  change_pct: number | null;
  dip_buy_1: number | null;
  target_1: number | null;
  sort_order: number | null;
}

type Screen = 'pick' | 'done';

// ─── Helpers ────────────────────────────────────────────────────

const fmt = (v: number | null) => v == null ? '—' : `$${v.toFixed(2)}`;
const pctCls = (v: number | null) =>
  v == null ? 'text-slate-500' : v >= 0 ? 'text-[#00d97e]' : 'text-[#ff4757]';

// ─── Component ──────────────────────────────────────────────────

const WelcomeScreen: React.FC<{
  userId: string;
  onDone: (view?: 'karna-picks' | 'pf-home') => void;
}> = ({ userId, onDone }) => {
  const [picks, setPicks] = useState<Pick[]>([]);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [screen, setScreen] = useState<Screen>('pick');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    supabase.from('admin_picks_board')
      .select('symbol, note, price, change_pct, dip_buy_1, target_1, sort_order')
      .order('sort_order', { nullsFirst: false })
      .then(({ data, error: err }) => {
        if (err || !data || data.length === 0) { onDone(); return; }
        setPicks(data as Pick[]);
        setLoading(false);
      });
  }, [onDone]);

  const toggle = (symbol: string) => {
    setSelected(prev => {
      const next = new Set(prev);
      if (next.has(symbol)) next.delete(symbol);
      else if (next.size < 3) next.add(symbol);
      return next;
    });
  };

  const handleFollow = useCallback(async () => {
    if (selected.size === 0) return;
    setSaving(true);
    setError(null);

    const symbols = [...selected];
    const { error: followErr } = await supabase.from('admin_pick_follows').upsert(
      symbols.map(symbol => ({ user_id: userId, symbol, alert_dip_1: true })),
      { onConflict: 'user_id,symbol' }
    );
    if (followErr) {
      setError(followErr.message);
      setSaving(false);
      return;
    }

    // Onboarding row — if it fails, continue anyway
    await supabase.from('user_onboarding').insert({ user_id: userId, outcome: 'FINISHED', symbols });
    setSaving(false);
    setScreen('done');
  }, [selected, userId]);

  const handleSkip = useCallback(async () => {
    await supabase.from('user_onboarding').insert({ user_id: userId, outcome: 'SKIPPED' });
    onDone();
  }, [userId, onDone]);

  if (loading) {
    return (
      <div className="min-h-screen bg-[#0a0712] flex items-center justify-center">
        <span className="material-symbols-outlined text-3xl text-purple-400 animate-spin">progress_activity</span>
      </div>
    );
  }

  const selectedPicks = picks.filter(p => selected.has(p.symbol));
  const n = selected.size;
  const btnLabel = n === 0 ? 'Follow stocks' : n === 1 ? 'Follow 1 stock' : `Follow ${n} stocks`;

  // ─── Screen 2: Done ───────────────────────────────────────────

  if (screen === 'done') {
    return (
      <div className="min-h-screen bg-[#0a0712] flex items-center justify-center p-4">
        <div className="w-full max-w-lg text-center">
          <div className="inline-flex items-center justify-center w-16 h-16 rounded-full bg-purple-500/10 border border-purple-500/30 mb-6">
            <span className="material-symbols-outlined text-3xl text-purple-400">check_circle</span>
          </div>
          <h1 className="text-2xl font-black text-white mb-6">You're set</h1>

          <div className="flex flex-col gap-3 mb-8 text-left">
            {selectedPicks.map(p => {
              const atOrBelow = p.price != null && p.dip_buy_1 != null && p.price <= p.dip_buy_1;
              const belowPct = (p.price != null && p.dip_buy_1 != null && p.price > 0)
                ? ((p.dip_buy_1 - p.price) / p.price * 100).toFixed(1)
                : null;
              return (
                <div key={p.symbol} className="bg-[#111620] border border-[#1e2430] rounded-xl px-4 py-3 text-[13px] text-slate-300">
                  {atOrBelow ? (
                    <><span className="font-bold text-white">{p.symbol}</span> is at its Dip Buy level now.</>
                  ) : (
                    <>
                      <span className="font-bold text-white">{p.symbol}</span> is at {fmt(p.price)}.
                      {' '}Dip Buy is {fmt(p.dip_buy_1)}
                      {belowPct != null && <>, <span className="text-purple-400">{belowPct}% below</span></>}.
                    </>
                  )}
                </div>
              );
            })}
          </div>

          <button
            onClick={() => onDone('karna-picks')}
            className="w-full py-3.5 rounded-xl text-sm font-bold bg-purple-600 hover:bg-purple-500 text-white transition-colors mb-3"
          >
            See today's picks
          </button>
          <button
            onClick={() => onDone('pf-home')}
            className="text-sm text-purple-400 hover:text-purple-300 transition-colors"
          >
            Add stocks I own
          </button>
        </div>
      </div>
    );
  }

  // ─── Screen 1: Pick stocks ────────────────────────────────────

  return (
    <div className="min-h-screen bg-[#0a0712] flex flex-col items-center px-4 py-8 md:py-16">
      <div className="w-full max-w-2xl">
        <div className="text-center mb-8">
          <div className="inline-flex items-center justify-center w-14 h-14 rounded-full bg-purple-500/10 border border-purple-500/30 mb-4">
            <span className="material-symbols-outlined text-2xl text-purple-400">notifications_active</span>
          </div>
          <h1 className="text-2xl font-black text-white mb-2">Pick up to 3 stocks to follow</h1>
          <p className="text-sm text-slate-400">We'll alert you in the app when one drops to its Dip Buy level.</p>
        </div>

        {/* Grid */}
        <div className="grid grid-cols-2 md:grid-cols-3 gap-3 mb-6">
          {picks.map(p => {
            const isSelected = selected.has(p.symbol);
            const disabled = !isSelected && selected.size >= 3;
            return (
              <button
                key={p.symbol}
                onClick={() => !disabled && toggle(p.symbol)}
                className={`relative text-left rounded-xl border p-3.5 transition-all ${
                  isSelected
                    ? 'border-purple-500 bg-purple-500/10 ring-1 ring-purple-500/40'
                    : disabled
                      ? 'border-[#1e2430] bg-[#111620] opacity-40 cursor-not-allowed'
                      : 'border-[#1e2430] bg-[#111620] hover:border-slate-500'
                }`}
              >
                {isSelected && (
                  <span className="absolute top-2.5 right-2.5 material-symbols-outlined text-purple-400 text-lg">check_circle</span>
                )}
                <div className="font-bold text-white text-[15px] mb-1">{p.symbol}</div>
                <div className="flex items-baseline gap-2 mb-1.5">
                  <span className="font-mono text-[13px] text-slate-300">{fmt(p.price)}</span>
                  <span className={`font-mono text-[11px] font-bold ${pctCls(p.change_pct)}`}>
                    {p.change_pct != null ? `${p.change_pct >= 0 ? '+' : ''}${p.change_pct.toFixed(1)}%` : '—'}
                  </span>
                </div>
                {p.dip_buy_1 != null && (
                  <div className="text-[10px] text-purple-400 font-bold uppercase tracking-wider">
                    Dip Buy {fmt(p.dip_buy_1)}
                  </div>
                )}
              </button>
            );
          })}
        </div>

        {/* Error */}
        {error && (
          <div className="bg-[#ff4757]/10 border border-[#ff4757]/30 rounded-xl px-4 py-2.5 text-[12px] text-[#ff4757] mb-4 text-center">
            {error}
          </div>
        )}

        {/* Actions */}
        <div className="flex flex-col items-center gap-3">
          <button
            disabled={n === 0 || saving}
            onClick={handleFollow}
            className={`w-full max-w-xs py-3.5 rounded-xl text-sm font-bold transition-all ${
              n > 0
                ? 'bg-purple-600 hover:bg-purple-500 text-white'
                : 'bg-slate-800 text-slate-500 cursor-not-allowed'
            } ${saving ? 'opacity-60' : ''}`}
          >
            {saving ? 'Saving...' : btnLabel}
          </button>
          <button
            onClick={handleSkip}
            className="text-xs text-slate-500 hover:text-slate-300 transition-colors"
          >
            Skip
          </button>
        </div>

        {/* Disclaimer */}
        <p className="text-center text-[10px] text-slate-600 mt-8">
          Educational only, not investment advice.
        </p>
      </div>
    </div>
  );
};

export default WelcomeScreen;
