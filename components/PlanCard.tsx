import React from 'react';
import { PLAN } from '../services/billing';

const C = {
  cardBg: '#131C1C',
  cardBorder: '#1F2A2A',
  innerRowBg: '#182222',
  textPrimary: '#E0F0E0',
  textSecondary: '#7A8C8C',
  textMuted: '#4A5959',
  accentGreen: '#22C55E',
  accentRed: '#EF4444',
  amber: '#F59E0B',
} as const;

interface Props {
  onCard: () => void;
  onPaypal?: () => void;
  showPaypal: boolean;
  paypalBusy: boolean;
  error?: string;
}

const PlanCard: React.FC<Props> = ({ onCard, onPaypal, showPaypal, paypalBusy, error }) => {
  return (
    <div style={{
      background: C.cardBg,
      border: `1px solid ${C.cardBorder}`,
      borderRadius: 14,
      padding: '22px 20px',
      maxWidth: 400,
      width: '100%',
      display: 'flex',
      flexDirection: 'column',
      gap: 14,
      boxShadow: '0 0 24px rgba(34,197,94,0.06)',
    }}>
      {/* Plan name + pricing */}
      <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          <div style={{ fontSize: 14, fontWeight: 800, color: C.textPrimary, letterSpacing: '-0.01em' }}>
            {PLAN.label}
          </div>
          <span style={{
            display: 'inline-block', fontSize: 9, fontWeight: 700, color: C.amber,
            textTransform: 'uppercase', letterSpacing: '0.05em',
            background: 'rgba(245,158,11,0.12)', border: '1px solid rgba(245,158,11,0.25)',
            borderRadius: 20, padding: '3px 10px', width: 'fit-content',
          }}>
            Introductory price
          </span>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 2 }}>
          <div style={{ display: 'flex', alignItems: 'baseline', gap: 3 }}>
            <span style={{ fontSize: 30, fontWeight: 900, fontFamily: "'JetBrains Mono', monospace", color: C.textPrimary }}>
              {PLAN.price}
            </span>
            <span style={{ fontSize: 12, color: C.textMuted }}>{PLAN.period}</span>
          </div>
          <span style={{ fontSize: 10, color: C.textMuted }}>Planned regular price {PLAN.regularPrice}/month</span>
        </div>
      </div>

      {/* Divider */}
      <div style={{ height: 1, background: C.cardBorder }} />

      {/* Features - vertical list */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
        {PLAN.features.map(f => (
          <span key={f} style={{ fontSize: 12, color: C.textSecondary, display: 'flex', alignItems: 'center', gap: 7 }}>
            <span style={{ color: C.accentGreen, fontSize: 14 }}>{'\u2713'}</span>{f}
          </span>
        ))}
      </div>

      {/* Buttons */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 2 }}>
        {/* Pay with card */}
        <button
          onClick={onCard}
          disabled={paypalBusy}
          style={{
            width: '100%', height: 42, borderRadius: 10, border: 'none',
            cursor: paypalBusy ? 'wait' : 'pointer',
            background: C.accentGreen, color: '#000', fontSize: 13, fontWeight: 800,
            letterSpacing: '0.02em', transition: 'opacity 0.15s',
            opacity: paypalBusy ? 0.5 : 1,
            display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6,
          }}
          onMouseEnter={e => { if (!paypalBusy) e.currentTarget.style.opacity = '0.85'; }}
          onMouseLeave={e => { e.currentTarget.style.opacity = paypalBusy ? '0.5' : '1'; }}
        >
          <span className="material-symbols-outlined" style={{ fontSize: 18 }}>credit_card</span>
          Pay with card
        </button>

        {/* Pay with PayPal */}
        {showPaypal && (
          <button
            onClick={onPaypal}
            disabled={paypalBusy}
            style={{
              width: '100%', height: 42, borderRadius: 10, border: 'none',
              cursor: paypalBusy ? 'wait' : 'pointer',
              background: '#FFC439', color: '#000', fontSize: 13, fontWeight: 800,
              letterSpacing: '0.02em', transition: 'opacity 0.15s',
              opacity: paypalBusy ? 0.5 : 1,
              display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6,
            }}
            onMouseEnter={e => { if (!paypalBusy) e.currentTarget.style.opacity = '0.85'; }}
            onMouseLeave={e => { e.currentTarget.style.opacity = paypalBusy ? '0.5' : '1'; }}
          >
            <span className="material-symbols-outlined" style={{ fontSize: 18 }}>account_balance_wallet</span>
            {paypalBusy ? 'Opening PayPal...' : 'Pay with PayPal'}
          </button>
        )}

        {/* PayPal wait text */}
        {paypalBusy && (
          <div style={{ fontSize: 11, color: C.textMuted, textAlign: 'center' }}>
            This can take up to 15 seconds
          </div>
        )}
      </div>

      {/* Error */}
      {error && (
        <div style={{ fontSize: 11, color: C.accentRed, textAlign: 'center' }}>{error}</div>
      )}

      {/* Secure checkout line */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 5, marginTop: -2 }}>
        <span className="material-symbols-outlined" style={{ fontSize: 14, color: C.textMuted }}>lock</span>
        <span style={{ fontSize: 10, color: C.textMuted }}>Secure checkout. Cancel anytime.</span>
      </div>
    </div>
  );
};

export default PlanCard;
