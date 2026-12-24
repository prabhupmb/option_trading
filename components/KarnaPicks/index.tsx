import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { supabase } from '../../services/supabase';
import { useAuth } from '../../services/useAuth';

/* ── Colors (Iron Gate palette) ────────────────── */
const C = {
  pageBg: '#0D1414',
  cardBg: '#131C1C',
  cardBorder: '#1F2A2A',
  cardBorderHover: '#2A3838',
  innerRowBg: '#182222',
  textPrimary: '#E0F0E0',
  textSecondary: '#7A8C8C',
  textMuted: '#4A5959',
  accentGreen: '#22C55E',
  accentYellow: '#FFD700',
  accentRed: '#EF4444',
  amber: '#F59E0B',
  blue: '#3B82F6',
  purple: '#A78BFA',
} as const;

/* ── Types ─────────────────────────────────────── */
interface Pick {
  id: string;
  symbol: string;
  category: 'CORE' | 'SWING' | 'DIP';
  note: string | null;
  sort_order: number | null;
  added_at: string | null;
  updated_at: string | null;
  price: number | null;
  prev_close: number | null;
  change_pct: number | null;
  price_stale: boolean | null;
  price_is_live: boolean | null;
  price_as_of: string | null;
  levels_updated_at: string | null;
  dip_buy_1: number | null;
  dip_buy_2: number | null;
  target_1: number | null;
  target_2: number | null;
  sma50: number | null;
  sma200: number | null;
  high_52w: number | null;
  low_52w: number | null;
  level_zone: 'AT_DIP_2' | 'AT_DIP_1' | 'AT_TARGET' | 'BETWEEN' | null;
  fc_base_date: string | null;
  fc_target_date: string | null;
  fc_bias: string | null;
  fc_strength: string | null;
  fc_confidence_pct: number | null;
  fc_low_edge: boolean | null;
  fc_base_close: number | null;
  fc_predicted_close: number | null;
  fc_expected_low: number | null;
  fc_expected_high: number | null;
  fc_summary: string | null;
  fc_status: string | null;
  fc_result: string | null;
  fc_n_graded: number | null;
  fc_hits: number | null;
  fc_hit_rate_pct: number | null;
  fc_range_hit_rate_pct: number | null;
  sg_signal: string | null;
  sg_tier: string | null;
  sg_direction: string | null;
  sg_opened_at: string | null;
  mr_state: string | null;
  mr_side: string | null;
  mr_signal_date: string | null;
  dip_state: string | null;
  dip_in_zone: boolean | null;
  dip_zone_lo: number | null;
  dip_zone_hi: number | null;
  fc_pivot: number | null;
  fc_r1: number | null;
  fc_r2: number | null;
  fc_s1: number | null;
  fc_s2: number | null;
  pivot_zone: 'ABOVE_R2' | 'R1_R2' | 'PIVOT_R1' | 'S1_PIVOT' | 'S2_S1' | 'BELOW_S2' | null;
}

interface TrackRecord {
  n_graded: number;
  hits: number;
  hit_rate_pct: number;
  range_hit_rate_pct: number;
}

interface Follow {
  symbol: string;
  alert_dip_1: boolean;
  alert_dip_2: boolean;
}

type Filter = 'ALL' | 'CORE' | 'SWING' | 'DIP' | 'DIP_ZONE' | 'BULLISH' | 'BEARISH' | 'FOLLOWING';
type SortKey = 'admin' | 'dip1' | 'confidence' | 'change';

/* ── Helpers ───────────────────────────────────── */
function pf(v: unknown): number | null {
  if (v == null) return null;
  const n = typeof v === 'number' ? v : parseFloat(String(v));
  return isNaN(n) ? null : n;
}

function fmt(n: number | null | undefined, d = 2): string {
  if (n == null) return '—';
  return Number(n).toFixed(d);
}

function fmtDollar(n: number | null | undefined): string {
  if (n == null) return '—';
  return `$${Number(n).toFixed(2)}`;
}

function normalizePick(raw: any): Pick {
  return {
    ...raw,
    price: pf(raw.price),
    prev_close: pf(raw.prev_close),
    change_pct: pf(raw.change_pct),
    dip_buy_1: pf(raw.dip_buy_1),
    dip_buy_2: pf(raw.dip_buy_2),
    target_1: pf(raw.target_1),
    target_2: pf(raw.target_2),
    sma50: pf(raw.sma50),
    sma200: pf(raw.sma200),
    high_52w: pf(raw.high_52w),
    low_52w: pf(raw.low_52w),
    fc_confidence_pct: pf(raw.fc_confidence_pct),
    fc_base_close: pf(raw.fc_base_close),
    fc_predicted_close: pf(raw.fc_predicted_close),
    fc_expected_low: pf(raw.fc_expected_low),
    fc_expected_high: pf(raw.fc_expected_high),
    fc_low_edge: raw.fc_low_edge ?? null,
    fc_n_graded: pf(raw.fc_n_graded),
    fc_hits: pf(raw.fc_hits),
    fc_hit_rate_pct: pf(raw.fc_hit_rate_pct),
    fc_range_hit_rate_pct: pf(raw.fc_range_hit_rate_pct),
    dip_zone_lo: pf(raw.dip_zone_lo),
    dip_zone_hi: pf(raw.dip_zone_hi),
    fc_pivot: pf(raw.fc_pivot),
    fc_r1: pf(raw.fc_r1),
    fc_r2: pf(raw.fc_r2),
    fc_s1: pf(raw.fc_s1),
    fc_s2: pf(raw.fc_s2),
    sort_order: pf(raw.sort_order),
  };
}

/* ── Market / time helpers ────────────────────── */
function isMarketOpen(): boolean {
  const now = new Date();
  const et = new Date(now.toLocaleString('en-US', { timeZone: 'America/New_York' }));
  const day = et.getDay();
  if (day === 0 || day === 6) return false;
  const mins = et.getHours() * 60 + et.getMinutes();
  return mins >= 570 && mins < 960;
}

function relativeTime(iso: string): string {
  const diff = Date.now() - new Date(iso).getTime();
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins} min ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  return `${Math.floor(hrs / 24)}d ago`;
}

function formatTimeLocal(iso: string): string {
  return new Date(iso).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
}

function isPriceDelayed(priceAsOf: string | null, priceIsLive: boolean | null): boolean {
  if (!priceIsLive || !priceAsOf) return false;
  if (!isMarketOpen()) return false;
  return Date.now() - new Date(priceAsOf).getTime() > 15 * 60 * 1000;
}

/* ── Category Badge ────────────────────────────── */
const catStyles: Record<string, { bg: string; border: string; color: string }> = {
  CORE:  { bg: 'rgba(59,130,246,0.12)',  border: 'rgba(59,130,246,0.35)', color: '#60A5FA' },
  SWING: { bg: 'rgba(139,92,246,0.12)',  border: 'rgba(139,92,246,0.35)', color: C.purple },
  DIP:   { bg: 'rgba(245,158,11,0.12)',  border: 'rgba(245,158,11,0.35)', color: C.amber },
};

const Badge: React.FC<{ text: string; bg: string; border: string; color: string; small?: boolean }> = ({ text, bg, border, color, small }) => (
  <span style={{ fontSize: small ? 8 : 9, fontWeight: 700, padding: small ? '1px 5px' : '2px 7px', borderRadius: 4, background: bg, border: `1px solid ${border}`, color, textTransform: 'uppercase', letterSpacing: '0.06em', whiteSpace: 'nowrap' }}>
    {text}
  </span>
);

/* ── InfoTip (matches ETF Forecast style) ──────── */
const InfoTip: React.FC<{ text: string }> = ({ text }) => {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    if (!open) return;
    const handler = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, [open]);

  return (
    <span
      ref={ref}
      style={{ position: 'relative', display: 'inline-flex', alignItems: 'center' }}
      onMouseEnter={() => setOpen(true)}
      onMouseLeave={() => setOpen(false)}
    >
      <span
        onClick={(e) => { e.stopPropagation(); setOpen(!open); }}
        style={{
          cursor: 'pointer', fontSize: 11, color: C.textMuted, marginLeft: 4,
          userSelect: 'none', opacity: 0.7, verticalAlign: 'middle',
        }}
      >
        {'\u24D8'}
      </span>
      {open && (
        <div style={{
          position: 'absolute', bottom: '100%', left: '50%', transform: 'translateX(-50%)',
          background: '#1a2828', border: `1px solid ${C.cardBorderHover}`, borderRadius: 8,
          padding: '8px 12px', fontSize: 11, color: C.textSecondary, lineHeight: 1.5,
          width: 260, zIndex: 20, boxShadow: '0 4px 16px rgba(0,0,0,0.6)',
          marginBottom: 6, pointerEvents: 'auto', fontWeight: 400, fontStyle: 'normal',
          textTransform: 'none', letterSpacing: 'normal',
        }}>
          {text}
        </div>
      )}
    </span>
  );
};

/* ── Plain-English reason builder ─────────────── */
function buildPlainReason(p: Pick): string {
  const parts: string[] = [];
  const bias = (p.fc_bias || '').toUpperCase();
  const date = p.fc_target_date || 'next session';

  if (bias === 'BULLISH') parts.push(`Leaning up for ${date}.`);
  else if (bias === 'BEARISH') parts.push(`Leaning down for ${date}.`);
  else parts.push(`No clear direction for ${date}.`);

  if (p.fc_expected_low != null && p.fc_expected_high != null) {
    parts.push(`Expected range $${fmt(p.fc_expected_low)}\u2013$${fmt(p.fc_expected_high)}.`);
  }

  if (p.fc_low_edge) {
    parts.push('This kind of setup has been close to a coin flip for this stock, so treat it lightly.');
  }

  if ((p.fc_n_graded ?? 0) > 0) {
    parts.push(`Right ${p.fc_hits ?? 0} of ${p.fc_n_graded} times so far.`);
  }

  return parts.join(' ');
}

/* ── Guide Panel (matches ETF Forecast style) ──── */
const GUIDE_KEY_KP = 'tk_karna_picks_guide_closed';

const GuidePanel: React.FC = () => {
  const [open, setOpen] = useState(() => {
    try { return localStorage.getItem(GUIDE_KEY_KP) !== 'true'; }
    catch { return true; }
  });

  const toggle = () => {
    const next = !open;
    setOpen(next);
    try {
      if (!next) localStorage.setItem(GUIDE_KEY_KP, 'true');
      else localStorage.removeItem(GUIDE_KEY_KP);
    } catch { /* ignore */ }
  };

  const items = [
    { icon: '\uD83C\uDFAF', text: 'Each card shows a next-session AI forecast: bullish, bearish, or neutral, made after the previous close.' },
    { icon: '\uD83D\uDCCA', text: 'Confidence %: how often similar setups moved the predicted way. Under ~52% is "low edge" \u2014 treat the direction as a coin flip.' },
    { icon: '\uD83D\uDCCF', text: 'Range: where the price will most likely trade next session, based on recent volatility.' },
    { icon: '\uD83D\uDD3B', text: 'D1/D2: dip-buy levels where buyers have stepped in before. T1/T2: upside targets if the move continues.' },
    { icon: '\u2696\uFE0F', text: 'Pivots (S2/S1/P/R1/R2): day-trading levels for the next session. S = support, R = resistance.' },
    { icon: '\u2705', text: 'x/y correct: each forecast is scored after the day closes \u2014 misses are counted too.' },
  ];

  return (
    <div style={{
      background: C.cardBg, border: `1px solid ${C.cardBorder}`, borderRadius: 12,
      overflow: 'hidden',
    }}>
      <button
        onClick={toggle}
        style={{
          width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'space-between',
          padding: '12px 16px', background: 'none', border: 'none', cursor: 'pointer', color: C.textSecondary,
        }}
      >
        <span style={{ fontSize: 12, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em' }}>
          How to read this screen
        </span>
        <span style={{ fontSize: 14, transform: open ? 'rotate(180deg)' : 'rotate(0deg)', transition: 'transform 0.2s' }}>
          {'\u25BC'}
        </span>
      </button>
      {open && (
        <div style={{ padding: '0 16px 14px', display: 'flex', flexDirection: 'column', gap: 8 }}>
          {items.map((item, i) => (
            <div key={i} style={{ display: 'flex', gap: 8, alignItems: 'flex-start', fontSize: 12, color: C.textSecondary, lineHeight: 1.5 }}>
              <span style={{ flexShrink: 0, fontSize: 14 }}>{item.icon}</span>
              <span>{item.text}</span>
            </div>
          ))}
          <div style={{ fontSize: 11, color: C.textMuted, fontStyle: 'italic', marginTop: 4, paddingLeft: 22 }}>
            Forecasts are statistics, not advice. The hit rates show how far to trust them.
          </div>
        </div>
      )}
    </div>
  );
};

/* ── Pivot Row ─────────────────────────────────── */
const PIVOT_ZONES = ['BELOW_S2', 'S2_S1', 'S1_PIVOT', 'PIVOT_R1', 'R1_R2', 'ABOVE_R2'] as const;

const PivotRow: React.FC<{ p: Pick }> = ({ p }) => {
  if (p.fc_pivot == null) return null;

  const levels = [
    { code: 'S2', val: p.fc_s2, color: '#F87171' },
    { code: 'S1', val: p.fc_s1, color: '#F87171' },
    { code: 'PIVOT', val: p.fc_pivot, color: C.textPrimary },
    { code: 'R1', val: p.fc_r1, color: '#4ADE80' },
    { code: 'R2', val: p.fc_r2, color: '#4ADE80' },
  ];

  // Map pivot_zone to marker slot (0=left of S2, 1=between S2–S1, ... 5=right of R2)
  const zoneIdx = p.pivot_zone ? PIVOT_ZONES.indexOf(p.pivot_zone) : -1;

  const items: React.ReactNode[] = [];
  for (let i = 0; i < levels.length; i++) {
    // Marker before this cell: slot 0 = before S2 (i=0), slot 1 = between S2 & S1 (i=1), etc.
    if (zoneIdx === i) {
      items.push(<div key="m" style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'flex-end', flexShrink: 0, padding: '0 1px' }}><span style={{ color: C.accentYellow, fontSize: 8, lineHeight: 1 }}>▲</span><span style={{ fontSize: 7, color: C.accentYellow, fontWeight: 700, fontFamily: 'JetBrains Mono, monospace' }}>price</span></div>);
    }
    const lv = levels[i];
    items.push(
      <div key={lv.code} style={{ flex: 1, textAlign: 'center', minWidth: 0 }}>
        <div style={{ fontSize: 8, fontWeight: 700, color: C.textMuted, textTransform: 'uppercase', letterSpacing: '0.06em', lineHeight: 1, marginBottom: 2 }}>{lv.code}</div>
        <div style={{ fontSize: 10, fontWeight: 700, fontFamily: 'JetBrains Mono, monospace', color: lv.color, lineHeight: 1 }}>{lv.val != null ? fmt(lv.val) : '—'}</div>
      </div>
    );
  }
  // Marker after R2 (slot 5)
  if (zoneIdx === 5) {
    items.push(<div key="m" style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'flex-end', flexShrink: 0, padding: '0 1px' }}><span style={{ color: C.accentYellow, fontSize: 8, lineHeight: 1 }}>▲</span><span style={{ fontSize: 7, color: C.accentYellow, fontWeight: 700, fontFamily: 'JetBrains Mono, monospace' }}>price</span></div>);
  }

  return (
    <div>
      <div style={{ display: 'flex', alignItems: 'center', fontSize: 9, color: C.textMuted, marginBottom: 4 }}>
        Pivots{p.fc_target_date ? ` · ${p.fc_target_date}` : ''}<InfoTip text="Day-trading levels for the next session. S = support, R = resistance." />
      </div>
      <div style={{ display: 'flex', alignItems: 'flex-end', gap: 2, padding: '6px 8px', borderRadius: 6, background: C.innerRowBg }}>
        {items}
      </div>
    </div>
  );
};

/* ── Levels Bar ────────────────────────────────── */
const LevelsBar: React.FC<{ p: Pick }> = ({ p }) => {
  const levels = [
    { label: 'D2', val: p.dip_buy_2, color: C.accentRed },
    { label: 'D1', val: p.dip_buy_1, color: C.amber },
    { label: 'T1', val: p.target_1, color: C.accentGreen },
    { label: 'T2', val: p.target_2, color: C.accentGreen },
  ].filter(l => l.val != null) as { label: string; val: number; color: string }[];

  if (levels.length === 0) return null;

  const allVals = [...levels.map(l => l.val), p.price].filter(Boolean) as number[];
  const min = Math.min(...allVals);
  const max = Math.max(...allVals);
  const range = max - min || 1;
  const pct = (v: number) => ((v - min) / range) * 100;

  return (
    <>
    <div style={{ display: 'flex', alignItems: 'center', gap: 4, fontSize: 9, color: C.textMuted }}>
      <span style={{ display: 'inline-flex', alignItems: 'center' }}>D1/D2<InfoTip text="Dip-buy levels: prices where buyers have stepped in before." /></span>
      <span>·</span>
      <span style={{ display: 'inline-flex', alignItems: 'center' }}>T1/T2<InfoTip text="Upside targets if the move continues." /></span>
    </div>
    <div style={{ position: 'relative', height: 28, background: C.innerRowBg, borderRadius: 6, overflow: 'visible', marginTop: 2 }}>
      {/* Bar fill from dip_buy_2 to target_2 */}
      <div style={{ position: 'absolute', top: 10, left: 0, right: 0, height: 4, background: C.cardBorder, borderRadius: 2 }} />
      {/* Level markers */}
      {levels.map(l => (
        <div key={l.label} style={{ position: 'absolute', left: `${pct(l.val)}%`, top: 0, transform: 'translateX(-50%)', textAlign: 'center' }}>
          <div style={{ fontSize: 8, fontWeight: 700, color: l.color, lineHeight: 1, marginBottom: 2 }}>{l.label}</div>
          <div style={{ width: 2, height: 10, background: l.color, margin: '0 auto', borderRadius: 1 }} />
          <div style={{ fontSize: 7, fontWeight: 600, color: C.textMuted, fontFamily: 'JetBrains Mono, monospace', marginTop: 1 }}>{fmt(l.val, 0)}</div>
        </div>
      ))}
      {/* Price marker */}
      {p.price != null && (
        <div style={{ position: 'absolute', left: `${pct(p.price)}%`, top: 6, transform: 'translateX(-50%)' }}>
          <div style={{ width: 8, height: 8, borderRadius: '50%', background: C.textPrimary, border: `2px solid ${C.cardBg}`, boxShadow: `0 0 6px rgba(224,240,224,0.4)` }} />
        </div>
      )}
    </div>
    </>
  );
};

/* ── Forecast Block ────────────────────────────── */
const ForecastBlock: React.FC<{ p: Pick }> = ({ p }) => {
  if (!p.fc_bias) {
    return <div style={{ fontSize: 11, color: C.textMuted, fontStyle: 'italic', padding: '8px 0' }}>Forecast after today's close</div>;
  }

  const bias = (p.fc_bias || '').toUpperCase();
  const isBull = bias === 'BULLISH';
  const isBear = bias === 'BEARISH';
  const biasColor = isBull ? C.accentGreen : isBear ? C.accentRed : C.textSecondary;
  const arrow = isBull ? '▲' : isBear ? '▼' : '▸';

  return (
    <div style={{ background: C.innerRowBg, border: `1px solid ${C.cardBorder}`, borderRadius: 8, padding: '10px 12px' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 6, flexWrap: 'wrap' }}>
        <span style={{ fontSize: 10, color: C.textMuted }}>Next session</span>
        {p.fc_target_date && <span style={{ fontSize: 10, fontWeight: 700, color: C.textSecondary, fontFamily: 'JetBrains Mono, monospace' }}>({p.fc_target_date})</span>}
      </div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6, flexWrap: 'wrap' }}>
        <span style={{ fontSize: 16, fontWeight: 900, color: biasColor }}>{arrow}</span>
        <span style={{ fontSize: 13, fontWeight: 800, color: biasColor }}>{bias}</span>
        {p.fc_strength && <span style={{ fontSize: 10, fontWeight: 600, color: C.textSecondary }}>{p.fc_strength}</span>}
        {p.fc_confidence_pct != null && (
          <span style={{ fontSize: 10, fontWeight: 700, fontFamily: 'JetBrains Mono, monospace', color: C.textPrimary, display: 'inline-flex', alignItems: 'center' }}>{fmt(p.fc_confidence_pct, 0)}%<InfoTip text="How often similar past setups went the predicted way." /></span>
        )}
        {p.fc_low_edge && (
          <span style={{ fontSize: 8, fontWeight: 700, padding: '1px 5px', borderRadius: 3, background: 'rgba(107,114,128,0.15)', border: '1px solid rgba(107,114,128,0.25)', color: '#6B7280', display: 'inline-flex', alignItems: 'center', gap: 2 }}>low edge<InfoTip text="Past results for this setup are close to 50/50." /></span>
        )}
      </div>
      {(p.fc_expected_low != null || p.fc_expected_high != null) && (
        <div style={{ fontSize: 11, color: C.textSecondary, marginBottom: 4 }}>
          Range <span style={{ fontWeight: 700, fontFamily: 'JetBrains Mono, monospace', color: C.textPrimary }}>{fmtDollar(p.fc_expected_low)}–{fmtDollar(p.fc_expected_high)}</span><InfoTip text="Where the price will most likely trade next session." />
        </div>
      )}
      <div style={{ fontSize: 10, color: C.textMuted, lineHeight: 1.4 }}>
        {buildPlainReason(p)}
      </div>
      {(p.fc_n_graded ?? 0) > 0 && (
        <div style={{ fontSize: 9, color: C.textMuted, marginTop: 4, fontFamily: 'JetBrains Mono, monospace', display: 'flex', alignItems: 'center' }}>
          {p.fc_hits ?? 0}/{p.fc_n_graded} correct<InfoTip text="Each forecast is scored after the day closes, misses included." />
        </div>
      )}
    </div>
  );
};

/* ── Signal Chips ──────────────────────────────── */
const SignalChips: React.FC<{ p: Pick }> = ({ p }) => {
  const chips: { label: string; bg: string; border: string; color: string }[] = [];
  if (p.sg_signal) {
    const tierColor = p.sg_tier === 'A+' ? C.accentYellow : p.sg_tier === 'A' ? C.accentGreen : C.textSecondary;
    chips.push({ label: `SG ${p.sg_signal}${p.sg_tier ? ` ${p.sg_tier}` : ''}`, bg: 'rgba(34,197,94,0.1)', border: 'rgba(34,197,94,0.25)', color: tierColor });
  }
  if (p.mr_state) {
    chips.push({ label: `MR ${p.mr_state}${p.mr_side ? ` ${p.mr_side}` : ''}`, bg: 'rgba(139,92,246,0.1)', border: 'rgba(139,92,246,0.25)', color: C.purple });
  }
  if (p.dip_state) {
    const inZ = p.dip_in_zone;
    chips.push({ label: `Dip ${p.dip_state}`, bg: inZ ? 'rgba(34,197,94,0.1)' : 'rgba(107,114,128,0.1)', border: inZ ? 'rgba(34,197,94,0.25)' : 'rgba(107,114,128,0.25)', color: inZ ? C.accentGreen : C.textSecondary });
  }
  if (chips.length === 0) return null;
  return (
    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
      {chips.map(c => <Badge key={c.label} text={c.label} bg={c.bg} border={c.border} color={c.color} small />)}
    </div>
  );
};

/* ── Pick Card ─────────────────────────────────── */
interface CardProps {
  pick: Pick;
  follow: Follow | undefined;
  onFollow: (symbol: string) => void;
  onUnfollow: (symbol: string) => void;
  onToggleAlert: (symbol: string, field: 'alert_dip_1' | 'alert_dip_2', val: boolean) => void;
  onAddPortfolio: (symbol: string, price: number | null) => void;
}

const PickCard: React.FC<CardProps> = ({ pick: p, follow, onFollow, onUnfollow, onToggleAlert, onAddPortfolio }) => {
  const isFollowing = !!follow;
  const changePct = p.change_pct ?? 0;
  const isUp = changePct >= 0;
  const zone = p.level_zone;
  const delayed = isPriceDelayed(p.price_as_of, p.price_is_live);
  const borderColor = zone === 'AT_DIP_2' ? 'rgba(239,68,68,0.4)' : zone === 'AT_DIP_1' ? 'rgba(245,158,11,0.4)' : zone === 'AT_TARGET' ? 'rgba(34,197,94,0.4)' : C.cardBorder;

  return (
    <div style={{ background: C.cardBg, border: `1px solid ${borderColor}`, borderRadius: 12, overflow: 'hidden', display: 'flex', flexDirection: 'column', gap: 10, padding: '16px 18px' }}>

      {/* Top row: symbol, category, price, change */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
        <span style={{ fontSize: 20, fontWeight: 900, fontFamily: 'JetBrains Mono, monospace', color: C.textPrimary, letterSpacing: '-0.02em' }}>{p.symbol}</span>
        {catStyles[p.category] && <Badge text={p.category} {...catStyles[p.category]} />}
        {zone === 'AT_DIP_1' && <Badge text="DIP 1 Zone" bg="rgba(245,158,11,0.12)" border="rgba(245,158,11,0.35)" color={C.amber} />}
        {zone === 'AT_DIP_2' && <Badge text="DIP 2 Zone" bg="rgba(239,68,68,0.12)" border="rgba(239,68,68,0.35)" color={C.accentRed} />}
        {zone === 'AT_TARGET' && <Badge text="At Target" bg="rgba(34,197,94,0.12)" border="rgba(34,197,94,0.35)" color={C.accentGreen} />}
        <div style={{ marginLeft: 'auto', display: 'flex', alignItems: 'baseline', gap: 6, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
          {p.price != null && <span style={{ fontSize: 18, fontWeight: 900, fontFamily: 'JetBrains Mono, monospace', color: C.textPrimary }}>{fmtDollar(p.price)}</span>}
          <span title={p.price_is_live ? 'vs yesterday\u2019s close' : undefined} style={{ fontSize: 12, fontWeight: 700, fontFamily: 'JetBrains Mono, monospace', color: isUp ? C.accentGreen : C.accentRed }}>
            {isUp ? '+' : ''}{fmt(changePct)}%
          </span>
          {p.price_stale && <span style={{ fontSize: 8, fontWeight: 700, padding: '1px 4px', borderRadius: 3, background: 'rgba(107,114,128,0.15)', color: '#6B7280' }}>stale</span>}
          {p.price_as_of && (
            <span title={delayed ? 'Delayed \u2014 price is older than 15 minutes' : undefined} style={{ fontSize: 9, color: delayed ? C.amber : C.textMuted, fontFamily: 'JetBrains Mono, monospace' }}>
              as of {formatTimeLocal(p.price_as_of)}
            </span>
          )}
        </div>
      </div>

      {/* AI Forecast */}
      <ForecastBlock p={p} />

      {/* Pivot points */}
      <PivotRow p={p} />

      {/* Levels bar */}
      <LevelsBar p={p} />

      {/* System signals */}
      <SignalChips p={p} />

      {/* Admin note */}
      {p.note && <div style={{ fontSize: 11, color: C.textMuted, fontStyle: 'italic', lineHeight: 1.4 }}>{p.note}</div>}

      {/* Action buttons */}
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', borderTop: `1px solid ${C.cardBorder}`, paddingTop: 10 }}>
        <button onClick={() => isFollowing ? onUnfollow(p.symbol) : onFollow(p.symbol)} style={{
          display: 'flex', alignItems: 'center', gap: 4, padding: '5px 10px', borderRadius: 6,
          border: `1px solid ${isFollowing ? 'rgba(245,158,11,0.4)' : C.cardBorder}`,
          background: isFollowing ? 'rgba(245,158,11,0.1)' : C.innerRowBg,
          color: isFollowing ? C.amber : C.textSecondary,
          fontSize: 10, fontWeight: 700, cursor: 'pointer', transition: 'all 0.15s',
        }}>
          {isFollowing ? '★ Following' : '☆ Follow'}
        </button>

        {isFollowing && (
          <button onClick={() => {
            const cur1 = follow?.alert_dip_1 ?? false;
            const cur2 = follow?.alert_dip_2 ?? false;
            // Toggle both together
            onToggleAlert(p.symbol, 'alert_dip_1', !cur1);
            onToggleAlert(p.symbol, 'alert_dip_2', !cur2);
          }} style={{
            display: 'flex', alignItems: 'center', gap: 4, padding: '5px 10px', borderRadius: 6,
            border: `1px solid ${(follow?.alert_dip_1 || follow?.alert_dip_2) ? 'rgba(59,130,246,0.4)' : C.cardBorder}`,
            background: (follow?.alert_dip_1 || follow?.alert_dip_2) ? 'rgba(59,130,246,0.1)' : C.innerRowBg,
            color: (follow?.alert_dip_1 || follow?.alert_dip_2) ? C.blue : C.textSecondary,
            fontSize: 10, fontWeight: 700, cursor: 'pointer', transition: 'all 0.15s',
          }}>
            🔔 Dip alerts {(follow?.alert_dip_1 || follow?.alert_dip_2) ? 'ON' : 'OFF'}
          </button>
        )}

        <button onClick={() => onAddPortfolio(p.symbol, p.price)} style={{
          display: 'flex', alignItems: 'center', gap: 4, padding: '5px 10px', borderRadius: 6,
          border: `1px solid ${C.cardBorder}`, background: C.innerRowBg,
          color: C.textSecondary, fontSize: 10, fontWeight: 700, cursor: 'pointer', transition: 'all 0.15s',
          marginLeft: 'auto',
        }}>
          + Portfolio
        </button>
      </div>
    </div>
  );
};

/* ── Skeleton Card ─────────────────────────────── */
const SkeletonCard: React.FC = () => (
  <div style={{ background: C.cardBg, border: `1px solid ${C.cardBorder}`, borderRadius: 12, padding: '16px 18px' }}>
    {[100, 60, 80, 40].map((w, i) => (
      <div key={i} style={{ height: 14, width: `${w}%`, background: C.innerRowBg, borderRadius: 4, marginBottom: 10, animation: 'kp-pulse 1.2s infinite' }} />
    ))}
  </div>
);

/* ── Add-to-Portfolio Modal ────────────────────── */
const AddModal: React.FC<{ symbol: string; price: number | null; userId: string; onClose: () => void }> = ({ symbol, price, userId, onClose }) => {
  const [kind, setKind] = useState<'HOLDING' | 'WATCHLIST'>('HOLDING');
  const [shares, setShares] = useState('1');
  const [avgCost, setAvgCost] = useState(price != null ? price.toFixed(2) : '');
  const [saving, setSaving] = useState(false);
  const [done, setDone] = useState(false);
  const [err, setErr] = useState('');

  const handleSave = async () => {
    setSaving(true);
    setErr('');
    const { error } = await supabase.from('portfolio_holdings').insert({
      user_id: userId,
      symbol: symbol.toUpperCase(),
      kind,
      shares: kind === 'HOLDING' ? parseFloat(shares) || 1 : null,
      avg_cost: kind === 'HOLDING' ? parseFloat(avgCost) || null : null,
      entry_date: new Date().toISOString().slice(0, 10),
      is_active: true,
    });
    setSaving(false);
    if (error) { setErr(error.message); return; }
    setDone(true);
    setTimeout(onClose, 1200);
  };

  return (
    <div style={{ position: 'fixed', inset: 0, zIndex: 100, display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'rgba(0,0,0,0.6)', backdropFilter: 'blur(4px)' }} onClick={onClose}>
      <div style={{ width: '100%', maxWidth: 400, background: C.cardBg, border: `1px solid ${C.cardBorder}`, borderRadius: 16, padding: 24, boxShadow: '0 20px 60px rgba(0,0,0,0.5)' }} onClick={e => e.stopPropagation()}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
          <h3 style={{ margin: 0, fontSize: 15, fontWeight: 900, color: C.textPrimary }}>Add {symbol} to Portfolio</h3>
          <button onClick={onClose} style={{ background: 'none', border: 'none', color: C.textMuted, cursor: 'pointer', fontSize: 18 }}>×</button>
        </div>

        {done ? (
          <div style={{ textAlign: 'center', padding: '20px 0', color: C.accentGreen, fontSize: 13, fontWeight: 700 }}>✓ Added!</div>
        ) : (
          <>
            <div style={{ display: 'flex', gap: 8, marginBottom: 12 }}>
              {(['HOLDING', 'WATCHLIST'] as const).map(k => (
                <button key={k} onClick={() => setKind(k)} style={{
                  flex: 1, padding: '8px 0', borderRadius: 8, fontSize: 11, fontWeight: 700, cursor: 'pointer',
                  border: `1px solid ${kind === k ? 'rgba(34,197,94,0.4)' : C.cardBorder}`,
                  background: kind === k ? 'rgba(34,197,94,0.1)' : C.innerRowBg,
                  color: kind === k ? C.accentGreen : C.textSecondary,
                }}>{k}</button>
              ))}
            </div>
            {kind === 'HOLDING' && (
              <div style={{ display: 'flex', gap: 8, marginBottom: 12 }}>
                <div style={{ flex: 1 }}>
                  <label style={{ fontSize: 9, fontWeight: 700, color: C.textMuted, textTransform: 'uppercase', letterSpacing: '0.08em', display: 'block', marginBottom: 4 }}>Shares</label>
                  <input value={shares} onChange={e => setShares(e.target.value)} type="number" style={{ width: '100%', padding: '8px 10px', borderRadius: 8, border: `1px solid ${C.cardBorder}`, background: C.innerRowBg, color: C.textPrimary, fontSize: 13, fontFamily: 'JetBrains Mono, monospace', outline: 'none' }} />
                </div>
                <div style={{ flex: 1 }}>
                  <label style={{ fontSize: 9, fontWeight: 700, color: C.textMuted, textTransform: 'uppercase', letterSpacing: '0.08em', display: 'block', marginBottom: 4 }}>Avg Cost</label>
                  <input value={avgCost} onChange={e => setAvgCost(e.target.value)} type="number" step="0.01" style={{ width: '100%', padding: '8px 10px', borderRadius: 8, border: `1px solid ${C.cardBorder}`, background: C.innerRowBg, color: C.textPrimary, fontSize: 13, fontFamily: 'JetBrains Mono, monospace', outline: 'none' }} />
                </div>
              </div>
            )}
            {err && <div style={{ fontSize: 11, color: C.accentRed, marginBottom: 8 }}>{err}</div>}
            <button onClick={handleSave} disabled={saving} style={{
              width: '100%', padding: '10px 0', borderRadius: 10, border: 'none', cursor: 'pointer',
              background: C.accentGreen, color: '#fff', fontSize: 12, fontWeight: 800,
              opacity: saving ? 0.5 : 1, transition: 'opacity 0.15s',
            }}>
              {saving ? 'Saving...' : `Add ${symbol}`}
            </button>
          </>
        )}
      </div>
    </div>
  );
};

/* ══════════════════════════════════════════════════
   Karna Picks — Main Component
   ══════════════════════════════════════════════════ */
const KarnaPicks: React.FC = () => {
  const { user } = useAuth();
  const userId = user?.id;

  const [picks, setPicks] = useState<Pick[]>([]);
  const [trackRecord, setTrackRecord] = useState<TrackRecord | null>(null);
  const [follows, setFollows] = useState<Follow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<Filter>('ALL');
  const [sortKey, setSortKey] = useState<SortKey>('admin');
  const [addModal, setAddModal] = useState<{ symbol: string; price: number | null } | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  /* ── Fetch ──────────────────────────────────── */
  const fetchAll = useCallback(async (): Promise<boolean> => {
    const [picksRes, trRes, followsRes] = await Promise.all([
      supabase.from('admin_picks_board').select('*').order('sort_order', { nullsFirst: false }),
      supabase.from('admin_picks_track_record').select('*').single(),
      userId ? supabase.from('admin_pick_follows').select('symbol, alert_dip_1, alert_dip_2').eq('user_id', userId) : Promise.resolve({ data: [], error: null }),
    ]);
    if (picksRes.error) { setError(picksRes.error.message); setLoading(false); return false; }
    setPicks((picksRes.data || []).map(normalizePick)); setError(null);
    if (trRes.data && !trRes.error) setTrackRecord(trRes.data as TrackRecord);
    if (followsRes.data) setFollows((followsRes.data || []) as Follow[]);
    setLoading(false);
    return true;
  }, [userId]);

  const handleRefresh = useCallback(async () => {
    setRefreshing(true);
    const ok = await fetchAll();
    if (!ok) setToastMsg('Refresh failed — check connection');
    setRefreshing(false);
  }, [fetchAll]);

  // Initial fetch
  useEffect(() => { fetchAll(); }, [fetchAll]);

  // Smart auto-refresh: every 60s when tab visible + market open; refetch on tab regain
  useEffect(() => {
    let iv: ReturnType<typeof setInterval> | null = null;
    const start = () => { stop(); iv = setInterval(() => { if (!document.hidden && isMarketOpen()) fetchAll(); }, 60_000); };
    const stop = () => { if (iv) { clearInterval(iv); iv = null; } };
    const onVis = () => { if (!document.hidden) { fetchAll(); start(); } else { stop(); } };
    start();
    document.addEventListener('visibilitychange', onVis);
    return () => { stop(); document.removeEventListener('visibilitychange', onVis); };
  }, [fetchAll]);

  // Auto-dismiss toast
  useEffect(() => {
    if (!toastMsg) return;
    const t = setTimeout(() => setToastMsg(null), 4000);
    return () => clearTimeout(t);
  }, [toastMsg]);

  // Derived: price freshness
  const newestPriceAsOf = useMemo(() => {
    const dates = picks.map(p => p.price_as_of).filter(Boolean) as string[];
    return dates.length > 0 ? dates.reduce((a, b) => a > b ? a : b) : null;
  }, [picks]);
  const anyLive = useMemo(() => picks.some(p => p.price_is_live), [picks]);

  // Re-render relative time every 30s
  const [, setTick] = useState(0);
  useEffect(() => { const iv = setInterval(() => setTick(t => t + 1), 30_000); return () => clearInterval(iv); }, []);

  /* ── Follow / Unfollow ─────────────────────── */
  const handleFollow = async (symbol: string) => {
    if (!userId) return;
    setFollows(prev => [...prev, { symbol, alert_dip_1: true, alert_dip_2: false }]);
    await supabase.from('admin_pick_follows').insert({ user_id: userId, symbol, alert_dip_1: true });
  };

  const handleUnfollow = async (symbol: string) => {
    if (!userId) return;
    setFollows(prev => prev.filter(f => f.symbol !== symbol));
    await supabase.from('admin_pick_follows').delete().eq('user_id', userId).eq('symbol', symbol);
  };

  const handleToggleAlert = async (symbol: string, field: 'alert_dip_1' | 'alert_dip_2', val: boolean) => {
    if (!userId) return;
    setFollows(prev => prev.map(f => f.symbol === symbol ? { ...f, [field]: val } : f));
    await supabase.from('admin_pick_follows').update({ [field]: val }).eq('user_id', userId).eq('symbol', symbol);
  };

  /* ── Filter + Sort ─────────────────────────── */
  const followSet = useMemo(() => new Set(follows.map(f => f.symbol)), [follows]);

  const filtered = useMemo(() => {
    let arr = picks;
    switch (filter) {
      case 'CORE': arr = arr.filter(p => p.category === 'CORE'); break;
      case 'SWING': arr = arr.filter(p => p.category === 'SWING'); break;
      case 'DIP': arr = arr.filter(p => p.category === 'DIP'); break;
      case 'DIP_ZONE': arr = arr.filter(p => p.level_zone === 'AT_DIP_1' || p.level_zone === 'AT_DIP_2'); break;
      case 'BULLISH': arr = arr.filter(p => (p.fc_bias || '').toUpperCase() === 'BULLISH'); break;
      case 'BEARISH': arr = arr.filter(p => (p.fc_bias || '').toUpperCase() === 'BEARISH'); break;
      case 'FOLLOWING': arr = arr.filter(p => followSet.has(p.symbol)); break;
    }
    return arr;
  }, [picks, filter, followSet]);

  const sorted = useMemo(() => {
    const arr = [...filtered];
    switch (sortKey) {
      case 'admin': arr.sort((a, b) => (a.sort_order ?? 9999) - (b.sort_order ?? 9999)); break;
      case 'dip1': {
        arr.sort((a, b) => {
          const da = a.price != null && a.dip_buy_1 != null ? (a.price - a.dip_buy_1) / a.dip_buy_1 : 999;
          const db = b.price != null && b.dip_buy_1 != null ? (b.price - b.dip_buy_1) / b.dip_buy_1 : 999;
          return da - db;
        });
        break;
      }
      case 'confidence': arr.sort((a, b) => (b.fc_confidence_pct ?? -1) - (a.fc_confidence_pct ?? -1)); break;
      case 'change': arr.sort((a, b) => (b.change_pct ?? 0) - (a.change_pct ?? 0)); break;
    }
    return arr;
  }, [filtered, sortKey]);

  /* ── Filter counts ─────────────────────────── */
  const counts = useMemo(() => ({
    ALL: picks.length,
    CORE: picks.filter(p => p.category === 'CORE').length,
    SWING: picks.filter(p => p.category === 'SWING').length,
    DIP: picks.filter(p => p.category === 'DIP').length,
    DIP_ZONE: picks.filter(p => p.level_zone === 'AT_DIP_1' || p.level_zone === 'AT_DIP_2').length,
    BULLISH: picks.filter(p => (p.fc_bias || '').toUpperCase() === 'BULLISH').length,
    BEARISH: picks.filter(p => (p.fc_bias || '').toUpperCase() === 'BEARISH').length,
    FOLLOWING: picks.filter(p => followSet.has(p.symbol)).length,
  }), [picks, followSet]);

  const filters: { key: Filter; label: string }[] = [
    { key: 'ALL', label: 'All' },
    { key: 'CORE', label: 'Core' },
    { key: 'SWING', label: 'Swing' },
    { key: 'DIP', label: 'Dip' },
    { key: 'DIP_ZONE', label: 'In dip zone' },
    { key: 'BULLISH', label: 'AI bullish' },
    { key: 'BEARISH', label: 'AI bearish' },
    { key: 'FOLLOWING', label: 'Following' },
  ];

  const sortOptions: { key: SortKey; label: string }[] = [
    { key: 'admin', label: 'Admin order' },
    { key: 'dip1', label: 'Closest to Dip 1' },
    { key: 'confidence', label: 'AI confidence' },
    { key: 'change', label: 'Change %' },
  ];

  return (
    <div style={{ minHeight: '100vh', background: C.pageBg, color: C.textPrimary, fontFamily: 'Inter, sans-serif' }}>
      <style>{`@import url('https://fonts.googleapis.com/css2?family=JetBrains+Mono:wght@400;500;700;800;900&display=swap');
@keyframes kp-pulse { 0%,100% { opacity: 0.7; } 50% { opacity: 0.4; } }
@keyframes kp-spin { to { transform: rotate(360deg); } }`}</style>

      <div style={{ maxWidth: 1600, margin: '0 auto', padding: '28px 32px', display: 'flex', flexDirection: 'column', gap: 20 }}>

        {/* ── Header ───────────────────────────── */}
        <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12 }}>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 4 }}>
              <div style={{ width: 36, height: 36, borderRadius: 10, background: 'rgba(34,197,94,0.15)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                <span className="material-symbols-outlined" style={{ color: C.accentGreen, fontSize: 20 }}>star</span>
              </div>
              <h1 style={{ margin: 0, fontSize: 20, fontWeight: 900, color: C.textPrimary, letterSpacing: '-0.02em' }}>Karna Picks</h1>
              {trackRecord && trackRecord.n_graded > 0 && (
                <span style={{ fontSize: 10, fontWeight: 700, padding: '3px 10px', borderRadius: 20, background: 'rgba(34,197,94,0.1)', border: '1px solid rgba(34,197,94,0.3)', color: C.accentGreen, fontFamily: 'JetBrains Mono, monospace', display: 'inline-flex', alignItems: 'center' }}>
                  Forecast record: {trackRecord.hits}/{trackRecord.n_graded} ({fmt(trackRecord.hit_rate_pct, 0)}%)<InfoTip text="Each forecast is scored after the day closes, misses included." />
                </span>
              )}
            </div>
            <p style={{ margin: 0, fontSize: 11, color: C.textMuted }}>Admin-curated stocks with a next-session AI forecast</p>
            <p style={{ margin: '4px 0 0', fontSize: 9, color: C.textMuted, fontStyle: 'italic' }}>Educational only — not investment advice.</p>
          </div>

          {/* Sort + freshness + refresh */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            {newestPriceAsOf && (
              <span style={{ fontSize: 10, color: C.textMuted, fontFamily: 'JetBrains Mono, monospace' }}>
                Updated {relativeTime(newestPriceAsOf)}
              </span>
            )}
            <span style={{
              fontSize: 9, fontWeight: 700, padding: '2px 8px', borderRadius: 10,
              background: anyLive ? 'rgba(34,197,94,0.1)' : 'rgba(107,114,128,0.1)',
              border: `1px solid ${anyLive ? 'rgba(34,197,94,0.3)' : 'rgba(107,114,128,0.25)'}`,
              color: anyLive ? C.accentGreen : C.textMuted,
              display: 'inline-flex', alignItems: 'center', gap: 4,
            }}>
              <span style={{ width: 6, height: 6, borderRadius: '50%', background: anyLive ? C.accentGreen : C.textMuted }} />
              {anyLive ? 'LIVE' : 'CLOSE'}
            </span>
            <span style={{ fontSize: 9, fontWeight: 700, color: C.textMuted, textTransform: 'uppercase', letterSpacing: '0.08em' }}>Sort</span>
            <select
              value={sortKey}
              onChange={e => setSortKey(e.target.value as SortKey)}
              style={{ padding: '5px 10px', borderRadius: 8, border: `1px solid ${C.cardBorder}`, background: C.innerRowBg, color: C.textPrimary, fontSize: 11, fontWeight: 600, outline: 'none', cursor: 'pointer' }}
            >
              {sortOptions.map(o => <option key={o.key} value={o.key}>{o.label}</option>)}
            </select>
            <button onClick={handleRefresh} disabled={refreshing} style={{ padding: '5px 10px', borderRadius: 8, border: `1px solid ${C.cardBorder}`, background: C.innerRowBg, color: C.textSecondary, cursor: refreshing ? 'default' : 'pointer', fontSize: 11, fontWeight: 700, display: 'flex', alignItems: 'center', gap: 4, opacity: refreshing ? 0.5 : 1, transition: 'opacity 0.15s' }}>
              <span className="material-symbols-outlined" style={{ fontSize: 14, animation: refreshing ? 'kp-spin 1s linear infinite' : 'none' }}>refresh</span>
            </button>
          </div>
        </div>

        {/* ── Guide ────────────────────────────── */}
        <GuidePanel />

        {/* ── Filter chips ─────────────────────── */}
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          {filters.map(f => {
            const active = filter === f.key;
            const count = counts[f.key];
            return (
              <button key={f.key} onClick={() => setFilter(f.key)} style={{
                display: 'flex', alignItems: 'center', gap: 5,
                padding: '5px 12px', borderRadius: 20, cursor: 'pointer',
                border: `1px solid ${active ? 'rgba(34,197,94,0.5)' : C.cardBorder}`,
                background: active ? 'rgba(34,197,94,0.1)' : C.innerRowBg,
                color: active ? C.accentGreen : C.textSecondary,
                fontSize: 10, fontWeight: 700, transition: 'all 0.15s',
              }}>
                {f.label}
                <span style={{ fontSize: 9, fontWeight: 900, background: 'rgba(0,0,0,0.2)', padding: '1px 5px', borderRadius: 10, minWidth: 16, textAlign: 'center' }}>{count}</span>
              </button>
            );
          })}
        </div>

        {/* ── Error ────────────────────────────── */}
        {error && (
          <div style={{ background: 'rgba(239,68,68,0.08)', border: '1px solid rgba(239,68,68,0.35)', borderRadius: 12, padding: '12px 18px', display: 'flex', alignItems: 'center', gap: 10 }}>
            <span style={{ fontSize: 14 }}>⚠️</span>
            <span style={{ fontSize: 12, color: C.accentRed, flex: 1 }}>{error}</span>
            <button onClick={fetchAll} style={{ background: 'rgba(239,68,68,0.12)', border: '1px solid rgba(239,68,68,0.4)', borderRadius: 8, padding: '5px 12px', cursor: 'pointer', color: C.accentRed, fontSize: 10, fontWeight: 700 }}>Retry</button>
          </div>
        )}

        {/* ── Loading / Empty / Grid ───────────── */}
        {loading ? (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(380px, 1fr))', gap: 16 }}>
            {Array.from({ length: 6 }).map((_, i) => <SkeletonCard key={i} />)}
          </div>
        ) : sorted.length === 0 ? (
          <div style={{ textAlign: 'center', padding: '64px 0', background: C.cardBg, border: `1px solid ${C.cardBorder}`, borderRadius: 12 }}>
            <span className="material-symbols-outlined" style={{ fontSize: 40, color: C.textMuted, marginBottom: 8, display: 'block' }}>star_border</span>
            <p style={{ fontSize: 14, fontWeight: 700, color: C.textSecondary, margin: '0 0 4px' }}>No picks yet</p>
            <p style={{ fontSize: 11, color: C.textMuted }}>Admin-curated picks will appear here.</p>
          </div>
        ) : (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(380px, 1fr))', gap: 16 }}>
            {sorted.map(p => (
              <PickCard
                key={p.id}
                pick={p}
                follow={follows.find(f => f.symbol === p.symbol)}
                onFollow={handleFollow}
                onUnfollow={handleUnfollow}
                onToggleAlert={handleToggleAlert}
                onAddPortfolio={(sym, price) => setAddModal({ symbol: sym, price })}
              />
            ))}
          </div>
        )}

        {/* ── Footer ───────────────────────────── */}
        <div style={{ textAlign: 'center', paddingTop: 16, borderTop: `1px solid ${C.cardBorder}` }}>
          <p style={{ margin: 0, fontSize: 10, color: C.textMuted, textTransform: 'uppercase', letterSpacing: '0.1em' }}>
            Karna Picks · Auto-refreshes during market hours
          </p>
        </div>
      </div>

      {/* Add-to-portfolio modal */}
      {addModal && userId && (
        <AddModal symbol={addModal.symbol} price={addModal.price} userId={userId} onClose={() => setAddModal(null)} />
      )}

      {/* Refresh error toast */}
      {toastMsg && (
        <div style={{ position: 'fixed', bottom: 24, right: 24, zIndex: 100, background: 'rgba(239,68,68,0.12)', border: '1px solid rgba(239,68,68,0.35)', borderRadius: 10, padding: '10px 16px', display: 'flex', alignItems: 'center', gap: 8, boxShadow: '0 8px 24px rgba(0,0,0,0.5)' }}>
          <span style={{ fontSize: 13 }}>⚠️</span>
          <span style={{ fontSize: 11, color: C.accentRed }}>{toastMsg}</span>
          <button onClick={() => setToastMsg(null)} style={{ background: 'none', border: 'none', color: C.textMuted, cursor: 'pointer', fontSize: 14, padding: 0, marginLeft: 4 }}>×</button>
        </div>
      )}
    </div>
  );
};

export default KarnaPicks;
