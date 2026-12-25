import React, { useState, useEffect, useRef } from 'react';
import { PLAN, openStripe, pollForUpgrade, isPaypalVisible, startPaypal } from '../services/billing';

interface Props {
  open: boolean;
  onClose: () => void;
  userId?: string;
  userEmail?: string;
  trialDaysLeft?: number;
}

const UpgradeModal: React.FC<Props> = ({ open, onClose, userId, userEmail, trialDaysLeft }) => {
  const [upgraded, setUpgraded] = useState(false);
  const [paypalBusy, setPaypalBusy] = useState(false);
  const [payError, setPayError] = useState('');
  const pollCleanup = useRef<(() => void) | null>(null);
  const showPaypal = isPaypalVisible();

  useEffect(() => {
    if (!open) {
      pollCleanup.current?.();
      pollCleanup.current = null;
      setUpgraded(false);
      setPaypalBusy(false);
      setPayError('');
    }
  }, [open]);

  useEffect(() => {
    return () => { pollCleanup.current?.(); };
  }, []);

  if (!open) return null;

  const startPolling = () => {
    if (userEmail && !pollCleanup.current) {
      pollCleanup.current = pollForUpgrade(userEmail, () => setUpgraded(true));
    }
  };

  const handleCard = () => {
    setPayError('');
    openStripe(userId, userEmail);
    startPolling();
  };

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

  const handleChatAdmin = () => {
    onClose();
    window.dispatchEvent(new CustomEvent('open-ask-admin'));
  };

  const busy = paypalBusy;

  if (upgraded) {
    return (
      <div style={{
        position: 'fixed', inset: 0, zIndex: 9999,
        background: 'rgba(0,0,0,0.7)', backdropFilter: 'blur(4px)',
        display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16,
      }} onClick={onClose}>
        <div onClick={e => e.stopPropagation()} style={{
          background: '#131C1C', border: '1px solid #1F2A2A', borderRadius: 16,
          padding: '32px 28px', maxWidth: 420, width: '100%', textAlign: 'center',
        }}>
          <div style={{
            width: 56, height: 56, borderRadius: '50%', margin: '0 auto 16px',
            background: 'rgba(34,197,94,0.15)', display: 'flex', alignItems: 'center', justifyContent: 'center',
          }}>
            <span className="material-symbols-outlined" style={{ color: '#22C55E', fontSize: 32 }}>check_circle</span>
          </div>
          <div style={{ fontSize: 18, fontWeight: 900, color: '#22C55E', marginBottom: 8 }}>You're upgraded!</div>
          <div style={{ fontSize: 13, color: '#7A8C8C', marginBottom: 20 }}>Welcome to TradingKarna Pro.</div>
          <button
            onClick={() => window.location.reload()}
            style={{
              width: '100%', padding: '12px 0', borderRadius: 10, border: 'none', cursor: 'pointer',
              background: '#22C55E', color: '#000', fontSize: 14, fontWeight: 800,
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
      position: 'fixed', inset: 0, zIndex: 9999,
      background: 'rgba(0,0,0,0.7)', backdropFilter: 'blur(4px)',
      display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16,
    }} onClick={onClose}>
      <div onClick={e => e.stopPropagation()} style={{
        background: '#131C1C', border: '1px solid #1F2A2A', borderRadius: 16,
        padding: '28px 24px', maxWidth: 440, width: '100%',
        display: 'flex', flexDirection: 'column', gap: 16,
      }}>
        {/* Close */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div style={{ fontSize: 18, fontWeight: 900, color: '#E0F0E0', letterSpacing: '-0.02em' }}>
            Upgrade to Pro
          </div>
          <button onClick={onClose} style={{ background: 'none', border: 'none', color: '#4A5959', fontSize: 20, cursor: 'pointer' }}>&times;</button>
        </div>

        {/* Trial text */}
        {trialDaysLeft != null && trialDaysLeft > 0 && (
          <div style={{ fontSize: 12, color: '#7A8C8C', lineHeight: 1.5 }}>
            Your trial has <span style={{ color: '#F59E0B', fontWeight: 700 }}>{trialDaysLeft} {trialDaysLeft === 1 ? 'day' : 'days'}</span> left. Billing starts today.
          </div>
        )}

        {/* Plan card */}
        <div style={{
          background: '#182222', border: '1px solid #1F2A2A', borderRadius: 12,
          padding: '18px 16px', display: 'flex', flexDirection: 'column', gap: 12,
        }}>
          <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
            <div style={{ fontSize: 13, fontWeight: 800, color: '#E0F0E0' }}>{PLAN.label}</div>
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 2 }}>
              <div style={{ display: 'flex', alignItems: 'baseline', gap: 4 }}>
                <span style={{ fontSize: 28, fontWeight: 900, fontFamily: "'JetBrains Mono', monospace", color: '#E0F0E0' }}>{PLAN.price}</span>
                <span style={{ fontSize: 12, color: '#4A5959' }}>{PLAN.period}</span>
              </div>
              <span style={{ fontSize: 9, fontWeight: 700, color: '#F59E0B', textTransform: 'uppercase', letterSpacing: '0.04em' }}>Introductory price</span>
            </div>
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px 16px' }}>
            {PLAN.features.map(f => (
              <span key={f} style={{ fontSize: 11, color: '#7A8C8C', display: 'flex', alignItems: 'center', gap: 5 }}>
                <span style={{ color: '#22C55E', fontSize: 13 }}>{'\u2713'}</span>{f}
              </span>
            ))}
          </div>
        </div>

        {/* Pay with card */}
        <button
          onClick={handleCard}
          disabled={busy}
          style={{
            width: '100%', padding: '13px 0', borderRadius: 10, border: 'none',
            cursor: busy ? 'wait' : 'pointer',
            background: '#22C55E', color: '#000', fontSize: 14, fontWeight: 800,
            letterSpacing: '0.02em', transition: 'opacity 0.15s',
            opacity: busy ? 0.5 : 1,
          }}
          onMouseEnter={e => { if (!busy) e.currentTarget.style.opacity = '0.85'; }}
          onMouseLeave={e => { e.currentTarget.style.opacity = busy ? '0.5' : '1'; }}
        >
          {busy ? 'Opening PayPal...' : `Pay with card \u2014 ${PLAN.price}${PLAN.period}`}
        </button>

        {/* Pay with PayPal */}
        {showPaypal && (
          <button
            onClick={handlePaypal}
            disabled={busy}
            style={{
              width: '100%', padding: '13px 0', borderRadius: 10, border: 'none',
              cursor: busy ? 'wait' : 'pointer',
              background: '#FFC439', color: '#000', fontSize: 14, fontWeight: 800,
              letterSpacing: '0.02em', transition: 'opacity 0.15s',
              opacity: busy ? 0.5 : 1,
            }}
            onMouseEnter={e => { if (!busy) e.currentTarget.style.opacity = '0.85'; }}
            onMouseLeave={e => { e.currentTarget.style.opacity = busy ? '0.5' : '1'; }}
          >
            {busy ? 'Opening PayPal...' : `Pay with PayPal \u2014 ${PLAN.price}${PLAN.period}`}
          </button>
        )}

        {/* Error */}
        {payError && (
          <div style={{ fontSize: 11, color: '#EF4444', textAlign: 'center' }}>{payError}</div>
        )}

        {/* Chat with Admin */}
        <button
          onClick={handleChatAdmin}
          style={{
            width: '100%', padding: '10px 0', borderRadius: 10,
            border: '1px solid rgba(5,150,105,0.4)', background: 'rgba(5,150,105,0.08)',
            color: '#34D399', fontSize: 12, fontWeight: 700, cursor: 'pointer',
            display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6,
          }}
        >
          <span className="material-symbols-outlined" style={{ fontSize: 16 }}>chat</span>
          Chat with Admin
        </button>
      </div>
    </div>
  );
};

export default UpgradeModal;
