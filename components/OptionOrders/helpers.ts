import type { OrderResult, OptionOrder, StatusFilter } from './types';

/* ── Result badge labels ── */
export const RESULT_LABEL: Record<OrderResult, string> = {
  WIN: 'Win',
  LOSS: 'Loss',
  OPEN: 'Open',
  PARTLY_SOLD: 'Partly sold',
  WAITING: 'Waiting to fill',
  NOT_FILLED: 'Not filled',
  EXPIRED: 'Expired',
  FAILED: 'Failed',
  NO_BROKER_RECORD: 'No fill data',
};

/* ── Result badge colors (bg, border, text) ── */
export const RESULT_COLORS: Record<OrderResult, { bg: string; border: string; text: string }> = {
  WIN:              { bg: 'rgba(34,197,94,0.12)',  border: 'rgba(34,197,94,0.5)',  text: '#22C55E' },
  LOSS:             { bg: 'rgba(239,68,68,0.12)',  border: 'rgba(239,68,68,0.5)',  text: '#EF4444' },
  OPEN:             { bg: 'rgba(59,130,246,0.12)', border: 'rgba(59,130,246,0.5)', text: '#3B82F6' },
  PARTLY_SOLD:      { bg: 'rgba(245,158,11,0.12)', border: 'rgba(245,158,11,0.5)', text: '#F59E0B' },
  WAITING:          { bg: 'rgba(245,158,11,0.12)', border: 'rgba(245,158,11,0.5)', text: '#F59E0B' },
  NOT_FILLED:       { bg: 'rgba(100,116,139,0.12)', border: 'rgba(100,116,139,0.5)', text: '#94A3B8' },
  EXPIRED:          { bg: 'rgba(100,116,139,0.12)', border: 'rgba(100,116,139,0.5)', text: '#94A3B8' },
  FAILED:           { bg: 'rgba(239,68,68,0.12)', border: 'rgba(239,68,68,0.5)',  text: '#EF4444' },
  NO_BROKER_RECORD: { bg: 'rgba(100,116,139,0.12)', border: 'rgba(100,116,139,0.5)', text: '#94A3B8' },
};

/* ── Missed trade reason labels ── */
const REASON_MAP: Record<string, string> = {
  row_at_target: 'Already at target',
  live_price_at_target: 'Already at target',
  progress_signal_failing: 'Signal failing',
  resistance_too_close: 'Resistance too close',
  support_too_close: 'Support too close',
  qqq_below_st_blocks_call: 'QQQ weak, no calls',
  qqq_above_st_blocks_put: 'QQQ strong, no puts',
  st_1m_against_direction: 'SuperTrend against',
  st_5m_against_direction: 'SuperTrend against',
  signal_too_old: 'Signal too old',
  already_traded_today: 'Already tried today',
  budget: 'Over budget',
};

export function reasonLabel(raw: string): string {
  if (REASON_MAP[raw]) return REASON_MAP[raw];
  return raw.replace(/_/g, ' ');
}

/* ── Status filter helper ── */
export function matchesStatusFilter(order: OptionOrder, filter: StatusFilter): boolean {
  if (filter === 'ALL') return true;
  if (filter === 'OPEN') return order.result === 'OPEN' || order.result === 'WAITING';
  if (filter === 'CLOSED') return order.result === 'WIN' || order.result === 'LOSS' || order.result === 'PARTLY_SOLD';
  if (filter === 'NOT_FILLED') return order.result === 'NOT_FILLED' || order.result === 'EXPIRED' || order.result === 'FAILED' || order.result === 'NO_BROKER_RECORD';
  return true;
}

/* ── Format helpers ── */
export function fmtCT(iso: string): string {
  try {
    return new Date(iso).toLocaleString('en-US', {
      timeZone: 'America/Chicago',
      month: 'short', day: 'numeric',
      hour: 'numeric', minute: '2-digit',
    });
  } catch { return iso; }
}

export function fmtTimeCT(iso: string): string {
  try {
    return new Date(iso).toLocaleTimeString('en-US', {
      timeZone: 'America/Chicago',
      hour: 'numeric', minute: '2-digit',
    });
  } catch { return iso; }
}

export function fmtDate(iso: string): string {
  try {
    return new Date(iso).toLocaleDateString('en-US', {
      timeZone: 'America/New_York',
      month: 'short', day: 'numeric',
    });
  } catch { return iso; }
}

export function fmtDollars(v: number | null): string {
  if (v == null) return '-';
  const sign = v >= 0 ? '+' : '';
  return `${sign}$${v.toFixed(2)}`;
}

export function fmtPct(v: number | null): string {
  if (v == null) return '-';
  const sign = v >= 0 ? '+' : '';
  return `${sign}${v.toFixed(2)}%`;
}
