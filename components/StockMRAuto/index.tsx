import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { supabase } from '../../services/supabase';
import { useAuth } from '../../services/useAuth';

// ─── Types ──────────────────────────────────────────────────────

interface MRPerf {
  user_id: string;
  source: string;
  closed_trades: number | null;
  open_trades: number | null;
  win_pct: number | null;
  avg_pnl_pct: number | null;
  pnl_dollars: number | null;
  profit_factor: number | null;
  last_exit: string | null;
}

interface MRTrade {
  id: string;
  user_id: string;
  symbol: string;
  side: 'LONG' | 'SHORT';
  signal_date: string | null;
  source: 'SIM' | 'REPLAY' | 'LIVE';
  entry_at: string | null;
  entry_price: number | null;
  st5_line: number | null;
  stop_loss: number | null;
  quantity: number | null;
  notional: number | null;
  current_price: number | null;
  pnl_pct: number | null;
  pnl_dollars: number | null;
  mfe_pct: number | null;
  mae_pct: number | null;
  sessions_held: number | null;
  exit_pending: boolean | null;
  exit_pending_reason: string | null;
  status: 'OPEN' | 'WIN' | 'LOSS' | 'MANUAL_CLOSE';
  close_reason: 'STOP_LOSS' | 'SMA5_EXIT' | 'TIME_EXIT' | null;
  exit_price: number | null;
  closed_at: string | null;
}

// ─── Helpers ────────────────────────────────────────────────────

const fmt = (v: number | null, d = 2) => v == null ? '—' : v.toFixed(d);
const fmtDol = (v: number | null) => v == null ? '—' : `$${v.toFixed(2)}`;
const pnlCls = (v: number | null) =>
  v == null ? 'text-slate-500' : v >= 0 ? 'text-[#00d97e]' : 'text-[#ff4757]';

const formatET = (dateStr: string | null) => {
  if (!dateStr) return '—';
  return new Date(dateStr).toLocaleString('en-US', {
    timeZone: 'America/New_York',
    month: 'short', day: 'numeric',
    hour: 'numeric', minute: '2-digit', hour12: true,
  });
};

const REASON_LABELS: Record<string, string> = {
  STOP_LOSS: 'Stop Loss',
  SMA5_EXIT: 'SMA5 Exit',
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

const sideCls = (side: string) =>
  side === 'LONG'
    ? 'text-[#00d97e] bg-[#00d97e]/10 border-[#00d97e]/30'
    : 'text-[#ff4757] bg-[#ff4757]/10 border-[#ff4757]/30';

// ─── Component ──────────────────────────────────────────────────

const StockMRAutoTab: React.FC = () => {
  const { dbUserId, role } = useAuth();
  const isAdmin = role === 'admin';

  const [source, setSource] = useState<'SIM' | 'REPLAY'>('SIM');
  const [subTab, setSubTab] = useState<'open' | 'history'>('open');
  const [perf, setPerf] = useState<MRPerf[]>([]);
  const [trades, setTrades] = useState<MRTrade[]>([]);
  const [loading, setLoading] = useState(true);
  const [userNames, setUserNames] = useState<Record<string, string>>({});
  const [adminUserFilter, setAdminUserFilter] = useState<string>('all');

  // ── Fetch data ──
  const fetchData = useCallback(async () => {
    if (!dbUserId) return;
    const [perfRes, tradesRes] = await Promise.all([
      supabase.from('stock_mr_auto_perf').select('*').eq('source', source),
      supabase.from('stock_mr_auto_trades').select('*').eq('source', source)
        .order('entry_at', { ascending: false }),
    ]);
    if (perfRes.data) setPerf(perfRes.data);
    if (tradesRes.data) setTrades(tradesRes.data);
    setLoading(false);
  }, [dbUserId, source]);

  useEffect(() => { setLoading(true); fetchData(); }, [fetchData]);

  // ── Auto-refresh 60s when visible ──
  useEffect(() => {
    let iv: ReturnType<typeof setInterval> | null = null;
    const start = () => { stop(); iv = setInterval(() => { if (!document.hidden) fetchData(); }, 60_000); };
    const stop = () => { if (iv) { clearInterval(iv); iv = null; } };
    const onVis = () => { if (!document.hidden) { fetchData(); start(); } else { stop(); } };
    start();
    document.addEventListener('visibilitychange', onVis);
    return () => { stop(); document.removeEventListener('visibilitychange', onVis); };
  }, [fetchData]);

  // ── Fetch user names for admin ──
  useEffect(() => {
    if (!isAdmin) return;
    supabase.from('users').select('id, email').then(({ data }) => {
      if (!data) return;
      const map: Record<string, string> = {};
      data.forEach((u: any) => {
        const name = (u.email || '').split('@')[0];
        map[u.id] = name.charAt(0).toUpperCase() + name.slice(1);
      });
      setUserNames(map);
    });
  }, [isAdmin]);

  // ── Derived ──
  const myPerf = useMemo(() => perf.find(p => p.user_id === dbUserId) ?? null, [perf, dbUserId]);

  const tradesForUser = useMemo(() => {
    let t = trades;
    if (!isAdmin) t = t.filter(tr => tr.user_id === dbUserId);
    else if (adminUserFilter !== 'all') t = t.filter(tr => tr.user_id === adminUserFilter);
    return t;
  }, [trades, isAdmin, dbUserId, adminUserFilter]);

  const openCount = useMemo(() => tradesForUser.filter(t => t.status === 'OPEN').length, [tradesForUser]);
  const historyCount = useMemo(() => tradesForUser.filter(t => t.status !== 'OPEN').length, [tradesForUser]);

  const filteredTrades = useMemo(() =>
    subTab === 'open'
      ? tradesForUser.filter(t => t.status === 'OPEN')
      : tradesForUser.filter(t => t.status !== 'OPEN'),
  [tradesForUser, subTab]);

  const userIds = useMemo(() => {
    const ids = [...new Set(trades.map(t => t.user_id))];
    return ids.sort((a, b) => (userNames[a] || a).localeCompare(userNames[b] || b));
  }, [trades, userNames]);

  const adminPerf = useMemo(() => {
    if (!isAdmin) return [];
    return [...perf].sort((a, b) => (userNames[a.user_id] || '').localeCompare(userNames[b.user_id] || ''));
  }, [isAdmin, perf, userNames]);

  // ── Render ──
  return (
    <div className="bg-[#080b10] min-h-screen text-white font-sans">
      <div className="max-w-[1600px] mx-auto px-6 py-6 flex flex-col gap-5">

        {/* Yellow banner */}
        <div className="bg-amber-500/10 border border-amber-500/30 rounded-xl px-4 py-2.5 flex items-center gap-2">
          <span className="material-symbols-outlined text-amber-400 text-lg">science</span>
          <span className="text-xs font-bold text-amber-400 uppercase tracking-wider">Simulated</span>
          <span className="text-xs text-amber-300/70">— no real orders are sent</span>
        </div>

        {/* Title + source toggle */}
        <div className="flex items-center gap-4 flex-wrap">
          <h2 className="text-lg font-black uppercase tracking-tight">MR Auto-Trade</h2>
          <div className="flex items-center gap-1 bg-[#111620] rounded-lg p-0.5 border border-[#1e2430]">
            {(['SIM', 'REPLAY'] as const).map(s => (
              <button
                key={s}
                onClick={() => setSource(s)}
                className={`px-4 py-1.5 rounded-md text-[11px] font-bold uppercase tracking-wider transition-all ${
                  source === s ? 'bg-blue-600 text-white' : 'text-slate-400 hover:text-white'
                }`}
              >
                {s === 'SIM' ? 'Live test' : 'Replay'}
              </button>
            ))}
          </div>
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
                { label: 'Closed Trades', value: myPerf?.closed_trades != null ? String(myPerf.closed_trades) : '—' },
                { label: 'Win %', value: fmt(myPerf?.win_pct ?? null, 1), color: pnlCls(myPerf?.win_pct ?? null) },
                { label: 'Avg P&L %', value: fmt(myPerf?.avg_pnl_pct ?? null, 2), color: pnlCls(myPerf?.avg_pnl_pct ?? null) },
                { label: 'Total P&L $', value: fmtDol(myPerf?.pnl_dollars ?? null), color: pnlCls(myPerf?.pnl_dollars ?? null) },
                { label: 'Profit Factor', value: fmt(myPerf?.profit_factor ?? null, 2) },
              ].map(c => (
                <div key={c.label} className="bg-[#0d1117] rounded-xl border border-[#1e2430] p-3 text-center">
                  <div className="text-[10px] font-bold text-slate-500 uppercase tracking-widest mb-1">{c.label}</div>
                  <div className={`text-lg font-black font-mono ${c.color || 'text-white'}`}>{c.value}</div>
                </div>
              ))}
            </div>
            {myPerf && (myPerf.closed_trades ?? 0) < 40 && (
              <div className="text-[11px] text-slate-500 text-center -mt-2">Too few trades to judge</div>
            )}
          </>
        )}

        {/* Admin: per-user summary + user filter */}
        {isAdmin && adminPerf.length > 0 && (
          <div>
            <div className="flex items-center gap-3 mb-2">
              <h3 className="text-xs font-bold text-slate-500 uppercase tracking-widest">Per-User Summary</h3>
              <select
                value={adminUserFilter}
                onChange={e => setAdminUserFilter(e.target.value)}
                className="bg-[#111620] border border-[#1e2430] rounded-lg px-2.5 py-1 text-[11px] text-slate-300 focus:outline-none cursor-pointer"
              >
                <option value="all">All users</option>
                {userIds.map(id => (
                  <option key={id} value={id}>{userNames[id] || id.slice(0, 8)}</option>
                ))}
              </select>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-[#1e2430]">
                    {['User', 'Closed', 'Open', 'Win %', 'Avg P&L %', 'P&L $', 'PF', 'Last Exit'].map(h => (
                      <th key={h} className="text-left text-[10px] font-bold uppercase tracking-widest text-slate-500 px-3 py-2">{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {adminPerf
                    .filter(p => adminUserFilter === 'all' || p.user_id === adminUserFilter)
                    .map(p => (
                    <tr key={p.user_id} className="border-b border-white/[0.03] hover:bg-white/[0.02]">
                      <td className="px-3 py-2 font-bold text-white text-xs">{userNames[p.user_id] || p.user_id.slice(0, 8)}</td>
                      <td className="px-3 py-2 font-mono text-slate-300 text-xs">{p.closed_trades ?? '—'}</td>
                      <td className="px-3 py-2 font-mono text-slate-300 text-xs">{p.open_trades ?? '—'}</td>
                      <td className={`px-3 py-2 font-mono text-xs font-bold ${pnlCls(p.win_pct)}`}>{fmt(p.win_pct, 1)}</td>
                      <td className={`px-3 py-2 font-mono text-xs font-bold ${pnlCls(p.avg_pnl_pct)}`}>{fmt(p.avg_pnl_pct, 2)}</td>
                      <td className={`px-3 py-2 font-mono text-xs font-bold ${pnlCls(p.pnl_dollars)}`}>{fmtDol(p.pnl_dollars)}</td>
                      <td className="px-3 py-2 font-mono text-slate-300 text-xs">{fmt(p.profit_factor, 2)}</td>
                      <td className="px-3 py-2 text-xs text-slate-400">{formatET(p.last_exit)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* Sub-tabs: Open / History */}
        <div className="flex items-center gap-1 border-b border-[#1e2430]">
          {(['open', 'history'] as const).map(t => (
            <button
              key={t}
              onClick={() => setSubTab(t)}
              className={`px-4 py-2.5 text-xs font-bold uppercase tracking-wider border-b-2 transition-all ${
                subTab === t ? 'border-blue-500 text-blue-400' : 'border-transparent text-slate-500 hover:text-slate-300'
              }`}
            >
              {t === 'open' ? 'Open' : 'History'}
              <span className="ml-1.5 font-black bg-black/20 px-1.5 py-0.5 rounded-full text-[9px]">
                {t === 'open' ? openCount : historyCount}
              </span>
            </button>
          ))}
        </div>

        {/* Trades table */}
        {loading ? (
          <div className="flex items-center justify-center h-40">
            <span className="material-symbols-outlined text-3xl text-blue-400 animate-spin">progress_activity</span>
          </div>
        ) : filteredTrades.length === 0 ? (
          <div className="flex flex-col items-center justify-center h-40 text-slate-500">
            <span className="material-symbols-outlined text-4xl mb-2 opacity-40">hourglass_empty</span>
            <p className="text-sm font-bold">Waiting for the first trade</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-[#1e2430]">
                  {isAdmin && <th className="text-left text-[10px] font-bold uppercase tracking-widest text-slate-500 px-3 py-2">User</th>}
                  <th className="text-left text-[10px] font-bold uppercase tracking-widest text-slate-500 px-3 py-2">Symbol</th>
                  <th className="text-left text-[10px] font-bold uppercase tracking-widest text-slate-500 px-3 py-2">Side</th>
                  <th className="text-left text-[10px] font-bold uppercase tracking-widest text-slate-500 px-3 py-2">Entry Time</th>
                  <th className="text-left text-[10px] font-bold uppercase tracking-widest text-slate-500 px-3 py-2">Entry</th>
                  <th className="text-left text-[10px] font-bold uppercase tracking-widest text-slate-500 px-3 py-2">5m Line</th>
                  <th className="text-left text-[10px] font-bold uppercase tracking-widest text-slate-500 px-3 py-2">{subTab === 'open' ? 'Now' : 'Exit'}</th>
                  <th className="text-left text-[10px] font-bold uppercase tracking-widest text-slate-500 px-3 py-2">Stop</th>
                  <th className="text-left text-[10px] font-bold uppercase tracking-widest text-slate-500 px-3 py-2">P&L %</th>
                  <th className="text-left text-[10px] font-bold uppercase tracking-widest text-slate-500 px-3 py-2">P&L $</th>
                  <th className="text-left text-[10px] font-bold uppercase tracking-widest text-slate-500 px-3 py-2">Days</th>
                  <th className="text-left text-[10px] font-bold uppercase tracking-widest text-slate-500 px-3 py-2">Status</th>
                </tr>
              </thead>
              <tbody>
                {filteredTrades.map(t => {
                  const st = statusBadge(t.status, t.close_reason);
                  return (
                    <tr key={t.id} className="border-b border-white/[0.03] hover:bg-white/[0.02] transition-colors">
                      {isAdmin && (
                        <td className="px-3 py-2.5 text-xs text-slate-400">{userNames[t.user_id] || t.user_id.slice(0, 8)}</td>
                      )}
                      <td className="px-3 py-2.5 font-bold text-white">{t.symbol}</td>
                      <td className="px-3 py-2.5">
                        <span className={`px-2 py-0.5 rounded text-[10px] font-black border ${sideCls(t.side)}`}>
                          {t.side}
                        </span>
                      </td>
                      <td className="px-3 py-2.5 text-xs text-slate-400 whitespace-nowrap">{formatET(t.entry_at)}</td>
                      <td className="px-3 py-2.5 font-mono text-slate-300 text-xs">{fmtDol(t.entry_price)}</td>
                      <td className="px-3 py-2.5 font-mono text-slate-400 text-xs">{fmtDol(t.st5_line)}</td>
                      <td className="px-3 py-2.5 font-mono text-slate-300 text-xs">
                        {subTab === 'open' ? fmtDol(t.current_price) : fmtDol(t.exit_price)}
                      </td>
                      <td className="px-3 py-2.5 font-mono text-slate-400 text-xs">{fmtDol(t.stop_loss)}</td>
                      <td className={`px-3 py-2.5 font-mono text-xs font-bold ${pnlCls(t.pnl_pct)}`}>
                        {t.pnl_pct != null ? `${t.pnl_pct >= 0 ? '+' : ''}${t.pnl_pct.toFixed(2)}%` : '—'}
                      </td>
                      <td className={`px-3 py-2.5 font-mono text-xs font-bold ${pnlCls(t.pnl_dollars)}`}>
                        {fmtDol(t.pnl_dollars)}
                      </td>
                      <td className="px-3 py-2.5 font-mono text-slate-400 text-xs">{t.sessions_held ?? '—'}</td>
                      <td className="px-3 py-2.5">
                        <span className={`px-2 py-0.5 rounded border text-[10px] font-bold uppercase ${st.cls}`}>
                          {st.label}
                        </span>
                        {t.exit_pending && t.status === 'OPEN' && (
                          <div className="text-[9px] text-amber-400 mt-0.5">Exits next open</div>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};

export default StockMRAutoTab;
