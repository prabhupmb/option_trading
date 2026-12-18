import { useCallback, useEffect, useRef, useState } from 'react';
import { supabase } from '../../services/supabase';

/* ── Types ───────────────────────────────────────────────── */
export type AutoTradeRange = 'today' | '5d' | '30d' | 'all';
export type AutoTradeMode = 'simulated' | 'live';

export interface Performance {
  user_id: string; user_name: string; dry_run: boolean;
  closed_trades: number; wins: number; losses: number; win_rate_pct: number;
  total_pnl: number; expectancy_r: number; avg_win_r: number; avg_loss_r: number;
  profit_factor: number | null; pnl_today: number | null;
  tp_exits: number; sl_exits: number; eod_exits: number;
  last_exit_at: string | null;
}

export interface Trade {
  id: string; user_id: string; user_name: string;
  created_at: string; trade_date_et: string;
  symbol: string; trade_side: 'LONG' | 'SHORT';
  signal_tier: string; gate_score: number; regime: string;
  quantity: number; planned_entry: number;
  bracket_sl: number; bracket_tp: number;
  risk_unit_r: number; actual_risk_dollars: number;
  reward_risk_r: number; tp_source: string;
  filled_avg_price: number | null; filled_at: string | null;
  exit_price: number | null; exited_at: string | null;
  status: null | 'OPEN' | 'WIN' | 'LOSS' | 'MANUAL_CLOSE';
  close_reason: null | 'TP' | 'SL' | 'EOD_FLATTEN' | 'UNFILLED' | 'CANCELED' | 'MANUAL';
  pnl_dollars: number | null; pnl_pct: number | null; r_multiple: number | null;
  order_status: string; order_type: string; error_message: string | null;
  dry_run: boolean; broker_mode: 'paper' | 'live' | null;
  run_id: string; hold_minutes: number | null;
}

export interface Decision {
  id: string; run_id: string; user_id: string;
  symbol: string; trade_side: string; signal_id: number;
  tier: string; gate_score: number;
  decision: 'PLACED' | 'DRY_RUN' | 'SKIPPED' | 'REJECTED_RR' | 'ORDER_FAILED';
  skip_reason: string | null;
  regime: string; regime_summary: string; global_rank: number;
  claude_confidence: number | null; claude_reasoning: string | null;
  adx_value: number; rs_vs_spy: number; vol_ratio: number;
  st5m_value: number; st15m_value: number; st1h_value: number; atr15m: number;
  signal_age_min: number; entry_price: number;
  risk_unit_r: number; r_method: string;
  bracket_sl: number; sl_dist_pct: number;
  bracket_tp: number; tp_source: string; reward_risk: number;
  fib_target: number; fib_dist_pct: number;
  feasible_move: number; feasible_move_pct: number;
  mins_left_in_session: number;
  quantity: number; total_cost: number;
  risk_dollars_target: number; actual_risk_dollars: number;
  qty_by_risk: number; qty_by_affordability: number; sized_by: string;
  order_id: string; order_status: string; order_type: string;
  dry_run: boolean; decided_at: string;
}

export interface FilteredSkip {
  id: string; user_id: string | null; symbol: string;
  option_type: string; tier: string | null;
  skip_reason: string; detail: string; created_at: string;
}

export interface AutoTradeSettings {
  user_id: string; enabled: boolean; broker: string;
  budget: number; max_daily: number;
  min_tier: string | null; min_gate_score: number | null;
  trade_side: string[]; use_limit: boolean;
  bid_discount: number; min_adx: number; updated_at: string;
}

/* ── Helpers ──────────────────────────────────────────────── */
function getETDateStr(daysAgo = 0): string {
  const d = new Date();
  d.setDate(d.getDate() - daysAgo);
  return d.toLocaleDateString('en-CA', { timeZone: 'America/New_York' });
}

function getETMidnightISO(daysAgo = 0): string {
  const dateStr = getETDateStr(daysAgo);
  const parts = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', timeZoneName: 'short' }).formatToParts(new Date());
  const tz = parts.find(p => p.type === 'timeZoneName')?.value;
  const utcH = tz === 'EDT' ? '04' : '05';
  return `${dateStr}T${utcH}:00:00.000Z`;
}

function isMarketHoursET(): boolean {
  const now = new Date();
  const h = parseInt(now.toLocaleString('en-US', { timeZone: 'America/New_York', hour: 'numeric', hour12: false }));
  const m = parseInt(now.toLocaleString('en-US', { timeZone: 'America/New_York', minute: 'numeric' }));
  const mins = h * 60 + m;
  return mins >= 570 && mins <= 975; // 09:30–16:15
}

/* ── Hook ─────────────────────────────────────────────────── */
export function useStockDayAutoTrades(range: AutoTradeRange, mode: AutoTradeMode, userId?: string) {
  const [performance, setPerformance] = useState<Performance[]>([]);
  const [trades, setTrades] = useState<Trade[]>([]);
  const [decisions, setDecisions] = useState<Decision[]>([]);
  const [filtered, setFiltered] = useState<FilteredSkip[]>([]);
  const [settings, setSettings] = useState<AutoTradeSettings[]>([]);
  const [isAdmin, setIsAdmin] = useState(false);
  const [hasLiveData, setHasLiveData] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const alive = useRef(true);

  useEffect(() => {
    alive.current = true;
    supabase.rpc('is_admin').then(({ data }) => { if (alive.current) setIsAdmin(data === true); });
    return () => { alive.current = false; };
  }, []);

  const fetchAll = useCallback(async () => {
    setLoading(true);
    setError(null);
    const dryRun = mode === 'simulated';
    const days = range === 'today' ? 0 : range === '5d' ? 5 : range === '30d' ? 30 : -1;
    const dateStr = days >= 0 ? getETDateStr(days) : null;
    const isoStr = days >= 0 ? getETMidnightISO(days) : null;

    try {
      let qP = supabase.from('stock_day_user_performance').select('*').eq('dry_run', dryRun);
      if (userId) qP = qP.eq('user_id', userId);

      let qT = supabase.from('stock_day_trade_journal').select('*').eq('dry_run', dryRun).order('created_at', { ascending: false }).limit(500);
      if (userId) qT = qT.eq('user_id', userId);
      if (dateStr) qT = qT.gte('trade_date_et', dateStr);

      let qD = supabase.from('stock_day_trade_decisions').select('*').eq('dry_run', dryRun).order('decided_at', { ascending: false }).limit(1000);
      if (userId) qD = qD.eq('user_id', userId);
      if (isoStr) qD = qD.gte('decided_at', isoStr);

      let qS = supabase.from('auto_trade_skips').select('*').like('detail', '[stock_gate_day_v2]%').order('created_at', { ascending: false }).limit(1000);
      if (isoStr) qS = qS.gte('created_at', isoStr);

      let qSet = supabase.from('stock_day_auto_trade_settings').select('*');
      if (userId) qSet = qSet.eq('user_id', userId);

      const qLive = supabase.from('stock_day_trade_journal').select('id', { count: 'exact', head: true }).eq('dry_run', false);

      const [rP, rT, rD, rS, rSet, rLive] = await Promise.all([qP, qT, qD, qS, qSet, qLive]);
      if (!alive.current) return;

      const err = rP.error || rT.error || rD.error || rS.error || rSet.error;
      if (err) { setError(err.message); setLoading(false); return; }

      setPerformance((rP.data || []) as Performance[]);
      setTrades((rT.data || []) as Trade[]);
      setDecisions((rD.data || []) as Decision[]);
      setFiltered((rS.data || []) as FilteredSkip[]);
      setSettings((rSet.data || []) as AutoTradeSettings[]);
      setHasLiveData((rLive.count || 0) > 0);
    } catch (e: any) {
      if (alive.current) setError(e.message || 'Failed to load');
    } finally {
      if (alive.current) setLoading(false);
    }
  }, [range, mode, userId]);

  useEffect(() => {
    fetchAll();
    let iv: ReturnType<typeof setInterval> | null = null;
    const start = () => { if (iv) clearInterval(iv); if (isMarketHoursET()) iv = setInterval(fetchAll, 60_000); };
    const onFocus = () => { if (!isMarketHoursET()) fetchAll(); start(); };
    start();
    window.addEventListener('focus', onFocus);
    return () => { if (iv) clearInterval(iv); window.removeEventListener('focus', onFocus); };
  }, [fetchAll]);

  return { performance, trades, decisions, filtered, settings, isAdmin, hasLiveData, loading, error, refetch: fetchAll };
}
