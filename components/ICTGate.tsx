import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { supabase } from '../services/supabase';

/* ── Colors (matches Iron Gate Day) ────────────── */
const C = {
  pageBg: '#0D1414',
  cardBg: '#131C1C',
  cardBorder: '#1F2A2A',
  innerRowBg: '#182222',
  textPrimary: '#E0F0E0',
  textSecondary: '#7A8C8C',
  textMuted: '#4A5959',
  accentGreen: '#22C55E',
  accentYellow: '#FFD700',
  accentRed: '#EF4444',
  blue: '#3B82F6',
  purple: '#A78BFA',
} as const;

/* ── Types ─────────────────────────────────────── */
interface ICTPosition {
  id: string;
  symbol: string;
  side: 'CALL' | 'PUT';
  setup: string;
  status: 'PENDING' | 'OPEN' | 'WIN' | 'LOSS' | 'EXPIRED' | 'MANUAL_CLOSE';
  style: 'DAY' | 'SWING';
  is_backtest: boolean;
  trade_date: string;
  confirm_at: string | null;
  swept_level_name: string | null;
  swept_level: number | null;
  entry_price: number | null;
  fill_price: number | null;
  filled_at: string | null;
  stop_loss: number | null;
  target_price: number | null;
  risk_reward: number | null;
  fvg_low: number | null;
  fvg_high: number | null;
  displacement_atr: number | null;
  bias: string | null;
  bias_aligned: boolean | null;
  in_discount: boolean | null;
  current_price: number | null;
  progress_pct: number | null;
  mfe_r: number | null;
  mae_r: number | null;
  fill_deadline: string | null;
  exit_deadline: string | null;
  hold_days: number | null;
  exit_price: number | null;
  pnl_pct: number | null;
  pnl_r: number | null;
  close_reason: string | null;
  closed_at: string | null;
  created_at: string;
}

/* ── Helpers ───────────────────────────────────── */
function pf(v: unknown): number | null {
  if (v == null) return null;
  const n = typeof v === 'number' ? v : parseFloat(String(v));
  return isNaN(n) ? null : n;
}

function fmt(n: number | null | undefined, d = 2): string {
  if (n == null) return '—';
  return n.toFixed(d);
}

function fmtDollar(n: number | null | undefined): string {
  if (n == null) return '—';
  return `$${Number(n).toFixed(2)}`;
}

/** confirm_at / filled_at are already ET wall-clock — do NOT timezone-convert */
function fmtTime(iso: string | null): string {
  if (!iso) return '—';
  const m = iso.match(/(\d{2}):(\d{2})/);
  if (m) {
    let h = parseInt(m[1]);
    const mm = m[2];
    const ap = h >= 12 ? 'PM' : 'AM';
    if (h > 12) h -= 12;
    if (h === 0) h = 12;
    return `${h}:${mm} ${ap}`;
  }
  return iso;
}

function fmtDate(iso: string | null): string {
  if (!iso) return '—';
  return iso.slice(0, 10);
}

function winPctColor(pct: number): string {
  return pct >= 55 ? C.accentGreen : pct >= 45 ? C.accentYellow : C.accentRed;
}

function normalizeRow(raw: any): ICTPosition {
  return {
    ...raw,
    entry_price: pf(raw.entry_price),
    fill_price: pf(raw.fill_price),
    stop_loss: pf(raw.stop_loss),
    target_price: pf(raw.target_price),
    risk_reward: pf(raw.risk_reward),
    fvg_low: pf(raw.fvg_low),
    fvg_high: pf(raw.fvg_high),
    displacement_atr: pf(raw.displacement_atr),
    current_price: pf(raw.current_price),
    progress_pct: pf(raw.progress_pct),
    mfe_r: pf(raw.mfe_r),
    mae_r: pf(raw.mae_r),
    swept_level: pf(raw.swept_level),
    exit_price: pf(raw.exit_price),
    pnl_pct: pf(raw.pnl_pct),
    pnl_r: pf(raw.pnl_r),
    hold_days: pf(raw.hold_days),
  };
}

/* ── Small UI pieces ───────────────────────────── */
const StatusBadge: React.FC<{ status: string; closeReason?: string | null }> = ({ status, closeReason }) => {
  const cfg: Record<string, { bg: string; border: string; color: string; label: string }> = {
    PENDING:      { bg: 'rgba(245,158,11,0.12)', border: 'rgba(245,158,11,0.35)', color: '#F59E0B', label: 'Limit working' },
    OPEN:         { bg: 'rgba(59,130,246,0.12)',  border: 'rgba(59,130,246,0.35)', color: '#3B82F6', label: 'OPEN' },
    WIN:          { bg: 'rgba(34,197,94,0.12)',   border: 'rgba(34,197,94,0.35)',  color: '#22C55E', label: 'WIN' },
    LOSS:         { bg: 'rgba(239,68,68,0.12)',   border: 'rgba(239,68,68,0.35)',  color: '#EF4444', label: 'LOSS' },
    EXPIRED:      { bg: 'rgba(107,114,128,0.12)', border: 'rgba(107,114,128,0.35)', color: '#6B7280', label: 'EXPIRED' },
    MANUAL_CLOSE: { bg: 'rgba(107,114,128,0.12)', border: 'rgba(107,114,128,0.35)', color: '#6B7280', label: 'CLOSED' },
  };
  const c = cfg[status] || cfg.EXPIRED;
  const lbl = (status === 'EXPIRED' || status === 'MANUAL_CLOSE') && closeReason
    ? `${c.label} · ${closeReason.replace(/_/g, ' ')}`
    : c.label;
  return (
    <span style={{ fontSize: 9, fontWeight: 700, padding: '2px 7px', borderRadius: 4, background: c.bg, border: `1px solid ${c.border}`, color: c.color, textTransform: 'uppercase', letterSpacing: '0.06em' }}>
      {lbl}
    </span>
  );
};

const SideBadge: React.FC<{ side: string }> = ({ side }) => {
  const call = side === 'CALL';
  return (
    <span style={{ fontSize: 9, fontWeight: 700, padding: '2px 7px', borderRadius: 4, background: call ? 'rgba(34,197,94,0.12)' : 'rgba(239,68,68,0.12)', border: `1px solid ${call ? 'rgba(34,197,94,0.35)' : 'rgba(239,68,68,0.35)'}`, color: call ? C.accentGreen : C.accentRed, textTransform: 'uppercase', letterSpacing: '0.06em' }}>
      {side}
    </span>
  );
};

const ProgressBar: React.FC<{ pct: number | null }> = ({ pct }) => {
  const v = Math.max(0, Math.min(100, pct ?? 0));
  const color = v >= 80 ? C.accentGreen : v >= 40 ? C.accentYellow : C.accentRed;
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
      <div style={{ flex: 1, height: 4, background: C.innerRowBg, borderRadius: 2, overflow: 'hidden' }}>
        <div style={{ width: `${v}%`, height: '100%', background: color, borderRadius: 2, transition: 'width 0.3s' }} />
      </div>
      <span style={{ fontSize: 10, fontWeight: 700, fontFamily: 'JetBrains Mono, monospace', color, minWidth: 32, textAlign: 'right' }}>{fmt(v, 0)}%</span>
    </div>
  );
};

const StatCell: React.FC<{ label: string; value: React.ReactNode; valueColor?: string }> = ({ label, value, valueColor }) => (
  <div style={{ flex: 1, background: C.innerRowBg, border: `1px solid ${C.cardBorder}`, borderRadius: 8, padding: '8px 10px', textAlign: 'center', minWidth: 60 }}>
    <div style={{ fontSize: 9, fontWeight: 700, color: C.textMuted, textTransform: 'uppercase', letterSpacing: '0.08em', marginBottom: 4 }}>{label}</div>
    <div style={{ fontSize: 14, fontWeight: 900, fontFamily: 'JetBrains Mono, monospace', color: valueColor || C.textPrimary }}>{value}</div>
  </div>
);

/* ── ICT Card ──────────────────────────────────── */
const ICTCard: React.FC<{ pos: ICTPosition; styleTab: 'DAY' | 'SWING' }> = ({ pos, styleTab }) => {
  const isClosed = ['WIN', 'LOSS', 'EXPIRED', 'MANUAL_CLOSE'].includes(pos.status);
  const isWin = pos.status === 'WIN';
  const isLoss = pos.status === 'LOSS';
  const borderColor = isWin ? 'rgba(34,197,94,0.25)' : isLoss ? 'rgba(239,68,68,0.2)' : C.cardBorder;
  const bgGlow = isWin ? 'rgba(34,197,94,0.04)' : isLoss ? 'rgba(239,68,68,0.04)' : 'transparent';

  return (
    <div style={{ background: C.cardBg, border: `1px solid ${borderColor}`, borderRadius: 12, overflow: 'hidden', boxShadow: `0 0 20px ${bgGlow}` }}>
      <div style={{ padding: '16px 18px', display: 'flex', flexDirection: 'column', gap: 12 }}>

        {/* Row 1: Symbol + badges */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <span style={{ fontSize: 22, fontWeight: 900, fontFamily: 'JetBrains Mono, monospace', color: C.textPrimary, letterSpacing: '-0.02em' }}>{pos.symbol}</span>
          <SideBadge side={pos.side} />
          <span style={{ fontSize: 9, fontWeight: 700, padding: '2px 7px', borderRadius: 4, background: 'rgba(139,92,246,0.12)', border: '1px solid rgba(139,92,246,0.35)', color: C.purple, letterSpacing: '0.04em' }}>
            {pos.setup}
          </span>
          <StatusBadge status={pos.status} closeReason={pos.close_reason} />
          {pos.is_backtest && (
            <span style={{ fontSize: 9, fontWeight: 700, padding: '2px 7px', borderRadius: 4, background: 'rgba(107,114,128,0.12)', border: '1px solid rgba(107,114,128,0.25)', color: '#6B7280', letterSpacing: '0.04em', fontStyle: 'italic' }}>BT</span>
          )}
        </div>

        {/* Row 2: Date, confirm, sweep */}
        <div style={{ display: 'flex', gap: 16, fontSize: 11, color: C.textSecondary, flexWrap: 'wrap' }}>
          <span>Date <span style={{ color: C.textPrimary, fontWeight: 700, fontFamily: 'JetBrains Mono, monospace' }}>{fmtDate(pos.trade_date)}</span></span>
          {pos.confirm_at && <span>Confirm <span style={{ color: C.textPrimary, fontWeight: 700, fontFamily: 'JetBrains Mono, monospace' }}>{fmtTime(pos.confirm_at)}</span></span>}
          {pos.swept_level_name && (
            <span style={{ color: '#F59E0B' }}>
              Swept <span style={{ fontWeight: 700 }}>{pos.swept_level_name}</span>
              {pos.swept_level != null && <span style={{ fontFamily: 'JetBrains Mono, monospace' }}> {fmtDollar(pos.swept_level)}</span>}
            </span>
          )}
        </div>

        {/* Row 3: Price levels */}
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <StatCell label="Limit" value={fmtDollar(pos.entry_price)} />
          {pos.fill_price != null && pos.status !== 'EXPIRED' && <StatCell label="Fill" value={fmtDollar(pos.fill_price)} valueColor={C.accentGreen} />}
          <StatCell label="Stop" value={fmtDollar(pos.stop_loss)} valueColor={C.accentRed} />
          <StatCell label="Target" value={fmtDollar(pos.target_price)} valueColor={C.accentGreen} />
          <StatCell label="R:R" value={`${fmt(pos.risk_reward, 1)}R`} valueColor={C.accentYellow} />
        </div>

        {/* Row 4: FVG + bias + discount */}
        <div style={{ display: 'flex', gap: 12, fontSize: 11, color: C.textSecondary, flexWrap: 'wrap', alignItems: 'center' }}>
          {(pos.fvg_low != null || pos.fvg_high != null) && (
            <span>FVG <span style={{ color: C.textPrimary, fontWeight: 700, fontFamily: 'JetBrains Mono, monospace' }}>{`${fmtDollar(pos.fvg_low)}–${fmtDollar(pos.fvg_high)}`}</span></span>
          )}
          {pos.displacement_atr != null && (
            <span>Disp ATR <span style={{ color: C.textPrimary, fontWeight: 700, fontFamily: 'JetBrains Mono, monospace' }}>{fmt(pos.displacement_atr)}</span></span>
          )}
          {pos.bias && (
            <span>
              Bias <span style={{ fontWeight: 700, color: C.textPrimary }}>{pos.bias}</span>
              {pos.bias_aligned != null && (
                <span style={{ marginLeft: 4, fontSize: 10 }}>{pos.bias_aligned ? '✅ aligned' : '⚠️ counter'}</span>
              )}
            </span>
          )}
          {pos.in_discount != null && (
            <span style={{ fontSize: 9, fontWeight: 700, padding: '2px 7px', borderRadius: 4, background: pos.in_discount ? 'rgba(34,197,94,0.12)' : 'rgba(107,114,128,0.12)', border: `1px solid ${pos.in_discount ? 'rgba(34,197,94,0.35)' : 'rgba(107,114,128,0.35)'}`, color: pos.in_discount ? C.accentGreen : C.textSecondary }}>
              {pos.in_discount ? 'DISCOUNT' : 'PREMIUM'}
            </span>
          )}
        </div>

        {/* Row 5a: Live data for OPEN/PENDING */}
        {!isClosed && (
          <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
            {pos.current_price != null && <StatCell label="Current" value={fmtDollar(pos.current_price)} />}
            <div style={{ flex: 2, minWidth: 100 }}>
              <div style={{ fontSize: 9, fontWeight: 700, color: C.textMuted, textTransform: 'uppercase', letterSpacing: '0.08em', marginBottom: 4 }}>Progress</div>
              <ProgressBar pct={pos.progress_pct} />
            </div>
            {pos.mfe_r != null && <StatCell label="MFE" value={`${fmt(pos.mfe_r)}R`} valueColor={C.accentGreen} />}
            {pos.mae_r != null && <StatCell label="MAE" value={`${fmt(pos.mae_r)}R`} valueColor={C.accentRed} />}
          </div>
        )}

        {/* Row 5b: Closed data — EXPIRED shows only reason + deadline */}
        {isClosed && pos.status === 'EXPIRED' && (
          <div style={{ display: 'flex', gap: 12, fontSize: 12, color: C.textSecondary, alignItems: 'center', flexWrap: 'wrap', background: C.innerRowBg, border: `1px solid ${C.cardBorder}`, borderRadius: 8, padding: '10px 14px' }}>
            <span style={{ fontWeight: 700, color: '#6B7280', textTransform: 'uppercase', letterSpacing: '0.04em' }}>{(pos.close_reason || 'EXPIRED').replace(/_/g, ' ')}</span>
            {pos.fill_deadline && (
              <span>Fill deadline <span style={{ color: C.textPrimary, fontWeight: 700, fontFamily: 'JetBrains Mono, monospace' }}>{styleTab === 'DAY' ? fmtTime(pos.fill_deadline) : fmtDate(pos.fill_deadline)}</span></span>
            )}
          </div>
        )}
        {isClosed && pos.status !== 'EXPIRED' && (
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <StatCell label="Exit" value={fmtDollar(pos.exit_price)} />
            <StatCell label="PnL %" value={`${(pos.pnl_pct ?? 0) >= 0 ? '+' : ''}${fmt(pos.pnl_pct)}%`} valueColor={isWin ? C.accentGreen : isLoss ? C.accentRed : C.textSecondary} />
            <StatCell label="PnL R" value={`${(pos.pnl_r ?? 0) >= 0 ? '+' : ''}${fmt(pos.pnl_r)}R`} valueColor={isWin ? C.accentGreen : isLoss ? C.accentRed : C.textSecondary} />
            {pos.mfe_r != null && <StatCell label="MFE" value={`${fmt(pos.mfe_r)}R`} valueColor={C.accentGreen} />}
            {pos.mae_r != null && <StatCell label="MAE" value={`${fmt(pos.mae_r)}R`} valueColor={C.accentRed} />}
          </div>
        )}

        {/* Row 6: Deadlines / footer */}
        <div style={{ display: 'flex', gap: 16, fontSize: 10, color: C.textMuted, flexWrap: 'wrap', borderTop: `1px solid ${C.cardBorder}`, paddingTop: 10 }}>
          {pos.filled_at && <span>Filled <span style={{ color: C.textSecondary, fontFamily: 'JetBrains Mono, monospace' }}>{fmtTime(pos.filled_at)}</span></span>}
          {styleTab === 'DAY' ? (
            <>
              {pos.fill_deadline && <span>Fill by <span style={{ color: C.textSecondary, fontFamily: 'JetBrains Mono, monospace' }}>{fmtTime(pos.fill_deadline)}</span></span>}
              {pos.exit_deadline && <span>Exit by <span style={{ color: C.textSecondary, fontFamily: 'JetBrains Mono, monospace' }}>{fmtTime(pos.exit_deadline)}</span></span>}
            </>
          ) : (
            <>
              {pos.fill_deadline && <span>Fill by <span style={{ color: C.textSecondary, fontFamily: 'JetBrains Mono, monospace' }}>{fmtDate(pos.fill_deadline)}</span></span>}
              {pos.hold_days != null && <span>Hold <span style={{ color: C.textSecondary, fontFamily: 'JetBrains Mono, monospace' }}>{pos.hold_days}d</span></span>}
            </>
          )}
          {isClosed && pos.closed_at && <span>Closed <span style={{ color: C.textSecondary, fontFamily: 'JetBrains Mono, monospace' }}>{fmtTime(pos.closed_at)}</span></span>}
          {isClosed && pos.close_reason && (
            <span style={{ marginLeft: 'auto', color: C.textSecondary, fontWeight: 600 }}>{pos.close_reason.replace(/_/g, ' ')}</span>
          )}
        </div>
      </div>
    </div>
  );
};

/* ── Stats Strip ───────────────────────────────── */
const StatsStrip: React.FC<{ rows: ICTPosition[] }> = ({ rows }) => {
  const closed = rows.filter(r => r.status === 'WIN' || r.status === 'LOSS');
  const wins = closed.filter(r => r.status === 'WIN');
  const total = closed.length;
  const winPct = total > 0 ? (wins.length / total) * 100 : 0;
  const avgR = total > 0 ? closed.reduce((s, r) => s + (r.pnl_r ?? 0), 0) / total : 0;
  const totalR = closed.reduce((s, r) => s + (r.pnl_r ?? 0), 0);

  const callRows = closed.filter(r => r.side === 'CALL');
  const putRows = closed.filter(r => r.side === 'PUT');
  const callWin = callRows.length > 0 ? (callRows.filter(r => r.status === 'WIN').length / callRows.length) * 100 : 0;
  const putWin = putRows.length > 0 ? (putRows.filter(r => r.status === 'WIN').length / putRows.length) * 100 : 0;

  const aligned = closed.filter(r => r.bias_aligned === true);
  const counter = closed.filter(r => r.bias_aligned === false);
  const alignWin = aligned.length > 0 ? (aligned.filter(r => r.status === 'WIN').length / aligned.length) * 100 : 0;
  const counterWin = counter.length > 0 ? (counter.filter(r => r.status === 'WIN').length / counter.length) * 100 : 0;

  return (
    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', background: C.cardBg, border: `1px solid ${C.cardBorder}`, borderRadius: 12, padding: '12px 16px' }}>
      <StatCell label="Trades" value={total} />
      <StatCell label="Win %" value={`${fmt(winPct, 1)}%`} valueColor={winPctColor(winPct)} />
      <StatCell label="Avg R" value={`${avgR >= 0 ? '+' : ''}${fmt(avgR)}R`} valueColor={avgR >= 0 ? C.accentGreen : C.accentRed} />
      <StatCell label="Total R" value={`${totalR >= 0 ? '+' : ''}${fmt(totalR)}R`} valueColor={totalR >= 0 ? C.accentGreen : C.accentRed} />
      <StatCell label={`CALL (${callRows.length})`} value={`${fmt(callWin, 0)}%`} valueColor={winPctColor(callWin)} />
      <StatCell label={`PUT (${putRows.length})`} value={`${fmt(putWin, 0)}%`} valueColor={winPctColor(putWin)} />
      <StatCell label={`Aligned (${aligned.length})`} value={`${fmt(alignWin, 0)}%`} valueColor={winPctColor(alignWin)} />
      <StatCell label={`Counter (${counter.length})`} value={`${fmt(counterWin, 0)}%`} valueColor={winPctColor(counterWin)} />
    </div>
  );
};

/* ── Section Header ────────────────────────────── */
const SectionHeader: React.FC<{ title: string; count: number; color?: string }> = ({ title, count, color }) => (
  <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 12 }}>
    <span style={{ fontSize: 13, fontWeight: 900, color: C.textPrimary, textTransform: 'uppercase', letterSpacing: '0.08em' }}>{title}</span>
    <span style={{ fontSize: 10, fontWeight: 700, padding: '2px 8px', borderRadius: 10, background: count > 0 ? `${color || 'rgba(59,130,246,0.12)'}` : C.innerRowBg, color: count > 0 ? (color ? C.textPrimary : '#3B82F6') : C.textMuted }}>
      {count}
    </span>
  </div>
);

const EmptyBox: React.FC<{ text: string }> = ({ text }) => (
  <div style={{ textAlign: 'center', padding: '32px 0', background: C.cardBg, border: `1px solid ${C.cardBorder}`, borderRadius: 12 }}>
    <p style={{ fontSize: 12, color: C.textMuted }}>{text}</p>
  </div>
);

/* ══════════════════════════════════════════════════
   ICT Gate — Main Component
   ══════════════════════════════════════════════════ */
const ICTGate: React.FC = () => {
  const [styleTab, setStyleTab] = useState<'DAY' | 'SWING'>('DAY');
  const [showBacktest, setShowBacktest] = useState(false);
  const [data, setData] = useState<ICTPosition[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchData = useCallback(async () => {
    const { data: rows, error: err } = await supabase
      .from('ict_positions')
      .select('*')
      .order('created_at', { ascending: false });
    if (err) {
      setError(err.message);
    } else {
      setData((rows || []).map(normalizeRow));
      setError(null);
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    fetchData();
    const iv = setInterval(fetchData, 60_000);
    return () => clearInterval(iv);
  }, [fetchData]);

  useEffect(() => {
    const h = () => fetchData();
    window.addEventListener('focus', h);
    return () => window.removeEventListener('focus', h);
  }, [fetchData]);

  const filtered = useMemo(() =>
    data.filter(r => r.style === styleTab && (showBacktest || !r.is_backtest)),
    [data, styleTab, showBacktest],
  );

  const active = useMemo(() =>
    filtered
      .filter(r => r.status === 'PENDING' || r.status === 'OPEN')
      .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()),
    [filtered],
  );

  const history = useMemo(() =>
    filtered
      .filter(r => ['WIN', 'LOSS', 'EXPIRED', 'MANUAL_CLOSE'].includes(r.status))
      .sort((a, b) => (b.closed_at ? new Date(b.closed_at).getTime() : 0) - (a.closed_at ? new Date(a.closed_at).getTime() : 0))
      .slice(0, 100),
    [filtered],
  );

  const statsRows = useMemo(() =>
    filtered.filter(r => r.status === 'WIN' || r.status === 'LOSS'),
    [filtered],
  );

  return (
    <div style={{ minHeight: '100vh', background: C.pageBg, color: C.textPrimary, fontFamily: 'Inter, sans-serif' }}>
      <style>{`@import url('https://fonts.googleapis.com/css2?family=JetBrains+Mono:wght@400;500;700;800;900&display=swap');
@keyframes ict-spin { to { transform: rotate(360deg); } }`}</style>

      <div style={{ maxWidth: 1600, margin: '0 auto', padding: '28px 32px', display: 'flex', flexDirection: 'column', gap: 20 }}>

        {/* ── Header ───────────────────────────── */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <div style={{ width: 40, height: 40, borderRadius: 10, background: 'rgba(139,92,246,0.15)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <span className="material-symbols-outlined" style={{ color: C.purple, fontSize: 22 }}>target</span>
            </div>
            <div>
              <h1 style={{ margin: 0, fontSize: 20, fontWeight: 900, color: C.textPrimary, letterSpacing: '-0.02em' }}>ICT Gate</h1>
              <p style={{ margin: 0, fontSize: 11, color: C.textMuted }}>ICT-based option entries &middot; Signal only</p>
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            {/* Day / Swing toggle */}
            <div style={{ display: 'flex', borderRadius: 8, border: `1px solid ${C.cardBorder}`, overflow: 'hidden' }}>
              {(['DAY', 'SWING'] as const).map(s => (
                <button key={s} onClick={() => setStyleTab(s)} style={{
                  padding: '6px 16px', fontSize: 11, fontWeight: 700, border: 'none', cursor: 'pointer',
                  background: styleTab === s ? 'rgba(139,92,246,0.15)' : C.innerRowBg,
                  color: styleTab === s ? C.purple : C.textMuted,
                  transition: 'all 0.15s', letterSpacing: '0.06em',
                }}>{s}</button>
              ))}
            </div>

            {/* Backtest toggle */}
            <label style={{ display: 'flex', alignItems: 'center', gap: 6, cursor: 'pointer', fontSize: 11, color: C.textSecondary }}>
              <button onClick={() => setShowBacktest(!showBacktest)} style={{
                width: 36, height: 20, borderRadius: 10, border: 'none', cursor: 'pointer',
                background: showBacktest ? 'rgba(139,92,246,0.5)' : C.innerRowBg,
                position: 'relative', transition: 'background 0.2s',
              }}>
                <span style={{
                  position: 'absolute', top: 2, width: 16, height: 16, borderRadius: '50%',
                  background: 'white', boxShadow: '0 1px 3px rgba(0,0,0,0.3)',
                  transition: 'left 0.2s', left: showBacktest ? 18 : 2,
                }} />
              </button>
              Show backtest
            </label>

            {/* Refresh */}
            <button onClick={fetchData} style={{
              padding: '6px 12px', borderRadius: 8, border: `1px solid ${C.cardBorder}`,
              background: C.innerRowBg, color: C.textSecondary, cursor: 'pointer',
              fontSize: 11, fontWeight: 700, display: 'flex', alignItems: 'center', gap: 4,
            }}>
              <span className="material-symbols-outlined" style={{ fontSize: 14 }}>refresh</span>
              Refresh
            </button>
          </div>
        </div>

        {/* ── Error ────────────────────────────── */}
        {error && (
          <div style={{ background: 'rgba(239,68,68,0.08)', border: '1px solid rgba(239,68,68,0.35)', borderRadius: 12, padding: '12px 18px', display: 'flex', alignItems: 'center', gap: 10 }}>
            <span style={{ fontSize: 18 }}>⚠️</span>
            <div style={{ flex: 1 }}>
              <div style={{ fontSize: 13, fontWeight: 700, color: C.accentRed }}>Error</div>
              <div style={{ fontSize: 11, color: 'rgba(239,68,68,0.7)' }}>{error}</div>
            </div>
            <button onClick={fetchData} style={{ background: 'rgba(239,68,68,0.12)', border: '1px solid rgba(239,68,68,0.4)', borderRadius: 8, padding: '6px 14px', cursor: 'pointer', color: C.accentRed, fontSize: 11, fontWeight: 700 }}>Retry</button>
          </div>
        )}

        {/* ── Stats strip ──────────────────────── */}
        {statsRows.length > 0 && <StatsStrip rows={statsRows} />}

        {/* ── Loading ──────────────────────────── */}
        {loading ? (
          <div style={{ textAlign: 'center', padding: '64px 0' }}>
            <div style={{ width: 32, height: 32, border: `2px solid ${C.cardBorder}`, borderTopColor: C.purple, borderRadius: '50%', animation: 'ict-spin 0.8s linear infinite', margin: '0 auto 12px' }} />
            <p style={{ fontSize: 12, color: C.textMuted }}>Loading ICT positions...</p>
          </div>
        ) : (
          <>
            {/* ── Active ───────────────────────── */}
            <div>
              <SectionHeader title="Active" count={active.length} />
              {active.length === 0
                ? <EmptyBox text="No active positions" />
                : <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>{active.map(p => <ICTCard key={p.id} pos={p} styleTab={styleTab} />)}</div>}
            </div>

            {/* ── History ──────────────────────── */}
            <div>
              <SectionHeader title="History" count={history.length} color="rgba(107,114,128,0.12)" />
              {history.length === 0
                ? <EmptyBox text="No history yet" />
                : <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>{history.map(p => <ICTCard key={p.id} pos={p} styleTab={styleTab} />)}</div>}
            </div>
          </>
        )}

        {/* ── Footer ───────────────────────────── */}
        <div style={{ textAlign: 'center', paddingTop: 16, borderTop: `1px solid ${C.cardBorder}` }}>
          <p style={{ margin: 0, fontSize: 10, color: C.textMuted, textTransform: 'uppercase', letterSpacing: '0.1em' }}>
            ICT Gate &middot; Signal Only &middot; Refreshes every 60s
          </p>
        </div>
      </div>
    </div>
  );
};

export default ICTGate;
