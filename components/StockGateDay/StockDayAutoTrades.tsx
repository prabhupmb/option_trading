import React, { useState, useMemo, useCallback } from 'react';
import { C } from '../IronGateDay/constants';
import {
  useStockDayAutoTrades,
  type AutoTradeRange, type AutoTradeMode,
  type Performance, type Trade, type Decision, type FilteredSkip, type AutoTradeSettings,
} from './useStockDayAutoTrades';

/* ═══════════════════════════════════════════════════════════
   Constants & Helpers
   ═══════════════════════════════════════════════════════════ */
type SubTab = 'overview' | 'trades' | 'decisions' | 'filtered' | 'settings';
type DecisionFilter = 'ALL' | 'PLACED' | 'DRY_RUN' | 'SKIPPED' | 'REJECTED_RR' | 'ORDER_FAILED';

const SKIP_LABELS: Record<string, string> = {
  signal_too_old: 'Signal too old',
  signal_t1_already_hit: 'Target 1 already hit',
  st_5m_against_direction: 'SuperTrend against (5m)',
  st_15m_against_direction: 'SuperTrend against (15m)',
  st_1h_against_direction: 'SuperTrend against (1h)',
  st_1m_against_direction: 'SuperTrend against (1m)',
  vwap_1m_bearish_confluence: 'VWAP + 1m against trade',
  vwap_1m_bullish_confluence: 'VWAP + 1m against trade',
  extended_from_5m_st: 'Too extended, waiting for pullback',
  move_largely_done: 'Move already done',
  rr_below_min: 'Reward:risk too low',
  no_valid_5m_st_stop: 'No valid stop level',
  not_shortable_or_htb: 'Not shortable',
  shorts_not_allowed_for_account: "Account can't short",
  daily_limit_reached: 'Daily trade limit reached',
  daily_loss_limit: 'Daily loss limit hit',
  pdt_limit_reached: 'PDT limit',
  order_rejected_pdt: 'PDT limit',
  order_rejected: 'Broker rejected order',
  no_enabled_day_users: 'No users enabled',
  already_open_or_traded_today: 'Already traded / open',
  eod_flatten_failed: 'End-of-day close FAILED',
};

function getSkipLabel(code: string): string {
  if (SKIP_LABELS[code]) return SKIP_LABELS[code];
  if (code.startsWith('regime_') && code.endsWith('_no_long')) return 'Blocked by market regime';
  if (code.startsWith('regime_') && code.endsWith('_no_short')) return 'Blocked by market regime';
  return code;
}

/* Format helpers */
const fmt$ = (n: number | null | undefined) => n == null ? '—' : `$${n.toFixed(2)}`;
const fmtR = (n: number | null | undefined) => n == null ? '—' : `${n >= 0 ? '+' : ''}${n.toFixed(1)}R`;
const fmtPct = (n: number | null | undefined) => n == null ? '—' : `${n.toFixed(2)}%`;
const fmtPrice = (n: number | null | undefined) => {
  if (n == null) return '—';
  return n < 1 ? `$${n.toFixed(4)}` : `$${n.toFixed(2)}`;
};
const fmtET = (iso: string | null | undefined, timeOnly = false): string => {
  if (!iso) return '—';
  const d = new Date(iso);
  if (isNaN(d.getTime())) return '—';
  if (timeOnly) return d.toLocaleString('en-US', { timeZone: 'America/New_York', hour: 'numeric', minute: '2-digit', hour12: true }) + ' ET';
  return d.toLocaleString('en-US', { timeZone: 'America/New_York', month: 'numeric', day: 'numeric', hour: 'numeric', minute: '2-digit', hour12: true }) + ' ET';
};
const fmtMins = (m: number | null | undefined) => {
  if (m == null) return '—';
  if (m < 60) return `${Math.round(m)}m`;
  return `${Math.floor(m / 60)}h ${Math.round(m % 60)}m`;
};

/* Derive display state for a trade */
type TradeDisplayState = 'FAILED' | 'PENDING' | 'UNFILLED' | 'OPEN' | 'WIN' | 'LOSS' | 'MANUAL_CLOSE';
function deriveState(t: Trade): TradeDisplayState {
  if (t.order_status === 'error' || t.order_status === 'pdt_blocked') return 'FAILED';
  if (t.status == null && t.close_reason == null) return 'PENDING';
  if (t.close_reason === 'UNFILLED') return 'UNFILLED';
  if (t.status === 'OPEN') return 'OPEN';
  if (t.status === 'WIN') return 'WIN';
  if (t.status === 'LOSS') return 'LOSS';
  if (t.status === 'MANUAL_CLOSE') return 'MANUAL_CLOSE';
  return 'PENDING';
}

const STATE_STYLES: Record<TradeDisplayState, { bg: string; text: string; label: string; pulse?: boolean }> = {
  FAILED:       { bg: 'rgba(239,68,68,0.15)', text: '#EF4444', label: 'FAILED' },
  PENDING:      { bg: 'rgba(245,158,11,0.15)', text: '#F59E0B', label: 'PENDING' },
  UNFILLED:     { bg: 'rgba(107,114,128,0.15)', text: '#6B7280', label: 'UNFILLED' },
  OPEN:         { bg: 'rgba(59,130,246,0.15)', text: '#3B82F6', label: 'OPEN', pulse: true },
  WIN:          { bg: 'rgba(34,197,94,0.15)', text: '#22C55E', label: 'WIN' },
  LOSS:         { bg: 'rgba(239,68,68,0.15)', text: '#EF4444', label: 'LOSS' },
  MANUAL_CLOSE: { bg: 'rgba(245,158,11,0.15)', text: '#F59E0B', label: 'MANUAL' },
};

const DECISION_COLORS: Record<string, { bg: string; text: string }> = {
  PLACED:      { bg: 'rgba(34,197,94,0.15)', text: '#22C55E' },
  DRY_RUN:     { bg: 'rgba(59,130,246,0.15)', text: '#3B82F6' },
  SKIPPED:     { bg: 'rgba(107,114,128,0.15)', text: '#6B7280' },
  REJECTED_RR: { bg: 'rgba(245,158,11,0.15)', text: '#F59E0B' },
  ORDER_FAILED:{ bg: 'rgba(239,68,68,0.15)', text: '#EF4444' },
};

const REGIME_COLORS: Record<string, string> = {
  BULLISH: '#22C55E', BEARISH: '#EF4444', NEUTRAL: '#6B7280', VOLATILE: '#F59E0B',
};

function parseRunId(detail: string): string {
  return detail.match(/run=(\S+)/)?.[1] || 'unknown';
}
function parseRunDetail(detail: string): string {
  return detail.replace(/^\[stock_gate_day_v2\]\s*run=\S+\s*/, '').trim();
}
function parseSkipCode(reason: string): string {
  return reason.split(':')[0].trim();
}

/** Safely convert any value to a renderable string (guards against JSONB objects) */
function safeStr(v: unknown): string {
  if (v == null) return '';
  if (typeof v === 'string') return v;
  if (typeof v === 'number' || typeof v === 'boolean') return String(v);
  try { return JSON.stringify(v); } catch { return String(v); }
}

/* ── Shared style objects ──────────────────────────────────── */
const card = { background: C.cardBg, border: `1px solid ${C.cardBorder}`, borderRadius: 12, padding: 16 } as const;
const mono = { fontFamily: 'JetBrains Mono, monospace' } as const;
const pill = (bg: string, color: string) => ({
  display: 'inline-flex', alignItems: 'center', gap: 4,
  padding: '2px 8px', borderRadius: 20,
  fontSize: 10, fontWeight: 700 as const, textTransform: 'uppercase' as const,
  letterSpacing: '0.04em',
  background: bg, color,
});

/* ═══════════════════════════════════════════════════════════
   Sub-components
   ═══════════════════════════════════════════════════════════ */

/* ── SL–Entry–TP price bar ─────────────────────────────── */
const PriceBar: React.FC<{ sl: number; entry: number; tp: number; exit?: number | null }> = ({ sl, entry, tp, exit }) => {
  const lo = Math.min(sl, entry, tp, exit ?? Infinity);
  const hi = Math.max(sl, entry, tp, exit ?? -Infinity);
  const range = hi - lo || 1;
  const pct = (v: number) => ((v - lo) / range) * 100;
  return (
    <div style={{ position: 'relative', height: 6, background: C.innerRowBg, borderRadius: 3, margin: '6px 0' }}>
      <div style={{ position: 'absolute', left: `${pct(Math.min(sl, tp))}%`, width: `${Math.abs(pct(tp) - pct(sl))}%`, height: '100%', background: 'rgba(59,130,246,0.15)', borderRadius: 3 }} />
      <div style={{ position: 'absolute', left: `${pct(sl)}%`, top: -2, width: 2, height: 10, background: C.accentRed, borderRadius: 1 }} title={`SL ${fmtPrice(sl)}`} />
      <div style={{ position: 'absolute', left: `${pct(entry)}%`, top: -3, width: 3, height: 12, background: C.blue, borderRadius: 1 }} title={`Entry ${fmtPrice(entry)}`} />
      <div style={{ position: 'absolute', left: `${pct(tp)}%`, top: -2, width: 2, height: 10, background: C.accentGreen, borderRadius: 1 }} title={`TP ${fmtPrice(tp)}`} />
      {exit != null && (
        <div style={{ position: 'absolute', left: `${pct(exit)}%`, top: -4, width: 8, height: 8, background: exit >= entry ? C.accentGreen : C.accentRed, borderRadius: '50%', border: `2px solid ${C.cardBg}`, transform: 'translateX(-3px)' }} title={`Exit ${fmtPrice(exit)}`} />
      )}
    </div>
  );
};

/* ── Equity curve (SVG) ──────────────────────────────────── */
const EquityCurve: React.FC<{ trades: Trade[] }> = ({ trades }) => {
  const closed = useMemo(() =>
    trades
      .filter(t => t.exited_at && (t.status === 'WIN' || t.status === 'LOSS' || t.status === 'MANUAL_CLOSE'))
      .sort((a, b) => (a.exited_at || '').localeCompare(b.exited_at || '')),
    [trades]);

  if (closed.length < 2) return <div style={{ ...card, textAlign: 'center', color: C.textMuted, fontSize: 12, padding: 24 }}>Not enough closed trades for equity curve</div>;

  let cum = 0;
  const pts = closed.map(t => { cum += t.pnl_dollars || 0; return cum; });
  const mn = Math.min(0, ...pts), mx = Math.max(0, ...pts);
  const rng = mx - mn || 1;
  const W = 400, H = 100;
  const pathD = pts.map((v, i) => `${i === 0 ? 'M' : 'L'}${(i / (pts.length - 1)) * W},${H - ((v - mn) / rng) * (H - 8) - 4}`).join(' ');
  const last = pts[pts.length - 1];
  const color = last >= 0 ? C.accentGreen : C.accentRed;

  return (
    <div style={card}>
      <div style={{ fontSize: 10, fontWeight: 700, color: C.textMuted, textTransform: 'uppercase', letterSpacing: '0.08em', marginBottom: 8 }}>Equity Curve</div>
      <svg viewBox={`0 0 ${W} ${H}`} width="100%" height={100} preserveAspectRatio="none">
        <defs>
          <linearGradient id="eqGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={color} stopOpacity={0.25} />
            <stop offset="100%" stopColor={color} stopOpacity={0} />
          </linearGradient>
        </defs>
        {mn < 0 && mx > 0 && <line x1={0} y1={H - ((0 - mn) / rng) * (H - 8) - 4} x2={W} y2={H - ((0 - mn) / rng) * (H - 8) - 4} stroke={C.cardBorder} strokeWidth={1} strokeDasharray="4,4" />}
        <path d={`${pathD} L${W},${H} L0,${H} Z`} fill="url(#eqGrad)" />
        <path d={pathD} fill="none" stroke={color} strokeWidth={2} />
      </svg>
      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 10, color: C.textMuted, ...mono }}>
        <span>{fmtET(closed[0].exited_at, true)}</span>
        <span style={{ color, fontWeight: 700 }}>{fmt$(last)}</span>
        <span>{fmtET(closed[closed.length - 1].exited_at, true)}</span>
      </div>
    </div>
  );
};

/* ── R-multiple histogram ──────────────────────────────── */
const RHistogram: React.FC<{ trades: Trade[] }> = ({ trades }) => {
  const buckets = useMemo(() => {
    const b = [
      { label: '\u2264 -1R', count: 0, color: '#EF4444' },
      { label: '-1..0R', count: 0, color: '#F97316' },
      { label: '0..1R', count: 0, color: '#22C55E' },
      { label: '1..2R', count: 0, color: '#16A34A' },
      { label: '\u2265 2R', count: 0, color: '#059669' },
    ];
    trades.filter(t => t.r_multiple != null && (t.status === 'WIN' || t.status === 'LOSS')).forEach(t => {
      const r = t.r_multiple!;
      if (r <= -1) b[0].count++;
      else if (r <= 0) b[1].count++;
      else if (r <= 1) b[2].count++;
      else if (r <= 2) b[3].count++;
      else b[4].count++;
    });
    return b;
  }, [trades]);
  const mx = Math.max(1, ...buckets.map(b => b.count));

  return (
    <div style={card}>
      <div style={{ fontSize: 10, fontWeight: 700, color: C.textMuted, textTransform: 'uppercase', letterSpacing: '0.08em', marginBottom: 8 }}>R-Multiple Distribution</div>
      <div style={{ display: 'flex', gap: 4, alignItems: 'flex-end', height: 72 }}>
        {buckets.map(b => (
          <div key={b.label} style={{ flex: 1, textAlign: 'center' }}>
            <div style={{ height: 48, display: 'flex', alignItems: 'flex-end', justifyContent: 'center' }}>
              <div style={{ width: '65%', height: `${(b.count / mx) * 100}%`, background: b.color, borderRadius: '3px 3px 0 0', minHeight: b.count > 0 ? 4 : 0, transition: 'height 0.3s' }} />
            </div>
            <div style={{ fontSize: 8, color: C.textMuted, marginTop: 4 }}>{b.label}</div>
            <div style={{ fontSize: 10, fontWeight: 700, color: C.textPrimary, ...mono }}>{b.count}</div>
          </div>
        ))}
      </div>
    </div>
  );
};

/* ── Stat tile ─────────────────────────────────────────── */
const Tile: React.FC<{ label: string; value: string; color?: string; sub?: string }> = ({ label, value, color, sub }) => (
  <div style={{ ...card, flex: '1 1 140px', minWidth: 120 }}>
    <div style={{ fontSize: 9, fontWeight: 700, color: C.textMuted, textTransform: 'uppercase', letterSpacing: '0.1em', marginBottom: 6 }}>{label}</div>
    <div style={{ fontSize: 20, fontWeight: 900, color: color || C.textPrimary, ...mono, lineHeight: 1 }}>{value}</div>
    {sub && <div style={{ fontSize: 10, color: C.textMuted, marginTop: 4, ...mono }}>{sub}</div>}
  </div>
);

/* ── Exit mix bar ──────────────────────────────────────── */
const ExitMixBar: React.FC<{ tp: number; sl: number; eod: number }> = ({ tp, sl, eod }) => {
  const total = tp + sl + eod || 1;
  return (
    <div style={card}>
      <div style={{ fontSize: 10, fontWeight: 700, color: C.textMuted, textTransform: 'uppercase', letterSpacing: '0.08em', marginBottom: 8 }}>Exit Mix</div>
      <div style={{ display: 'flex', borderRadius: 6, overflow: 'hidden', height: 16 }}>
        {tp > 0 && <div style={{ flex: tp, background: C.accentGreen, transition: 'flex 0.3s' }} title={`TP: ${tp}`} />}
        {sl > 0 && <div style={{ flex: sl, background: C.accentRed, transition: 'flex 0.3s' }} title={`SL: ${sl}`} />}
        {eod > 0 && <div style={{ flex: eod, background: C.accentYellow, transition: 'flex 0.3s' }} title={`EOD: ${eod}`} />}
      </div>
      <div style={{ display: 'flex', gap: 16, marginTop: 8, fontSize: 10, fontWeight: 700, ...mono }}>
        <span style={{ color: C.accentGreen }}>TP {tp} ({((tp / total) * 100).toFixed(0)}%)</span>
        <span style={{ color: C.accentRed }}>SL {sl} ({((sl / total) * 100).toFixed(0)}%)</span>
        <span style={{ color: C.accentYellow }}>EOD {eod} ({((eod / total) * 100).toFixed(0)}%)</span>
      </div>
    </div>
  );
};

/* ── Go-live readiness card ──────────────────────────────── */
const GoLiveCard: React.FC<{ perf: Performance | null }> = ({ perf }) => {
  if (!perf) return null;
  const checks = [
    { label: 'Closed trades \u2265 30', pass: perf.closed_trades >= 30, value: `${perf.closed_trades}` },
    { label: 'Expectancy R > 0.2', pass: perf.expectancy_r > 0.2, value: fmtR(perf.expectancy_r) },
    { label: 'Profit factor > 1.3', pass: (perf.profit_factor || 0) > 1.3, value: perf.profit_factor?.toFixed(2) || '—' },
  ];
  const allPass = checks.every(c => c.pass);

  return (
    <div style={{ ...card, borderColor: allPass ? 'rgba(34,197,94,0.4)' : 'rgba(245,158,11,0.4)' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 10 }}>
        <div style={{ width: 10, height: 10, borderRadius: '50%', background: allPass ? C.accentGreen : '#F59E0B' }} />
        <span style={{ fontSize: 11, fontWeight: 700, color: allPass ? C.accentGreen : '#F59E0B', textTransform: 'uppercase', letterSpacing: '0.08em' }}>
          {allPass ? 'Ready to go live' : 'Not yet ready for live'}
        </span>
      </div>
      {checks.map(c => (
        <div key={c.label} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '4px 0', fontSize: 11 }}>
          <span style={{ color: c.pass ? C.accentGreen : C.accentRed, fontSize: 14 }}>{c.pass ? '\u2713' : '\u2717'}</span>
          <span style={{ color: C.textSecondary, flex: 1 }}>{c.label}</span>
          <span style={{ color: C.textPrimary, fontWeight: 700, ...mono }}>{c.value}</span>
        </div>
      ))}
    </div>
  );
};

/* ═══════════════════════════════════════════════════════════
   Trade Detail Drawer
   ═══════════════════════════════════════════════════════════ */
const TradeDrawer: React.FC<{ trade: Trade; decision?: Decision; onClose: () => void }> = ({ trade, decision, onClose }) => {
  const st = deriveState(trade);
  const ss = STATE_STYLES[st];
  const entry = trade.filled_avg_price ?? trade.planned_entry;

  const Row = ({ label, value, color }: { label: string; value: string; color?: string }) => (
    <div style={{ display: 'flex', justifyContent: 'space-between', padding: '6px 0', borderBottom: `1px solid ${C.cardBorder}` }}>
      <span style={{ fontSize: 11, color: C.textMuted }}>{label}</span>
      <span style={{ fontSize: 11, fontWeight: 700, color: color || C.textPrimary, ...mono }}>{value}</span>
    </div>
  );

  return (
    <div style={{ position: 'fixed', inset: 0, zIndex: 100, display: 'flex', justifyContent: 'flex-end' }} onClick={onClose}>
      <div style={{ position: 'absolute', inset: 0, background: 'rgba(0,0,0,0.5)', backdropFilter: 'blur(4px)' }} />
      <div
        style={{ position: 'relative', width: 420, maxWidth: '90vw', height: '100%', background: C.pageBg, borderLeft: `1px solid ${C.cardBorder}`, overflowY: 'auto', padding: 20, animation: 'igd-toast-in 0.2s ease' }}
        onClick={e => e.stopPropagation()}
      >
        {/* Header */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <span style={{ fontSize: 18, fontWeight: 900, color: C.textPrimary }}>{trade.symbol}</span>
            <span style={pill(trade.trade_side === 'LONG' ? 'rgba(34,197,94,0.15)' : 'rgba(239,68,68,0.15)', trade.trade_side === 'LONG' ? C.accentGreen : C.accentRed)}>
              {trade.trade_side}
            </span>
            <span style={pill(ss.bg, ss.text)}>{ss.label}</span>
          </div>
          <button onClick={onClose} style={{ background: 'none', border: 'none', cursor: 'pointer', color: C.textMuted, fontSize: 20, padding: 4 }}>&times;</button>
        </div>

        {/* Price bar */}
        <PriceBar sl={trade.bracket_sl} entry={entry} tp={trade.bracket_tp} exit={trade.exit_price} />
        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 9, color: C.textMuted, ...mono, marginBottom: 16 }}>
          <span style={{ color: C.accentRed }}>SL {fmtPrice(trade.bracket_sl)}</span>
          <span style={{ color: C.blue }}>Entry {fmtPrice(entry)}</span>
          <span style={{ color: C.accentGreen }}>TP {fmtPrice(trade.bracket_tp)}</span>
        </div>

        {/* Key metrics */}
        <div style={{ ...card, marginBottom: 12 }}>
          <Row label="R-Multiple" value={fmtR(trade.r_multiple)} color={trade.r_multiple != null ? (trade.r_multiple >= 0 ? C.accentGreen : C.accentRed) : undefined} />
          <Row label="P&L $" value={fmt$(trade.pnl_dollars)} color={trade.pnl_dollars != null ? (trade.pnl_dollars >= 0 ? C.accentGreen : C.accentRed) : undefined} />
          <Row label="P&L %" value={fmtPct(trade.pnl_pct)} color={trade.pnl_pct != null ? (trade.pnl_pct >= 0 ? C.accentGreen : C.accentRed) : undefined} />
          <Row label="Hold Time" value={fmtMins(trade.hold_minutes)} />
          <Row label="Close Reason" value={trade.close_reason || '—'} />
          <Row label="Regime" value={safeStr(trade.regime) || '—'} color={REGIME_COLORS[safeStr(trade.regime)] || C.textPrimary} />
        </div>

        {/* Order details */}
        <div style={{ ...card, marginBottom: 12 }}>
          <div style={{ fontSize: 10, fontWeight: 700, color: C.textMuted, textTransform: 'uppercase', letterSpacing: '0.08em', marginBottom: 8 }}>Order Details</div>
          <Row label="Order Type" value={trade.order_type || '—'} />
          <Row label="Order Status" value={trade.order_status || '—'} />
          <Row label="Quantity" value={String(trade.quantity)} />
          <Row label="Planned Entry" value={fmtPrice(trade.planned_entry)} />
          <Row label="Filled Price" value={fmtPrice(trade.filled_avg_price)} />
          <Row label="Exit Price" value={fmtPrice(trade.exit_price)} />
          <Row label="Risk $" value={fmt$(trade.actual_risk_dollars)} />
          <Row label="Reward:Risk" value={trade.reward_risk_r?.toFixed(2) || '—'} />
          <Row label="Tier" value={trade.signal_tier || '—'} />
          <Row label="Gate Score" value={String(trade.gate_score)} />
          <Row label="TP Source" value={trade.tp_source || '—'} />
          <Row label="Filled At" value={fmtET(trade.filled_at)} />
          <Row label="Exited At" value={fmtET(trade.exited_at)} />
          <Row label="Run ID" value={trade.run_id?.slice(-8) || '—'} />
        </div>

        {/* Error message */}
        {trade.error_message && (
          <div style={{ ...card, marginBottom: 12, borderColor: 'rgba(239,68,68,0.3)', background: 'rgba(239,68,68,0.05)' }}>
            <div style={{ fontSize: 10, fontWeight: 700, color: C.accentRed, textTransform: 'uppercase', marginBottom: 4 }}>Error</div>
            <div style={{ fontSize: 11, color: '#FCA5A5', ...mono, wordBreak: 'break-word' }}>{trade.error_message}</div>
          </div>
        )}

        {/* Matching decision */}
        {decision && (
          <div style={{ ...card }}>
            <div style={{ fontSize: 10, fontWeight: 700, color: C.textMuted, textTransform: 'uppercase', letterSpacing: '0.08em', marginBottom: 8 }}>Decision Context</div>
            <Row label="Decision" value={decision.decision} color={DECISION_COLORS[decision.decision]?.text} />
            {decision.skip_reason && <Row label="Skip Reason" value={getSkipLabel(parseSkipCode(decision.skip_reason))} />}
            <Row label="ADX" value={decision.adx_value?.toFixed(1) || '—'} />
            <Row label="RS vs SPY" value={decision.rs_vs_spy?.toFixed(2) || '—'} />
            <Row label="Vol Ratio" value={decision.vol_ratio?.toFixed(2) || '—'} />
            <Row label="ST 5m" value={decision.st5m_value?.toFixed(2) || '—'} />
            <Row label="ST 15m" value={decision.st15m_value?.toFixed(2) || '—'} />
            <Row label="ST 1h" value={decision.st1h_value?.toFixed(2) || '—'} />
            <Row label="Signal Age" value={`${decision.signal_age_min?.toFixed(0) || '—'}m`} />
            <Row label="Feasible Move" value={fmtPct(decision.feasible_move_pct)} />
            {decision.claude_confidence != null && (
              <>
                <Row label="Claude Confidence" value={`${(decision.claude_confidence * 100).toFixed(0)}%`} color={decision.claude_confidence > 0.6 ? C.accentGreen : C.accentYellow} />
                {decision.claude_reasoning && (
                  <div style={{ marginTop: 8, padding: 10, background: C.innerRowBg, borderRadius: 8, fontSize: 11, color: C.textSecondary, lineHeight: 1.5 }}>
                    {decision.claude_reasoning}
                  </div>
                )}
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
};

/* ═══════════════════════════════════════════════════════════
   OVERVIEW Tab
   ═══════════════════════════════════════════════════════════ */
const OverviewTab: React.FC<{
  perf: Performance[]; trades: Trade[]; mode: AutoTradeMode;
  isAdmin: boolean; userId?: string;
}> = ({ perf, trades, mode, isAdmin, userId }) => {
  const [sortKey, setSortKey] = useState<keyof Performance>('total_pnl');
  const [sortAsc, setSortAsc] = useState(false);

  const openCount = trades.filter(t => t.status === 'OPEN').length;
  const singlePerf = perf.length === 1 ? perf[0] : (userId ? perf.find(p => p.user_id === userId) : null);

  const handleSort = (key: keyof Performance) => {
    if (sortKey === key) setSortAsc(!sortAsc);
    else { setSortKey(key); setSortAsc(false); }
  };

  const sorted = useMemo(() => {
    return [...perf].sort((a, b) => {
      const av = a[sortKey] ?? -Infinity, bv = b[sortKey] ?? -Infinity;
      return sortAsc ? (av > bv ? 1 : -1) : (av < bv ? 1 : -1);
    });
  }, [perf, sortKey, sortAsc]);

  // Admin "All users" view
  if (isAdmin && !userId && perf.length > 1) {
    const cols: { key: keyof Performance; label: string; fmt: (v: any) => string; color?: (v: any) => string }[] = [
      { key: 'user_name', label: 'User', fmt: String },
      { key: 'closed_trades', label: 'Trades', fmt: String },
      { key: 'win_rate_pct', label: 'Win %', fmt: (v: number) => fmtPct(v), color: (v: number) => v >= 50 ? C.accentGreen : C.accentRed },
      { key: 'expectancy_r', label: 'E(R)', fmt: (v: number) => fmtR(v), color: (v: number) => v >= 0 ? C.accentGreen : C.accentRed },
      { key: 'total_pnl', label: 'Total P&L', fmt: (v: number) => fmt$(v), color: (v: number) => v >= 0 ? C.accentGreen : C.accentRed },
      { key: 'pnl_today', label: 'Today P&L', fmt: (v: number | null) => fmt$(v), color: (v: number | null) => (v || 0) >= 0 ? C.accentGreen : C.accentRed },
      { key: 'profit_factor', label: 'PF', fmt: (v: number | null) => v?.toFixed(2) || '—' },
      { key: 'last_exit_at', label: 'Last Exit', fmt: (v: string | null) => fmtET(v, true) },
    ];
    return (
      <div style={{ overflowX: 'auto' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 11 }}>
          <thead>
            <tr>
              {cols.map(c => (
                <th key={c.key} onClick={() => handleSort(c.key)} style={{ padding: '8px 10px', textAlign: 'left', color: C.textMuted, fontWeight: 700, fontSize: 9, textTransform: 'uppercase', letterSpacing: '0.1em', borderBottom: `1px solid ${C.cardBorder}`, cursor: 'pointer', whiteSpace: 'nowrap', userSelect: 'none' }}>
                  {c.label} {sortKey === c.key ? (sortAsc ? '\u25B2' : '\u25BC') : ''}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {sorted.map(p => (
              <tr key={p.user_id} style={{ borderBottom: `1px solid ${C.cardBorder}` }}>
                {cols.map(c => {
                  const v = p[c.key];
                  return (
                    <td key={c.key} style={{ padding: '8px 10px', color: c.color ? c.color(v) : C.textPrimary, fontWeight: c.key === 'user_name' ? 600 : 700, ...mono, whiteSpace: 'nowrap' }}>
                      {c.fmt(v)}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  }

  // Single user overview
  const p = singlePerf || { closed_trades: 0, wins: 0, losses: 0, win_rate_pct: 0, total_pnl: 0, expectancy_r: 0, avg_win_r: 0, avg_loss_r: 0, profit_factor: null, pnl_today: null, tp_exits: 0, sl_exits: 0, eod_exits: 0 } as Partial<Performance>;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      {/* Stat tiles */}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
        <Tile label="Win Rate" value={fmtPct(p.win_rate_pct)} color={(p.win_rate_pct || 0) >= 50 ? C.accentGreen : C.accentRed} sub={`${p.wins || 0}W / ${p.losses || 0}L`} />
        <Tile label="Expectancy (R)" value={fmtR(p.expectancy_r)} color={(p.expectancy_r || 0) >= 0 ? C.accentGreen : C.accentRed} sub={`Avg W ${fmtR(p.avg_win_r)} / L ${fmtR(p.avg_loss_r)}`} />
        <Tile label="Total P&L" value={fmt$(p.total_pnl)} color={(p.total_pnl || 0) >= 0 ? C.accentGreen : C.accentRed} sub={`${p.closed_trades || 0} closed trades`} />
        <Tile label="Today P&L" value={fmt$(p.pnl_today)} color={(p.pnl_today || 0) >= 0 ? C.accentGreen : C.accentRed} />
        <Tile label="Profit Factor" value={p.profit_factor?.toFixed(2) || '—'} color={(p.profit_factor || 0) > 1 ? C.accentGreen : C.accentRed} />
        <Tile label="Open Now" value={String(openCount)} color={openCount > 0 ? C.blue : C.textMuted} />
      </div>

      {/* Exit mix bar */}
      <ExitMixBar tp={p.tp_exits || 0} sl={p.sl_exits || 0} eod={p.eod_exits || 0} />

      {/* Charts row */}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
        <EquityCurve trades={trades} />
        <RHistogram trades={trades} />
      </div>

      {/* Go-live card for SIM */}
      {mode === 'simulated' && singlePerf && <GoLiveCard perf={singlePerf} />}
    </div>
  );
};

/* ═══════════════════════════════════════════════════════════
   TRADES Tab
   ═══════════════════════════════════════════════════════════ */
const TradesTab: React.FC<{
  trades: Trade[]; decisions: Decision[]; isAdmin: boolean;
  selectedTrade: Trade | null; onSelect: (t: Trade | null) => void;
}> = ({ trades, decisions, isAdmin, selectedTrade, onSelect }) => {

  if (trades.length === 0) {
    return (
      <div style={{ ...card, textAlign: 'center', padding: 40 }}>
        <div style={{ fontSize: 24, marginBottom: 8 }}>&#128202;</div>
        <div style={{ fontSize: 13, fontWeight: 600, color: C.textSecondary }}>No auto-trades yet</div>
        <div style={{ fontSize: 11, color: C.textMuted, marginTop: 4 }}>See DECISIONS for why.</div>
      </div>
    );
  }

  const matchingDecision = (t: Trade): Decision | undefined =>
    decisions.find(d => d.run_id === t.run_id && d.user_id === t.user_id && d.symbol === t.symbol);

  return (
    <>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        {trades.map(t => {
          const st = deriveState(t);
          const ss = STATE_STYLES[st];
          const entry = t.filled_avg_price ?? t.planned_entry;
          return (
            <div
              key={t.id}
              onClick={() => onSelect(t)}
              style={{ ...card, cursor: 'pointer', transition: 'border-color 0.15s', borderColor: selectedTrade?.id === t.id ? C.blue : C.cardBorder }}
            >
              {/* Top row */}
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap', marginBottom: 6 }}>
                <span style={{ fontSize: 14, fontWeight: 900, color: C.textPrimary }}>{t.symbol}</span>
                <span style={pill(t.trade_side === 'LONG' ? 'rgba(34,197,94,0.15)' : 'rgba(239,68,68,0.15)', t.trade_side === 'LONG' ? C.accentGreen : C.accentRed)}>
                  {t.trade_side}
                </span>
                <span style={pill(ss.bg, ss.text)}>
                  {ss.pulse && <span style={{ width: 6, height: 6, borderRadius: '50%', background: ss.text, display: 'inline-block', animation: 'igd-pulse 2s infinite' }} />}
                  {ss.label}
                </span>
                {t.dry_run ? (
                  <span style={pill('rgba(107,114,128,0.15)', '#6B7280')}>SIM</span>
                ) : t.broker_mode === 'live' ? (
                  <span style={pill('rgba(239,68,68,0.15)', '#EF4444')}>LIVE</span>
                ) : null}
                {isAdmin && <span style={{ marginLeft: 'auto', fontSize: 10, color: C.textMuted }}>{t.user_name}</span>}
                {t.regime && <span style={{ ...pill('rgba(107,114,128,0.1)', REGIME_COLORS[safeStr(t.regime)] || C.textMuted), marginLeft: isAdmin ? 0 : 'auto' }}>{safeStr(t.regime)}</span>}
              </div>

              {/* Price bar */}
              <PriceBar sl={t.bracket_sl} entry={entry} tp={t.bracket_tp} exit={t.exit_price} />

              {/* Stats row */}
              <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap', fontSize: 11, ...mono }}>
                <span style={{ color: C.textMuted }}>{fmtPrice(entry)} &rarr; {fmtPrice(t.exit_price)}</span>
                {t.r_multiple != null && (
                  <span style={{ fontSize: 16, fontWeight: 900, color: t.r_multiple >= 0 ? C.accentGreen : C.accentRed }}>{fmtR(t.r_multiple)}</span>
                )}
                {t.pnl_dollars != null && (
                  <span style={{ color: t.pnl_dollars >= 0 ? C.accentGreen : C.accentRed, fontWeight: 700 }}>{fmt$(t.pnl_dollars)}</span>
                )}
                {t.pnl_pct != null && (
                  <span style={{ color: t.pnl_pct >= 0 ? C.accentGreen : C.accentRed }}>{fmtPct(t.pnl_pct)}</span>
                )}
                <span style={{ color: C.textMuted }}>{fmtMins(t.hold_minutes)}</span>
                {t.close_reason && (
                  <span style={{ color: C.textMuted }}>
                    {t.close_reason === 'TP' ? '\uD83C\uDFAF' : t.close_reason === 'SL' ? '\uD83D\uDED1' : t.close_reason === 'EOD_FLATTEN' ? '\u23F0' : ''} {t.close_reason}
                  </span>
                )}
                <span style={{ marginLeft: 'auto', color: C.textMuted, fontSize: 10 }}>{fmtET(t.created_at, true)}</span>
              </div>

              {/* Error tooltip */}
              {st === 'FAILED' && t.error_message && (
                <div style={{ marginTop: 6, padding: '6px 10px', background: 'rgba(239,68,68,0.08)', borderRadius: 6, fontSize: 10, color: '#FCA5A5', ...mono }}>{t.error_message}</div>
              )}
            </div>
          );
        })}
      </div>

      {selectedTrade && (
        <TradeDrawer trade={selectedTrade} decision={matchingDecision(selectedTrade)} onClose={() => onSelect(null)} />
      )}
    </>
  );
};

/* ═══════════════════════════════════════════════════════════
   DECISIONS Tab
   ═══════════════════════════════════════════════════════════ */
const DecisionsTab: React.FC<{ decisions: Decision[] }> = ({ decisions }) => {
  const [decFilter, setDecFilter] = useState<DecisionFilter>('ALL');

  const filtered = useMemo(() => decFilter === 'ALL' ? decisions : decisions.filter(d => d.decision === decFilter), [decisions, decFilter]);

  // Group by run_id
  const groups = useMemo(() => {
    const map = new Map<string, Decision[]>();
    filtered.forEach(d => {
      const arr = map.get(d.run_id) || [];
      arr.push(d);
      map.set(d.run_id, arr);
    });
    return Array.from(map.entries()).sort((a, b) => {
      const aT = a[1][0]?.decided_at || '';
      const bT = b[1][0]?.decided_at || '';
      return bT.localeCompare(aT);
    });
  }, [filtered]);

  // Top reasons bar chart
  const topReasons = useMemo(() => {
    const counts = new Map<string, number>();
    decisions.filter(d => d.skip_reason).forEach(d => {
      const code = parseSkipCode(safeStr(d.skip_reason));
      counts.set(code, (counts.get(code) || 0) + 1);
    });
    return Array.from(counts.entries()).sort((a, b) => b[1] - a[1]).slice(0, 8);
  }, [decisions]);
  const maxReason = Math.max(1, ...topReasons.map(r => r[1]));

  if (decisions.length === 0) {
    return (
      <div style={{ ...card, textAlign: 'center', padding: 40 }}>
        <div style={{ fontSize: 24, marginBottom: 8 }}>&#128161;</div>
        <div style={{ fontSize: 13, fontWeight: 600, color: C.textSecondary }}>No decisions today</div>
        <div style={{ fontSize: 11, color: C.textMuted, marginTop: 4 }}>Engine only enters 9:45–11:00 and 13:00–15:00 ET.</div>
      </div>
    );
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      {/* Top reasons */}
      {topReasons.length > 0 && (
        <div style={card}>
          <div style={{ fontSize: 10, fontWeight: 700, color: C.textMuted, textTransform: 'uppercase', letterSpacing: '0.08em', marginBottom: 10 }}>Top Skip Reasons</div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
            {topReasons.map(([code, count]) => (
              <div key={code} style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <span style={{ flex: '0 0 160px', fontSize: 10, color: C.textSecondary, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{getSkipLabel(code)}</span>
                <div style={{ flex: 1, height: 12, background: C.innerRowBg, borderRadius: 4, overflow: 'hidden' }}>
                  <div style={{ width: `${(count / maxReason) * 100}%`, height: '100%', background: 'rgba(245,158,11,0.3)', borderRadius: 4, transition: 'width 0.3s' }} />
                </div>
                <span style={{ fontSize: 10, fontWeight: 700, color: C.textPrimary, ...mono, minWidth: 24, textAlign: 'right' }}>{count}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Filter chips */}
      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
        {(['ALL', 'PLACED', 'DRY_RUN', 'SKIPPED', 'REJECTED_RR', 'ORDER_FAILED'] as DecisionFilter[]).map(f => {
          const count = f === 'ALL' ? decisions.length : decisions.filter(d => d.decision === f).length;
          if (count === 0 && f !== 'ALL') return null;
          const isActive = decFilter === f;
          const dc = f !== 'ALL' ? DECISION_COLORS[f] : null;
          return (
            <button key={f} onClick={() => setDecFilter(f)} style={{
              ...pill(isActive ? (dc?.bg || 'rgba(59,130,246,0.15)') : C.innerRowBg, isActive ? (dc?.text || C.blue) : C.textMuted),
              cursor: 'pointer', border: `1px solid ${isActive ? (dc?.text || C.blue) + '40' : C.cardBorder}`, padding: '4px 10px',
            }}>
              {f === 'ALL' ? 'All' : f.replace('_', ' ')} <span style={{ ...mono, fontWeight: 900 }}>{count}</span>
            </button>
          );
        })}
      </div>

      {/* Grouped decisions */}
      {groups.map(([runId, decs]) => {
        const first = decs[0];
        const decCounts: Record<string, number> = {};
        decs.forEach(d => { decCounts[d.decision] = (decCounts[d.decision] || 0) + 1; });

        return (
          <div key={runId} style={card}>
            {/* Run header */}
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginBottom: 10, paddingBottom: 8, borderBottom: `1px solid ${C.cardBorder}` }}>
              <span style={{ fontSize: 10, fontWeight: 700, color: C.textMuted, ...mono }}>{fmtET(first.decided_at, true)}</span>
              {first.regime && <span style={pill('rgba(107,114,128,0.1)', REGIME_COLORS[safeStr(first.regime)] || C.textMuted)}>{safeStr(first.regime)}</span>}
              {first.regime_summary && <span style={{ fontSize: 10, color: C.textSecondary, flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{safeStr(first.regime_summary)}</span>}
              <div style={{ display: 'flex', gap: 4 }}>
                {Object.entries(decCounts).map(([d, c]) => (
                  <span key={d} style={pill(DECISION_COLORS[d]?.bg || C.innerRowBg, DECISION_COLORS[d]?.text || C.textMuted)}>{d.replace('_', ' ')} {c}</span>
                ))}
              </div>
            </div>

            {/* Decision rows */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
              {decs.map(d => {
                const dc = DECISION_COLORS[d.decision];
                const rawSkip = d.skip_reason ? safeStr(d.skip_reason) : null;
                const skipCode = rawSkip ? parseSkipCode(rawSkip) : null;
                const skipDetail = rawSkip?.includes(':') ? rawSkip.split(':').slice(1).join(':').trim() : null;
                return (
                  <div key={d.id} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '5px 8px', borderRadius: 6, background: C.innerRowBg, fontSize: 11, flexWrap: 'wrap' }}>
                    <span style={{ fontWeight: 700, color: C.textPrimary, minWidth: 50 }}>{d.symbol}</span>
                    <span style={pill(d.trade_side === 'LONG' ? 'rgba(34,197,94,0.1)' : 'rgba(239,68,68,0.1)', d.trade_side === 'LONG' ? C.accentGreen : C.accentRed)}>{d.trade_side}</span>
                    <span style={{ ...pill(dc?.bg || C.innerRowBg, dc?.text || C.textMuted), minWidth: 60, justifyContent: 'center' }}>{d.decision.replace('_', ' ')}</span>
                    {skipCode && (
                      <span style={{ flex: 1, fontSize: 10, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        <span style={{ fontWeight: 700, color: '#F59E0B' }}>{getSkipLabel(skipCode)}</span>
                        {skipDetail && <span style={{ color: C.textMuted, marginLeft: 4 }}>{skipDetail}</span>}
                      </span>
                    )}
                    <span style={{ ...mono, fontSize: 10, color: C.textMuted }}>RR {d.reward_risk?.toFixed(1)}</span>
                    <span style={{ ...mono, fontSize: 10, color: C.textMuted }}>SL {d.sl_dist_pct?.toFixed(1)}%</span>
                    <span style={{ ...mono, fontSize: 10, color: C.textMuted }}>Feas {fmtPct(d.feasible_move_pct)}</span>
                    {d.claude_confidence != null && (
                      <span style={{ ...mono, fontSize: 10, color: d.claude_confidence > 0.6 ? C.accentGreen : C.accentYellow }}>{(d.claude_confidence * 100).toFixed(0)}%</span>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        );
      })}
    </div>
  );
};

/* ═══════════════════════════════════════════════════════════
   FILTERED Tab
   ═══════════════════════════════════════════════════════════ */
const FUNNEL_STAGE_REASONS: Record<string, string[]> = {
  'Age / T1': ['signal_too_old', 'signal_t1_already_hit'],
  'SuperTrend': ['st_5m_against_direction', 'st_15m_against_direction', 'st_1h_against_direction', 'st_1m_against_direction', 'vwap_1m_bearish_confluence', 'vwap_1m_bullish_confluence'],
  'Pullback / RR': ['extended_from_5m_st', 'move_largely_done', 'rr_below_min', 'no_valid_5m_st_stop'],
};

const FilteredTab: React.FC<{ filtered: FilteredSkip[]; decisions: Decision[] }> = ({ filtered, decisions }) => {
  // Check for eod_flatten_failed
  const eodFailures = filtered.filter(f => safeStr(f.skip_reason) === 'eod_flatten_failed');

  // Group by run
  const groups = useMemo(() => {
    const map = new Map<string, FilteredSkip[]>();
    filtered.forEach(f => {
      const run = parseRunId(f.detail);
      const arr = map.get(run) || [];
      arr.push(f);
      map.set(run, arr);
    });
    return Array.from(map.entries()).sort((a, b) => {
      const aT = a[1][0]?.created_at || '';
      const bT = b[1][0]?.created_at || '';
      return bT.localeCompare(aT);
    });
  }, [filtered]);

  // Decisions grouped by run
  const decByRun = useMemo(() => {
    const map = new Map<string, Decision[]>();
    decisions.forEach(d => {
      const arr = map.get(d.run_id) || [];
      arr.push(d);
      map.set(d.run_id, arr);
    });
    return map;
  }, [decisions]);

  if (filtered.length === 0) {
    return (
      <div style={{ ...card, textAlign: 'center', padding: 40 }}>
        <div style={{ fontSize: 24, marginBottom: 8 }}>&#128270;</div>
        <div style={{ fontSize: 13, fontWeight: 600, color: C.textSecondary }}>No filtered signals</div>
        <div style={{ fontSize: 11, color: C.textMuted, marginTop: 4 }}>Engine only enters 9:45–11:00 and 13:00–15:00 ET.</div>
      </div>
    );
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      {/* EOD failures alert */}
      {eodFailures.length > 0 && (
        <div style={{ ...card, background: 'rgba(239,68,68,0.08)', borderColor: 'rgba(239,68,68,0.3)' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, color: C.accentRed, fontWeight: 700, fontSize: 12 }}>
            <span style={{ fontSize: 16 }}>&#9888;&#65039;</span>
            End-of-day flatten FAILED for {eodFailures.length} position{eodFailures.length !== 1 ? 's' : ''}
          </div>
          <div style={{ marginTop: 6, fontSize: 11, color: '#FCA5A5', ...mono }}>
            {eodFailures.map(f => f.symbol).join(', ')}
          </div>
        </div>
      )}

      {/* Groups */}
      {groups.map(([runId, skips]) => {
        const decs = decByRun.get(runId) || [];
        const totalSignals = skips.length + new Set(decs.map(d => d.symbol)).size;

        // Funnel stages
        const stages: { label: string; count: number; color: string }[] = [
          { label: 'Scanner signals', count: totalSignals, color: C.blue },
        ];
        let remaining = totalSignals;
        for (const [stageName, reasons] of Object.entries(FUNNEL_STAGE_REASONS)) {
          const cut = skips.filter(s => reasons.includes(safeStr(s.skip_reason))).length;
          remaining -= cut;
          stages.push({ label: `After ${stageName}`, count: Math.max(0, remaining), color: '#F59E0B' });
        }
        const picked = decs.filter(d => d.decision === 'PLACED' || d.decision === 'DRY_RUN').length;
        const placed = decs.filter(d => d.decision === 'PLACED').length;
        stages.push({ label: 'Picked', count: picked, color: C.accentGreen });
        stages.push({ label: 'Placed', count: placed, color: '#059669' });
        const funnelMax = Math.max(1, ...stages.map(s => s.count));

        return (
          <div key={runId} style={card}>
            {/* Run header */}
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 10, paddingBottom: 8, borderBottom: `1px solid ${C.cardBorder}` }}>
              <span style={{ fontSize: 10, fontWeight: 700, color: C.textMuted, ...mono }}>{fmtET(skips[0]?.created_at, true)}</span>
              <span style={{ fontSize: 10, color: C.textMuted, ...mono }}>Run: {runId.slice(-12)}</span>
              <span style={{ marginLeft: 'auto', fontSize: 10, fontWeight: 700, color: C.textSecondary }}>{skips.length} filtered</span>
            </div>

            {/* Funnel */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 3, marginBottom: 12 }}>
              {stages.map(s => (
                <div key={s.label} style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <span style={{ flex: '0 0 120px', fontSize: 9, color: C.textMuted, textAlign: 'right' }}>{s.label}</span>
                  <div style={{ flex: 1, height: 14, background: C.innerRowBg, borderRadius: 4, overflow: 'hidden' }}>
                    <div style={{ width: `${(s.count / funnelMax) * 100}%`, height: '100%', background: s.color + '40', borderRadius: 4, transition: 'width 0.3s', minWidth: s.count > 0 ? 2 : 0 }} />
                  </div>
                  <span style={{ fontSize: 10, fontWeight: 700, color: s.color, ...mono, minWidth: 20 }}>{s.count}</span>
                </div>
              ))}
            </div>

            {/* Skip rows */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
              {skips.slice(0, 20).map(s => (
                <div key={s.id} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '4px 8px', borderRadius: 4, background: C.innerRowBg, fontSize: 10 }}>
                  <span style={{ fontWeight: 700, color: C.textPrimary, minWidth: 48 }}>{s.symbol}</span>
                  <span style={pill(s.option_type === 'LONG' ? 'rgba(34,197,94,0.1)' : s.option_type === 'SHORT' ? 'rgba(239,68,68,0.1)' : 'rgba(107,114,128,0.1)', s.option_type === 'LONG' ? C.accentGreen : s.option_type === 'SHORT' ? C.accentRed : C.textMuted)}>
                    {s.option_type}
                  </span>
                  <span style={{ fontWeight: 700, color: safeStr(s.skip_reason) === 'eod_flatten_failed' ? C.accentRed : '#F59E0B' }}>{getSkipLabel(safeStr(s.skip_reason))}</span>
                  <span style={{ flex: 1, color: C.textMuted, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{parseRunDetail(s.detail)}</span>
                </div>
              ))}
              {skips.length > 20 && (
                <div style={{ textAlign: 'center', fontSize: 10, color: C.textMuted, padding: 4 }}>+{skips.length - 20} more</div>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
};

/* ═══════════════════════════════════════════════════════════
   SETTINGS Tab
   ═══════════════════════════════════════════════════════════ */
const SettingsTab: React.FC<{ settings: AutoTradeSettings[]; isAdmin: boolean }> = ({ settings, isAdmin }) => {
  if (settings.length === 0) {
    return (
      <div style={{ ...card, textAlign: 'center', padding: 40 }}>
        <div style={{ fontSize: 24, marginBottom: 8 }}>&#9881;&#65039;</div>
        <div style={{ fontSize: 13, fontWeight: 600, color: C.textSecondary }}>No settings configured</div>
      </div>
    );
  }

  const SettingRow = ({ label, value, color }: { label: string; value: string; color?: string }) => (
    <div style={{ display: 'flex', justifyContent: 'space-between', padding: '7px 0', borderBottom: `1px solid ${C.cardBorder}` }}>
      <span style={{ fontSize: 11, color: C.textMuted }}>{label}</span>
      <span style={{ fontSize: 11, fontWeight: 700, color: color || C.textPrimary, ...mono }}>{value}</span>
    </div>
  );

  // Admin: table of all users
  if (isAdmin && settings.length > 1) {
    return (
      <div style={{ overflowX: 'auto' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 11 }}>
          <thead>
            <tr>
              {['User', 'Enabled', 'Broker', 'Budget', 'Max/Day', 'Sides', 'Limit', 'Bid Disc', 'Min ADX', 'Min Gate', 'Risk/Trade', 'Updated'].map(h => (
                <th key={h} style={{ padding: '8px 10px', textAlign: 'left', color: C.textMuted, fontWeight: 700, fontSize: 9, textTransform: 'uppercase', letterSpacing: '0.1em', borderBottom: `1px solid ${C.cardBorder}`, whiteSpace: 'nowrap' }}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {settings.map(s => (
              <tr key={s.user_id} style={{ borderBottom: `1px solid ${C.cardBorder}` }}>
                <td style={{ padding: '8px 10px', color: C.textPrimary, fontWeight: 600 }}>{s.user_id.slice(0, 8)}</td>
                <td style={{ padding: '8px 10px' }}><span style={pill(s.enabled ? 'rgba(34,197,94,0.15)' : 'rgba(239,68,68,0.15)', s.enabled ? C.accentGreen : C.accentRed)}>{s.enabled ? 'ON' : 'OFF'}</span></td>
                <td style={{ padding: '8px 10px', color: C.textSecondary, ...mono }}>{s.broker}</td>
                <td style={{ padding: '8px 10px', color: C.textPrimary, ...mono }}>{fmt$(s.budget)}</td>
                <td style={{ padding: '8px 10px', color: C.textPrimary, ...mono }}>{s.max_daily}</td>
                <td style={{ padding: '8px 10px', color: C.textSecondary, ...mono }}>{(s.trade_side || []).join(', ')}</td>
                <td style={{ padding: '8px 10px', color: C.textSecondary }}>{s.use_limit ? 'Yes' : 'No'}</td>
                <td style={{ padding: '8px 10px', color: C.textSecondary, ...mono }}>{s.bid_discount}%</td>
                <td style={{ padding: '8px 10px', color: C.textSecondary, ...mono }}>{s.min_adx}</td>
                <td style={{ padding: '8px 10px', color: C.textSecondary, ...mono }}>{s.min_gate_score ?? '—'}</td>
                <td style={{ padding: '8px 10px', color: C.textPrimary, ...mono }}>{fmt$(s.budget * 0.01)}</td>
                <td style={{ padding: '8px 10px', color: C.textMuted, fontSize: 10 }}>{fmtET(s.updated_at)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  }

  // Single user view
  const s = settings[0];
  return (
    <div style={{ ...card, maxWidth: 480 }}>
      <SettingRow label="Enabled" value={s.enabled ? 'ON' : 'OFF'} color={s.enabled ? C.accentGreen : C.accentRed} />
      <SettingRow label="Broker" value={s.broker} />
      <SettingRow label="Budget" value={fmt$(s.budget)} />
      <SettingRow label="Max Trades / Day" value={String(s.max_daily)} />
      <SettingRow label="Trade Sides" value={(s.trade_side || []).join(', ') || '—'} />
      <SettingRow label="Use Limit Orders" value={s.use_limit ? 'Yes' : 'No'} />
      <SettingRow label="Bid Discount" value={`${s.bid_discount}%`} />
      <SettingRow label="Min ADX" value={String(s.min_adx)} />
      <SettingRow label="Min Gate Score" value={s.min_gate_score != null ? String(s.min_gate_score) : '—'} />
      <SettingRow label="Min Tier" value={s.min_tier || '—'} />
      <div style={{ marginTop: 12, padding: 10, background: C.innerRowBg, borderRadius: 8 }}>
        <div style={{ fontSize: 9, fontWeight: 700, color: C.textMuted, textTransform: 'uppercase', letterSpacing: '0.1em', marginBottom: 6 }}>Derived</div>
        <SettingRow label="Risk per Trade (1%)" value={fmt$(s.budget * 0.01)} color={C.accentYellow} />
        <SettingRow label="Max Position (50%)" value={fmt$(s.budget * 0.5)} color={C.accentYellow} />
      </div>
      <div style={{ fontSize: 10, color: C.textMuted, marginTop: 10, textAlign: 'right' }}>Updated: {fmtET(s.updated_at)}</div>
    </div>
  );
};

/* ═══════════════════════════════════════════════════════════
   Main Component
   ═══════════════════════════════════════════════════════════ */
const StockDayAutoTrades: React.FC = () => {
  const [mode, setMode] = useState<AutoTradeMode>('simulated');
  const [range, setRange] = useState<AutoTradeRange>('today');
  const [userId, setUserId] = useState<string | undefined>(undefined);
  const [subTab, setSubTab] = useState<SubTab>('overview');
  const [selectedTrade, setSelectedTrade] = useState<Trade | null>(null);

  const { performance, trades, decisions, filtered, settings, isAdmin, hasLiveData, loading, error, refetch } = useStockDayAutoTrades(range, mode, userId);

  // Unique users for admin dropdown
  const users = useMemo(() => {
    const map = new Map<string, string>();
    trades.forEach(t => map.set(t.user_id, t.user_name));
    performance.forEach(p => map.set(p.user_id, p.user_name));
    return Array.from(map.entries());
  }, [trades, performance]);

  // Auto-switch to LIVE if live data exists and no simulated data
  const switchedMode = useCallback(() => {
    if (hasLiveData && performance.length === 0 && trades.length === 0 && mode === 'simulated') {
      setMode('live');
    }
  }, [hasLiveData, performance.length, trades.length, mode]);
  useMemo(switchedMode, [switchedMode]);

  const SUB_TABS: { id: SubTab; label: string; count?: number }[] = [
    { id: 'overview', label: 'Overview' },
    { id: 'trades', label: 'Trades', count: trades.length },
    { id: 'decisions', label: 'Decisions', count: decisions.length },
    { id: 'filtered', label: 'Filtered', count: filtered.length },
    { id: 'settings', label: 'Settings' },
  ];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      {/* ── Header bar ──────────────────────────────────── */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
        {/* Mode toggle */}
        <div style={{ display: 'inline-flex', background: C.innerRowBg, border: `1px solid ${C.cardBorder}`, borderRadius: 20, padding: 2, gap: 2 }}>
          {(['simulated', 'live'] as AutoTradeMode[]).map(m => (
            <button key={m} onClick={() => setMode(m)} style={{
              background: mode === m ? (m === 'live' ? 'rgba(239,68,68,0.2)' : 'rgba(59,130,246,0.2)') : 'transparent',
              border: 'none', borderRadius: 18, padding: '5px 14px', cursor: 'pointer',
              fontSize: 10, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em',
              color: mode === m ? (m === 'live' ? C.accentRed : C.blue) : C.textMuted,
              transition: 'all 0.15s',
            }}>
              {m === 'simulated' ? 'SIMULATED' : 'LIVE'}
            </button>
          ))}
        </div>

        {/* Range select */}
        <div style={{ display: 'inline-flex', background: C.innerRowBg, border: `1px solid ${C.cardBorder}`, borderRadius: 20, padding: 2, gap: 2 }}>
          {([['today', 'Today'], ['5d', '5D'], ['30d', '30D'], ['all', 'All']] as [AutoTradeRange, string][]).map(([r, label]) => (
            <button key={r} onClick={() => setRange(r)} style={{
              background: range === r ? 'rgba(59,130,246,0.2)' : 'transparent',
              border: 'none', borderRadius: 18, padding: '5px 12px', cursor: 'pointer',
              fontSize: 10, fontWeight: 700, color: range === r ? C.blue : C.textMuted,
              transition: 'all 0.15s',
            }}>
              {label}
            </button>
          ))}
        </div>

        {/* Admin user dropdown */}
        {isAdmin && users.length > 0 && (
          <select
            value={userId || ''}
            onChange={e => setUserId(e.target.value || undefined)}
            style={{
              background: C.innerRowBg, border: `1px solid ${C.cardBorder}`, borderRadius: 12,
              padding: '5px 10px', fontSize: 10, fontWeight: 700, color: C.textPrimary,
              outline: 'none', cursor: 'pointer',
            }}
          >
            <option value="">All users</option>
            {users.map(([uid, name]) => <option key={uid} value={uid}>{name}</option>)}
          </select>
        )}

        {/* Refresh + loading */}
        <div style={{ marginLeft: 'auto', display: 'flex', alignItems: 'center', gap: 8 }}>
          {loading && <div style={{ width: 14, height: 14, border: `2px solid ${C.cardBorder}`, borderTopColor: C.blue, borderRadius: '50%', animation: 'igd-pulse 1s linear infinite' }} />}
          {error && (
            <span style={{ fontSize: 10, color: C.accentRed, fontWeight: 700 }}>
              {error.slice(0, 60)}
              <button onClick={refetch} style={{ marginLeft: 6, background: 'none', border: 'none', color: C.blue, cursor: 'pointer', fontWeight: 700, fontSize: 10, textDecoration: 'underline' }}>Retry</button>
            </span>
          )}
        </div>
      </div>

      {/* ── Sub-tab bar ─────────────────────────────────── */}
      <div style={{ display: 'inline-flex', background: C.innerRowBg, border: `1px solid ${C.cardBorder}`, borderRadius: 24, padding: 3, gap: 2, alignSelf: 'flex-start' }}>
        {SUB_TABS.map(tab => {
          const isActive = subTab === tab.id;
          return (
            <button key={tab.id} onClick={() => setSubTab(tab.id)} style={{
              background: isActive ? C.blue : 'transparent',
              border: 'none', borderRadius: 20, padding: '7px 14px', cursor: 'pointer',
              display: 'flex', alignItems: 'center', gap: 6,
              fontSize: 11, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.05em',
              color: isActive ? '#fff' : C.textSecondary,
              transition: 'all 0.2s',
              boxShadow: isActive ? '0 2px 10px rgba(59,130,246,0.25)' : 'none',
            }}>
              {tab.label}
              {tab.count != null && (
                <span style={{ background: isActive ? 'rgba(255,255,255,0.2)' : C.cardBorder, color: isActive ? '#fff' : C.textMuted, borderRadius: 10, padding: '1px 6px', fontSize: 10, fontWeight: 900, ...mono }}>{tab.count}</span>
              )}
            </button>
          );
        })}
      </div>

      {/* ── Tab content ─────────────────────────────────── */}
      {subTab === 'overview' && <OverviewTab perf={performance} trades={trades} mode={mode} isAdmin={isAdmin} userId={userId} />}
      {subTab === 'trades' && <TradesTab trades={trades} decisions={decisions} isAdmin={isAdmin} selectedTrade={selectedTrade} onSelect={setSelectedTrade} />}
      {subTab === 'decisions' && <DecisionsTab decisions={decisions} />}
      {subTab === 'filtered' && <FilteredTab filtered={filtered} decisions={decisions} />}
      {subTab === 'settings' && <SettingsTab settings={settings} isAdmin={isAdmin} />}
    </div>
  );
};

export default StockDayAutoTrades;
