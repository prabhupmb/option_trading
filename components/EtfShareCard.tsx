import React, { useEffect, useState, useRef } from 'react';
import { supabase } from '../services/supabase';

/* ─── Theme (matches ETF Forecast dark terminal) ─── */
const C = {
  pageBg: '#0D1414',
  cardBg: '#131C1C',
  cardBorder: '#1F2A2A',
  innerRowBg: '#182222',
  textPrimary: '#E0F0E0',
  textSecondary: '#7A8C8C',
  textMuted: '#4A5959',
  accentGreen: '#22C55E',
  accentRed: '#EF4444',
  accentAmber: '#F59E0B',
  neutral: '#6B7280',
  blue: '#3B82F6',
} as const;

const fmtPrice = (v: number | null): string =>
  v == null ? '\u2014' : `$${v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const fmtDate = (d: string, withWeekday = true): string => {
  const [y, m, day] = d.split('-').map(Number);
  const date = new Date(y, m - 1, day);
  return withWeekday
    ? date.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })
    : date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
};

/* ─── Types ─── */
interface EtfForecast {
  symbol: string;
  name: string;
  sort_order: number;
  base_date: string;
  target_date: string;
  bias: 'BULLISH' | 'BEARISH' | 'NEUTRAL';
  strength: 'STRONG' | 'MODERATE' | 'WEAK';
  confidence_pct: number;
  low_edge: boolean;
  base_close: number;
  expected_low: number;
  expected_high: number;
  invalidation: number | null;
}

interface EtfScore {
  symbol: string;
  sort_order: number;
  target_date: string;
  bias: 'BULLISH' | 'BEARISH' | 'NEUTRAL';
  result: 'HIT' | 'MISS';
  actual_return_pct: number;
}

const biasChip = (b: string) => {
  const m: Record<string, { bg: string; border: string; color: string }> = {
    BULLISH: { bg: 'rgba(34,197,94,0.12)', border: 'rgba(34,197,94,0.5)', color: C.accentGreen },
    BEARISH: { bg: 'rgba(239,68,68,0.12)', border: 'rgba(239,68,68,0.5)', color: C.accentRed },
    NEUTRAL: { bg: 'rgba(107,114,128,0.12)', border: 'rgba(107,114,128,0.5)', color: C.neutral },
  };
  return m[b] ?? m.NEUTRAL;
};

/* ─── Chip ─── */
const Chip: React.FC<{ label: string; bg: string; border: string; color: string; email?: boolean }> = ({ label, bg, border, color, email }) => (
  <span style={{
    display: 'inline-flex', alignItems: 'center', padding: email ? '2px 10px' : '2px 8px', borderRadius: 20,
    background: bg, border: `1px solid ${border}`, fontSize: email ? 12 : 10, fontWeight: 700,
    color, letterSpacing: '0.06em', textTransform: 'uppercase',
  }}>
    {label}
  </span>
);

/* ─── Range Bar ─── */
const RangeBar: React.FC<{ f: EtfForecast }> = ({ f }) => {
  const span = f.expected_high - f.expected_low;
  const pad = span * 0.25;
  const lo = f.expected_low - pad;
  const hi = f.expected_high + pad;
  const range = hi - lo;
  if (range <= 0) return null;
  const pct = (v: number) => Math.max(0, Math.min(100, ((v - lo) / range) * 100));

  const bandLeft = pct(f.expected_low);
  const bandRight = pct(f.expected_high);
  const closePos = pct(f.base_close);

  return (
    <div>
      <div style={{ position: 'relative', height: 18, borderRadius: 4, background: C.innerRowBg }}>
        {/* Green band */}
        <div style={{
          position: 'absolute', left: `${bandLeft}%`, width: `${bandRight - bandLeft}%`, top: 0, bottom: 0,
          background: 'rgba(34,197,94,0.18)', borderLeft: '1px solid rgba(34,197,94,0.4)', borderRight: '1px solid rgba(34,197,94,0.4)',
          borderRadius: 3,
        }} />
        {/* Close marker */}
        <div style={{
          position: 'absolute', left: `${closePos}%`, top: 0, bottom: 0, width: 2,
          background: C.textPrimary, transform: 'translateX(-50%)', opacity: 0.9,
        }} />
        {/* Close label */}
        <div style={{
          position: 'absolute', left: `${closePos}%`, top: -16, transform: 'translateX(-50%)',
          fontSize: 8, color: C.textSecondary, whiteSpace: 'nowrap', fontWeight: 600,
        }}>
          Today{'\u2019'}s close
        </div>
        {/* Normal day label */}
        <div style={{
          position: 'absolute', left: `${(bandLeft + bandRight) / 2}%`, top: '50%',
          transform: 'translate(-50%, -50%)', fontSize: 8, color: 'rgba(34,197,94,0.7)', fontWeight: 700,
          letterSpacing: '0.04em', textTransform: 'uppercase', whiteSpace: 'nowrap',
        }}>
          Normal day
        </div>
      </div>
      <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 3, fontSize: 10, fontFamily: 'JetBrains Mono, monospace', color: C.textMuted }}>
        <span>{fmtPrice(f.expected_low)}</span>
        <span>{fmtPrice(f.expected_high)}</span>
      </div>
    </div>
  );
};

/* ─── Tile ─── */
const Tile: React.FC<{ f: EtfForecast }> = ({ f }) => {
  const bc = biasChip(f.bias);
  const plainText = f.low_edge
    ? 'Close to a coin flip, treat the direction lightly.'
    : f.bias === 'NEUTRAL'
      ? 'No clear lean, expect a quiet day.'
      : `Signals lean ${f.bias === 'BEARISH' ? 'down' : 'up'}.`;

  const invText = f.invalidation != null
    ? `View is wrong ${f.invalidation > f.base_close ? 'above' : 'below'} ${fmtPrice(f.invalidation)}`
    : null;

  return (
    <div style={{
      background: C.cardBg, border: `1px solid ${C.cardBorder}`, borderRadius: 12,
      padding: '16px 18px', display: 'flex', flexDirection: 'column', gap: 10,
    }}>
      {/* Top line */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <span style={{ fontSize: 18, fontWeight: 900, fontFamily: 'JetBrains Mono, monospace', color: C.textPrimary }}>{f.symbol}</span>
        <span style={{ fontSize: 11, color: C.textMuted, flex: 1, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{f.name}</span>
        <div style={{ display: 'flex', gap: 4, flexShrink: 0 }}>
          <Chip label={f.bias} {...bc} />
          <Chip
            label={f.strength}
            bg={f.strength === 'STRONG' ? bc.bg : 'rgba(107,114,128,0.08)'}
            border={f.strength === 'STRONG' ? bc.border : C.cardBorder}
            color={f.strength === 'STRONG' ? bc.color : C.textSecondary}
          />
          {f.low_edge && <Chip label="LOW EDGE" bg="rgba(245,158,11,0.12)" border="rgba(245,158,11,0.5)" color={C.accentAmber} />}
        </div>
      </div>

      {/* Hit rate */}
      <div style={{ display: 'flex', alignItems: 'baseline', gap: 6 }}>
        <span style={{ fontSize: 22, fontWeight: 900, fontFamily: 'JetBrains Mono, monospace', color: C.textPrimary }}>
          {f.confidence_pct.toFixed(1)}%
        </span>
        <span style={{ fontSize: 10, color: C.textSecondary }}>historical hit rate</span>
      </div>

      {/* Range bar */}
      <div style={{ marginTop: 8 }}>
        <RangeBar f={f} />
      </div>

      {/* Invalidation */}
      {invText && (
        <div style={{ fontSize: 10, color: C.textMuted }}>{invText}</div>
      )}

      {/* Plain English */}
      <div style={{ fontSize: 10, color: C.textMuted, fontStyle: 'italic' }}>{plainText}</div>
    </div>
  );
};

/* ─── Email Range Bar ─── */
const EmailRangeBar: React.FC<{ f: EtfForecast }> = ({ f }) => {
  const span = f.expected_high - f.expected_low;
  const pad = span * 0.25;
  const lo = f.expected_low - pad;
  const hi = f.expected_high + pad;
  const range = hi - lo;
  if (range <= 0) return null;
  const pct = (v: number) => Math.max(0, Math.min(100, ((v - lo) / range) * 100));

  const bandLeft = pct(f.expected_low);
  const bandRight = pct(f.expected_high);
  const closePos = pct(f.base_close);

  return (
    <div>
      <div style={{ position: 'relative', height: 14, borderRadius: 4, background: C.innerRowBg }}>
        <div style={{
          position: 'absolute', left: `${bandLeft}%`, width: `${bandRight - bandLeft}%`, top: 0, bottom: 0,
          background: 'rgba(34,197,94,0.18)', borderLeft: '1px solid rgba(34,197,94,0.4)', borderRight: '1px solid rgba(34,197,94,0.4)',
          borderRadius: 3,
        }} />
        <div style={{
          position: 'absolute', left: `${closePos}%`, top: 0, bottom: 0, width: 2,
          background: '#fff', transform: 'translateX(-50%)', opacity: 0.9,
        }} />
        <div style={{
          position: 'absolute', left: `${(bandLeft + bandRight) / 2}%`, top: '50%',
          transform: 'translate(-50%, -50%)', fontSize: 9, color: 'rgba(34,197,94,0.7)', fontWeight: 700,
          letterSpacing: '0.04em', textTransform: 'uppercase', whiteSpace: 'nowrap',
        }}>
          Normal day
        </div>
      </div>
      <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 3, fontSize: 14, fontFamily: 'JetBrains Mono, monospace', color: C.textMuted }}>
        <span>{fmtPrice(f.expected_low)}</span>
        <span>{fmtPrice(f.expected_high)}</span>
      </div>
    </div>
  );
};

/* ─── Email Tile (single row, full width) ─── */
const EmailTile: React.FC<{ f: EtfForecast }> = ({ f }) => {
  const bc = biasChip(f.bias);
  const invText = f.invalidation != null
    ? `Wrong ${f.invalidation > f.base_close ? 'above' : 'below'} ${fmtPrice(f.invalidation)}`
    : null;

  return (
    <div style={{
      background: C.cardBg, border: `1px solid ${C.cardBorder}`, borderRadius: 10,
      padding: 14, display: 'flex', flexDirection: 'column', gap: 8,
    }}>
      {/* Row 1: symbol + chips */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <span style={{ fontSize: 22, fontWeight: 900, fontFamily: 'JetBrains Mono, monospace', color: C.textPrimary }}>{f.symbol}</span>
        <div style={{ display: 'flex', gap: 4, marginLeft: 'auto', flexShrink: 0 }}>
          <Chip label={f.bias} {...bc} email />
          <Chip
            label={f.strength}
            bg={f.strength === 'STRONG' ? bc.bg : 'rgba(107,114,128,0.08)'}
            border={f.strength === 'STRONG' ? bc.border : C.cardBorder}
            color={f.strength === 'STRONG' ? bc.color : C.textSecondary}
            email
          />
          {f.low_edge && <Chip label="LOW EDGE" bg="rgba(245,158,11,0.12)" border="rgba(245,158,11,0.5)" color={C.accentAmber} email />}
        </div>
      </div>

      {/* Row 2: hit rate + invalidation */}
      <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between' }}>
        <div style={{ display: 'flex', alignItems: 'baseline', gap: 6 }}>
          <span style={{ fontSize: 26, fontWeight: 900, fontFamily: 'JetBrains Mono, monospace', color: C.textPrimary }}>
            {f.confidence_pct.toFixed(1)}%
          </span>
          <span style={{ fontSize: 15, color: C.textSecondary }}>hit rate</span>
        </div>
        {invText && (
          <span style={{ fontSize: 15, color: C.textMuted }}>{invText}</span>
        )}
      </div>

      {/* Row 3: range bar */}
      <EmailRangeBar f={f} />

      {/* Row 4: low edge warning */}
      {f.low_edge && (
        <div style={{ fontSize: 15, color: C.textMuted, fontStyle: 'italic' }}>
          Close to a coin flip {'\u2014'} treat the direction lightly.
        </div>
      )}
    </div>
  );
};

/* ─── Main Share Card ─── */
const EtfShareCard: React.FC = () => {
  const isEmail = new URLSearchParams(window.location.search).get('layout') === 'email';
  const [forecasts, setForecasts] = useState<EtfForecast[] | null>(null);
  const [scores, setScores] = useState<EtfScore[]>([]);
  const [errored, setErrored] = useState(false);
  const cardRef = useRef<HTMLDivElement>(null);

  // Add noindex meta
  useEffect(() => {
    const meta = document.createElement('meta');
    meta.name = 'robots';
    meta.content = 'noindex,nofollow';
    document.head.appendChild(meta);
    return () => { document.head.removeChild(meta); };
  }, []);

  // Fetch data
  useEffect(() => {
    (async () => {
      try {
        const [fRes, sRes] = await Promise.all([
          supabase.from('etf_forecast_public').select('*').order('sort_order'),
          supabase.from('etf_scorecard_public').select('*').order('sort_order'),
        ]);
        if (fRes.error) throw fRes.error;
        const rows = (fRes.data ?? []).map((r: any) => ({
          symbol: r.symbol,
          name: r.name,
          sort_order: Number(r.sort_order),
          base_date: r.base_date,
          target_date: r.target_date,
          bias: r.bias,
          strength: r.strength,
          confidence_pct: Number(r.confidence_pct),
          low_edge: !!r.low_edge,
          base_close: Number(r.base_close),
          expected_low: Number(r.expected_low),
          expected_high: Number(r.expected_high),
          invalidation: r.invalidation != null ? Number(r.invalidation) : null,
        }));
        setForecasts(rows);
        setScores((sRes.data ?? []).map((r: any) => ({
          symbol: r.symbol,
          sort_order: Number(r.sort_order),
          target_date: r.target_date,
          bias: r.bias,
          result: r.result,
          actual_return_pct: Number(r.actual_return_pct),
        })));
      } catch {
        setErrored(true);
      }
    })();
  }, []);

  // Set data-ready after render + fonts
  useEffect(() => {
    if (forecasts === null && !errored) return; // still loading
    const setReady = () => {
      requestAnimationFrame(() => {
        cardRef.current?.setAttribute('data-ready', 'true');
      });
    };
    document.fonts.ready.then(setReady);
  }, [forecasts, errored]);

  const cardWidth = isEmail ? 600 : 1200;
  const cardPadding = isEmail ? 20 : 32;

  // Loading: empty card, no data-ready
  if (forecasts === null && !errored) {
    return <div id="etf-card" ref={cardRef} style={{ width: cardWidth, background: C.pageBg }} />;
  }

  // Error / empty
  if (errored || !forecasts || forecasts.length === 0) {
    return (
      <div id="etf-card" ref={cardRef} style={{ width: cardWidth, padding: cardPadding, background: C.pageBg, fontFamily: 'Inter, sans-serif' }}>
        <div style={{ textAlign: 'center', padding: '80px 0', color: C.textMuted, fontSize: 16, fontWeight: 600 }}>
          No forecast today
        </div>
      </div>
    );
  }

  const targetDate = forecasts[0].target_date;
  const baseDate = forecasts[0].base_date;
  const bullish = forecasts.filter(f => f.bias === 'BULLISH').length;
  const bearish = forecasts.filter(f => f.bias === 'BEARISH').length;
  const neutral = forecasts.filter(f => f.bias === 'NEUTRAL').length;
  const hits = scores.filter(s => s.result === 'HIT').length;

  /* ─── Email layout ─── */
  if (isEmail) {
    return (
      <div
        id="etf-card"
        ref={cardRef}
        style={{
          width: 600, padding: 20, background: C.pageBg,
          fontFamily: 'Inter, sans-serif', color: C.textPrimary,
          overflow: 'hidden',
        }}
      >
        {/* Header */}
        <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', marginBottom: 20 }}>
          <div>
            <div style={{ fontSize: 20, fontWeight: 900, color: C.textPrimary }}>
              TradingKarna {'\u00B7'} Tomorrow{'\u2019'}s ETF Outlook
            </div>
            <div style={{ fontSize: 14, color: C.textSecondary, marginTop: 4 }}>
              For {fmtDate(targetDate)} {'\u00B7'} based on {fmtDate(baseDate, false)} close
            </div>
          </div>
          <div style={{ display: 'flex', gap: 12, flexShrink: 0 }}>
            {[
              { label: 'Bullish', count: bullish, color: C.accentGreen },
              { label: 'Bearish', count: bearish, color: C.accentRed },
              { label: 'Neutral', count: neutral, color: C.neutral },
            ].map(c => (
              <div key={c.label} style={{ textAlign: 'center' }}>
                <div style={{ fontSize: 22, fontWeight: 900, fontFamily: 'JetBrains Mono, monospace', color: c.color, lineHeight: 1 }}>{c.count}</div>
                <div style={{ fontSize: 9, fontWeight: 700, color: C.textSecondary, textTransform: 'uppercase', letterSpacing: '0.08em', marginTop: 2 }}>{c.label}</div>
              </div>
            ))}
          </div>
        </div>

        {/* Stacked tiles */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12, marginBottom: 16 }}>
          {forecasts.map(f => <EmailTile key={f.symbol} f={f} />)}
        </div>

        {/* Scorecard */}
        {scores.length > 0 && (
          <div style={{
            padding: '10px 14px', background: C.innerRowBg, borderRadius: 8, marginBottom: 16,
          }}>
            <span style={{ fontSize: 15, fontWeight: 700, color: C.textSecondary }}>
              Yesterday: {hits} of {scores.length} right
            </span>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 6 }}>
              {scores.map(s => {
                const isHit = s.result === 'HIT';
                return (
                  <span key={s.symbol} style={{
                    display: 'inline-flex', alignItems: 'center', gap: 3, padding: '2px 10px', borderRadius: 12,
                    background: isHit ? 'rgba(34,197,94,0.12)' : 'rgba(239,68,68,0.12)',
                    border: `1px solid ${isHit ? 'rgba(34,197,94,0.4)' : 'rgba(239,68,68,0.4)'}`,
                    fontSize: 12, fontWeight: 700, color: isHit ? C.accentGreen : C.accentRed,
                  }}>
                    {s.symbol} {isHit ? '\u2713' : '\u2717'}
                  </span>
                );
              })}
            </div>
          </div>
        )}

        {/* Footer */}
        <div style={{ textAlign: 'center', paddingTop: 10, borderTop: `1px solid ${C.cardBorder}` }}>
          <span style={{ fontSize: 12, color: C.textMuted }}>
            tradingkarna.com {'\u00B7'} Statistics, not advice.
          </span>
        </div>
      </div>
    );
  }

  /* ─── Default wide layout (unchanged) ─── */
  return (
    <div
      id="etf-card"
      ref={cardRef}
      style={{
        width: 1200, padding: 32, background: C.pageBg,
        fontFamily: 'Inter, sans-serif', color: C.textPrimary,
      }}
    >
      {/* Header */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 24 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
          <div style={{
            width: 44, height: 44, borderRadius: 10, background: 'rgba(34,197,94,0.15)',
            border: '1px solid rgba(34,197,94,0.4)', display: 'flex', alignItems: 'center', justifyContent: 'center',
            fontSize: 20,
          }}>
            {'\uD83D\uDD2E'}
          </div>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <span style={{ fontSize: 14, fontWeight: 900, color: C.accentGreen, letterSpacing: '0.04em', textTransform: 'uppercase' }}>TradingKarna</span>
              <span style={{ fontSize: 18, fontWeight: 900, color: C.textPrimary, textTransform: 'uppercase', letterSpacing: '-0.01em' }}>
                Tomorrow{'\u2019'}s ETF Outlook
              </span>
            </div>
            <div style={{ fontSize: 12, color: C.textSecondary, marginTop: 2 }}>
              For {fmtDate(targetDate)} {'\u00B7'} based on {fmtDate(baseDate, false)} close
            </div>
          </div>
        </div>

        {/* Counters */}
        <div style={{ display: 'flex', gap: 16 }}>
          {[
            { label: 'Bullish', count: bullish, color: C.accentGreen },
            { label: 'Bearish', count: bearish, color: C.accentRed },
            { label: 'Neutral', count: neutral, color: C.neutral },
          ].map(c => (
            <div key={c.label} style={{ textAlign: 'center' }}>
              <div style={{ fontSize: 28, fontWeight: 900, fontFamily: 'JetBrains Mono, monospace', color: c.color, lineHeight: 1 }}>{c.count}</div>
              <div style={{ fontSize: 9, fontWeight: 700, color: C.textSecondary, textTransform: 'uppercase', letterSpacing: '0.08em', marginTop: 2 }}>{c.label}</div>
            </div>
          ))}
        </div>
      </div>

      {/* Tile grid */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 16, marginBottom: 20 }}>
        {forecasts.map(f => <Tile key={f.symbol} f={f} />)}
      </div>

      {/* Scorecard strip */}
      {scores.length > 0 && (
        <div style={{
          display: 'flex', alignItems: 'center', gap: 10, padding: '10px 16px',
          background: C.innerRowBg, borderRadius: 8, marginBottom: 20,
        }}>
          <span style={{ fontSize: 12, fontWeight: 700, color: C.textSecondary }}>
            Yesterday{'\u2019'}s calls: {hits} of {scores.length} right
          </span>
          <div style={{ display: 'flex', gap: 6, marginLeft: 4 }}>
            {scores.map(s => {
              const isHit = s.result === 'HIT';
              return (
                <span key={s.symbol} style={{
                  display: 'inline-flex', alignItems: 'center', gap: 3, padding: '2px 8px', borderRadius: 12,
                  background: isHit ? 'rgba(34,197,94,0.12)' : 'rgba(239,68,68,0.12)',
                  border: `1px solid ${isHit ? 'rgba(34,197,94,0.4)' : 'rgba(239,68,68,0.4)'}`,
                  fontSize: 10, fontWeight: 700, color: isHit ? C.accentGreen : C.accentRed,
                }}>
                  {s.symbol} {isHit ? '\u2713' : '\u2717'}
                </span>
              );
            })}
          </div>
        </div>
      )}

      {/* Footer */}
      <div style={{ textAlign: 'center', paddingTop: 12, borderTop: `1px solid ${C.cardBorder}` }}>
        <span style={{ fontSize: 10, color: C.textMuted }}>
          tradingkarna.com {'\u00B7'} Forecasts are statistics, not advice. The hit rates show how far to trust them.
        </span>
      </div>
    </div>
  );
};

export default EtfShareCard;
