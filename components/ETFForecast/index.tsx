import React, { useState } from 'react';
import { C, fmtDate } from './constants';
import { useNYClock } from './useNYClock';
import { useETFForecast } from './useETFForecast';
import InfoTip from './InfoTip';
import ForecastCard from './ForecastCard';
import DetailDrawer from './DetailDrawer';
import type { ModelAccuracy } from './useETFForecast';

/* ─── Keyframe styles ─── */
const STYLES = `
  @import url('https://fonts.googleapis.com/css2?family=JetBrains+Mono:wght@400;500;700;800;900&display=swap');

  @keyframes etf-pulse {
    0%, 100% { opacity: 1; transform: scale(1); }
    50%       { opacity: 0.5; transform: scale(1.3); }
  }
  @keyframes etf-skeleton {
    0%   { opacity: 0.7; }
    50%  { opacity: 0.4; }
    100% { opacity: 0.7; }
  }
  @keyframes etf-slide-in {
    from { opacity: 0; transform: translateX(24px); }
    to   { opacity: 1; transform: translateX(0); }
  }
  @keyframes etf-spin {
    from { transform: rotate(0deg); }
    to   { transform: rotate(360deg); }
  }
`;

/* ─── §7  "How to read this screen" guide ─── */
const GUIDE_KEY = 'tk_etf_forecast_guide_closed';

const GuidePanel: React.FC = () => {
  const [open, setOpen] = useState(() => {
    try { return localStorage.getItem(GUIDE_KEY) !== 'true'; }
    catch { return true; }
  });

  const toggle = () => {
    const next = !open;
    setOpen(next);
    try {
      if (!next) localStorage.setItem(GUIDE_KEY, 'true');
      else localStorage.removeItem(GUIDE_KEY);
    } catch { /* ignore */ }
  };

  const items = [
    { icon: '\uD83C\uDFAF', text: 'The call: bullish / bearish / neutral for the next trading day, made after each 4:40 PM ET close.' },
    { icon: '\uD83D\uDCCA', text: 'Hit rate: how often this kind of setup was right for this ETF. Under 52% = LOW EDGE, so treat the direction as a coin flip.' },
    { icon: '\u2696\uFE0F', text: "Who's in control: price above the pivot means buyers lead; below the pivot means sellers lead." },
    { icon: '\uD83D\uDFE9', text: "Green band: a normal day's range. Inside it = quiet day; outside it = big day." },
    { icon: '\uD83D\uDEE1\uFE0F', text: 'Support / resistance: S1/S2 are where buying often appears; R1/R2 are where selling often appears.' },
    { icon: '\uD83D\uDFE5', text: 'Red dashed line: if price crosses it, the forecast is wrong for the day.' },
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

/* ─── Header Block ─── */
const HeaderBlock: React.FC<{
  clock: ReturnType<typeof useNYClock>;
  modelVersion: string;
  targetDate: string;
  onRun: () => void;
  runStatus: string;
}> = ({ clock, modelVersion, targetDate, onRun, runStatus }) => {
  const marketPillBg = clock.isMarketOpen ? 'rgba(34,197,94,0.12)' : 'rgba(107,114,128,0.12)';
  const marketPillBorder = clock.isMarketOpen ? 'rgba(34,197,94,0.4)' : 'rgba(107,114,128,0.4)';
  const marketPillText = clock.isMarketOpen ? C.accentGreen : C.neutral;
  const marketLabel = clock.isMarketOpen ? 'MARKET OPEN' : 'MARKET CLOSED';

  return (
    <div style={{
      background: 'linear-gradient(135deg, #131C1C 0%, #0F1A1A 100%)',
      border: `1px solid ${C.cardBorder}`, borderRadius: 16, padding: '20px 24px',
    }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 16 }}>
        {/* Left: icon + title */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
          <div style={{
            width: 52, height: 52, borderRadius: 12, background: C.innerRowBg,
            border: '1px solid rgba(59,130,246,0.25)', display: 'flex', alignItems: 'center', justifyContent: 'center',
            fontSize: 26, boxShadow: '0 0 16px rgba(59,130,246,0.12)', flexShrink: 0,
          }}>
            {'\uD83D\uDD2E'}
          </div>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', marginBottom: 4 }}>
              <h1 style={{
                margin: 0, fontSize: 22, fontWeight: 900, fontFamily: 'Inter, sans-serif',
                color: C.textPrimary, letterSpacing: '-0.02em', textTransform: 'uppercase',
              }}>
                ETF Daily Forecast
              </h1>
              <span style={{
                display: 'inline-flex', alignItems: 'center', gap: 6, padding: '4px 10px', borderRadius: 20,
                background: marketPillBg, border: `1px solid ${marketPillBorder}`,
                fontSize: 10, fontWeight: 700, color: marketPillText, letterSpacing: '0.06em',
              }}>
                <span style={{
                  width: 6, height: 6, borderRadius: '50%', background: marketPillText, display: 'inline-block',
                  animation: clock.isMarketOpen ? 'etf-pulse 2s infinite' : 'none',
                }} />
                {marketLabel}
              </span>
            </div>
            <p style={{ margin: 0, fontSize: 13, color: C.textSecondary, fontFamily: 'Inter, sans-serif' }}>
              Next-session outlook {modelVersion ? `\u00B7 ${modelVersion}` : ''}
            </p>
          </div>
        </div>

        {/* Right: run button + clock */}
        <div style={{ textAlign: 'right', display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 6 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <button
              onClick={onRun}
              disabled={runStatus === 'running'}
              style={{
                display: 'flex', alignItems: 'center', gap: 6, padding: '7px 16px', borderRadius: 10,
                border: runStatus === 'ok' ? '1px solid rgba(34,197,94,0.5)'
                  : runStatus === 'err' ? '1px solid rgba(239,68,68,0.5)'
                  : '1px solid rgba(59,130,246,0.35)',
                background: runStatus === 'ok' ? 'rgba(34,197,94,0.12)'
                  : runStatus === 'err' ? 'rgba(239,68,68,0.12)'
                  : 'rgba(59,130,246,0.08)',
                color: runStatus === 'ok' ? C.accentGreen
                  : runStatus === 'err' ? C.accentRed
                  : C.blue,
                fontSize: 11, fontWeight: 700, letterSpacing: '0.06em', textTransform: 'uppercase',
                cursor: runStatus === 'running' ? 'not-allowed' : 'pointer',
                opacity: runStatus === 'running' ? 0.6 : 1, transition: 'all 0.2s', fontFamily: 'Inter, sans-serif',
              }}
            >
              <span style={{
                fontSize: 14, display: 'inline-block',
                animation: runStatus === 'running' ? 'etf-spin 1s linear infinite' : 'none',
              }}>
                {runStatus === 'ok' ? '\u2713' : runStatus === 'err' ? '\u2717' : '\u26A1'}
              </span>
              {runStatus === 'running' ? 'Running...' : runStatus === 'ok' ? 'Done!' : runStatus === 'err' ? 'Failed' : 'Run Now'}
            </button>
            <div style={{ fontSize: 36, fontWeight: 900, fontFamily: 'JetBrains Mono, monospace', color: C.textPrimary, letterSpacing: '-0.02em', lineHeight: 1.1 }}>
              {clock.formatted}
            </div>
          </div>
          <div style={{ fontSize: 10, fontWeight: 700, color: C.textMuted, textTransform: 'uppercase', letterSpacing: '0.1em' }}>
            ET Market Time
          </div>
          {targetDate && (
            <div style={{ fontSize: 11, color: C.textSecondary }}>
              Forecast for {fmtDate(targetDate)}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

/* ─── Summary Tiles (with Model Accuracy tooltip) ─── */
const SummaryTiles: React.FC<{ bullish: number; bearish: number; neutral: number; modelAccuracy: ModelAccuracy }> = ({ bullish, bearish, neutral, modelAccuracy }) => {
  const { graded, hits, accuracyPct, smallSample } = modelAccuracy;
  // Sanity guard: if pct is outside 0–100, treat as invalid
  const pctValid = accuracyPct != null && accuracyPct >= 0 && accuracyPct <= 100;
  if (accuracyPct != null && !pctValid) {
    console.error(`[ETF Forecast] Model accuracy outside 0-100: ${accuracyPct}`);
  }

  const accValue = graded === 0 ? '\u2014' : pctValid ? `${accuracyPct!.toFixed(1)}%` : '\u2014';
  const accColor = (graded === 0 || !pctValid || smallSample) ? C.textMuted : C.blue;
  let accSub = 'builds after first graded day';
  if (graded > 0) {
    accSub = `last ${graded} \u00B7 ${hits}/${graded}`;
    if (smallSample) accSub += ' \u00B7 small sample';
  }

  const tiles: { label: string; value: string; color: string; bg: string; border: string; sub?: string; tip?: string }[] = [
    { label: 'Bullish', value: String(bullish), color: C.accentGreen, bg: 'rgba(34,197,94,0.1)', border: 'rgba(34,197,94,0.5)' },
    { label: 'Bearish', value: String(bearish), color: C.accentRed, bg: 'rgba(239,68,68,0.1)', border: 'rgba(239,68,68,0.5)' },
    { label: 'Neutral', value: String(neutral), color: C.neutral, bg: 'rgba(107,114,128,0.08)', border: C.cardBorder },
    {
      label: 'Model Accuracy',
      value: accValue,
      color: accColor,
      bg: 'rgba(59,130,246,0.08)',
      border: 'rgba(59,130,246,0.35)',
      sub: accSub,
      tip: "How often this screen's real forecasts were right over the last 20 graded days. Fills in after the first forecast is graded.",
    },
  ];

  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 12 }}>
      {tiles.map(t => (
        <div key={t.label} style={{
          background: C.cardBg, border: `1px solid ${C.cardBorder}`, borderRadius: 12,
          padding: '20px 16px', textAlign: 'center',
        }}>
          <div style={{ fontSize: 48, fontWeight: 900, fontFamily: 'JetBrains Mono, monospace', color: t.color, lineHeight: 1, marginBottom: 8 }}>
            {t.value}
          </div>
          <div style={{ fontSize: 11, fontWeight: 700, color: C.textSecondary, textTransform: 'uppercase', letterSpacing: '0.08em', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            {t.label}
            {t.tip && <InfoTip text={t.tip} />}
          </div>
          {t.sub && (
            <div style={{ fontSize: 9, color: C.textMuted, marginTop: 4 }}>{t.sub}</div>
          )}
        </div>
      ))}
    </div>
  );
};

/* ─── Skeleton Cards ─── */
const SkeletonCards: React.FC = () => (
  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(560px, 1fr))', gap: 20 }}>
    {[1, 2, 3, 4].map(i => (
      <div key={i} style={{
        background: C.cardBg, border: `1px solid ${C.cardBorder}`, borderRadius: 14,
        padding: '20px 22px', display: 'flex', flexDirection: 'column', gap: 16,
      }}>
        {[120, 80, 40, 200, 60].map((w, j) => (
          <div key={j} style={{
            height: j === 3 ? 24 : 14, borderRadius: 6,
            width: `${w < 200 ? w : 100}${w < 200 ? 'px' : '%'}`,
            background: C.innerRowBg, animation: 'etf-skeleton 1.5s infinite',
          }} />
        ))}
      </div>
    ))}
  </div>
);

/* ─── Empty State ─── */
const EmptyState: React.FC<{ onRun: () => void; runStatus: string }> = ({ onRun, runStatus }) => (
  <div style={{
    textAlign: 'center', padding: '60px 20px', background: C.cardBg,
    border: `1px solid ${C.cardBorder}`, borderRadius: 14,
  }}>
    <div style={{ fontSize: 48, marginBottom: 16, opacity: 0.4 }}>{'\uD83D\uDD2E'}</div>
    <h3 style={{ margin: '0 0 8px', fontSize: 16, fontWeight: 800, color: C.textPrimary, textTransform: 'uppercase', letterSpacing: '0.03em' }}>
      No forecasts yet
    </h3>
    <p style={{ margin: '0 0 20px', fontSize: 12, color: C.textMuted, maxWidth: 400, marginLeft: 'auto', marginRight: 'auto' }}>
      Forecasts are generated after the 4:40 PM ET close each trading day.
    </p>
    <button
      onClick={onRun}
      disabled={runStatus === 'running'}
      style={{
        padding: '10px 24px', borderRadius: 10,
        border: '1px solid rgba(59,130,246,0.4)', background: 'rgba(59,130,246,0.12)',
        color: C.blue, fontSize: 12, fontWeight: 700, cursor: 'pointer',
        textTransform: 'uppercase', letterSpacing: '0.06em',
        opacity: runStatus === 'running' ? 0.6 : 1,
      }}
    >
      {'\u26A1'} Run Now
    </button>
  </div>
);

/* ─── Error Banner ─── */
const ErrorBanner: React.FC<{ error: string; onRetry: () => void }> = ({ error, onRetry }) => (
  <div style={{
    background: 'rgba(239,68,68,0.08)', border: '1px solid rgba(239,68,68,0.35)',
    borderRadius: 12, padding: '12px 18px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12,
  }}>
    <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
      <span style={{ fontSize: 18 }}>{'\u26A0\uFE0F'}</span>
      <div>
        <div style={{ fontSize: 13, fontWeight: 700, color: C.accentRed, marginBottom: 2 }}>Connection Error</div>
        <div style={{ fontSize: 11, color: 'rgba(239,68,68,0.7)' }}>{error}</div>
      </div>
    </div>
    <button
      onClick={onRetry}
      style={{
        background: 'rgba(239,68,68,0.12)', border: '1px solid rgba(239,68,68,0.4)',
        borderRadius: 8, padding: '6px 14px', cursor: 'pointer', color: C.accentRed,
        fontSize: 11, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em',
      }}
    >
      Retry
    </button>
  </div>
);

/* ─── Warnings Banner ─── */
const WarningsBanner: React.FC<{ warnings: string[]; onDismiss: () => void }> = ({ warnings, onDismiss }) => (
  <div style={{
    background: 'rgba(245,158,11,0.1)', border: '1px solid rgba(245,158,11,0.35)',
    borderRadius: 12, padding: '12px 18px', display: 'flex', alignItems: 'flex-start', gap: 10,
  }}>
    <span style={{ fontSize: 16, flexShrink: 0 }}>{'\u26A0\uFE0F'}</span>
    <div style={{ flex: 1 }}>
      {warnings.map((w, i) => (
        <div key={i} style={{ fontSize: 12, color: C.accentAmber, marginBottom: i < warnings.length - 1 ? 4 : 0 }}>{w}</div>
      ))}
    </div>
    <button
      onClick={onDismiss}
      style={{ background: 'none', border: 'none', cursor: 'pointer', color: C.accentAmber, fontSize: 16, padding: 0, flexShrink: 0 }}
    >
      {'\u2715'}
    </button>
  </div>
);

/* ─── Main Component ─── */
const ETFForecastDashboard: React.FC = () => {
  const clock = useNYClock();
  const {
    forecasts, accuracy, modelAccuracy, loading, error,
    refetch, runNow, runStatus, runWarnings, setRunWarnings, fetchHistory,
  } = useETFForecast(clock.isMarketOpen);

  const [selectedSymbol, setSelectedSymbol] = useState<string | null>(null);

  const modelVersion = forecasts[0]?.model_version ?? '';
  const targetDate = forecasts[0]?.target_date ?? '';
  const bullishCount = forecasts.filter(f => f.bias === 'BULLISH').length;
  const bearishCount = forecasts.filter(f => f.bias === 'BEARISH').length;
  const neutralCount = forecasts.filter(f => f.bias === 'NEUTRAL').length;

  return (
    <div style={{ minHeight: '100vh', background: C.pageBg, color: C.textPrimary, fontFamily: 'Inter, sans-serif' }}>
      <style>{STYLES}</style>

      <div style={{ maxWidth: 1600, margin: '0 auto', padding: '28px 32px', display: 'flex', flexDirection: 'column', gap: 20 }}>
        {/* Warnings */}
        {runWarnings.length > 0 && <WarningsBanner warnings={runWarnings} onDismiss={() => setRunWarnings([])} />}

        {/* Header */}
        <HeaderBlock clock={clock} modelVersion={modelVersion} targetDate={targetDate} onRun={runNow} runStatus={runStatus} />

        {/* §7  How to read this screen */}
        <GuidePanel />

        {/* Summary tiles */}
        <SummaryTiles bullish={bullishCount} bearish={bearishCount} neutral={neutralCount} modelAccuracy={modelAccuracy} />

        {/* Error */}
        {error && <ErrorBanner error={error} onRetry={refetch} />}

        {/* Forecast cards */}
        {loading ? (
          <SkeletonCards />
        ) : forecasts.length === 0 ? (
          <EmptyState onRun={runNow} runStatus={runStatus} />
        ) : (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(560px, 1fr))', gap: 20 }}>
            {forecasts.map(f => (
              <ForecastCard key={f.id} forecast={f} onOpenHistory={() => setSelectedSymbol(f.symbol)} />
            ))}
          </div>
        )}

        {/* Footer disclaimer */}
        <div style={{ textAlign: 'center', paddingTop: 16, borderTop: `1px solid ${C.cardBorder}` }}>
          <p style={{ margin: 0, fontSize: 10, color: C.textMuted, letterSpacing: '0.06em' }}>
            Statistical model based on historical behavior, not financial advice. Hit rates are shown so you can judge reliability.
          </p>
        </div>
      </div>

      {/* Detail drawer */}
      {selectedSymbol && (
        <DetailDrawer
          symbol={selectedSymbol}
          accuracy={accuracy.find(a => a.symbol === selectedSymbol) ?? null}
          fetchHistory={fetchHistory}
          onClose={() => setSelectedSymbol(null)}
        />
      )}
    </div>
  );
};

export default ETFForecastDashboard;
