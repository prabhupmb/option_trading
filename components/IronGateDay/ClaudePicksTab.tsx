import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { supabase } from '../../services/supabase';
import { C } from './constants';

// ─── Types ──────────────────────────────────────────────────────
interface TradeApproval {
    id: string;
    token: string;
    symbol: string;
    action: 'BUY' | 'SELL';
    option_type: 'CALL' | 'PUT';
    tier: string;
    gate_score: number;
    entry_price: number;
    target_1: number;
    target_2: number;
    stop_loss: number;
    price_at_pick: number;
    confidence: number;
    reasoning: string;
    status: 'PENDING' | 'APPROVED' | 'REJECTED' | 'EXPIRED' | 'EXECUTED' | 'FAILED';
    created_at: string;
    expires_at: string;
    decided_at: string | null;
    decided_via: 'telegram' | 'ui' | null;
    executed_at: string | null;
    dry_run: boolean;
    fail_reason: string | null;
}

interface JudgeDecision {
    symbol: string;
    action: string;
    tier: string;
    decision: 'TAKE' | 'SKIP';
    decided_by: 'claude' | 'guard';
    confidence: number;
    reasoning: string;
    key_evidence: string[];
    decided_at: string;
}

interface ScorecardRow {
    decided_by: string;
    decision: string;
    decisions: number;
    resolved: number;
    correct_pct: number | null;
    avg_signal_pnl_pct: number | null;
}

// ─── Helpers ────────────────────────────────────────────────────
const N8N_BASE = (import.meta.env.VITE_N8N_BASE_URL as string | undefined) ?? '';

const fmtMoney = (v: number | null | undefined) =>
    v != null ? `$${v.toFixed(2)}` : '—';

const fmtPct = (v: number | null | undefined) =>
    v != null ? `${v.toFixed(1)}%` : '—';

const fmtTimeCT = (iso: string) => {
    try {
        return new Date(iso).toLocaleTimeString('en-US', { timeZone: 'America/Chicago', hour: '2-digit', minute: '2-digit', hour12: true });
    } catch { return '—'; }
};

const todayETStr = () => {
    const d = new Date(new Date().toLocaleString('en-US', { timeZone: 'America/New_York' }));
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

// ─── Countdown hook ─────────────────────────────────────────────
const useCountdown = (expiresAt: string) => {
    const [remaining, setRemaining] = useState('');
    const [expired, setExpired] = useState(false);

    useEffect(() => {
        const update = () => {
            const diff = new Date(expiresAt).getTime() - Date.now();
            if (diff <= 0) { setRemaining('0:00'); setExpired(true); return; }
            const m = Math.floor(diff / 60000);
            const s = Math.floor((diff % 60000) / 1000);
            setRemaining(`${m}:${String(s).padStart(2, '0')}`);
            setExpired(false);
        };
        update();
        const i = setInterval(update, 1000);
        return () => clearInterval(i);
    }, [expiresAt]);

    return { remaining, expired };
};

// ─── Pending Card ───────────────────────────────────────────────
const PendingCard: React.FC<{ approval: TradeApproval; onDecide: (id: string, token: string, decision: 'APPROVE' | 'REJECT') => Promise<void> }> = ({ approval, onDecide }) => {
    const { remaining, expired } = useCountdown(approval.expires_at);
    const [acting, setActing] = useState(false);

    const handleDecide = async (decision: 'APPROVE' | 'REJECT') => {
        if (decision === 'APPROVE') {
            if (!window.confirm(`Buy ${approval.symbol} ${approval.option_type}?`)) return;
        }
        setActing(true);
        try {
            await onDecide(approval.id, approval.token, decision);
        } finally {
            setActing(false);
        }
    };

    const isBuy = approval.action === 'BUY';
    const isCall = approval.option_type === 'CALL';

    return (
        <div style={{
            background: expired ? 'rgba(19,28,28,0.5)' : C.cardBg,
            border: `1px solid ${expired ? C.cardBorder : 'rgba(59,130,246,0.4)'}`,
            borderRadius: 14,
            padding: 20,
            opacity: expired ? 0.5 : 1,
            transition: 'opacity 0.3s',
        }}>
            {/* Header row */}
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14, flexWrap: 'wrap', gap: 8 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <span style={{ fontSize: 18, fontWeight: 900, fontFamily: 'JetBrains Mono, monospace', color: C.textPrimary }}>{approval.symbol}</span>
                    <span style={{
                        padding: '2px 8px', borderRadius: 6, fontSize: 10, fontWeight: 800, textTransform: 'uppercase',
                        background: isBuy ? 'rgba(34,197,94,0.15)' : 'rgba(239,68,68,0.15)',
                        color: isBuy ? C.accentGreen : C.accentRed,
                        border: `1px solid ${isBuy ? 'rgba(34,197,94,0.3)' : 'rgba(239,68,68,0.3)'}`,
                    }}>{approval.action}</span>
                    <span style={{
                        padding: '2px 8px', borderRadius: 6, fontSize: 10, fontWeight: 800, textTransform: 'uppercase',
                        background: isCall ? 'rgba(34,197,94,0.1)' : 'rgba(239,68,68,0.1)',
                        color: isCall ? C.accentGreen : C.accentRed,
                    }}>{approval.option_type}</span>
                    <span style={{
                        padding: '2px 8px', borderRadius: 6, fontSize: 10, fontWeight: 800,
                        background: approval.tier === 'A+' ? 'rgba(255,215,0,0.15)' : approval.tier === 'A' ? 'rgba(34,197,94,0.1)' : 'rgba(107,114,128,0.15)',
                        color: approval.tier === 'A+' ? C.tierAPlus : approval.tier === 'A' ? C.tierA : C.tierB,
                    }}>{approval.tier}</span>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    <span style={{ fontSize: 16 }}>⏱</span>
                    <span style={{
                        fontFamily: 'JetBrains Mono, monospace', fontSize: 14, fontWeight: 800,
                        color: expired ? C.accentRed : remaining.startsWith('0:') || remaining.startsWith('1:') ? C.accentYellow : C.textPrimary,
                    }}>{remaining}</span>
                </div>
            </div>

            {/* Price levels */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(5, 1fr)', gap: 8, marginBottom: 14 }}>
                {[
                    { label: 'Pick Price', value: approval.price_at_pick, color: C.textSecondary },
                    { label: 'Entry', value: approval.entry_price, color: C.accentYellow },
                    { label: 'T1', value: approval.target_1, color: C.accentGreen },
                    { label: 'T2', value: approval.target_2, color: C.accentGreen },
                    { label: 'SL', value: approval.stop_loss, color: C.accentRed },
                ].map(l => (
                    <div key={l.label} style={{ textAlign: 'center' }}>
                        <div style={{ fontSize: 9, fontWeight: 700, color: C.textMuted, textTransform: 'uppercase', letterSpacing: '0.08em', marginBottom: 4 }}>{l.label}</div>
                        <div style={{ fontSize: 13, fontWeight: 800, fontFamily: 'JetBrains Mono, monospace', color: l.color }}>{fmtMoney(l.value)}</div>
                    </div>
                ))}
            </div>

            {/* Confidence bar */}
            <div style={{ marginBottom: 12 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 4 }}>
                    <span style={{ fontSize: 9, fontWeight: 700, color: C.textMuted, textTransform: 'uppercase', letterSpacing: '0.08em' }}>Confidence</span>
                    <span style={{ fontSize: 11, fontWeight: 800, fontFamily: 'JetBrains Mono, monospace', color: approval.confidence >= 70 ? C.accentGreen : approval.confidence >= 50 ? C.accentYellow : C.accentRed }}>{approval.confidence}%</span>
                </div>
                <div style={{ height: 4, background: C.innerRowBg, borderRadius: 4, overflow: 'hidden' }}>
                    <div style={{
                        height: '100%', borderRadius: 4, transition: 'width 0.3s',
                        width: `${Math.min(100, approval.confidence)}%`,
                        background: approval.confidence >= 70 ? C.accentGreen : approval.confidence >= 50 ? C.accentYellow : C.accentRed,
                    }} />
                </div>
            </div>

            {/* Reasoning */}
            <p style={{ fontSize: 12, color: C.textSecondary, lineHeight: 1.5, margin: '0 0 16px' }}>{approval.reasoning || '—'}</p>

            {/* Action buttons */}
            <div style={{ display: 'flex', gap: 10 }}>
                <button
                    onClick={() => handleDecide('APPROVE')}
                    disabled={acting || expired}
                    style={{
                        flex: 1, padding: '10px 0', borderRadius: 10, border: 'none', cursor: acting || expired ? 'not-allowed' : 'pointer',
                        background: acting || expired ? C.innerRowBg : C.accentGreen, color: '#fff',
                        fontSize: 12, fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.06em',
                        opacity: acting || expired ? 0.4 : 1, transition: 'all 0.15s',
                    }}>
                    {acting ? '...' : 'Approve & Buy'}
                </button>
                <button
                    onClick={() => handleDecide('REJECT')}
                    disabled={acting || expired}
                    style={{
                        flex: 1, padding: '10px 0', borderRadius: 10,
                        border: `1px solid ${C.cardBorder}`, cursor: acting || expired ? 'not-allowed' : 'pointer',
                        background: 'transparent', color: C.textSecondary,
                        fontSize: 12, fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.06em',
                        opacity: acting || expired ? 0.4 : 1, transition: 'all 0.15s',
                    }}>
                    {acting ? '...' : 'Reject'}
                </button>
            </div>
        </div>
    );
};

// ─── Status chip ────────────────────────────────────────────────
const StatusChip: React.FC<{ status: string; dryRun?: boolean; failReason?: string | null }> = ({ status, dryRun, failReason }) => {
    const cfg: Record<string, { bg: string; color: string }> = {
        EXECUTED: { bg: 'rgba(34,197,94,0.15)', color: C.accentGreen },
        APPROVED: { bg: 'rgba(59,130,246,0.15)', color: C.blue },
        REJECTED: { bg: 'rgba(107,114,128,0.15)', color: C.textMuted },
        EXPIRED:  { bg: 'rgba(107,114,128,0.15)', color: C.textMuted },
        FAILED:   { bg: 'rgba(239,68,68,0.15)', color: C.accentRed },
        PENDING:  { bg: 'rgba(255,215,0,0.15)', color: C.accentYellow },
    };
    const s = cfg[status] || cfg.PENDING;

    return (
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
            <span style={{ padding: '2px 8px', borderRadius: 6, fontSize: 9, fontWeight: 800, background: s.bg, color: s.color, textTransform: 'uppercase' }} title={failReason || undefined}>
                {status}
            </span>
            {dryRun && status === 'EXECUTED' && (
                <span style={{ padding: '2px 6px', borderRadius: 4, fontSize: 8, fontWeight: 700, background: 'rgba(107,114,128,0.15)', color: C.textMuted, textTransform: 'uppercase' }}>DRY RUN</span>
            )}
            {status === 'FAILED' && failReason && (
                <span style={{ fontSize: 10, color: C.accentRed }} title={failReason}>⚠</span>
            )}
        </span>
    );
};

// ─── Skip card ──────────────────────────────────────────────────
const SkipCard: React.FC<{ d: JudgeDecision }> = ({ d }) => {
    const [expanded, setExpanded] = useState(false);
    return (
        <div style={{ background: C.innerRowBg, border: `1px solid ${C.cardBorder}`, borderRadius: 10, padding: '12px 16px' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6, flexWrap: 'wrap', gap: 6 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    <span style={{ fontSize: 13, fontWeight: 800, fontFamily: 'JetBrains Mono, monospace', color: C.textPrimary }}>{d.symbol}</span>
                    <span style={{ fontSize: 9, fontWeight: 700, padding: '1px 6px', borderRadius: 4, background: d.action === 'BUY' ? 'rgba(34,197,94,0.1)' : 'rgba(239,68,68,0.1)', color: d.action === 'BUY' ? C.accentGreen : C.accentRed, textTransform: 'uppercase' }}>{d.action}</span>
                    <span style={{ fontSize: 9, fontWeight: 700, color: C.textMuted }}>{d.tier}</span>
                    <span style={{ fontSize: 9, fontWeight: 700, fontFamily: 'JetBrains Mono, monospace', color: d.confidence >= 70 ? C.accentGreen : d.confidence >= 50 ? C.accentYellow : C.textMuted }}>{d.confidence}%</span>
                </div>
                <span style={{ fontSize: 9, color: C.textMuted, fontFamily: 'JetBrains Mono, monospace' }}>{fmtTimeCT(d.decided_at)}</span>
            </div>
            <p
                onClick={() => setExpanded(e => !e)}
                style={{
                    fontSize: 11, color: C.textSecondary, lineHeight: 1.5, margin: 0, cursor: 'pointer',
                    ...(expanded ? {} : { display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical' as const, overflow: 'hidden' }),
                }}
            >{d.reasoning || '—'}</p>
            {d.key_evidence && d.key_evidence.length > 0 && expanded && (
                <ul style={{ margin: '8px 0 0', paddingLeft: 16, fontSize: 10, color: C.textMuted, lineHeight: 1.6 }}>
                    {d.key_evidence.map((e, i) => <li key={i}>{e}</li>)}
                </ul>
            )}
        </div>
    );
};

// ─── Main Component ─────────────────────────────────────────────
interface Props {
    pendingCount: number;
    onPendingCountChange: (count: number) => void;
}

const ClaudePicksTab: React.FC<Props> = ({ onPendingCountChange }) => {
    const [approvals, setApprovals] = useState<TradeApproval[]>([]);
    const [decisions, setDecisions] = useState<JudgeDecision[]>([]);
    const [scorecard, setScorecard] = useState<ScorecardRow[]>([]);
    const [loading, setLoading] = useState(true);
    const [toast, setToast] = useState<{ msg: string; type: 'ok' | 'err' } | null>(null);
    const [showGuardSkips, setShowGuardSkips] = useState(false);

    const fetchAll = useCallback(async () => {
        const today = todayETStr();
        const [appRes, decRes, scRes] = await Promise.all([
            supabase.from('trade_approvals').select('*').gte('created_at', today).order('created_at', { ascending: false }),
            supabase.from('judge_decisions').select('*').gte('decided_at', today),
            supabase.from('v_judge_scorecard').select('*'),
        ]);
        if (appRes.data) setApprovals(appRes.data as TradeApproval[]);
        if (decRes.data) setDecisions(decRes.data as JudgeDecision[]);
        if (scRes.data) setScorecard(scRes.data as ScorecardRow[]);
        setLoading(false);
    }, []);

    useEffect(() => {
        fetchAll();
        const i = setInterval(fetchAll, 15_000);
        return () => clearInterval(i);
    }, [fetchAll]);

    // Notify parent of pending count
    const pending = useMemo(() => approvals.filter(a => a.status === 'PENDING'), [approvals]);
    const others = useMemo(() => approvals.filter(a => a.status !== 'PENDING'), [approvals]);

    useEffect(() => {
        onPendingCountChange(pending.length);
    }, [pending.length, onPendingCountChange]);

    // Skips
    const claudeSkips = useMemo(() => decisions.filter(d => d.decision === 'SKIP' && d.decided_by === 'claude'), [decisions]);
    const guardSkips = useMemo(() => decisions.filter(d => d.decision === 'SKIP' && d.decided_by === 'guard'), [decisions]);

    // Scorecard lookups
    const claudeTake = scorecard.find(r => r.decided_by === 'claude' && r.decision === 'TAKE');
    const claudeSkipSc = scorecard.find(r => r.decided_by === 'claude' && r.decision === 'SKIP');
    const baseline = scorecard.find(r => r.decided_by === 'baseline' && r.decision === 'ALL_SIGNALS');

    const handleDecide = async (id: string, token: string, decision: 'APPROVE' | 'REJECT') => {
        try {
            const url = `${N8N_BASE}/webhook/tk-claude-approve?id=${encodeURIComponent(id)}&t=${encodeURIComponent(token)}&d=${decision}&via=ui&format=json`;
            const res = await fetch(url);
            const json = await res.json();
            setToast({ msg: json.message || (json.ok ? 'Done!' : 'Failed'), type: json.ok ? 'ok' : 'err' });
            fetchAll();
        } catch {
            setToast({ msg: 'Network error', type: 'err' });
        }
        setTimeout(() => setToast(null), 4000);
    };

    // Toast auto-clear
    useEffect(() => {
        if (!toast) return;
        const t = setTimeout(() => setToast(null), 4000);
        return () => clearTimeout(t);
    }, [toast]);

    if (loading) {
        return (
            <div style={{ textAlign: 'center', padding: '60px 20px' }}>
                <div style={{ width: 28, height: 28, border: `3px solid ${C.cardBorder}`, borderTop: `3px solid ${C.blue}`, borderRadius: '50%', margin: '0 auto 12px', animation: 'igd-skeleton 1.2s infinite' }} />
                <p style={{ fontSize: 12, color: C.textMuted }}>Loading Claude Picks...</p>
            </div>
        );
    }

    return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
            {/* Toast */}
            {toast && (
                <div style={{
                    position: 'fixed', top: 20, right: 20, zIndex: 1000,
                    padding: '10px 18px', borderRadius: 10,
                    background: toast.type === 'ok' ? 'rgba(34,197,94,0.15)' : 'rgba(239,68,68,0.15)',
                    border: `1px solid ${toast.type === 'ok' ? 'rgba(34,197,94,0.5)' : 'rgba(239,68,68,0.5)'}`,
                    color: toast.type === 'ok' ? C.accentGreen : C.accentRed,
                    fontSize: 12, fontWeight: 700, animation: 'igd-toast-in 0.3s ease',
                    backdropFilter: 'blur(8px)', boxShadow: '0 4px 20px rgba(0,0,0,0.4)',
                }}>{toast.msg}</div>
            )}

            {/* D) Scorecard strip */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', gap: 10 }}>
                {[
                    { label: 'Claude TAKE', value: fmtPct(claudeTake?.correct_pct), sub: `${claudeTake?.resolved ?? 0} resolved`, color: C.accentGreen },
                    { label: 'Baseline ALL', value: fmtPct(baseline?.correct_pct), sub: `${baseline?.resolved ?? 0} resolved`, color: C.textSecondary },
                    { label: 'Claude SKIP', value: fmtPct(claudeSkipSc?.correct_pct), sub: `${claudeSkipSc?.resolved ?? 0} resolved`, color: C.accentYellow },
                    { label: 'Avg PnL (TAKE)', value: claudeTake?.avg_signal_pnl_pct != null ? `${claudeTake.avg_signal_pnl_pct.toFixed(1)}%` : '—', sub: `${claudeTake?.decisions ?? 0} picks`, color: C.blue },
                ].map(c => (
                    <div key={c.label} style={{ background: C.cardBg, border: `1px solid ${C.cardBorder}`, borderRadius: 10, padding: '12px 16px' }}>
                        <div style={{ fontSize: 9, fontWeight: 700, color: C.textMuted, textTransform: 'uppercase', letterSpacing: '0.08em', marginBottom: 4 }}>{c.label}</div>
                        <div style={{ fontSize: 20, fontWeight: 900, fontFamily: 'JetBrains Mono, monospace', color: c.color, lineHeight: 1 }}>{c.value}</div>
                        <div style={{ fontSize: 9, color: C.textMuted, marginTop: 4 }}>{c.sub}</div>
                    </div>
                ))}
            </div>

            {/* A) Waiting for you — PENDING */}
            <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 12 }}>
                    <span style={{ fontSize: 14 }}>🔔</span>
                    <h3 style={{ margin: 0, fontSize: 13, fontWeight: 800, color: C.textPrimary, textTransform: 'uppercase', letterSpacing: '0.06em' }}>
                        Waiting for you
                    </h3>
                    {pending.length > 0 && (
                        <span style={{ fontSize: 11, fontWeight: 900, fontFamily: 'JetBrains Mono, monospace', background: 'rgba(59,130,246,0.2)', color: C.blue, padding: '1px 8px', borderRadius: 10 }}>{pending.length}</span>
                    )}
                </div>
                {pending.length === 0 ? (
                    <div style={{ background: C.cardBg, border: `1px solid ${C.cardBorder}`, borderRadius: 12, padding: '40px 20px', textAlign: 'center' }}>
                        <span style={{ fontSize: 28, display: 'block', marginBottom: 8 }}>🤖</span>
                        <p style={{ margin: 0, fontSize: 12, color: C.textMuted }}>No picks waiting. Claude checks every 15 min during market hours.</p>
                    </div>
                ) : (
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(360px, 1fr))', gap: 12 }}>
                        {pending.map(a => <PendingCard key={a.id} approval={a} onDecide={handleDecide} />)}
                    </div>
                )}
            </div>

            {/* B) Today's picks — non-pending */}
            {others.length > 0 && (
                <div>
                    <h3 style={{ margin: '0 0 10px', fontSize: 13, fontWeight: 800, color: C.textPrimary, textTransform: 'uppercase', letterSpacing: '0.06em' }}>
                        Today's Picks
                        <span style={{ fontSize: 11, fontWeight: 700, color: C.textMuted, marginLeft: 8 }}>{others.length}</span>
                    </h3>
                    <div style={{ background: C.cardBg, border: `1px solid ${C.cardBorder}`, borderRadius: 12, overflow: 'hidden' }}>
                        <table style={{ width: '100%', borderCollapse: 'collapse', fontVariantNumeric: 'tabular-nums' }}>
                            <thead>
                                <tr style={{ borderBottom: `1px solid ${C.cardBorder}`, background: C.innerRowBg }}>
                                    {['Symbol', 'Action', 'Type', 'Tier', 'Status', 'Via', 'Picked', 'Decided'].map(h => (
                                        <th key={h} style={{ padding: '8px 12px', fontSize: 9, fontWeight: 700, color: C.textMuted, textTransform: 'uppercase', letterSpacing: '0.08em', textAlign: 'left' }}>{h}</th>
                                    ))}
                                </tr>
                            </thead>
                            <tbody>
                                {others.map(a => (
                                    <tr key={a.id} style={{ borderBottom: `1px solid ${C.cardBorder}` }}>
                                        <td style={{ padding: '8px 12px', fontSize: 13, fontWeight: 800, fontFamily: 'JetBrains Mono, monospace', color: C.textPrimary }}>{a.symbol}</td>
                                        <td style={{ padding: '8px 12px' }}>
                                            <span style={{ fontSize: 9, fontWeight: 700, color: a.action === 'BUY' ? C.accentGreen : C.accentRed, textTransform: 'uppercase' }}>{a.action}</span>
                                        </td>
                                        <td style={{ padding: '8px 12px', fontSize: 10, color: C.textSecondary }}>{a.option_type}</td>
                                        <td style={{ padding: '8px 12px', fontSize: 10, fontWeight: 700, color: a.tier === 'A+' ? C.tierAPlus : a.tier === 'A' ? C.tierA : C.tierB }}>{a.tier}</td>
                                        <td style={{ padding: '8px 12px' }}><StatusChip status={a.status} dryRun={a.dry_run} failReason={a.fail_reason} /></td>
                                        <td style={{ padding: '8px 12px' }}>
                                            {a.decided_via === 'telegram' ? <span title="Telegram" style={{ fontSize: 14 }}>📱</span>
                                                : a.decided_via === 'ui' ? <span title="UI" style={{ fontSize: 14 }}>🖥</span>
                                                : <span style={{ color: C.textMuted }}>—</span>}
                                        </td>
                                        <td style={{ padding: '8px 12px', fontSize: 10, fontFamily: 'JetBrains Mono, monospace', color: C.textMuted }}>{fmtTimeCT(a.created_at)}</td>
                                        <td style={{ padding: '8px 12px', fontSize: 10, fontFamily: 'JetBrains Mono, monospace', color: C.textMuted }}>{a.decided_at ? fmtTimeCT(a.decided_at) : '—'}</td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                </div>
            )}

            {/* C) Claude's skips */}
            {(claudeSkips.length > 0 || guardSkips.length > 0) && (
                <div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 10 }}>
                        <h3 style={{ margin: 0, fontSize: 13, fontWeight: 800, color: C.textPrimary, textTransform: 'uppercase', letterSpacing: '0.06em' }}>
                            Claude's Skips
                            <span style={{ fontSize: 11, fontWeight: 700, color: C.textMuted, marginLeft: 8 }}>{claudeSkips.length}</span>
                        </h3>
                        {guardSkips.length > 0 && (
                            <button
                                onClick={() => setShowGuardSkips(v => !v)}
                                style={{ fontSize: 10, fontWeight: 700, color: C.textMuted, background: 'none', border: `1px solid ${C.cardBorder}`, borderRadius: 6, padding: '3px 10px', cursor: 'pointer' }}
                            >
                                {showGuardSkips ? 'Hide' : 'Show'} guard skips ({guardSkips.length})
                            </button>
                        )}
                    </div>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                        {claudeSkips.map((d, i) => <SkipCard key={`c-${i}`} d={d} />)}
                        {showGuardSkips && guardSkips.map((d, i) => <SkipCard key={`g-${i}`} d={d} />)}
                    </div>
                </div>
            )}
        </div>
    );
};

export default ClaudePicksTab;
