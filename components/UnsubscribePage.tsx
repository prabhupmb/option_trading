import React, { useState } from 'react';
import { supabase } from '../services/supabase';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type State = 'no-token' | 'ready' | 'loading' | 'unsubscribed' | 'resubscribed' | 'error';

const UnsubscribePage: React.FC = () => {
  const params = new URLSearchParams(window.location.search);
  const token = params.get('t') || '';
  const validToken = UUID_RE.test(token);

  const initialState: State = validToken ? 'ready' : 'no-token';
  const [state, setState] = useState<State>(initialState);

  const callRpc = async (optIn: boolean) => {
    setState('loading');
    try {
      const { data, error } = await supabase.rpc('tk_recap_set_opt_in', {
        p_token: token,
        p_opt_in: optIn,
      });
      if (error || !data?.ok) {
        setState('error');
        return;
      }
      setState(optIn ? 'resubscribed' : 'unsubscribed');
    } catch {
      setState('error');
    }
  };

  return (
    <div style={{
      minHeight: '100vh', background: '#0D1414', color: '#E0F0E0',
      fontFamily: 'Inter, sans-serif', display: 'flex', flexDirection: 'column',
      alignItems: 'center', justifyContent: 'center', padding: '40px 16px',
    }}>
      <div style={{
        background: '#131C1C', border: '1px solid #1F2A2A', borderRadius: 16,
        padding: '36px 28px', maxWidth: 440, width: '100%',
        display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 20,
        textAlign: 'center',
      }}>
        {/* Logo / name */}
        <div style={{ fontSize: 18, fontWeight: 900, letterSpacing: '-0.02em', color: '#E0F0E0' }}>
          TradingKarna
        </div>

        {state === 'no-token' && (
          <>
            <Icon name="link_off" color="#F59E0B" />
            <div style={{ fontSize: 16, fontWeight: 800 }}>This link is not complete</div>
            <div style={{ fontSize: 13, color: '#7A8C8C', lineHeight: 1.6 }}>
              Open the Unsubscribe link from your latest TradingKarna email.
            </div>
          </>
        )}

        {state === 'ready' && (
          <>
            <Icon name="mail_off" color="#EF4444" />
            <div style={{ fontSize: 16, fontWeight: 800 }}>Stop the market emails?</div>
            <div style={{ fontSize: 13, color: '#7A8C8C', lineHeight: 1.6 }}>
              You will no longer get the TradingKarna market and setup emails.
              Your account stays the same.
            </div>
            <Btn label="Unsubscribe" bg="#EF4444" onClick={() => callRpc(false)} />
          </>
        )}

        {state === 'loading' && (
          <>
            <span className="material-symbols-outlined" style={{ fontSize: 36, color: '#7A8C8C', animation: 'spin 1s linear infinite' }}>sync</span>
            <style>{`@keyframes spin{to{transform:rotate(360deg)}}`}</style>
          </>
        )}

        {state === 'unsubscribed' && (
          <>
            <Icon name="check_circle" color="#22C55E" />
            <div style={{ fontSize: 16, fontWeight: 800 }}>You are unsubscribed</div>
            <div style={{ fontSize: 13, color: '#7A8C8C', lineHeight: 1.6 }}>
              You will not get the market emails anymore.
            </div>
            <Btn label="Undo, keep sending them" bg="#22C55E" onClick={() => callRpc(true)} />
          </>
        )}

        {state === 'resubscribed' && (
          <>
            <Icon name="mark_email_read" color="#22C55E" />
            <div style={{ fontSize: 16, fontWeight: 800 }}>You are back on the list</div>
            <div style={{ fontSize: 13, color: '#7A8C8C', lineHeight: 1.6 }}>
              The next market email will reach you as usual.
            </div>
          </>
        )}

        {state === 'error' && (
          <>
            <Icon name="error" color="#EF4444" />
            <div style={{ fontSize: 16, fontWeight: 800 }}>That did not work</div>
            <div style={{ fontSize: 13, color: '#7A8C8C', lineHeight: 1.6 }}>
              Your setting was not changed. Please try again.
            </div>
            <Btn label="Try again" bg="#4A5959" onClick={() => setState('ready')} />
          </>
        )}
      </div>

      {/* Footer */}
      <div style={{ marginTop: 20, fontSize: 11, color: '#4A5959', textAlign: 'center' }}>
        Need help? Write to tradingkarna.ai@gmail.com
      </div>
    </div>
  );
};

/* ── Small helpers (avoid repeating styles) ──── */
const Icon: React.FC<{ name: string; color: string }> = ({ name, color }) => (
  <div style={{
    width: 56, height: 56, borderRadius: '50%',
    background: `${color}22`, display: 'flex', alignItems: 'center', justifyContent: 'center',
  }}>
    <span className="material-symbols-outlined" style={{ color, fontSize: 30 }}>{name}</span>
  </div>
);

const Btn: React.FC<{ label: string; bg: string; onClick: () => void }> = ({ label, bg, onClick }) => (
  <button
    onClick={onClick}
    style={{
      width: '100%', padding: '13px 0', borderRadius: 10, border: 'none', cursor: 'pointer',
      background: bg, color: '#fff', fontSize: 14, fontWeight: 800,
      transition: 'opacity 0.15s',
    }}
    onMouseEnter={e => (e.currentTarget.style.opacity = '0.85')}
    onMouseLeave={e => (e.currentTarget.style.opacity = '1')}
  >
    {label}
  </button>
);

export default UnsubscribePage;
