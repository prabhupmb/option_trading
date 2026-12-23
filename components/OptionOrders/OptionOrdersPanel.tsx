import React, { useState, useEffect, useCallback } from 'react';
import { supabase } from '../../services/supabase';
import type { OptionOrder, KindFilter, StatusFilter, DaysOption, StyleVariant } from './types';
import { RESULT_LABEL, RESULT_COLORS, matchesStatusFilter, fmtCT, fmtDollars, fmtPct } from './helpers';

interface Props {
  system: string;
  variant?: StyleVariant;
}

/* ── Reusable badge ── */
const ResultBadge: React.FC<{ result: OptionOrder['result'] }> = ({ result }) => {
  const c = RESULT_COLORS[result];
  return (
    <span style={{
      fontSize: 9, fontWeight: 800, padding: '2px 8px', borderRadius: 20,
      background: c.bg, border: `1px solid ${c.border}`, color: c.text,
      whiteSpace: 'nowrap',
    }}>
      {RESULT_LABEL[result]}
    </span>
  );
};

const KindBadge: React.FC<{ kind: 'AUTO' | 'MANUAL' }> = ({ kind }) => (
  <span style={{
    fontSize: 9, fontWeight: 700, padding: '2px 7px', borderRadius: 10,
    background: kind === 'AUTO' ? 'rgba(59,130,246,0.12)' : 'rgba(168,85,247,0.12)',
    border: `1px solid ${kind === 'AUTO' ? 'rgba(59,130,246,0.4)' : 'rgba(168,85,247,0.4)'}`,
    color: kind === 'AUTO' ? '#60A5FA' : '#C084FC',
  }}>
    {kind === 'AUTO' ? 'Auto' : 'Manual'}
  </span>
);

/* ── Colors per variant ── */
const PALETTES: Record<StyleVariant, {
  pageBg: string; cardBg: string; cardBorder: string; innerRowBg: string;
  textPrimary: string; textSecondary: string; textMuted: string;
  blue: string; green: string; red: string;
}> = {
  tailwind: {
    pageBg: '#0d1117', cardBg: '#0d1117', cardBorder: '#1e2430', innerRowBg: '#111620',
    textPrimary: '#e2e8f0', textSecondary: '#94a3b8', textMuted: '#475569',
    blue: '#3B82F6', green: '#22C55E', red: '#EF4444',
  },
  'ig-day': {
    pageBg: '#0D1414', cardBg: '#131C1C', cardBorder: '#1F2A2A', innerRowBg: '#182222',
    textPrimary: '#E0F0E0', textSecondary: '#7A8C8C', textMuted: '#4A5959',
    blue: '#3B82F6', green: '#22C55E', red: '#EF4444',
  },
  'ig-mr': {
    pageBg: '#0D1414', cardBg: '#131C1C', cardBorder: '#1F2A2A', innerRowBg: '#182222',
    textPrimary: '#E0F0E0', textSecondary: '#7A8C8C', textMuted: '#4A5959',
    blue: '#3B82F6', green: '#22C55E', red: '#EF4444',
  },
};

const OptionOrdersPanel: React.FC<Props> = ({ system, variant = 'tailwind' }) => {
  const c = PALETTES[variant];
  const [orders, setOrders] = useState<OptionOrder[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [days, setDays] = useState<DaysOption>(30);
  const [kindFilter, setKindFilter] = useState<KindFilter>('ALL');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('ALL');
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const fetchOrders = useCallback(async () => {
    setLoading(true);
    setError(null);
    const { data, error: err } = await supabase.rpc('my_option_orders', { p_system: system, p_days: days });
    if (err) { setError(err.message); setLoading(false); return; }
    setOrders((data as OptionOrder[]) || []);
    setLoading(false);
  }, [system, days]);

  useEffect(() => { fetchOrders(); }, [fetchOrders]);

  const filtered = orders
    .filter(o => kindFilter === 'ALL' || o.kind === kindFilter)
    .filter(o => matchesStatusFilter(o, statusFilter));

  // Summary
  const wins = orders.filter(o => o.result === 'WIN').length;
  const losses = orders.filter(o => o.result === 'LOSS').length;
  const openCount = orders.filter(o => o.result === 'OPEN' || o.result === 'WAITING').length;
  const winPct = wins + losses > 0 ? ((wins / (wins + losses)) * 100).toFixed(1) : '-';
  const totalPnl = orders.reduce((sum, o) => sum + (o.pnl_dollars ?? 0), 0);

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
        <div style={{ fontSize: 13, fontWeight: 700, color: c.red, marginBottom: 8 }}>Failed to load orders</div>
        <div style={{ fontSize: 11, color: c.textMuted, marginBottom: 12 }}>{error}</div>
        <button onClick={fetchOrders} style={{
          padding: '6px 14px', borderRadius: 8, fontSize: 10, fontWeight: 700,
          background: 'rgba(239,68,68,0.12)', border: '1px solid rgba(239,68,68,0.4)',
          color: c.red, cursor: 'pointer', textTransform: 'uppercase',
        }}>Retry</button>
      </div>
    );
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      {/* Summary strip */}
      <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap', alignItems: 'center' }}>
        <Stat label="Total" value={String(orders.length)} color={c.textPrimary} cMuted={c.textMuted} />
        <Stat label="Open" value={String(openCount)} color={c.blue} cMuted={c.textMuted} />
        <Stat label="Won" value={String(wins)} color={c.green} cMuted={c.textMuted} />
        <Stat label="Lost" value={String(losses)} color={c.red} cMuted={c.textMuted} />
        <Stat label="Win %" value={winPct === '-' ? '-' : `${winPct}%`} color={Number(winPct) >= 50 ? c.green : c.red} cMuted={c.textMuted} />
        <Stat label="P&L $" value={fmtDollars(totalPnl)} color={totalPnl >= 0 ? c.green : c.red} cMuted={c.textMuted} />
        <span style={{ fontSize: 9, color: c.textMuted, fontStyle: 'italic' }}>before fees</span>
      </div>

      {/* Filters */}
      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
        {/* Days */}
        {([1, 5, 30, null] as DaysOption[]).map(d => (
          <button key={String(d)} onClick={() => setDays(d)} style={pillStyle(days === d)}>
            {d === null ? 'All' : d === 1 ? 'Today' : `${d}d`}
          </button>
        ))}
        <span style={{ width: 1, height: 18, background: c.cardBorder, margin: '0 4px' }} />
        {/* Kind */}
        {(['ALL', 'AUTO', 'MANUAL'] as KindFilter[]).map(k => (
          <button key={k} onClick={() => setKindFilter(k)} style={pillStyle(kindFilter === k)}>
            {k === 'ALL' ? 'All' : k === 'AUTO' ? 'Auto' : 'Manual'}
          </button>
        ))}
        <span style={{ width: 1, height: 18, background: c.cardBorder, margin: '0 4px' }} />
        {/* Status */}
        {(['ALL', 'OPEN', 'CLOSED', 'NOT_FILLED'] as StatusFilter[]).map(s => (
          <button key={s} onClick={() => setStatusFilter(s)} style={pillStyle(statusFilter === s)}>
            {s === 'ALL' ? 'All' : s === 'OPEN' ? 'Open' : s === 'CLOSED' ? 'Closed' : 'Not filled'}
          </button>
        ))}
      </div>

      {/* Table */}
      {loading ? (
        <div style={{ padding: 40, textAlign: 'center', color: c.textMuted, fontSize: 12 }}>Loading orders...</div>
      ) : filtered.length === 0 ? (
        <div style={{ padding: 40, textAlign: 'center', color: c.textMuted }}>
          <div style={{ fontSize: 24, marginBottom: 8 }}>&#128203;</div>
          <div style={{ fontSize: 13, fontWeight: 600, color: c.textSecondary }}>No orders found</div>
        </div>
      ) : (
        <div style={{ overflowX: 'auto', borderRadius: 10, border: `1px solid ${c.cardBorder}` }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', background: c.cardBg }}>
            <thead>
              <tr>
                <th style={thStyle}>Time</th>
                <th style={thStyle}>Symbol</th>
                <th style={thStyle}>Type</th>
                <th style={thStyle}>Strike / Exp</th>
                <th style={thStyle}>Qty</th>
                <th style={thStyle}>Kind</th>
                <th style={thStyle}>Fill</th>
                <th style={thStyle}>Exit</th>
                <th style={thStyle}>P&L $</th>
                <th style={thStyle}>P&L %</th>
                <th style={thStyle}>Result</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map(o => {
                const isExpanded = expandedId === o.id;
                return (
                  <React.Fragment key={o.id}>
                    <tr
                      onClick={() => setExpandedId(isExpanded ? null : o.id)}
                      style={{ cursor: 'pointer', background: isExpanded ? c.innerRowBg : undefined, transition: 'background 0.15s' }}
                    >
                      <td style={tdStyle}>{fmtCT(o.placed_at)}</td>
                      <td style={{ ...tdStyle, fontWeight: 700 }}>{o.symbol}</td>
                      <td style={{ ...tdStyle, color: o.option_type === 'CALL' ? c.green : c.red, fontWeight: 700, fontSize: 10 }}>
                        {o.option_type}
                      </td>
                      <td style={{ ...tdStyle, fontSize: 11 }}>
                        {o.strike != null ? `$${o.strike}` : '-'}{o.expiry ? ` ${o.expiry}` : ''}
                      </td>
                      <td style={tdStyle}>{o.quantity ?? '-'}</td>
                      <td style={tdStyle}><KindBadge kind={o.kind} /></td>
                      <td style={{ ...tdStyle, fontFamily: 'monospace', fontSize: 11 }}>{o.fill_price != null ? `$${o.fill_price.toFixed(2)}` : '-'}</td>
                      <td style={{ ...tdStyle, fontFamily: 'monospace', fontSize: 11 }}>{o.exit_price != null ? `$${o.exit_price.toFixed(2)}` : '-'}</td>
                      <td style={{ ...tdStyle, fontFamily: 'monospace', fontSize: 11, color: (o.pnl_dollars ?? 0) >= 0 ? c.green : c.red }}>
                        {fmtDollars(o.pnl_dollars)}
                      </td>
                      <td style={{ ...tdStyle, fontFamily: 'monospace', fontSize: 11, color: (o.pnl_pct ?? 0) >= 0 ? c.green : c.red }}>
                        {fmtPct(o.pnl_pct)}
                      </td>
                      <td style={tdStyle}><ResultBadge result={o.result} /></td>
                    </tr>
                    {isExpanded && (
                      <tr>
                        <td colSpan={11} style={{ padding: '10px 16px', background: c.innerRowBg, borderBottom: `1px solid ${c.cardBorder}` }}>
                          <div style={{ display: 'flex', gap: 20, flexWrap: 'wrap', fontSize: 11, color: c.textSecondary }}>
                            {o.limit_price != null && <span>Limit: <b style={{ color: c.textPrimary }}>${o.limit_price.toFixed(2)}</b></span>}
                            {o.take_profit != null && <span>Target: <b style={{ color: c.green }}>${o.take_profit.toFixed(2)}</b></span>}
                            {o.stop_loss != null && <span>Stop: <b style={{ color: c.red }}>${o.stop_loss.toFixed(2)}</b></span>}
                            {o.exit_reason && <span>Exit: <b style={{ color: c.textPrimary }}>{o.exit_reason.replace(/_/g, ' ')}</b></span>}
                            {o.broker_order_id && <span>Broker ID: <b style={{ color: c.textPrimary }}>{o.broker_order_id}</b></span>}
                            {o.error_message && <span style={{ color: c.red }}>Error: {o.error_message}</span>}
                            {o.contract && <span>Contract: <b style={{ color: c.textPrimary }}>{o.contract}</b></span>}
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

/* ── Summary stat chip ── */
const Stat: React.FC<{ label: string; value: string; color: string; cMuted: string }> = ({ label, value, color, cMuted }) => (
  <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
    <span style={{ fontSize: 9, fontWeight: 700, color: cMuted, textTransform: 'uppercase' }}>{label}</span>
    <span style={{ fontSize: 13, fontWeight: 900, fontFamily: 'monospace', color }}>{value}</span>
  </div>
);

export default OptionOrdersPanel;
