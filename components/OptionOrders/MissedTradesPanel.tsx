import React, { useState, useEffect, useCallback } from 'react';
import { supabase } from '../../services/supabase';
import type { MissedTrade, MissedDaysOption, StyleVariant } from './types';
import { reasonLabel, fmtDate, fmtTimeCT } from './helpers';

interface Props {
  system: string;
  variant?: StyleVariant;
}

const PALETTES: Record<StyleVariant, {
  cardBg: string; cardBorder: string; innerRowBg: string;
  textPrimary: string; textSecondary: string; textMuted: string;
  blue: string; green: string; red: string; amber: string;
}> = {
  tailwind: {
    cardBg: '#0d1117', cardBorder: '#1e2430', innerRowBg: '#111620',
    textPrimary: '#e2e8f0', textSecondary: '#94a3b8', textMuted: '#475569',
    blue: '#3B82F6', green: '#22C55E', red: '#EF4444', amber: '#F59E0B',
  },
  'ig-day': {
    cardBg: '#131C1C', cardBorder: '#1F2A2A', innerRowBg: '#182222',
    textPrimary: '#E0F0E0', textSecondary: '#7A8C8C', textMuted: '#4A5959',
    blue: '#3B82F6', green: '#22C55E', red: '#EF4444', amber: '#F59E0B',
  },
  'ig-mr': {
    cardBg: '#131C1C', cardBorder: '#1F2A2A', innerRowBg: '#182222',
    textPrimary: '#E0F0E0', textSecondary: '#7A8C8C', textMuted: '#4A5959',
    blue: '#3B82F6', green: '#22C55E', red: '#EF4444', amber: '#F59E0B',
  },
};

const MissedTradesPanel: React.FC<Props> = ({ system, variant = 'tailwind' }) => {
  const c = PALETTES[variant];
  const [rows, setRows] = useState<MissedTrade[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [days, setDays] = useState<MissedDaysOption>(1);
  const [expandedIdx, setExpandedIdx] = useState<number | null>(null);

  const fetchMissed = useCallback(async () => {
    setLoading(true);
    setError(null);
    const { data, error: err } = await supabase.rpc('my_missed_options', { p_system: system, p_days: days });
    if (err) { setError(err.message); setLoading(false); return; }
    setRows((data as MissedTrade[]) || []);
    setLoading(false);
  }, [system, days]);

  useEffect(() => { fetchMissed(); }, [fetchMissed]);

  const pillStyle = (active: boolean) => ({
    padding: '4px 10px', borderRadius: 20, fontSize: 10, fontWeight: 700 as const,
    border: `1px solid ${active ? 'rgba(59,130,246,0.6)' : c.cardBorder}`,
    background: active ? 'rgba(59,130,246,0.12)' : c.innerRowBg,
    color: active ? '#60A5FA' : c.textMuted,
    cursor: 'pointer' as const,
  });

  const thStyle: React.CSSProperties = {
    padding: '8px 10px', fontSize: 10, fontWeight: 700, color: c.textMuted,
    textTransform: 'uppercase', letterSpacing: '0.06em', textAlign: 'left',
    borderBottom: `1px solid ${c.cardBorder}`, whiteSpace: 'nowrap',
  };

  const tdStyle: React.CSSProperties = {
    padding: '8px 10px', fontSize: 12, color: c.textPrimary,
    borderBottom: `1px solid ${c.cardBorder}`, whiteSpace: 'nowrap',
  };

  if (error) {
    return (
      <div style={{ padding: 24, textAlign: 'center' }}>
        <div style={{ fontSize: 13, fontWeight: 700, color: c.red, marginBottom: 8 }}>Failed to load missed trades</div>
        <div style={{ fontSize: 11, color: c.textMuted, marginBottom: 12 }}>{error}</div>
        <button onClick={fetchMissed} style={{
          padding: '6px 14px', borderRadius: 8, fontSize: 10, fontWeight: 700,
          background: 'rgba(239,68,68,0.12)', border: '1px solid rgba(239,68,68,0.4)',
          color: c.red, cursor: 'pointer', textTransform: 'uppercase',
        }}>Retry</button>
      </div>
    );
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      {/* Day filter */}
      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
        {([1, 5, 30, 90] as MissedDaysOption[]).map(d => (
          <button key={d} onClick={() => setDays(d)} style={pillStyle(days === d)}>
            {d === 1 ? 'Today' : `${d}d`}
          </button>
        ))}
      </div>

      {/* Table */}
      {loading ? (
        <div style={{ padding: 40, textAlign: 'center', color: c.textMuted, fontSize: 12 }}>Loading missed trades...</div>
      ) : rows.length === 0 ? (
        <div style={{ padding: 40, textAlign: 'center', color: c.textMuted }}>
          <div style={{ fontSize: 24, marginBottom: 8 }}>&#9989;</div>
          <div style={{ fontSize: 13, fontWeight: 600, color: c.textSecondary }}>No missed trades</div>
          <div style={{ fontSize: 11, marginTop: 4 }}>Auto-trade may be off for this system.</div>
        </div>
      ) : (
        <div style={{ overflowX: 'auto', borderRadius: 10, border: `1px solid ${c.cardBorder}` }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', background: c.cardBg }}>
            <thead>
              <tr>
                <th style={thStyle}>Date</th>
                <th style={thStyle}>Symbol</th>
                <th style={thStyle}>Type</th>
                <th style={thStyle}>Reason</th>
                <th style={thStyle}>Times</th>
                <th style={thStyle}>First</th>
                <th style={thStyle}>Last</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r, i) => {
                const isExpanded = expandedIdx === i;
                return (
                  <React.Fragment key={`${r.trade_date}-${r.symbol}-${r.skip_reason}-${i}`}>
                    <tr
                      onClick={() => setExpandedIdx(isExpanded ? null : i)}
                      style={{ cursor: r.last_detail ? 'pointer' : 'default', background: isExpanded ? c.innerRowBg : undefined, transition: 'background 0.15s' }}
                    >
                      <td style={tdStyle}>{fmtDate(r.trade_date)}</td>
                      <td style={{ ...tdStyle, fontWeight: 700 }}>{r.symbol}</td>
                      <td style={{ ...tdStyle, color: r.option_type === 'CALL' ? c.green : c.red, fontWeight: 700, fontSize: 10 }}>
                        {r.option_type}
                      </td>
                      <td style={{ ...tdStyle, fontSize: 11 }}>
                        <span style={{
                          fontSize: 10, fontWeight: 700, padding: '2px 8px', borderRadius: 10,
                          background: 'rgba(245,158,11,0.12)', border: '1px solid rgba(245,158,11,0.3)',
                          color: c.amber,
                        }}>
                          {reasonLabel(r.skip_reason)}
                        </span>
                      </td>
                      <td style={{ ...tdStyle, fontFamily: 'monospace', textAlign: 'center' }}>{r.times}</td>
                      <td style={{ ...tdStyle, fontSize: 11 }}>{fmtTimeCT(r.first_at)}</td>
                      <td style={{ ...tdStyle, fontSize: 11 }}>{fmtTimeCT(r.last_at)}</td>
                    </tr>
                    {isExpanded && r.last_detail && (
                      <tr>
                        <td colSpan={7} style={{ padding: '10px 16px', background: c.innerRowBg, borderBottom: `1px solid ${c.cardBorder}` }}>
                          <div style={{ fontSize: 11, color: c.textSecondary, whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>
                            {r.last_detail}
                          </div>
                        </td>
                      </tr>
                    )}
                  </React.Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};

export default MissedTradesPanel;
