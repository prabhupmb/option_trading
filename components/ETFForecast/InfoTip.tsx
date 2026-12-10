import React, { useState, useEffect, useRef } from 'react';
import { C } from './constants';

const InfoTip: React.FC<{ text: string; inline?: boolean }> = ({ text, inline }) => {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    if (!open) return;
    const handler = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, [open]);

  return (
    <span
      ref={ref}
      style={{ position: 'relative', display: inline ? 'inline' : 'inline-flex', alignItems: 'center' }}
      onMouseEnter={() => setOpen(true)}
      onMouseLeave={() => setOpen(false)}
    >
      <span
        onClick={(e) => { e.stopPropagation(); setOpen(!open); }}
        style={{
          cursor: 'pointer', fontSize: 11, color: C.textMuted, marginLeft: 4,
          userSelect: 'none', opacity: 0.7, verticalAlign: 'middle',
        }}
      >
        {'\u24D8'}
      </span>
      {open && (
        <div style={{
          position: 'absolute', bottom: '100%', left: '50%', transform: 'translateX(-50%)',
          background: '#1a2828', border: `1px solid ${C.cardBorderHover}`, borderRadius: 8,
          padding: '8px 12px', fontSize: 11, color: C.textSecondary, lineHeight: 1.5,
          width: 290, zIndex: 20, boxShadow: '0 4px 16px rgba(0,0,0,0.6)',
          marginBottom: 6, pointerEvents: 'auto', fontWeight: 400, fontStyle: 'normal',
          textTransform: 'none', letterSpacing: 'normal',
        }}>
          {text}
        </div>
      )}
    </span>
  );
};

export default InfoTip;
