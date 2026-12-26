import React, { useState, useEffect, useRef, useCallback } from 'react';
import { supabase } from '../services/supabase';

/* ── Types ───────────────────────────────────── */
interface Account { id: string; name: string }
interface Summary {
  closed: number | null; wins: number | null; losses: number | null;
  win_rate: number | null; pnl_dollars: number | null; avg_pct: number | null;
  avg_win_pct: number | null; avg_loss_pct: number | null;
  open: number | null; waiting: number | null; not_filled: number | null; unknown: number | null;
}
interface ByAccount {
  id: string; name: string; closed: number | null; win_rate: number | null;
  pnl_dollars: number | null; avg_pct: number | null; open: number | null; not_filled: number | null;
}
interface BySystem { system: string; closed: number | null; win_rate: number | null; pnl_dollars: number | null; avg_pct: number | null }
interface ByReason { code: string; label: string; meaning: string; trades: number | null; pnl_dollars: number | null; avg_pct: number | null }
interface BySymbol { symbol: string; closed: number | null; pnl_dollars: number | null; avg_pct: number | null }
interface Trade {
  id: string; system: string; account_id: string; account: string; account_mode: string;
  symbol: string; side: 'LONG' | 'SHORT'; is_option: boolean; contract: string | null;
  qty: number | null; opened_at: string | null; closed_at: string | null;
  hold_hours: number | null; entry_price: number | null; exit_price: number | null;
  target_price: number | null; stop_price: number | null;
  outcome: string; reason: string | null; reason_label: string | null;
  exit_kind: 'TARGET' | 'STOP' | 'OTHER_SELL' | null;
  pnl_dollars: number | null; pnl_pct: number | null;
  best_pct: number | null; worst_pct: number | null; market_pct: number | null;
  broker_error: string | null; what_happened: string[] | null;
  same_pick_accounts: number | null;
}
interface ReviewData {
  generated_at: string; accounts: Account[];
  summary: Summary; by_account: ByAccount[]; by_system: BySystem[];
  by_reason: ByReason[]; by_symbol: BySymbol[];
  total: number; trades: Trade[];
}

type Period = '7d' | '30d' | 'all';
type Outcome = 'WIN' | 'LOSS' | 'OPEN' | 'WAITING' | 'NOT_FILLED' | 'UNKNOWN' | null;
type System = 'stock_gate' | 'trending' | 'options_day' | null;

const LIMIT = 50;
const SYSTEM_LABELS: Record<string, string> = { stock_gate: 'Stock Gate', trending: 'Trending', options_day: 'Options Day' };
const NON_TRADE_CODES = new Set(['BROKER_REFUSED', 'LOGIN_FAILED', 'ORDER_NOT_VALID', 'EXPIRED_OR_CANCELLED', 'RESULT_NOT_RECORDED', 'WAITING_TO_FILL']);

/* ── Formatters ──────────────────────────────── */
const D = '\u2013';
const fmt = (v: number | null | undefined, suffix = '%') =>
  v == null ? D : `${v >= 0 ? '+' : ''}${v.toFixed(1)}${suffix}`;
const fmtPct = (v: number | null | undefined) => v == null ? D : `${v.toFixed(0)}%`;
const fmtInt = (v: number | null | undefined) => v == null ? D : String(v);
const fmtDollars = (v: number | null | undefined) => {
  if (v == null) return D;
  const sign = v >= 0 ? '+' : '-';
  return `${sign}$${Math.abs(v).toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 0 })}`;
};
const fmtPrice = (v: number | null | undefined) =>
  v == null ? D : `$${v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const pnlColor = (v: number | null | undefined) =>
  v == null ? 'text-slate-500' : v > 0 ? 'text-emerald-400' : v < 0 ? 'text-red-400' : 'text-slate-300';

function fmtET(dateStr: string | null): string {
  if (!dateStr) return D;
  try {
    return new Date(dateStr).toLocaleString('en-US', {
      timeZone: 'America/New_York', month: 'short', day: 'numeric',
      hour: 'numeric', minute: '2-digit', hour12: true,
    });
  } catch { return dateStr; }
}

function fmtHold(hours: number | null): string {
  if (hours == null) return D;
  if (hours < 1) return `${Math.round(hours * 60)}m`;
  if (hours < 24) return `${hours.toFixed(1)}h`;
  return `${(hours / 24).toFixed(1)}d`;
}

function periodDates(p: Period): { from: string | null; to: string | null } {
  if (p === 'all') return { from: null, to: null };
  const now = new Date();
  const to = now.toISOString().slice(0, 10);
  const d = new Date(now);
  d.setDate(d.getDate() - (p === '7d' ? 7 : 30));
  return { from: d.toISOString().slice(0, 10), to };
}

/* ── Outcome badge ───────────────────────────── */
const OUTCOME_STYLE: Record<string, string> = {
  WIN: 'bg-emerald-500/10 text-emerald-400',
  LOSS: 'bg-red-500/10 text-red-400',
  OPEN: 'bg-blue-500/10 text-blue-400',
  WAITING: 'bg-amber-500/10 text-amber-400',
  NOT_FILLED: 'bg-slate-500/10 text-slate-500',
  UNKNOWN: 'bg-slate-500/10 text-slate-500',
};

const Badge: React.FC<{ text: string; style?: string }> = ({ text, style }) => (
  <span className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wide ${style || 'bg-slate-500/10 text-slate-400'}`}>
    {text}
  </span>
);

/* ══════════════════════════════════════════════════
   AdminTradeReview
   ══════════════════════════════════════════════════ */
const AdminTradeReview: React.FC = () => {
  const [data, setData] = useState<ReviewData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Filters
  const [period, setPeriod] = useState<Period>('all');
  const [account, setAccount] = useState<string | null>(null);
  const [system, setSystem] = useState<System>(null);
  const [outcome, setOutcome] = useState<Outcome>(null);
  const [reason, setReason] = useState<string | null>(null);
  const [symbolInput, setSymbolInput] = useState('');
  const [symbol, setSymbol] = useState<string | null>(null);
  const [offset, setOffset] = useState(0);
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [nonTradeOpen, setNonTradeOpen] = useState(false);

  const reqId = useRef(0);

  // Debounce symbol
  useEffect(() => {
    const t = setTimeout(() => {
      const s = symbolInput.trim().toUpperCase() || null;
      setSymbol(s);
    }, 400);
    return () => clearTimeout(t);
  }, [symbolInput]);

  // Reset offset when filters change
  useEffect(() => { setOffset(0); }, [period, account, system, outcome, reason, symbol]);

  // Fetch
  const fetchData = useCallback(async () => {
    const id = ++reqId.current;
    setLoading(true);
    setError('');
    const dates = periodDates(period);
    const { data: d, error: e } = await supabase.rpc('admin_trade_review', {
      p_from: dates.from, p_to: dates.to,
      p_account: account, p_system: system,
      p_outcome: outcome, p_reason: reason,
      p_symbol: symbol, p_limit: LIMIT, p_offset: offset,
    });
    if (id !== reqId.current) return; // stale
    if (e) { setError(e.message); } else { setData(d as unknown as ReviewData); }
    setLoading(false);
  }, [period, account, system, outcome, reason, symbol, offset]);

  useEffect(() => { fetchData(); }, [fetchData]);

  // Toggle expand
  const toggle = (id: string) => setExpanded(prev => {
    const s = new Set(prev);
    s.has(id) ? s.delete(id) : s.add(id);
    return s;
  });

  /* ── Render ────────────────────────────────── */
  if (loading && !data) {
    return (
      <div className="flex justify-center py-20">
        <span className="material-symbols-outlined animate-spin text-4xl text-rh-green">sync</span>
      </div>
    );
  }
  if (error && !data) {
    return (
      <div className="text-center py-16 space-y-3">
        <span className="material-symbols-outlined text-4xl text-red-400">error</span>
        <p className="text-sm text-red-400">{error}</p>
        <button onClick={fetchData} className="text-xs text-slate-400 hover:text-white underline">Retry</button>
      </div>
    );
  }
  if (!data) return null;

  const { summary: s, by_account, by_system, by_reason, by_symbol, trades, total, accounts } = data;
  const tradeReasons = by_reason.filter(r => !NON_TRADE_CODES.has(r.code));
  const nonTradeReasons = by_reason.filter(r => NON_TRADE_CODES.has(r.code));
  const worstSymbols = by_symbol.slice(0, 5);
  const bestSymbols = [...by_symbol].reverse().slice(0, 5).filter(bs => !worstSymbols.some(w => w.symbol === bs.symbol));
  const pageCount = Math.ceil(total / LIMIT);
  const currentPage = Math.floor(offset / LIMIT) + 1;

  return (
    <div className={`space-y-6 ${loading ? 'opacity-60 pointer-events-none' : ''}`}>

      {/* ── 1. Filters ──────────────────────────── */}
      <div className="flex items-center flex-wrap gap-2">
        {/* Period */}
        <div className="flex items-center gap-0.5 bg-white/5 rounded-xl p-1">
          {(['7d', '30d', 'all'] as Period[]).map(p => (
            <button key={p} onClick={() => setPeriod(p)}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${period === p ? 'bg-rh-green text-black' : 'text-slate-400 hover:text-white'}`}>
              {p === '7d' ? '7 days' : p === '30d' ? '30 days' : 'All time'}
            </button>
          ))}
        </div>

        {/* Account */}
        <select value={account || ''} onChange={e => setAccount(e.target.value || null)}
          className="bg-white/5 border border-white/10 rounded-lg px-3 py-1.5 text-xs font-bold text-slate-300 focus:outline-none focus:border-rh-green/50">
          <option value="">All accounts</option>
          {accounts.map(a => <option key={a.id} value={a.id}>{a.name}</option>)}
        </select>

        {/* System */}
        <select value={system || ''} onChange={e => setSystem((e.target.value || null) as System)}
          className="bg-white/5 border border-white/10 rounded-lg px-3 py-1.5 text-xs font-bold text-slate-300 focus:outline-none focus:border-rh-green/50">
          <option value="">All systems</option>
          {Object.entries(SYSTEM_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>

        {/* Outcome */}
        <select value={outcome || ''} onChange={e => setOutcome((e.target.value || null) as Outcome)}
          className="bg-white/5 border border-white/10 rounded-lg px-3 py-1.5 text-xs font-bold text-slate-300 focus:outline-none focus:border-rh-green/50">
          <option value="">All outcomes</option>
          {['WIN', 'LOSS', 'OPEN', 'WAITING', 'NOT_FILLED', 'UNKNOWN'].map(o => <option key={o} value={o}>{o.replace('_', ' ')}</option>)}
        </select>

        {/* Symbol search */}
        <input value={symbolInput} onChange={e => setSymbolInput(e.target.value)} placeholder="Symbol..."
          className="w-24 bg-white/5 border border-white/10 rounded-lg px-3 py-1.5 text-xs font-bold text-white placeholder-slate-500 focus:outline-none focus:border-rh-green/50" />

        {/* Active reason filter indicator */}
        {reason && (
          <button onClick={() => setReason(null)}
            className="flex items-center gap-1 bg-amber-500/10 border border-amber-500/30 rounded-lg px-2.5 py-1.5 text-[10px] font-bold text-amber-400">
            Reason: {reason} <span className="material-symbols-outlined text-xs">close</span>
          </button>
        )}

        {/* Refresh */}
        <button onClick={fetchData}
          className="flex items-center gap-1.5 bg-white/5 hover:bg-white/10 border border-white/10 text-white font-bold py-1.5 px-3 rounded-lg text-xs transition-all ml-auto">
          <span className="material-symbols-outlined text-sm">refresh</span>
          Refresh
        </button>
      </div>

      {/* ── 2. Summary Tiles ────────────────────── */}
      <div className="grid grid-cols-2 md:grid-cols-6 gap-3">
        <Tile label="Total P&L" value={fmtDollars(s.pnl_dollars)} color={s.pnl_dollars} />
        <Tile label="Win rate" value={fmtPct(s.win_rate)} />
        <Tile label="Closed trades" value={fmtInt(s.closed)} />
        <Tile label="Avg win / loss" value={`${fmt(s.avg_win_pct)} / ${fmt(s.avg_loss_pct)}`} />
        <Tile label="Open" value={fmtInt(s.open)} />
        <Tile label="Not filled" value={fmtInt(s.not_filled)} />
      </div>
      <p className="text-[10px] text-slate-500 -mt-3">Before fees. Bot trades only.</p>

      {/* ── 3. Why trades won or lost ───────────── */}
      {by_reason.length > 0 && (
        <Card title="Why trades won or lost">
          <div className="divide-y divide-white/5">
            {tradeReasons.map(r => (
              <ReasonRow key={r.code} r={r} active={reason === r.code}
                onClick={() => setReason(reason === r.code ? null : r.code)} />
            ))}
          </div>
          {nonTradeReasons.length > 0 && (
            <>
              <button onClick={() => setNonTradeOpen(!nonTradeOpen)}
                className="w-full flex items-center justify-between px-4 py-2.5 text-[10px] font-bold text-slate-500 uppercase tracking-widest hover:bg-white/[0.02] transition-colors border-t border-white/5">
                Orders that did not become trades ({nonTradeReasons.length})
                <span className={`material-symbols-outlined text-sm transition-transform ${nonTradeOpen ? 'rotate-180' : ''}`}>expand_more</span>
              </button>
              {nonTradeOpen && (
                <div className="divide-y divide-white/5">
                  {nonTradeReasons.map(r => (
                    <ReasonRow key={r.code} r={r} active={reason === r.code}
                      onClick={() => setReason(reason === r.code ? null : r.code)} />
                  ))}
                </div>
              )}
            </>
          )}
        </Card>
      )}

      {/* ── 4. By account ───────────────────────── */}
      {by_account.length > 0 && (
        <Card title="By account">
          {/* Desktop */}
          <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-white/[0.03] border-b border-white/5 text-[10px] uppercase tracking-widest font-bold text-slate-500">
                  <th className="p-3 pl-5">Account</th>
                  <th className="p-3 text-right">Closed</th>
                  <th className="p-3 text-right">Win rate</th>
                  <th className="p-3 text-right">P&L</th>
                  <th className="p-3 text-right">Average</th>
                  <th className="p-3 text-right">Open</th>
                  <th className="p-3 text-right pr-5">Not filled</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5">
                {by_account.map(a => (
                  <tr key={a.id} onClick={() => setAccount(account === a.id ? null : a.id)}
                    className={`cursor-pointer transition-colors ${account === a.id ? 'bg-rh-green/5' : 'hover:bg-white/[0.02]'}`}>
                    <td className="p-3 pl-5 text-xs font-bold text-white">{a.name}</td>
                    <td className="p-3 text-right text-xs font-mono text-slate-300">{fmtInt(a.closed)}</td>
                    <td className="p-3 text-right text-xs font-mono text-slate-300">{fmtPct(a.win_rate)}</td>
                    <td className={`p-3 text-right text-xs font-mono ${pnlColor(a.pnl_dollars)}`}>{fmtDollars(a.pnl_dollars)}</td>
                    <td className={`p-3 text-right text-xs font-mono ${pnlColor(a.avg_pct)}`}>{fmt(a.avg_pct)}</td>
                    <td className="p-3 text-right text-xs font-mono text-slate-300">{fmtInt(a.open)}</td>
                    <td className="p-3 text-right text-xs font-mono text-slate-500 pr-5">{fmtInt(a.not_filled)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {/* Mobile */}
          <div className="md:hidden p-4 space-y-3">
            {by_account.map(a => (
              <div key={a.id} onClick={() => setAccount(account === a.id ? null : a.id)}
                className={`p-3 rounded-xl border cursor-pointer transition-colors ${account === a.id ? 'border-rh-green/30 bg-rh-green/5' : 'border-white/5 bg-white/[0.02]'}`}>
                <div className="text-xs font-bold text-white mb-2">{a.name}</div>
                <div className="grid grid-cols-3 gap-2 text-center">
                  <MiniStat label="Closed" value={fmtInt(a.closed)} />
                  <MiniStat label="Win rate" value={fmtPct(a.win_rate)} />
                  <MiniStat label="P&L" value={fmtDollars(a.pnl_dollars)} color={a.pnl_dollars} />
                </div>
              </div>
            ))}
          </div>
        </Card>
      )}

      {/* ── 5. Best and worst stocks ────────────── */}
      {by_symbol.length > 0 && (
        <Card title="Best and worst stocks">
          <div className="grid md:grid-cols-2 divide-y md:divide-y-0 md:divide-x divide-white/5">
            <div className="p-4">
              <div className="text-[10px] text-red-400 font-bold uppercase tracking-widest mb-2">Worst</div>
              {worstSymbols.map(bs => (
                <SymbolRow key={bs.symbol} bs={bs} />
              ))}
              {worstSymbols.length === 0 && <div className="text-xs text-slate-500">No data</div>}
            </div>
            <div className="p-4">
              <div className="text-[10px] text-emerald-400 font-bold uppercase tracking-widest mb-2">Best</div>
              {bestSymbols.map(bs => (
                <SymbolRow key={bs.symbol} bs={bs} />
              ))}
              {bestSymbols.length === 0 && <div className="text-xs text-slate-500">No data</div>}
            </div>
          </div>
        </Card>
      )}

      {/* ── 6. Trades ───────────────────────────── */}
      <Card title={`Trades (${total})`}>
        {trades.length === 0 ? (
          <div className="p-8 text-center text-slate-500 text-sm">No trades match.</div>
        ) : (
          <>
            {/* Desktop table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-white/[0.03] border-b border-white/5 text-[10px] uppercase tracking-widest font-bold text-slate-500">
                    <th className="p-3 pl-5">Opened</th>
                    <th className="p-3">Account</th>
                    <th className="p-3">Symbol</th>
                    <th className="p-3">Side</th>
                    <th className="p-3">System</th>
                    <th className="p-3 text-right">Entry &rarr; Exit</th>
                    <th className="p-3 text-right">P&L</th>
                    <th className="p-3 pr-5">Reason</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/5">
                  {trades.map(t => (
                    <React.Fragment key={t.id}>
                      <tr onClick={() => toggle(t.id)}
                        className="cursor-pointer hover:bg-white/[0.02] transition-colors">
                        <td className="p-3 pl-5 text-xs text-slate-300 whitespace-nowrap">{fmtET(t.opened_at)}</td>
                        <td className="p-3 text-xs text-slate-400">{t.account}</td>
                        <td className="p-3 text-xs font-bold text-white">
                          {t.symbol}
                          {t.is_option && t.contract && <span className="ml-1 text-[10px] text-slate-500">{t.contract}</span>}
                        </td>
                        <td className="p-3">
                          <Badge text={t.side} style={t.side === 'LONG' ? 'bg-emerald-500/10 text-emerald-400' : 'bg-red-500/10 text-red-400'} />
                        </td>
                        <td className="p-3 text-xs text-slate-400">{SYSTEM_LABELS[t.system] || t.system}</td>
                        <td className="p-3 text-right text-xs font-mono text-slate-300 whitespace-nowrap">
                          {fmtPrice(t.entry_price)} &rarr; {t.exit_price != null ? fmtPrice(t.exit_price) : D}
                        </td>
                        <td className="p-3 text-right whitespace-nowrap">
                          <span className={`text-xs font-mono font-bold ${pnlColor(t.pnl_dollars)}`}>
                            {fmtDollars(t.pnl_dollars)}
                          </span>
                          <span className={`text-[10px] font-mono ml-1 ${pnlColor(t.pnl_pct)}`}>
                            {fmt(t.pnl_pct)}
                          </span>
                          {t.outcome === 'OPEN' && <span className="text-[9px] text-slate-500 ml-1">so far</span>}
                        </td>
                        <td className="p-3 pr-5">
                          {t.reason_label && <Badge text={t.reason_label} style={OUTCOME_STYLE[t.outcome] || undefined} />}
                          {!t.reason_label && <Badge text={t.outcome} style={OUTCOME_STYLE[t.outcome] || undefined} />}
                        </td>
                      </tr>
                      {expanded.has(t.id) && (
                        <tr>
                          <td colSpan={8} className="bg-white/[0.02] px-5 py-4">
                            <TradeDetail t={t} />
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Mobile cards */}
            <div className="md:hidden p-4 space-y-3">
              {trades.map(t => (
                <TradeCard key={t.id} t={t} open={expanded.has(t.id)} onToggle={() => toggle(t.id)} />
              ))}
            </div>

            {/* Pagination */}
            {pageCount > 1 && (
              <div className="flex items-center justify-between px-5 py-3 border-t border-white/5">
                <button onClick={() => setOffset(Math.max(0, offset - LIMIT))} disabled={offset === 0}
                  className="text-xs font-bold text-slate-400 hover:text-white disabled:opacity-30 disabled:cursor-not-allowed transition-colors">
                  &larr; Previous
                </button>
                <span className="text-[10px] text-slate-500">Page {currentPage} of {pageCount}</span>
                <button onClick={() => setOffset(offset + LIMIT)} disabled={offset + LIMIT >= total}
                  className="text-xs font-bold text-slate-400 hover:text-white disabled:opacity-30 disabled:cursor-not-allowed transition-colors">
                  Next &rarr;
                </button>
              </div>
            )}
          </>
        )}
      </Card>
    </div>
  );
};

/* ── Shared sub-components ───────────────────── */
const Card: React.FC<{ title: string; children: React.ReactNode }> = ({ title, children }) => (
  <div className="bg-white dark:bg-[#1e2124] rounded-2xl border border-white/5 shadow-lg overflow-hidden">
    <div className="p-4 px-5 border-b border-white/5">
      <h2 className="text-sm font-black text-white">{title}</h2>
    </div>
    {children}
  </div>
);

const Tile: React.FC<{ label: string; value: string; color?: number | null }> = ({ label, value, color }) => (
  <div className="bg-white dark:bg-[#1e2124] rounded-xl border border-white/5 p-4 text-center">
    <div className={`text-lg font-black font-mono ${color == null ? 'text-white' : color > 0 ? 'text-emerald-400' : color < 0 ? 'text-red-400' : 'text-white'}`}>
      {value}
    </div>
    <div className="text-[10px] text-slate-500 mt-1 uppercase tracking-widest font-bold">{label}</div>
  </div>
);

const MiniStat: React.FC<{ label: string; value: string; color?: number | null }> = ({ label, value, color }) => (
  <div>
    <div className={`text-xs font-bold ${color == null ? 'text-slate-300' : color > 0 ? 'text-emerald-400' : color < 0 ? 'text-red-400' : 'text-slate-300'}`}>{value}</div>
    <div className="text-[9px] text-slate-600 mt-0.5">{label}</div>
  </div>
);

const ReasonRow: React.FC<{ r: ByReason; active: boolean; onClick: () => void }> = ({ r, active, onClick }) => (
  <button onClick={onClick}
    className={`w-full flex items-center gap-3 px-4 py-3 text-left transition-colors ${active ? 'bg-rh-green/5' : 'hover:bg-white/[0.02]'}`}>
    <div className="flex-1 min-w-0">
      <div className="text-xs font-bold text-white">{r.label}</div>
      <div className="text-[10px] text-slate-500 truncate">{r.meaning}</div>
    </div>
    <div className="text-right flex-shrink-0 space-y-0.5">
      <div className="text-xs font-mono text-slate-300">{fmtInt(r.trades)} trades</div>
      <div className="flex items-center gap-2 justify-end">
        <span className={`text-[10px] font-mono ${pnlColor(r.pnl_dollars)}`}>{fmtDollars(r.pnl_dollars)}</span>
        <span className={`text-[10px] font-mono ${pnlColor(r.avg_pct)}`}>{fmt(r.avg_pct)}</span>
      </div>
    </div>
  </button>
);

const SymbolRow: React.FC<{ bs: BySymbol }> = ({ bs }) => (
  <div className="flex items-center justify-between py-1.5">
    <span className="text-xs font-bold text-white">{bs.symbol}</span>
    <div className="flex items-center gap-3">
      <span className="text-[10px] font-mono text-slate-400">{fmtInt(bs.closed)} trades</span>
      <span className={`text-xs font-mono font-bold ${pnlColor(bs.pnl_dollars)}`}>{fmtDollars(bs.pnl_dollars)}</span>
      <span className={`text-[10px] font-mono ${pnlColor(bs.avg_pct)}`}>{fmt(bs.avg_pct)}</span>
    </div>
  </div>
);

const TradeDetail: React.FC<{ t: Trade }> = ({ t }) => (
  <div className="space-y-2 text-xs">
    {t.what_happened && t.what_happened.length > 0 && (
      <ul className="list-disc list-inside text-slate-300 space-y-0.5">
        {t.what_happened.map((s, i) => <li key={i}>{s}</li>)}
      </ul>
    )}
    <div className="flex flex-wrap gap-x-6 gap-y-1 text-slate-400">
      <span>Target: <b className="text-slate-300">{fmtPrice(t.target_price)}</b></span>
      <span>Stop: <b className="text-slate-300">{fmtPrice(t.stop_price)}</b></span>
      <span>Best: <b className={pnlColor(t.best_pct)}>{fmt(t.best_pct)}</b></span>
      <span>Worst: <b className={pnlColor(t.worst_pct)}>{fmt(t.worst_pct)}</b></span>
      <span>Hold: <b className="text-slate-300">{fmtHold(t.hold_hours)}</b></span>
      {t.exit_kind && <span>Exit: <b className="text-slate-300">{t.exit_kind}</b></span>}
    </div>
    {t.broker_error && (
      <div className="text-red-400 text-[10px] bg-red-500/5 rounded px-2 py-1">Broker: {t.broker_error}</div>
    )}
    {t.same_pick_accounts != null && t.same_pick_accounts > 1 && (
      <div className="text-[10px] text-slate-500">Same pick in {t.same_pick_accounts} accounts</div>
    )}
  </div>
);

const TradeCard: React.FC<{ t: Trade; open: boolean; onToggle: () => void }> = ({ t, open, onToggle }) => (
  <div className={`rounded-xl border transition-colors ${open ? 'border-white/10 bg-white/[0.03]' : 'border-white/5 bg-white/[0.02]'}`}>
    <button onClick={onToggle} className="w-full p-3 text-left">
      <div className="flex items-center justify-between gap-2 mb-1">
        <div className="flex items-center gap-2">
          <span className="text-xs font-bold text-white">{t.symbol}</span>
          <Badge text={t.side} style={t.side === 'LONG' ? 'bg-emerald-500/10 text-emerald-400' : 'bg-red-500/10 text-red-400'} />
        </div>
        <div className="flex items-center gap-1.5">
          <span className={`text-xs font-mono font-bold ${pnlColor(t.pnl_dollars)}`}>{fmtDollars(t.pnl_dollars)}</span>
          {t.outcome === 'OPEN' && <span className="text-[9px] text-slate-500">so far</span>}
        </div>
      </div>
      <div className="flex items-center justify-between text-[10px] text-slate-500">
        <span>{fmtET(t.opened_at)} &middot; {t.account} &middot; {SYSTEM_LABELS[t.system] || t.system}</span>
        {t.reason_label && <Badge text={t.reason_label} style={OUTCOME_STYLE[t.outcome] || undefined} />}
      </div>
    </button>
    {open && (
      <div className="px-3 pb-3 border-t border-white/5 pt-3">
        <TradeDetail t={t} />
      </div>
    )}
  </div>
);

export default AdminTradeReview;
