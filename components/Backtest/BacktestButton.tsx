import React, { useState, useEffect, useCallback } from 'react';
import { supabase } from '../../services/supabase';
import { useAuth } from '../../services/useAuth';

/* ── Types ── */

interface Period { 0: string; 1: number; 2: number; 3: number }

interface Side {
  trades?: number | null;
  win_pct?: number | null;
  needed_win_pct?: number | null;
  avg_pct?: number | null;
  avg_win_pct?: number | null;
  avg_loss_pct?: number | null;
  profit_factor?: number | null;
  best_pct?: number | null;
  worst_pct?: number | null;
  from_date?: string | null;
  to_date?: string | null;
  low_pct?: number | null;
  high_pct?: number | null;
  verdict?: 'POSITIVE' | 'NEGATIVE' | 'UNPROVEN' | null;
  periods?: Period[] | null;
}

interface BacktestData {
  system: string;
  label: string;
  asset: 'OPTION' | 'STOCK';
  method: 'REPLAY' | 'TRACKED';
  as_of: string | null;
  cost_pct: number | null;
  default_side: 'ALL' | 'LONG' | 'SHORT';
  period_type: 'year' | 'month';
  sides: { ALL?: Side; LONG?: Side; SHORT?: Side };
}

type SideKey = 'ALL' | 'LONG' | 'SHORT';
type StyleVariant = 'ig-day' | 'ig-mr' | 'tailwind';

/* ── Palettes ── */
const P: Record<StyleVariant, {
  pageBg: string; cardBg: string; cardBorder: string; innerRowBg: string;
  textPrimary: string; textSecondary: string; textMuted: string;
  green: string; red: string; blue: string; amber: string;
}> = {
  tailwind: {
    pageBg: '#080b10', cardBg: '#0d1117', cardBorder: '#1e2430', innerRowBg: '#111620',
    textPrimary: '#e2e8f0', textSecondary: '#94a3b8', textMuted: '#475569',
    green: '#22C55E', red: '#EF4444', blue: '#3B82F6', amber: '#F59E0B',
  },
  'ig-day': {
    pageBg: '#0D1414', cardBg: '#131C1C', cardBorder: '#1F2A2A', innerRowBg: '#182222',
    textPrimary: '#E0F0E0', textSecondary: '#7A8C8C', textMuted: '#4A5959',
    green: '#22C55E', red: '#EF4444', blue: '#3B82F6', amber: '#F59E0B',
  },
  'ig-mr': {
    pageBg: '#0D1414', cardBg: '#131C1C', cardBorder: '#1F2A2A', innerRowBg: '#182222',
    textPrimary: '#E0F0E0', textSecondary: '#7A8C8C', textMuted: '#4A5959',
    green: '#22C55E', red: '#EF4444', blue: '#3B82F6', amber: '#F59E0B',
  },
};

/* ── Helpers ── */
function f(v: number | null | undefined): string {
  if (v == null) return '—';
  const sign = v >= 0 ? '+' : '';
  return `${sign}${v.toFixed(2)}%`;
}

function fNum(v: number | null | undefined): string {
  if (v == null) return '—';
  return String(v);
}

function fPF(v: number | null | undefined): string {
  if (v == null) return '—';
  return v.toFixed(2);
}

/* ── Stat Card ── */
const StatCard: React.FC<{
  label: string; value: string; color?: string;
  c: typeof P['tailwind'];
}> = ({ label, value, color, c }) => (
  <div style={{
    flex: '1 1 100px', padding: '8px 10px', background: c.innerRowBg,
    border: `1px solid ${c.cardBorder}`, borderRadius: 8, textAlign: 'center',
    minWidth: 85,
  }}>
    <div style={{ fontSize: 15, fontWeight: 900, fontFamily: 'monospace', color: color || c.textPrimary }}>{value}</div>
    <div style={{ fontSize: 9, fontWeight: 700, color: c.textMuted, textTransform: 'uppercase', letterSpacing: '0.06em', marginTop: 2 }}>{label}</div>
  </div>
);

/* ── Bar Chart ── */
const PeriodBarChart: React.FC<{ periods: Period[]; c: typeof P['tailwind'] }> = ({ periods, c }) => {
  if (periods.length === 0) return null;
  const vals = periods.map(p => p[3] ?? 0);
  const maxAbs = Math.max(...vals.map(Math.abs), 1);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
      {periods.map((p, i) => {
        const v = p[3] ?? 0;
        const pct = Math.abs(v) / maxAbs * 100;
        const isPos = v >= 0;
        return (
          <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <span style={{ width: 55, fontSize: 10, fontWeight: 700, color: c.textMuted, textAlign: 'right', flexShrink: 0, fontFamily: 'monospace' }}>
              {p[0]}
            </span>
            <div style={{ flex: 1, height: 18, position: 'relative', display: 'flex', alignItems: 'center' }}>
              <div style={{ position: 'absolute', left: '50%', top: 0, bottom: 0, width: 1, background: c.cardBorder }} />
              {isPos ? (
                <div style={{
                  position: 'absolute', left: '50%', height: 14, borderRadius: '0 3px 3px 0',
                  width: `${pct / 2}%`, background: c.green, opacity: 0.7,
                }} />
              ) : (
                <div style={{
                  position: 'absolute', right: '50%', height: 14, borderRadius: '3px 0 0 3px',
                  width: `${pct / 2}%`, background: c.red, opacity: 0.7,
                }} />
              )}
            </div>
            <span style={{ width: 50, fontSize: 10, fontWeight: 700, fontFamily: 'monospace', color: isPos ? c.green : c.red, textAlign: 'right', flexShrink: 0 }}>
              {f(v)}
            </span>
          </div>
        );
      })}
    </div>
  );
};

/* ── Modal Content ── */
const BacktestModal: React.FC<{
  system: string; variant: StyleVariant; onClose: () => void;
}> = ({ system, variant, onClose }) => {
  const c = P[variant];
  const [data, setData] = useState<BacktestData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [sideKey, setSideKey] = useState<SideKey>('ALL');

  const fetchData = useCallback(async () => {
    setLoading(true);
    setError(null);
    const { data: d, error: err } = await supabase.rpc('get_backtest', { p_system: system });
    if (err) { setError(err.message); setLoading(false); return; }
    if (!d) { setError('No backtest data available'); setLoading(false); return; }
    const bt = d as BacktestData;
    setData(bt);
    setSideKey(bt.default_side || 'ALL');
    setLoading(false);
  }, [system]);

  useEffect(() => { fetchData(); }, [fetchData]);

  // Close on Escape
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const side: Side | undefined = data?.sides[sideKey];
  const isOption = data?.asset === 'OPTION';
  const sideLabels: Record<SideKey, string> = isOption
    ? { ALL: 'All', LONG: 'Calls', SHORT: 'Puts' }
    : { ALL: 'All', LONG: 'Buys', SHORT: 'Shorts' };

  const verdictColor = side?.verdict === 'POSITIVE' ? c.green : side?.verdict === 'NEGATIVE' ? c.red : c.textMuted;
  const verdictLabel = side?.verdict === 'POSITIVE' ? 'Positive' : side?.verdict === 'NEGATIVE' ? 'Losing' : 'Not proven';
  const winAboveNeeded = (side?.win_pct ?? 0) > (side?.needed_win_pct ?? 100);

  return (
    <div
      onClick={onClose}
      style={{
        position: 'fixed', inset: 0, zIndex: 9999,
        background: 'rgba(0,0,0,0.75)', backdropFilter: 'blur(4px)',
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        padding: 16,
      }}
    >
      <div
        onClick={e => e.stopPropagation()}
        style={{
          background: c.cardBg, border: `1px solid ${c.cardBorder}`, borderRadius: 14,
          width: '100%', maxWidth: 680, maxHeight: '90vh', overflow: 'auto',
          display: 'flex', flexDirection: 'column',
        }}
      >
        {/* Header */}
        <div style={{
          padding: '16px 20px', borderBottom: `1px solid ${c.cardBorder}`,
          display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12,
          position: 'sticky', top: 0, background: c.cardBg, zIndex: 1,
        }}>
          <div>
            <div style={{ fontSize: 16, fontWeight: 900, color: c.textPrimary }}>
              {data?.label || system} Backtest
            </div>
            {side?.from_date && side?.to_date && (
              <div style={{ fontSize: 11, color: c.textMuted, marginTop: 2 }}>
                {side.from_date} to {side.to_date}
              </div>
            )}
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            {data?.method && (
              <span style={{
                fontSize: 9, fontWeight: 700, padding: '3px 8px', borderRadius: 10,
                background: data.method === 'TRACKED' ? 'rgba(34,197,94,0.12)' : 'rgba(245,158,11,0.12)',
                border: `1px solid ${data.method === 'TRACKED' ? 'rgba(34,197,94,0.4)' : 'rgba(245,158,11,0.4)'}`,
                color: data.method === 'TRACKED' ? c.green : c.amber,
              }}>
                {data.method === 'TRACKED' ? 'Actual past signals' : 'Replayed on past prices'}
              </span>
            )}
            <button onClick={onClose} style={{
              background: 'none', border: 'none', cursor: 'pointer',
              color: c.textMuted, fontSize: 20, lineHeight: 1, padding: '0 4px',
            }}>&times;</button>
          </div>
        </div>

        {/* Body */}
        <div style={{ padding: '16px 20px', display: 'flex', flexDirection: 'column', gap: 16, flex: 1 }}>
          {loading ? (
            <div style={{ padding: 40, textAlign: 'center', color: c.textMuted, fontSize: 12 }}>Loading backtest...</div>
          ) : error ? (
            <div style={{ padding: 24, textAlign: 'center' }}>
              <div style={{ fontSize: 13, fontWeight: 700, color: c.red, marginBottom: 8 }}>Failed to load backtest</div>
              <div style={{ fontSize: 11, color: c.textMuted, marginBottom: 12 }}>{error}</div>
              <button onClick={fetchData} style={{
                padding: '6px 14px', borderRadius: 8, fontSize: 10, fontWeight: 700,
                background: 'rgba(239,68,68,0.12)', border: '1px solid rgba(239,68,68,0.4)',
                color: c.red, cursor: 'pointer', textTransform: 'uppercase',
              }}>Retry</button>
            </div>
          ) : !data || !side ? (
            <div style={{ padding: 40, textAlign: 'center', color: c.textMuted }}>
              <div style={{ fontSize: 24, marginBottom: 8 }}>&#128202;</div>
              <div style={{ fontSize: 13, fontWeight: 600, color: c.textSecondary }}>No backtest data available</div>
            </div>
          ) : (
            <>
              {/* Side toggle + Verdict */}
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                <div style={{
                  display: 'inline-flex', background: c.innerRowBg,
                  border: `1px solid ${c.cardBorder}`, borderRadius: 20, padding: 2, gap: 2,
                }}>
                  {(['ALL', 'LONG', 'SHORT'] as SideKey[]).map(k => (
                    <button key={k} onClick={() => setSideKey(k)} style={{
                      padding: '5px 14px', borderRadius: 18, fontSize: 11, fontWeight: 700,
                      border: 'none', cursor: 'pointer',
                      background: sideKey === k ? c.blue : 'transparent',
                      color: sideKey === k ? '#fff' : c.textMuted,
                      transition: 'all 0.15s',
                    }}>
                      {sideLabels[k]}
                    </button>
                  ))}
                </div>
                {side.verdict && (
                  <span style={{
                    fontSize: 10, fontWeight: 800, padding: '4px 10px', borderRadius: 20,
                    background: `${verdictColor}18`, border: `1px solid ${verdictColor}60`,
                    color: verdictColor,
                  }}>
                    {verdictLabel}
                  </span>
                )}
              </div>

              {/* Stat cards */}
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                <StatCard label="Trades" value={fNum(side.trades)} c={c} />
                <StatCard label="Win %" value={side.win_pct != null ? `${side.win_pct.toFixed(1)}%` : '—'} color={winAboveNeeded ? c.green : c.red} c={c} />
                <StatCard label="Needed Win %" value={side.needed_win_pct != null ? `${side.needed_win_pct.toFixed(1)}%` : '—'} c={c} />
                <StatCard label="Avg / Trade" value={f(side.avg_pct)} color={(side.avg_pct ?? 0) >= 0 ? c.green : c.red} c={c} />
                <StatCard label="Avg Win" value={f(side.avg_win_pct)} color={c.green} c={c} />
                <StatCard label="Avg Loss" value={f(side.avg_loss_pct)} color={c.red} c={c} />
                <StatCard label="Profit Factor" value={fPF(side.profit_factor)} color={(side.profit_factor ?? 0) >= 1 ? c.green : c.red} c={c} />
                <StatCard label="Best" value={f(side.best_pct)} color={c.green} c={c} />
                <StatCard label="Worst" value={f(side.worst_pct)} color={c.red} c={c} />
              </div>

              {/* Likely range */}
              {(side.low_pct != null || side.high_pct != null) && (
                <div style={{
                  fontSize: 12, color: c.textSecondary, padding: '8px 12px',
                  background: c.innerRowBg, borderRadius: 8, border: `1px solid ${c.cardBorder}`,
                }}>
                  Likely range per trade: <span style={{ fontWeight: 700, fontFamily: 'monospace', color: c.red }}>{side.low_pct ?? '—'}%</span> to{' '}
                  <span style={{ fontWeight: 700, fontFamily: 'monospace', color: c.green }}>{side.high_pct ?? '—'}%</span>
                </div>
              )}

              {/* Bar chart */}
              {side.periods && side.periods.length > 0 && (
                <>
                  <div style={{ fontSize: 11, fontWeight: 700, color: c.textMuted, textTransform: 'uppercase', letterSpacing: '0.06em' }}>
                    Avg % per {data.period_type}
                  </div>
                  <PeriodBarChart periods={side.periods} c={c} />

                  {/* Period table */}
                  <div style={{ overflowX: 'auto', borderRadius: 8, border: `1px solid ${c.cardBorder}` }}>
                    <table style={{ width: '100%', borderCollapse: 'collapse', background: c.cardBg }}>
                      <thead>
                        <tr>
                          {['Period', 'Trades', 'Win %', 'Avg %'].map(h => (
                            <th key={h} style={{
                              padding: '7px 10px', fontSize: 10, fontWeight: 700, color: c.textMuted,
                              textTransform: 'uppercase', letterSpacing: '0.06em', textAlign: 'left',
                              borderBottom: `1px solid ${c.cardBorder}`,
                            }}>{h}</th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {side.periods.map((p, i) => (
                          <tr key={i}>
                            <td style={{ padding: '6px 10px', fontSize: 11, fontFamily: 'monospace', fontWeight: 700, color: c.textPrimary, borderBottom: `1px solid ${c.cardBorder}` }}>{p[0]}</td>
                            <td style={{ padding: '6px 10px', fontSize: 11, fontFamily: 'monospace', color: c.textSecondary, borderBottom: `1px solid ${c.cardBorder}` }}>{p[1]}</td>
                            <td style={{ padding: '6px 10px', fontSize: 11, fontFamily: 'monospace', color: (p[2] ?? 0) >= 50 ? c.green : c.red, borderBottom: `1px solid ${c.cardBorder}` }}>{p[2] != null ? `${p[2].toFixed(1)}%` : '—'}</td>
                            <td style={{ padding: '6px 10px', fontSize: 11, fontFamily: 'monospace', fontWeight: 700, color: (p[3] ?? 0) >= 0 ? c.green : c.red, borderBottom: `1px solid ${c.cardBorder}` }}>{f(p[3])}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </>
              )}
            </>
          )}
        </div>

        {/* Footer — always shown */}
        <div style={{
          padding: '12px 20px', borderTop: `1px solid ${c.cardBorder}`,
          fontSize: 10, lineHeight: 1.6, color: c.textMuted, fontStyle: 'italic',
        }}>
          Past and hypothetical results do not guarantee future results.
          {data?.cost_pct != null && ` Figures include a ${data.cost_pct}% cost per trade.`}
          {' '}Not financial advice.
          {isOption && <><br />Results show the stock's move, not the option's profit.</>}
          {data?.method === 'REPLAY' && <><br />Simulated using today's stock list, which can make results look better than they were.</>}
        </div>
      </div>
    </div>
  );
};

/* ── Exported Button ── */

interface BacktestButtonProps {
  system: string;
  variant?: StyleVariant;
  /** Override button style for Tailwind screens */
  className?: string;
}

const BacktestButton: React.FC<BacktestButtonProps> = ({ system, variant = 'tailwind', className }) => {
  const { role, accessLevel } = useAuth();
  const [open, setOpen] = useState(false);
  const c = P[variant];

  // Only show backtest for trade-level users and admins
  if (role !== 'admin' && accessLevel !== 'trade') return null;

  return (
    <>
      {className ? (
        <button onClick={() => setOpen(true)} className={className}>
          <span className="material-symbols-outlined text-sm">bar_chart</span>
          Backtest
        </button>
      ) : (
        <button onClick={() => setOpen(true)} style={{
          display: 'inline-flex', alignItems: 'center', gap: 6,
          padding: '6px 14px', borderRadius: 8, fontSize: 11, fontWeight: 700,
          background: c.innerRowBg, border: `1px solid ${c.cardBorder}`,
          color: c.textSecondary, cursor: 'pointer', transition: 'all 0.15s',
          textTransform: 'uppercase', letterSpacing: '0.05em',
        }}>
          <span style={{ fontSize: 14 }}>&#128202;</span>
          Backtest
        </button>
      )}
      {open && <BacktestModal system={system} variant={variant} onClose={() => setOpen(false)} />}
    </>
  );
};

export default BacktestButton;
