import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { supabase } from '../services/supabase';

// ═══════════════════════════════════════════════════════════════
// Types
// ═══════════════════════════════════════════════════════════════

interface PfSummary {
  user_id: string; total_value: number; equity_value: number; cash: number;
  cost_basis: number; total_pl: number; total_pl_pct: number | null;
  day_change: number; day_change_pct: number | null;
  positions_count: number; last_updated: string | null;
  margin_balance: number; net_value: number;
  margin_pct_of_market: number | null; net_day_change_pct: number | null;
  margin_updated_at: string | null;
}

interface PfPosition {
  user_id: string; symbol: string; qty: number; avg_price: number;
  current_price: number | null; prev_close: number | null;
  market_value: number | null; cost_basis: number;
  unrealized_pl: number | null; unrealized_pl_pct: number | null;
  day_change: number | null; day_change_pct: number | null;
  dip_buy_1: number | null; dip_buy_1_basis: string | null; dip_buy_1_strength: number | null;
  dip_buy_2: number | null; dip_buy_2_basis: string | null; dip_buy_2_strength: number | null;
  target_1: number | null; target_1_basis: string | null; target_1_strength: number | null;
  target_2: number | null; target_2_basis: string | null; target_2_strength: number | null;
  atr14: number | null; sma50: number | null; sma200: number | null;
  high_52w: number | null; low_52w: number | null;
  price_is_fallback: boolean; brokers: string[];
  holdings_updated_at: string; levels_updated_at: string | null;
}

interface ValueHistory {
  range: string; tf: string;
  session_date: string | null;
  margin_balance: number;
  baseline_value: number | null; baseline_net: number | null;
  last_value: number | null; last_net: number | null;
  change: number | null; change_pct: number | null; net_change_pct: number | null;
  points: { t: string; v: number; n: number }[];
}

// ═══════════════════════════════════════════════════════════════
// Helpers
// ═══════════════════════════════════════════════════════════════

const NUM = [
  'qty','avg_price','current_price','prev_close','market_value','cost_basis',
  'unrealized_pl','unrealized_pl_pct','day_change','day_change_pct',
  'dip_buy_1','dip_buy_1_strength','dip_buy_2','dip_buy_2_strength',
  'target_1','target_1_strength','target_2','target_2_strength',
  'atr14','sma50','sma200','high_52w','low_52w',
];
const SUM_NUM = ['total_value','equity_value','cash','cost_basis','total_pl','total_pl_pct','day_change','day_change_pct','positions_count','margin_balance','net_value','margin_pct_of_market','net_day_change_pct'];

const coerce = (raw: any, fields: string[]) => {
  const o = { ...raw };
  for (const f of fields) if (o[f] !== null && o[f] !== undefined) o[f] = Number(o[f]);
  return o;
};

const cur2 = new Intl.NumberFormat('en-US',{style:'currency',currency:'USD',minimumFractionDigits:2,maximumFractionDigits:2});
const cur4 = new Intl.NumberFormat('en-US',{style:'currency',currency:'USD',minimumFractionDigits:4,maximumFractionDigits:4});

const $$ = (v: number|null|undefined): string => {
  if (v === null || v === undefined) return '—';
  if (Math.abs(v) > 0 && Math.abs(v) < 1) return cur4.format(v);
  return cur2.format(v);
};

const pct = (v: number|null|undefined): string => {
  if (v === null || v === undefined) return '—';
  return `${v >= 0 ? '+' : ''}${v.toFixed(2)}%`;
};

const qty = (v: number) => Number.isInteger(v) ? String(v) : parseFloat(v.toFixed(4)).toString();

const clr = (v: number|null|undefined) =>
  v === null || v === undefined ? 'text-slate-500' : v >= 0 ? 'text-green-400' : 'text-red-400';

const ago = (d: string|null): string => {
  if (!d) return 'Never';
  const s = (Date.now() - new Date(d).getTime()) / 1000;
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.round(s/60)}m ago`;
  if (s < 86400) return `${Math.round(s/3600)}h ago`;
  return `${Math.round(s/86400)}d ago`;
};

type Range = '1D'|'1W'|'1M'|'3M'|'1Y'|'ALL';

const isMarketOpen = (): boolean => {
  const et = new Date(new Date().toLocaleString('en-US',{timeZone:'America/New_York'}));
  const day = et.getDay();
  if (day===0||day===6) return false;
  const m = et.getHours()*60+et.getMinutes();
  return m>=570 && m<960; // 9:30–16:00
};

const nyTodayStr = (): string => {
  const et = new Date(new Date().toLocaleString('en-US',{timeZone:'America/New_York'}));
  return `${et.getFullYear()}-${String(et.getMonth()+1).padStart(2,'0')}-${String(et.getDate()).padStart(2,'0')}`;
};

const fmtHoverTime = (t: string, range: Range): string => {
  // t is NY wall clock "YYYY-MM-DDTHH:mm" — parse without timezone conversion
  const [datePart, timePart] = t.split('T');
  if (range === '1D') {
    if (!timePart) return t;
    const [hStr, mStr] = timePart.split(':');
    const h = parseInt(hStr), m = mStr;
    const ampm = h >= 12 ? 'PM' : 'AM';
    const h12 = h === 0 ? 12 : h > 12 ? h - 12 : h;
    return `${h12}:${m} ${ampm}`;
  }
  if (range === '1W' || range === '1M') {
    const [y, mo, d] = datePart.split('-');
    const dateObj = new Date(parseInt(y), parseInt(mo)-1, parseInt(d));
    const dayName = dateObj.toLocaleDateString('en-US',{weekday:'short'});
    const monthName = dateObj.toLocaleDateString('en-US',{month:'short'});
    let timeStr = '';
    if (timePart) {
      const [hStr, mStr] = timePart.split(':');
      const h = parseInt(hStr), ampm = h >= 12 ? 'PM' : 'AM';
      const h12 = h === 0 ? 12 : h > 12 ? h - 12 : h;
      timeStr = `, ${h12}:${mStr} ${ampm}`;
    }
    return `${dayName} ${monthName} ${parseInt(d)}${timeStr}`;
  }
  // 3M, 1Y, ALL
  const [y, mo, d] = datePart.split('-');
  const dateObj = new Date(parseInt(y), parseInt(mo)-1, parseInt(d));
  const monthName = dateObj.toLocaleDateString('en-US',{month:'short'});
  return `${monthName} ${parseInt(d)}, ${y}`;
};

const rangeLabel = (range: Range, sessionDate: string | null): string => {
  if (range === '1D') {
    if (sessionDate && sessionDate !== nyTodayStr()) {
      const [y, mo, d] = sessionDate.split('-');
      const dateObj = new Date(parseInt(y), parseInt(mo)-1, parseInt(d));
      return dateObj.toLocaleDateString('en-US',{weekday:'short',month:'short',day:'numeric'});
    }
    return 'Today';
  }
  const labels: Record<string,string> = {'1W':'Past week','1M':'Past month','3M':'Past 3 months','1Y':'Past year','ALL':'All time'};
  return labels[range] ?? range;
};

const isStaleNow = (d: string|null) => {
  if (!d) return false;
  const et = new Date(new Date().toLocaleString('en-US',{timeZone:'America/New_York'}));
  const day = et.getDay();
  if (day===0||day===6) return false;
  const m = et.getHours()*60+et.getMinutes();
  if (m<570||m>=960) return false;
  return Date.now() - new Date(d).getTime() > 18e5;
};

const N8N = import.meta.env.VITE_N8N_BASE_URL as string|undefined;

// ═══════════════════════════════════════════════════════════════
// Chart (Robinhood style)
// ═══════════════════════════════════════════════════════════════

interface ChartProps {
  history: ValueHistory | null;
  range: Range;
  onHover: (p:{value:number; change:number; changePct:number; time:string}|null) => void;
}

const PfChart: React.FC<ChartProps> = ({history, range, onHover}) => {
  const ref = useRef<SVGSVGElement>(null);
  const [hi, setHi] = useState<number|null>(null);

  const pts = history?.points ?? [];
  const baselineNet = history?.baseline_net ?? null;

  if (pts.length < 2) return (
    <div className="h-[220px] md:h-[220px] h-[180px] flex items-center justify-center text-slate-500 text-sm font-medium">
      <span className="material-symbols-outlined text-xl mr-2 opacity-40">show_chart</span>
      {baselineNet !== null ? 'Not enough market data yet for this range' : 'Chart builds as your portfolio syncs'}
    </div>
  );

  const vals = pts.map(p => p.n);
  const allVals = baselineNet !== null ? [...vals, baselineNet] : vals;
  const rawMin = Math.min(...allVals), rawMax = Math.max(...allVals);
  const span = rawMax - rawMin || 1;
  const pad = span * 0.08;
  const mn = rawMin - pad, mx = rawMax + pad, domainSpan = mx - mn;

  const lastVal = vals[vals.length - 1];
  const isUp = baselineNet !== null ? lastVal >= baselineNet : vals[vals.length-1] >= vals[0];
  const col = isUp ? '#00C853' : '#ef4444';
  const mktOpen = isMarketOpen();

  const W = 600, H = 280;
  const toX = (i: number) => (i / (pts.length - 1)) * W;
  const toY = (v: number) => H - ((v - mn) / domainSpan) * H;

  // Build smooth monotone cubic path
  const xyPts = pts.map((_, i) => ({ x: toX(i), y: toY(vals[i]) }));
  let lineD = `M${xyPts[0].x},${xyPts[0].y}`;
  for (let i = 1; i < xyPts.length; i++) {
    const prev = xyPts[i - 1], cur = xyPts[i];
    const cpx = (prev.x + cur.x) / 2;
    lineD += ` C${cpx},${prev.y} ${cpx},${cur.y} ${cur.x},${cur.y}`;
  }
  const fillD = `${lineD} L${xyPts[xyPts.length-1].x},${H} L${xyPts[0].x},${H} Z`;

  // Baseline y
  const baseY = baselineNet !== null ? toY(baselineNet) : null;

  const interact = (cx: number) => {
    const svg = ref.current; if (!svg) return;
    const r = svg.getBoundingClientRect();
    const x = Math.max(0, Math.min(1, (cx - r.left) / r.width));
    const i = Math.round(x * (pts.length - 1));
    setHi(i);
    const pointNet = pts[i].n;
    const bl = baselineNet ?? pts[0].n;
    const ch = pointNet - bl;
    const chPct = bl !== 0 ? (ch / Math.abs(bl)) * 100 : 0;
    onHover({ value: pointNet, change: ch, changePct: chPct, time: pts[i].t });
  };
  const clear = () => { setHi(null); onHover(null); };

  return (
    <div className="relative">
      {/* Hover time label */}
      {hi !== null && pts[hi] && (
        <div className="absolute top-0 text-[10px] text-slate-400 font-mono pointer-events-none z-10"
          style={{ left: `${(hi / (pts.length - 1)) * 100}%`, transform: 'translateX(-50%)' }}>
          {fmtHoverTime(pts[hi].t, range)}
        </div>
      )}
      <svg ref={ref} viewBox={`0 0 ${W} ${H}`}
        className="w-full h-[220px] md:h-[220px] cursor-crosshair touch-none" preserveAspectRatio="none"
        onMouseMove={e => interact(e.clientX)} onMouseLeave={clear}
        onTouchStart={e => interact(e.touches[0].clientX)} onTouchMove={e => interact(e.touches[0].clientX)} onTouchEnd={clear}
      >
        <defs>
          <linearGradient id="pfg" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={col} stopOpacity="0.08"/>
            <stop offset="100%" stopColor={col} stopOpacity="0"/>
          </linearGradient>
        </defs>
        {/* Area fill */}
        <path d={fillD} fill="url(#pfg)"/>
        {/* Line */}
        <path d={lineD} fill="none" stroke={col} strokeWidth="2" vectorEffect="non-scaling-stroke"/>
        {/* Baseline (1D only) */}
        {range === '1D' && baseY !== null && (
          <>
            <line x1={0} y1={baseY} x2={W} y2={baseY}
              stroke="rgba(148,163,184,0.3)" strokeWidth="1" strokeDasharray="4 3" vectorEffect="non-scaling-stroke"/>
            <text x={W - 4} y={baseY - 5} textAnchor="end"
              fill="rgba(148,163,184,0.5)" fontSize="9" fontFamily="ui-monospace, monospace">Prev close</text>
          </>
        )}
        {/* Last point dot */}
        {(() => {
          const lp = xyPts[xyPts.length - 1];
          return mktOpen ? (
            <>
              <circle cx={lp.x} cy={lp.y} r="6" fill={col} opacity="0.2" vectorEffect="non-scaling-stroke">
                <animate attributeName="r" values="4;8;4" dur="2s" repeatCount="indefinite"/>
                <animate attributeName="opacity" values="0.3;0.05;0.3" dur="2s" repeatCount="indefinite"/>
              </circle>
              <circle cx={lp.x} cy={lp.y} r="3" fill={col} stroke="white" strokeWidth="1" vectorEffect="non-scaling-stroke"/>
            </>
          ) : (
            <circle cx={lp.x} cy={lp.y} r="3" fill={col} stroke="white" strokeWidth="1" vectorEffect="non-scaling-stroke"/>
          );
        })()}
        {/* Hover crosshair + dot */}
        {hi !== null && xyPts[hi] && (
          <>
            <line x1={xyPts[hi].x} y1={0} x2={xyPts[hi].x} y2={H}
              stroke="rgba(255,255,255,0.15)" strokeWidth="1" vectorEffect="non-scaling-stroke"/>
            <circle cx={xyPts[hi].x} cy={xyPts[hi].y} r="4" fill={col} stroke="white" strokeWidth="1.5" vectorEffect="non-scaling-stroke"/>
          </>
        )}
      </svg>
    </div>
  );
};

// ═══════════════════════════════════════════════════════════════
// Holding Modal (Add / Edit)
// ═══════════════════════════════════════════════════════════════

const HoldingModal: React.FC<{
  mode:'add'|'edit'; initial?:{symbol:string;qty:number;avgPrice:number};
  onClose:()=>void; onSaved:()=>void;
}> = ({mode,initial,onClose,onSaved}) => {
  const [symbol, setSymbol] = useState(initial?.symbol ?? '');
  const [qtyVal, setQtyVal] = useState(initial?.qty?.toString() ?? '');
  const [price, setPrice] = useState(initial?.avgPrice?.toString() ?? '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const sym = symbol.trim().toUpperCase();
  const ok = /^[A-Z][A-Z0-9.]{0,9}$/.test(sym) && Number(qtyVal) > 0 && Number(price) > 0;

  const save = async () => {
    if (!ok) return;
    setSaving(true); setError('');
    try {
      if (mode === 'add') {
        const {error:e} = await supabase.from('pf_holdings').insert({symbol:sym, qty:Number(qtyVal), avg_price:Number(price)});
        if (e) { setError(e.code==='23505'?'Already in your portfolio — edit it instead':e.code==='23514'?'Check symbol / shares / price':e.message); return; }
      } else {
        const {error:e} = await supabase.from('pf_holdings').update({qty:Number(qtyVal), avg_price:Number(price)}).eq('symbol',sym).eq('broker','manual');
        if (e) { setError(e.code==='23514'?'Check shares / price':e.message); return; }
      }
      onSaved(); onClose();
    } finally { setSaving(false); }
  };

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/70 backdrop-blur-sm p-4" onClick={onClose}>
      <div className="bg-[#1a1f2e] border border-white/10 rounded-2xl w-full max-w-sm shadow-2xl" onClick={e=>e.stopPropagation()}>
        <div className="flex items-center justify-between px-5 pt-5 pb-3">
          <h3 className="text-base font-black text-white uppercase tracking-tight">
            {mode==='add'?'Add Stock':`Edit ${initial?.symbol}`}
          </h3>
          <button onClick={onClose} className="text-slate-500 hover:text-white transition-colors">
            <span className="material-symbols-outlined text-lg">close</span>
          </button>
        </div>
        <div className="px-5 pb-5 space-y-4">
          {error && (
            <div className="bg-red-500/10 border border-red-500/20 rounded-xl px-3 py-2 text-xs text-red-400 flex items-start gap-2">
              <span className="material-symbols-outlined text-sm mt-0.5">error</span>{error}
            </div>
          )}
          <div>
            <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-widest mb-1">Symbol</label>
            <input type="text" value={symbol} onChange={e=>{setSymbol(e.target.value.toUpperCase());setError('');}}
              disabled={mode==='edit'} placeholder="AAPL" maxLength={10}
              className="w-full bg-white/[0.04] border border-white/10 rounded-xl px-3 py-2.5 text-sm text-white placeholder-slate-600 focus:outline-none focus:border-rh-green/40 disabled:opacity-50 font-mono font-bold uppercase"/>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-widest mb-1">Shares</label>
              <input type="number" value={qtyVal} onChange={e=>{setQtyVal(e.target.value);setError('');}}
                placeholder="10" min="0" step="any"
                className="w-full bg-white/[0.04] border border-white/10 rounded-xl px-3 py-2.5 text-sm text-white placeholder-slate-600 focus:outline-none focus:border-rh-green/40 font-mono"/>
            </div>
            <div>
              <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-widest mb-1">Avg Price ($)</label>
              <input type="number" value={price} onChange={e=>{setPrice(e.target.value);setError('');}}
                placeholder="150.00" min="0" step="any"
                className="w-full bg-white/[0.04] border border-white/10 rounded-xl px-3 py-2.5 text-sm text-white placeholder-slate-600 focus:outline-none focus:border-rh-green/40 font-mono"/>
            </div>
          </div>
          <button onClick={save} disabled={!ok||saving}
            className="w-full py-3 rounded-xl bg-rh-green hover:bg-rh-green/90 disabled:opacity-40 disabled:cursor-not-allowed text-white font-bold text-sm transition-all flex items-center justify-center gap-2">
            {saving && <span className="material-symbols-outlined text-sm animate-spin">progress_activity</span>}
            {mode==='add'?'Add to Portfolio':'Save Changes'}
          </button>
        </div>
      </div>
    </div>
  );
};

// ═══════════════════════════════════════════════════════════════
// Margin Modal
// ═══════════════════════════════════════════════════════════════

const MarginModal: React.FC<{
  currentMargin: number; onClose:()=>void; onSaved:()=>void;
}> = ({currentMargin,onClose,onSaved}) => {
  const [val, setVal] = useState(currentMargin > 0 ? currentMargin.toString() : '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const num = Number(val);
  const ok = val !== '' && !isNaN(num) && num >= 0;

  const save = async (amount: number) => {
    setSaving(true); setError('');
    const {error:e} = await supabase.from('pf_margin').upsert({margin_balance: amount}, {onConflict: 'user_id'});
    if (e) { setError(e.message); setSaving(false); return; }
    setSaving(false); onSaved(); onClose();
  };

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/70 backdrop-blur-sm p-4" onClick={onClose}>
      <div className="bg-[#1a1f2e] border border-white/10 rounded-2xl w-full max-w-sm shadow-2xl" onClick={e=>e.stopPropagation()}>
        <div className="flex items-center justify-between px-5 pt-5 pb-3">
          <h3 className="text-base font-black text-white uppercase tracking-tight">Set Margin</h3>
          <button onClick={onClose} className="text-slate-500 hover:text-white transition-colors">
            <span className="material-symbols-outlined text-lg">close</span>
          </button>
        </div>
        <div className="px-5 pb-5 space-y-4">
          {error && (
            <div className="bg-red-500/10 border border-red-500/20 rounded-xl px-3 py-2 text-xs text-red-400 flex items-start gap-2">
              <span className="material-symbols-outlined text-sm mt-0.5">error</span>{error}
            </div>
          )}
          <div>
            <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-widest mb-1">Margin balance ($)</label>
            <input type="number" value={val} onChange={e=>{setVal(e.target.value);setError('');}}
              placeholder="0.00" min="0" step="any"
              className="w-full bg-white/[0.04] border border-white/10 rounded-xl px-3 py-2.5 text-sm text-white placeholder-slate-600 focus:outline-none focus:border-amber-400/40 font-mono"/>
          </div>
          <p className="text-[10px] text-slate-500 leading-relaxed">
            Amount you've borrowed from your broker. Net value = market value − margin.
          </p>
          <div className="flex gap-2">
            <button onClick={()=>save(ok ? num : 0)} disabled={!ok||saving}
              className="flex-1 py-3 rounded-xl bg-rh-green hover:bg-rh-green/90 disabled:opacity-40 disabled:cursor-not-allowed text-white font-bold text-sm transition-all flex items-center justify-center gap-2">
              {saving && <span className="material-symbols-outlined text-sm animate-spin">progress_activity</span>}
              Save
            </button>
            {currentMargin > 0 && (
              <button onClick={()=>save(0)} disabled={saving}
                className="py-3 px-4 rounded-xl bg-white/[0.04] border border-white/10 text-sm font-bold text-slate-400 hover:text-white transition-colors disabled:opacity-50">
                Clear margin
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

// ═══════════════════════════════════════════════════════════════
// Grid Cell (for detail position card)
// ═══════════════════════════════════════════════════════════════

const Cell: React.FC<{label:string;value:string;sub?:string;color?:string}> = ({label,value,sub,color}) => (
  <div className="bg-white/[0.03] rounded-xl p-3 border border-white/5">
    <div className="text-[9px] font-bold text-slate-500 uppercase tracking-widest mb-1">{label}</div>
    <div className={`text-sm font-bold font-mono ${color||'text-white'}`}>{value}</div>
    {sub && <div className={`text-[10px] font-mono mt-0.5 ${color||'text-slate-400'}`}>{sub}</div>}
  </div>
);

// ═══════════════════════════════════════════════════════════════
// Levels Ladder
// ═══════════════════════════════════════════════════════════════

const LevelsLadder: React.FC<{p:PfPosition}> = ({p}) => {
  const cur = p.current_price;
  const allNull = [p.target_1,p.target_2,p.dip_buy_1,p.dip_buy_2].every(v=>v===null);
  if (allNull) return (
    <div className="text-slate-500 text-sm py-8 text-center">
      <span className="material-symbols-outlined text-2xl mb-2 block opacity-40">layers</span>
      Levels pending
    </div>
  );

  type R = {key:string;label:string;price:number|null;basis:string|null;strength:number|null;type:'target'|'dip'|'current'|'avg'};
  const all: R[] = [
    {key:'t2',label:'Target 2',price:p.target_2,basis:p.target_2_basis,strength:p.target_2_strength,type:'target'},
    {key:'t1',label:'Target 1',price:p.target_1,basis:p.target_1_basis,strength:p.target_1_strength,type:'target'},
    {key:'cur',label:'Current',price:cur,basis:null,strength:null,type:'current'},
    {key:'avg',label:'Avg Cost',price:p.avg_price,basis:null,strength:null,type:'avg'},
    {key:'d1',label:'Dip Buy 1',price:p.dip_buy_1,basis:p.dip_buy_1_basis,strength:p.dip_buy_1_strength,type:'dip'},
    {key:'d2',label:'Dip Buy 2',price:p.dip_buy_2,basis:p.dip_buy_2_basis,strength:p.dip_buy_2_strength,type:'dip'},
  ];

  const valid = all.filter(r=>r.price!==null) as (R&{price:number})[];
  const nulls = all.filter(r=>r.price===null&&r.type!=='current'&&r.type!=='avg');
  valid.sort((a,b)=>b.price-a.price);

  const prices = valid.map(r=>r.price);
  const hi = Math.max(...prices), lo = Math.min(...prices), sp = hi-lo||1;
  const H=320, PAD=20, MG=52;

  const tops = valid.map(r=> PAD + ((hi-r.price)/sp)*(H-2*PAD));
  for (let i=1; i<tops.length; i++) if (tops[i]-tops[i-1]<MG) tops[i]=tops[i-1]+MG;
  const totalH = (tops[tops.length-1]??0)+PAD+24;

  const inZone = cur!==null && p.dip_buy_1!==null && cur<=p.dip_buy_1;
  const reached = cur!==null && p.target_1!==null && cur>=p.target_1;

  const cm: Record<string,{text:string;dot:string}> = {
    target:{text:'text-green-400',dot:'bg-green-400'},
    dip:{text:'text-blue-400',dot:'bg-blue-400'},
    current:{text:'text-white',dot:'bg-white'},
    avg:{text:'text-slate-400',dot:'bg-slate-400'},
  };

  return (
    <div className="relative ml-1" style={{height:totalH}}>
      <div className="absolute left-[84px] top-0 bottom-0 w-px bg-white/[0.06]"/>
      {valid.map((r,i)=>{
        const c = cm[r.type];
        const pctDist = cur && r.type!=='current' ? ((r.price-cur)/cur)*100 : null;
        const isCur = r.type==='current', isAvg = r.type==='avg';
        return (
          <div key={r.key} className="absolute left-0 right-0" style={{top:tops[i]}}>
            <div className="flex items-center">
              <div className="w-[76px] text-right pr-2.5 flex-shrink-0">
                <span className={`text-[10px] font-bold uppercase tracking-wide ${c.text}`}>{r.label}</span>
              </div>
              <div className={`flex-shrink-0 rounded-full z-10 ${c.dot} ${isCur?'w-3 h-3 -ml-[6px] ring-2 ring-white/20':'w-2.5 h-2.5 -ml-[5px]'}`}/>
              <div className="ml-3 flex items-center gap-2 flex-wrap">
                <span className={`font-mono font-bold ${isCur?'text-white text-base':isAvg?'text-slate-400 text-sm':`${c.text} text-sm`}`}>{$$(r.price)}</span>
                {pctDist!==null && <span className={`text-[10px] font-bold ${pctDist>=0?'text-green-400/60':'text-red-400/60'}`}>{pctDist>=0?'+':''}{pctDist.toFixed(1)}%</span>}
                {r.strength!==null && r.strength>0 ? (
                  <span className="flex gap-0.5">{Array.from({length:Math.min(3,r.strength>=3?3:r.strength)}).map((_,j)=>
                    <span key={j} className={`w-1.5 h-1.5 rounded-full ${c.dot}`}/>
                  )}</span>
                ) : !isCur&&!isAvg ? <span className="text-[9px] text-slate-600 italic">ATR estimate</span> : null}
                {r.key==='d1' && inZone && <span className="px-1.5 py-0.5 rounded-md bg-blue-500/15 text-blue-400 text-[9px] font-bold border border-blue-500/20">In zone</span>}
                {r.key==='t1' && reached && <span className="px-1.5 py-0.5 rounded-md bg-green-500/15 text-green-400 text-[9px] font-bold border border-green-500/20">Reached</span>}
              </div>
            </div>
            {r.basis && <div className="text-[9px] text-slate-600 mt-0.5 ml-[96px] leading-tight">{r.basis}</div>}
          </div>
        );
      })}
      {nulls.length>0 && (
        <div className="absolute bottom-0 left-0 right-0 flex gap-4 pl-[96px] text-[10px] text-slate-600">
          {nulls.map(r=><span key={r.key}>{r.label}: —</span>)}
        </div>
      )}
    </div>
  );
};

// ═══════════════════════════════════════════════════════════════
// Stock Detail (drawer / sheet)
// ═══════════════════════════════════════════════════════════════

const StockDetail: React.FC<{
  p:PfPosition; onClose:()=>void; onEdit:()=>void; onDelete:()=>void;
}> = ({p,onClose,onEdit,onDelete}) => (
  <div className="p-5 space-y-6">
    {/* Header */}
    <div className="flex items-center justify-between">
      <button onClick={onClose} className="text-slate-400 hover:text-white transition-colors">
        <span className="material-symbols-outlined">arrow_back</span>
      </button>
      <h2 className="text-lg font-black text-white">{p.symbol}</h2>
      <div className="w-6"/>
    </div>

    {/* Price + today */}
    <div className="text-center">
      {p.current_price!==null ? <>
        <div className="text-3xl font-black text-white font-mono tabular-nums">{$$(p.current_price)}</div>
        <div className={`text-sm font-bold mt-1 ${clr(p.day_change)}`}>
          {(p.day_change??0)>=0?'▲':'▼'} {$$(Math.abs(p.day_change??0))} ({pct(p.day_change_pct)}) Today
        </div>
      </> : <div className="text-sm text-slate-500 font-medium animate-pulse">Fetching price...</div>}
    </div>

    {/* Position grid 2×3 */}
    <div className="grid grid-cols-2 gap-2.5">
      <Cell label="Shares" value={qty(p.qty)}/>
      <Cell label="Avg Cost" value={$$(p.avg_price)}/>
      <Cell label="Market Value" value={$$(p.market_value)}/>
      <Cell label="Total Return" value={$$(p.unrealized_pl)} sub={pct(p.unrealized_pl_pct)} color={clr(p.unrealized_pl)}/>
      <Cell label="Today" value={$$(p.day_change)} sub={pct(p.day_change_pct)} color={clr(p.day_change)}/>
      <Cell label="Cost Basis" value={$$(p.cost_basis)}/>
    </div>

    {/* Edit / Delete */}
    <div className="flex gap-2">
      <button onClick={onEdit} className="flex-1 py-2.5 rounded-xl bg-white/[0.04] border border-white/10 text-sm font-bold text-white hover:bg-white/[0.08] transition-colors flex items-center justify-center gap-1.5">
        <span className="material-symbols-outlined text-sm">edit</span> Edit holding
      </button>
      <button onClick={onDelete} className="py-2.5 px-4 rounded-xl bg-red-500/10 border border-red-500/20 text-sm font-bold text-red-400 hover:bg-red-500/20 transition-colors flex items-center justify-center gap-1.5">
        <span className="material-symbols-outlined text-sm">delete</span>
      </button>
    </div>

    {/* Levels Ladder */}
    <div>
      <h3 className="text-xs font-bold text-slate-500 uppercase tracking-widest mb-3">Price Levels</h3>
      <LevelsLadder p={p}/>
    </div>

    {/* Reference stats */}
    <div className="flex flex-wrap gap-x-4 gap-y-1 text-[10px] text-slate-600">
      {p.atr14!==null && <span>ATR(14): {$$(p.atr14)}</span>}
      {p.sma50!==null && <span>SMA50: {$$(p.sma50)}</span>}
      {p.sma200!==null && <span>SMA200: {$$(p.sma200)}</span>}
      {p.high_52w!==null && <span>52W High: {$$(p.high_52w)}</span>}
      {p.low_52w!==null && <span>52W Low: {$$(p.low_52w)}</span>}
    </div>

    {/* Footer */}
    <div className="text-[10px] text-slate-600 space-y-1 pt-2 border-t border-white/5">
      <p>Levels updated {ago(p.levels_updated_at)}</p>
      <p className="italic">Technical reference levels, not financial advice.</p>
    </div>
  </div>
);

// ═══════════════════════════════════════════════════════════════
// Portfolio Home (main)
// ═══════════════════════════════════════════════════════════════

const PortfolioHome: React.FC<{ onNavigate?: (view: string) => void }> = ({ onNavigate }) => {
  // ── data ──
  const [summary, setSummary] = useState<PfSummary|null>(null);
  const [positions, setPositions] = useState<PfPosition[]>([]);
  const [chartRange, setChartRange] = useState<Range>('1D');
  const [valueHistory, setValueHistory] = useState<ValueHistory|null>(null);
  const [ldSum, setLdSum] = useState(true);
  const [ldPos, setLdPos] = useState(true);
  const [ldChart, setLdChart] = useState(true);
  const chartCache = useRef<Partial<Record<Range, ValueHistory>>>({});

  // ── ui ──
  const [selSym, setSelSym] = useState<string|null>(null);
  const selRef = useRef<string|null>(null);
  selRef.current = selSym;
  const [sortBy, setSortBy] = useState<'value'|'return'|'today'|'symbol'>('value');
  const [hov, setHov] = useState<{value:number;change:number;changePct:number;time:string}|null>(null);
  const [modal, setModal] = useState<{mode:'add'|'edit';symbol?:string;qty?:number;avgPrice?:number}|null>(null);
  const [delSym, setDelSym] = useState<string|null>(null);
  const [menu, setMenu] = useState<string|null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [refreshErrs, setRefreshErrs] = useState<string[]>([]);
  const [deleting, setDeleting] = useState(false);
  const [marginModal, setMarginModal] = useState(false);

  const selPos = useMemo(()=>positions.find(p=>p.symbol===selSym)??null, [positions,selSym]);

  // ── fetchers ──
  const fetchSum = useCallback(async()=>{
    setLdSum(true);
    const {data} = await supabase.from('v_pf_summary').select('*').maybeSingle();
    setSummary(data ? coerce(data,SUM_NUM) as PfSummary : null);
    setLdSum(false);
  },[]);

  const fetchPos = useCallback(async()=>{
    setLdPos(true);
    const {data} = await supabase.from('v_pf_positions').select('*').order('market_value',{ascending:false,nullsFirst:false});
    setPositions((data??[]).map(d=>coerce(d,NUM) as PfPosition));
    setLdPos(false);
  },[]);

  const fetchChart = useCallback(async(range: Range, force = false)=>{
    if (!force && chartCache.current[range]) {
      setValueHistory(chartCache.current[range]!);
      return;
    }
    setLdChart(true);
    const {data} = await supabase.rpc('pf_value_history', {p_range: range});
    const vh = (data as ValueHistory | null) ?? null;
    if (vh) chartCache.current[range] = vh;
    setValueHistory(vh);
    setLdChart(false);
  },[]);

  const fetchAllRef = useRef(()=>{});
  const fetchAll = useCallback(()=>{fetchSum();fetchPos();fetchChart(chartRange, true);},[fetchSum,fetchPos,fetchChart,chartRange]);
  fetchAllRef.current = fetchAll;

  useEffect(()=>{fetchSum();fetchPos();},[fetchSum,fetchPos]);
  useEffect(()=>{fetchChart(chartRange);},[chartRange,fetchChart]);

  // realtime — refetch on new snapshot
  useEffect(()=>{
    const ch = supabase.channel('pf-snap-rt')
      .on('postgres_changes',{event:'INSERT',schema:'public',table:'pf_snapshots'},()=>{
        chartCache.current = {}; // invalidate cache
        fetchAllRef.current();
      })
      .subscribe();
    return ()=>{supabase.removeChannel(ch);};
  },[]);

  // back button
  useEffect(()=>{
    const h = ()=>{ if(selRef.current) setSelSym(null); };
    window.addEventListener('popstate',h);
    return ()=>window.removeEventListener('popstate',h);
  },[]);

  // escape
  useEffect(()=>{
    if(!selSym) return;
    const h = (e:KeyboardEvent)=>{ if(e.key==='Escape') closeDetail(); };
    document.addEventListener('keydown',h);
    return ()=>document.removeEventListener('keydown',h);
  },[selSym]);

  const openDetail = (sym:string)=>{
    setSelSym(sym); setMenu(null);
    window.history.pushState({pfDetail:sym},'');
  };
  const closeDetail = useCallback(()=>{ if(selSym){setSelSym(null);window.history.back();} },[selSym]);

  // refresh
  const handleRefresh = async()=>{
    if (!N8N) return;
    setRefreshing(true); setRefreshErrs([]);
    try {
      const {data:{session}} = await supabase.auth.getSession();
      if (!session) return;
      const res = await fetch(`${N8N}/webhook/pf-refresh`,{
        method:'POST', headers:{'Content-Type':'application/json',Authorization:`Bearer ${session.access_token}`}, body:'{}',
      });
      const r = await res.json().catch(()=>({}));
      if (r.errors?.length) setRefreshErrs(r.errors);
      fetchAllRef.current();
    } catch(e) { console.error('Refresh failed:',e); }
    finally { setRefreshing(false); }
  };

  // after add/edit/delete
  const onSaved = useCallback(()=>{
    fetchSum(); fetchPos();
    // background refresh
    if (!N8N) return;
    supabase.auth.getSession().then(({data:{session}})=>{
      if(!session) return;
      fetch(`${N8N}/webhook/pf-refresh`,{
        method:'POST',headers:{'Content-Type':'application/json',Authorization:`Bearer ${session.access_token}`},body:'{}',
      }).then(async res=>{
        const r = await res.json().catch(()=>({}));
        if(r.errors?.length) setRefreshErrs(r.errors);
        fetchAllRef.current();
      }).catch(()=>{});
    });
  },[fetchSum,fetchPos]);

  const handleDelete = async(sym:string)=>{
    setDeleting(true);
    await supabase.from('pf_holdings').delete().eq('symbol',sym).eq('broker','manual');
    setDeleting(false); setDelSym(null);
    if(selSym===sym) setSelSym(null);
    onSaved();
  };

  // sorted positions
  const sorted = useMemo(()=>{
    const p=[...positions];
    switch(sortBy){
      case 'value': return p.sort((a,b)=>(b.market_value??0)-(a.market_value??0));
      case 'return': return p.sort((a,b)=>(b.unrealized_pl_pct??-1e9)-(a.unrealized_pl_pct??-1e9));
      case 'today': return p.sort((a,b)=>(b.day_change_pct??-1e9)-(a.day_change_pct??-1e9));
      case 'symbol': return p.sort((a,b)=>a.symbol.localeCompare(b.symbol));
      default: return p;
    }
  },[positions,sortBy]);

  const stale = useMemo(()=>isStaleNow(summary?.last_updated??null),[summary?.last_updated]);
  const hasMargin = (summary?.margin_balance ?? 0) > 0;
  const displayVal = hov ? hov.value : (summary ? summary.net_value : undefined);

  // Change line: from RPC when not hovering, from hover delta when hovering
  const rpcChange = valueHistory?.change ?? null;
  const rpcChangePct = hasMargin ? (valueHistory?.net_change_pct ?? null) : (valueHistory?.change_pct ?? null);
  const changeVal = hov ? hov.change : rpcChange;
  const changePctVal = hov ? hov.changePct : rpcChangePct;
  const changeLabel = hov ? '' : rangeLabel(chartRange, valueHistory?.session_date ?? null);

  // ── render ──
  return (
    <div className="flex-1 flex overflow-hidden">
      {/* ─── Main list ─── */}
      <div className={`flex-1 overflow-y-auto ${selSym ? 'hidden md:block' : ''}`}>
        <div className="max-w-3xl mx-auto px-4 md:px-6 py-6">

          {/* Header */}
          {ldSum ? (
            <div className="space-y-3 mb-6">
              <div className="h-4 w-24 bg-white/5 rounded animate-pulse"/>
              <div className="h-10 w-48 bg-white/5 rounded animate-pulse"/>
              <div className="h-4 w-36 bg-white/5 rounded animate-pulse"/>
            </div>
          ) : summary ? (
            <div className="mb-2">
              <p className="text-xs text-slate-500 font-medium mb-0.5">
                {hasMargin ? 'Net value (after margin)' : 'Portfolio value'}
              </p>
              <div className="text-[40px] font-black text-white font-mono tabular-nums leading-tight">
                {$$(displayVal??0)}
              </div>
              {hov && <p className="text-[10px] text-slate-500 mt-0.5">{fmtHoverTime(hov.time, chartRange)}</p>}
              {/* Change line — always visible, driven by RPC or hover */}
              {changeVal !== null && (
                <div className={`text-sm font-bold mt-1 ${clr(changeVal)}`}>
                  {changeVal>=0?'▲':'▼'} {$$(Math.abs(changeVal))} ({changePctVal !== null ? pct(changePctVal) : '—'})
                  {changeLabel && <span className="text-slate-500 font-medium ml-1.5">{changeLabel}</span>}
                </div>
              )}
              {!hov && (
                <div className={`text-xs mt-0.5 ${clr(summary.total_pl)}`}>
                  Total return {$$(summary.total_pl)} ({pct(summary.total_pl_pct)})
                </div>
              )}
              {!hov && hasMargin && (
                <div className="flex items-center gap-3 mt-2 bg-white/[0.02] rounded-xl px-3 py-2 border border-white/5">
                  <div className="flex-1">
                    <div className="text-[9px] font-bold text-slate-500 uppercase tracking-widest">Market value</div>
                    <div className="text-xs font-bold text-white font-mono">{$$(summary.total_value)}</div>
                  </div>
                  <div className="flex-1">
                    <div className="text-[9px] font-bold text-slate-500 uppercase tracking-widest">Margin</div>
                    <div className="text-xs font-bold text-amber-400 font-mono flex items-center gap-1">
                      −{$$(summary.margin_balance)}
                      {summary.margin_pct_of_market != null && (
                        <span className="text-[9px] text-slate-500 font-mono">{summary.margin_pct_of_market.toFixed(1)}%</span>
                      )}
                    </div>
                  </div>
                  <div className="flex-1">
                    <div className="text-[9px] font-bold text-slate-500 uppercase tracking-widest">Net value</div>
                    <div className="text-xs font-bold text-white font-mono">{$$(summary.net_value)}</div>
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div className="mb-6"><p className="text-sm text-slate-500">No portfolio data yet</p></div>
          )}

          {/* Chart */}
          <div className="mb-1">
            {ldChart ? <div className="h-[220px] bg-white/[0.02] rounded-xl animate-pulse"/> : <PfChart history={valueHistory} range={chartRange} onHover={setHov}/>}
          </div>

          {/* Range pills */}
          <div className="flex items-center justify-center gap-1 mb-1">
            {(['1D','1W','1M','3M','1Y','ALL'] as Range[]).map(r=>(
              <button key={r} onClick={()=>setChartRange(r)}
                className={`px-3 py-1 rounded-full text-[11px] font-bold transition-all ${chartRange===r?'bg-rh-green/15 text-rh-green':'text-slate-500 hover:text-white'}`}>
                {r}
              </button>
            ))}
          </div>
          <p className="text-center text-[11px] text-slate-600 mb-4">
            Chart shows your current holdings at historical prices; margin held constant.
          </p>

          {/* Updated + refresh + margin */}
          <div className="flex items-center gap-2 mb-6 text-[11px] text-slate-500">
            {stale && <span className="w-2 h-2 rounded-full bg-amber-400 flex-shrink-0" title="Data may be stale"/>}
            <span>Updated {ago(summary?.last_updated??null)}</span>
            <button onClick={handleRefresh} disabled={refreshing}
              className="text-slate-400 hover:text-rh-green transition-colors disabled:opacity-50" title="Refresh">
              <span className={`material-symbols-outlined text-base ${refreshing?'animate-spin':''}`}>refresh</span>
            </button>
            <span className="text-slate-700">·</span>
            <button onClick={()=>setMarginModal(true)}
              className="text-slate-400 hover:text-amber-400 transition-colors">
              {hasMargin ? <>Margin {$$(summary!.margin_balance)} <span className="text-[10px]">✎</span></> : 'Set margin'}
            </button>
          </div>

          {/* Refresh errors */}
          {refreshErrs.length>0 && (
            <div className="bg-amber-500/10 border border-amber-500/20 rounded-xl p-3 mb-4 flex items-start gap-2">
              <span className="material-symbols-outlined text-amber-400 text-sm mt-0.5 flex-shrink-0">warning</span>
              <div className="flex-1 text-xs text-amber-400">{refreshErrs.map((e,i)=><div key={i}>{e}</div>)}</div>
              <button onClick={()=>setRefreshErrs([])} className="text-amber-400/60 hover:text-amber-400 flex-shrink-0">
                <span className="material-symbols-outlined text-sm">close</span>
              </button>
            </div>
          )}

          {/* ── Stocks list ── */}
          <div>
            <div className="flex items-center justify-between mb-3">
              <h2 className="text-sm font-black text-white uppercase tracking-tight flex items-center gap-2">
                Stocks
                <span className="text-xs font-bold text-slate-500 bg-white/[0.04] px-2 py-0.5 rounded-md">{positions.length}</span>
              </h2>
              <div className="flex items-center gap-2">
                <select value={sortBy} onChange={e=>setSortBy(e.target.value as any)}
                  className="bg-white/[0.03] border border-white/5 rounded-lg px-2 py-1 text-[10px] text-slate-400 font-bold uppercase focus:outline-none focus:border-rh-green/40 cursor-pointer">
                  <option value="value">Value</option>
                  <option value="return">Return %</option>
                  <option value="today">Today %</option>
                  <option value="symbol">Symbol</option>
                </select>
                <button onClick={()=>setModal({mode:'add'})}
                  className="flex items-center gap-1 px-3 py-1.5 rounded-lg bg-rh-green/15 text-rh-green text-[11px] font-bold hover:bg-rh-green/25 transition-colors">
                  <span className="material-symbols-outlined text-sm">add</span>
                  Add stock
                </button>
              </div>
            </div>

            {ldPos ? (
              <div className="space-y-3">{[1,2,3].map(i=><div key={i} className="h-16 bg-white/[0.02] rounded-xl animate-pulse"/>)}</div>
            ) : positions.length===0 ? (
              <div className="text-center py-16">
                <span className="material-symbols-outlined text-5xl text-slate-700 mb-3 block">account_balance_wallet</span>
                <p className="text-sm text-slate-400 font-medium mb-4">Add your first stock to start tracking</p>
                <button onClick={()=>setModal({mode:'add'})}
                  className="px-6 py-2.5 rounded-xl bg-rh-green text-white text-sm font-bold hover:bg-rh-green/90 transition-colors inline-flex items-center gap-1.5">
                  <span className="material-symbols-outlined text-sm">add</span> Add stock
                </button>
                {onNavigate && (
                  <button onClick={() => onNavigate('karna-picks')}
                    className="block mx-auto mt-3 text-xs font-bold text-rh-green hover:text-rh-green/80 transition-colors">
                    Browse Karna Picks →
                  </button>
                )}
              </div>
            ) : (
              <div className="space-y-0.5">
                {sorted.map(p=>(
                  <div key={p.symbol}
                    className="flex items-center gap-3 px-3 py-3 rounded-xl hover:bg-white/[0.02] cursor-pointer transition-colors group relative"
                    onClick={()=>openDetail(p.symbol)}>
                    {/* Left */}
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-bold text-white">{p.symbol}</span>
                        {p.price_is_fallback && <span className="text-[8px] font-bold text-amber-400/60 bg-amber-500/10 px-1 py-0.5 rounded">delayed</span>}
                      </div>
                      <div className="text-[11px] text-slate-500 mt-0.5">{qty(p.qty)} shares · Avg {$$(p.avg_price)}</div>
                    </div>
                    {/* Right */}
                    <div className="text-right flex-shrink-0">
                      {p.current_price!==null ? <>
                        <div className="text-sm font-bold text-white font-mono">{$$(p.current_price)}</div>
                        <div className="flex items-center justify-end gap-1.5 mt-0.5">
                          <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded ${(p.unrealized_pl_pct??0)>=0?'bg-green-500/15 text-green-400':'bg-red-500/15 text-red-400'}`}>
                            {pct(p.unrealized_pl_pct)}
                          </span>
                        </div>
                        <div className="text-[9px] text-slate-600 mt-0.5">
                          Today {p.day_change_pct!==null ? `${p.day_change_pct>=0?'+':''}${p.day_change_pct.toFixed(2)}%` : '—'}
                        </div>
                      </> : <div className="text-xs text-slate-500 animate-pulse">Fetching price...</div>}
                    </div>
                    {/* Menu */}
                    <div className="relative flex-shrink-0">
                      <button onClick={e=>{e.stopPropagation();setMenu(menu===p.symbol?null:p.symbol);}}
                        className="p-1 rounded-lg text-slate-600 hover:text-white hover:bg-white/5 transition-all opacity-60 md:opacity-0 md:group-hover:opacity-100">
                        <span className="material-symbols-outlined text-base">more_horiz</span>
                      </button>
                      {menu===p.symbol && <>
                        <div className="fixed inset-0 z-40" onClick={e=>{e.stopPropagation();setMenu(null);}}/>
                        <div className="absolute right-0 top-full mt-1 bg-[#1a1f2e] border border-white/10 rounded-xl shadow-2xl z-50 py-1 min-w-[140px]">
                          <button onClick={e=>{e.stopPropagation();setMenu(null);setModal({mode:'edit',symbol:p.symbol,qty:p.qty,avgPrice:p.avg_price});}}
                            className="w-full flex items-center gap-2 px-3 py-2 text-xs text-white hover:bg-white/5 transition-colors">
                            <span className="material-symbols-outlined text-sm">edit</span> Edit
                          </button>
                          <button onClick={e=>{e.stopPropagation();setMenu(null);setDelSym(p.symbol);}}
                            className="w-full flex items-center gap-2 px-3 py-2 text-xs text-red-400 hover:bg-red-500/10 transition-colors">
                            <span className="material-symbols-outlined text-sm">delete</span> Delete
                          </button>
                        </div>
                      </>}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* ─── Detail drawer (desktop) ─── */}
      {selPos && (
        <div className="hidden md:block w-[420px] border-l border-white/5 overflow-y-auto flex-shrink-0 bg-black/20">
          <StockDetail p={selPos} onClose={closeDetail}
            onEdit={()=>setModal({mode:'edit',symbol:selPos.symbol,qty:selPos.qty,avgPrice:selPos.avg_price})}
            onDelete={()=>setDelSym(selPos.symbol)}/>
        </div>
      )}

      {/* ─── Detail sheet (mobile) ─── */}
      {selPos && (
        <div className="md:hidden fixed inset-0 z-50 bg-[#0a0712] overflow-y-auto">
          <StockDetail p={selPos} onClose={closeDetail}
            onEdit={()=>setModal({mode:'edit',symbol:selPos.symbol,qty:selPos.qty,avgPrice:selPos.avg_price})}
            onDelete={()=>setDelSym(selPos.symbol)}/>
        </div>
      )}

      {/* ─── Modals ─── */}
      {marginModal && (
        <MarginModal currentMargin={summary?.margin_balance ?? 0} onClose={()=>setMarginModal(false)}
          onSaved={()=>{fetchSum();chartCache.current={};fetchChart(chartRange,true);}}/>
      )}
      {modal && (
        <HoldingModal mode={modal.mode}
          initial={modal.symbol?{symbol:modal.symbol,qty:modal.qty!,avgPrice:modal.avgPrice!}:undefined}
          onClose={()=>setModal(null)} onSaved={onSaved}/>
      )}

      {delSym && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/70 backdrop-blur-sm p-4" onClick={()=>setDelSym(null)}>
          <div className="bg-[#1a1f2e] border border-white/10 rounded-2xl w-full max-w-xs p-5 shadow-2xl text-center" onClick={e=>e.stopPropagation()}>
            <span className="material-symbols-outlined text-red-400 text-3xl mb-3 block">delete_forever</span>
            <p className="text-sm text-white font-bold mb-1">Remove {delSym}?</p>
            <p className="text-xs text-slate-500 mb-5">This will remove {delSym} from your portfolio.</p>
            <div className="flex gap-2">
              <button onClick={()=>setDelSym(null)} className="flex-1 py-2.5 rounded-xl bg-white/[0.04] border border-white/10 text-sm font-bold text-slate-400 hover:text-white transition-colors">Cancel</button>
              <button onClick={()=>handleDelete(delSym)} disabled={deleting}
                className="flex-1 py-2.5 rounded-xl bg-red-500/15 border border-red-500/30 text-sm font-bold text-red-400 hover:bg-red-500/25 transition-colors disabled:opacity-50 flex items-center justify-center gap-1">
                {deleting && <span className="material-symbols-outlined text-sm animate-spin">progress_activity</span>}
                Remove
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default PortfolioHome;
