import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { supabase } from '../../services/supabase';
import { useAuth } from '../../services/useAuth';

/* ── Colors (Iron Gate palette) ────────────────── */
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
    sort_order: pf(raw.sort_order),
  };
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
    <div style={{ position: 'relative', height: 28, background: C.innerRowBg, borderRadius: 6, overflow: 'visible', marginTop: 4 }}>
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
          <span style={{ fontSize: 10, fontWeight: 700, fontFamily: 'JetBrains Mono, monospace', color: C.textPrimary }}>{fmt(p.fc_confidence_pct, 0)}%</span>
        )}
        {p.fc_low_edge && (
          <span style={{ fontSize: 8, fontWeight: 700, padding: '1px 5px', borderRadius: 3, background: 'rgba(107,114,128,0.15)', border: '1px solid rgba(107,114,128,0.25)', color: '#6B7280' }}>low edge</span>
        )}
      </div>
      {(p.fc_expected_low != null || p.fc_expected_high != null) && (
        <div style={{ fontSize: 11, color: C.textSecondary, marginBottom: 4 }}>
          Range <span style={{ fontWeight: 700, fontFamily: 'JetBrains Mono, monospace', color: C.textPrimary }}>{fmtDollar(p.fc_expected_low)}–{fmtDollar(p.fc_expected_high)}</span>
        </div>
      )}
      {p.fc_summary && (
        <div style={{ fontSize: 10, color: C.textMuted, lineHeight: 1.4, display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>
          {p.fc_summary}
        </div>
      )}
      {(p.fc_n_graded ?? 0) > 0 && (
        <div style={{ fontSize: 9, color: C.textMuted, marginTop: 4, fontFamily: 'JetBrains Mono, monospace' }}>
          {p.fc_hits ?? 0}/{p.fc_n_graded} correct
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
        <div style={{ marginLeft: 'auto', display: 'flex', alignItems: 'baseline', gap: 6 }}>
          {p.price != null && <span style={{ fontSize: 18, fontWeight: 900, fontFamily: 'JetBrains Mono, monospace', color: C.textPrimary }}>{fmtDollar(p.price)}</span>}
          <span style={{ fontSize: 12, fontWeight: 700, fontFamily: 'JetBrains Mono, monospace', color: isUp ? C.accentGreen : C.accentRed }}>
            {isUp ? '+' : ''}{fmt(changePct)}%
          </span>
          {p.price_stale && <span style={{ fontSize: 8, fontWeight: 700, padding: '1px 4px', borderRadius: 3, background: 'rgba(107,114,128,0.15)', color: '#6B7280' }}>stale</span>}
        </div>
      </div>

      {/* AI Forecast */}
      <ForecastBlock p={p} />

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

  /* ── Fetch ──────────────────────────────────── */
  const fetchAll = useCallback(async () => {
    const [picksRes, trRes, followsRes] = await Promise.all([
      supabase.from('admin_picks_board').select('*').order('sort_order', { nullsFirst: false }),
      supabase.from('admin_picks_track_record').select('*').single(),
      userId ? supabase.from('admin_pick_follows').select('symbol, alert_dip_1, alert_dip_2').eq('user_id', userId) : Promise.resolve({ data: [], error: null }),
    ]);
    if (picksRes.error) { setError(picksRes.error.message); }
    else { setPicks((picksRes.data || []).map(normalizePick)); setError(null); }
    if (trRes.data && !trRes.error) setTrackRecord(trRes.data as TrackRecord);
    if (followsRes.data) setFollows((followsRes.data || []) as Follow[]);
    setLoading(false);
  }, [userId]);

  useEffect(() => {
    fetchAll();
    const iv = setInterval(fetchAll, 60_000);
    return () => clearInterval(iv);
  }, [fetchAll]);

  useEffect(() => {
    const h = () => fetchAll();
    window.addEventListener('focus', h);
    return () => window.removeEventListener('focus', h);
  }, [fetchAll]);

  /* ── Follow / Unfollow ─────────────────────── */
  const handleFollow = async (symbol: string) => {
    if (!userId) return;
    setFollows(prev => [...prev, { symbol, alert_dip_1: false, alert_dip_2: false }]);
    await supabase.from('admin_pick_follows').insert({ user_id: userId, symbol });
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
                <span style={{ fontSize: 10, fontWeight: 700, padding: '3px 10px', borderRadius: 20, background: 'rgba(34,197,94,0.1)', border: '1px solid rgba(34,197,94,0.3)', color: C.accentGreen, fontFamily: 'JetBrains Mono, monospace' }}>
                  Forecast record: {trackRecord.hits}/{trackRecord.n_graded} ({fmt(trackRecord.hit_rate_pct, 0)}%)
                </span>
              )}
            </div>
            <p style={{ margin: 0, fontSize: 11, color: C.textMuted }}>Admin-curated stocks with a next-session AI forecast</p>
            <p style={{ margin: '4px 0 0', fontSize: 9, color: C.textMuted, fontStyle: 'italic' }}>Educational only — not investment advice.</p>
          </div>

          {/* Sort dropdown */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <span style={{ fontSize: 9, fontWeight: 700, color: C.textMuted, textTransform: 'uppercase', letterSpacing: '0.08em' }}>Sort</span>
            <select
              value={sortKey}
              onChange={e => setSortKey(e.target.value as SortKey)}
              style={{ padding: '5px 10px', borderRadius: 8, border: `1px solid ${C.cardBorder}`, background: C.innerRowBg, color: C.textPrimary, fontSize: 11, fontWeight: 600, outline: 'none', cursor: 'pointer' }}
            >
              {sortOptions.map(o => <option key={o.key} value={o.key}>{o.label}</option>)}
            </select>
            <button onClick={fetchAll} style={{ padding: '5px 10px', borderRadius: 8, border: `1px solid ${C.cardBorder}`, background: C.innerRowBg, color: C.textSecondary, cursor: 'pointer', fontSize: 11, fontWeight: 700, display: 'flex', alignItems: 'center', gap: 4 }}>
              <span className="material-symbols-outlined" style={{ fontSize: 14 }}>refresh</span>
            </button>
          </div>
        </div>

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
            Karna Picks · Refreshes every 60s
          </p>
        </div>
      </div>

      {/* Add-to-portfolio modal */}
      {addModal && userId && (
        <AddModal symbol={addModal.symbol} price={addModal.price} userId={userId} onClose={() => setAddModal(null)} />
      )}
    </div>
  );
};

export default KarnaPicks;
