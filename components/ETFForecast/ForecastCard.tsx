import React, { useState } from 'react';
import { C, fmtPrice, fmtPct } from './constants';
import type { EtfForecastLive, Factor } from './types';

interface Props {
  forecast: EtfForecastLive;
  onOpenHistory: () => void;
}

/* ─── Bias / strength colors ─── */
const biasColors: Record<string, { bg: string; border: string; text: string }> = {
  BULLISH: { bg: 'rgba(34,197,94,0.12)', border: 'rgba(34,197,94,0.5)', text: C.accentGreen },
  BEARISH: { bg: 'rgba(239,68,68,0.12)', border: 'rgba(239,68,68,0.5)', text: C.accentRed },
  NEUTRAL: { bg: 'rgba(107,114,128,0.12)', border: 'rgba(107,114,128,0.5)', text: C.neutral },
};

const symbolTileBg: Record<string, string> = {
  BULLISH: 'rgba(34,197,94,0.15)',
  BEARISH: 'rgba(239,68,68,0.15)',
  NEUTRAL: 'rgba(107,114,128,0.15)',
};

const Pill: React.FC<{ label: string; bg: string; border: string; color: string }> = ({ label, bg, border, color }) => (
  <span style={{
    display: 'inline-flex', alignItems: 'center', padding: '3px 8px', borderRadius: 20,
    background: bg, border: `1px solid ${border}`, fontSize: 10, fontWeight: 700,
    color, letterSpacing: '0.06em', textTransform: 'uppercase',
  }}>
    {label}
  </span>
);

/* ─── Score Bar ─── */
const ScoreBar: React.FC<{ score: number }> = ({ score }) => {
  const pct = ((score + 100) / 200) * 100;
  const isPositive = score >= 0;
  const fillLeft = isPositive ? 50 : pct;
  const fillWidth = isPositive ? pct - 50 : 50 - pct;
  return (
    <div style={{ padding: '8px 0' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 9, color: C.textMuted, marginBottom: 3 }}>
        <span>-100</span>
        <span style={{ fontWeight: 700, fontSize: 11, color: isPositive ? C.accentGreen : C.accentRed }}>
          Score: {score > 0 ? '+' : ''}{score}
        </span>
        <span>+100</span>
      </div>
      <div style={{ position: 'relative', height: 8, borderRadius: 4, background: C.innerRowBg }}>
        {/* Center tick */}
        <div style={{ position: 'absolute', left: '50%', top: -2, bottom: -2, width: 1, background: C.textMuted, transform: 'translateX(-50%)' }} />
        {/* Fill */}
        <div style={{
          position: 'absolute', top: 0, bottom: 0, borderRadius: 4,
          left: `${fillLeft}%`, width: `${Math.max(fillWidth, 0.5)}%`,
          background: isPositive ? C.accentGreen : C.accentRed,
          opacity: 0.7,
        }} />
        {/* Marker dot */}
        <div style={{
          position: 'absolute', left: `${pct}%`, top: '50%',
          transform: 'translate(-50%, -50%)',
          width: 12, height: 12, borderRadius: '50%',
          background: isPositive ? C.accentGreen : C.accentRed,
          border: `2px solid ${C.cardBg}`,
          boxShadow: `0 0 6px ${isPositive ? 'rgba(34,197,94,0.5)' : 'rgba(239,68,68,0.5)'}`,
        }} />
      </div>
    </div>
  );
};

/* ─── Range Strip ─── */
const RangeStrip: React.FC<{ f: EtfForecastLive }> = ({ f }) => {
  const stripMin = f.extended_low ?? f.expected_low ?? f.base_close * 0.98;
  const stripMax = f.extended_high ?? f.expected_high ?? f.base_close * 1.02;
  const range = stripMax - stripMin;
  if (range <= 0) return null;

  const pct = (v: number) => Math.max(0, Math.min(100, ((v - stripMin) / range) * 100));

  const expLowPct = f.expected_low != null ? pct(f.expected_low) : 25;
  const expHighPct = f.expected_high != null ? pct(f.expected_high) : 75;

  type Marker = { price: number; pos: number; label: string; tag: string; color: string; dashed?: boolean; pulsing?: boolean; row?: number };
  const markers: Marker[] = [];

  markers.push({ price: f.base_close, pos: pct(f.base_close), label: fmtPrice(f.base_close), tag: 'prev close', color: C.textSecondary });
  if (f.predicted_close != null)
    markers.push({ price: f.predicted_close, pos: pct(f.predicted_close), label: fmtPrice(f.predicted_close), tag: 'target', color: C.blue, dashed: true });
  if (f.invalidation != null)
    markers.push({ price: f.invalidation, pos: pct(f.invalidation), label: fmtPrice(f.invalidation), tag: f.invalidation < f.base_close ? 'invalid below' : 'invalid above', color: C.accentRed, dashed: true });
  if (f.live_price != null)
    markers.push({ price: f.live_price, pos: pct(f.live_price), label: fmtPrice(f.live_price), tag: 'live', color: C.accentGreen, pulsing: true });

  // Stagger labels
  markers.sort((a, b) => a.pos - b.pos);
  const minGap = 14;
  for (let i = 0; i < markers.length; i++) {
    let row = 0;
    for (let j = 0; j < i; j++) {
      if (Math.abs(markers[i].pos - markers[j].pos) < minGap && (markers[j].row ?? 0) === row) row = 1;
    }
    markers[i].row = row;
  }

  return (
    <div style={{ position: 'relative', marginTop: 48, marginBottom: 8, padding: '0 4px' }}>
      {/* Price labels above strip */}
      {markers.map((m, i) => (
        <div key={i} style={{
          position: 'absolute', left: `${m.pos}%`, bottom: (m.row ?? 0) === 0 ? 32 : 52,
          transform: 'translateX(-50%)', textAlign: 'center', whiteSpace: 'nowrap', zIndex: 2,
        }}>
          <div style={{ fontSize: 10, fontWeight: 700, fontFamily: 'JetBrains Mono, monospace', color: m.color }}>{m.label}</div>
          <div style={{ fontSize: 8, color: C.textMuted, marginTop: 1 }}>{m.tag}</div>
        </div>
      ))}

      {/* Strip bar */}
      <div style={{ position: 'relative', height: 20, borderRadius: 6, background: C.innerRowBg, overflow: 'visible' }}>
        {/* Outer zones */}
        <div style={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: `${expLowPct}%`, background: 'rgba(107,114,128,0.06)', borderRadius: '6px 0 0 6px' }} />
        <div style={{ position: 'absolute', right: 0, top: 0, bottom: 0, width: `${100 - expHighPct}%`, background: 'rgba(107,114,128,0.06)', borderRadius: '0 6px 6px 0' }} />
        {/* Inner band */}
        <div style={{
          position: 'absolute', left: `${expLowPct}%`, width: `${expHighPct - expLowPct}%`, top: 0, bottom: 0,
          background: 'rgba(34,197,94,0.12)', borderLeft: '1px solid rgba(34,197,94,0.3)', borderRight: '1px solid rgba(34,197,94,0.3)',
        }} />
        {/* Vertical marker lines */}
        {markers.filter(m => !m.pulsing).map((m, i) => (
          <div key={i} style={{
            position: 'absolute', left: `${m.pos}%`, top: 0, bottom: 0, width: 0,
            borderLeft: m.dashed ? `1px dashed ${m.color}` : `2px solid ${m.color}`,
            transform: 'translateX(-50%)', zIndex: 1, opacity: 0.8,
          }} />
        ))}
        {/* Live price pulsing dot */}
        {markers.filter(m => m.pulsing).map((m, i) => (
          <div key={i} style={{
            position: 'absolute', left: `${m.pos}%`, top: '50%', transform: 'translate(-50%, -50%)',
            width: 12, height: 12, borderRadius: '50%', background: m.color,
            animation: 'etf-pulse 2s infinite', boxShadow: `0 0 8px ${m.color}`, zIndex: 3,
          }} />
        ))}
      </div>

      {/* Below strip text */}
      <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 6, fontSize: 10, color: C.textMuted }}>
        <span>Expected range {fmtPrice(f.expected_low)} \u2013 {fmtPrice(f.expected_high)}</span>
        <span>Stretch {fmtPrice(f.extended_low)} \u2013 {fmtPrice(f.extended_high)}</span>
      </div>
    </div>
  );
};

/* ─── Contrib bar for Why section ─── */
const ContribBar: React.FC<{ contrib: number; maxAbsContrib: number }> = ({ contrib, maxAbsContrib }) => {
  const pct = maxAbsContrib > 0 ? (Math.abs(contrib) / maxAbsContrib) * 100 : 0;
  const isPos = contrib >= 0;
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 100 }}>
      <div style={{ flex: 1, height: 6, borderRadius: 3, background: C.innerRowBg, position: 'relative' }}>
        <div style={{
          position: 'absolute', top: 0, bottom: 0, borderRadius: 3,
          left: isPos ? 0 : undefined, right: isPos ? undefined : 0,
          width: `${Math.max(pct, 3)}%`,
          background: isPos ? C.accentGreen : C.accentRed, opacity: 0.8,
        }} />
      </div>
      <span style={{ fontSize: 10, fontWeight: 700, fontFamily: 'JetBrains Mono, monospace', color: isPos ? C.accentGreen : C.accentRed, minWidth: 40, textAlign: 'right' }}>
        {isPos ? '+' : ''}{contrib.toFixed(1)}
      </span>
    </div>
  );
};

/* ─── Main Forecast Card ─── */
const ForecastCard: React.FC<Props> = ({ forecast: f, onOpenHistory }) => {
  const [whyOpen, setWhyOpen] = useState(false);
  const bc = biasColors[f.bias] ?? biasColors.NEUTRAL;

  const sortedFactors = [...f.factors].sort((a, b) => Math.abs(b.contrib) - Math.abs(a.contrib));
  const maxAbsContrib = sortedFactors.length > 0 ? Math.abs(sortedFactors[0].contrib) : 1;

  const liveTimePart = f.live_bar_time_et
    ? (() => { const m = f.live_bar_time_et.match(/(\d{1,2}:\d{2})/); return m ? m[1] : f.live_bar_time_et; })()
    : null;

  return (
    <div style={{
      background: C.cardBg, border: `1px solid ${C.cardBorder}`, borderRadius: 14,
      padding: '20px 22px', display: 'flex', flexDirection: 'column', gap: 14,
      transition: 'border-color 0.2s',
    }}
      onMouseEnter={e => (e.currentTarget.style.borderColor = C.cardBorderHover)}
      onMouseLeave={e => (e.currentTarget.style.borderColor = C.cardBorder)}
    >
      {/* Top row: symbol + pills */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
        <div style={{
          width: 44, height: 44, borderRadius: 10, background: symbolTileBg[f.bias] ?? C.innerRowBg,
          border: `1px solid ${bc.border}`, display: 'flex', alignItems: 'center', justifyContent: 'center',
          fontSize: 16, fontWeight: 900, fontFamily: 'JetBrains Mono, monospace', color: bc.text, flexShrink: 0,
        }}>
          {f.symbol.slice(0, 3)}
        </div>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <span style={{ fontSize: 18, fontWeight: 900, fontFamily: 'JetBrains Mono, monospace', color: C.textPrimary }}>{f.symbol}</span>
            {f.name && <span style={{ fontSize: 12, color: C.textMuted, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', maxWidth: 200 }}>{f.name}</span>}
          </div>
        </div>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          <Pill label={f.bias} bg={bc.bg} border={bc.border} color={bc.text} />
          <Pill
            label={f.strength}
            bg={f.strength === 'STRONG' ? bc.bg : 'rgba(107,114,128,0.08)'}
            border={f.strength === 'STRONG' ? bc.border : C.cardBorder}
            color={f.strength === 'STRONG' ? bc.text : C.textSecondary}
          />
          {f.low_edge && <Pill label="LOW EDGE" bg="rgba(245,158,11,0.12)" border="rgba(245,158,11,0.5)" color={C.accentAmber} />}
        </div>
      </div>

      {/* Confidence */}
      <div style={{ display: 'flex', alignItems: 'baseline', gap: 8 }}
        title={f.confidence_pct != null && f.calib_samples != null
          ? `Of ${f.calib_samples} past sessions with a similar setup, ${f.confidence_pct}% moved in the predicted direction.`
          : undefined}
      >
        <span style={{ fontSize: 28, fontWeight: 900, fontFamily: 'JetBrains Mono, monospace', color: C.textPrimary }}>
          {f.confidence_pct != null ? `${f.confidence_pct}%` : '\u2014'}
        </span>
        <span style={{ fontSize: 11, color: C.textSecondary }}>
          historical hit rate{!f.calibrated && f.confidence_pct != null ? ' est.' : ''}
        </span>
      </div>

      {/* Score bar */}
      <ScoreBar score={f.score} />

      {/* Range strip */}
      <RangeStrip f={f} />

      {/* Live row */}
      {f.live_status !== 'NOT_STARTED' ? (
        <div style={{
          display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap',
          padding: '8px 12px', borderRadius: 8, background: C.innerRowBg,
        }}>
          <span style={{ fontSize: 12, fontWeight: 700, fontFamily: 'JetBrains Mono, monospace', color: C.textPrimary }}>
            Live {fmtPrice(f.live_price)}
          </span>
          <span style={{ fontSize: 12, fontWeight: 700, fontFamily: 'JetBrains Mono, monospace', color: (f.live_change_pct ?? 0) >= 0 ? C.accentGreen : C.accentRed }}>
            ({fmtPct(f.live_change_pct)})
          </span>
          {liveTimePart && (
            <span style={{ fontSize: 11, color: C.textMuted }}>{'\u00B7'} {liveTimePart} ET</span>
          )}
          <span style={{ marginLeft: 'auto' }}>
            {f.live_invalidated ? (
              <Pill label="INVALIDATED" bg="rgba(239,68,68,0.12)" border="rgba(239,68,68,0.5)" color={C.accentRed} />
            ) : f.live_status === 'ON_TRACK' ? (
              <Pill label="ON TRACK" bg="rgba(34,197,94,0.12)" border="rgba(34,197,94,0.5)" color={C.accentGreen} />
            ) : (
              <Pill label="OFF TRACK" bg="rgba(245,158,11,0.12)" border="rgba(245,158,11,0.5)" color={C.accentAmber} />
            )}
          </span>
        </div>
      ) : (
        <div style={{ padding: '6px 12px', fontSize: 11, color: C.textMuted, fontStyle: 'italic' }}>
          Session not started
        </div>
      )}

      {/* Graded result */}
      {f.status === 'GRADED' && (
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <span style={{
            padding: '4px 10px', borderRadius: 8, fontSize: 12, fontWeight: 700,
            background: f.result === 'HIT' ? 'rgba(34,197,94,0.12)' : 'rgba(239,68,68,0.12)',
            color: f.result === 'HIT' ? C.accentGreen : C.accentRed,
            border: `1px solid ${f.result === 'HIT' ? 'rgba(34,197,94,0.4)' : 'rgba(239,68,68,0.4)'}`,
          }}>
            {f.result === 'HIT' ? '\u2713 HIT' : '\u2717 MISS'}
          </span>
          {f.actual_return_pct != null && (
            <span style={{ fontSize: 12, fontWeight: 700, fontFamily: 'JetBrains Mono, monospace', color: f.actual_return_pct >= 0 ? C.accentGreen : C.accentRed }}>
              {fmtPct(f.actual_return_pct)}
            </span>
          )}
        </div>
      )}

      {/* Pivots */}
      {(f.s2 != null || f.s1 != null || f.pivot != null || f.r1 != null || f.r2 != null) && (
        <div style={{
          display: 'flex', justifyContent: 'space-between', gap: 4, padding: '6px 10px',
          borderRadius: 6, background: C.innerRowBg, fontSize: 10, fontFamily: 'JetBrains Mono, monospace',
        }}>
          {[
            { label: 'S2', val: f.s2 },
            { label: 'S1', val: f.s1 },
            { label: 'P', val: f.pivot },
            { label: 'R1', val: f.r1 },
            { label: 'R2', val: f.r2 },
          ].map(p => (
            <div key={p.label} style={{ textAlign: 'center', flex: 1 }}>
              <div style={{ color: C.textMuted, fontWeight: 700, fontSize: 9, letterSpacing: '0.06em' }}>{p.label}</div>
              <div style={{ color: C.textSecondary, fontWeight: 600 }}>{p.val != null ? fmtPrice(p.val) : '\u2014'}</div>
            </div>
          ))}
        </div>
      )}

      {/* Why (collapsible) */}
      {f.factors.length > 0 && (
        <div>
          <button
            onClick={() => setWhyOpen(!whyOpen)}
            style={{
              background: 'none', border: 'none', cursor: 'pointer', padding: '4px 0',
              display: 'flex', alignItems: 'center', gap: 6, color: C.textSecondary,
              fontSize: 11, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em',
            }}
          >
            <span style={{ transform: whyOpen ? 'rotate(90deg)' : 'rotate(0deg)', transition: 'transform 0.15s', display: 'inline-block' }}>{'\u25B6'}</span>
            Why
          </button>
          {whyOpen && (
            <div style={{ marginTop: 6, display: 'flex', flexDirection: 'column', gap: 6 }}>
              {f.summary && (
                <p style={{ margin: 0, fontSize: 11, color: C.textMuted, fontStyle: 'italic', lineHeight: 1.4 }}>{f.summary}</p>
              )}
              {sortedFactors.map((factor, i) => (
                <div key={i} style={{ display: 'grid', gridTemplateColumns: '120px 1fr minmax(100px, 140px)', gap: 8, alignItems: 'center', fontSize: 11 }}>
                  <span style={{ fontWeight: 700, color: C.textSecondary, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{factor.label}</span>
                  <span style={{ color: C.textMuted, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{factor.note}</span>
                  <ContribBar contrib={factor.contrib} maxAbsContrib={maxAbsContrib} />
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Footer */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', paddingTop: 8, borderTop: `1px solid ${C.cardBorder}` }}>
        <span style={{ fontSize: 10, color: C.textMuted }}>
          Based on {f.base_date} close
          {f.atr14 != null ? ` \u00B7 ATR ${f.atr14.toFixed(2)}` : ''}
          {f.rsi14 != null ? ` \u00B7 RSI ${f.rsi14.toFixed(1)}` : ''}
        </span>
        <button
          onClick={onOpenHistory}
          style={{
            background: 'none', border: 'none', cursor: 'pointer', padding: '2px 0',
            fontSize: 11, fontWeight: 700, color: C.blue, letterSpacing: '0.03em',
          }}
        >
          History {'\u2192'}
        </button>
      </div>
    </div>
  );
};

export default ForecastCard;
