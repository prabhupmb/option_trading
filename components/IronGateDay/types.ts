export interface IronGateDayPosition {
  id: string;
  symbol: string;
  action: 'BUY' | 'SELL';
  signal_type: string;
  tier: 'A+' | 'A' | 'B';
  gate_score: number;
  signal: string;
  trading_recommendation: string;
  entry_price: number;
  target_1: number;
  target_2: number;
  stop_loss: number;
  current_price: number | null;
  risk_reward_ratio: number;
  adx_value: number;
  plus_di: number;
  minus_di: number;
  vwap_value: number;
  vwap_position: 'ABOVE' | 'BELOW' | 'UNKNOWN';
  vwap_crossed: boolean;
  vwap_cross_dir: 'UP' | 'DOWN' | 'NONE' | null;
  supertrend_5m: 'BULLISH' | 'BEARISH';
  supertrend_15m: 'BULLISH' | 'BEARISH';
  supertrend_1h: 'BULLISH' | 'BEARISH';
  g1_st_1h: boolean;
  g2_st_15m: boolean;
  g3_st_5m: boolean;
  g4_vwap: boolean;
  g5_adx: boolean;
  g6_volume: boolean;
  volume_ratio: number | null;
  pnl_pct: number;
  pnl_dollars: number;
  progress_pct: number;
  high_water_mark: number;
  low_water_mark: number;
  check_count: number;
  status: 'OPEN';
  source: string;
  version: string;
  opened_at: string;
  last_checked_at: string | null;
  target_method: string | null;
  stop_risk_pct: number | null;
  minutes_left_at_lock: number | null;
}

export interface IronGateDayHistory {
  id: string;
  position_id: string;
  symbol: string;
  action: 'BUY' | 'SELL';
  tier: 'A+' | 'A' | 'B';
  gate_score: number;
  entry_price: number;
  exit_price: number;
  target_1: number;
  target_2: number;
  stop_loss: number;
  exit_reason: 'TARGET_HIT' | 'STOP_LOSS' | 'EOD' | 'ST_1H_FLIP' | 'STALE_8H';
  result: 'WIN' | 'LOSS' | 'BREAKEVEN';
  pnl_pct: number;
  pnl_dollars: number;
  duration_minutes: number;
  check_count: number;
  high_water_mark: number;
  low_water_mark: number;
  final_progress: number;
  adx_value: number;
  vwap_value: number;
  volume_ratio: number;
  source: string;
  version: string;
  opened_at: string;
  closed_at: string;
  target_method: string | null;
  stop_risk_pct: number | null;
  minutes_left_at_lock: number | null;
}

export type SignalFilter = 'ALL' | 'STRONG_BUY' | 'BUY' | 'STRONG_SELL' | 'SELL';
export type ActiveTab = 'positions' | 'history' | 'claude-picks' | 'auto-trades';
export type ConnectionStatus = 'connected' | 'idle' | 'disconnected';

export interface Toast {
  id: string;
  message: string;
  type: 'win' | 'loss' | 'new' | 'info';
}
