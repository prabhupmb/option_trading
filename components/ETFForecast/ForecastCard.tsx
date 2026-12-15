import React, { useState } from 'react';
import { C, fmtPrice, fmtPct } from './constants';
import InfoTip from './InfoTip';
import type { EtfForecastLive, Factor } from './types';

interface Props {
  forecast: EtfForecastLive;
  onOpenHistory: () => void;
  tag?: string;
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

const Pill: React.FC<{ label: string; bg: string; border: string; color: string; tip?: string }> = ({ label, bg, border, color, tip }) => (
  <span style={{
    display: 'inline-flex', alignItems: 'center', padding: '3px 8px', borderRadius: 20,
    background: bg, border: `1px solid ${border}`, fontSize: 10, fontWeight: 700,
    color, letterSpacing: '0.06em', textTransform: 'uppercase',
  }}>
    {label}
    {tip && <InfoTip text={tip} />}
  </span>
);

/* ─── Control badge logic ─── */
function getControlInfo(f: EtfForecastLive) {
  const hasLive = f.live_status !== 'NOT_STARTED' && f.live_price != null;
  const ref = hasLive ? f.live_price! : f.base_close;
  const atLabel = hasLive ? 'is at' : 'closed at';
  const { pivot, r1, r2, s1, s2, symbol: sym } = f;

  if (pivot == null || r1 == null || s1 == null) return null;

  const refStr = fmtPrice(ref);
  const pivotStr = fmtPrice(pivot);
  const r1Str = fmtPrice(r1);
  const r2Str = r2 != null ? fmtPrice(r2) : null;
  const s1Str = fmtPrice(s1);
  const s2Str = s2 != null ? fmtPrice(s2) : null;

  if (ref > r1) {
    return {
      label: 'BUYERS STRONGLY IN CONTROL', color: '#16A34A', bg: 'rgba(22,163,74,0.12)', border: 'rgba(22,163,74,0.5)',
      sentence: `${sym} ${atLabel} ${refStr}, above resistance R1 (${r1Str}), so buyers are firmly in control.${r2Str ? ` Next resistance: R2 ${r2Str}.` : ''}`,
      ref,
    };
  }

  const nearPivot = Math.abs(ref / pivot - 1) <= 0.001;

  if (nearPivot) {
    return {
      label: 'BALANCED: AT PIVOT', color: C.neutral, bg: 'rgba(107,114,128,0.12)', border: 'rgba(107,114,128,0.5)',
      sentence: `${sym} is sitting right on its pivot (${pivotStr}). Neither side is in control yet; watch which way it breaks.`,
      ref,
    };
  }

  if (ref > pivot) {
    return {
      label: 'BUYERS IN CONTROL', color: C.accentGreen, bg: 'rgba(34,197,94,0.12)', border: 'rgba(34,197,94,0.5)',
      sentence: `${sym} ${atLabel} ${refStr}, above its pivot of ${pivotStr}, so buyers have the edge. Next upside level: R1 ${r1Str}. If it falls back below ${pivotStr}, sellers take over.`,
      ref,
    };
  }

  if (ref >= s1) {
    return {
      label: 'SELLERS IN CONTROL', color: C.accentRed, bg: 'rgba(239,68,68,0.12)', border: 'rgba(239,68,68,0.5)',
      sentence: `${sym} ${atLabel} ${refStr}, below its pivot of ${pivotStr}, so sellers have the edge going into tomorrow. Buyers need to push back above ${pivotStr} to take control.`,
      ref,
    };
  }

  return {
    label: 'SELLERS STRONGLY IN CONTROL', color: '#DC2626', bg: 'rgba(220,38,38,0.12)', border: 'rgba(220,38,38,0.5)',
    sentence: `${sym} ${atLabel} ${refStr}, below support S1 (${s1Str}), so sellers are firmly in control.${s2Str ? ` Next support: S2 ${s2Str}.` : ''}`,
    ref,
  };
}

/* ─── Plain English summary ─── */
function getPlainEnglish(f: EtfForecastLive): string[] {
  const sym = f.symbol;
  const lines: string[] = [];

  // 1. Direction
  if (f.bias === 'NEUTRAL') {
    lines.push('No clear direction. Signals are mixed, so expect a sideways day.');
  } else if (f.low_edge) {
    const dir = f.bias === 'BEARISH' ? 'down' : 'up';
    let line = `Signals lean ${dir}, but this setup has been right only ${f.confidence_pct ?? '?'}% of the time for ${sym}, so treat the direction as a coin flip.`;
    if (!f.calibrated) line += ' (limited history, so this is an estimate).';
    lines.push(line);
  } else {
    const dir = f.bias === 'BEARISH' ? 'down' : 'up';
    let line = `Signals lean ${dir}. In the past, similar setups were right ${f.confidence_pct ?? '?'}% of the time for ${sym}.`;
    if (!f.calibrated) line += ' (limited history, so this is an estimate).';
    lines.push(line);
  }

  // 2. Range
  if (f.expected_low != null && f.expected_high != null) {
    let line = `A normal day for ${sym} tomorrow: between ${fmtPrice(f.expected_low)} and ${fmtPrice(f.expected_high)}.`;
    if (f.extended_low != null && f.extended_high != null) {
      line += ` A move beyond ${fmtPrice(f.extended_low)} \u2013 ${fmtPrice(f.extended_high)} would be unusually big.`;
    }
    lines.push(line);
  }

  // 3. Key level
  if (f.bias === 'BEARISH' && f.invalidation != null) {
    lines.push(`If ${sym} rises above ${fmtPrice(f.invalidation)}, the bearish view is wrong.`);
  } else if (f.bias === 'BULLISH' && f.invalidation != null) {
    lines.push(`If ${sym} drops below ${fmtPrice(f.invalidation)}, the bullish view is wrong.`);
  } else if (f.pivot != null) {
    lines.push(`Watch the pivot at ${fmtPrice(f.pivot)}: above it buyers lead, below it sellers lead.`);
  }

  return lines;
}

/* ─── Factor sentence builder ─── */
function getFactorSentence(factor: Factor, f: EtfForecastLive): { text: string; bold: string } {
  const v = factor.value;
  const sym = f.symbol;

  try {
    switch (factor.key) {
      case 'trend': {
        const ema20 = Number(v.ema20);
        const ema50 = Number(v.ema50);
        if (isNaN(ema20) || isNaN(ema50)) break;
        const priceVsEma20 = f.base_close > ema20 ? 'above' : 'below';
        const ema20VsEma50 = ema20 > ema50 ? 'above' : 'below';
        const bothAbove = f.base_close > ema20 && ema20 > ema50;
        const bothBelow = f.base_close < ema20 && ema20 < ema50;
        const trendWord = bothAbove ? 'up' : bothBelow ? 'down' : 'mixed';
        return {
          text: `Price is ${priceVsEma20} its 20-day average (${fmtPrice(ema20)}), and the 20-day average is ${ema20VsEma50} the 50-day (${fmtPrice(ema50)}).`,
          bold: `Trend is ${trendWord}.`,
        };
      }
      case 'supertrend': {
        const dir = String(v.dir ?? v.direction ?? '').toUpperCase();
        return dir === 'UP'
          ? { text: 'Daily SuperTrend is green.', bold: 'The bigger trend is up.' }
          : { text: 'Daily SuperTrend is red.', bold: 'The bigger trend is down.' };
      }
      case 'regime': {
        const aboveEma = !!v.above_ema20;
        const st = String(v.st ?? v.supertrend ?? '').toUpperCase();
        const above = aboveEma ? 'above' : 'below';
        const stDir = st === 'UP' ? 'up' : 'down';
        const mood = (aboveEma && st === 'UP') ? 'bullish' : (!aboveEma && st !== 'UP') ? 'bearish' : 'mixed';
        return {
          text: `The overall market (SPY) is ${above} its 20-day average and its SuperTrend is ${stDir}.`,
          bold: `Market mood: ${mood}.`,
        };
      }
      case 'candle': {
        const clv = Number(v.clv);
        if (isNaN(clv)) break;
        if (clv > 0.4) return { text: "Closed near the day's high.", bold: 'Buyers finished strong.' };
        if (clv < -0.4) return { text: "Closed near the day's low.", bold: 'Sellers finished strong.' };
        return { text: 'Closed mid-range.', bold: 'No winner on the day.' };
      }
      case 'rsi': {
        const rsi = Number(v.rsi ?? v.rsi14);
        if (isNaN(rsi)) break;
        const level = rsi >= 70 ? 'Stretched up, pullback risk.'
          : rsi <= 30 ? 'Stretched down, bounce odds.'
          : rsi >= 50 ? 'Mildly positive.'
          : 'Mildly negative.';
        return { text: `Momentum (RSI) is ${rsi.toFixed(0)}.`, bold: level };
      }
      case 'macd': {
        const hist = Number(v.hist);
        if (isNaN(hist)) break;
        const isPositive = hist >= 0;
        const noteLC = factor.note.toLowerCase();
        const isRising = noteLC.includes('rising') || noteLC.includes('bullish') || noteLC.includes('crossover');
        if (isPositive && isRising) return { text: 'MACD histogram is positive and rising.', bold: 'Momentum is building up.' };
        if (isPositive && !isRising) return { text: 'MACD histogram is positive but falling.', bold: 'Upward momentum is fading.' };
        if (!isPositive && !isRising) return { text: 'MACD histogram is negative and falling.', bold: 'Downward momentum is building.' };
        return { text: 'MACD histogram is negative but rising.', bold: 'Selling is slowing down.' };
      }
      case 'rel_strength': {
        const rsPct = Number(v.rs_pct);
        if (isNaN(rsPct)) break;
        const beat = rsPct >= 0 ? 'beat' : 'lagged';
        const strength = rsPct >= 0 ? 'Stronger' : 'Weaker';
        return {
          text: `Over the last 5 days ${sym} ${beat} SPY by ${Math.abs(rsPct).toFixed(1)}%.`,
          bold: `${strength} than the market.`,
        };
      }
    }
  } catch { /* fall through */ }

  return { text: factor.note, bold: '' };
}

/* ─── Score Bar ─── */
const ScoreBar: React.FC<{ score: number; sym: string }> = ({ score, sym }) => {
  const pct = ((score + 100) / 200) * 100;
  const isPositive = score >= 0;
  const fillLeft = isPositive ? 50 : pct;
  const fillWidth = isPositive ? pct - 50 : 50 - pct;
  return (
    <div style={{ padding: '8px 0' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 9, color: C.textMuted, marginBottom: 3 }}>
        <span>-100</span>
        <span style={{ fontWeight: 700, fontSize: 11, color: isPositive ? C.accentGreen : C.accentRed, display: 'flex', alignItems: 'center' }}>
          Score: {score > 0 ? '+' : ''}{score}
          <InfoTip text="How many signals agree, from \u2212100 (all bearish) to +100 (all bullish). Strong agreement does not guarantee a move; check the hit rate." />
        </span>
        <span>+100</span>
      </div>
      <div style={{ position: 'relative', height: 8, borderRadius: 4, background: C.innerRowBg }}>
        <div style={{ position: 'absolute', left: '50%', top: -2, bottom: -2, width: 1, background: C.textMuted, transform: 'translateX(-50%)' }} />
        <div style={{
          position: 'absolute', top: 0, bottom: 0, borderRadius: 4,
          left: `${fillLeft}%`, width: `${Math.max(fillWidth, 0.5)}%`,
          background: isPositive ? C.accentGreen : C.accentRed, opacity: 0.7,
        }} />
        <div style={{
          position: 'absolute', left: `${pct}%`, top: '50%', transform: 'translate(-50%, -50%)',
          width: 12, height: 12, borderRadius: '50%',
          background: isPositive ? C.accentGreen : C.accentRed,
          border: `2px solid ${C.cardBg}`,
          boxShadow: `0 0 6px ${isPositive ? 'rgba(34,197,94,0.5)' : 'rgba(239,68,68,0.5)'}`,
        }} />
      </div>
    </div>
  );
};

/* ─── Range Strip (fixed labels + legend) ─── */
const RangeStrip: React.FC<{ f: EtfForecastLive }> = ({ f }) => {
  const stripMin = f.extended_low ?? f.expected_low ?? f.base_close * 0.98;
  const stripMax = f.extended_high ?? f.expected_high ?? f.base_close * 1.02;
  const range = stripMax - stripMin;
  if (range <= 0) return null;

  const pct = (v: number) => Math.max(0, Math.min(100, ((v - stripMin) / range) * 100));
  const expLowPct = f.expected_low != null ? pct(f.expected_low) : 25;
  const expHighPct = f.expected_high != null ? pct(f.expected_high) : 75;

  /* Build markers — prev close goes below, everything else above */
  type Marker = { price: number; pos: number; label: string; tag: string; color: string; dashed?: boolean; pulsing?: boolean; below: boolean; row?: number };
  const above: Marker[] = [];
  const below: Marker[] = [];

  below.push({ price: f.base_close, pos: pct(f.base_close), label: fmtPrice(f.base_close), tag: 'prev close', color: C.textSecondary, below: true });

  if (f.predicted_close != null)
    above.push({ price: f.predicted_close, pos: pct(f.predicted_close), label: fmtPrice(f.predicted_close), tag: 'target', color: C.blue, dashed: true, below: false });
  if (f.invalidation != null)
    above.push({ price: f.invalidation, pos: pct(f.invalidation), label: fmtPrice(f.invalidation), tag: f.invalidation < f.base_close ? 'invalid below' : 'invalid above', color: C.accentRed, dashed: true, below: false });
  if (f.live_price != null)
    above.push({ price: f.live_price, pos: pct(f.live_price), label: fmtPrice(f.live_price), tag: 'live', color: C.accentGreen, pulsing: true, below: false });

  /* Stagger above labels when they collide */
  above.sort((a, b) => a.pos - b.pos);
  const minGap = 14;
  for (let i = 0; i < above.length; i++) {
    let row = 0;
    for (let j = 0; j < i; j++) {
      if (Math.abs(above[i].pos - above[j].pos) < minGap && (above[j].row ?? 0) === row) row = 1;
    }
    above[i].row = row;
  }
  /* Stagger below labels */
  below.sort((a, b) => a.pos - b.pos);
  for (let i = 0; i < below.length; i++) {
    let row = 0;
    for (let j = 0; j < i; j++) {
      if (Math.abs(below[i].pos - below[j].pos) < minGap && (below[j].row ?? 0) === row) row = 1;
    }
    below[i].row = row;
  }

  const allMarkers = [...above, ...below];
  const invAboveBelow = f.invalidation != null ? (f.invalidation < f.base_close ? 'below' : 'above') : '';

  return (
    <div style={{ position: 'relative', marginTop: 48, marginBottom: 0, padding: '0 4px' }}>
      {/* Above-strip labels */}
      {above.map((m, i) => (
        <div key={`a${i}`} style={{
          position: 'absolute', left: `${m.pos}%`, bottom: (m.row ?? 0) === 0 ? 32 : 52,
          transform: 'translateX(-50%)', textAlign: 'center', whiteSpace: 'nowrap', zIndex: 2,
        }}>
          <div style={{ fontSize: 10, fontWeight: 700, fontFamily: 'JetBrains Mono, monospace', color: m.color }}>{m.label}</div>
          <div style={{ fontSize: 8, color: C.textMuted, marginTop: 1 }}>{m.tag}</div>
        </div>
      ))}

      {/* Strip bar */}
      <div style={{ position: 'relative', height: 20, borderRadius: 6, background: C.innerRowBg, overflow: 'visible' }}>
        <div style={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: `${expLowPct}%`, background: 'rgba(107,114,128,0.06)', borderRadius: '6px 0 0 6px' }} />
        <div style={{ position: 'absolute', right: 0, top: 0, bottom: 0, width: `${100 - expHighPct}%`, background: 'rgba(107,114,128,0.06)', borderRadius: '0 6px 6px 0' }} />
        <div style={{
          position: 'absolute', left: `${expLowPct}%`, width: `${expHighPct - expLowPct}%`, top: 0, bottom: 0,
          background: 'rgba(34,197,94,0.12)', borderLeft: '1px solid rgba(34,197,94,0.3)', borderRight: '1px solid rgba(34,197,94,0.3)',
        }} />
        {allMarkers.filter(m => !m.pulsing).map((m, i) => (
          <div key={`l${i}`} style={{
            position: 'absolute', left: `${m.pos}%`, top: 0, bottom: 0, width: 0,
            borderLeft: m.dashed ? `1px dashed ${m.color}` : `2px solid ${m.color}`,
            transform: 'translateX(-50%)', zIndex: 1, opacity: 0.8,
          }} />
        ))}
        {allMarkers.filter(m => m.pulsing).map((m, i) => (
          <div key={`p${i}`} style={{
            position: 'absolute', left: `${m.pos}%`, top: '50%', transform: 'translate(-50%, -50%)',
            width: 12, height: 12, borderRadius: '50%', background: m.color,
            animation: 'etf-pulse 2s infinite', boxShadow: `0 0 8px ${m.color}`, zIndex: 3,
          }} />
        ))}
      </div>

      {/* Below-strip labels */}
      {below.map((m, i) => (
        <div key={`b${i}`} style={{
          position: 'absolute', left: `${m.pos}%`, top: 'calc(100% - 20px)',
          marginTop: (m.row ?? 0) === 0 ? 24 : 42,
          transform: 'translateX(-50%)', textAlign: 'center', whiteSpace: 'nowrap', zIndex: 2,
        }}>
          <div style={{ fontSize: 10, fontWeight: 700, fontFamily: 'JetBrains Mono, monospace', color: m.color }}>{m.label}</div>
          <div style={{ fontSize: 8, color: C.textMuted, marginTop: 1 }}>{m.tag}</div>
        </div>
      ))}

      {/* Legend row (replaces old text) */}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px 14px', marginTop: 28, fontSize: 10, color: C.textMuted }}>
        <span style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
          <span style={{ width: 10, height: 10, borderRadius: 2, background: 'rgba(34,197,94,0.25)', border: '1px solid rgba(34,197,94,0.5)', display: 'inline-block' }} />
          Normal range: {fmtPrice(f.expected_low)} {'\u2013'} {fmtPrice(f.expected_high)}
          <InfoTip text={`A normal day's high and low for ${f.symbol}, based on the last 60 days scaled to current volatility. Each edge gets touched about half the time.`} />
        </span>
        <span style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
          <span style={{ width: 10, height: 10, borderRadius: 2, background: 'rgba(107,114,128,0.12)', border: '1px solid rgba(107,114,128,0.3)', display: 'inline-block' }} />
          Big-move range: {fmtPrice(f.extended_low)} {'\u2013'} {fmtPrice(f.extended_high)}
          <InfoTip text="Reached only on bigger-than-usual days, roughly 1 in 5." />
        </span>
        <span style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
          <span style={{ width: 10, height: 2, background: C.textSecondary, display: 'inline-block' }} />
          Today{'\u2019'}s close {fmtPrice(f.base_close)}
        </span>
        {f.predicted_close != null && (
          <span style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
            <span style={{ width: 10, height: 0, borderTop: `1px dashed ${C.blue}`, display: 'inline-block' }} />
            Avg next-day close {fmtPrice(f.predicted_close)}
            <InfoTip text="The average next-day close after similar setups in the past. It can sit on the opposite side of the call when such setups often bounced." />
          </span>
        )}
        {f.invalidation != null && (
          <span style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
            <span style={{ width: 10, height: 0, borderTop: `1px dashed ${C.accentRed}`, display: 'inline-block' }} />
            View is wrong {invAboveBelow} {fmtPrice(f.invalidation)}
            <InfoTip text="If price crosses this level, the forecast direction is no longer valid." />
          </span>
        )}
      </div>
    </div>
  );
};

/* ─── Contrib bar ─── */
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

/* ─── Enhanced Pivot Row ─── */
const PivotRow: React.FC<{ f: EtfForecastLive; refPrice: number }> = ({ f, refPrice }) => {
  const levels = [
    { code: 'S2', name: 'Support 2', val: f.s2, color: '#4ADE80' },
    { code: 'S1', name: 'Support 1', val: f.s1, color: '#4ADE80' },
    { code: 'P', name: 'Pivot (balance)', val: f.pivot, color: C.textSecondary },
    { code: 'R1', name: 'Resistance 1', val: f.r1, color: '#F87171' },
    { code: 'R2', name: 'Resistance 2', val: f.r2, color: '#F87171' },
  ];

  const tooltips: Record<string, string> = {
    S2: 'Support levels: prices where buying often shows up. Breaking below S1 is a sign of weakness; below S2, strong weakness.',
    S1: 'Support levels: prices where buying often shows up. Breaking below S1 is a sign of weakness; below S2, strong weakness.',
    P: '(High + Low + Close) \u00F7 3 of today. Above it = buyers in control; below it = sellers in control.',
    R1: 'Resistance levels: prices where selling often shows up. Breaking above R1 is a sign of strength; above R2, strong strength.',
    R2: 'Resistance levels: prices where selling often shows up. Breaking above R1 is a sign of strength; above R2, strong strength.',
  };

  // Find where the ▲ marker goes
  let markerSlot = levels.length; // default: after R2
  for (let i = 0; i < levels.length; i++) {
    if (levels[i].val != null && refPrice < levels[i].val!) {
      markerSlot = i;
      break;
    }
  }

  // Build display items interleaving levels and the marker
  const items: React.ReactNode[] = [];
  for (let i = 0; i < levels.length; i++) {
    if (markerSlot === i) {
      items.push(
        <div key="marker" style={{ textAlign: 'center', padding: '0 2px', flexShrink: 0 }}>
          <div style={{ color: C.accentYellow, fontSize: 10 }}>{'\u25B2'}</div>
          <div style={{ fontSize: 9, fontFamily: 'JetBrains Mono, monospace', color: C.accentYellow, fontWeight: 700 }}>{fmtPrice(refPrice)}</div>
        </div>
      );
    }
    const lv = levels[i];
    items.push(
      <div key={lv.code} style={{ textAlign: 'center', flex: 1 }}>
        <div style={{ color: lv.color, fontWeight: 700, fontSize: 9, letterSpacing: '0.06em', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 2 }}>
          {lv.code}
          <InfoTip text={tooltips[lv.code]} />
        </div>
        <div style={{ color: lv.color, fontWeight: 600, fontFamily: 'JetBrains Mono, monospace', fontSize: 10 }}>
          {lv.val != null ? fmtPrice(lv.val) : '\u2014'}
        </div>
        <div style={{ color: C.textMuted, fontSize: 8, marginTop: 1 }}>{lv.name}</div>
      </div>
    );
  }
  if (markerSlot === levels.length) {
    items.push(
      <div key="marker" style={{ textAlign: 'center', padding: '0 2px', flexShrink: 0 }}>
        <div style={{ color: C.accentYellow, fontSize: 10 }}>{'\u25B2'}</div>
        <div style={{ fontSize: 9, fontFamily: 'JetBrains Mono, monospace', color: C.accentYellow, fontWeight: 700 }}>{fmtPrice(refPrice)}</div>
      </div>
    );
  }

  return (
    <div>
      <div style={{
        display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 2,
        padding: '8px 10px', borderRadius: 6, background: C.innerRowBg, fontFamily: 'JetBrains Mono, monospace',
      }}>
        {items}
      </div>
      <div style={{ fontSize: 9, color: C.textMuted, marginTop: 4, lineHeight: 1.4 }}>
        Support = price where buyers usually step in. Resistance = price where sellers usually step in. Pivot = the balance point for the day.
      </div>
    </div>
  );
};

/* ─── Main Forecast Card ─── */
const ForecastCard: React.FC<Props> = ({ forecast: f, onOpenHistory, tag }) => {
  const [whyOpen, setWhyOpen] = useState(false);
  const bc = biasColors[f.bias] ?? biasColors.NEUTRAL;

  const sortedFactors = [...f.factors].sort((a, b) => Math.abs(b.contrib) - Math.abs(a.contrib));
  const maxAbsContrib = sortedFactors.length > 0 ? Math.abs(sortedFactors[0].contrib) : 1;

  const liveTimePart = f.live_bar_time_et
    ? (() => { const m = f.live_bar_time_et!.match(/(\d{1,2}:\d{2})/); return m ? m[1] : f.live_bar_time_et; })()
    : null;

  const control = getControlInfo(f);
  const plainLines = getPlainEnglish(f);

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
            {tag && (
              <span style={{
                fontSize: 9, fontWeight: 800, padding: '2px 7px', borderRadius: 4,
                background: 'rgba(168,85,247,0.12)', border: '1px solid rgba(168,85,247,0.4)',
                color: '#C084FC', textTransform: 'uppercase', letterSpacing: '0.06em',
              }}>{tag}</span>
            )}
            {f.name && <span style={{ fontSize: 12, color: C.textMuted, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', maxWidth: 200 }}>{f.name}</span>}
          </div>
        </div>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          <Pill label={f.bias} bg={bc.bg} border={bc.border} color={bc.text}
            tip="The direction most signals point to for the next trading day." />
          <Pill
            label={f.strength}
            bg={f.strength === 'STRONG' ? bc.bg : 'rgba(107,114,128,0.08)'}
            border={f.strength === 'STRONG' ? bc.border : C.cardBorder}
            color={f.strength === 'STRONG' ? bc.text : C.textSecondary}
            tip="How strongly the signals agree. A setup with a poor track record is always shown as WEAK."
          />
          {f.low_edge && (
            <Pill label="LOW EDGE" bg="rgba(245,158,11,0.12)" border="rgba(245,158,11,0.5)" color={C.accentAmber}
              tip={`This setup has been right about half the time or less for ${f.symbol}. Don't rely on the direction; use the price levels instead.`} />
          )}
        </div>
      </div>

      {/* Confidence / hit rate */}
      <div style={{ display: 'flex', alignItems: 'baseline', gap: 8 }}>
        <span style={{ fontSize: 28, fontWeight: 900, fontFamily: 'JetBrains Mono, monospace', color: C.textPrimary }}>
          {f.confidence_pct != null ? `${f.confidence_pct}%` : '\u2014'}
        </span>
        <span style={{ fontSize: 11, color: C.textSecondary, display: 'flex', alignItems: 'center' }}>
          historical hit rate{!f.calibrated && f.confidence_pct != null ? ' est.' : ''}
          <InfoTip text={
            f.confidence_pct != null && f.calib_samples != null
              ? `Of ${f.calib_samples} past days when ${f.symbol} had a setup like today's, the next day moved the predicted way ${f.confidence_pct}% of the time. 50% = coin flip; 55%+ = useful.`
              : `Of past days when ${f.symbol} had a setup like today's, how often the next day moved the predicted way. 50% = coin flip; 55%+ = useful.`
          } />
        </span>
      </div>

      {/* §1  Control badge */}
      {control && (
        <div>
          <div style={{
            display: 'inline-flex', alignItems: 'center', gap: 6, padding: '5px 12px', borderRadius: 20,
            background: control.bg, border: `1px solid ${control.border}`,
            fontSize: 10, fontWeight: 800, color: control.color, letterSpacing: '0.06em', textTransform: 'uppercase',
          }}>
            <span style={{ width: 7, height: 7, borderRadius: '50%', background: control.color, display: 'inline-block' }} />
            {control.label}
          </div>
          <p style={{ margin: '6px 0 0', fontSize: 11, color: C.textMuted, lineHeight: 1.5 }}>
            {control.sentence}
          </p>
        </div>
      )}

      {/* §2  Plain English summary */}
      {plainLines.length > 0 && (
        <div style={{
          border: `1px solid ${C.cardBorder}`, borderRadius: 10, padding: '12px 14px',
          background: C.innerRowBg,
        }}>
          <div style={{ fontSize: 9, fontWeight: 700, color: C.textMuted, textTransform: 'uppercase', letterSpacing: '0.08em', marginBottom: 8 }}>
            In plain English
          </div>
          <ul style={{ margin: 0, padding: '0 0 0 16px', listStyleType: 'disc' }}>
            {plainLines.map((line, i) => (
              <li key={i} style={{ fontSize: 12, color: C.textSecondary, lineHeight: 1.6, marginBottom: i < plainLines.length - 1 ? 4 : 0 }}>
                {line}
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* Score bar */}
      <ScoreBar score={f.score} sym={f.symbol} />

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
              <Pill label="INVALIDATED" bg="rgba(239,68,68,0.12)" border="rgba(239,68,68,0.5)" color={C.accentRed}
                tip="Price crossed the 'view is wrong' level. Ignore this forecast for today." />
            ) : f.live_status === 'ON_TRACK' ? (
              <Pill label="ON TRACK" bg="rgba(34,197,94,0.12)" border="rgba(34,197,94,0.5)" color={C.accentGreen}
                tip="Is today's live price moving the way the forecast said, compared with yesterday's close?" />
            ) : (
              <Pill label="OFF TRACK" bg="rgba(245,158,11,0.12)" border="rgba(245,158,11,0.5)" color={C.accentAmber}
                tip="Is today's live price moving the way the forecast said, compared with yesterday's close?" />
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

      {/* §3  Enhanced Pivots */}
      {(f.s2 != null || f.s1 != null || f.pivot != null || f.r1 != null || f.r2 != null) && (
        <PivotRow f={f} refPrice={control?.ref ?? f.base_close} />
      )}

      {/* §6  Why (collapsible with plain-English sentences) */}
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
            <div style={{ marginTop: 6, display: 'flex', flexDirection: 'column', gap: 8 }}>
              <p style={{ margin: 0, fontSize: 10, color: C.textMuted, fontStyle: 'italic' }}>
                Each signal pushes the score up (green) or down (red). Longer bar = bigger push.
              </p>
              {f.summary && (
                <p style={{ margin: 0, fontSize: 11, color: C.textMuted, fontStyle: 'italic', lineHeight: 1.4 }}>{f.summary}</p>
              )}
              {sortedFactors.map((factor, i) => {
                const sent = getFactorSentence(factor, f);
                return (
                  <div key={i} style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                    <div style={{ display: 'grid', gridTemplateColumns: '100px 1fr minmax(100px, 140px)', gap: 8, alignItems: 'center' }}>
                      <span style={{ fontSize: 11, fontWeight: 700, color: C.textSecondary, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{factor.label}</span>
                      <span style={{ fontSize: 11, color: C.textMuted, lineHeight: 1.4 }}>
                        {sent.text}{sent.bold ? ' ' : ''}
                        {sent.bold && <strong style={{ color: C.textSecondary }}>{sent.bold}</strong>}
                      </span>
                      <ContribBar contrib={factor.contrib} maxAbsContrib={maxAbsContrib} />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Footer */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', paddingTop: 8, borderTop: `1px solid ${C.cardBorder}` }}>
        <span style={{ fontSize: 10, color: C.textMuted, display: 'flex', alignItems: 'center', gap: 0 }}>
          Based on {f.base_date} close
          {f.atr14 != null && (
            <>
              {' \u00B7 ATR '}{f.atr14.toFixed(2)}
              <InfoTip text={`Average daily range: how many dollars ${f.symbol} typically moves in a day.`} />
            </>
          )}
          {f.rsi14 != null && (
            <>
              {' \u00B7 RSI '}{f.rsi14.toFixed(1)}
              <InfoTip text={`Momentum from 0\u2013100. Above 70 = stretched up (pullback risk); below 30 = stretched down (bounce odds); around 50 = neutral.`} />
            </>
          )}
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
