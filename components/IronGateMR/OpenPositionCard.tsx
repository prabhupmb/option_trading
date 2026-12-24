import React, { useState } from 'react';
import { C, MONO } from './constants';
import TradeChart from '../signals/TradeChart';
import type { Bar } from '../../lib/supertrend';
import type { Timeframe } from '../../hooks/useMdBars';
import type { MROpenPosition } from './types';

const N8N_BASE = (import.meta.env.VITE_N8N_BASE_URL as string) || 'https://prabhupadala01.app.n8n.cloud';

function fmt(n: number | null | undefined) {
  if (n == null) return '-';
  return `$${Number(n).toFixed(2)}`;
}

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

function pctFmt(n: number | null | undefined) {
  if (n == null) return '-';
  const sign = n >= 0 ? '+' : '';
  return `${sign}${n.toFixed(2)}%`;
}

const UI_STATE_STYLES: Record<string, { bg: string; border: string; color: string; label: string }> = {
  RUNNING:         { bg: 'rgba(59,130,246,0.12)', border: 'rgba(59,130,246,0.4)', color: '#60A5FA', label: 'RUNNING' },
  EXIT_AT_OPEN:    { bg: 'rgba(245,158,11,0.12)', border: 'rgba(245,158,11,0.4)', color: '#FBBF24', label: 'EXIT AT OPEN' },
  NEAR_TIME_LIMIT: { bg: 'rgba(168,85,247,0.12)', border: 'rgba(168,85,247,0.4)', color: '#C084FC', label: 'NEAR TIME LIMIT' },
};

interface Props {
  pos: MROpenPosition;
  bars?: Bar[];
  tf: Timeframe;
  onTfChange: (tf: Timeframe) => void;
  onClose: (id: string) => void;
  onExecute?: (signal: any) => void;
  vehicle?: 'OPTION' | 'STOCK';
}

export const OpenPositionCard: React.FC<Props> = ({ pos, bars, tf, onTfChange, onClose, onExecute, vehicle = 'OPTION' }) => {
  const isStockVehicle = vehicle === 'STOCK';
  const [confirmClose, setConfirmClose] = useState(false);
  const isLong = pos.side === 'LONG';
  const pnl = pos.pnl_pct ?? 0;
  const isProfit = pnl >= 0;
  const stateStyle = UI_STATE_STYLES[pos.ui_state] || UI_STATE_STYLES.RUNNING;
  const sma5Target = pos.last_sma5 ?? pos.sma5_at_signal;

  // Exit line analysis
  const exitLine = pos.last_sma5 ?? pos.sma5_at_signal;
  const exitPnlPct = exitLine != null
    ? ((isLong ? exitLine - pos.entry_price : pos.entry_price - exitLine) / pos.entry_price) * 100
    : null;
  const exitIsLoss = exitPnlPct != null && exitPnlPct < 0;

  return (
    <div style={{
      background: C.cardBg,
      border: `1px solid ${C.cardBorder}`,
      borderRadius: 12,
      overflow: 'hidden',
      borderLeft: `3px solid ${isLong ? C.longColor : C.shortColor}`,
    }}>
      <div style={{ padding: '16px 18px', display: 'flex', flexDirection: 'column', gap: 12 }}>

        {/* Title row: symbol + badges */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <span style={{ fontSize: 20, fontWeight: 900, fontFamily: MONO, color: C.textPrimary }}>{pos.symbol}</span>
          <span style={{
            fontSize: 9, fontWeight: 800, padding: '2px 8px', borderRadius: 4, textTransform: 'uppercase', letterSpacing: '0.06em',
            background: isLong ? 'rgba(34,197,94,0.15)' : 'rgba(239,68,68,0.15)',
            border: `1px solid ${isLong ? 'rgba(34,197,94,0.5)' : 'rgba(239,68,68,0.5)'}`,
            color: isLong ? C.longColor : C.shortColor,
          }}>{isStockVehicle ? (isLong ? 'BUY' : 'SHORT') : pos.side}</span>
          {!isStockVehicle && (
            <span style={{
              fontSize: 9, fontWeight: 700, padding: '2px 7px', borderRadius: 4,
              background: 'rgba(59,130,246,0.12)', border: '1px solid rgba(59,130,246,0.3)', color: '#60A5FA',
            }}>{pos.option_type}</span>
          )}
          {pos.corr_group && (
            <span style={{ fontSize: 9, fontWeight: 700, padding: '2px 7px', borderRadius: 4, background: C.innerRowBg, border: `1px solid ${C.cardBorder}`, color: C.textSecondary }}>
              {pos.corr_group}
            </span>
          )}
          <span style={{ fontSize: 9, fontWeight: 700, padding: '2px 7px', borderRadius: 4, background: C.innerRowBg, border: `1px solid ${C.cardBorder}`, color: C.purple }}>
            Day {pos.sessions_held ?? 0}/10
          </span>

          {/* P&L — right aligned */}
          <div style={{ marginLeft: 'auto', textAlign: 'right' }}>
            <span style={{ fontSize: 18, fontWeight: 900, fontFamily: MONO, color: isProfit ? C.accentGreen : C.accentRed }}>
              {pctFmt(pnl)}
            </span>
            <span style={{ fontSize: 11, fontWeight: 600, fontFamily: MONO, color: isProfit ? 'rgba(34,197,94,0.6)' : 'rgba(239,68,68,0.6)', marginLeft: 6 }}>
              {fmt(pos.pnl_per_share)}/sh
            </span>
          </div>
        </div>

        {/* State pill */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <span style={{
            fontSize: 9, fontWeight: 800, padding: '3px 10px', borderRadius: 20, textTransform: 'uppercase', letterSpacing: '0.06em',
            background: stateStyle.bg, border: `1px solid ${stateStyle.border}`, color: stateStyle.color,
          }}>
            {stateStyle.label}
          </span>
          {pos.exit_pending && pos.exit_pending_reason && (
            <span style={{ fontSize: 10, color: C.amber, fontWeight: 700 }}>
              {pos.exit_pending_reason === 'SMA5_EXIT' ? 'SMA5 crossed' : 'Time limit reached'}
            </span>
          )}
        </div>

        {/* Risk meter — horizontal bar */}
        <div style={{ background: C.innerRowBg, borderRadius: 8, padding: '10px 14px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 9, fontWeight: 700, color: C.textMuted, marginBottom: 6 }}>
            <span>Entry {fmt(pos.entry_price)}</span>
            <span style={{ color: C.textSecondary }}>{pos.stop_dist_pct != null ? `${pos.stop_dist_pct.toFixed(1)}% to stop` : ''}</span>
            <span>Stop {fmt(pos.stop_loss)}</span>
          </div>
          <div style={{ height: 8, background: 'rgba(255,255,255,0.05)', borderRadius: 4, position: 'relative', overflow: 'hidden' }}>
            <div style={{
              height: '100%', borderRadius: 4, transition: 'width 0.3s',
              width: `${Math.min(100, Math.max(0, pos.stop_used_pct ?? 0))}%`,
              background: (pos.stop_used_pct ?? 0) < 50 ? C.accentGreen : (pos.stop_used_pct ?? 0) < 80 ? C.amber : C.accentRed,
            }} />
            {/* Current price marker */}
            {pos.current_price && (
              <div style={{
                position: 'absolute', top: -2, width: 2, height: 12, background: '#fff', borderRadius: 1,
                left: `${Math.min(100, Math.max(0, pos.stop_used_pct ?? 0))}%`, transform: 'translateX(-1px)',
              }} />
            )}
          </div>
        </div>

        {/* Exit line (SMA5) */}
        {exitLine != null && (
          <div style={{ fontSize: 10, fontWeight: 600, display: 'flex', alignItems: 'center', gap: 6, color: exitIsLoss ? C.amber : C.accentGreen }}>
            <span style={{ width: 16, height: 1, borderTop: `2px dashed ${exitIsLoss ? C.amber : C.accentGreen}`, display: 'inline-block' }} />
            {exitIsLoss
              ? <>Exit line (SMA5) {fmt(exitLine)}: about <span style={{ color: C.accentRed, fontWeight: 800 }}>{exitPnlPct!.toFixed(1)}%</span> if it exits there. Moves daily.</>
              : <>Exit line (SMA5) {fmt(exitLine)}: about <span style={{ color: C.accentGreen, fontWeight: 800 }}>+{exitPnlPct!.toFixed(1)}%</span> if it exits there. Moves daily.</>
            }
          </div>
        )}

        {/* Mini daily chart */}
        <TradeChart
          bars={bars ?? []}
          entryPrice={pos.entry_price}
          stopLoss={pos.stop_loss}
          target1={exitLine ?? pos.entry_price}
          currentPrice={pos.current_price ?? pos.entry_price}
          optionType={pos.option_type}
          tf={tf}
          onTfChange={onTfChange}
          {...(exitLine != null ? {
            target1Label: 'Exit line (SMA5)',
            target1Color: exitIsLoss ? C.amber : C.accentGreen,
          } : {})}
        />

        {/* Footer */}
        <div style={{
          display: 'flex', justifyContent: 'space-between', alignItems: 'center',
          fontSize: 9, color: C.textMuted, borderTop: `1px solid ${C.cardBorder}`, paddingTop: 10, flexWrap: 'wrap', gap: 6,
        }}>
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            {isStockVehicle ? (
              <>
                <span>{pos.suggested_qty} sh {'\u00B7'} risk {fmt(pos.risk_dollars)} {'\u00B7'} {fmt(pos.notional)}</span>
                {pos.option_hint && <span style={{ color: C.textMuted, fontStyle: 'italic' }}>{pos.option_hint}</span>}
              </>
            ) : (
              <>
                <span>{pos.suggested_qty} sh</span>
                <span>Risk <span style={{ color: C.accentRed, fontFamily: MONO }}>{fmt(pos.risk_dollars)}</span></span>
                {pos.option_hint && <span style={{ color: C.blue }}>{pos.option_hint}</span>}
              </>
            )}
            <span>MFE <span style={{ color: C.accentGreen, fontFamily: MONO }}>{pctFmt(pos.mfe_pct)}</span></span>
            <span>MAE <span style={{ color: C.accentRed, fontFamily: MONO }}>{pctFmt(pos.mae_pct)}</span></span>
            <span>{timeSince(pos.last_checked_at)}</span>
          </div>

          <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexShrink: 0 }}>
            {/* BUY button */}
            {onExecute && !pos.exit_pending && pos.status === 'OPEN' && (
              <button
                disabled={exitIsLoss}
                title={exitIsLoss ? 'Exit line (SMA5) is below entry — wait for it to improve' : undefined}
                onClick={() => {
                  if (exitIsLoss) return;
                  const sma5Target = pos.last_sma5 ?? pos.sma5_at_signal;
                  onExecute({
                    id: pos.id,
                    symbol: pos.symbol,
                    current_price: pos.current_price ?? pos.entry_price,
                    option_type: pos.option_type as 'CALL' | 'PUT',
                    tier: 'A' as const,
                    trading_recommendation: `MR ${pos.side} — RSI2 mean reversion. Exit: SMA5 cross or day 10. Stop 3x ATR.`,
                    gates_passed: '-',
                    adx_value: 0,
                    adx_trend: 'MODERATE' as const,
                    fib_target1: sma5Target ?? pos.entry_price,
                    fib_target2: 0,
                    fib_stop_loss: pos.stop_loss,
                    risk_reward_ratio: '-',
                    analyzed_at: pos.entry_at || '',
                    signal_source: 'iron_gate_mr' as const,
                    signal_position_id: pos.id,
                    entry_price: pos.entry_price,
                    target_price: sma5Target ?? pos.entry_price,
                    stop_loss: pos.stop_loss,
                    signal_text: pos.option_hint || `${pos.side} ${pos.option_type} — Day ${pos.sessions_held ?? 0}/10`,
                    opened_at: pos.entry_at || '',
                  });
                }}
                style={{
                  display: 'flex', alignItems: 'center', gap: 5,
                  padding: '5px 12px', borderRadius: 6, fontSize: 9, fontWeight: 800, textTransform: 'uppercase',
                  letterSpacing: '0.06em', transition: 'all 0.15s',
                  ...(exitIsLoss
                    ? { background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.15)', color: 'rgba(255,255,255,0.3)', cursor: 'not-allowed', opacity: 0.6 }
                    : isLong
                      ? { background: 'rgba(34,197,94,0.15)', border: '1px solid rgba(34,197,94,0.5)', color: C.accentGreen, cursor: 'pointer' }
                      : { background: 'transparent', border: `1px solid ${C.accentRed}`, color: C.accentRed, cursor: 'pointer' }),
                }}
              >
                <span style={{ fontSize: 11 }}>&#9889;</span>
                Buy {isLong ? 'Call' : 'Put'}
              </button>
            )}
            {pos.exit_pending && (
              <span style={{
                fontSize: 9, fontWeight: 800, padding: '3px 10px', borderRadius: 20, textTransform: 'uppercase',
                background: 'rgba(245,158,11,0.12)', border: '1px solid rgba(245,158,11,0.4)', color: C.amber,
              }}>
                Exiting at next open
              </span>
            )}
            {/* Close button */}
            {!confirmClose ? (
              <button onClick={() => setConfirmClose(true)} style={{
                padding: '5px 12px', borderRadius: 6, fontSize: 9, fontWeight: 800, textTransform: 'uppercase', cursor: 'pointer',
                background: 'rgba(239,68,68,0.1)', border: '1px solid rgba(239,68,68,0.4)', color: C.accentRed,
              }}>
                Close
              </button>
            ) : (
              <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                <span style={{ fontSize: 9, color: C.accentRed, fontWeight: 700 }}>Confirm?</span>
                <button onClick={() => { onClose(pos.id); setConfirmClose(false); }} style={{
                  padding: '4px 10px', borderRadius: 4, fontSize: 9, fontWeight: 800, cursor: 'pointer',
                  background: C.accentRed, border: 'none', color: '#fff',
                }}>Yes</button>
                <button onClick={() => setConfirmClose(false)} style={{
                  padding: '4px 10px', borderRadius: 4, fontSize: 9, fontWeight: 800, cursor: 'pointer',
                  background: C.innerRowBg, border: `1px solid ${C.cardBorder}`, color: C.textSecondary,
                }}>No</button>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
