import React, { useState, useEffect, useCallback, useRef } from 'react';
import { supabase } from '../services/supabase';
import { PLAN, openStripe as openStripeCheckout, pollForUpgrade, isPaypalVisible, startPaypal } from '../services/billing';

/* ── Colors (Iron Gate palette) ────────────────── */
const C = {
  pageBg: '#0D1414',
  cardBg: '#131C1C',
  cardBorder: '#1F2A2A',
  innerRowBg: '#182222',
  textPrimary: '#E0F0E0',
  textSecondary: '#7A8C8C',
  textMuted: '#4A5959',
  accentGreen: '#22C55E',
  accentRed: '#EF4444',
  amber: '#F59E0B',
  blue: '#3B82F6',
} as const;

/* ── Upgrade request interface ───────────────── */
interface UpgradeReq {
  id: number;
  status: string;
  requested_level: string | null;
  message: string | null;
  review_note: string | null;
  created_at: string;
  reviewed_at: string | null;
}

/* ── Time ago helper ─────────────────────────── */
function timeAgo(dateStr: string): string {
  const ms = Date.now() - new Date(dateStr).getTime();
  const mins = Math.floor(ms / 60000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  return `${days}d ago`;
}

/* ── Props ────────────────────────────────────── */
interface Props {
  onSignOut: () => void;
  userEmail?: string;
  userId?: string;
  fullName?: string;
}

/* ══════════════════════════════════════════════════
   Trial Expired Page
   ══════════════════════════════════════════════════ */
const TrialExpiredPage: React.FC<Props> = ({ onSignOut, userEmail, userId, fullName }) => {
  const [request, setRequest] = useState<UpgradeReq | null>(null);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState('');
  const [contactPref, setContactPref] = useState<'email' | 'in-app'>('in-app');
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState('');
  const [editingNote, setEditingNote] = useState(false);
  const [noteText, setNoteText] = useState('');
  const [upgraded, setUpgraded] = useState(false);
  const [paypalBusy, setPaypalBusy] = useState(false);
  const [payError, setPayError] = useState('');
  const pollCleanup = useRef<(() => void) | null>(null);
  const showPaypal = isPaypalVisible();
  /* ── Fetch latest request ──────────────────── */
  const fetchRequest = useCallback(async () => {
    if (!userId) { setLoading(false); return; }
    const { data } = await supabase
      .from('upgrade_requests')
      .select('id, status, requested_level, message, review_note, created_at, reviewed_at')
      .eq('user_id', userId)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();
    setRequest(data as UpgradeReq | null);
    setLoading(false);
  }, [userId]);

  useEffect(() => { fetchRequest(); }, [fetchRequest]);

  /* ── Realtime subscription on upgrade_requests ── */
  useEffect(() => {
    if (!userId) return;
    const chan = supabase.channel('upgrade-req-rt')
      .on('postgres_changes', {
        event: '*',
        schema: 'public',
        table: 'upgrade_requests',
        filter: `user_id=eq.${userId}`,
      }, () => { fetchRequest(); })
      .subscribe();
    return () => { supabase.removeChannel(chan); };
  }, [userId, fetchRequest]);

  /* ── Poll access_level on window focus (Stripe return) ── */
  useEffect(() => {
    if (!userEmail) return;
    const checkAccess = async () => {
      const { data } = await supabase
        .from('users')
        .select('access_level')
        .eq('email', userEmail)
        .maybeSingle();
      if (data?.access_level === 'trade') {
        window.location.reload();
      }
    };
    window.addEventListener('focus', checkAccess);
    return () => window.removeEventListener('focus', checkAccess);
  }, [userEmail]);

  /* ── Send request ──────────────────────────── */
  const handleSendRequest = async () => {
    if (!userId) return;
    setSending(true);
    setSendError('');
    try {
      const { data: existing } = await supabase.from('upgrade_requests')
        .select('id').eq('user_id', userId).eq('status', 'pending')
        .limit(1).maybeSingle();
      if (existing) { await fetchRequest(); setSending(false); return; }

      const msgParts: string[] = [];
      if (message.trim()) msgParts.push(message.trim());
      msgParts.push(`[Contact preference: ${contactPref}]`);
      const fullMsg = msgParts.join('\n\n');

      const { error } = await supabase.from('upgrade_requests').insert({
        user_id: userId,
        email: userEmail || null,
        full_name: fullName || null,
        current_level: 'signal',
        requested_level: 'trade',
        request_source: 'trial_expired_v2',
        message: fullMsg,
        status: 'pending',
      });
      if (error) throw error;
      setMessage('');
      await fetchRequest();
    } catch (e: any) {
      setSendError(e.message || 'Failed to send');
    } finally {
      setSending(false);
    }
  };

  /* ── Update note on pending request ────────── */
  const handleUpdateNote = async () => {
    if (!request) return;
    setSending(true);
    await supabase.from('upgrade_requests')
      .update({ message: noteText.trim() || request.message })
      .eq('id', request.id);
    setEditingNote(false);
    await fetchRequest();
    setSending(false);
  };

  /* ── Cleanup poll on unmount ──────────────── */
  useEffect(() => { return () => { pollCleanup.current?.(); }; }, []);

  const startPolling = () => {
    if (userEmail && !pollCleanup.current) {
      pollCleanup.current = pollForUpgrade(userEmail, () => setUpgraded(true));
    }
  };

  /* ── Open Stripe checkout ──────────────────── */
  const openStripe = () => {
    setPayError('');
    openStripeCheckout(userId, userEmail);
    startPolling();
  };

  /* ── Open PayPal checkout ──────────────────── */
  const handlePaypal = async () => {
    setPayError('');
    setPaypalBusy(true);
    try {
      await startPaypal();
    } catch (e: any) {
      setPayError(e.message || "PayPal isn't available right now. Please pay by card.");
      setPaypalBusy(false);
    }
  };

  /* ── Derive request state ──────────────────── */
  const reqStatus = request?.status;
  const isPending = reqStatus === 'pending';
  const isApproved = reqStatus === 'approved' || reqStatus === 'paid';
  const isDeclined = reqStatus === 'rejected' || reqStatus === 'declined';
  const showRequestForm = !request || isDeclined;

  if (upgraded) {
    return (
      <div style={{
        minHeight: '100vh', background: C.pageBg, color: C.textPrimary,
        fontFamily: 'Inter, sans-serif', display: 'flex', flexDirection: 'column',
        alignItems: 'center', justifyContent: 'center', padding: '40px 16px',
      }}>
        <div style={{
          background: C.cardBg, border: `1px solid ${C.cardBorder}`, borderRadius: 16,
          padding: '40px 32px', maxWidth: 420, width: '100%', textAlign: 'center',
        }}>
          <div style={{
            width: 64, height: 64, borderRadius: '50%', margin: '0 auto 20px',
            background: 'rgba(34,197,94,0.15)', display: 'flex', alignItems: 'center', justifyContent: 'center',
          }}>
            <span className="material-symbols-outlined" style={{ color: C.accentGreen, fontSize: 36 }}>check_circle</span>
          </div>
          <div style={{ fontSize: 20, fontWeight: 900, color: C.accentGreen, marginBottom: 8 }}>You're upgraded!</div>
          <div style={{ fontSize: 13, color: C.textSecondary, marginBottom: 24 }}>Welcome to TradingKarna Pro.</div>
          <button
            onClick={() => window.location.reload()}
            style={{
              width: '100%', padding: '14px 0', borderRadius: 10, border: 'none', cursor: 'pointer',
              background: C.accentGreen, color: '#000', fontSize: 14, fontWeight: 800,
            }}
          >
            Reload
          </button>
        </div>
      </div>
    );
  }

  return (
    <div style={{
      minHeight: '100vh', background: C.pageBg, color: C.textPrimary,
      fontFamily: 'Inter, sans-serif', display: 'flex', flexDirection: 'column',
      alignItems: 'center', padding: '40px 16px 60px',
    }}>
      <style>{`@import url('https://fonts.googleapis.com/css2?family=JetBrains+Mono:wght@400;700;900&display=swap');`}</style>

      <div style={{ width: '100%', maxWidth: 720, display: 'flex', flexDirection: 'column', gap: 24 }}>

        {/* ── 1. Header ──────────────────────────── */}
        <div style={{ textAlign: 'center' }}>
          <div style={{
            width: 64, height: 64, borderRadius: 16, margin: '0 auto 16px',
            background: 'rgba(245,158,11,0.12)', border: '1px solid rgba(245,158,11,0.3)',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
          }}>
            <span className="material-symbols-outlined" style={{ color: C.amber, fontSize: 32 }}>timer_off</span>
          </div>
          <h1 style={{ margin: '0 0 8px', fontSize: 24, fontWeight: 900, letterSpacing: '-0.02em' }}>
            Your 15-day free trial has ended
          </h1>
          <p style={{ margin: 0, fontSize: 13, color: C.textSecondary, maxWidth: 480, marginLeft: 'auto', marginRight: 'auto' }}>
            Upgrade to Pro for AI forecasts, signal alerts, dip-buy levels, pivot points, and full portfolio tracking.
          </p>
        </div>

        {/* ── 2. Plan card ────────────────────────── */}
        <div style={{
          background: C.cardBg, border: `1px solid ${C.cardBorder}`,
          borderRadius: 14, padding: '24px 20px',
          display: 'flex', flexDirection: 'column', gap: 16,
        }}>
          <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
            <div style={{ fontSize: 14, fontWeight: 800, color: C.textPrimary, letterSpacing: '-0.01em' }}>
              {PLAN.label}
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 2 }}>
              <div style={{ display: 'flex', alignItems: 'baseline', gap: 4 }}>
                <span style={{ fontSize: 32, fontWeight: 900, fontFamily: 'JetBrains Mono, monospace', color: C.textPrimary }}>
                  {PLAN.price}
                </span>
                <span style={{ fontSize: 13, color: C.textMuted }}>{PLAN.period}</span>
              </div>
              <span style={{ fontSize: 10, fontWeight: 700, color: C.amber, textTransform: 'uppercase', letterSpacing: '0.04em' }}>Introductory price</span>
              <span style={{ fontSize: 10, color: C.textMuted }}>Planned regular price {PLAN.regularPrice}/month</span>
            </div>
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px 20px' }}>
            {PLAN.features.map(f => (
              <span key={f} style={{ fontSize: 12, color: C.textSecondary, display: 'flex', alignItems: 'center', gap: 6 }}>
                <span style={{ color: C.accentGreen, fontSize: 14 }}>{'\u2713'}</span>{f}
              </span>
            ))}
          </div>
          <button
            onClick={openStripe}
            disabled={paypalBusy}
            style={{
              width: '100%', padding: '14px 0', borderRadius: 10, border: 'none',
              cursor: paypalBusy ? 'wait' : 'pointer',
              background: C.accentGreen, color: '#000',
              fontSize: 14, fontWeight: 800, letterSpacing: '0.02em',
              transition: 'opacity 0.15s',
              opacity: paypalBusy ? 0.5 : 1,
            }}
            onMouseEnter={e => { if (!paypalBusy) e.currentTarget.style.opacity = '0.85'; }}
            onMouseLeave={e => { e.currentTarget.style.opacity = paypalBusy ? '0.5' : '1'; }}
          >
            {paypalBusy ? 'Opening PayPal...' : `Pay with card \u2014 ${PLAN.price}${PLAN.period}`}
          </button>
          {showPaypal && (
            <button
              onClick={handlePaypal}
              disabled={paypalBusy}
              style={{
                width: '100%', padding: '14px 0', borderRadius: 10, border: 'none',
                cursor: paypalBusy ? 'wait' : 'pointer',
                background: '#FFC439', color: '#000',
                fontSize: 14, fontWeight: 800, letterSpacing: '0.02em',
                transition: 'opacity 0.15s',
                opacity: paypalBusy ? 0.5 : 1,
              }}
              onMouseEnter={e => { if (!paypalBusy) e.currentTarget.style.opacity = '0.85'; }}
              onMouseLeave={e => { e.currentTarget.style.opacity = paypalBusy ? '0.5' : '1'; }}
            >
              {paypalBusy ? 'Opening PayPal...' : `Pay with PayPal \u2014 ${PLAN.price}${PLAN.period}`}
            </button>
          )}
          {payError && (
            <div style={{ fontSize: 11, color: C.accentRed, textAlign: 'center' }}>{payError}</div>
          )}
        </div>

        {/* ── 3. Divider ─────────────────────────── */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
          <div style={{ flex: 1, height: 1, background: C.cardBorder }} />
          <span style={{ fontSize: 11, fontWeight: 700, color: C.textMuted, textTransform: 'uppercase', letterSpacing: '0.08em', whiteSpace: 'nowrap' }}>
            or talk to the admin
          </span>
          <div style={{ flex: 1, height: 1, background: C.cardBorder }} />
        </div>

        {/* ── 4. Request card ────────────────────── */}
        <div style={{ background: C.cardBg, border: `1px solid ${C.cardBorder}`, borderRadius: 14, padding: '20px 22px' }}>

          {loading ? (
            <div style={{ textAlign: 'center', padding: 20, color: C.textMuted, fontSize: 12 }}>Loading...</div>

          ) : isApproved ? (
            /* ── Approved / Paid ── */
            <div style={{ textAlign: 'center', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 12, padding: '12px 0' }}>
              <div style={{
                width: 48, height: 48, borderRadius: '50%',
                background: 'rgba(34,197,94,0.15)', display: 'flex', alignItems: 'center', justifyContent: 'center',
              }}>
                <span className="material-symbols-outlined" style={{ color: C.accentGreen, fontSize: 28 }}>check_circle</span>
              </div>
              <div>
                <div style={{ fontSize: 16, fontWeight: 800, color: C.accentGreen, marginBottom: 4 }}>
                  You{'\u2019'}re approved!
                </div>
                <div style={{ fontSize: 12, color: C.textSecondary }}>Your access has been upgraded. Welcome back.</div>
              </div>
              <button
                onClick={() => window.location.reload()}
                style={{
                  padding: '10px 32px', borderRadius: 10, border: 'none', cursor: 'pointer',
                  background: C.accentGreen, color: '#000', fontSize: 13, fontWeight: 800,
                }}
              >
                Enter app
              </button>
            </div>

          ) : isPending ? (
            /* ── Pending ── */
            <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
              {/* Step tracker */}
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 0 }}>
                {/* Step 1: Sent */}
                <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4 }}>
                  <div style={{
                    width: 28, height: 28, borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center',
                    background: 'rgba(34,197,94,0.15)', border: `2px solid ${C.accentGreen}`,
                  }}>
                    <span className="material-symbols-outlined" style={{ color: C.accentGreen, fontSize: 16 }}>check</span>
                  </div>
                  <span style={{ fontSize: 9, fontWeight: 700, color: C.accentGreen, textTransform: 'uppercase', letterSpacing: '0.06em' }}>Sent</span>
                </div>
                <div style={{ width: 48, height: 2, background: C.accentGreen, margin: '0 8px', marginBottom: 16 }} />
                {/* Step 2: Under review */}
                <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4 }}>
                  <div style={{
                    width: 28, height: 28, borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center',
                    background: 'rgba(59,130,246,0.15)', border: `2px solid ${C.blue}`,
                  }}>
                    <span className="material-symbols-outlined" style={{ color: C.blue, fontSize: 14 }}>hourglass_top</span>
                  </div>
                  <span style={{ fontSize: 9, fontWeight: 700, color: C.blue, textTransform: 'uppercase', letterSpacing: '0.06em' }}>Under review</span>
                </div>
                <div style={{ width: 48, height: 2, background: C.cardBorder, margin: '0 8px', marginBottom: 16 }} />
                {/* Step 3: Decision */}
                <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4 }}>
                  <div style={{
                    width: 28, height: 28, borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center',
                    background: C.innerRowBg, border: `2px solid ${C.cardBorder}`,
                  }}>
                    <span style={{ width: 8, height: 8, borderRadius: '50%', background: C.textMuted, display: 'block' }} />
                  </div>
                  <span style={{ fontSize: 9, fontWeight: 700, color: C.textMuted, textTransform: 'uppercase', letterSpacing: '0.06em' }}>Decision</span>
                </div>
              </div>

              {/* Submitted message */}
              {request!.message && (
                <div style={{ background: C.innerRowBg, borderRadius: 8, padding: '10px 14px' }}>
                  <div style={{ fontSize: 9, fontWeight: 700, color: C.textMuted, textTransform: 'uppercase', letterSpacing: '0.08em', marginBottom: 4 }}>Your message</div>
                  <div style={{ fontSize: 12, color: C.textSecondary, lineHeight: 1.5, whiteSpace: 'pre-wrap' }}>{request!.message}</div>
                </div>
              )}

              {/* Timestamp + add note */}
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
                <span style={{ fontSize: 11, color: C.textMuted }}>
                  Sent {timeAgo(request!.created_at)} · Usually reviewed within 24 hours
                </span>
                {!editingNote ? (
                  <button
                    onClick={() => { setEditingNote(true); setNoteText(request!.message || ''); }}
                    style={{
                      padding: '5px 12px', borderRadius: 8, fontSize: 10, fontWeight: 700,
                      border: `1px solid ${C.cardBorder}`, background: C.innerRowBg,
                      color: C.textSecondary, cursor: 'pointer',
                    }}
                  >
                    Add a note
                  </button>
                ) : (
                  <div style={{ display: 'flex', gap: 6 }}>
                    <button onClick={handleUpdateNote} disabled={sending} style={{
                      padding: '5px 12px', borderRadius: 8, fontSize: 10, fontWeight: 700,
                      border: '1px solid rgba(34,197,94,0.4)', background: 'rgba(34,197,94,0.1)',
                      color: C.accentGreen, cursor: 'pointer', opacity: sending ? 0.5 : 1,
                    }}>Save</button>
                    <button onClick={() => setEditingNote(false)} style={{
                      padding: '5px 12px', borderRadius: 8, fontSize: 10, fontWeight: 700,
                      border: `1px solid ${C.cardBorder}`, background: C.innerRowBg,
                      color: C.textMuted, cursor: 'pointer',
                    }}>Cancel</button>
                  </div>
                )}
              </div>
              {editingNote && (
                <textarea
                  value={noteText}
                  onChange={e => setNoteText(e.target.value.slice(0, 500))}
                  rows={3}
                  style={{
                    width: '100%', padding: '10px 12px', borderRadius: 8, resize: 'vertical',
                    border: `1px solid ${C.cardBorder}`, background: C.innerRowBg,
                    color: C.textPrimary, fontSize: 12, fontFamily: 'Inter, sans-serif',
                    outline: 'none', boxSizing: 'border-box',
                  }}
                  placeholder="Add a note to your request..."
                />
              )}
            </div>

          ) : showRequestForm ? (
            /* ── New request / Declined re-send ── */
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              {isDeclined && request?.review_note && (
                <div style={{ background: 'rgba(239,68,68,0.08)', border: '1px solid rgba(239,68,68,0.25)', borderRadius: 8, padding: '10px 14px' }}>
                  <div style={{ fontSize: 9, fontWeight: 700, color: C.accentRed, textTransform: 'uppercase', letterSpacing: '0.08em', marginBottom: 4 }}>Admin response</div>
                  <div style={{ fontSize: 12, color: C.textSecondary, lineHeight: 1.5 }}>{request.review_note}</div>
                </div>
              )}
              <div>
                <label style={{ fontSize: 10, fontWeight: 700, color: C.textMuted, textTransform: 'uppercase', letterSpacing: '0.08em', display: 'block', marginBottom: 6 }}>
                  Tell the admin about your trading / why you{'\u2019'}d like access
                  <span style={{ fontWeight: 400, textTransform: 'none', letterSpacing: 'normal', marginLeft: 6 }}>(optional)</span>
                </label>
                <textarea
                  value={message}
                  onChange={e => setMessage(e.target.value.slice(0, 500))}
                  rows={3}
                  maxLength={500}
                  placeholder="I've been trading for 2 years, mostly swing trades on tech stocks..."
                  style={{
                    width: '100%', padding: '10px 12px', borderRadius: 8, resize: 'vertical',
                    border: `1px solid ${C.cardBorder}`, background: C.innerRowBg,
                    color: C.textPrimary, fontSize: 12, fontFamily: 'Inter, sans-serif',
                    outline: 'none', boxSizing: 'border-box',
                  }}
                />
                <div style={{ fontSize: 9, color: C.textMuted, textAlign: 'right', marginTop: 4 }}>{message.length}/500</div>
              </div>

              {/* Contact preference */}
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <span style={{ fontSize: 10, fontWeight: 700, color: C.textMuted, textTransform: 'uppercase', letterSpacing: '0.08em' }}>Reply via</span>
                {(['email', 'in-app'] as const).map(opt => (
                  <button key={opt} onClick={() => setContactPref(opt)} style={{
                    padding: '4px 12px', borderRadius: 20, fontSize: 10, fontWeight: 700, cursor: 'pointer',
                    border: `1px solid ${contactPref === opt ? 'rgba(59,130,246,0.5)' : C.cardBorder}`,
                    background: contactPref === opt ? 'rgba(59,130,246,0.1)' : C.innerRowBg,
                    color: contactPref === opt ? C.blue : C.textSecondary,
                    transition: 'all 0.15s', textTransform: 'capitalize',
                  }}>
                    {opt === 'email' ? 'Email' : 'In-app'}
                  </button>
                ))}
              </div>

              {sendError && <div style={{ fontSize: 11, color: C.accentRed }}>{sendError}</div>}

              <button
                onClick={handleSendRequest}
                disabled={sending}
                style={{
                  width: '100%', padding: '12px 0', borderRadius: 10, border: 'none', cursor: 'pointer',
                  background: C.amber, color: '#000', fontSize: 13, fontWeight: 800,
                  opacity: sending ? 0.5 : 1, transition: 'opacity 0.15s',
                }}
              >
                {sending ? 'Sending...' : isDeclined ? 'Resend request' : 'Send request'}
              </button>
            </div>
          ) : null}
        </div>

        {/* ── 5. Chat with Admin button ──────────── */}
        <button
          onClick={() => window.dispatchEvent(new CustomEvent('open-ask-admin'))}
          style={{
            width: '100%', padding: '14px 0', borderRadius: 12,
            border: '1px solid rgba(5,150,105,0.4)', background: 'rgba(5,150,105,0.08)',
            color: '#34D399', fontSize: 13, fontWeight: 700, cursor: 'pointer',
            display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8,
            transition: 'background 0.15s',
          }}
          onMouseEnter={e => (e.currentTarget.style.background = 'rgba(5,150,105,0.15)')}
          onMouseLeave={e => (e.currentTarget.style.background = 'rgba(5,150,105,0.08)')}
        >
          <span className="material-symbols-outlined" style={{ fontSize: 18 }}>chat</span>
          Chat with Admin
        </button>

        {/* ── 6. Footer ──────────────────────────── */}
        <div style={{ textAlign: 'center', paddingTop: 8, borderTop: `1px solid ${C.cardBorder}` }}>
          {userEmail && (
            <p style={{ margin: '0 0 8px', fontSize: 11, color: C.textMuted }}>
              Signed in as <span style={{ color: C.textSecondary, fontWeight: 600 }}>{userEmail}</span>
            </p>
          )}
          <button
            onClick={onSignOut}
            style={{
              background: 'none', border: 'none', cursor: 'pointer', padding: '6px 16px',
              color: C.textMuted, fontSize: 12, fontWeight: 600, transition: 'color 0.15s',
            }}
            onMouseEnter={e => (e.currentTarget.style.color = C.textSecondary)}
            onMouseLeave={e => (e.currentTarget.style.color = C.textMuted)}
          >
            Sign out & switch account
          </button>
        </div>
      </div>
    </div>
  );
};

export default TrialExpiredPage;
