import { useState, useEffect, useCallback, useRef } from 'react';
import { supabase } from '../../services/supabase';
import type { EtfForecastLive, EtfAccuracy, EtfForecastHistory, Factor } from './types';

export interface ModelAccuracy {
  graded: number;
  hits: number;
  accuracyPct: number | null; // 0–100, null when graded === 0
  smallSample: boolean;       // true when graded < 10
}

const N8N_BASE_URL = (import.meta.env.VITE_N8N_BASE_URL as string | undefined) ?? '';

function coerceFactor(f: any): Factor {
  return {
    key: f.key,
    label: f.label ?? '',
    signal: Number(f.signal),
    weight: Number(f.weight),
    contrib: Number(f.contrib),
    note: f.note ?? '',
    value: f.value ?? {},
  };
}

function coerceForecast(row: any): EtfForecastLive {
  const factors = typeof row.factors === 'string'
    ? JSON.parse(row.factors)
    : row.factors;
  return {
    id: Number(row.id),
    symbol: row.symbol,
    name: row.name,
    sort_order: Number(row.sort_order),
    base_date: row.base_date,
    target_date: row.target_date,
    model_version: row.model_version ?? '',
    bias: row.bias,
    score: Number(row.score),
    strength: row.strength,
    confidence_pct: row.confidence_pct != null ? Number(row.confidence_pct) : null,
    calibrated: !!row.calibrated,
    calib_samples: row.calib_samples != null ? Number(row.calib_samples) : null,
    low_edge: !!row.low_edge,
    base_close: Number(row.base_close),
    predicted_close: row.predicted_close != null ? Number(row.predicted_close) : null,
    expected_high: row.expected_high != null ? Number(row.expected_high) : null,
    expected_low: row.expected_low != null ? Number(row.expected_low) : null,
    extended_high: row.extended_high != null ? Number(row.extended_high) : null,
    extended_low: row.extended_low != null ? Number(row.extended_low) : null,
    pivot: row.pivot != null ? Number(row.pivot) : null,
    r1: row.r1 != null ? Number(row.r1) : null,
    r2: row.r2 != null ? Number(row.r2) : null,
    s1: row.s1 != null ? Number(row.s1) : null,
    s2: row.s2 != null ? Number(row.s2) : null,
    invalidation: row.invalidation != null ? Number(row.invalidation) : null,
    atr14: row.atr14 != null ? Number(row.atr14) : null,
    rsi14: row.rsi14 != null ? Number(row.rsi14) : null,
    factors: Array.isArray(factors) ? factors.map(coerceFactor) : [],
    summary: row.summary,
    status: row.status,
    actual_close: row.actual_close != null ? Number(row.actual_close) : null,
    actual_high: row.actual_high != null ? Number(row.actual_high) : null,
    actual_low: row.actual_low != null ? Number(row.actual_low) : null,
    actual_return_pct: row.actual_return_pct != null ? Number(row.actual_return_pct) : null,
    result: row.result,
    close_in_range: row.close_in_range != null ? !!row.close_in_range : null,
    live_price: row.live_price != null ? Number(row.live_price) : null,
    live_bar_time_et: row.live_bar_time_et,
    live_change_pct: row.live_change_pct != null ? Number(row.live_change_pct) : null,
    live_range_pos_pct: row.live_range_pos_pct != null ? Number(row.live_range_pos_pct) : null,
    live_status: row.live_status ?? 'NOT_STARTED',
    live_invalidated: !!row.live_invalidated,
    updated_at: row.updated_at,
  };
}

function coerceAccuracy(row: any): EtfAccuracy {
  return {
    symbol: row.symbol,
    n_20: Number(row.n_20),
    dir_n_20: Number(row.dir_n_20),
    dir_hits_20: Number(row.dir_hits_20),
    dir_hit_rate_20: row.dir_hit_rate_20 != null ? Number(row.dir_hit_rate_20) : null,
    range_hit_rate_20: row.range_hit_rate_20 != null ? Number(row.range_hit_rate_20) : null,
    n_all: Number(row.n_all),
    dir_n_all: Number(row.dir_n_all),
    dir_hits_all: Number(row.dir_hits_all),
    dir_hit_rate_all: row.dir_hit_rate_all != null ? Number(row.dir_hit_rate_all) : null,
    strong_hit_rate_all: row.strong_hit_rate_all != null ? Number(row.strong_hit_rate_all) : null,
    range_hit_rate_all: row.range_hit_rate_all != null ? Number(row.range_hit_rate_all) : null,
    mae_close_pct_20: row.mae_close_pct_20 != null ? Number(row.mae_close_pct_20) : null,
  };
}

function coerceHistory(row: any): EtfForecastHistory {
  return {
    base_date: row.base_date,
    target_date: row.target_date,
    bias: row.bias,
    strength: row.strength,
    score: Number(row.score),
    confidence_pct: row.confidence_pct != null ? Number(row.confidence_pct) : null,
    base_close: Number(row.base_close),
    expected_low: row.expected_low != null ? Number(row.expected_low) : null,
    expected_high: row.expected_high != null ? Number(row.expected_high) : null,
    actual_close: row.actual_close != null ? Number(row.actual_close) : null,
    actual_return_pct: row.actual_return_pct != null ? Number(row.actual_return_pct) : null,
    result: row.result,
    close_in_range: row.close_in_range != null ? !!row.close_in_range : null,
    status: row.status,
  };
}

export function useETFForecast(isMarketOpen: boolean) {
  const [forecasts, setForecasts] = useState<EtfForecastLive[]>([]);
  const [accuracy, setAccuracy] = useState<EtfAccuracy[]>([]);
  const [modelAccuracy, setModelAccuracy] = useState<ModelAccuracy>({ graded: 0, hits: 0, accuracyPct: null, smallSample: true });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [runStatus, setRunStatus] = useState<'idle' | 'running' | 'ok' | 'err'>('idle');
  const [runWarnings, setRunWarnings] = useState<string[]>([]);
  const mounted = useRef(true);

  const fetchData = useCallback(async () => {
    try {
      const [fRes, aRes, gRes] = await Promise.all([
        supabase.from('v_etf_forecast_live').select('*').order('sort_order'),
        supabase.from('v_etf_forecast_accuracy').select('*'),
        supabase.from('etf_forecasts')
          .select('result')
          .eq('status', 'GRADED')
          .order('target_date', { ascending: false })
          .order('graded_at', { ascending: false })
          .limit(20),
      ]);
      if (!mounted.current) return;
      if (fRes.error) throw fRes.error;
      if (aRes.error) throw aRes.error;
      setForecasts((fRes.data ?? []).map(coerceForecast));
      setAccuracy((aRes.data ?? []).map(coerceAccuracy));

      // Compute model accuracy from graded rows
      const graded = gRes.data?.length ?? 0;
      const hits = (gRes.data ?? []).filter((r: any) => r.result === 'HIT').length;
      const pct = graded > 0 ? (hits / graded) * 100 : null;
      setModelAccuracy({ graded, hits, accuracyPct: pct, smallSample: graded < 10 });

      setError(null);
    } catch (e: any) {
      if (mounted.current) setError(e.message || 'Failed to fetch data');
    } finally {
      if (mounted.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    mounted.current = true;
    fetchData();
    return () => { mounted.current = false; };
  }, [fetchData]);

  // Poll every 60s when market open + tab visible
  useEffect(() => {
    if (!isMarketOpen) return;
    let interval: ReturnType<typeof setInterval> | null = null;
    const start = () => { interval = setInterval(fetchData, 60_000); };
    const stop = () => { if (interval) { clearInterval(interval); interval = null; } };
    const onVisibility = () => {
      if (document.visibilityState === 'visible') { fetchData(); start(); }
      else stop();
    };
    if (document.visibilityState === 'visible') start();
    document.addEventListener('visibilitychange', onVisibility);
    return () => { stop(); document.removeEventListener('visibilitychange', onVisibility); };
  }, [isMarketOpen, fetchData]);

  // Refetch on window focus
  useEffect(() => {
    const onFocus = () => fetchData();
    window.addEventListener('focus', onFocus);
    return () => window.removeEventListener('focus', onFocus);
  }, [fetchData]);

  const runNow = useCallback(async () => {
    if (runStatus === 'running' || !N8N_BASE_URL) return;
    setRunStatus('running');
    setRunWarnings([]);
    try {
      const res = await fetch(`${N8N_BASE_URL}/webhook/etf-forecast-run`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      setRunStatus('ok');
      if (data.warnings?.length) setRunWarnings(data.warnings);
      await fetchData();
    } catch {
      setRunStatus('err');
    } finally {
      setTimeout(() => setRunStatus('idle'), 4000);
    }
  }, [runStatus, fetchData]);

  const fetchHistory = useCallback(async (symbol: string): Promise<EtfForecastHistory[]> => {
    const { data, error: err } = await supabase
      .from('etf_forecasts')
      .select('base_date,target_date,bias,strength,score,confidence_pct,base_close,expected_low,expected_high,actual_close,actual_return_pct,result,close_in_range,status')
      .eq('symbol', symbol)
      .order('target_date', { ascending: false })
      .limit(30);
    if (err) throw err;
    return (data ?? []).map(coerceHistory);
  }, []);

  const accuracyAll = accuracy.find(a => a.symbol === 'ALL') ?? null;

  return {
    forecasts, accuracy, accuracyAll, modelAccuracy, loading, error,
    refetch: fetchData, runNow, runStatus, runWarnings, setRunWarnings, fetchHistory,
  };
}
