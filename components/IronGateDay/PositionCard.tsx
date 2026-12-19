import React from 'react';
import { C } from './constants';
import { TierBadge, TierSquare } from './TierBadge';
import { ActionBadge } from './ActionBadge';
import TradeChart from '../signals/TradeChart';
import type { Bar } from '../../lib/supertrend';
import type { Timeframe } from '../../hooks/useMdBars';
import type { IronGateDayPosition } from './types';

interface Props {
  pos: IronGateDayPosition;
  bars?: Bar[];
  tf: Timeframe;
  onTfChange: (tf: Timeframe) => void;
  isFlashing?: boolean;
  isUpdated?: boolean;
  isMarketOpen?: boolean;
  onExecute?: (signal: any) => void;
}

function fmt(n: number | null | undefined) {
  if (n == null) return '-';
  return `$${Number(n).toFixed(2)}`;
}

function parseVersion(v: string): number[] {
  return v.replace(/^v/i, '').split('.').map(Number);
}

function versionLt(a: string, b: string): boolean {
  const pa = parseVersion(a);
  const pb = parseVersion(b);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const va = pa[i] ?? 0;
    const vb = pb[i] ?? 0;
    if (va < vb) return true;
    if (va > vb) return false;
  }
  return false;
}

/* Lock icon SVG for required gates */
const LockIcon: React.FC<{ size?: number }> = ({ size = 8 }) => (
  <svg width={size} height={size} viewBox="0 0 12 12" fill="none" style={{ flexShrink: 0 }}>
    <rect x="2" y="5" width="8" height="6" rx="1.5" fill="currentColor" opacity="0.7" />
    <path d="M4 5V3.5a2 2 0 0 1 4 0V5" stroke="currentColor" strokeWidth="1.2" fill="none" opacity="0.7" />
  </svg>
);

interface GatePill {
  label: string;
  passed: boolean;
  required: boolean;
  tooltip: string;
}

const GatePillRow: React.FC<{ pos: IronGateDayPosition }> = ({ pos }) => {
  const gates: GatePill[] = [
    {
      label: '1h',
      passed: !!pos.g1_st_1h,
      required: true,
      tooltip: `SuperTrend ${pos.supertrend_1h || 'N/A'} at entry`,
    },
    {
      label: '15m',
      passed: !!pos.g2_st_15m,
      required: true,
      tooltip: `SuperTrend ${pos.supertrend_15m || 'N/A'} at entry`,
    },
    {
      label: '5m',
      passed: !!pos.g3_st_5m,
      required: true,
      tooltip: `SuperTrend ${pos.supertrend_5m || 'N/A'} at entry`,
    },
    {
      label: 'VWAP',
      passed: !!pos.g4_vwap,
      required: false,
      tooltip: pos.vwap_cross_dir ? `Cross: ${pos.vwap_cross_dir}` : 'Cross: N/A',
    },
    {
      label: 'ADX',
      passed: !!pos.g5_adx,
      required: true,
      tooltip: `ADX ${pos.adx_value ?? 'N/A'} \u00b7 +DI ${pos.plus_di ?? 'N/A'} / \u2212DI ${pos.minus_di ?? 'N/A'} (needs \u226522)`,
    },
    {
      label: 'Vol',
      passed: !!pos.g6_volume,
      required: false,
      tooltip: pos.volume_ratio != null ? `${pos.volume_ratio}x volume` : 'No volume data',
    },
  ];

  return (
    <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap' }}>
      {gates.map(g => (
        <span
          key={g.label}
          title={g.tooltip}
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 3,
            padding: '2px 7px',
            borderRadius: 10,
            fontSize: 9,
            fontWeight: 700,
            fontFamily: 'JetBrains Mono, monospace',
            letterSpacing: '0.03em',
            cursor: 'default',
            lineHeight: 1.4,
            ...(g.passed
              ? {
                  background: 'rgba(34,197,94,0.15)',
                  border: `1px solid ${g.required ? 'rgba(34,197,94,0.6)' : 'rgba(34,197,94,0.35)'}`,
                  color: '#22C55E',
                  borderWidth: g.required ? 1.5 : 1,
                }
              : {
                  background: 'transparent',
                  border: `1px solid ${g.required ? 'rgba(239,68,68,0.5)' : 'rgba(239,68,68,0.3)'}`,
                  color: '#EF4444',
                  textDecoration: 'line-through',
                  borderWidth: g.required ? 1.5 : 1,
                }),
          }}
        >
          {g.required && <LockIcon size={8} />}
          {g.label}
        </span>
      ))}
    </div>
  );
};

const LegacyRuleBadge: React.FC<{ pos: IronGateDayPosition }> = ({ pos }) => {
  if (!pos.version) return null;
  if (!versionLt(pos.version, 'v7.1.0')) return null;
  const wouldBlock = !pos.g1_st_1h || !pos.g2_st_15m || !pos.g3_st_5m || !pos.g5_adx;
  if (!wouldBlock) return null;

  return (
    <span
      title={`Locked under ${pos.version}. v7.1.0 requires 1h+15m+5m SuperTrend and ADX.`}
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: 4,
        padding: '2px 8px',
        borderRadius: 6,
        background: 'rgba(245,158,11,0.1)',
        border: '1px solid rgba(245,158,11,0.4)',
        color: '#F59E0B',
        fontSize: 9,
        fontWeight: 700,
        letterSpacing: '0.03em',
        cursor: 'default',
      }}
    >
      Old rules — would be blocked now
    </span>
  );
};

function timeSince(dateStr: string | null | undefined): string {
  if (!dateStr) return '-';
  const ms = Date.now() - new Date(dateStr).getTime();
  const s = Math.floor(ms / 1000);
  if (s < 60) return `${s}s ago`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m ago`;
  const h = Math.floor(m / 60);
  return `${h}h ${m % 60}m ago`;
}

export const PositionCard: React.FC<Props> = ({ pos, bars, tf, onTfChange, isFlashing, isUpdated, isMarketOpen = true, onExecute }) => {
  const isBuy = pos.action === 'BUY';
  const current = pos.current_price ?? pos.entry_price;
  const pnlPct = pos.pnl_pct ?? 0;
  const pnlDollars = pos.pnl_dollars ?? 0;
  const isProfit = pnlPct >= 0;

  const cardBorder = isFlashing
    ? (isBuy ? 'rgba(22,163,74,0.8)' : 'rgba(220,38,38,0.8)')
    : C.cardBorder;
  const cardGlow = isFlashing
    ? (isBuy ? 'rgba(22,163,74,0.15)' : 'rgba(220,38,38,0.15)')
    : pos.tier === 'A+' && isBuy
    ? 'rgba(22,163,74,0.06)'
    : pos.tier === 'A+' && !isBuy
    ? 'rgba(220,38,38,0.06)'
    : 'none';

  return (
    <div style={{
      background: C.cardBg,
      border: `1px solid ${cardBorder}`,
      borderRadius: 12,
      overflow: 'hidden',
      transition: 'border-color 0.3s, box-shadow 0.3s',
      boxShadow: cardGlow !== 'none' ? `0 0 20px ${cardGlow}` : 'none',
      animation: isFlashing ? 'igd-flash-in 0.4s ease' : isUpdated ? 'igd-pulse 0.5s ease' : 'none',
    }}>
      <div style={{ padding: '16px 18px', display: 'flex', flexDirection: 'column', gap: 14 }}>

        {/* -- Top Row: Badge + Symbol + Price + P&L -- */}
        <div style={{ display: 'flex', gap: 14, alignItems: 'flex-start' }}>
          <TierSquare tier={pos.tier} symbol={pos.symbol} />

          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginBottom: 6 }}>
              <span style={{ fontSize: 22, fontWeight: 900, fontFamily: 'JetBrains Mono, monospace', color: C.textPrimary, letterSpacing: '-0.02em' }}>
                {pos.symbol}
              </span>
              <ActionBadge action={pos.action} tier={pos.tier} />
              <span style={{ fontSize: 9, fontWeight: 600, color: C.textMuted, fontStyle: 'italic' }}>at entry</span>
              <TierBadge tier={pos.tier} gateScore={pos.gate_score} />
              {pos.signal_type && (
                <span style={{ fontSize: 9, fontWeight: 700, padding: '2px 7px', borderRadius: 4, background: 'rgba(59,130,246,0.12)', border: '1px solid rgba(59,130,246,0.3)', color: '#60A5FA', textTransform: 'uppercase', letterSpacing: '0.06em' }}>
                  {pos.signal_type}
                </span>
              )}
              {pos.target_method && (
                <span style={{
                  fontSize: 9, fontWeight: 700, padding: '2px 7px', borderRadius: 4,
                  letterSpacing: '0.04em',
                  ...(pos.target_method === 'DAY-PCT'
                    ? { background: 'rgba(34,197,94,0.12)', border: '1px solid rgba(34,197,94,0.35)', color: C.accentGreen }
                    : { background: 'rgba(107,114,128,0.12)', border: `1px solid ${C.cardBorder}`, color: C.textSecondary }),
                }}>
                  {pos.target_method === 'DAY-PCT' ? 'DAY' : pos.target_method === 'FIB-1h-all' ? 'FIB 1h' : pos.target_method}
                </span>
              )}
              <LegacyRuleBadge pos={pos} />
              {pos.in_killzone && (
                <span style={{ fontSize: 9, fontWeight: 700, padding: '2px 7px', borderRadius: 4, background: 'rgba(34,197,94,0.12)', border: '1px solid rgba(34,197,94,0.35)', color: C.accentGreen, letterSpacing: '0.06em' }}>
                  KZ
                </span>
              )}
              {pos.swept_liquidity && (
                <span title={`Prior-day level ${pos.sweep_level ?? '—'}, extreme ${pos.sweep_extreme ?? '—'}`} style={{ fontSize: 9, fontWeight: 700, padding: '2px 7px', borderRadius: 4, background: 'rgba(245,158,11,0.12)', border: '1px solid rgba(245,158,11,0.35)', color: '#F59E0B', letterSpacing: '0.06em', cursor: 'help' }}>
                  Swept {pos.sweep_type}
                </span>
              )}
            </div>

            <div style={{ display: 'flex', alignItems: 'baseline', gap: 10 }}>
              <span style={{ fontSize: 20, fontWeight: 900, fontFamily: 'JetBrains Mono, monospace', color: C.textPrimary }}>
                {fmt(current)}
              </span>
              <span style={{ fontSize: 13, fontWeight: 700, fontFamily: 'JetBrains Mono, monospace', color: isProfit ? C.accentGreen : C.accentRed }}>
                {isProfit ? '+' : ''}{pnlPct.toFixed(2)}%
              </span>
              <span style={{ fontSize: 12, fontWeight: 600, fontFamily: 'JetBrains Mono, monospace', color: isProfit ? 'rgba(34,197,94,0.6)' : 'rgba(239,68,68,0.6)' }}>
                ({isProfit ? '+' : ''}{fmt(pnlDollars)})
              </span>
            </div>

            {/* Gate pills */}
            <GatePillRow pos={pos} />

            {/* Stop & timing detail */}
            {(pos.stop_risk_pct != null || pos.minutes_left_at_lock != null) && (
              <div style={{ display: 'flex', gap: 10, marginTop: 4, fontSize: 10, color: C.textMuted }}>
                {pos.stop_risk_pct != null && (
                  <span>SL <span style={{ color: C.accentRed, fontWeight: 700, fontFamily: 'JetBrains Mono, monospace' }}>{pos.stop_risk_pct.toFixed(1)}%</span></span>
                )}
                {pos.minutes_left_at_lock != null && (
                  <span><span style={{ color: C.textSecondary, fontWeight: 600, fontFamily: 'JetBrains Mono, monospace' }}>{pos.minutes_left_at_lock}m</span> to EOD at entry</span>
                )}
              </div>
            )}
          </div>
        </div>

        {/* -- TradeChart -- */}
        <TradeChart
          bars={bars ?? []}
          entryPrice={pos.entry_price}
          stopLoss={pos.stop_loss}
          target1={pos.target_1}
          target2={pos.target_2 || undefined}
          currentPrice={current}
          optionType={isBuy ? 'CALL' : 'PUT'}
          tf={tf}
          onTfChange={onTfChange}
        />

        {/* -- Footer -- */}
        <div style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          fontSize: 10,
          color: C.textMuted,
          borderTop: `1px solid ${C.cardBorder}`,
          paddingTop: 10,
          flexWrap: 'wrap',
          gap: 8,
        }}>
          <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', flex: 1 }}>
            <span>Opened <span style={{ color: C.textSecondary }}>{timeSince(pos.opened_at)}</span></span>
            <span>Last check <span style={{ color: C.textSecondary }}>{timeSince(pos.last_checked_at)}</span></span>
            <span style={{ color: C.textMuted }}>
              Checks: <span style={{ color: C.textSecondary, fontFamily: 'JetBrains Mono, monospace' }}>{pos.check_count || 0}</span>
            </span>
            {pos.version && (
              <span style={{ color: C.textMuted }}>
                <span style={{ color: C.accentYellow, fontWeight: 700 }}>#{pos.source || 'IG-DAY'}</span> {pos.version}
              </span>
            )}
          </div>
          {onExecute && (
            <button
              onClick={() => onExecute({
                id: pos.id,
                symbol: pos.symbol,
                current_price: pos.current_price ?? pos.entry_price,
                option_type: (isBuy ? 'CALL' : 'PUT') as 'CALL' | 'PUT',
                tier: pos.tier as 'A+' | 'A' | 'B+' | 'NO_TRADE',
                trading_recommendation: pos.trading_recommendation || '',
                gates_passed: `${pos.gate_score || 0}/5`,
                adx_value: pos.adx_value || 0,
                adx_trend: 'MODERATE' as const,
                fib_target1: pos.target_1 || 0,
                fib_target2: pos.target_2 || 0,
                fib_stop_loss: pos.stop_loss || 0,
                risk_reward_ratio: `1:${(pos.risk_reward_ratio || 0).toFixed(1)}`,
                analyzed_at: pos.opened_at || '',
                signal_source: 'iron_gate_day' as const,
                signal_position_id: pos.id,
                entry_price: pos.entry_price,
                target_price: pos.target_1,
                stop_loss: pos.stop_loss,
                signal_text: pos.signal || '',
                opened_at: pos.opened_at,
              })}
              disabled={!isMarketOpen}
              title={!isMarketOpen ? 'Market closed' : `Buy ${isBuy ? 'CALL' : 'PUT'} option on ${pos.symbol}`}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 5,
                padding: '6px 14px',
                borderRadius: 8,
                fontSize: 10,
                fontWeight: 800,
                textTransform: 'uppercase',
                letterSpacing: '0.06em',
                cursor: isMarketOpen ? 'pointer' : 'not-allowed',
                transition: 'all 0.15s',
                flexShrink: 0,
                ...(isMarketOpen
                  ? isBuy
                    ? { background: 'rgba(34,197,94,0.15)', border: '1px solid rgba(34,197,94,0.5)', color: C.accentGreen }
                    : { background: 'transparent', border: `1px solid ${C.accentRed}`, color: C.accentRed }
                  : { background: C.innerRowBg, border: `1px solid ${C.cardBorder}`, color: C.textMuted, opacity: 0.5 }
                ),
              }}
            >
              <span style={{ fontSize: 12 }}>&#9889;</span>
              Buy {isBuy ? 'Call' : 'Put'}
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
