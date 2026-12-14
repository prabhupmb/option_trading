export const C = {
  pageBg: '#0D1414',
  cardBg: '#131C1C',
  cardBorder: '#1F2A2A',
  cardBorderHover: '#2A3838',
  innerRowBg: '#182222',
  textPrimary: '#E0F0E0',
  textSecondary: '#7A8C8C',
  textMuted: '#4A5959',
  accentGreen: '#22C55E',
  accentYellow: '#FFD700',
  accentRed: '#EF4444',
  buyColor: '#22C55E',
  strongBuyColor: '#16A34A',
  sellColor: '#EF4444',
  strongSellColor: '#DC2626',
  tierAPlus: '#FFD700',
  tierA: '#22C55E',
  tierB: '#6B7280',
  blue: '#3B82F6',
} as const;

// Scan times in CST (HH:MM 24h)
export const SCAN_TIMES_ET: string[] = [
  '08:48', '08:55', '09:00', '09:15', '10:00',
  '11:00', '12:00', '13:00', '14:00',
];

// 10:00 CST = 11:00 ET — no entries taken during this window
export const BLACKOUT_TIMES: Set<string> = new Set(['10:00']);

export const MARKET_OPEN_HOUR_ET = 8;
export const MARKET_OPEN_MIN_ET = 30;
export const MARKET_CLOSE_HOUR_ET = 15;
export const MARKET_CLOSE_MIN_ET = 0;
