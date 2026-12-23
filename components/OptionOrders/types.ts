/* ── Option Orders & Missed — shared types ── */

export interface OptionOrder {
  id: string;
  kind: 'AUTO' | 'MANUAL';
  system: string;
  placed_at: string;
  symbol: string;
  option_type: string;
  tier: string | null;
  contract: string | null;
  strike: number | null;
  expiry: string | null;
  quantity: number | null;
  limit_price: number | null;
  take_profit: number | null;
  stop_loss: number | null;
  broker: string | null;
  broker_order_id: string | null;
  broker_status: string | null;
  filled_at: string | null;
  fill_price: number | null;
  sold_qty: number | null;
  exit_price: number | null;
  exit_at: string | null;
  exit_reason: 'stop_loss' | 'take_profit' | 'sold' | null;
  pnl_dollars: number | null;
  pnl_pct: number | null;
  result: OrderResult;
  error_message: string | null;
}

export type OrderResult =
  | 'WIN' | 'LOSS' | 'OPEN' | 'PARTLY_SOLD' | 'WAITING'
  | 'NOT_FILLED' | 'EXPIRED' | 'FAILED' | 'NO_BROKER_RECORD';

export interface MissedTrade {
  trade_date: string;
  system: string;
  symbol: string;
  option_type: string;
  skip_reason: string;
  times: number;
  first_at: string;
  last_at: string;
  last_detail: string | null;
}

export type KindFilter = 'ALL' | 'AUTO' | 'MANUAL';
export type StatusFilter = 'ALL' | 'OPEN' | 'CLOSED' | 'NOT_FILLED';
export type DaysOption = 1 | 5 | 30 | null;
export type MissedDaysOption = 1 | 5 | 30 | 90;

/** Styling variant to match the host screen */
export type StyleVariant = 'ig-day' | 'ig-mr' | 'tailwind';
