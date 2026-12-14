import React, { useEffect, useState } from 'react';
import { C, fmtPrice, fmtPct, fmtDate } from './constants';
import type { EtfAccuracy, EtfForecastHistory } from './types';

interface Props {
  symbol: string;
  accuracy: EtfAccuracy | null;
  fetchHistory: (symbol: string) => Promise<EtfForecastHistory[]>;
  onClose: () => void;
}

const StatBox: React.FC<{ label: string; value: string; sub?: string }> = ({ label, value, sub }) => (
  <div style={{ textAlign: 'center', flex: 1, minWidth: 80 }}>
    <div style={{ fontSize: 9, fontWeight: 700, color: C.textMuted, textTransform: 'uppercase', letterSpacing: '0.08em', marginBottom: 4 }}>{label}</div>
    <div style={{ fontSize: 20, fontWeight: 900, fontFamily: 'JetBrains Mono, monospace', color: C.textPrimary }}>{value}</div>
    {sub && <div style={{ fontSize: 9, color: C.textMuted, marginTop: 2 }}>{sub}</div>}
  </div>
);

const biasColor = (b: string) => b === 'BULLISH' ? C.accentGreen : b === 'BEARISH' ? C.accentRed : C.neutral;

const DetailDrawer: React.FC<Props> = ({ symbol, accuracy: acc, fetchHistory, onClose }) => {
  const [history, setHistory] = useState<EtfForecastHistory[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [isMobile] = useState(() => window.innerWidth < 768);

  useEffect(() => {
    setLoading(true);
    setError(null);
    fetchHistory(symbol)
      .then(setHistory)
      .catch((e: any) => setError(e.message || 'Failed to load history'))
      .finally(() => setLoading(false));
  }, [symbol, fetchHistory]);

  // Values from the accuracy view are already 0–100 percentages — do NOT multiply by 100
  const pctStr = (v: number | null) => v != null ? `${v.toFixed(1)}%` : '\u2014';

  return (
    <>
      {/* Overlay */}
      <div
        onClick={onClose}
        style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.6)', backdropFilter: 'blur(4px)', zIndex: 100 }}
      />
      {/* Drawer */}
      <div style={{
        position: 'fixed',
        top: isMobile ? 0 : 0,
        right: isMobile ? 0 : 0,
        bottom: 0,
        left: isMobile ? 0 : undefined,
        width: isMobile ? '100%' : 560,
        background: C.pageBg,
        borderLeft: isMobile ? 'none' : `1px solid ${C.cardBorder}`,
        zIndex: 101,
        display: 'flex', flexDirection: 'column',
        animation: 'etf-slide-in 0.25s ease',
        overflowY: 'auto',
      }}>
        {/* Header */}
        <div style={{
          display: 'flex', alignItems: 'center', justifyContent: 'space-between',
          padding: '16px 20px', borderBottom: `1px solid ${C.cardBorder}`, flexShrink: 0,
        }}>
          <div>
            <h2 style={{ margin: 0, fontSize: 18, fontWeight: 900, color: C.textPrimary, fontFamily: 'JetBrains Mono, monospace' }}>{symbol}</h2>
            <span style={{ fontSize: 11, color: C.textMuted }}>Forecast History &middot; Last 30</span>
          </div>
          <button
            onClick={onClose}
            style={{
              width: 32, height: 32, borderRadius: 8, border: `1px solid ${C.cardBorder}`,
              background: C.innerRowBg, color: C.textSecondary, cursor: 'pointer',
              display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 16,
            }}
          >
            {'\u2715'}
          </button>
        </div>

        {/* Accuracy stat row */}
        {acc && (
          <div style={{
            display: 'flex', flexWrap: 'wrap', gap: 8, padding: '16px 20px',
            borderBottom: `1px solid ${C.cardBorder}`,
          }}>
            <StatBox
              label="Dir Hit Rate (20)"
              value={pctStr(acc.dir_hit_rate_20)}
              sub={`${acc.dir_hits_20}/${acc.dir_n_20}`}
            />
            <StatBox
              label="Dir Hit Rate (All)"
              value={pctStr(acc.dir_hit_rate_all)}
              sub={`${acc.dir_hits_all}/${acc.dir_n_all}`}
            />
            <StatBox
              label="Strong Hit Rate"
              value={pctStr(acc.strong_hit_rate_all)}
            />
            <StatBox
              label="In-Range Rate"
              value={pctStr(acc.range_hit_rate_all)}
            />
            <StatBox
              label="Avg Error (20)"
              value={acc.mae_close_pct_20 != null ? `${(acc.mae_close_pct_20 * 100).toFixed(2)}%` : '\u2014'}
            />
          </div>
        )}

        {/* Sparkline */}
        {history.length > 0 && (
          <div style={{ padding: '12px 20px', borderBottom: `1px solid ${C.cardBorder}`, display: 'flex', alignItems: 'center', gap: 4 }}>
            <span style={{ fontSize: 9, color: C.textMuted, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.08em', marginRight: 8 }}>Last 30:</span>
            {[...history].reverse().map((h, i) => (
              <div key={i} style={{
                width: 8, height: 8, borderRadius: '50%',
                background: h.status !== 'GRADED' ? C.textMuted : h.result === 'HIT' ? C.accentGreen : C.accentRed,
                opacity: h.status !== 'GRADED' ? 0.3 : 0.9,
              }} title={`${h.target_date}: ${h.result ?? 'pending'}`} />
            ))}
          </div>
        )}

        {/* History table */}
        <div style={{ flex: 1, padding: '16px 20px', overflowX: 'auto' }}>
          {loading ? (
            <div style={{ textAlign: 'center', padding: 40, color: C.textMuted }}>Loading history...</div>
          ) : error ? (
            <div style={{ textAlign: 'center', padding: 40, color: C.accentRed }}>{error}</div>
          ) : history.length === 0 ? (
            <div style={{ textAlign: 'center', padding: 40, color: C.textMuted }}>No history yet</div>
          ) : (
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 11, fontFamily: 'JetBrains Mono, monospace' }}>
              <thead>
                <tr style={{ borderBottom: `1px solid ${C.cardBorder}` }}>
                  {['Target', 'Bias', 'Conf', 'Prev', 'Exp Range', 'Actual', 'Ret %', 'Result', 'In Rng'].map(h => (
                    <th key={h} style={{
                      padding: '6px 6px', textAlign: 'left', fontSize: 9, fontWeight: 700,
                      color: C.textMuted, textTransform: 'uppercase', letterSpacing: '0.06em', whiteSpace: 'nowrap',
                    }}>
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {history.map((h, i) => (
                  <tr key={i} style={{ borderBottom: `1px solid ${C.cardBorder}` }}>
                    <td style={{ padding: '6px 6px', color: C.textSecondary, whiteSpace: 'nowrap' }}>{fmtDate(h.target_date)}</td>
                    <td style={{ padding: '6px 6px' }}>
                      <span style={{
                        padding: '2px 6px', borderRadius: 10, fontSize: 9, fontWeight: 700,
                        background: `${biasColor(h.bias)}18`, color: biasColor(h.bias),
                      }}>
                        {h.bias.slice(0, 4)}
                      </span>
                    </td>
                    <td style={{ padding: '6px 6px', color: C.textSecondary }}>{h.confidence_pct != null ? `${h.confidence_pct}%` : '\u2014'}</td>
                    <td style={{ padding: '6px 6px', color: C.textSecondary }}>{fmtPrice(h.base_close)}</td>
                    <td style={{ padding: '6px 6px', color: C.textMuted, whiteSpace: 'nowrap' }}>
                      {h.expected_low != null && h.expected_high != null
                        ? `${fmtPrice(h.expected_low)}\u2013${fmtPrice(h.expected_high)}`
                        : '\u2014'}
                    </td>
                    <td style={{ padding: '6px 6px', color: C.textPrimary, fontWeight: 600 }}>{fmtPrice(h.actual_close)}</td>
                    <td style={{ padding: '6px 6px', fontWeight: 700, color: h.actual_return_pct != null ? (h.actual_return_pct >= 0 ? C.accentGreen : C.accentRed) : C.textMuted }}>
                      {fmtPct(h.actual_return_pct)}
                    </td>
                    <td style={{ padding: '6px 6px' }}>
                      {h.status === 'GRADED'
                        ? <span style={{ color: h.result === 'HIT' ? C.accentGreen : C.accentRed, fontWeight: 700 }}>
                            {h.result === 'HIT' ? '\u2713' : '\u2717'}
                          </span>
                        : <span style={{ color: C.textMuted }}>{'\u23F3'}</span>}
                    </td>
                    <td style={{ padding: '6px 6px', textAlign: 'center' }}>
                      {h.close_in_range != null
                        ? <span style={{ color: h.close_in_range ? C.accentGreen : C.textMuted }}>{h.close_in_range ? '\u25CF' : '\u25CB'}</span>
                        : '\u2014'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </>
  );
};

export default DetailDrawer;
