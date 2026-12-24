import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { supabase } from '../services/supabase';
import { OptionSignal } from '../types';
import { OptionOrdersPanel, MissedTradesPanel } from './OptionOrders';
import BacktestButton from './Backtest/BacktestButton';

// ─── TYPES ─────────────────────────────────────────────────────

interface IG3Position {
  id: string;
  symbol: string;
  option_type: 'PUT' | 'CALL';
  mode: 'LIVE' | 'SHADOW';
  setup: string;
  signal_date: string;
  entry_date: string;
  deadline_date: string;
  hold_days: number;
  days_held: number;
  entry_price: number;
  target_price: number;
  stop_loss: number;
  current_price: number;
  atr: number;
  atr_pct: number;
  target_atr_mult: number;
  stop_atr_mult: number;
  progress_pct: number;
  mfe_atr: number;
  mae_atr: number;
  r20_pct: number;
  spy_r20_pct: number;
  exposure_key: string | null;
  status: 'OPEN' | 'WIN' | 'LOSS' | 'MANUAL_CLOSE';
  close_reason: 'TARGET_HIT' | 'STOP_LOSS' | 'TIME_EXIT' | null;
  exit_price: number | null;
  pnl_pct: number | null;
  pnl_atr: number | null;
  opened_at: string;
  closed_at: string | null;
  last_checked_at: string | null;
  version: number | null;
}

interface AutoTrade {
  signal_id: string;
  contract_symbol: string;
  strike: number;
  expiry: string;
  dte: number;
  quantity: number;
  limit_price: number;
  total_cost: number;
  take_profit: number | null;
  stop_loss: number | null;
  order_status: string;
  status: string;
  close_reason: string | null;
  close_price: number | null;
  closed_at: string | null;
  exit_error: string | null;
}

type Tab = 'open' | 'history' | 'shadow' | 'orders' | 'missed';

// ─── HELPERS ───────────────────────────────────────────────────

const fmt = (n: number, d = 2) => n.toFixed(d);
const pct = (n: number) => `${n >= 0 ? '+' : ''}${n.toFixed(2)}%`;

function relDate(iso: string | null): string {
  if (!iso) return '-';
  return new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: '2-digit' });
}

function closeReasonIcon(reason: string | null): string {
  if (reason === 'TARGET_HIT') return '\uD83C\uDFAF'; // target
  if (reason === 'STOP_LOSS') return '\uD83D\uDED1'; // stop
  if (reason === 'TIME_EXIT') return '\u23F0'; // clock
  return '\u2014';
}

// ─── STAT CHIP ─────────────────────────────────────────────────

const StatChip: React.FC<{ label: string; value: string | number; color?: string }> = ({ label, value, color }) => (
  <div className="flex items-center gap-2 px-3 py-2 rounded-xl bg-gray-100 dark:bg-[#111620] border border-gray-200 dark:border-[#1e2430] text-xs font-bold">
    <span className="text-slate-500">{label}</span>
    <span className={`font-black text-sm font-mono ${color || 'text-slate-900 dark:text-white'}`}>{value}</span>
  </div>
);

// ─── PROGRESS BAR ──────────────────────────────────────────────

const ProgressBar: React.FC<{ progress: number }> = ({ progress }) => {
  const clamped = Math.max(-100, Math.min(100, progress));
  const isPositive = clamped >= 0;
  return (
    <div className="relative h-2 rounded-full bg-[#1a1f2e] overflow-hidden">
      {isPositive ? (
        <div
          className="absolute left-0 top-0 h-full rounded-full bg-gradient-to-r from-[#00d97e]/60 to-[#00d97e] transition-all duration-500"
          style={{ width: `${Math.min(clamped, 100)}%` }}
        />
      ) : (
        <div
          className="absolute right-0 top-0 h-full rounded-full bg-gradient-to-l from-[#ff4757]/60 to-[#ff4757] transition-all duration-500"
          style={{ width: `${Math.min(Math.abs(clamped), 100)}%` }}
        />
      )}
    </div>
  );
};

// ─── TIMELINE DOTS ─────────────────────────────────────────────

const TimelineDots: React.FC<{ daysHeld: number; holdDays: number; deadlineDate: string }> = ({ daysHeld, holdDays, deadlineDate }) => {
  const steps = 5;
  const filled = holdDays > 0 ? Math.min(steps, Math.round((daysHeld / holdDays) * steps)) : 0;
  return (
    <div className="flex items-center gap-1.5">
      <span className="text-[10px] text-slate-500 font-bold">Day {daysHeld}/{holdDays}</span>
      <div className="flex gap-1">
        {Array.from({ length: steps }).map((_, i) => (
          <div key={i} className={`w-2 h-2 rounded-full transition-colors ${i < filled ? 'bg-[#00d97e]' : 'bg-[#1e2430]'}`} />
        ))}
      </div>
      <span className="text-[10px] text-slate-600 font-mono">exits {relDate(deadlineDate)}</span>
    </div>
  );
};

// ─── POSITION CARD (OPEN) ──────────────────────────────────────

const PositionCard: React.FC<{ pos: IG3Position; trade?: AutoTrade; onExecute?: (signal: OptionSignal) => void }> = ({ pos, trade, onExecute }) => {
  const isCall = pos.option_type === 'CALL';
  const isLive = pos.mode === 'LIVE';
  const isShadow = pos.mode === 'SHADOW';

  // Check if deadline is today or earlier (ET)
  const nowET = new Date(new Date().toLocaleString('en-US', { timeZone: 'America/New_York' }));
  const todayStr = `${nowET.getFullYear()}-${String(nowET.getMonth() + 1).padStart(2, '0')}-${String(nowET.getDate()).padStart(2, '0')}`;
  const deadlineToday = pos.deadline_date <= todayStr;
  const pnlColor = (pos.progress_pct ?? 0) >= 0 ? 'text-[#00d97e]' : 'text-[#ff4757]';
  const accentColor = isCall ? '#00d97e' : '#ff4757';

  return (
    <div className="relative bg-white dark:bg-[#0d1117] rounded-2xl overflow-hidden border border-gray-200 dark:border-[#1e2430] hover:border-gray-300 dark:hover:border-[#2a3142] transition-all duration-300 shadow-sm dark:shadow-none">
      {/* Accent bar */}
      <div className="absolute left-0 top-0 bottom-0 w-[3px] rounded-l-2xl" style={{ background: accentColor }} />
      <div className="h-px w-full" style={{ background: (pos.progress_pct ?? 0) >= 0 ? 'linear-gradient(90deg,transparent,rgba(0,217,126,0.3),transparent)' : 'linear-gradient(90deg,transparent,rgba(255,71,87,0.2),transparent)' }} />

      <div className="pl-5 pr-4 pt-4 pb-4 space-y-3">
        {/* Row 1: Symbol + badges + current P&L */}
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-[22px] font-black text-slate-900 dark:text-white tracking-tight leading-none">{pos.symbol}</span>
            <span className={`px-2 py-0.5 rounded-md text-[10px] font-black border ${isCall ? 'text-[#00d97e] bg-[#00d97e]/10 border-[#00d97e]/30' : 'text-[#ff4757] bg-[#ff4757]/10 border-[#ff4757]/30'}`}>
              {pos.option_type}
            </span>
            {isLive ? (
              <span className="px-2 py-0.5 rounded-md text-[10px] font-black border text-[#ff4757] bg-[#ff4757]/10 border-[#ff4757]/30">
                LIVE
              </span>
            ) : (
              <span className="px-2 py-0.5 rounded-md text-[10px] font-black border text-slate-400 bg-slate-800/40 border-slate-600/30">
                SHADOW
              </span>
            )}
            <span className="px-2 py-0.5 rounded-md text-[10px] font-bold text-purple-400 bg-purple-900/20 border border-purple-700/30">
              {pos.setup}
            </span>
          </div>
          <div className="flex-shrink-0 text-right">
            <span className={`block text-xl font-black font-mono tabular-nums leading-tight ${pnlColor}`}>
              {pct(pos.progress_pct ?? 0)}
            </span>
            <span className="block text-[9px] text-slate-600 font-mono font-bold mt-0.5">progress</span>
          </div>
        </div>

        {/* Row 2: Price ladder */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-[10px] font-mono">
            <span className="text-[#ff4757] font-bold">SL {fmt(pos.stop_loss)}</span>
            <span className="text-slate-400 font-bold">Entry {fmt(pos.entry_price)}</span>
            <span className="text-white font-black">Now {fmt(pos.current_price)}</span>
            <span className="text-[#00d97e] font-bold">Tgt {fmt(pos.target_price)}</span>
          </div>
          <ProgressBar progress={pos.progress_pct ?? 0} />
        </div>

        {/* Row 3: Timeline */}
        <TimelineDots daysHeld={pos.days_held} holdDays={pos.hold_days} deadlineDate={pos.deadline_date} />

        {/* Row 4: ATR / RS chips */}
        <div className="flex flex-wrap gap-2">
          <span className="px-2 py-0.5 rounded-md text-[10px] font-bold text-cyan-400 bg-cyan-900/20 border border-cyan-700/30">
            ATR {fmt(pos.atr_pct, 1)}%
          </span>
          <span className="px-2 py-0.5 rounded-md text-[10px] font-bold text-blue-400 bg-blue-900/20 border border-blue-700/30">
            RS {fmt(pos.r20_pct, 1)}%
          </span>
          <span className="px-2 py-0.5 rounded-md text-[10px] font-bold text-slate-400 bg-slate-800/40 border border-slate-600/30">
            SPY {fmt(pos.spy_r20_pct, 1)}%
          </span>
          {pos.mfe_atr > 0 && (
            <span className="px-2 py-0.5 rounded-md text-[10px] font-bold text-emerald-400 bg-emerald-900/20 border border-emerald-700/30">
              MFE {fmt(pos.mfe_atr, 1)}R
            </span>
          )}
          {pos.mae_atr < 0 && (
            <span className="px-2 py-0.5 rounded-md text-[10px] font-bold text-red-400 bg-red-900/20 border border-red-700/30">
              MAE {fmt(pos.mae_atr, 1)}R
            </span>
          )}
        </div>

        {/* Row 5: Auto-trade contract line (if exists) */}
        {trade && (
          <div className="bg-[#111620] rounded-xl border border-[#1e2430] px-3 py-2 space-y-1">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-mono font-bold text-slate-200 truncate">
                {trade.contract_symbol} · {trade.quantity}x @ ${fmt(trade.limit_price)} · DTE {trade.dte}
              </span>
              <span className={`px-1.5 py-0.5 rounded text-[9px] font-black uppercase ${
                trade.order_status === 'filled' ? 'text-[#00d97e] bg-[#00d97e]/10' :
                trade.order_status === 'cancelled' || trade.order_status === 'rejected' ? 'text-[#ff4757] bg-[#ff4757]/10' :
                'text-amber-400 bg-amber-900/20'
              }`}>
                {trade.order_status}
              </span>
            </div>
            {trade.exit_error && (
              <p className="text-[10px] text-[#ff4757] font-medium truncate">{trade.exit_error}</p>
            )}
          </div>
        )}

        {/* Row 6: Footer — Buy button + deadline/shadow notice */}
        {onExecute && pos.status === 'OPEN' && (
          <div className="flex items-center justify-between gap-2 pt-1">
            <div className="text-[10px] font-bold">
              {isShadow ? (
                <span className="text-slate-500">Test signal, not traded live</span>
              ) : deadlineToday ? (
                <span className="text-amber-400">Signal ends today</span>
              ) : null}
            </div>
            <button
              onClick={() => onExecute({
                id: pos.id,
                symbol: pos.symbol,
                current_price: pos.current_price ?? pos.entry_price,
                option_type: pos.option_type,
                tier: 'A',
                trading_recommendation: `Swing v3 ${pos.option_type}, setup ${pos.setup}`,
                gates_passed: '-',
                adx_value: 0,
                adx_trend: 'MODERATE',
                fib_target1: pos.target_price,
                fib_target2: 0,
                fib_stop_loss: pos.stop_loss,
                risk_reward_ratio: '-',
                analyzed_at: pos.opened_at || '',
                signal_source: 'iron_gate_swing_v3',
                signal_position_id: pos.id,
                entry_price: pos.entry_price,
                target_price: pos.target_price,
                stop_loss: pos.stop_loss,
                signal_text: `Day ${pos.days_held}/${pos.hold_days}`,
                opened_at: pos.opened_at,
              })}
              className={`px-3 py-1.5 rounded-lg text-[10px] font-bold uppercase tracking-wide transition-all flex items-center gap-1.5 ${
                isCall
                  ? 'bg-[#00d97e]/10 border border-[#00d97e]/30 text-[#00d97e] hover:bg-[#00d97e]/20 hover:border-[#00d97e]/50'
                  : 'bg-[#ff4757]/10 border border-[#ff4757]/30 text-[#ff4757] hover:bg-[#ff4757]/20 hover:border-[#ff4757]/50'
              }`}
            >
              Buy {pos.option_type}
            </button>
          </div>
        )}
      </div>
    </div>
  );
};

// ─── HISTORY TABLE ─────────────────────────────────────────────

const HistoryTable: React.FC<{ rows: IG3Position[]; trades: Map<string, AutoTrade> }> = ({ rows, trades }) => {
  if (rows.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-16 text-center">
        <span className="material-symbols-outlined text-4xl text-slate-700 mb-2">history</span>
        <p className="text-sm text-slate-500">No closed positions yet</p>
      </div>
    );
  }

  return (
    <div className="overflow-x-auto rounded-xl border border-gray-200 dark:border-[#1e2430]">
      <table className="w-full text-left">
        <thead>
          <tr className="bg-gray-50 dark:bg-[#111620] text-[10px] font-black uppercase tracking-widest text-slate-500">
            <th className="px-4 py-3">Symbol</th>
            <th className="px-4 py-3">Side</th>
            <th className="px-4 py-3">Mode</th>
            <th className="px-4 py-3">Entry</th>
            <th className="px-4 py-3">Closed</th>
            <th className="px-4 py-3">Days</th>
            <th className="px-4 py-3 text-center">Exit</th>
            <th className="px-4 py-3 text-right">Stock P&L</th>
            <th className="px-4 py-3 text-right">ATR P&L</th>
            <th className="px-4 py-3 text-right">Option P&L</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-gray-100 dark:divide-[#1e2430]/60">
          {rows.map(r => {
            const trade = trades.get(r.id);
            const isWin = r.status === 'WIN';
            const isLoss = r.status === 'LOSS';
            const pnlC = isWin ? 'text-[#00d97e]' : isLoss ? 'text-[#ff4757]' : 'text-slate-400';
            const isCall = r.option_type === 'CALL';

            // Option P&L: (close_price - limit_price) * quantity * 100
            let optPnl: number | null = null;
            if (trade?.close_price != null && trade.limit_price) {
              optPnl = (trade.close_price - trade.limit_price) * trade.quantity * 100;
            }

            return (
              <tr key={r.id} className="hover:bg-white/[0.02] transition-colors text-xs">
                <td className="px-4 py-3">
                  <span className="font-black text-sm text-slate-900 dark:text-white">{r.symbol}</span>
                </td>
                <td className="px-4 py-3">
                  <span className={`px-1.5 py-0.5 rounded text-[10px] font-black ${isCall ? 'text-[#00d97e] bg-[#00d97e]/10' : 'text-[#ff4757] bg-[#ff4757]/10'}`}>
                    {r.option_type}
                  </span>
                </td>
                <td className="px-4 py-3">
                  <span className={`text-[10px] font-black ${r.mode === 'LIVE' ? 'text-[#ff4757]' : 'text-slate-500'}`}>
                    {r.mode}
                  </span>
                </td>
                <td className="px-4 py-3 text-slate-400 font-mono">{relDate(r.entry_date)}</td>
                <td className="px-4 py-3 text-slate-400 font-mono">{relDate(r.closed_at)}</td>
                <td className="px-4 py-3 text-slate-400 font-mono">{r.days_held}d</td>
                <td className="px-4 py-3 text-center text-base" title={r.close_reason || '-'}>{closeReasonIcon(r.close_reason)}</td>
                <td className={`px-4 py-3 text-right font-mono font-bold ${pnlC}`}>
                  {r.pnl_pct != null ? pct(r.pnl_pct) : '-'}
                </td>
                <td className={`px-4 py-3 text-right font-mono font-bold ${pnlC}`}>
                  {r.pnl_atr != null ? `${r.pnl_atr >= 0 ? '+' : ''}${fmt(r.pnl_atr, 1)}R` : '-'}
                </td>
                <td className="px-4 py-3 text-right font-mono font-bold">
                  {optPnl != null ? (
                    <span className={optPnl >= 0 ? 'text-[#00d97e]' : 'text-[#ff4757]'}>
                      {optPnl >= 0 ? '+' : ''}${fmt(optPnl, 0)}
                    </span>
                  ) : (
                    <span className="text-slate-600">-</span>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
};

// ─── SKELETON ──────────────────────────────────────────────────

const CardSkeleton: React.FC = () => (
  <div className="bg-white dark:bg-[#0d1117] rounded-2xl border border-gray-200 dark:border-[#1e2430] p-5 animate-pulse space-y-3">
    <div className="flex gap-3 items-center">
      <div className="h-6 w-20 bg-slate-800 rounded" />
      <div className="h-5 w-12 bg-slate-800 rounded" />
      <div className="h-5 w-12 bg-slate-800 rounded" />
    </div>
    <div className="h-2 w-full bg-slate-800 rounded" />
    <div className="h-4 w-2/3 bg-slate-800/60 rounded" />
  </div>
);

// ─── MAIN COMPONENT ────────────────────────────────────────────

const IronGateSwingV3: React.FC<{ role?: string; onExecute?: (signal: OptionSignal) => void }> = ({ role, onExecute }) => {
  const [positions, setPositions] = useState<IG3Position[]>([]);
  const [trades, setTrades] = useState<Map<string, AutoTrade>>(new Map());
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>('open');

  // ── Fetch data ──
  const fetchData = useCallback(async () => {
    setError(null);
    try {
      const [posRes, tradeRes] = await Promise.all([
        supabase.from('ig3_positions').select('*'),
        supabase.from('auto_trades').select('*').eq('source', 'iron_gate_swing_v3'),
      ]);

      if (posRes.error) throw posRes.error;

      const rows = (posRes.data || []) as IG3Position[];
      setPositions(rows);

      // Build trade map keyed by signal_id
      const tMap = new Map<string, AutoTrade>();
      if (!tradeRes.error && tradeRes.data) {
        for (const t of tradeRes.data as AutoTrade[]) {
          tMap.set(t.signal_id, t);
        }
      }
      setTrades(tMap);
    } catch (e: any) {
      setError(e.message || 'Failed to load positions');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchData();

    // Realtime subscription
    const channel = supabase
      .channel('ig3_positions_realtime')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'ig3_positions' }, () => {
        fetchData();
      })
      .subscribe();

    return () => { supabase.removeChannel(channel); };
  }, [fetchData]);

  // ── Derived data ──
  const openLive = useMemo(() =>
    positions.filter(p => p.status === 'OPEN' && p.mode === 'LIVE').sort((a, b) => a.deadline_date.localeCompare(b.deadline_date)),
    [positions]
  );
  const openShadow = useMemo(() =>
    positions.filter(p => p.status === 'OPEN' && p.mode === 'SHADOW').sort((a, b) => a.deadline_date.localeCompare(b.deadline_date)),
    [positions]
  );
  const closed = useMemo(() =>
    positions.filter(p => p.status !== 'OPEN').sort((a, b) => (b.closed_at || '').localeCompare(a.closed_at || '')),
    [positions]
  );
  const closedLive = useMemo(() => closed.filter(p => p.mode === 'LIVE'), [closed]);

  // ── Stats ──
  const stats = useMemo(() => {
    const wins = closedLive.filter(p => p.status === 'WIN').length;
    const total = closedLive.length;
    const winRate = total > 0 ? (wins / total) * 100 : 0;
    const avgPnl = total > 0 ? closedLive.reduce((s, p) => s + (p.pnl_pct || 0), 0) / total : 0;
    const avgDays = total > 0 ? Math.round(closedLive.reduce((s, p) => s + p.days_held, 0) / total) : 0;
    return { openLive: openLive.length, openShadow: openShadow.length, winRate, avgPnl, avgDays };
  }, [openLive, openShadow, closedLive]);

  // ── Tab items ──
  const openAll = useMemo(() => [...openLive, ...openShadow], [openLive, openShadow]);

  const TABS: { id: Tab; label: string; count: number }[] = [
    { id: 'open', label: 'Open', count: openLive.length },
    { id: 'history', label: 'History', count: closed.length },
    { id: 'shadow', label: 'Shadow', count: openShadow.length },
    { id: 'orders', label: 'Orders', count: 0 },
    { id: 'missed', label: 'Missed', count: 0 },
  ];

  return (
    <div className="flex-1 overflow-y-auto bg-slate-50 dark:bg-[#080b10] min-h-screen text-slate-900 dark:text-white font-sans">
      <div className="max-w-[1600px] mx-auto p-5 lg:p-7 space-y-5">

        {/* ── HEADER CARD ── */}
        <div className="relative bg-white dark:bg-gradient-to-br dark:from-[#0d1117] dark:to-[#0a0e16] rounded-2xl border border-gray-200 dark:border-[#1e2430] overflow-hidden">
          <div className="absolute inset-0 bg-gradient-to-r from-cyan-900/5 via-transparent to-transparent pointer-events-none" />
          <div className="relative p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="flex items-center gap-4">
              <div className="w-12 h-12 rounded-xl bg-cyan-100 dark:bg-cyan-900/20 border border-cyan-300 dark:border-cyan-700/30 flex items-center justify-center text-2xl shrink-0">
                <span className="material-symbols-outlined text-cyan-500 text-2xl">sprint</span>
              </div>
              <div>
                <div className="flex items-center gap-2.5 flex-wrap">
                  <h1 className="text-xl font-black tracking-tight uppercase text-slate-900 dark:text-white">Iron Gate Swing v3</h1>
                  <span className="flex items-center gap-1 text-[9px] font-bold text-[#00d97e] bg-[#00d97e]/10 border border-[#00d97e]/25 px-2 py-0.5 rounded-full">
                    <span className="w-1.5 h-1.5 rounded-full bg-[#00d97e] animate-pulse" />ACTIVE
                  </span>
                </div>
                <p className="text-slate-500 text-xs font-medium mt-0.5">Daily · 15-30 DTE · PB Swing + RS/RW setups</p>
              </div>
            </div>

            {/* Stats */}
            <div className="flex items-center gap-3 flex-wrap">
              <StatChip label="Live" value={stats.openLive} color="text-[#ff4757]" />
              <StatChip label="Shadow" value={stats.openShadow} />
              <StatChip label="Win Rate" value={`${fmt(stats.winRate, 0)}%`} color={stats.winRate >= 50 ? 'text-[#00d97e]' : 'text-[#ff4757]'} />
              <StatChip label="Avg P&L" value={pct(stats.avgPnl)} color={stats.avgPnl >= 0 ? 'text-[#00d97e]' : 'text-[#ff4757]'} />
              <StatChip label="Avg Days" value={`${stats.avgDays}d`} />
            </div>
          </div>
        </div>

        {/* ── TABS ── */}
        <div className="flex items-center gap-3 flex-wrap">
        <div className="flex bg-gray-100 dark:bg-[#0d1117] rounded-xl border border-gray-200 dark:border-[#1e2430] p-1 gap-1 flex-1">
          {TABS.map(t => (
            <button
              key={t.id}
              onClick={() => setTab(t.id)}
              className={`flex-1 flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg text-xs font-bold uppercase tracking-wider transition-all ${
                tab === t.id
                  ? 'bg-white dark:bg-[#161d27] text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-400 hover:text-slate-700 dark:hover:text-white'
              }`}
            >
              {t.label}
              {t.count > 0 && (
                <span className={`min-w-[20px] h-5 flex items-center justify-center rounded-full text-[10px] font-black px-1.5 ${
                  tab === t.id ? 'bg-[#00d97e]/15 text-[#00d97e]' : 'bg-slate-200 dark:bg-slate-800 text-slate-500'
                }`}>
                  {t.count}
                </span>
              )}
            </button>
          ))}
        </div>
        <BacktestButton system="iron_gate_swing_v3" className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[11px] font-bold uppercase tracking-wider text-slate-400 hover:text-white bg-slate-100 dark:bg-[#111620] border border-gray-200 dark:border-[#1e2430] transition-all cursor-pointer shrink-0" />
        </div>

        {/* ── ERROR ── */}
        {error && (
          <div className="bg-red-500/10 border border-red-500/20 rounded-xl p-4 flex items-center gap-3">
            <span className="material-symbols-outlined text-red-400 text-lg">error</span>
            <p className="text-sm text-red-300 flex-1">{error}</p>
            <button onClick={fetchData} className="text-[10px] font-bold text-red-400 uppercase tracking-wide hover:text-red-300">Retry</button>
          </div>
        )}

        {/* ── LOADING ── */}
        {loading && (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            <CardSkeleton /><CardSkeleton /><CardSkeleton />
          </div>
        )}

        {/* ── OPEN TAB ── */}
        {!loading && tab === 'open' && (
          openLive.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-16 text-center">
              <span className="material-symbols-outlined text-4xl text-slate-700 mb-2">lock_open</span>
              <p className="text-sm text-slate-500">No open LIVE positions</p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
              {openLive.map(p => (
                <PositionCard key={p.id} pos={p} trade={trades.get(p.id)} onExecute={onExecute} />
              ))}
            </div>
          )
        )}

        {/* ── HISTORY TAB ── */}
        {!loading && tab === 'history' && (
          <HistoryTable rows={closed} trades={trades} />
        )}

        {/* ── SHADOW TAB ── */}
        {!loading && tab === 'shadow' && (
          openShadow.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-16 text-center">
              <span className="material-symbols-outlined text-4xl text-slate-700 mb-2">ghost</span>
              <p className="text-sm text-slate-500">No shadow positions</p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
              {openShadow.map(p => (
                <PositionCard key={p.id} pos={p} trade={trades.get(p.id)} onExecute={onExecute} />
              ))}
            </div>
          )
        )}

        {/* ── ORDERS TAB ── */}
        {!loading && tab === 'orders' && (
          <div className="bg-white dark:bg-[#0d1117] rounded-2xl border border-gray-200 dark:border-[#1e2430] p-4">
            <OptionOrdersPanel system="iron_gate_swing_v3" variant="tailwind" />
          </div>
        )}

        {/* ── MISSED TAB ── */}
        {!loading && tab === 'missed' && (
          <div className="bg-white dark:bg-[#0d1117] rounded-2xl border border-gray-200 dark:border-[#1e2430] p-4">
            <MissedTradesPanel system="iron_gate_swing_v3" variant="tailwind" />
          </div>
        )}

      </div>
    </div>
  );
};

export default IronGateSwingV3;
