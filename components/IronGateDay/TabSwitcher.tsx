import React from 'react';
import { C } from './constants';
import type { ActiveTab } from './types';

interface Props {
  activeTab: ActiveTab;
  openCount: number;
  historyCount: number;
  historyPulse: boolean;
  pendingPicksCount?: number;
  onTabChange: (t: ActiveTab) => void;
}

export const TabSwitcher: React.FC<Props> = ({
  activeTab, openCount, historyCount, historyPulse, pendingPicksCount = 0, onTabChange,
}) => {
  const tabs: { id: ActiveTab; label: string; count: number; hasPulse?: boolean; icon?: string; hideCount?: boolean; activeColor?: string; activeShadow?: string }[] = [
    { id: 'positions', label: 'Open Positions', count: openCount },
    { id: 'history',   label: "Today's History", count: historyCount, hasPulse: historyPulse },
    { id: 'claude-picks', label: 'Claude Picks', count: pendingPicksCount, icon: '🤖' },
    { id: 'orders', label: 'Orders', count: 0, hideCount: true, activeColor: '#0369A1', activeShadow: '0 2px 12px rgba(3,105,161,0.3)' },
    { id: 'missed', label: 'Missed', count: 0, hideCount: true, activeColor: '#B45309', activeShadow: '0 2px 12px rgba(180,83,9,0.3)' },
    { id: 'auto-trades', label: 'Stock Auto-Trades', count: 0, hideCount: true },
  ];

  return (
    <div style={{
      display: 'inline-flex',
      background: C.innerRowBg,
      border: `1px solid ${C.cardBorder}`,
      borderRadius: 24,
      padding: 3,
      gap: 2,
    }}>
      {tabs.map((tab) => {
        const isActive = activeTab === tab.id;
        return (
          <button
            key={tab.id}
            onClick={() => onTabChange(tab.id)}
            style={{
              background: isActive ? (tab.activeColor ?? (tab.id === 'claude-picks' ? '#7C3AED' : tab.id === 'auto-trades' ? '#059669' : C.blue)) : 'transparent',
              border: 'none',
              borderRadius: 20,
              padding: '8px 18px',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              gap: 8,
              fontSize: 12,
              fontWeight: 700,
              fontFamily: 'Inter, sans-serif',
              color: isActive ? '#fff' : C.textSecondary,
              textTransform: 'uppercase',
              letterSpacing: '0.06em',
              transition: 'all 0.2s',
              boxShadow: isActive ? (tab.activeShadow ?? (tab.id === 'claude-picks' ? '0 2px 12px rgba(124,58,237,0.3)' : tab.id === 'auto-trades' ? '0 2px 12px rgba(5,150,105,0.3)' : '0 2px 12px rgba(59,130,246,0.3)')) : 'none',
              outline: 'none',
              whiteSpace: 'nowrap',
              position: 'relative',
            }}
          >
            {tab.hasPulse && (
              <span style={{
                width: 6,
                height: 6,
                borderRadius: '50%',
                background: C.accentGreen,
                display: 'inline-block',
                animation: 'igd-pulse 2s infinite',
                boxShadow: `0 0 6px ${C.accentGreen}`,
              }} />
            )}
            {tab.icon && <span style={{ fontSize: 13 }}>{tab.icon}</span>}
            {tab.label}
            {!tab.hideCount && (
              <span style={{
                background: isActive ? 'rgba(255,255,255,0.2)' : C.cardBorder,
                color: isActive ? '#fff' : C.textMuted,
                borderRadius: 10,
                padding: '1px 7px',
                fontSize: 11,
                fontWeight: 900,
                fontFamily: 'JetBrains Mono, monospace',
                minWidth: 20,
                textAlign: 'center',
              }}>
                {tab.count}
              </span>
            )}
            {/* Bell badge for pending picks */}
            {tab.id === 'claude-picks' && !isActive && pendingPicksCount > 0 && (
              <span style={{
                position: 'absolute',
                top: -4,
                right: -4,
                width: 16,
                height: 16,
                borderRadius: '50%',
                background: '#EF4444',
                color: '#fff',
                fontSize: 9,
                fontWeight: 900,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                animation: 'igd-pulse 2s infinite',
                boxShadow: '0 0 8px rgba(239,68,68,0.5)',
              }}>
                {pendingPicksCount}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
};
