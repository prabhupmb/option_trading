export type Bias = 'BULLISH' | 'BEARISH' | 'NEUTRAL';
export type Strength = 'WEAK' | 'MODERATE' | 'STRONG';
export type ForecastStatus = 'PENDING' | 'GRADED' | 'VOID';
export type ForecastResult = 'HIT' | 'MISS' | null;
export type LiveStatus = 'NOT_STARTED' | 'ON_TRACK' | 'OFF_TRACK';

export interface Factor {
  key: 'trend' | 'supertrend' | 'rsi' | 'macd' | 'candle' | 'rel_strength' | 'regime';
  label: string;
  signal: number;
  weight: number;
  contrib: number;
  note: string;
  value: Record<string, number | string | boolean>;
}

export interface EtfForecastLive {
  id: number;
  symbol: string;
  name: string | null;
  sort_order: number;
  base_date: string;
  target_date: string;
  model_version: string;
  bias: Bias;
  score: number;
  strength: Strength;
  confidence_pct: number | null;
  calibrated: boolean;
  calib_samples: number | null;
  low_edge: boolean;
  base_close: number;
  predicted_close: number | null;
  expected_high: number | null;
  expected_low: number | null;
  extended_high: number | null;
  extended_low: number | null;
  pivot: number | null;
  r1: number | null;
  r2: number | null;
  s1: number | null;
  s2: number | null;
  invalidation: number | null;
  atr14: number | null;
  rsi14: number | null;
  factors: Factor[];
  summary: string | null;
  status: ForecastStatus;
  actual_close: number | null;
  actual_high: number | null;
  actual_low: number | null;
  actual_return_pct: number | null;
  result: ForecastResult;
  close_in_range: boolean | null;
  live_price: number | null;
  live_bar_time_et: string | null;
  live_change_pct: number | null;
  live_range_pos_pct: number | null;
  live_status: LiveStatus;
  live_invalidated: boolean;
  updated_at: string;
}

export interface EtfAccuracy {
  symbol: string;
  n_20: number;
  dir_n_20: number;
  dir_hits_20: number;
  dir_hit_rate_20: number | null;
  range_hit_rate_20: number | null;
  n_all: number;
  dir_n_all: number;
  dir_hits_all: number;
  dir_hit_rate_all: number | null;
  strong_hit_rate_all: number | null;
  range_hit_rate_all: number | null;
  mae_close_pct_20: number | null;
}

export interface EtfForecastHistory {
  base_date: string;
  target_date: string;
  bias: Bias;
  strength: Strength;
  score: number;
  confidence_pct: number | null;
  base_close: number;
  expected_low: number | null;
  expected_high: number | null;
  actual_close: number | null;
  actual_return_pct: number | null;
  result: ForecastResult;
  close_in_range: boolean | null;
  status: ForecastStatus;
}
