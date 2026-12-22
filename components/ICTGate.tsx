import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { supabase } from '../services/supabase';

/* ══════════════════════════════════════════════════
   Colors & Fonts (matches Iron Gate Day)
   ══════════════════════════════════════════════════ */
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
  amber: '#F59E0B',
} as const;
const MONO = "'JetBrains Mono','SF Mono','Fira Code',monospace";
const SANS = "'Inter',-apple-system,BlinkMacSystemFont,sans-serif";

/* ══════════════════════════════════════════════════
   Types
   ══════════════════════════════════════════════════ */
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
  sweep_extreme: number | null;
  mss_level: number | null;
  entry_price: number | null;
  fill_price: number | null;
  filled_at: string | null;
  stop_loss: number | null;
  target_price: number | null;
  risk_reward: number | null;
  dol_price: number | null;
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
  exit_price: number | null;
  pnl_pct: number | null;
  pnl_r: number | null;
  close_reason: string | null;
  closed_at: string | null;
  created_at: string;
}

type DateRange = 'today' | '7d' | '30d' | 'all';

/* ══════════════════════════════════════════════════
   Label Maps
   ══════════════════════════════════════════════════ */
const SETUP_LABELS: Record<string, string> = {
  SB_ORL_SWEEP: 'Opening-range low sweep',
  SB_ORH_SWEEP: 'Opening-range high sweep',
  SB_PDL_SWEEP: 'Prior-day low sweep',
  SB_PDH_SWEEP: 'Prior-day high sweep',
  TS_L20_SWEEP: '20-bar low sweep',
  TS_H20_SWEEP: '20-bar high sweep',
};

const CLOSE_REASON_LABELS: Record<string, string> = {
  TARGET_HIT: 'Target hit',
  STOP_LOSS: 'Stopped out',
  TIME_EXIT: 'Time exit',
  NOT_FILLED: 'Not filled',
  FVG_INVALIDATED: 'FVG broke before fill',
  TARGET_BEFORE_FILL: 'Ran to target before fill',
};

/* ══════════════════════════════════════════════════
   Helpers
   ══════════════════════════════════════════════════ */
function pf(v: unknown): number | null {
  if (v == null) return null;
  const n = typeof v === 'number' ? v : parseFloat(String(v));
  return isNaN(n) ? null : n;
}
function fmt(n: number | null | undefined, d = 2): string {
  if (n == null) return '\u2014';
  return n.toFixed(d);
}
function fmtDollar(n: number | null | undefined): string {
  if (n == null) return '\u2014';
  return `$${Number(n).toFixed(2)}`;
}

/** confirm_at / filled_at are already ET wall-clock — do NOT timezone-convert */
function fmtTime(iso: string | null): string {
  if (!iso) return '\u2014';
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
  if (!iso) return '\u2014';
  const d = new Date(iso + 'T00:00:00');
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

function fmtDateFull(iso: string | null): string {
  if (!iso) return '\u2014';
  const d = new Date(iso + 'T00:00:00');
  return d.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' });
}

function normalizeRow(raw: any): ICTPosition {
  return {
    ...raw,
    entry_price: pf(raw.entry_price),
    fill_price: pf(raw.fill_price),
    stop_loss: pf(raw.stop_loss),
    target_price: pf(raw.target_price),
    risk_reward: pf(raw.risk_reward),
    dol_price: pf(raw.dol_price),
    fvg_low: pf(raw.fvg_low),
    fvg_high: pf(raw.fvg_high),
    displacement_atr: pf(raw.displacement_atr),
    current_price: pf(raw.current_price),
    progress_pct: pf(raw.progress_pct),
    mfe_r: pf(raw.mfe_r),
    mae_r: pf(raw.mae_r),
    swept_level: pf(raw.swept_level),
    sweep_extreme: pf(raw.sweep_extreme),
    mss_level: pf(raw.mss_level),
    exit_price: pf(raw.exit_price),
    pnl_pct: pf(raw.pnl_pct),
    pnl_r: pf(raw.pnl_r),
  };
}

function dateRangeStart(range: DateRange): string | null {
  if (range === 'all') return null;
  const d = new Date();
  if (range === 'today') { /* today only */ }
  else if (range === '7d') d.setDate(d.getDate() - 7);
  else if (range === '30d') d.setDate(d.getDate() - 30);
  return d.toISOString().slice(0, 10);
}

function setupLabel(raw: string): string {
  return SETUP_LABELS[raw] || raw.replace(/_/g, ' ');
}

function closeReasonLabel(raw: string | null): string {
  if (!raw) return '';
  return CLOSE_REASON_LABELS[raw] || raw.replace(/_/g, ' ');
}

/** Countdown string from now to deadline */
function countdown(deadline: string | null): string {
  if (!deadline) return '';
  const ms = new Date(deadline).getTime() - Date.now();
  if (ms <= 0) return 'Expired';
  const mins = Math.floor(ms / 60000);
  if (mins < 60) return `${mins}m left`;
  const hrs = Math.floor(mins / 60);
  const rm = mins % 60;
  return `${hrs}h ${rm}m left`;
}

/* ══════════════════════════════════════════════════
   URL Query Param helpers
   ══════════════════════════════════════════════════ */
function readParams(): Record<string, string> {
  const p: Record<string, string> = {};
  new URLSearchParams(window.location.search).forEach((v, k) => { p[k] = v; });
  return p;
}

function writeParams(obj: Record<string, string | undefined>) {
  const sp = new URLSearchParams(window.location.search);
  for (const [k, v] of Object.entries(obj)) {
    if (v === undefined || v === '' || v === 'all' || v === '7d' || (k === 'hideUnfilled' && v === '0') || (k === 'setups' && v === '')) {
      sp.delete(k);
    } else {
      sp.set(k, v);
    }
  }
  const qs = sp.toString();
  const url = qs ? `${window.location.pathname}?${qs}` : window.location.pathname;
  window.history.replaceState(null, '', url);
}

/* ══════════════════════════════════════════════════
   Small UI Pieces
   ══════════════════════════════════════════════════ */
const Badge: React.FC<{ label: string; bg: string; border: string; color: string; muted?: boolean }> = ({ label, bg, border, color, muted }) => (
  <span style={{ fontSize: 9, fontWeight: 700, padding: '2px 7px', borderRadius: 4, background: bg, border: `1px solid ${border}`, color, textTransform: 'uppercase', letterSpacing: '0.06em', opacity: muted ? 0.6 : 1 }}>
    {label}
  </span>
);

const SideBadge: React.FC<{ side: string }> = ({ side }) => {
  const call = side === 'CALL';
  return <Badge label={side} bg={call ? 'rgba(34,197,94,0.12)' : 'rgba(239,68,68,0.12)'} border={call ? 'rgba(34,197,94,0.35)' : 'rgba(239,68,68,0.35)'} color={call ? C.accentGreen : C.accentRed} />;
};

const TrendBadge: React.FC<{ aligned: boolean | null }> = ({ aligned }) => {
  if (aligned == null) return null;
  return aligned
    ? <Badge label="With trend" bg="rgba(34,197,94,0.12)" border="rgba(34,197,94,0.35)" color={C.accentGreen} />
    : <Badge label="Counter-trend" bg="rgba(245,158,11,0.12)" border="rgba(245,158,11,0.35)" color={C.amber} />;
};

const ZoneBadge: React.FC<{ inDiscount: boolean | null }> = ({ inDiscount }) => {
  if (inDiscount == null) return null;
  return inDiscount
    ? <Badge label="Discount" bg="rgba(34,197,94,0.12)" border="rgba(34,197,94,0.35)" color={C.accentGreen} />
    : <Badge label="Premium" bg="rgba(107,114,128,0.12)" border="rgba(107,114,128,0.35)" color={C.textSecondary} />;
};

const ResultBadge: React.FC<{ status: string; closeReason?: string | null }> = ({ status, closeReason }) => {
  const cfg: Record<string, { bg: string; border: string; color: string; label: string }> = {
    PENDING:      { bg: 'rgba(245,158,11,0.12)', border: 'rgba(245,158,11,0.35)', color: C.amber, label: 'Waiting for fill' },
    OPEN:         { bg: 'rgba(59,130,246,0.12)', border: 'rgba(59,130,246,0.35)', color: C.blue, label: 'In trade' },
    WIN:          { bg: 'rgba(34,197,94,0.12)', border: 'rgba(34,197,94,0.35)', color: C.accentGreen, label: 'WIN' },
    LOSS:         { bg: 'rgba(239,68,68,0.12)', border: 'rgba(239,68,68,0.35)', color: C.accentRed, label: 'LOSS' },
    EXPIRED:      { bg: 'rgba(107,114,128,0.12)', border: 'rgba(107,114,128,0.35)', color: '#6B7280', label: 'EXPIRED' },
    MANUAL_CLOSE: { bg: 'rgba(107,114,128,0.12)', border: 'rgba(107,114,128,0.35)', color: '#6B7280', label: 'CLOSED' },
  };
  const c = cfg[status] || cfg.EXPIRED;
  return (
    <div style={{ display: 'inline-flex', flexDirection: 'column', alignItems: 'center', gap: 2 }}>
      <Badge label={c.label} bg={c.bg} border={c.border} color={c.color} />
      {closeReason && <span style={{ fontSize: 8, color: C.textMuted, fontFamily: SANS }}>{closeReasonLabel(closeReason)}</span>}
    </div>
  );
};

const ProgressBar: React.FC<{ pct: number | null }> = ({ pct }) => {
  const v = Math.max(0, Math.min(100, pct ?? 0));
  const color = v >= 80 ? C.accentGreen : v >= 40 ? C.accentYellow : C.accentRed;
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 80 }}>
      <div style={{ flex: 1, height: 4, background: C.innerRowBg, borderRadius: 2, overflow: 'hidden' }}>
        <div style={{ width: `${v}%`, height: '100%', background: color, borderRadius: 2, transition: 'width 0.3s' }} />
      </div>
      <span style={{ fontSize: 10, fontWeight: 700, fontFamily: MONO, color, minWidth: 28, textAlign: 'right' }}>{fmt(v, 0)}%</span>
    </div>
  );
};

/* ── Stat Tile (for stats strip) ── */
const StatTile: React.FC<{ label: string; value: React.ReactNode; color?: string; small?: boolean }> = ({ label, value, color, small }) => (
  <div style={{ flex: 1, background: C.innerRowBg, border: `1px solid ${C.cardBorder}`, borderRadius: 8, padding: small ? '6px 8px' : '10px 12px', textAlign: 'center', minWidth: small ? 100 : 70 }}>
    <div style={{ fontSize: 9, fontWeight: 700, color: C.textMuted, textTransform: 'uppercase', letterSpacing: '0.08em', marginBottom: small ? 2 : 4, fontFamily: SANS }}>{label}</div>
    <div style={{ fontSize: small ? 12 : 16, fontWeight: 900, fontFamily: MONO, color: color || C.textPrimary }}>{value}</div>
  </div>
);

/* ── Segmented control ── */
const Segmented: React.FC<{ options: { id: string; label: string }[]; value: string; onChange: (id: string) => void; color?: string }> =
  ({ options, value, onChange, color = C.purple }) => (
    <div style={{ display: 'flex', borderRadius: 8, border: `1px solid ${C.cardBorder}`, overflow: 'hidden' }}>
      {options.map(o => (
        <button key={o.id} onClick={() => onChange(o.id)} style={{
          padding: '6px 16px', fontSize: 11, fontWeight: 700, border: 'none', cursor: 'pointer',
          background: value === o.id ? `${color}22` : C.innerRowBg,
          color: value === o.id ? color : C.textMuted,
          transition: 'all 0.15s', letterSpacing: '0.06em', fontFamily: MONO,
        }}>{o.label}</button>
      ))}
    </div>
  );

/* ── Filter chip ── */
const Chip: React.FC<{ label: string; onRemove: () => void }> = ({ label, onRemove }) => (
  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, padding: '3px 10px', borderRadius: 6, background: `${C.purple}18`, border: `1px solid ${C.purple}40`, fontSize: 10, fontWeight: 600, color: C.purple, fontFamily: SANS }}>
    {label}
    <button onClick={onRemove} style={{ background: 'none', border: 'none', cursor: 'pointer', color: C.purple, padding: 0, lineHeight: 1, fontSize: 13, fontWeight: 700 }}>&times;</button>
  </span>
);

/* ══════════════════════════════════════════════════
   Filter Bar
   ══════════════════════════════════════════════════ */
interface Filters {
  dateRange: DateRange;
  side: string;
  trend: string;
  zone: string;
  setups: string[];
  outcome: string;
  hideUnfilled: boolean;
}

const DEFAULT_FILTERS: Filters = {
  dateRange: '7d', side: 'all', trend: 'all', zone: 'all',
  setups: [], outcome: 'all', hideUnfilled: false,
};

function filtersFromParams(): Filters {
  const p = readParams();
  return {
    dateRange: (['today', '7d', '30d', 'all'].includes(p.dateRange) ? p.dateRange : '7d') as DateRange,
    side: p.side || 'all',
    trend: p.trend || 'all',
    zone: p.zone || 'all',
    setups: p.setups ? p.setups.split(',') : [],
    outcome: p.outcome || 'all',
    hideUnfilled: p.hideUnfilled === '1',
  };
}

function filtersToParams(f: Filters) {
  writeParams({
    dateRange: f.dateRange === '7d' ? undefined : f.dateRange,
    side: f.side === 'all' ? undefined : f.side,
    trend: f.trend === 'all' ? undefined : f.trend,
    zone: f.zone === 'all' ? undefined : f.zone,
    setups: f.setups.length > 0 ? f.setups.join(',') : undefined,
    outcome: f.outcome === 'all' ? undefined : f.outcome,
    hideUnfilled: f.hideUnfilled ? '1' : undefined,
  });
}

function countActiveFilters(f: Filters): number {
  let n = 0;
  if (f.dateRange !== '7d') n++;
  if (f.side !== 'all') n++;
  if (f.trend !== 'all') n++;
  if (f.zone !== 'all') n++;
  if (f.setups.length > 0) n++;
  if (f.outcome !== 'all') n++;
  if (f.hideUnfilled) n++;
  return n;
}

const FilterPill: React.FC<{ label: string; value: string; options: { id: string; label: string }[]; onChange: (v: string) => void }> =
  ({ label, value, options, onChange }) => (
    <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
      <span style={{ fontSize: 10, fontWeight: 600, color: C.textMuted, fontFamily: SANS, whiteSpace: 'nowrap' }}>{label}</span>
      <div style={{ display: 'flex', borderRadius: 6, border: `1px solid ${C.cardBorder}`, overflow: 'hidden' }}>
        {options.map(o => (
          <button key={o.id} onClick={() => onChange(o.id)} style={{
            padding: '4px 10px', fontSize: 10, fontWeight: 600, border: 'none', cursor: 'pointer',
            background: value === o.id ? `${C.purple}20` : 'transparent',
            color: value === o.id ? C.purple : C.textMuted,
            fontFamily: SANS, transition: 'all 0.15s',
          }}>{o.label}</button>
        ))}
      </div>
    </div>
  );

const SetupDropdown: React.FC<{ allSetups: string[]; selected: string[]; onChange: (s: string[]) => void }> = ({ allSetups, selected, onChange }) => {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const h = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false); };
    document.addEventListener('mousedown', h);
    return () => document.removeEventListener('mousedown', h);
  }, [open]);

  const toggle = (s: string) => {
    onChange(selected.includes(s) ? selected.filter(x => x !== s) : [...selected, s]);
  };

  return (
    <div ref={ref} style={{ position: 'relative', display: 'flex', alignItems: 'center', gap: 4 }}>
      <span style={{ fontSize: 10, fontWeight: 600, color: C.textMuted, fontFamily: SANS }}>Setup</span>
      <button onClick={() => setOpen(!open)} style={{
        padding: '4px 10px', fontSize: 10, fontWeight: 600, borderRadius: 6,
        border: `1px solid ${selected.length > 0 ? C.purple + '60' : C.cardBorder}`,
        background: selected.length > 0 ? `${C.purple}15` : 'transparent',
        color: selected.length > 0 ? C.purple : C.textMuted,
        cursor: 'pointer', fontFamily: SANS, display: 'flex', alignItems: 'center', gap: 4,
      }}>
        {selected.length > 0 ? `${selected.length} selected` : 'All'}
        <span style={{ fontSize: 8 }}>{open ? '\u25B2' : '\u25BC'}</span>
      </button>
      {open && (
        <div style={{
          position: 'absolute', top: '100%', left: 0, marginTop: 4, zIndex: 50,
          background: C.cardBg, border: `1px solid ${C.cardBorder}`, borderRadius: 8,
          padding: 6, minWidth: 220, boxShadow: '0 8px 32px rgba(0,0,0,0.5)',
        }}>
          {allSetups.map(s => (
            <label key={s} style={{
              display: 'flex', alignItems: 'center', gap: 8, padding: '6px 8px', borderRadius: 4,
              cursor: 'pointer', fontSize: 11, color: C.textPrimary, fontFamily: SANS,
            }}
              onMouseEnter={e => (e.currentTarget.style.background = C.innerRowBg)}
              onMouseLeave={e => (e.currentTarget.style.background = 'transparent')}
            >
              <input type="checkbox" checked={selected.includes(s)} onChange={() => toggle(s)}
                style={{ accentColor: C.purple, width: 14, height: 14 }} />
              {setupLabel(s)}
            </label>
          ))}
          {allSetups.length === 0 && <div style={{ padding: 8, fontSize: 11, color: C.textMuted }}>No setups found</div>}
        </div>
      )}
    </div>
  );
};

/* ══════════════════════════════════════════════════
   Stats Strip
   ══════════════════════════════════════════════════ */
const StatsStrip: React.FC<{ allRows: ICTPosition[] }> = ({ allRows }) => {
  const filled = allRows.filter(r => r.fill_price != null && (r.status === 'WIN' || r.status === 'LOSS'));
  const wins = filled.filter(r => r.status === 'WIN');
  const losses = filled.filter(r => r.status === 'LOSS');
  const expired = allRows.filter(r => r.status === 'EXPIRED');
  const n = filled.length;
  const winPct = n > 0 ? (wins.length / n) * 100 : 0;
  const avgR = n > 0 ? filled.reduce((s, r) => s + (r.pnl_r ?? 0), 0) / n : 0;
  const totalR = filled.reduce((s, r) => s + (r.pnl_r ?? 0), 0);
  const posR = filled.filter(r => (r.pnl_r ?? 0) > 0).reduce((s, r) => s + (r.pnl_r ?? 0), 0);
  const negR = Math.abs(filled.filter(r => (r.pnl_r ?? 0) < 0).reduce((s, r) => s + (r.pnl_r ?? 0), 0));
  const pf = negR > 0 ? posR / negR : null;

  const colorR = (v: number) => v >= 0 ? C.accentGreen : C.accentRed;
  const colorW = (v: number) => v >= 50 ? C.accentGreen : C.accentRed;

  // Breakdown groups
  const groups: { label: string; rows: ICTPosition[] }[] = [
    { label: 'With trend', rows: filled.filter(r => r.bias_aligned === true) },
    { label: 'Counter-trend', rows: filled.filter(r => r.bias_aligned === false) },
    { label: 'CALL', rows: filled.filter(r => r.side === 'CALL') },
    { label: 'PUT', rows: filled.filter(r => r.side === 'PUT') },
  ];

  return (
    <div style={{ background: C.cardBg, border: `1px solid ${C.cardBorder}`, borderRadius: 12, padding: '14px 16px', display: 'flex', flexDirection: 'column', gap: 10 }}>
      {/* Main tiles */}
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <StatTile label="Trades" value={n} />
        <StatTile label="Win %" value={n > 0 ? `${fmt(winPct, 1)}%` : '\u2014'} color={n > 0 ? colorW(winPct) : C.textMuted} />
        <StatTile label="Avg R" value={n > 0 ? `${avgR >= 0 ? '+' : ''}${fmt(avgR)}R` : '\u2014'} color={n > 0 ? colorR(avgR) : C.textMuted} />
        <StatTile label="Total R" value={n > 0 ? `${totalR >= 0 ? '+' : ''}${fmt(totalR)}R` : '\u2014'} color={n > 0 ? colorR(totalR) : C.textMuted} />
        <StatTile label="Profit Factor" value={pf != null ? fmt(pf, 2) : '\u2014'} color={pf != null && pf >= 1 ? C.accentGreen : pf != null ? C.accentRed : C.textMuted} />
      </div>

      {/* Sub-line */}
      <div style={{ fontSize: 10, color: C.textMuted, fontFamily: SANS, display: 'flex', gap: 12, flexWrap: 'wrap' }}>
        <span>Signals <span style={{ color: C.textSecondary, fontWeight: 700, fontFamily: MONO }}>{allRows.length}</span></span>
        <span>Filled <span style={{ color: C.textSecondary, fontWeight: 700, fontFamily: MONO }}>{n}</span></span>
        <span>Expired <span style={{ color: C.textSecondary, fontWeight: 700, fontFamily: MONO }}>{expired.length}</span></span>
      </div>

      {/* Breakdown row */}
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        {groups.map(g => {
          const gn = g.rows.length;
          const gw = gn > 0 ? (g.rows.filter(r => r.status === 'WIN').length / gn) * 100 : 0;
          const gr = g.rows.reduce((s, r) => s + (r.pnl_r ?? 0), 0);
          return (
            <StatTile key={g.label} small label={g.label}
              value={gn > 0
                ? <span>{gn} trades &middot; <span style={{ color: colorW(gw) }}>{fmt(gw, 0)}%</span> &middot; <span style={{ color: colorR(gr) }}>{gr >= 0 ? '+' : ''}{fmt(gr)}R</span></span>
                : <span style={{ color: C.textMuted }}>\u2014</span>
              }
            />
          );
        })}
      </div>
    </div>
  );
};

/* ══════════════════════════════════════════════════
   Active Cards (compact, 2 per row)
   ══════════════════════════════════════════════════ */
const ActiveCard: React.FC<{ pos: ICTPosition; styleTab: 'DAY' | 'SWING' }> = ({ pos, styleTab }) => {
  const isPending = pos.status === 'PENDING';
  const borderColor = isPending ? `${C.amber}40` : `${C.blue}40`;

  return (
    <div style={{ flex: '1 1 calc(50% - 6px)', minWidth: 280, background: C.cardBg, border: `1px solid ${borderColor}`, borderRadius: 10, padding: '14px 16px', display: 'flex', flexDirection: 'column', gap: 10 }}>
      {/* Row 1: Symbol + badges */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
        <span style={{ fontSize: 18, fontWeight: 900, fontFamily: MONO, color: C.textPrimary }}>{pos.symbol}</span>
        <SideBadge side={pos.side} />
        <ResultBadge status={pos.status} />
        <TrendBadge aligned={pos.bias_aligned} />
      </div>

      {/* Row 2: Setup + date */}
      <div style={{ fontSize: 10, color: C.textSecondary, fontFamily: SANS, display: 'flex', gap: 10, flexWrap: 'wrap' }}>
        <span style={{ color: C.purple, fontWeight: 700 }}>{setupLabel(pos.setup)}</span>
        <span>{fmtDate(pos.trade_date)} {pos.confirm_at ? fmtTime(pos.confirm_at) : ''}</span>
      </div>

      {/* Row 3: Price levels */}
      {isPending ? (
        <div style={{ display: 'flex', gap: 12, fontSize: 11, fontFamily: MONO, color: C.textSecondary, flexWrap: 'wrap' }}>
          <span>Limit <span style={{ color: C.textPrimary, fontWeight: 700 }}>{fmtDollar(pos.entry_price)}</span></span>
          <span>FVG <span style={{ color: C.textPrimary, fontWeight: 700 }}>{fmtDollar(pos.fvg_low)}\u2013{fmtDollar(pos.fvg_high)}</span></span>
          <span>Stop <span style={{ color: C.accentRed, fontWeight: 700 }}>{fmtDollar(pos.stop_loss)}</span></span>
          <span>Target <span style={{ color: C.accentGreen, fontWeight: 700 }}>{fmtDollar(pos.target_price)}</span></span>
        </div>
      ) : (
        <div style={{ display: 'flex', gap: 12, fontSize: 11, fontFamily: MONO, color: C.textSecondary, flexWrap: 'wrap' }}>
          <span>Fill <span style={{ color: C.accentGreen, fontWeight: 700 }}>{fmtDollar(pos.fill_price)}</span></span>
          <span>Stop <span style={{ color: C.accentRed, fontWeight: 700 }}>{fmtDollar(pos.stop_loss)}</span></span>
          <span>Target <span style={{ color: C.accentGreen, fontWeight: 700 }}>{fmtDollar(pos.target_price)}</span></span>
          <span>Now <span style={{ color: C.textPrimary, fontWeight: 700 }}>{fmtDollar(pos.current_price)}</span></span>
        </div>
      )}

      {/* Row 4: Progress / Countdown */}
      {isPending ? (
        <div style={{ fontSize: 10, color: C.amber, fontWeight: 700, fontFamily: MONO }}>
          Fill by {styleTab === 'DAY' ? fmtTime(pos.fill_deadline) : fmtDate(pos.fill_deadline)} &middot; {countdown(pos.fill_deadline)}
        </div>
      ) : (
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <div style={{ flex: 1 }}><ProgressBar pct={pos.progress_pct} /></div>
          {pos.pnl_r != null && (
            <span style={{ fontSize: 12, fontWeight: 900, fontFamily: MONO, color: (pos.pnl_r ?? 0) >= 0 ? C.accentGreen : C.accentRed }}>
              {(pos.pnl_r ?? 0) >= 0 ? '+' : ''}{fmt(pos.pnl_r)}R
            </span>
          )}
          {pos.exit_deadline && (
            <span style={{ fontSize: 9, color: C.textMuted, fontFamily: MONO }}>Exit {styleTab === 'DAY' ? fmtTime(pos.exit_deadline) : fmtDate(pos.exit_deadline)}</span>
          )}
        </div>
      )}
    </div>
  );
};

/* ══════════════════════════════════════════════════
   History Table with Day Groups + Expandable Rows
   ══════════════════════════════════════════════════ */
const HistoryRow: React.FC<{ pos: ICTPosition; styleTab: 'DAY' | 'SWING'; expanded: boolean; onToggle: () => void }> = ({ pos, styleTab, expanded, onToggle }) => {
  const isExpired = pos.status === 'EXPIRED' || pos.status === 'MANUAL_CLOSE';
  const opacity = isExpired ? 0.55 : 1;
  const pnlColor = pos.status === 'WIN' ? C.accentGreen : pos.status === 'LOSS' ? C.accentRed : C.textMuted;

  return (
    <>
      <tr onClick={onToggle} style={{ cursor: 'pointer', opacity, transition: 'background 0.15s' }}
        onMouseEnter={e => (e.currentTarget.style.background = C.innerRowBg)}
        onMouseLeave={e => (e.currentTarget.style.background = 'transparent')}
      >
        <td style={TD}>{pos.confirm_at ? fmtTime(pos.confirm_at) : '\u2014'}</td>
        <td style={{ ...TD, fontWeight: 700, color: C.textPrimary }}>{pos.symbol}</td>
        <td style={TD}><SideBadge side={pos.side} /></td>
        <td style={{ ...TD, fontSize: 10 }}>{setupLabel(pos.setup)}</td>
        <td style={TD}><TrendBadge aligned={pos.bias_aligned} /></td>
        <td style={TD}><ZoneBadge inDiscount={pos.in_discount} /></td>
        <td style={{ ...TD, fontFamily: MONO, fontSize: 11 }}>
          {fmtDollar(pos.entry_price)}
          {pos.fill_price != null && <span style={{ color: C.textMuted }}> {'\u2192'} </span>}
          {pos.fill_price != null && <span style={{ color: C.accentGreen }}>{fmtDollar(pos.fill_price)}</span>}
        </td>
        <td style={{ ...TD, fontFamily: MONO, fontSize: 11, color: C.accentRed }}>{fmtDollar(pos.stop_loss)}</td>
        <td style={{ ...TD, fontFamily: MONO, fontSize: 11, color: C.accentGreen }}>{fmtDollar(pos.target_price)}</td>
        <td style={{ ...TD, fontFamily: MONO, fontSize: 11, color: C.accentYellow }}>{pos.risk_reward != null ? `${fmt(pos.risk_reward, 1)}R` : '\u2014'}</td>
        <td style={TD}><ResultBadge status={pos.status} closeReason={pos.close_reason} /></td>
        <td style={{ ...TD, fontFamily: MONO, fontSize: 12, fontWeight: 700, color: pnlColor, textAlign: 'right' }}>
          {isExpired ? '\u2014' : pos.pnl_r != null ? `${(pos.pnl_r ?? 0) >= 0 ? '+' : ''}${fmt(pos.pnl_r)}R` : '\u2014'}
        </td>
      </tr>
      {expanded && (
        <tr>
          <td colSpan={12} style={{ padding: 0 }}>
            <div style={{ background: C.innerRowBg, borderTop: `1px solid ${C.cardBorder}`, borderBottom: `1px solid ${C.cardBorder}`, padding: '12px 16px', display: 'flex', gap: 24, flexWrap: 'wrap', fontSize: 11, fontFamily: SANS, color: C.textSecondary }}>
              {pos.swept_level_name && <Detail label="Swept level" value={`${pos.swept_level_name} ${fmtDollar(pos.swept_level)}`} />}
              {pos.sweep_extreme != null && <Detail label="Sweep extreme" value={fmtDollar(pos.sweep_extreme)} />}
              {pos.mss_level != null && <Detail label="MSS level" value={fmtDollar(pos.mss_level)} />}
              {(pos.fvg_low != null || pos.fvg_high != null) && <Detail label="FVG" value={`${fmtDollar(pos.fvg_low)} \u2013 ${fmtDollar(pos.fvg_high)}`} />}
              {pos.displacement_atr != null && <Detail label="Displacement ATR" value={fmt(pos.displacement_atr)} />}
              {pos.bias && <Detail label="Bias" value={pos.bias} />}
              {pos.dol_price != null && <Detail label="DOL price" value={fmtDollar(pos.dol_price)} />}
              {pos.mfe_r != null && <Detail label="MFE" value={`${fmt(pos.mfe_r)}R`} color={C.accentGreen} />}
              {pos.mae_r != null && <Detail label="MAE" value={`${fmt(pos.mae_r)}R`} color={C.accentRed} />}
              {pos.pnl_pct != null && <Detail label="PnL %" value={`${(pos.pnl_pct ?? 0) >= 0 ? '+' : ''}${fmt(pos.pnl_pct)}%`} color={(pos.pnl_pct ?? 0) >= 0 ? C.accentGreen : C.accentRed} />}
              {pos.filled_at && <Detail label="Filled at" value={fmtTime(pos.filled_at)} />}
              {pos.closed_at && <Detail label="Closed at" value={fmtTime(pos.closed_at)} />}
              {pos.fill_deadline && <Detail label="Fill deadline" value={styleTab === 'DAY' ? fmtTime(pos.fill_deadline) : fmtDate(pos.fill_deadline)} />}
              {pos.exit_deadline && <Detail label="Exit deadline" value={styleTab === 'DAY' ? fmtTime(pos.exit_deadline) : fmtDate(pos.exit_deadline)} />}
            </div>
          </td>
        </tr>
      )}
    </>
  );
};

const Detail: React.FC<{ label: string; value: string; color?: string }> = ({ label, value, color }) => (
  <div>
    <span style={{ color: C.textMuted, fontSize: 10, fontWeight: 600 }}>{label}</span>
    <div style={{ fontWeight: 700, fontFamily: MONO, color: color || C.textPrimary, fontSize: 12 }}>{value}</div>
  </div>
);

const TD: React.CSSProperties = {
  padding: '8px 10px', fontSize: 11, fontFamily: SANS, color: C.textSecondary,
  borderBottom: `1px solid ${C.cardBorder}30`, whiteSpace: 'nowrap',
};

const TH: React.CSSProperties = {
  padding: '8px 10px', fontSize: 9, fontWeight: 800, color: C.textMuted,
  textTransform: 'uppercase', letterSpacing: '0.08em', fontFamily: SANS,
  borderBottom: `1px solid ${C.cardBorder}`,
  position: 'sticky' as const, top: 0, background: C.cardBg, zIndex: 2,
};

/* ══════════════════════════════════════════════════
   ICT Gate — Main Component
   ══════════════════════════════════════════════════ */
const ICTGate: React.FC = () => {
  const [styleTab, setStyleTab] = useState<'DAY' | 'SWING'>('DAY');
  const [dataMode, setDataMode] = useState<'live' | 'backtest'>('live');
  const [data, setData] = useState<ICTPosition[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [filters, setFilters] = useState<Filters>(filtersFromParams);
  const [expandedRow, setExpandedRow] = useState<string | null>(null);
  const [visibleCount, setVisibleCount] = useState(50);
  const [filtersOpen, setFiltersOpen] = useState(true); // desktop open by default

  const updateFilter = useCallback((patch: Partial<Filters>) => {
    setFilters(prev => {
      const next = { ...prev, ...patch };
      filtersToParams(next);
      return next;
    });
    setVisibleCount(50); // reset pagination on filter change
  }, []);

  const clearFilters = useCallback(() => {
    setFilters(DEFAULT_FILTERS);
    filtersToParams(DEFAULT_FILTERS);
    setVisibleCount(50);
  }, []);

  /* ── Fetch ── */
  const fetchData = useCallback(async () => {
    let query = supabase.from('ict_positions').select('*')
      .eq('style', styleTab)
      .eq('is_backtest', dataMode === 'backtest')
      .order('created_at', { ascending: false });

    // Server-side date filter for efficiency
    const dateStart = dateRangeStart(filters.dateRange);
    if (dateStart) {
      query = query.gte('trade_date', dateStart);
    }

    const { data: rows, error: err } = await query;
    if (err) {
      setError(err.message);
    } else {
      setData((rows || []).map(normalizeRow));
      setError(null);
    }
    setLoading(false);
  }, [styleTab, dataMode, filters.dateRange]);

  useEffect(() => {
    setLoading(true);
    fetchData();
  }, [fetchData]);

  useEffect(() => {
    const iv = setInterval(fetchData, 60_000);
    return () => clearInterval(iv);
  }, [fetchData]);

  useEffect(() => {
    const h = () => fetchData();
    window.addEventListener('focus', h);
    return () => window.removeEventListener('focus', h);
  }, [fetchData]);

  /* ── Client-side filtering ── */
  const filtered = useMemo(() => {
    return data.filter(r => {
      if (filters.side !== 'all' && r.side !== filters.side) return false;
      if (filters.trend === 'with' && r.bias_aligned !== true) return false;
      if (filters.trend === 'counter' && r.bias_aligned !== false) return false;
      if (filters.zone === 'discount' && r.in_discount !== true) return false;
      if (filters.zone === 'premium' && r.in_discount !== false) return false;
      if (filters.setups.length > 0 && !filters.setups.includes(r.setup)) return false;
      if (filters.outcome === 'win' && r.status !== 'WIN') return false;
      if (filters.outcome === 'loss' && r.status !== 'LOSS') return false;
      if (filters.outcome === 'expired' && r.status !== 'EXPIRED') return false;
      if (filters.hideUnfilled && r.status === 'EXPIRED') return false;
      return true;
    });
  }, [data, filters]);

  const active = useMemo(() =>
    filtered
      .filter(r => r.status === 'PENDING' || r.status === 'OPEN')
      .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()),
    [filtered],
  );

  const history = useMemo(() =>
    filtered
      .filter(r => !['PENDING', 'OPEN'].includes(r.status))
      .sort((a, b) => {
        const da = a.trade_date, db = b.trade_date;
        if (da !== db) return db.localeCompare(da);
        const ca = a.confirm_at || '', cb = b.confirm_at || '';
        return cb.localeCompare(ca);
      }),
    [filtered],
  );

  // Group history by trade_date
  const historyGroups = useMemo(() => {
    const map = new Map<string, ICTPosition[]>();
    for (const r of history) {
      const d = r.trade_date;
      if (!map.has(d)) map.set(d, []);
      map.get(d)!.push(r);
    }
    return Array.from(map.entries());
  }, [history]);

  const visibleHistory = useMemo(() => history.slice(0, visibleCount), [history, visibleCount]);
  const hasMore = visibleCount < history.length;

  // All unique setups in current data for the dropdown
  const allSetups = useMemo(() => Array.from(new Set(data.map(r => r.setup))).sort(), [data]);

  // Active filter chips
  const activeChips = useMemo(() => {
    const chips: { label: string; clear: () => void }[] = [];
    if (filters.dateRange !== '7d') chips.push({ label: `Date: ${filters.dateRange}`, clear: () => updateFilter({ dateRange: '7d' }) });
    if (filters.side !== 'all') chips.push({ label: `Side: ${filters.side}`, clear: () => updateFilter({ side: 'all' }) });
    if (filters.trend !== 'all') chips.push({ label: `Trend: ${filters.trend === 'with' ? 'With trend' : 'Counter-trend'}`, clear: () => updateFilter({ trend: 'all' }) });
    if (filters.zone !== 'all') chips.push({ label: `Zone: ${filters.zone}`, clear: () => updateFilter({ zone: 'all' }) });
    if (filters.setups.length > 0) chips.push({ label: `Setup: ${filters.setups.length} selected`, clear: () => updateFilter({ setups: [] }) });
    if (filters.outcome !== 'all') chips.push({ label: `Outcome: ${filters.outcome}`, clear: () => updateFilter({ outcome: 'all' }) });
    if (filters.hideUnfilled) chips.push({ label: 'Hide unfilled', clear: () => updateFilter({ hideUnfilled: false }) });
    return chips;
  }, [filters, updateFilter]);

  const nActiveFilters = countActiveFilters(filters);

  return (
    <div style={{ minHeight: '100vh', background: C.pageBg, color: C.textPrimary, fontFamily: SANS }}>
      <div style={{ maxWidth: 1400, margin: '0 auto', padding: '24px 28px', display: 'flex', flexDirection: 'column', gap: 16 }}>

        {/* ═══ 1. HEADER ROW ═══ */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <div style={{ width: 38, height: 38, borderRadius: 10, background: 'rgba(139,92,246,0.15)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <span className="material-symbols-outlined" style={{ color: C.purple, fontSize: 20 }}>target</span>
            </div>
            <div>
              <h1 style={{ margin: 0, fontSize: 18, fontWeight: 900, color: C.textPrimary, letterSpacing: '-0.02em', fontFamily: SANS }}>ICT Gate</h1>
              <p style={{ margin: 0, fontSize: 10, color: C.textMuted, fontFamily: SANS }}>ICT-based option entries &middot; Signal only</p>
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <Segmented options={[{ id: 'DAY', label: 'DAY' }, { id: 'SWING', label: 'SWING' }]} value={styleTab} onChange={v => setStyleTab(v as 'DAY' | 'SWING')} />
            <Segmented options={[{ id: 'live', label: 'LIVE' }, { id: 'backtest', label: 'BACKTEST' }]} value={dataMode} onChange={v => setDataMode(v as 'live' | 'backtest')} color={dataMode === 'backtest' ? '#6B7280' : C.purple} />
            <button onClick={fetchData} style={{
              padding: '6px 14px', borderRadius: 8, border: `1px solid ${C.cardBorder}`,
              background: C.innerRowBg, color: C.textSecondary, cursor: 'pointer',
              fontSize: 11, fontWeight: 700, display: 'flex', alignItems: 'center', gap: 4, fontFamily: SANS,
            }}>
              <span className="material-symbols-outlined" style={{ fontSize: 14 }}>refresh</span>
            </button>
          </div>
        </div>

        {/* ═══ 2. FILTER BAR ═══ */}
        <div style={{ background: C.cardBg, border: `1px solid ${C.cardBorder}`, borderRadius: 10, overflow: 'hidden' }}>
          {/* Mobile toggle */}
          <button onClick={() => setFiltersOpen(!filtersOpen)} style={{
            display: 'none', width: '100%', padding: '10px 14px', border: 'none', cursor: 'pointer',
            background: 'transparent', color: C.textSecondary, fontSize: 11, fontWeight: 700, fontFamily: SANS,
            justifyContent: 'space-between', alignItems: 'center',
          }}
            className="ict-filter-toggle"
          >
            <span>Filters{nActiveFilters > 0 ? ` (${nActiveFilters})` : ''}</span>
            <span style={{ fontSize: 10 }}>{filtersOpen ? '\u25B2' : '\u25BC'}</span>
          </button>

          {/* Filter content */}
          <div style={{ padding: filtersOpen ? '10px 14px' : 0, maxHeight: filtersOpen ? 500 : 0, overflow: 'hidden', transition: 'all 0.2s' }}
            className="ict-filter-content"
          >
            <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'center' }}>
              <FilterPill label="Date" value={filters.dateRange} onChange={v => updateFilter({ dateRange: v as DateRange })}
                options={[{ id: 'today', label: 'Today' }, { id: '7d', label: '7D' }, { id: '30d', label: '30D' }, { id: 'all', label: 'All' }]} />

              <FilterPill label="Side" value={filters.side} onChange={v => updateFilter({ side: v })}
                options={[{ id: 'all', label: 'All' }, { id: 'CALL', label: 'CALL' }, { id: 'PUT', label: 'PUT' }]} />

              <FilterPill label="Trend" value={filters.trend} onChange={v => updateFilter({ trend: v })}
                options={[{ id: 'all', label: 'All' }, { id: 'with', label: 'With' }, { id: 'counter', label: 'Counter' }]} />

              <FilterPill label="Zone" value={filters.zone} onChange={v => updateFilter({ zone: v })}
                options={[{ id: 'all', label: 'All' }, { id: 'discount', label: 'Discount' }, { id: 'premium', label: 'Premium' }]} />

              <SetupDropdown allSetups={allSetups} selected={filters.setups} onChange={s => updateFilter({ setups: s })} />

              <FilterPill label="Outcome" value={filters.outcome} onChange={v => updateFilter({ outcome: v })}
                options={[{ id: 'all', label: 'All' }, { id: 'win', label: 'Win' }, { id: 'loss', label: 'Loss' }, { id: 'expired', label: 'Expired' }]} />

              {/* Hide unfilled toggle */}
              <label style={{ display: 'flex', alignItems: 'center', gap: 5, cursor: 'pointer', fontSize: 10, fontWeight: 600, color: C.textMuted, fontFamily: SANS }}>
                <button onClick={() => updateFilter({ hideUnfilled: !filters.hideUnfilled })} style={{
                  width: 32, height: 18, borderRadius: 9, border: 'none', cursor: 'pointer',
                  background: filters.hideUnfilled ? `${C.purple}60` : C.innerRowBg,
                  position: 'relative', transition: 'background 0.2s', flexShrink: 0,
                }}>
                  <span style={{
                    position: 'absolute', top: 2, width: 14, height: 14, borderRadius: '50%',
                    background: 'white', boxShadow: '0 1px 3px rgba(0,0,0,0.3)',
                    transition: 'left 0.2s', left: filters.hideUnfilled ? 16 : 2,
                  }} />
                </button>
                Hide unfilled
              </label>

              {nActiveFilters > 0 && (
                <button onClick={clearFilters} style={{
                  background: 'none', border: 'none', cursor: 'pointer',
                  color: C.purple, fontSize: 10, fontWeight: 700, fontFamily: SANS, padding: '4px 8px',
                }}>Clear all</button>
              )}
            </div>

            {/* Active chips */}
            {activeChips.length > 0 && (
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 8 }}>
                {activeChips.map(c => <Chip key={c.label} label={c.label} onRemove={c.clear} />)}
              </div>
            )}
          </div>
        </div>

        {/* ═══ Error ═══ */}
        {error && (
          <div style={{ background: 'rgba(239,68,68,0.08)', border: '1px solid rgba(239,68,68,0.35)', borderRadius: 10, padding: '12px 16px', display: 'flex', alignItems: 'center', gap: 10 }}>
            <span className="material-symbols-outlined" style={{ color: C.accentRed, fontSize: 18 }}>error</span>
            <span style={{ flex: 1, fontSize: 12, color: C.accentRed }}>{error}</span>
            <button onClick={fetchData} style={{ background: 'rgba(239,68,68,0.12)', border: '1px solid rgba(239,68,68,0.4)', borderRadius: 6, padding: '4px 12px', cursor: 'pointer', color: C.accentRed, fontSize: 10, fontWeight: 700, fontFamily: SANS }}>Retry</button>
          </div>
        )}

        {/* ═══ Loading ═══ */}
        {loading ? (
          <div style={{ textAlign: 'center', padding: '64px 0' }}>
            <div style={{ width: 28, height: 28, border: `2px solid ${C.cardBorder}`, borderTopColor: C.purple, borderRadius: '50%', animation: 'ict-spin 0.8s linear infinite', margin: '0 auto 12px' }} />
            <p style={{ fontSize: 12, color: C.textMuted, fontFamily: SANS }}>Loading...</p>
          </div>
        ) : (
          <>
            {/* ═══ 3. STATS STRIP ═══ */}
            <StatsStrip allRows={filtered} />

            {/* ═══ 4. ACTIVE ═══ */}
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 10 }}>
                <span style={{ fontSize: 12, fontWeight: 900, color: C.textPrimary, textTransform: 'uppercase', letterSpacing: '0.08em', fontFamily: SANS }}>Active</span>
                <span style={{ fontSize: 10, fontWeight: 700, padding: '2px 8px', borderRadius: 10, background: active.length > 0 ? `${C.blue}20` : C.innerRowBg, color: active.length > 0 ? C.blue : C.textMuted, fontFamily: MONO }}>{active.length}</span>
              </div>
              {active.length === 0 ? (
                <div style={{ textAlign: 'center', padding: '28px 0', background: C.cardBg, border: `1px solid ${C.cardBorder}`, borderRadius: 10 }}>
                  <p style={{ fontSize: 12, color: C.textMuted, fontFamily: SANS }}>No active setups</p>
                </div>
              ) : (
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12 }}>
                  {active.map(p => <ActiveCard key={p.id} pos={p} styleTab={styleTab} />)}
                </div>
              )}
            </div>

            {/* ═══ 5. HISTORY ═══ */}
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 10 }}>
                <span style={{ fontSize: 12, fontWeight: 900, color: C.textPrimary, textTransform: 'uppercase', letterSpacing: '0.08em', fontFamily: SANS }}>History</span>
                <span style={{ fontSize: 10, fontWeight: 700, padding: '2px 8px', borderRadius: 10, background: C.innerRowBg, color: C.textMuted, fontFamily: MONO }}>{history.length}</span>
              </div>

              {history.length === 0 ? (
                <div style={{ textAlign: 'center', padding: '40px 0', background: C.cardBg, border: `1px solid ${C.cardBorder}`, borderRadius: 10 }}>
                  <p style={{ fontSize: 12, color: C.textMuted, fontFamily: SANS, marginBottom: 12 }}>No signals match these filters</p>
                  {nActiveFilters > 0 && (
                    <button onClick={clearFilters} style={{
                      padding: '6px 16px', borderRadius: 6, border: `1px solid ${C.purple}40`, background: `${C.purple}15`,
                      color: C.purple, fontSize: 11, fontWeight: 700, cursor: 'pointer', fontFamily: SANS,
                    }}>Clear filters</button>
                  )}
                </div>
              ) : (
                <div style={{ background: C.cardBg, border: `1px solid ${C.cardBorder}`, borderRadius: 10, overflow: 'hidden' }}>
                  <div style={{ overflowX: 'auto' }}>
                    <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: 900 }}>
                      <thead>
                        <tr>
                          <th style={TH}>Time</th>
                          <th style={TH}>Symbol</th>
                          <th style={TH}>Side</th>
                          <th style={TH}>Setup</th>
                          <th style={TH}>Trend</th>
                          <th style={TH}>Zone</th>
                          <th style={TH}>Limit {'\u2192'} Fill</th>
                          <th style={TH}>Stop</th>
                          <th style={TH}>Target</th>
                          <th style={TH}>R:R</th>
                          <th style={TH}>Result</th>
                          <th style={{ ...TH, textAlign: 'right' }}>P&L</th>
                        </tr>
                      </thead>
                      <tbody>
                        {historyGroups.map(([date, rows]) => {
                          // Only render rows within visibleCount
                          const dateRows = rows.filter(r => visibleHistory.includes(r));
                          if (dateRows.length === 0) return null;

                          const dateFilled = dateRows.filter(r => r.fill_price != null && (r.status === 'WIN' || r.status === 'LOSS'));
                          const dateWins = dateFilled.filter(r => r.status === 'WIN').length;
                          const dateLosses = dateFilled.filter(r => r.status === 'LOSS').length;
                          const dateTotalR = dateFilled.reduce((s, r) => s + (r.pnl_r ?? 0), 0);

                          return (
                            <React.Fragment key={date}>
                              {/* Day header */}
                              <tr>
                                <td colSpan={12} style={{ padding: '10px 10px 6px', background: C.innerRowBg, borderBottom: `1px solid ${C.cardBorder}` }}>
                                  <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                                    <span style={{ fontSize: 11, fontWeight: 800, color: C.textPrimary, fontFamily: SANS }}>{fmtDateFull(date)}</span>
                                    <span style={{ fontSize: 10, color: C.textMuted, fontFamily: MONO }}>
                                      {dateFilled.length > 0 ? (
                                        <>{dateFilled.length} trades &middot; {dateWins}W/{dateLosses}L &middot; <span style={{ color: dateTotalR >= 0 ? C.accentGreen : C.accentRed }}>{dateTotalR >= 0 ? '+' : ''}{fmt(dateTotalR)}R</span></>
                                      ) : (
                                        <>{dateRows.length} signals</>
                                      )}
                                    </span>
                                  </div>
                                </td>
                              </tr>
                              {dateRows.map(p => (
                                <HistoryRow key={p.id} pos={p} styleTab={styleTab}
                                  expanded={expandedRow === p.id}
                                  onToggle={() => setExpandedRow(expandedRow === p.id ? null : p.id)}
                                />
                              ))}
                            </React.Fragment>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>

                  {/* Load more */}
                  {hasMore && (
                    <div style={{ textAlign: 'center', padding: '14px 0', borderTop: `1px solid ${C.cardBorder}` }}>
                      <button onClick={() => setVisibleCount(c => c + 50)} style={{
                        padding: '8px 24px', borderRadius: 6, border: `1px solid ${C.purple}40`, background: `${C.purple}10`,
                        color: C.purple, fontSize: 11, fontWeight: 700, cursor: 'pointer', fontFamily: SANS,
                      }}>
                        Load more ({history.length - visibleCount} remaining)
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>
          </>
        )}

        {/* ═══ Footer ═══ */}
        <div style={{ textAlign: 'center', paddingTop: 12, borderTop: `1px solid ${C.cardBorder}` }}>
          <p style={{ margin: 0, fontSize: 10, color: C.textMuted, textTransform: 'uppercase', letterSpacing: '0.1em', fontFamily: SANS }}>
            ICT Gate &middot; {dataMode === 'backtest' ? 'Backtest' : 'Live'} &middot; {styleTab} &middot; Refreshes every 60s
          </p>
        </div>
      </div>

      {/* CSS for mobile filter toggle */}
      <style>{`
        @keyframes ict-spin { to { transform: rotate(360deg); } }
        @media (max-width: 768px) {
          .ict-filter-toggle { display: flex !important; }
        }
      `}</style>
    </div>
  );
};

export default ICTGate;
