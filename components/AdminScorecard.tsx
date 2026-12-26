import React, { useState, useEffect, useCallback } from 'react';
import { supabase } from '../services/supabase';

/* ── Types ───────────────────────────────────── */
interface PeriodSlice {
  closed_trades: number | null;
  avg_pct: number | null;
  dollars: number | null;
}

interface Backtest {
  trades: number | null;
  win_pct: number | null;
  avg_pct: number | null;
  verdict: string | null;
  as_of: string | null;
}

interface SystemRow {
  key: string;
  label: string;
  kind: 'account' | 'signals';
  asset: string;
  verdict: 'WORKING' | 'UNPROVEN' | 'LOSING' | 'TOO_EARLY' | 'NO_TRADES';
  closed_trades: number | null;
  win_pct: number | null;
  avg_pct: number | null;
  avg_win_pct: number | null;
  avg_loss_pct: number | null;
  open_trades: number | null;
  open_avg_pct: number | null;
  avg_pct_incl_open: number | null;
  total_dollars: number | null;
  first_trade: string | null;
  last_7d: PeriodSlice;
  last_30d: PeriodSlice;
  backtest: Backtest | null;
}

interface ScorecardData {
  generated_at: string;
  min_trades: number;
  systems: SystemRow[];
}

type Period = '7d' | '30d' | 'all';

/* ── Helpers ─────────────────────────────────── */
const fmt = (v: number | null | undefined, suffix = '%') =>
  v == null ? '\u2013' : `${v >= 0 ? '+' : ''}${v.toFixed(1)}${suffix}`;

const fmtPct = (v: number | null | undefined) =>
  v == null ? '\u2013' : `${v.toFixed(0)}%`;

const fmtInt = (v: number | null | undefined) =>
  v == null ? '\u2013' : String(v);

const fmtDollars = (v: number | null | undefined) => {
  if (v == null) return '\u2013';
  const sign = v >= 0 ? '+' : '-';
  return `${sign}$${Math.abs(v).toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 0 })}`;
};

const VERDICT_STYLE: Record<string, { bg: string; text: string }> = {
  WORKING:   { bg: 'bg-emerald-500/10', text: 'text-emerald-400' },
  UNPROVEN:  { bg: 'bg-amber-500/10',   text: 'text-amber-400' },
  LOSING:    { bg: 'bg-red-500/10',      text: 'text-red-400' },
  TOO_EARLY: { bg: 'bg-slate-500/10',    text: 'text-slate-400' },
  NO_TRADES: { bg: 'bg-slate-500/10',    text: 'text-slate-500' },
};

const PERIOD_LABELS: Record<Period, string> = { '7d': '7 days', '30d': '30 days', 'all': 'All time' };

function timeAgoShort(dateStr: string): string {
  const ms = Date.now() - new Date(dateStr).getTime();
  const mins = Math.floor(ms / 60_000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  return `${Math.floor(hrs / 24)}d ago`;
}

function getSlice(s: SystemRow, period: Period) {
  if (period === '7d') return s.last_7d;
  if (period === '30d') return s.last_30d;
  return { closed_trades: s.closed_trades, avg_pct: s.avg_pct, dollars: s.total_dollars };
}

/* ── Verdict Badge ───────────────────────────── */
const VerdictBadge: React.FC<{ verdict: string; minTrades: number }> = ({ verdict, minTrades }) => {
  const style = VERDICT_STYLE[verdict] ?? VERDICT_STYLE.NO_TRADES;
  const label = verdict.replace(/_/g, ' ');
  return (
    <span
      className={`inline-block px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wide ${style.bg} ${style.text}`}
      title={verdict === 'TOO_EARLY' ? `Needs ${minTrades} closed trades` : undefined}
    >
      {label}
    </span>
  );
};

/* ── Mobile Card ─────────────────────────────── */
const SystemCard: React.FC<{ s: SystemRow; period: Period; minTrades: number; showDollars: boolean }> = ({ s, period, minTrades, showDollars }) => {
  const slice = getSlice(s, period);
  return (
    <div className="bg-white/[0.02] border border-white/5 rounded-xl p-4 space-y-3">
      <div className="flex items-center justify-between gap-2">
        <div>
          <div className="text-sm font-bold text-white">{s.label}</div>
          <div className="text-[10px] text-slate-500 mt-0.5">{s.asset}</div>
        </div>
        <VerdictBadge verdict={s.verdict} minTrades={minTrades} />
      </div>
      <div className="grid grid-cols-3 gap-3 text-center">
        <Stat label={`Trades (${PERIOD_LABELS[period]})`} value={fmtInt(slice.closed_trades)} />
        <Stat label={`Avg (${PERIOD_LABELS[period]})`} value={fmt(slice.avg_pct)} color={slice.avg_pct} />
        {showDollars
          ? <Stat label={`P&L (${PERIOD_LABELS[period]})`} value={fmtDollars(slice.dollars)} color={slice.dollars} />
          : <Stat label="Win rate (all)" value={fmtPct(s.win_pct)} />
        }
      </div>
      <div className="grid grid-cols-3 gap-3 text-center">
        <Stat label="Avg win (all)" value={fmt(s.avg_win_pct)} color={s.avg_win_pct} />
        <Stat label="Avg loss (all)" value={fmt(s.avg_loss_pct)} color={s.avg_loss_pct} />
        {!showDollars && <Stat label={`P&L (${PERIOD_LABELS[period]})`} value={fmtDollars(slice.dollars)} color={slice.dollars} />}
        {showDollars && <Stat label="Win rate (all)" value={fmtPct(s.win_pct)} />}
      </div>
      <div className="grid grid-cols-2 gap-3 text-center border-t border-white/5 pt-3">
        <Stat label="Open" value={s.open_trades == null ? '\u2013' : `${s.open_trades} (${fmt(s.open_avg_pct)})`} color={s.open_avg_pct} />
        <Stat label="Backtest" value={s.backtest ? `${fmt(s.backtest.avg_pct)} / ${fmtInt(s.backtest.trades)}t` : '\u2013'} color={s.backtest?.avg_pct} />
      </div>
    </div>
  );
};

const Stat: React.FC<{ label: string; value: string; color?: number | null }> = ({ label, value, color }) => (
  <div>
    <div className={`text-xs font-bold ${color == null ? 'text-slate-400' : color > 0 ? 'text-emerald-400' : color < 0 ? 'text-red-400' : 'text-slate-300'}`}>
      {value}
    </div>
    <div className="text-[9px] text-slate-600 mt-0.5">{label}</div>
  </div>
);

/* ══════════════════════════════════════════════════
   AdminScorecard
   ══════════════════════════════════════════════════ */
const AdminScorecard: React.FC = () => {
  const [data, setData] = useState<ScorecardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [period, setPeriod] = useState<Period>('30d');

  const fetch_ = useCallback(async () => {
    setLoading(true);
    setError('');
    const { data: d, error: e } = await supabase.rpc('admin_system_scorecard');
    if (e) {
      setError(e.message);
    } else {
      setData(d as unknown as ScorecardData);
    }
    setLoading(false);
  }, []);

  useEffect(() => { fetch_(); }, [fetch_]);

  if (loading) {
    return (
      <div className="flex justify-center py-20">
        <span className="material-symbols-outlined animate-spin text-4xl text-rh-green">sync</span>
      </div>
    );
  }

  if (error) {
    return (
      <div className="text-center py-16 space-y-3">
        <span className="material-symbols-outlined text-4xl text-red-400">error</span>
        <p className="text-sm text-red-400">{error}</p>
        <button onClick={fetch_} className="text-xs text-slate-400 hover:text-white underline">Retry</button>
      </div>
    );
  }

  if (!data) return null;

  const accountSystems = data.systems.filter(s => s.kind === 'account');
  const signalSystems = data.systems.filter(s => s.kind === 'signals');

  return (
    <div className="space-y-6">
      {/* Header row */}
      <div className="flex items-center justify-between flex-wrap gap-3">
        {/* Period toggle */}
        <div className="flex items-center gap-1 bg-white/5 rounded-xl p-1">
          {(['7d', '30d', 'all'] as Period[]).map(p => (
            <button
              key={p}
              onClick={() => setPeriod(p)}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition-all ${
                period === p
                  ? 'bg-rh-green text-black'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              {PERIOD_LABELS[p]}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-3">
          <span className="text-[10px] text-slate-500">
            Updated {timeAgoShort(data.generated_at)}
          </span>
          <button
            onClick={fetch_}
            className="flex items-center gap-1.5 bg-white/5 hover:bg-white/10 border border-white/10 text-white font-bold py-1.5 px-3 rounded-lg text-xs transition-all"
          >
            <span className="material-symbols-outlined text-sm">refresh</span>
            Refresh
          </button>
        </div>
      </div>

      <p className="text-[10px] text-slate-500">
        Trades, average, and P&L change with the period toggle. Win rate, avg win, avg loss, and verdict are always all-time.
      </p>

      {/* My account section */}
      {accountSystems.length > 0 && (
        <Section title="My account" systems={accountSystems} period={period} minTrades={data.min_trades} showDollars />
      )}

      {/* Signals section */}
      {signalSystems.length > 0 && (
        <Section
          title="Signals"
          subtitle="Stock price moves, not option profits"
          systems={signalSystems}
          period={period}
          minTrades={data.min_trades}
          showDollars={false}
        />
      )}
    </div>
  );
};

/* ── Section (table on desktop, cards on mobile) ─ */
const Section: React.FC<{
  title: string;
  subtitle?: string;
  systems: SystemRow[];
  period: Period;
  minTrades: number;
  showDollars: boolean;
}> = ({ title, subtitle, systems, period, minTrades, showDollars }) => (
  <div className="bg-white dark:bg-[#1e2124] rounded-2xl border border-white/5 shadow-lg overflow-hidden">
    <div className="p-4 px-5 border-b border-white/5 flex items-baseline gap-3">
      <h2 className="text-sm font-black text-white">{title}</h2>
      {subtitle && <span className="text-[10px] text-slate-500 italic">{subtitle}</span>}
    </div>

    {/* Desktop table */}
    <div className="hidden md:block overflow-x-auto">
      <table className="w-full text-left border-collapse">
        <thead>
          <tr className="bg-white/[0.03] border-b border-white/5 text-[10px] uppercase tracking-widest font-bold text-slate-500">
            <th className="p-3 pl-5">System</th>
            <th className="p-3">Verdict</th>
            <th className="p-3 text-right">Trades</th>
            <th className="p-3 text-right">Average</th>
            {showDollars && <th className="p-3 text-right">P&L</th>}
            <th className="p-3 text-right">Win rate</th>
            <th className="p-3 text-right">Avg win / loss</th>
            <th className="p-3 text-right">Open</th>
            <th className="p-3 text-right pr-5">Backtest</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-white/5">
          {systems.map(s => {
            const slice = getSlice(s, period);
            return (
              <tr key={s.key} className="hover:bg-white/[0.02] transition-colors">
                <td className="p-3 pl-5">
                  <div className="text-xs font-bold text-white">{s.label}</div>
                  <div className="text-[10px] text-slate-500">{s.asset}</div>
                </td>
                <td className="p-3">
                  <VerdictBadge verdict={s.verdict} minTrades={minTrades} />
                </td>
                <td className="p-3 text-right text-xs font-mono text-slate-300">
                  {fmtInt(slice.closed_trades)}
                </td>
                <td className={`p-3 text-right text-xs font-mono ${slice.avg_pct == null ? 'text-slate-500' : slice.avg_pct > 0 ? 'text-emerald-400' : slice.avg_pct < 0 ? 'text-red-400' : 'text-slate-300'}`}>
                  {fmt(slice.avg_pct)}
                </td>
                {showDollars && (
                  <td className={`p-3 text-right text-xs font-mono ${slice.dollars == null ? 'text-slate-500' : slice.dollars > 0 ? 'text-emerald-400' : slice.dollars < 0 ? 'text-red-400' : 'text-slate-300'}`}>
                    {fmtDollars(slice.dollars)}
                  </td>
                )}
                <td className="p-3 text-right text-xs font-mono text-slate-300">
                  {fmtPct(s.win_pct)}
                </td>
                <td className="p-3 text-right text-xs font-mono">
                  <span className={s.avg_win_pct != null && s.avg_win_pct > 0 ? 'text-emerald-400' : 'text-slate-500'}>{fmt(s.avg_win_pct)}</span>
                  <span className="text-slate-600 mx-1">/</span>
                  <span className={s.avg_loss_pct != null && s.avg_loss_pct < 0 ? 'text-red-400' : 'text-slate-500'}>{fmt(s.avg_loss_pct)}</span>
                </td>
                <td className="p-3 text-right text-xs font-mono">
                  {s.open_trades == null ? (
                    <span className="text-slate-500">{'\u2013'}</span>
                  ) : (
                    <>
                      <span className="text-slate-300">{s.open_trades}</span>
                      <span className={`ml-1 ${s.open_avg_pct == null ? 'text-slate-500' : s.open_avg_pct > 0 ? 'text-emerald-400' : s.open_avg_pct < 0 ? 'text-red-400' : 'text-slate-400'}`}>
                        ({fmt(s.open_avg_pct)})
                      </span>
                    </>
                  )}
                </td>
                <td className="p-3 text-right text-xs font-mono pr-5">
                  {s.backtest ? (
                    <>
                      <span className={s.backtest.avg_pct != null && s.backtest.avg_pct > 0 ? 'text-emerald-400' : s.backtest.avg_pct != null && s.backtest.avg_pct < 0 ? 'text-red-400' : 'text-slate-400'}>
                        {fmt(s.backtest.avg_pct)}
                      </span>
                      <span className="text-slate-600 ml-1">/ {fmtInt(s.backtest.trades)}t</span>
                    </>
                  ) : (
                    <span className="text-slate-500">{'\u2013'}</span>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>

    {/* Mobile cards */}
    <div className="md:hidden p-4 space-y-3">
      {systems.map(s => (
        <SystemCard key={s.key} s={s} period={period} minTrades={minTrades} showDollars={showDollars} />
      ))}
    </div>
  </div>
);

export default AdminScorecard;
