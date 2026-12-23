import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { supabase } from '../../services/supabase';

// ─── Types ──────────────────────────────────────────────────────

interface Lev2xPerf {
  setup: string;
  closed_trades: number | null;
  open_trades: number | null;
  win_pct: number | null;
  avg_pnl_pct: number | null;
  closed_pnl: number | null;
  open_pnl: number | null;
  full_closed_pnl: number | null;
  full_win_pct: number | null;
}

interface Lev2xTrade {
  id: string;
  fund: string;
  underlying: string | null;
  leverage: number | null;
  entry_at: string | null;
  first_price: number | null;
  entry_price: number | null;
  buys: number | null;
  next_buy_below: number | null;
  budget: number | null;
  notional: number | null;
  quantity: number | null;
  und_price: number | null;
  und_stop: number | null;
  current_price: number | null;
  pnl_pct: number | null;
  pnl_dollars: number | null;
  full_pnl_dollars: number | null;
  sessions_held: number | null;
  exit_pending: boolean | null;
  status: 'OPEN' | 'WIN' | 'LOSS' | 'MANUAL_CLOSE';
  close_reason: 'STOP_LOSS' | 'BOUNCE_EXIT' | 'TIME_EXIT' | null;
  exit_price: number | null;
  closed_at: string | null;
  adj_factor: number | null;
}

interface Lev2xFill {
  trade_id: string;
  buy_no: number;
  at: string;
  price: number;
  quantity: number;
  cost: number;
  estimated: boolean | null;
}

interface Lev2xSignal {
  signal_date: string;
  fund: string;
  underlying: string | null;
  state: 'PENDING' | 'OPENED' | 'SKIPPED';
  skip_reason: string | null;
}

interface Lev2xUniverse {
  fund: string;
  underlying: string | null;
  leverage: number | null;
  in_sheet: boolean | null;
}

type SubTab = 'open' | 'history' | 'signals' | 'my-list';

// ─── Helpers ────────────────────────────────────────────────────

const fmt = (v: number | null | undefined, d = 2) => v == null ? '—' : v.toFixed(d);
const fmtDol = (v: number | null | undefined) => v == null ? '—' : `$${v.toFixed(2)}`;
const pnlCls = (v: number | null | undefined) =>
  v == null ? 'text-slate-500' : v >= 0 ? 'text-[#00d97e]' : 'text-[#ff4757]';

const formatCT = (dateStr: string | null | undefined) => {
  if (!dateStr) return '—';
  return new Date(dateStr).toLocaleString('en-US', {
    timeZone: 'America/Chicago',
    month: 'short', day: 'numeric',
    hour: 'numeric', minute: '2-digit', hour12: true,
  });
};

const REASON_LABELS: Record<string, string> = {
  STOP_LOSS: 'Stop Loss',
  BOUNCE_EXIT: 'Bounce Exit',
  TIME_EXIT: 'Time Exit',
};

const statusBadge = (status: string, closeReason: string | null) => {
  const reason = closeReason ? REASON_LABELS[closeReason] || closeReason : null;
  switch (status) {
    case 'OPEN': return { cls: 'text-blue-400 bg-blue-500/10 border-blue-500/30', label: 'OPEN' };
    case 'WIN': return { cls: 'text-[#00d97e] bg-[#00d97e]/10 border-[#00d97e]/30', label: reason || 'WIN' };
    case 'LOSS': return { cls: 'text-[#ff4757] bg-[#ff4757]/10 border-[#ff4757]/30', label: reason || 'LOSS' };
    case 'MANUAL_CLOSE': return { cls: 'text-amber-400 bg-amber-500/10 border-amber-500/30', label: 'MANUAL' };
    default: return { cls: 'text-slate-400 bg-slate-500/10 border-slate-500/30', label: status };
  }
};

const signalBadge = (state: string) => {
  switch (state) {
    case 'OPENED': return 'text-[#00d97e] bg-[#00d97e]/10 border-[#00d97e]/30';
    case 'SKIPPED': return 'text-amber-400 bg-amber-500/10 border-amber-500/30';
    case 'PENDING': return 'text-blue-400 bg-blue-500/10 border-blue-500/30';
    default: return 'text-slate-400 bg-slate-500/10 border-slate-500/30';
  }
};

// ─── Fills sub-row ──────────────────────────────────────────────

const FillsRow: React.FC<{ tradeId: string }> = ({ tradeId }) => {
  const [fills, setFills] = useState<Lev2xFill[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    supabase.from('lev2x_fills').select('*').eq('trade_id', tradeId)
      .order('buy_no', { ascending: true })
      .then(({ data }) => { setFills(data || []); setLoading(false); });
  }, [tradeId]);

  if (loading) return <div className="px-4 py-2 text-[11px] text-slate-500">Loading fills...</div>;
  if (fills.length === 0) return <div className="px-4 py-2 text-[11px] text-slate-500">No fills yet</div>;

  return (
    <div className="px-4 py-2">
      <table className="w-full text-[11px]">
        <thead>
          <tr className="text-slate-500 uppercase tracking-wider">
            <th className="text-left py-1 font-bold">Buy #</th>
            <th className="text-left py-1 font-bold">Time (CT)</th>
            <th className="text-right py-1 font-bold">Price</th>
            <th className="text-right py-1 font-bold">Qty</th>
            <th className="text-right py-1 font-bold">Cost</th>
          </tr>
        </thead>
        <tbody>
          {fills.map(f => (
            <tr key={f.buy_no} className="border-t border-[#1e2430]">
              <td className="py-1 font-mono font-bold text-white">{f.buy_no}</td>
              <td className="py-1 text-slate-400">{formatCT(f.at)}</td>
              <td className="py-1 text-right font-mono text-slate-300">${f.price.toFixed(2)}</td>
              <td className="py-1 text-right font-mono text-slate-300">{f.quantity}</td>
              <td className="py-1 text-right font-mono text-slate-300">${f.cost.toFixed(2)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
};

// ─── Trade Row ──────────────────────────────────────────────────

const TradeRow: React.FC<{ trade: Lev2xTrade; showExit?: boolean }> = ({ trade: t, showExit }) => {
  const [expanded, setExpanded] = useState(false);
  const badge = statusBadge(t.status, t.close_reason);
  const adjusted = t.adj_factor != null && t.adj_factor !== 1;

  return (
    <>
      <tr
        onClick={() => setExpanded(!expanded)}
        className="border-t border-[#1e2430] hover:bg-[#111620] cursor-pointer transition-colors"
      >
        <td className="py-2.5 px-3">
          <div className="font-bold text-white text-[13px]">{t.fund}</div>
          {t.underlying && <div className="text-[10px] text-slate-500">{t.underlying}</div>}
        </td>
        <td className="py-2.5 px-3 text-right font-mono text-[12px] text-slate-300">
          ${fmt(t.entry_price)}
        </td>
        <td className="py-2.5 px-3 text-right font-mono text-[12px] text-slate-300">
          {showExit ? `$${fmt(t.exit_price)}` : `$${fmt(t.current_price)}`}
        </td>
        <td className={`py-2.5 px-3 text-right font-mono text-[12px] font-bold ${pnlCls(t.pnl_pct)}`}>
          {fmt(t.pnl_pct, 1)}%
        </td>
        <td className={`py-2.5 px-3 text-right font-mono text-[12px] font-bold ${pnlCls(t.pnl_dollars)}`}>
          {fmtDol(t.pnl_dollars)}
        </td>
        <td className="py-2.5 px-3 text-center">
          <span className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-bold border ${badge.cls}`}>
            {badge.label}
          </span>
        </td>
        <td className="py-2.5 px-3 text-center text-[11px] text-slate-400">
          Buys {t.buys ?? 0}/3
        </td>
        <td className="py-2.5 px-3 text-right text-[11px] text-slate-400">
          {t.sessions_held != null ? `${t.sessions_held}d` : '—'}
        </td>
      </tr>
      {/* Expanded detail */}
      {expanded && (
        <tr className="bg-[#0a0e14]">
          <td colSpan={8} className="px-4 py-3">
            <div className="flex flex-wrap gap-x-6 gap-y-1 text-[11px] text-slate-400 mb-2">
              <span>${fmt(t.notional)} of ${fmt(t.budget)} budget</span>
              {t.quantity != null && <span>{t.quantity} shares</span>}
              {t.next_buy_below != null && t.status === 'OPEN' && (
                <span>Next buy: {t.underlying} below ${fmt(t.next_buy_below)}</span>
              )}
              {t.und_stop != null && t.status === 'OPEN' && (
                <span className="text-[#ff4757]">Stop: {t.underlying} below ${fmt(t.und_stop)}</span>
              )}
              {t.exit_pending && <span className="text-amber-400 font-bold">Sells next open</span>}
              {adjusted && <span className="text-purple-400">Adjusted for payout</span>}
              {t.full_pnl_dollars != null && (
                <span className={pnlCls(t.full_pnl_dollars)}>Full P&L: {fmtDol(t.full_pnl_dollars)}</span>
              )}
              {showExit && t.closed_at && <span>Closed: {formatCT(t.closed_at)}</span>}
              {!showExit && t.entry_at && <span>Entered: {formatCT(t.entry_at)}</span>}
            </div>
            <FillsRow tradeId={t.id} />
          </td>
        </tr>
      )}
    </>
  );
};

// ─── Component ──────────────────────────────────────────────────

const Lev2xDashboard: React.FC = () => {
  const [subTab, setSubTab] = useState<SubTab>('open');
  const [perf, setPerf] = useState<Lev2xPerf | null>(null);
  const [trades, setTrades] = useState<Lev2xTrade[]>([]);
  const [signals, setSignals] = useState<Lev2xSignal[]>([]);
  const [universe, setUniverse] = useState<Lev2xUniverse[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchData = useCallback(async () => {
    setError(null);
    const [perfRes, tradesRes, signalsRes, universeRes] = await Promise.all([
      supabase.from('lev2x_perf').select('*').eq('setup', 'ALL').maybeSingle(),
      supabase.from('lev2x_trades').select('*').order('entry_at', { ascending: false }),
      supabase.from('lev2x_signals').select('*').order('signal_date', { ascending: false }),
      supabase.from('lev2x_universe').select('*').eq('in_sheet', true).order('fund'),
    ]);
    const err = perfRes.error || tradesRes.error || signalsRes.error || universeRes.error;
    if (err) { setError(err.message); setLoading(false); return; }
    setPerf(perfRes.data as Lev2xPerf | null);
    setTrades((tradesRes.data || []) as Lev2xTrade[]);
    setSignals((signalsRes.data || []) as Lev2xSignal[]);
    setUniverse((universeRes.data || []) as Lev2xUniverse[]);
    setLoading(false);
  }, []);

  useEffect(() => { fetchData(); }, [fetchData]);

  // Auto-refresh 60s while visible
  useEffect(() => {
    let iv: ReturnType<typeof setInterval> | null = null;
    const start = () => { stop(); iv = setInterval(() => { if (!document.hidden) fetchData(); }, 60_000); };
    const stop = () => { if (iv) { clearInterval(iv); iv = null; } };
    const onVis = () => { if (!document.hidden) { fetchData(); start(); } else { stop(); } };
    start();
    document.addEventListener('visibilitychange', onVis);
    return () => { stop(); document.removeEventListener('visibilitychange', onVis); };
  }, [fetchData]);

  const openTrades = useMemo(() => trades.filter(t => t.status === 'OPEN'), [trades]);
  const closedTrades = useMemo(() => trades.filter(t => t.status !== 'OPEN'), [trades]);

  const universeRows = useMemo(() => universe.map(u => {
    let statusLabel: string;
    let statusCls: string;
    if (u.leverage != null && u.leverage < 0) {
      statusLabel = 'Skipped (inverse)';
      statusCls = 'text-slate-500';
    } else if (!u.underlying) {
      statusLabel = 'Needs setup';
      statusCls = 'text-amber-400';
    } else {
      statusLabel = 'Active';
      statusCls = 'text-[#00d97e]';
    }
    const levLabel = u.leverage != null ? `${Math.abs(u.leverage)}x` : '—';
    return { ...u, statusLabel, statusCls, levLabel };
  }), [universe]);

  // ── Render ──

  if (error) {
    return (
      <div className="bg-[#080b10] min-h-screen text-white font-sans flex items-center justify-center">
        <div className="text-center">
          <div className="text-[#ff4757] text-sm font-bold mb-2">Failed to load</div>
          <div className="text-slate-500 text-xs mb-3">{error}</div>
          <button onClick={() => { setLoading(true); fetchData(); }}
            className="px-4 py-1.5 rounded-lg text-[11px] font-bold uppercase bg-[#ff4757]/10 border border-[#ff4757]/30 text-[#ff4757]">
            Retry
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="bg-[#080b10] min-h-screen text-white font-sans">
      <div className="max-w-[1600px] mx-auto px-6 py-6 flex flex-col gap-5">

        {/* Yellow banner */}
        <div className="bg-amber-500/10 border border-amber-500/30 rounded-xl px-4 py-2.5 flex items-center gap-2">
          <span className="material-symbols-outlined text-amber-400 text-lg">science</span>
          <span className="text-xs font-bold text-amber-400 uppercase tracking-wider">Simulated</span>
          <span className="text-xs text-amber-300/70">— no real orders are sent</span>
        </div>

        {/* Summary cards */}
        {loading ? (
          <div className="flex items-center justify-center h-24">
            <span className="material-symbols-outlined text-3xl text-blue-400 animate-spin">progress_activity</span>
          </div>
        ) : (
          <>
            <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
              {[
                { label: 'Closed Trades', value: perf?.closed_trades != null ? String(perf.closed_trades) : '—' },
                { label: 'Win %', value: fmt(perf?.win_pct, 1), color: pnlCls(perf?.win_pct) },
                { label: 'Avg P&L %', value: fmt(perf?.avg_pnl_pct, 2), color: pnlCls(perf?.avg_pnl_pct) },
                { label: 'Closed P&L $', value: fmtDol(perf?.closed_pnl), color: pnlCls(perf?.closed_pnl) },
                { label: 'Open P&L $', value: fmtDol(perf?.open_pnl), color: pnlCls(perf?.open_pnl) },
              ].map(c => (
                <div key={c.label} className="bg-[#0d1117] rounded-xl border border-[#1e2430] p-3 text-center">
                  <div className="text-[10px] font-bold text-slate-500 uppercase tracking-widest mb-1">{c.label}</div>
                  <div className={`text-lg font-black font-mono ${c.color || 'text-white'}`}>{c.value}</div>
                </div>
              ))}
            </div>
            {perf && (perf.closed_trades ?? 0) < 40 && (
              <div className="text-[11px] text-slate-500 text-center -mt-2">Too few trades to judge</div>
            )}

            {/* Compare line */}
            {perf && (perf.closed_pnl != null || perf.full_closed_pnl != null) && (
              <div className="bg-[#0d1117] rounded-xl border border-[#1e2430] px-4 py-3 text-[12px] flex flex-wrap gap-x-8 gap-y-1">
                <span className="text-slate-400">
                  <span className="font-bold text-white">In 3 parts:</span>{' '}
                  <span className={pnlCls(perf.closed_pnl)}>{fmtDol(perf.closed_pnl)}</span> P&L,{' '}
                  <span className={pnlCls(perf.win_pct)}>{fmt(perf.win_pct, 1)}%</span> win
                </span>
                <span className="text-slate-400">
                  <span className="font-bold text-white">All at once:</span>{' '}
                  <span className={pnlCls(perf.full_closed_pnl)}>{fmtDol(perf.full_closed_pnl)}</span> P&L,{' '}
                  <span className={pnlCls(perf.full_win_pct)}>{fmt(perf.full_win_pct, 1)}%</span> win
                </span>
              </div>
            )}
          </>
        )}

        {/* Sub-tabs */}
        <div className="flex items-center gap-1 border-b border-[#1e2430]">
          {([
            { id: 'open' as const, label: 'Open', count: openTrades.length },
            { id: 'history' as const, label: 'History', count: closedTrades.length },
            { id: 'signals' as const, label: 'Signals', count: signals.length },
            { id: 'my-list' as const, label: 'My List', count: universeRows.length },
          ]).map(tab => (
            <button
              key={tab.id}
              onClick={() => setSubTab(tab.id)}
              className={`px-4 py-2.5 text-xs font-bold uppercase tracking-wider border-b-2 transition-all ${
                subTab === tab.id
                  ? 'border-blue-500 text-blue-400'
                  : 'border-transparent text-slate-500 hover:text-white'
              }`}
            >
              {tab.label}
              <span className="ml-1.5 text-[10px] opacity-60">{tab.count}</span>
            </button>
          ))}
        </div>

        {/* Tab content */}
        {loading ? (
          <div className="flex items-center justify-center h-32">
            <span className="material-symbols-outlined text-3xl text-blue-400 animate-spin">progress_activity</span>
          </div>
        ) : (
          <>
            {/* Open */}
            {subTab === 'open' && (
              openTrades.length === 0 ? (
                <div className="text-center py-16">
                  <span className="material-symbols-outlined text-4xl text-slate-600 mb-2 block">hourglass_empty</span>
                  <div className="text-sm font-semibold text-slate-500">Waiting for the first dip</div>
                </div>
              ) : (
                <div className="overflow-x-auto rounded-xl border border-[#1e2430]">
                  <table className="w-full text-left">
                    <thead className="bg-[#0d1117]">
                      <tr className="text-[10px] font-bold text-slate-500 uppercase tracking-widest">
                        <th className="py-2.5 px-3">Fund</th>
                        <th className="py-2.5 px-3 text-right">Avg Price</th>
                        <th className="py-2.5 px-3 text-right">Now</th>
                        <th className="py-2.5 px-3 text-right">P&L %</th>
                        <th className="py-2.5 px-3 text-right">P&L $</th>
                        <th className="py-2.5 px-3 text-center">Status</th>
                        <th className="py-2.5 px-3 text-center">Buys</th>
                        <th className="py-2.5 px-3 text-right">Days</th>
                      </tr>
                    </thead>
                    <tbody>
                      {openTrades.map(t => <TradeRow key={t.id} trade={t} />)}
                    </tbody>
                  </table>
                </div>
              )
            )}

            {/* History */}
            {subTab === 'history' && (
              closedTrades.length === 0 ? (
                <div className="text-center py-16">
                  <span className="material-symbols-outlined text-4xl text-slate-600 mb-2 block">history</span>
                  <div className="text-sm font-semibold text-slate-500">No closed trades yet</div>
                </div>
              ) : (
                <div className="overflow-x-auto rounded-xl border border-[#1e2430]">
                  <table className="w-full text-left">
                    <thead className="bg-[#0d1117]">
                      <tr className="text-[10px] font-bold text-slate-500 uppercase tracking-widest">
                        <th className="py-2.5 px-3">Fund</th>
                        <th className="py-2.5 px-3 text-right">Avg Price</th>
                        <th className="py-2.5 px-3 text-right">Exit</th>
                        <th className="py-2.5 px-3 text-right">P&L %</th>
                        <th className="py-2.5 px-3 text-right">P&L $</th>
                        <th className="py-2.5 px-3 text-center">Result</th>
                        <th className="py-2.5 px-3 text-center">Buys</th>
                        <th className="py-2.5 px-3 text-right">Days</th>
                      </tr>
                    </thead>
                    <tbody>
                      {closedTrades.map(t => <TradeRow key={t.id} trade={t} showExit />)}
                    </tbody>
                  </table>
                </div>
              )
            )}

            {/* Signals */}
            {subTab === 'signals' && (
              signals.length === 0 ? (
                <div className="text-center py-16">
                  <span className="material-symbols-outlined text-4xl text-slate-600 mb-2 block">notifications_none</span>
                  <div className="text-sm font-semibold text-slate-500">No signals yet</div>
                </div>
              ) : (
                <div className="overflow-x-auto rounded-xl border border-[#1e2430]">
                  <table className="w-full text-left">
                    <thead className="bg-[#0d1117]">
                      <tr className="text-[10px] font-bold text-slate-500 uppercase tracking-widest">
                        <th className="py-2.5 px-3">Date</th>
                        <th className="py-2.5 px-3">Fund</th>
                        <th className="py-2.5 px-3 text-center">State</th>
                        <th className="py-2.5 px-3">Skip Reason</th>
                      </tr>
                    </thead>
                    <tbody>
                      {signals.map((s, i) => (
                        <tr key={i} className="border-t border-[#1e2430] hover:bg-[#111620] transition-colors">
                          <td className="py-2.5 px-3 text-[12px] font-mono text-slate-300">{s.signal_date}</td>
                          <td className="py-2.5 px-3">
                            <div className="font-bold text-white text-[13px]">{s.fund}</div>
                            {s.underlying && <div className="text-[10px] text-slate-500">{s.underlying}</div>}
                          </td>
                          <td className="py-2.5 px-3 text-center">
                            <span className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-bold border ${signalBadge(s.state)}`}>
                              {s.state}
                            </span>
                          </td>
                          <td className="py-2.5 px-3 text-[11px] text-slate-500">{s.skip_reason || '—'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )
            )}

            {/* My List */}
            {subTab === 'my-list' && (
              universeRows.length === 0 ? (
                <div className="text-center py-16">
                  <span className="material-symbols-outlined text-4xl text-slate-600 mb-2 block">list_alt</span>
                  <div className="text-sm font-semibold text-slate-500">Universe is empty</div>
                </div>
              ) : (
                <div className="overflow-x-auto rounded-xl border border-[#1e2430]">
                  <table className="w-full text-left">
                    <thead className="bg-[#0d1117]">
                      <tr className="text-[10px] font-bold text-slate-500 uppercase tracking-widest">
                        <th className="py-2.5 px-3">Fund</th>
                        <th className="py-2.5 px-3">Underlying</th>
                        <th className="py-2.5 px-3 text-center">Leverage</th>
                        <th className="py-2.5 px-3 text-center">Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      {universeRows.map((u, i) => (
                        <tr key={i} className="border-t border-[#1e2430] hover:bg-[#111620] transition-colors">
                          <td className="py-2.5 px-3 font-bold text-white text-[13px]">{u.fund}</td>
                          <td className="py-2.5 px-3 text-[12px] text-slate-400">{u.underlying || '—'}</td>
                          <td className="py-2.5 px-3 text-center text-[12px] font-mono font-bold text-slate-300">{u.levLabel}</td>
                          <td className={`py-2.5 px-3 text-center text-[11px] font-bold ${u.statusCls}`}>{u.statusLabel}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )
            )}
          </>
        )}
      </div>
    </div>
  );
};

export default Lev2xDashboard;
