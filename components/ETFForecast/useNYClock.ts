import { useEffect, useState } from 'react';

export interface NYClockResult {
  formatted: string;
  hour: number;
  minute: number;
  second: number;
  minuteOfDay: number;
  isMarketOpen: boolean;
  isWeekend: boolean;
  etDate: string;
  dayOfWeek: number;
}

export function useNYClock(): NYClockResult {
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(id);
  }, []);

  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/New_York',
    hour: 'numeric',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    weekday: 'short',
  }).formatToParts(now);

  const get = (type: string) => parts.find(p => p.type === type)?.value ?? '';

  const hour = Number(get('hour')) % 24;
  const minute = Number(get('minute'));
  const second = Number(get('second'));
  const year = get('year');
  const month = get('month');
  const day = get('day');
  const weekday = get('weekday');

  const minuteOfDay = hour * 60 + minute;
  const dayOfWeek = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(weekday);
  const isWeekend = dayOfWeek === 0 || dayOfWeek === 6;

  const marketOpenMin = 9 * 60 + 30;
  const marketCloseMin = 16 * 60;
  const isMarketOpen = !isWeekend && minuteOfDay >= marketOpenMin && minuteOfDay < marketCloseMin;

  const isPM = hour >= 12;
  const displayHour = hour % 12 === 0 ? 12 : hour % 12;
  const pad = (n: number) => String(n).padStart(2, '0');
  const formatted = `${pad(displayHour)}:${pad(minute)}:${pad(second)} ${isPM ? 'PM' : 'AM'}`;

  const etDate = `${year}-${month}-${day}`;

  return { formatted, hour, minute, second, minuteOfDay, isMarketOpen, isWeekend, etDate, dayOfWeek };
}
