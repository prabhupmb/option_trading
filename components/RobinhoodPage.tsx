import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { useAuth } from '../services/useAuth';
import { supabase } from '../services/supabase';
import { formatCurrency } from '../utils/tradeUtils';

// ─── Types ──────────────────────────────────────────────────────

interface RhAccountSummary {
  account_number: string; user_id: string; nickname: string | null;
  brokerage_type: string; is_agentic: boolean; is_default: boolean;
  stock_positions: number; option_positions: number;
  market_value: number; cost_basis: number; unrealized_pnl: number; day_pnl: number;
  positions_synced_at: string | null;
}

interface RhPosition {
  position_key: string; user_id: string; account_number: string;
  asset_class: 'EQUITY' | 'OPTION'; symbol: string;
  option_id: string | null; option_type: 'call' | 'put' | null; strike: number | null;
  expiration: string | null; days_to_expiry: number | null;
  direction: 'LONG' | 'SHORT'; quantity: number; multiplier: number;
  avg_price: number | null; last_price: number | null; prev_close: number | null;
  cost_basis: number | null; market_value: number | null;
  unrealized_pnl: number | null; unrealized_pnl_pct: number | null; day_pnl: number | null;
  delta: number | null; implied_volatility: number | null;
  quote_time: string | null; opened_at: string | null; synced_at: string;
  next_label: 'TREND UP' | 'MIXED' | 'TREND DOWN' | 'DIP SETUP' | 'AT EXIT' | 'NO DATA' | null;
  next_note: string | null;
  decide_price: number | null;
  trend_symbol: string | null;
  exit_price: number | null;
  label_updated_at: string | null;
}

interface RhOrderLeg {
  option_id: string; side: 'buy' | 'sell'; position_effect: 'open' | 'close';
  ratio_quantity: number; expiration_date: string; strike_price: number;
  option_type: 'call' | 'put';
}

interface RhOrder {
  order_id: string; user_id: string; account_number: string;
  asset_class: 'EQUITY' | 'OPTION'; symbol: string;
  side: string; order_type: string; trigger: string;
  state: string; quantity: number | null; filled_quantity: number | null;
  limit_price: number | null; stop_price: number | null; avg_fill_price: number | null;
  premium: number | null; fees: number | null;
  strategy: string | null; position_effect: string | null;
  legs: RhOrderLeg[] | null;
  market_hours: string; placed_agent: string | null; agent_initiated: boolean | null;
  created_at: string; updated_at: string | null; synced_at: string;
}

interface RhSyncLog {
  id: number; started_at: string; finished_at: string | null;
  status: 'RUNNING' | 'OK' | 'ERROR'; accounts: number | null;
  orders_upserted: number | null; positions: number | null; error: string | null;
}

// ─── Helpers ────────────────────────────────────────────────────

const dash = (v: number | null | undefined) => (v === null || v === undefined ? '—' : undefined);

const fmtCur = (v: number | null | undefined) => {
  const d = dash(v);
  if (d) return d;
  return formatCurrency(v);
};

const fmtPct = (v: number | null | undefined) => {
  const d = dash(v);
  if (d) return d;
  return `${v! >= 0 ? '+' : ''}${v!.toFixed(2)}%`;
};

const fmtIV = (v: number | null | undefined) => {
  const d = dash(v);
  if (d) return d;
  return `${(v! * 100).toFixed(1)}%`;
};

const pnlColor = (v: number | null | undefined) =>
  v === null || v === undefined ? 'text-slate-500' : v >= 0 ? 'text-green-400' : 'text-red-400';

const formatET = (dateStr: string) =>
  new Date(dateStr).toLocaleString('en-US', {
    timeZone: 'America/New_York',
    month: 'short', day: 'numeric',
    hour: 'numeric', minute: '2-digit', hour12: true,
  });

const formatETShort = (dateStr: string) =>
  new Date(dateStr).toLocaleString('en-US', {
    timeZone: 'America/New_York',
    hour: 'numeric', minute: '2-digit', hour12: true,
  });

const last4 = (acct: string) => acct.slice(-4);

const accountLabel = (a: RhAccountSummary) =>
  a.nickname || `Individual ••${last4(a.account_number)}`;

const contractLabel = (p: RhPosition) => {
  if (p.asset_class !== 'OPTION') return p.symbol;
  const type = p.option_type === 'call' ? 'C' : 'P';
  const strike = p.strike?.toFixed(0) ?? '?';
  return `${p.symbol} ${strike}${type} ${p.expiration ?? ''}`;
};

const orderContract = (o: RhOrder) => {
  if (o.asset_class !== 'OPTION' || !o.legs?.length) return o.symbol;
  if (o.strategy) {
    const stratLabel = o.strategy.replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase());
    return `${o.symbol} · ${stratLabel}`;
  }
  const l = o.legs[0];
  const type = l.option_type === 'call' ? 'C' : 'P';
  return `${o.symbol} ${l.strike_price}${type} ${l.expiration_date}`;
};

const sessionLabel = (mh: string) => {
  if (mh === 'extended_hours') return 'Extended';
  if (mh === 'all_day_hours') return '24h';
  return 'Regular';
};

const stateColor = (s: string) => {
  if (s === 'filled') return 'bg-green-500/15 text-green-400 border-green-500/30';
  if (s === 'confirmed' || s === 'queued') return 'bg-blue-500/15 text-blue-400 border-blue-500/30';
  if (s === 'partially_filled') return 'bg-amber-500/15 text-amber-400 border-amber-500/30';
  if (s === 'cancelled') return 'bg-slate-500/15 text-slate-400 border-slate-500/30';
  if (s === 'rejected' || s === 'failed') return 'bg-red-500/15 text-red-400 border-red-500/30';
  return 'bg-slate-500/15 text-slate-400 border-slate-500/30';
};

const nextLabelColor = (label: string | null) => {
  switch (label) {
    case 'TREND UP': return 'bg-green-500/15 text-green-400 border-green-500/30';
    case 'MIXED': return 'bg-amber-500/15 text-amber-400 border-amber-500/30';
    case 'TREND DOWN': return 'bg-red-500/15 text-red-400 border-red-500/30';
    case 'DIP SETUP': return 'bg-blue-500/15 text-blue-400 border-blue-500/30';
    case 'AT EXIT': return 'bg-red-500 text-white border-red-600';
    case 'NO DATA': return 'bg-slate-500/15 text-slate-400 border-slate-500/30';
    default: return '';
  }
};

const OPEN_STATES = ['confirmed', 'queued', 'unconfirmed', 'partially_filled'];
const DEFAULT_STATES = ['filled', ...OPEN_STATES];

// ─── Sortable Table Header ─────────────────────────────────────

const SortHeader: React.FC<{
  label: string; field: string; current: string; dir: 'asc' | 'desc';
  onSort: (field: string) => void; className?: string;
}> = ({ label, field, current, dir, onSort, className }) => (
  <th
    className={`text-left text-[10px] font-bold uppercase tracking-widest text-slate-500 px-3 py-2 cursor-pointer hover:text-slate-300 select-none ${className ?? ''}`}
    onClick={() => onSort(field)}
  >
    <span className="flex items-center gap-1">
      {label}
      {current === field && (
        <span className="material-symbols-outlined text-[10px]">
          {dir === 'asc' ? 'arrow_upward' : 'arrow_downward'}
        </span>
      )}
    </span>
  </th>
);

// ─── Main Component ─────────────────────────────────────────────

const RobinhoodPage: React.FC = () => {
  const { dbUserId } = useAuth();

  // ── Data state ──
  const [accounts, setAccounts] = useState<RhAccountSummary[]>([]);
  const [positions, setPositions] = useState<RhPosition[]>([]);
  const [orders, setOrders] = useState<RhOrder[]>([]);
  const [syncLog, setSyncLog] = useState<RhSyncLog | null>(null);

  const [loadingAccounts, setLoadingAccounts] = useState(true);
  const [loadingPositions, setLoadingPositions] = useState(true);
  const [loadingOrders, setLoadingOrders] = useState(true);

  // ── UI state ──
  const [selectedAccount, setSelectedAccount] = useState<string>('all');
  const [mainTab, setMainTab] = useState<'positions' | 'orders'>('positions');
  const [posTab, setPosTab] = useState<'stocks' | 'options'>('stocks');
  const [posSearch, setPosSearch] = useState('');
  const [posSort, setPosSort] = useState('symbol');
  const [posSortDir, setPosSortDir] = useState<'asc' | 'desc'>('asc');
  const [orderSort, setOrderSort] = useState('created_at');
  const [orderSortDir, setOrderSortDir] = useState<'asc' | 'desc'>('desc');
  const [orderPage, setOrderPage] = useState(0);
  const [orderHasMore, setOrderHasMore] = useState(true);
  const [orderSymSearch, setOrderSymSearch] = useState('');
  const [orderAssetFilter, setOrderAssetFilter] = useState<'ALL' | 'EQUITY' | 'OPTION'>('ALL');
  const [orderStateFilter, setOrderStateFilter] = useState<string[]>(DEFAULT_STATES);
  const [orderDateFrom, setOrderDateFrom] = useState(() => {
    const d = new Date(); d.setDate(d.getDate() - 7);
    return d.toISOString().slice(0, 10);
  });
  const [orderDateTo, setOrderDateTo] = useState(() => new Date().toISOString().slice(0, 10));
  const [expandedOrders, setExpandedOrders] = useState<Set<string>>(new Set());
  const [flashKeys, setFlashKeys] = useState<Set<string>>(new Set());
  const prevPricesRef = useRef<Map<string, number>>(new Map());

  const PAGE_SIZE = 50;

  // ── Fetch accounts ──
  useEffect(() => {
    if (!dbUserId) return;
    setLoadingAccounts(true);
    supabase
      .from('rh_account_summary')
      .select('*')
      .eq('user_id', dbUserId)
      .then(({ data }) => {
        setAccounts(data ?? []);
        setLoadingAccounts(false);
      });
  }, [dbUserId]);

  // ── Fetch sync log ──
  useEffect(() => {
    if (!dbUserId) return;
    const fetchSync = () => {
      supabase
        .from('rh_sync_log')
        .select('*')
        .order('started_at', { ascending: false })
        .limit(1)
        .then(({ data }) => setSyncLog(data?.[0] ?? null));
    };
    fetchSync();
    const ch = supabase
      .channel('rh-sync-log')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'rh_sync_log' }, () => fetchSync())
      .subscribe();
    return () => { supabase.removeChannel(ch); };
  }, [dbUserId]);

  // ── Fetch positions ──
  useEffect(() => {
    if (!dbUserId) return;
    setLoadingPositions(true);
    supabase
      .from('rh_positions')
      .select('*')
      .eq('user_id', dbUserId)
      .then(({ data }) => {
        const pos = data ?? [];
        setPositions(pos);
        // Seed price map
        const map = new Map<string, number>();
        pos.forEach(p => { if (p.last_price !== null) map.set(p.position_key, p.last_price); });
        prevPricesRef.current = map;
        setLoadingPositions(false);
      });

    // Realtime
    const ch = supabase
      .channel('rh-positions-rt')
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'rh_positions', filter: `user_id=eq.${dbUserId}` },
        (payload) => {
          const row = payload.new as RhPosition;
          setPositions(prev => [...prev.filter(p => p.position_key !== row.position_key), row]);
          triggerFlash(row);
        },
      )
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'rh_positions', filter: `user_id=eq.${dbUserId}` },
        (payload) => {
          const row = payload.new as RhPosition;
          setPositions(prev => prev.map(p => p.position_key === row.position_key ? row : p));
          triggerFlash(row);
        },
      )
      .on(
        'postgres_changes',
        { event: 'DELETE', schema: 'public', table: 'rh_positions', filter: `user_id=eq.${dbUserId}` },
        (payload) => {
          const old = payload.old as { position_key: string };
          setPositions(prev => prev.filter(p => p.position_key !== old.position_key));
        },
      )
      .subscribe();

    return () => { supabase.removeChannel(ch); };
  }, [dbUserId]);

  const triggerFlash = useCallback((row: RhPosition) => {
    const prev = prevPricesRef.current.get(row.position_key);
    if (row.last_price !== null) prevPricesRef.current.set(row.position_key, row.last_price);
    if (prev !== undefined && row.last_price !== null && prev !== row.last_price) {
      setFlashKeys(s => new Set(s).add(row.position_key));
      setTimeout(() => setFlashKeys(s => { const n = new Set(s); n.delete(row.position_key); return n; }), 1200);
    }
  }, []);

  // ── Fetch orders ──
  const fetchOrders = useCallback(async (page: number, append = false) => {
    if (!dbUserId) return;
    if (!append) setLoadingOrders(true);
    const from = page * PAGE_SIZE;
    const to = from + PAGE_SIZE - 1;

    let q = supabase
      .from('rh_orders')
      .select('*')
      .eq('user_id', dbUserId)
      .gte('created_at', `${orderDateFrom}T00:00:00`)
      .lte('created_at', `${orderDateTo}T23:59:59`)
      .order('created_at', { ascending: false })
      .range(from, to);

    if (selectedAccount !== 'all') q = q.eq('account_number', selectedAccount);
    if (orderAssetFilter !== 'ALL') q = q.eq('asset_class', orderAssetFilter);
    if (orderStateFilter.length > 0 && orderStateFilter.length < 8) q = q.in('state', orderStateFilter);

    const { data } = await q;
    const rows = data ?? [];
    setOrders(prev => append ? [...prev, ...rows] : rows);
    setOrderHasMore(rows.length === PAGE_SIZE);
    setLoadingOrders(false);
  }, [dbUserId, selectedAccount, orderDateFrom, orderDateTo, orderAssetFilter, orderStateFilter]);

  useEffect(() => {
    setOrderPage(0);
    fetchOrders(0);
  }, [fetchOrders]);

  // Realtime for orders
  useEffect(() => {
    if (!dbUserId) return;
    const ch = supabase
      .channel('rh-orders-rt')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'rh_orders', filter: `user_id=eq.${dbUserId}` },
        (payload) => {
          if (payload.eventType === 'INSERT') {
            const row = payload.new as RhOrder;
            setOrders(prev => [row, ...prev]);
          } else if (payload.eventType === 'UPDATE') {
            const row = payload.new as RhOrder;
            setOrders(prev => prev.map(o => o.order_id === row.order_id ? row : o));
          }
        },
      )
      .subscribe();
    return () => { supabase.removeChannel(ch); };
  }, [dbUserId]);

  // ── Derived data ──
  const filteredAccounts = selectedAccount === 'all' ? accounts : accounts.filter(a => a.account_number === selectedAccount);

  const summary = useMemo(() => {
    const accts = filteredAccounts;
    return {
      marketValue: accts.reduce((s, a) => s + a.market_value, 0),
      costBasis: accts.reduce((s, a) => s + a.cost_basis, 0),
      unrealizedPnl: accts.reduce((s, a) => s + a.unrealized_pnl, 0),
      dayPnl: accts.reduce((s, a) => s + a.day_pnl, 0),
      stockPositions: accts.reduce((s, a) => s + a.stock_positions, 0),
      optionPositions: accts.reduce((s, a) => s + a.option_positions, 0),
    };
  }, [filteredAccounts]);

  const unrealizedPct = summary.costBasis > 0 ? (summary.unrealizedPnl / summary.costBasis) * 100 : 0;

  // Filter positions by account + asset class + search
  const filteredPositions = useMemo(() => {
    let pos = positions;
    if (selectedAccount !== 'all') pos = pos.filter(p => p.account_number === selectedAccount);
    pos = pos.filter(p => posTab === 'stocks' ? p.asset_class === 'EQUITY' : p.asset_class === 'OPTION');
    if (posSearch.trim()) {
      const q = posSearch.trim().toUpperCase();
      pos = pos.filter(p => p.symbol.toUpperCase().includes(q));
    }
    // Sort
    pos = [...pos].sort((a, b) => {
      let cmp = 0;
      const field = posSort;
      const av = (a as any)[field];
      const bv = (b as any)[field];
      if (av == null && bv == null) cmp = 0;
      else if (av == null) cmp = 1;
      else if (bv == null) cmp = -1;
      else if (typeof av === 'string' && typeof bv === 'string') cmp = av.localeCompare(bv);
      else cmp = (av ?? 0) - (bv ?? 0);
      return posSortDir === 'asc' ? cmp : -cmp;
    });
    return pos;
  }, [positions, selectedAccount, posTab, posSearch, posSort, posSortDir]);

  // Filter orders by symbol search
  const filteredOrders = useMemo(() => {
    let ord = orders;
    if (orderSymSearch.trim()) {
      const q = orderSymSearch.trim().toUpperCase();
      ord = ord.filter(o => o.symbol.toUpperCase().includes(q));
    }
    // Sort
    if (orderSort !== 'created_at' || orderSortDir !== 'desc') {
      ord = [...ord].sort((a, b) => {
        let cmp = 0;
        const av = (a as any)[orderSort];
        const bv = (b as any)[orderSort];
        if (typeof av === 'string' && typeof bv === 'string') cmp = av.localeCompare(bv);
        else cmp = (av ?? 0) - (bv ?? 0);
        return orderSortDir === 'asc' ? cmp : -cmp;
      });
    }
    return ord;
  }, [orders, orderSymSearch, orderSort, orderSortDir]);

  const handlePosSort = (field: string) => {
    if (posSort === field) setPosSortDir(d => d === 'asc' ? 'desc' : 'asc');
    else { setPosSort(field); setPosSortDir('asc'); }
  };

  const handleOrderSort = (field: string) => {
    if (orderSort === field) setOrderSortDir(d => d === 'asc' ? 'desc' : 'asc');
    else { setOrderSort(field); setOrderSortDir('desc'); }
  };

  const toggleOrderExpand = (id: string) => {
    setExpandedOrders(prev => {
      const n = new Set(prev);
      if (n.has(id)) n.delete(id); else n.add(id);
      return n;
    });
  };

  const toggleStateFilter = (state: string) => {
    setOrderStateFilter(prev =>
      prev.includes(state) ? prev.filter(s => s !== state) : [...prev, state]
    );
  };

  // ── Sync badge ──
  const syncBadge = useMemo(() => {
    if (!syncLog) return { color: 'bg-slate-500/15 text-slate-400', label: 'No sync data', tooltip: '' };
    if (syncLog.status === 'ERROR') return { color: 'bg-red-500/15 text-red-400 border border-red-500/30', label: 'Sync error', tooltip: syncLog.error || 'Unknown error' };
    if (syncLog.status === 'RUNNING') return { color: 'bg-blue-500/15 text-blue-400 border border-blue-500/30', label: 'Syncing...', tooltip: '' };
    if (syncLog.finished_at) {
      const ago = Math.round((Date.now() - new Date(syncLog.finished_at).getTime()) / 1000);
      const agoLabel = ago < 60 ? `${ago}s ago` : ago < 3600 ? `${Math.round(ago / 60)}m ago` : `${Math.round(ago / 3600)}h ago`;
      if (ago < 180) return { color: 'bg-green-500/15 text-green-400 border border-green-500/30', label: `Live · ${agoLabel}`, tooltip: '' };
      return { color: 'bg-amber-500/15 text-amber-400 border border-amber-500/30', label: `Stale · ${agoLabel}`, tooltip: '' };
    }
    return { color: 'bg-slate-500/15 text-slate-400', label: 'Unknown', tooltip: '' };
  }, [syncLog]);

  // ── Refetch positions (after exit price save/clear) ──
  const refetchPositions = useCallback(async () => {
    if (!dbUserId) return;
    const { data } = await supabase.from('rh_positions').select('*').eq('user_id', dbUserId);
    if (data) setPositions(data);
  }, [dbUserId]);

  // ── Render ──
  if (!dbUserId) {
    return (
      <div className="flex-1 flex items-center justify-center text-slate-500">
        <span className="material-symbols-outlined text-4xl animate-spin mr-3">progress_activity</span>
        Loading...
      </div>
    );
  }

  return (
    <div className="flex-1 flex flex-col overflow-hidden">
      {/* ── Header Bar ── */}
      <div className="px-6 py-4 border-b border-white/5 flex flex-wrap items-center gap-3">
        <div className="flex items-center gap-2">
          <span className="material-symbols-outlined text-rh-green text-2xl">account_balance</span>
          <h1 className="text-lg font-black text-white uppercase tracking-tight">Robinhood</h1>
        </div>

        {/* Account Switcher */}
        <div className="flex items-center gap-1.5 ml-4">
          <button
            onClick={() => setSelectedAccount('all')}
            className={`px-3 py-1.5 rounded-lg text-[11px] font-bold uppercase tracking-wider transition-all ${
              selectedAccount === 'all'
                ? 'bg-rh-green/15 text-rh-green border border-rh-green/30'
                : 'text-slate-400 hover:text-white hover:bg-white/5 border border-transparent'
            }`}
          >
            All accounts
          </button>
          {accounts.map(a => (
            <button
              key={a.account_number}
              onClick={() => setSelectedAccount(a.account_number)}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[11px] font-bold uppercase tracking-wider transition-all ${
                selectedAccount === a.account_number
                  ? 'bg-rh-green/15 text-rh-green border border-rh-green/30'
                  : 'text-slate-400 hover:text-white hover:bg-white/5 border border-transparent'
              }`}
            >
              {accountLabel(a)}
              {a.is_agentic && (
                <span className="px-1.5 py-0.5 rounded bg-purple-500/20 text-purple-400 border border-purple-500/30 text-[9px] font-bold normal-case">Agent</span>
              )}
            </button>
          ))}
        </div>

        {/* Sync Badge */}
        <div className="ml-auto" title={syncBadge.tooltip}>
          <span className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[10px] font-bold ${syncBadge.color}`}>
            <span className={`w-1.5 h-1.5 rounded-full ${
              syncBadge.label.startsWith('Live') ? 'bg-green-400 animate-pulse' :
              syncBadge.label.startsWith('Stale') ? 'bg-amber-400' :
              syncBadge.label.startsWith('Sync error') ? 'bg-red-400' :
              'bg-blue-400 animate-pulse'
            }`} />
            {syncBadge.label}
          </span>
        </div>
      </div>

      {/* ── Summary Cards ── */}
      <div className="px-6 py-4 grid grid-cols-2 md:grid-cols-5 gap-3">
        <SummaryCard label="Market Value" value={fmtCur(summary.marketValue)} />
        <SummaryCard
          label="Unrealized P&L"
          value={fmtCur(summary.unrealizedPnl)}
          sub={fmtPct(unrealizedPct)}
          valueColor={pnlColor(summary.unrealizedPnl)}
        />
        <SummaryCard label="Day P&L" value={fmtCur(summary.dayPnl)} valueColor={pnlColor(summary.dayPnl)} />
        <SummaryCard label="Stock Positions" value={String(summary.stockPositions)} icon="trending_up" />
        <SummaryCard label="Option Positions" value={String(summary.optionPositions)} icon="candlestick_chart" />
      </div>

      {/* ── Tab Switcher ── */}
      <div className="px-6 flex items-center gap-1 border-b border-white/5">
        {(['positions', 'orders'] as const).map(t => (
          <button
            key={t}
            onClick={() => setMainTab(t)}
            className={`px-4 py-2.5 text-xs font-bold uppercase tracking-wider border-b-2 transition-all ${
              mainTab === t
                ? 'border-rh-green text-rh-green'
                : 'border-transparent text-slate-400 hover:text-white'
            }`}
          >
            <span className="material-symbols-outlined text-base mr-1 align-middle">
              {t === 'positions' ? 'account_balance_wallet' : 'receipt_long'}
            </span>
            {t === 'positions' ? 'Positions' : 'Orders'}
          </button>
        ))}
      </div>

      {/* ── Content ── */}
      <div className="flex-1 overflow-y-auto">
        {mainTab === 'positions' ? (
          <PositionsSection
            positions={filteredPositions}
            posTab={posTab}
            setPosTab={setPosTab}
            posSearch={posSearch}
            setPosSearch={setPosSearch}
            posSort={posSort}
            posSortDir={posSortDir}
            handlePosSort={handlePosSort}
            flashKeys={flashKeys}
            loading={loadingPositions}
            dbUserId={dbUserId}
            onRefetchPositions={refetchPositions}
          />
        ) : (
          <OrdersSection
            orders={filteredOrders}
            accounts={accounts}
            selectedAccount={selectedAccount}
            orderSort={orderSort}
            orderSortDir={orderSortDir}
            handleOrderSort={handleOrderSort}
            expandedOrders={expandedOrders}
            toggleOrderExpand={toggleOrderExpand}
            orderSymSearch={orderSymSearch}
            setOrderSymSearch={setOrderSymSearch}
            orderAssetFilter={orderAssetFilter}
            setOrderAssetFilter={setOrderAssetFilter}
            orderStateFilter={orderStateFilter}
            toggleStateFilter={toggleStateFilter}
            orderDateFrom={orderDateFrom}
            setOrderDateFrom={setOrderDateFrom}
            orderDateTo={orderDateTo}
            setOrderDateTo={setOrderDateTo}
            loading={loadingOrders}
            orderPage={orderPage}
            orderHasMore={orderHasMore}
            onLoadMore={() => { const next = orderPage + 1; setOrderPage(next); fetchOrders(next, true); }}
          />
        )}
      </div>
    </div>
  );
};

// ─── Summary Card ───────────────────────────────────────────────

const SummaryCard: React.FC<{ label: string; value: string; sub?: string; valueColor?: string; icon?: string }> = ({
  label, value, sub, valueColor, icon,
}) => (
  <div className="bg-white/[0.03] border border-white/5 rounded-xl p-4">
    <div className="text-[10px] font-bold text-slate-500 uppercase tracking-widest mb-1 flex items-center gap-1.5">
      {icon && <span className="material-symbols-outlined text-xs">{icon}</span>}
      {label}
    </div>
    <div className={`text-lg font-black font-mono ${valueColor || 'text-white'}`}>{value}</div>
    {sub && <div className={`text-xs font-bold font-mono mt-0.5 ${valueColor || 'text-slate-400'}`}>{sub}</div>}
  </div>
);

// ─── Exit Price Cell ─────────────────────────────────────────────

const ExitPriceCell: React.FC<{
  symbol: string; exitPrice: number | null; dbUserId: string; onRefetch: () => void;
}> = ({ symbol, exitPrice, dbUserId, onRefetch }) => {
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState(exitPrice != null ? exitPrice.toString() : '');
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState('');

  const handleSave = async () => {
    const num = parseFloat(value);
    if (isNaN(num) || num <= 0) { setErr('> 0'); return; }
    setSaving(true); setErr('');
    const { error } = await supabase
      .from('rh_exit_prices')
      .upsert({ user_id: dbUserId, symbol, exit_price: num, updated_at: new Date().toISOString() }, { onConflict: 'user_id,symbol' });
    setSaving(false);
    if (error) { setErr(error.message); return; }
    setEditing(false);
    onRefetch();
  };

  const handleClear = async () => {
    setSaving(true); setErr('');
    const { error } = await supabase
      .from('rh_exit_prices')
      .delete()
      .eq('user_id', dbUserId)
      .eq('symbol', symbol);
    setSaving(false);
    if (error) { setErr(error.message); return; }
    setEditing(false); setValue('');
    onRefetch();
  };

  if (!editing) {
    return exitPrice != null ? (
      <span
        className="text-[10px] text-slate-400 font-mono cursor-pointer hover:text-white transition-colors"
        onClick={() => { setValue(exitPrice.toString()); setEditing(true); }}
      >
        Exit {fmtCur(exitPrice)}
      </span>
    ) : (
      <button className="text-[10px] text-slate-500 hover:text-rh-green transition-colors" onClick={() => setEditing(true)}>
        Set exit
      </button>
    );
  }

  return (
    <div className="flex items-center gap-1 mt-0.5" onClick={e => e.stopPropagation()}>
      <input
        type="number" value={value} onChange={e => setValue(e.target.value)}
        placeholder="Price" step="0.01" min="0.01" autoFocus
        onKeyDown={e => { if (e.key === 'Enter') handleSave(); if (e.key === 'Escape') setEditing(false); }}
        className="w-16 bg-white/[0.03] border border-white/5 rounded px-1.5 py-0.5 text-[10px] text-white font-mono focus:outline-none focus:border-rh-green/40"
      />
      <button onClick={handleSave} disabled={saving} className="text-[10px] text-rh-green hover:text-green-300 font-bold disabled:opacity-50">Save</button>
      {exitPrice != null && (
        <button onClick={handleClear} disabled={saving} className="text-[10px] text-red-400 hover:text-red-300 font-bold disabled:opacity-50">Clear</button>
      )}
      <button onClick={() => setEditing(false)} className="text-[10px] text-slate-500 hover:text-slate-300">✕</button>
      {err && <span className="text-[10px] text-red-400">{err}</span>}
    </div>
  );
};

// ─── Positions Section ──────────────────────────────────────────

const PositionsSection: React.FC<{
  positions: RhPosition[];
  posTab: 'stocks' | 'options';
  setPosTab: (t: 'stocks' | 'options') => void;
  posSearch: string;
  setPosSearch: (s: string) => void;
  posSort: string;
  posSortDir: 'asc' | 'desc';
  handlePosSort: (field: string) => void;
  flashKeys: Set<string>;
  loading: boolean;
  dbUserId: string;
  onRefetchPositions: () => void;
}> = ({ positions, posTab, setPosTab, posSearch, setPosSearch, posSort, posSortDir, handlePosSort, flashKeys, loading, dbUserId, onRefetchPositions }) => (
  <div className="p-6">
    {/* Sub-tabs + Search */}
    <div className="flex flex-wrap items-center gap-3 mb-4">
      <div className="flex items-center gap-1 bg-white/[0.03] rounded-lg p-0.5 border border-white/5">
        {(['stocks', 'options'] as const).map(t => (
          <button
            key={t}
            onClick={() => setPosTab(t)}
            className={`px-4 py-1.5 rounded-md text-[11px] font-bold uppercase tracking-wider transition-all ${
              posTab === t ? 'bg-rh-green/15 text-rh-green' : 'text-slate-400 hover:text-white'
            }`}
          >
            {t === 'stocks' ? 'Stocks' : 'Options'}
          </button>
        ))}
      </div>
      <div className="relative">
        <span className="material-symbols-outlined absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-500 text-sm">search</span>
        <input
          type="text"
          value={posSearch}
          onChange={e => setPosSearch(e.target.value)}
          placeholder="Search symbol..."
          className="bg-white/[0.03] border border-white/5 rounded-lg pl-8 pr-3 py-1.5 text-xs text-white placeholder-slate-600 focus:outline-none focus:border-rh-green/40 w-40"
        />
      </div>
      <span className="text-[10px] text-slate-500 font-bold ml-auto">{positions.length} positions</span>
    </div>

    {/* Table */}
    {loading ? (
      <div className="flex items-center justify-center h-40">
        <span className="material-symbols-outlined text-3xl text-rh-green animate-spin">progress_activity</span>
      </div>
    ) : positions.length === 0 ? (
      <div className="flex flex-col items-center justify-center h-40 text-slate-500">
        <span className="material-symbols-outlined text-4xl mb-2 opacity-40">inventory_2</span>
        <p className="text-sm font-bold">No {posTab} positions</p>
      </div>
    ) : posTab === 'stocks' ? (
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-white/5">
              <SortHeader label="Symbol" field="symbol" current={posSort} dir={posSortDir} onSort={handlePosSort} />
              <SortHeader label="Next" field="next_label" current={posSort} dir={posSortDir} onSort={handlePosSort} className="min-w-[220px]" />
              <SortHeader label="Qty" field="quantity" current={posSort} dir={posSortDir} onSort={handlePosSort} />
              <SortHeader label="Avg Cost" field="avg_price" current={posSort} dir={posSortDir} onSort={handlePosSort} />
              <SortHeader label="Last" field="last_price" current={posSort} dir={posSortDir} onSort={handlePosSort} />
              <SortHeader label="Mkt Value" field="market_value" current={posSort} dir={posSortDir} onSort={handlePosSort} />
              <SortHeader label="Unrealized" field="unrealized_pnl" current={posSort} dir={posSortDir} onSort={handlePosSort} />
              <SortHeader label="Day P&L" field="day_pnl" current={posSort} dir={posSortDir} onSort={handlePosSort} />
            </tr>
          </thead>
          <tbody>
            {positions.map(p => (
              <tr key={p.position_key} className="border-b border-white/[0.03] hover:bg-white/[0.02] transition-colors">
                <td className="px-3 py-2.5 font-bold text-white">{p.symbol}</td>
                <td className="px-3 py-2.5 min-w-[220px]">
                  <div>
                    {p.next_label ? (
                      <span className={`inline-block px-2 py-0.5 rounded border text-[10px] font-bold uppercase ${nextLabelColor(p.next_label)}`}>
                        {p.next_label}
                      </span>
                    ) : (
                      <span className="text-[10px] text-slate-500">—</span>
                    )}
                    {p.next_note && (
                      <div className="text-[10px] text-slate-400 mt-0.5 leading-tight">{p.next_note}</div>
                    )}
                    <div className="mt-0.5">
                      <ExitPriceCell symbol={p.symbol} exitPrice={p.exit_price ?? null} dbUserId={dbUserId} onRefetch={onRefetchPositions} />
                    </div>
                  </div>
                </td>
                <td className="px-3 py-2.5 font-mono text-slate-300">{p.quantity}</td>
                <td className="px-3 py-2.5 font-mono text-slate-300">{fmtCur(p.avg_price)}</td>
                <td className={`px-3 py-2.5 font-mono text-slate-300 transition-colors duration-300 ${flashKeys.has(p.position_key) ? 'bg-rh-green/20 text-rh-green' : ''}`}>
                  {fmtCur(p.last_price)}
                </td>
                <td className="px-3 py-2.5 font-mono text-slate-300">{fmtCur(p.market_value)}</td>
                <td className={`px-3 py-2.5 font-mono font-bold ${pnlColor(p.unrealized_pnl)}`}>
                  {fmtCur(p.unrealized_pnl)}
                  {p.unrealized_pnl_pct !== null && (
                    <span className="text-[10px] ml-1 opacity-70">{fmtPct(p.unrealized_pnl_pct)}</span>
                  )}
                </td>
                <td className={`px-3 py-2.5 font-mono font-bold ${pnlColor(p.day_pnl)}`}>{fmtCur(p.day_pnl)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="text-[10px] text-slate-500 mt-3 px-3">Labels follow fixed trend rules. They are not financial advice.</p>
      </div>
    ) : (
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-white/5">
              <SortHeader label="Contract" field="symbol" current={posSort} dir={posSortDir} onSort={handlePosSort} />
              <th className="text-left text-[10px] font-bold uppercase tracking-widest text-slate-500 px-3 py-2">Dir</th>
              <SortHeader label="Qty" field="quantity" current={posSort} dir={posSortDir} onSort={handlePosSort} />
              <SortHeader label="Avg Prem" field="avg_price" current={posSort} dir={posSortDir} onSort={handlePosSort} />
              <SortHeader label="Mark" field="last_price" current={posSort} dir={posSortDir} onSort={handlePosSort} />
              <SortHeader label="Delta" field="delta" current={posSort} dir={posSortDir} onSort={handlePosSort} />
              <th className="text-left text-[10px] font-bold uppercase tracking-widest text-slate-500 px-3 py-2">IV %</th>
              <SortHeader label="DTE" field="days_to_expiry" current={posSort} dir={posSortDir} onSort={handlePosSort} />
              <SortHeader label="Unrealized" field="unrealized_pnl" current={posSort} dir={posSortDir} onSort={handlePosSort} />
              <SortHeader label="Day P&L" field="day_pnl" current={posSort} dir={posSortDir} onSort={handlePosSort} />
            </tr>
          </thead>
          <tbody>
            {positions.map(p => {
              const dteWarn = p.days_to_expiry !== null && p.days_to_expiry <= 3;
              return (
                <tr key={p.position_key} className={`border-b border-white/[0.03] hover:bg-white/[0.02] transition-colors ${dteWarn ? 'bg-amber-500/[0.04]' : ''}`}>
                  <td className="px-3 py-2.5 font-bold text-white">{contractLabel(p)}</td>
                  <td className="px-3 py-2.5">
                    <span className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                      p.direction === 'LONG' ? 'bg-green-500/15 text-green-400' : 'bg-red-500/15 text-red-400'
                    }`}>
                      {p.direction}
                    </span>
                  </td>
                  <td className="px-3 py-2.5 font-mono text-slate-300">{p.quantity}</td>
                  <td className="px-3 py-2.5 font-mono text-slate-300">{fmtCur(p.avg_price)}</td>
                  <td className={`px-3 py-2.5 font-mono text-slate-300 transition-colors duration-300 ${flashKeys.has(p.position_key) ? 'bg-rh-green/20 text-rh-green' : ''}`}>
                    {fmtCur(p.last_price)}
                  </td>
                  <td className="px-3 py-2.5 font-mono text-slate-400">{p.delta !== null ? p.delta.toFixed(3) : '—'}</td>
                  <td className="px-3 py-2.5 font-mono text-slate-400">{fmtIV(p.implied_volatility)}</td>
                  <td className={`px-3 py-2.5 font-mono font-bold ${dteWarn ? 'text-amber-400' : 'text-slate-300'}`}>
                    {p.days_to_expiry !== null ? p.days_to_expiry : '—'}
                    {dteWarn && <span className="material-symbols-outlined text-xs ml-1 text-amber-400 align-middle">warning</span>}
                  </td>
                  <td className={`px-3 py-2.5 font-mono font-bold ${pnlColor(p.unrealized_pnl)}`}>
                    {fmtCur(p.unrealized_pnl)}
                    {p.unrealized_pnl_pct !== null && (
                      <span className="text-[10px] ml-1 opacity-70">{fmtPct(p.unrealized_pnl_pct)}</span>
                    )}
                  </td>
                  <td className={`px-3 py-2.5 font-mono font-bold ${pnlColor(p.day_pnl)}`}>{fmtCur(p.day_pnl)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    )}
  </div>
);

// ─── Orders Section ─────────────────────────────────────────────

const OrdersSection: React.FC<{
  orders: RhOrder[];
  accounts: RhAccountSummary[];
  selectedAccount: string;
  orderSort: string;
  orderSortDir: 'asc' | 'desc';
  handleOrderSort: (field: string) => void;
  expandedOrders: Set<string>;
  toggleOrderExpand: (id: string) => void;
  orderSymSearch: string;
  setOrderSymSearch: (s: string) => void;
  orderAssetFilter: 'ALL' | 'EQUITY' | 'OPTION';
  setOrderAssetFilter: (f: 'ALL' | 'EQUITY' | 'OPTION') => void;
  orderStateFilter: string[];
  toggleStateFilter: (state: string) => void;
  orderDateFrom: string;
  setOrderDateFrom: (d: string) => void;
  orderDateTo: string;
  setOrderDateTo: (d: string) => void;
  loading: boolean;
  orderPage: number;
  orderHasMore: boolean;
  onLoadMore: () => void;
}> = ({
  orders, accounts, selectedAccount, orderSort, orderSortDir, handleOrderSort,
  expandedOrders, toggleOrderExpand, orderSymSearch, setOrderSymSearch,
  orderAssetFilter, setOrderAssetFilter, orderStateFilter, toggleStateFilter,
  orderDateFrom, setOrderDateFrom, orderDateTo, setOrderDateTo,
  loading, orderPage, orderHasMore, onLoadMore,
}) => (
  <div className="p-6">
    {/* Filters */}
    <div className="flex flex-wrap items-center gap-3 mb-4">
      {/* Date range */}
      <div className="flex items-center gap-1.5">
        <input
          type="date"
          value={orderDateFrom}
          onChange={e => setOrderDateFrom(e.target.value)}
          className="bg-white/[0.03] border border-white/5 rounded-lg px-2.5 py-1.5 text-[11px] text-white focus:outline-none focus:border-rh-green/40"
        />
        <span className="text-slate-500 text-xs">to</span>
        <input
          type="date"
          value={orderDateTo}
          onChange={e => setOrderDateTo(e.target.value)}
          className="bg-white/[0.03] border border-white/5 rounded-lg px-2.5 py-1.5 text-[11px] text-white focus:outline-none focus:border-rh-green/40"
        />
      </div>

      {/* Asset class */}
      <div className="flex items-center gap-1 bg-white/[0.03] rounded-lg p-0.5 border border-white/5">
        {(['ALL', 'EQUITY', 'OPTION'] as const).map(f => (
          <button
            key={f}
            onClick={() => setOrderAssetFilter(f)}
            className={`px-3 py-1 rounded-md text-[10px] font-bold uppercase tracking-wider transition-all ${
              orderAssetFilter === f ? 'bg-rh-green/15 text-rh-green' : 'text-slate-400 hover:text-white'
            }`}
          >
            {f === 'ALL' ? 'All' : f === 'EQUITY' ? 'Stocks' : 'Options'}
          </button>
        ))}
      </div>

      {/* State pills */}
      <div className="flex items-center gap-1 flex-wrap">
        {['filled', 'confirmed', 'queued', 'partially_filled', 'cancelled', 'rejected', 'failed'].map(s => (
          <button
            key={s}
            onClick={() => toggleStateFilter(s)}
            className={`px-2 py-1 rounded text-[9px] font-bold uppercase tracking-wider border transition-all ${
              orderStateFilter.includes(s) ? stateColor(s) : 'text-slate-600 border-transparent hover:text-slate-400'
            }`}
          >
            {s}
          </button>
        ))}
      </div>

      {/* Symbol search */}
      <div className="relative ml-auto">
        <span className="material-symbols-outlined absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-500 text-sm">search</span>
        <input
          type="text"
          value={orderSymSearch}
          onChange={e => setOrderSymSearch(e.target.value)}
          placeholder="Symbol..."
          className="bg-white/[0.03] border border-white/5 rounded-lg pl-8 pr-3 py-1.5 text-xs text-white placeholder-slate-600 focus:outline-none focus:border-rh-green/40 w-32"
        />
      </div>
    </div>

    {/* Table */}
    {loading && orders.length === 0 ? (
      <div className="flex items-center justify-center h-40">
        <span className="material-symbols-outlined text-3xl text-rh-green animate-spin">progress_activity</span>
      </div>
    ) : orders.length === 0 ? (
      <div className="flex flex-col items-center justify-center h-40 text-slate-500">
        <span className="material-symbols-outlined text-4xl mb-2 opacity-40">receipt_long</span>
        <p className="text-sm font-bold">No orders found</p>
      </div>
    ) : (
      <>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-white/5">
                <SortHeader label="Time (ET)" field="created_at" current={orderSort} dir={orderSortDir} onSort={handleOrderSort} />
                {selectedAccount === 'all' && (
                  <th className="text-left text-[10px] font-bold uppercase tracking-widest text-slate-500 px-3 py-2">Acct</th>
                )}
                <SortHeader label="Symbol" field="symbol" current={orderSort} dir={orderSortDir} onSort={handleOrderSort} />
                <th className="text-left text-[10px] font-bold uppercase tracking-widest text-slate-500 px-3 py-2">Side</th>
                <th className="text-left text-[10px] font-bold uppercase tracking-widest text-slate-500 px-3 py-2">Type</th>
                <th className="text-left text-[10px] font-bold uppercase tracking-widest text-slate-500 px-3 py-2">Qty</th>
                <th className="text-left text-[10px] font-bold uppercase tracking-widest text-slate-500 px-3 py-2">Price</th>
                {orderAssetFilter !== 'EQUITY' && (
                  <th className="text-left text-[10px] font-bold uppercase tracking-widest text-slate-500 px-3 py-2">Premium</th>
                )}
                <th className="text-left text-[10px] font-bold uppercase tracking-widest text-slate-500 px-3 py-2">State</th>
                <th className="text-left text-[10px] font-bold uppercase tracking-widest text-slate-500 px-3 py-2">Session</th>
                <th className="text-left text-[10px] font-bold uppercase tracking-widest text-slate-500 px-3 py-2 w-6"></th>
              </tr>
            </thead>
            <tbody>
              {orders.map(o => {
                const expanded = expandedOrders.has(o.order_id);
                const hasLegs = o.legs && o.legs.length > 1;
                const price = o.avg_fill_price ?? o.limit_price ?? o.stop_price;
                const typeLabel = o.trigger === 'stop' ? `${o.order_type} stop` : o.order_type;
                const qtyLabel = `${o.filled_quantity ?? 0}/${o.quantity ?? 0}`;
                const acct = accounts.find(a => a.account_number === o.account_number);
                const sideColor = o.side === 'BUY' || o.side === 'DEBIT' ? 'text-green-400' : 'text-red-400';

                return (
                  <React.Fragment key={o.order_id}>
                    <tr
                      className={`border-b border-white/[0.03] hover:bg-white/[0.02] transition-colors ${hasLegs ? 'cursor-pointer' : ''}`}
                      onClick={() => hasLegs && toggleOrderExpand(o.order_id)}
                    >
                      <td className="px-3 py-2.5 text-slate-400 text-xs whitespace-nowrap">{formatET(o.created_at)}</td>
                      {selectedAccount === 'all' && (
                        <td className="px-3 py-2.5 text-[10px] text-slate-500">
                          {acct ? `••${last4(o.account_number)}` : `••${last4(o.account_number)}`}
                        </td>
                      )}
                      <td className="px-3 py-2.5 font-bold text-white">{orderContract(o)}</td>
                      <td className={`px-3 py-2.5 font-bold text-xs uppercase ${sideColor}`}>{o.side}</td>
                      <td className="px-3 py-2.5 text-xs text-slate-400 capitalize">{typeLabel}</td>
                      <td className="px-3 py-2.5 font-mono text-slate-300 text-xs">{qtyLabel}</td>
                      <td className="px-3 py-2.5 font-mono text-slate-300 text-xs">{price !== null ? fmtCur(price) : '—'}</td>
                      {orderAssetFilter !== 'EQUITY' && (
                        <td className="px-3 py-2.5 font-mono text-slate-400 text-xs">{o.premium !== null ? fmtCur(o.premium) : '—'}</td>
                      )}
                      <td className="px-3 py-2.5">
                        <span className={`px-2 py-0.5 rounded border text-[10px] font-bold uppercase ${stateColor(o.state)}`}>
                          {o.state}
                        </span>
                      </td>
                      <td className="px-3 py-2.5 text-[10px] text-slate-500">{sessionLabel(o.market_hours)}</td>
                      <td className="px-3 py-2.5 flex items-center gap-1">
                        {o.agent_initiated && (
                          <span className="px-1.5 py-0.5 rounded bg-purple-500/20 text-purple-400 border border-purple-500/30 text-[9px] font-bold">Agent</span>
                        )}
                        {hasLegs && (
                          <span className={`material-symbols-outlined text-sm text-slate-500 transition-transform ${expanded ? 'rotate-180' : ''}`}>
                            expand_more
                          </span>
                        )}
                      </td>
                    </tr>
                    {/* Expanded legs */}
                    {expanded && o.legs && o.legs.map((leg, i) => (
                      <tr key={`${o.order_id}-leg-${i}`} className="bg-white/[0.015]">
                        <td className="px-3 py-1.5" />
                        {selectedAccount === 'all' && <td />}
                        <td className="px-3 py-1.5 text-xs text-slate-400 pl-8">
                          <span className="text-slate-600 mr-2">Leg {i + 1}</span>
                          {leg.strike_price} {leg.option_type === 'call' ? 'C' : 'P'} {leg.expiration_date}
                        </td>
                        <td className={`px-3 py-1.5 text-xs font-bold uppercase ${leg.side === 'buy' ? 'text-green-400' : 'text-red-400'}`}>
                          {leg.side}
                        </td>
                        <td className="px-3 py-1.5 text-[10px] text-slate-500 capitalize">{leg.position_effect}</td>
                        <td className="px-3 py-1.5 text-xs text-slate-400 font-mono">x{leg.ratio_quantity}</td>
                        <td colSpan={orderAssetFilter !== 'EQUITY' ? 4 : 3} />
                        <td />
                      </tr>
                    ))}
                  </React.Fragment>
                );
              })}
            </tbody>
          </table>
        </div>

        {/* Load more */}
        {orderHasMore && (
          <div className="text-center py-4">
            <button
              onClick={onLoadMore}
              disabled={loading}
              className="px-6 py-2 bg-white/[0.03] border border-white/5 rounded-lg text-xs font-bold text-slate-400 hover:text-white hover:bg-white/5 transition-all"
            >
              {loading ? (
                <span className="material-symbols-outlined text-sm animate-spin">progress_activity</span>
              ) : (
                'Load more'
              )}
            </button>
          </div>
        )}
      </>
    )}
  </div>
);

export default RobinhoodPage;
