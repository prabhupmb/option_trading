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
  accentAmber: '#F59E0B',
  blue: '#3B82F6',
  neutral: '#6B7280',
} as const;

export const fmtPrice = (v: number | null): string =>
  v == null ? '\u2014' : `$${v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export const fmtPct = (v: number | null, sign = true): string =>
  v == null ? '\u2014' : `${sign && v >= 0 ? '+' : ''}${v.toFixed(2)}%`;

export const fmtDate = (d: string): string => {
  const [y, m, day] = d.split('-').map(Number);
  const date = new Date(y, m - 1, day);
  return date.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
};
