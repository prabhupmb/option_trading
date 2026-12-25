import React, { useState, useMemo, useEffect, useRef, useCallback } from 'react';
import ExecuteTradeModal from './components/ExecuteTradeModal';
import Header from './components/Header';
import OptionFeedGrid from './components/signals/OptionFeedGrid';
import OptionSignalStats from './components/signals/OptionSignalStats';
import OptionSignalFilters from './components/signals/OptionSignalFilters';
import Navigation, { View } from './components/Navigation';
// Portfolio (legacy) — replaced by BrokerPortfolioView
import GroupChat from './components/GroupChat';
import FAQPage from './components/FAQPage';
import AnnouncementBanner from './components/AnnouncementBanner';
import LoginPage from './components/LoginPage';
import RegisterPage from './components/RegisterPage';
import AccessDeniedPage from './components/AccessDeniedPage';
import TrialExpiredPage from './components/TrialExpiredPage';
import SignupForm from './components/SignupForm';
import AIHub from './components/AIHub';
import AdminPanel from './components/AdminPanel';
import SignalFeed from './components/SignalFeed';
import UserProfilePage from './components/UserProfilePage';
import QuickTradePage from './components/QuickTradePage';
import AutoTradePage from './components/AutoTradePage';
import IronGateTracker from './components/IronGateTracker';
import IronGateDayTracker from './components/IronGateDayTracker';
import IronGateMRDashboard, { type MRDashboardConfig } from './components/IronGateMR';
import IronGateSwingV3 from './components/IronGateSwingV3';
import ICTGate from './components/ICTGate';
import KarnaPicks from './components/KarnaPicks';
import StockGateDayTracker from './components/StockGateDayTracker';
import StockGateTracker from './components/StockGateTracker';
import StockDecisionHistory from './components/StockDecisionHistory';
import AdminEngineActivity from './components/AdminEngineActivity';
import QuickTradeModal from './components/quicktrade/QuickTradeModal';
import { useAuth } from './services/useAuth';
import { OptionSignal } from './types';
import { useOptionSignals } from './hooks/useOptionSignals';
import { useStrategyConfigs } from './hooks/useStrategyConfigs';
import { useScanProgress } from './hooks/useScanProgress';
import DataDelayBanner from './components/DataDelayBanner';
import TrendingStocks from './components/TrendingStocks';
import MarketNews, { NewsItem } from './components/MarketNews';
import NewsFeed from './components/NewsFeed';
import StageTrackerList from './components/StageTrackerList';
import StockLifecycleView from './components/StockLifecycleView';
import IndiaSignalTracker from './components/IndiaSignalTracker';
import DipBuyScreen from './components/DipBuyScreen';
import AddToPortfolio from './components/AddToPortfolio';
import PortfolioAdvisor from './components/PortfolioAdvisor';
import BrokerPortfolioView from './components/BrokerPortfolio';
import PortfolioPage from './components/portfolio/PortfolioPage';
import PortfolioErrorBoundary from './components/portfolio/ErrorBoundary';
import { TrendingDown } from 'lucide-react';
// OptionDip tab removed (v22 — merged into Iron Gate DIP workflow)
import StructureBoard from './components/StructureBoard';
import { supabase } from './services/supabase';
import { hasAcceptedCurrentDisclaimer } from './services/disclaimer';
import DisclaimerGate from './components/DisclaimerGate';
import DisclaimerPage from './components/DisclaimerPage';
import AdminPresence from './components/AdminPresence';
import RobinhoodPage from './components/RobinhoodPage';
import PortfolioHome from './components/PortfolioHome';
import ETFForecastDashboard from './components/ETFForecast';
import MarketPulse from './components/MarketPulse';
import StockMRAutoTab from './components/StockMRAuto';
import Lev2xDashboard from './components/Lev2x';
import WelcomeScreen from './components/WelcomeScreen';
import UpgradeModal from './components/UpgradeModal';
import { pollForUpgrade, isPaypalVisible } from './services/billing';
import MarketMoodBanner from './components/MarketMoodBanner';
import { DMProvider } from './components/dm/DMProvider';
import MessagesDrawer from './components/dm/MessagesDrawer';
import AskAdminMascot from './components/AskAdminMascot';
import { usePresenceHeartbeat } from './hooks/usePresenceHeartbeat';
import { useBrokerContext } from './context/BrokerContext';

// ─── STOCK FEED VIEW (sub-tabs: Signal Feed + Stock Gate) ─────

const STOCK_MR_CONFIG: MRDashboardConfig = {
  title: 'STOCK MR \u2014 Mean Reversion in Trend',
  tablePrefix: 'stock_mr_',
  scanWebhook: '/webhook/stock-mr-scan',
  closeWebhook: '/webhook/stock-mr-close',
  vehicle: 'STOCK',
};

const StockFeedView: React.FC<{ onExecute: (s: any) => void; role?: string; onNavigateToLifecycle?: (symbol: string) => void }> = ({ onExecute, role, onNavigateToLifecycle }) => {
  const [stockTab, setStockTab] = React.useState<'signal-feed' | 'stock-gate' | 'stock-gate-day' | 'stage-tracker' | 'dip-buy' | 'stock-mr' | 'mr-auto' | 'lev-2x'>('stock-gate');
  return (
    <div className="flex-1 flex flex-col overflow-hidden">
      <div className="flex items-center gap-1 px-8 pt-5 pb-0 border-b border-gray-100 dark:border-white/5 bg-white dark:bg-transparent">
        {([
          { id: 'stock-gate' as const,     label: 'Stock Gate',     icon: 'trending_up',   sub: 'Swing trade · 1–4 weeks', adminOnly: false },
          { id: 'stock-gate-day' as const, label: 'Stock Gate Day', icon: 'bolt',          sub: 'Day trade · intraday',    adminOnly: false },
          { id: 'signal-feed' as const,    label: 'Signal Feed',    icon: 'query_stats',   sub: null,                      adminOnly: true  },
          { id: 'stage-tracker' as const,  label: 'Stage Tracker',  icon: 'account_tree',  sub: null,                      adminOnly: true  },
        ]).filter(tab => !tab.adminOnly || role === 'admin').map(tab => (
          <button
            key={tab.id}
            onClick={() => setStockTab(tab.id)}
            className={`flex items-center gap-1.5 px-4 py-2.5 border-b-2 transition-all ${stockTab === tab.id
              ? 'border-rh-green text-rh-green'
              : 'border-transparent text-slate-400 hover:text-slate-700 dark:hover:text-white'
              }`}
          >
            <span className="material-symbols-outlined text-base">{tab.icon}</span>
            <div className="flex flex-col items-start">
              <span className="text-xs font-bold uppercase tracking-wider leading-tight">{tab.label}</span>
              {tab.sub && <span className="text-[9px] font-normal normal-case tracking-normal text-slate-500 leading-tight">{tab.sub}</span>}
            </div>
          </button>
        ))}
        <button
          onClick={() => setStockTab('dip-buy')}
          className={`flex items-center gap-1.5 px-4 py-2.5 text-xs font-bold uppercase tracking-wider border-b-2 transition-all ${stockTab === 'dip-buy'
            ? 'border-rh-green text-rh-green'
            : 'border-transparent text-slate-400 hover:text-slate-700 dark:hover:text-white'
            }`}
        >
          <TrendingDown className="w-4 h-4" />
          Dip Buy
        </button>
        <button
          onClick={() => setStockTab('stock-mr')}
          className={`flex items-center gap-1.5 px-4 py-2.5 text-xs font-bold uppercase tracking-wider border-b-2 transition-all ${stockTab === 'stock-mr'
            ? 'border-rh-green text-rh-green'
            : 'border-transparent text-slate-400 hover:text-slate-700 dark:hover:text-white'
            }`}
        >
          <span className="material-symbols-outlined text-base">swap_vert</span>
          Stock MR
        </button>
        <button
          onClick={() => setStockTab('mr-auto')}
          className={`flex items-center gap-1.5 px-4 py-2.5 text-xs font-bold uppercase tracking-wider border-b-2 transition-all ${stockTab === 'mr-auto'
            ? 'border-rh-green text-rh-green'
            : 'border-transparent text-slate-400 hover:text-slate-700 dark:hover:text-white'
            }`}
        >
          <span className="material-symbols-outlined text-base">smart_toy</span>
          MR Auto
        </button>
        {role === 'admin' && (
          <button
            onClick={() => setStockTab('lev-2x')}
            className={`flex items-center gap-1.5 px-4 py-2.5 text-xs font-bold uppercase tracking-wider border-b-2 transition-all ${stockTab === 'lev-2x'
              ? 'border-rh-green text-rh-green'
              : 'border-transparent text-slate-400 hover:text-slate-700 dark:hover:text-white'
              }`}
          >
            <span className="material-symbols-outlined text-base">rocket_launch</span>
            2x Stocks
          </button>
        )}
      </div>
      {stockTab === 'stock-gate' && (
        <div className="flex-1 overflow-y-auto">
          <StockGateTracker onExecute={onExecute} role={role} onNavigateToLifecycle={onNavigateToLifecycle} />
        </div>
      )}
      {stockTab === 'stock-gate-day' && (
        <div className="flex-1 overflow-y-auto">
          <StockGateDayTracker />
        </div>
      )}
      {stockTab === 'signal-feed' && (
        <div className="flex-1 overflow-hidden">
          <SignalFeed />
        </div>
      )}
      {stockTab === 'stage-tracker' && (
        <div className="flex-1 overflow-hidden">
          <StageTrackerList />
        </div>
      )}
      {stockTab === 'dip-buy' && (
        <div className="flex-1 overflow-y-auto">
          <DipBuyScreen />
        </div>
      )}
      {stockTab === 'stock-mr' && (
        <div className="flex-1 overflow-y-auto">
          <IronGateMRDashboard config={STOCK_MR_CONFIG} />
        </div>
      )}
      {stockTab === 'mr-auto' && (
        <div className="flex-1 overflow-y-auto">
          <StockMRAutoTab />
        </div>
      )}
      {stockTab === 'lev-2x' && (
        <div className="flex-1 overflow-y-auto">
          <Lev2xDashboard />
        </div>
      )}
    </div>
  );
};

// ─── SCAN TIMES BAR ───────────────────────────────────────────

const SCAN_TIMES = [
    '08:31', '08:45', '09:00', '09:15', '09:30', '09:45',
    '10:00', '10:15', '10:30', '10:45',
    '11:00', '11:15', '11:30', '11:45',
    '12:00', '12:15', '12:30', '12:45',
    '13:00', '13:15', '13:30', '13:45',
    '14:00', '14:15', '14:30', '14:45',
];

const STRATEGY_WEBHOOKS: Record<string, string> = {};

const isCSTWeekday = () => {
  const cst = new Date(new Date().toLocaleString('en-US', { timeZone: 'America/Chicago' }));
  const day = cst.getDay();
  return day !== 0 && day !== 6;
};

const getNextScanTime = () => {
  const cst = new Date(new Date().toLocaleString('en-US', { timeZone: 'America/Chicago' }));
  const hhmm = cst.toTimeString().slice(0, 5);
  return SCAN_TIMES.find(t => t > hhmm) || null;
};

const ScanTimesBar: React.FC<{ activeTab: string }> = ({ activeTab }) => {
  const [triggering, setTriggering] = React.useState(false);
  const [triggerStatus, setTriggerStatus] = React.useState<'idle' | 'ok' | 'err'>('idle');
  const [firedTimes, setFiredTimes] = React.useState<Set<string>>(new Set());
  const [lastTriggeredTime, setLastTriggeredTime] = React.useState<string | null>(null);
  const firedTimesRef = React.useRef<Set<string>>(new Set());
  const webhookUrl = STRATEGY_WEBHOOKS[activeTab];
  const canTrigger = !!webhookUrl && isCSTWeekday();
  const nextScan = getNextScanTime();

  const getCSTHHMM = () => {
    const cst = new Date(new Date().toLocaleString('en-US', { timeZone: 'America/Chicago' }));
    return cst.toTimeString().slice(0, 5);
  };

  const fireWebhook = async (scheduledTime?: string) => {
    if (!webhookUrl || !isCSTWeekday()) return;
    setTriggering(true);
    setTriggerStatus('idle');
    try {
      await fetch(webhookUrl, { method: 'POST' });
      const fired = scheduledTime || getCSTHHMM();
      setTriggerStatus('ok');
      setLastTriggeredTime(fired);
      setFiredTimes(prev => new Set(prev).add(fired));
      setTimeout(() => setTriggerStatus('idle'), 3000);
    } catch {
      setTriggerStatus('err');
      setTimeout(() => setTriggerStatus('idle'), 3000);
    } finally {
      setTriggering(false);
    }
  };

  // Auto-scheduler: fire webhook at each scan time
  React.useEffect(() => {
    if (!webhookUrl) return;
    const check = () => {
      if (!isCSTWeekday()) return;
      const hhmm = getCSTHHMM();
      if (SCAN_TIMES.includes(hhmm) && !firedTimesRef.current.has(hhmm)) {
        firedTimesRef.current.add(hhmm);
        fireWebhook(hhmm);
      }
    };
    check();
    const i = setInterval(check, 30000);
    const midnight = setInterval(() => {
      if (getCSTHHMM() === '00:00') { firedTimesRef.current.clear(); setFiredTimes(new Set()); }
    }, 60000);
    return () => { clearInterval(i); clearInterval(midnight); };
  }, [activeTab]);

  return (
    <div className="flex items-center gap-2 flex-wrap mb-4 px-1 py-2 border-b border-gray-100 dark:border-white/5">
      <span className="text-[9px] font-bold text-slate-500 dark:text-slate-600 uppercase tracking-widest">Scan Times:</span>
      {SCAN_TIMES.map((t, i) => {
        const hhmm = getCSTHHMM();
        const isFired = firedTimes.has(t);
        const isPast = t < hhmm && !isFired;
        return (
          <span key={i} className={`px-2 py-0.5 rounded border text-[10px] font-mono font-bold transition-colors ${isFired
            ? 'bg-rh-green/10 border-rh-green/40 text-rh-green'
            : t === nextScan
              ? 'bg-rh-green/10 border-rh-green/40 text-rh-green'
              : isPast
                ? 'bg-slate-100 dark:bg-[#111620] border-gray-200 dark:border-[#1e2430] text-slate-300 dark:text-slate-600'
                : 'bg-slate-100 dark:bg-[#111620] border-gray-200 dark:border-[#1e2430] text-slate-500 dark:text-slate-400'
            }`}>{t}</span>
        );
      })}
      <div className="ml-auto flex items-center gap-2">
        {lastTriggeredTime && (
          <span className="text-[9px] text-rh-green font-bold">last: {lastTriggeredTime}</span>
        )}
        <span className="flex items-center gap-1 text-[9px] text-slate-400 dark:text-slate-600 font-bold">
          <span className="w-1.5 h-1.5 rounded-full bg-rh-green animate-pulse" />polling every 30s
        </span>
        {webhookUrl && (
          <button
            onClick={() => fireWebhook()}
            disabled={!canTrigger || triggering}
            title={!isCSTWeekday() ? 'Only available on weekdays (CST)' : 'Trigger scan now'}
            className={`flex items-center gap-1.5 px-3 py-1 rounded-lg text-[10px] font-bold uppercase tracking-wide transition-all border ${triggerStatus === 'ok'
              ? 'bg-rh-green/10 border-rh-green/30 text-rh-green'
              : triggerStatus === 'err'
                ? 'bg-red-500/10 border-red-500/30 text-red-400'
                : canTrigger
                  ? 'bg-slate-100 dark:bg-[#111620] border-gray-200 dark:border-[#1e2430] text-slate-500 dark:text-slate-400 hover:text-rh-green hover:border-rh-green/40'
                  : 'bg-slate-50 dark:bg-[#0d1117] border-gray-100 dark:border-[#1a1f2e] text-slate-300 dark:text-slate-700 cursor-not-allowed'
              }`}
          >
            <span className={`material-symbols-outlined text-sm ${triggering ? 'animate-spin' : ''}`}>
              {triggerStatus === 'ok' ? 'check_circle' : triggerStatus === 'err' ? 'error' : 'play_arrow'}
            </span>
            {triggerStatus === 'ok' ? 'Triggered!' : triggerStatus === 'err' ? 'Failed' : triggering ? 'Triggering...' : 'Scan Now'}
          </button>
        )}
      </div>
    </div>
  );
};

// ─── RESET PASSWORD VIEW ─────────────────────────────────────
const ResetPasswordView: React.FC<{ onDone: () => void; onSignOut: () => void }> = ({ onDone, onSignOut }) => {
  const [newPassword, setNewPassword] = React.useState('');
  const [confirmPassword, setConfirmPassword] = React.useState('');
  const [showPw, setShowPw] = React.useState(false);
  const [loading, setLoading] = React.useState(false);
  const [error, setError] = React.useState('');
  const [success, setSuccess] = React.useState(false);

  const handleReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (newPassword.length < 8) { setError('Password must be at least 8 characters.'); return; }
    if (newPassword !== confirmPassword) { setError('Passwords do not match.'); return; }

    setLoading(true);
    try {
      const { error: updateError } = await supabase.auth.updateUser({ password: newPassword });
      if (updateError) {
        setError(updateError.message || 'Failed to update password.');
      } else {
        setSuccess(true);
      }
    } catch {
      setError('Network error. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-950 via-slate-900 to-slate-800 flex items-center justify-center p-6 relative overflow-hidden">
      <div className="absolute inset-0 overflow-hidden pointer-events-none">
        <div className="absolute -top-40 -right-40 w-96 h-96 bg-rh-green/10 rounded-full blur-3xl animate-pulse" />
        <div className="absolute -bottom-40 -left-40 w-96 h-96 bg-emerald-500/5 rounded-full blur-3xl animate-pulse" style={{ animationDelay: '1s' }} />
      </div>
      <div className="relative w-full max-w-md">
        <div className="text-center mb-8">
          <div className="inline-flex items-center justify-center mb-6">
            <div className="bg-rh-green p-4 rounded-2xl shadow-2xl shadow-rh-green/30">
              <span className="material-symbols-outlined text-white text-4xl">lock_reset</span>
            </div>
          </div>
          <h1 className="text-2xl font-black text-white tracking-tight mb-2">Set New Password</h1>
          <p className="text-slate-400 text-sm">Choose a strong password for your account</p>
        </div>

        <div className="bg-white/[0.03] backdrop-blur-2xl rounded-3xl border border-white/[0.08] p-8 shadow-2xl">
          {success ? (
            <div className="text-center">
              <span className="material-symbols-outlined text-rh-green text-5xl mb-4 block">check_circle</span>
              <h2 className="text-lg font-bold text-white mb-2">Password Updated</h2>
              <p className="text-slate-400 text-sm mb-6">Your password has been changed successfully.</p>
              <button
                onClick={onDone}
                className="w-full py-3 px-6 rounded-2xl bg-rh-green hover:bg-rh-green/90 text-white font-bold text-sm transition-all"
              >
                Continue to Dashboard
              </button>
            </div>
          ) : (
            <form onSubmit={handleReset} noValidate className="space-y-4">
              {error && (
                <div className="flex items-start gap-3 bg-red-500/10 border border-red-500/20 rounded-2xl px-4 py-3">
                  <span className="material-symbols-outlined text-red-400 text-lg mt-0.5">error</span>
                  <p className="text-sm text-red-400">{error}</p>
                </div>
              )}

              <div className="relative">
                <span className="absolute left-3.5 top-1/2 -translate-y-1/2 material-symbols-outlined text-slate-500 text-lg">lock</span>
                <input
                  type={showPw ? 'text' : 'password'}
                  value={newPassword}
                  onChange={e => { setNewPassword(e.target.value); setError(''); }}
                  placeholder="New password (min. 8 characters)"
                  autoFocus
                  className="w-full bg-white/[0.04] border border-white/10 rounded-2xl pl-10 pr-12 py-3 text-sm text-white placeholder-slate-600 focus:outline-none focus:ring-2 focus:border-rh-green/50 focus:ring-rh-green/20 transition-all"
                />
                <button type="button" onClick={() => setShowPw(p => !p)} className="absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-300 transition-colors">
                  <span className="material-symbols-outlined text-lg">{showPw ? 'visibility_off' : 'visibility'}</span>
                </button>
              </div>

              <div className="relative">
                <span className="absolute left-3.5 top-1/2 -translate-y-1/2 material-symbols-outlined text-slate-500 text-lg">lock_reset</span>
                <input
                  type={showPw ? 'text' : 'password'}
                  value={confirmPassword}
                  onChange={e => { setConfirmPassword(e.target.value); setError(''); }}
                  placeholder="Confirm new password"
                  className="w-full bg-white/[0.04] border border-white/10 rounded-2xl pl-10 pr-4 py-3 text-sm text-white placeholder-slate-600 focus:outline-none focus:ring-2 focus:border-rh-green/50 focus:ring-rh-green/20 transition-all"
                />
              </div>

              <button
                type="submit"
                disabled={!newPassword || !confirmPassword || loading}
                className="w-full flex items-center justify-center gap-2 py-3.5 px-6 rounded-2xl bg-rh-green hover:bg-rh-green/90 disabled:opacity-40 disabled:cursor-not-allowed text-white font-bold text-sm transition-all"
              >
                {loading ? (
                  <span className="material-symbols-outlined text-lg animate-spin">progress_activity</span>
                ) : (
                  <span className="material-symbols-outlined text-lg">save</span>
                )}
                Update Password
              </button>
            </form>
          )}
        </div>

        {!success && (
          <p className="text-center text-slate-500 text-sm mt-6">
            <button onClick={onSignOut} className="text-slate-400 hover:text-red-400 font-semibold transition-colors">
              Cancel &amp; Sign Out
            </button>
          </p>
        )}
      </div>
    </div>
  );
};

const App: React.FC = () => {
  const { user, session, loading: authLoading, isAuthenticated, verificationStatus, verificationData, signInWithGoogle, signOut, role, accessLevel, trialDaysLeft, isTrialUser, isPasswordRecovery, clearPasswordRecovery, autoTradeAllowed } = useAuth();
  const [showRegister, setShowRegister] = useState(false);

  // Disclaimer gate
  const [disclaimerAccepted, setDisclaimerAccepted] = useState<boolean | null>(null);
  useEffect(() => {
    if (!user?.id || verificationStatus !== 'allowed') {
      setDisclaimerAccepted(null);
      return;
    }
    hasAcceptedCurrentDisclaimer(user.id).then(r => setDisclaimerAccepted(r !== null));
  }, [user?.id, verificationStatus]);

  // Welcome screen gate (after disclaimer, before main app)
  const [welcomeDone, setWelcomeDone] = useState<boolean | null>(null);
  useEffect(() => {
    if (!user?.id || disclaimerAccepted !== true || role === 'admin' || verificationStatus === 'trial_expired') {
      setWelcomeDone(null);
      return;
    }
    Promise.all([
      supabase.from('user_onboarding').select('user_id').eq('user_id', user.id).maybeSingle(),
      supabase.from('admin_pick_follows').select('symbol').eq('user_id', user.id).limit(1),
    ]).then(([obRes, fRes]) => {
      if (obRes.error || fRes.error) { setWelcomeDone(true); return; }
      const hasOnboarding = !!obRes.data;
      const hasFollows = (fRes.data || []).length > 0;
      setWelcomeDone(hasOnboarding || hasFollows);
    });
  }, [user?.id, disclaimerAccepted, role, verificationStatus]);

  // Upgrade modal
  const [upgradeOpen, setUpgradeOpen] = useState(false);
  const showUpgradeForUser = isTrialUser && role !== 'admin' && accessLevel !== 'trade';

  // Trial banner (dismissible, returns next day)
  const [bannerDismissed, setBannerDismissed] = useState(() => {
    const stored = localStorage.getItem('tk_trial_banner_dismissed');
    if (!stored) return false;
    // Returns next day
    const today = new Date().toISOString().slice(0, 10);
    return stored === today;
  });
  const showTrialBanner = showUpgradeForUser && (trialDaysLeft ?? 99) <= 5 && !bannerDismissed;
  const dismissBanner = () => {
    setBannerDismissed(true);
    localStorage.setItem('tk_trial_banner_dismissed', new Date().toISOString().slice(0, 10));
  };

  // Remember ?paytest=1 before auth redirect can strip it
  useEffect(() => { isPaypalVisible(); }, []);

  // PayPal return handler — split into two effects
  const [paypalReturn, setPaypalReturn] = useState<'success' | 'cancelled' | 'upgraded' | 'timeout' | null>(() => {
    const params = new URLSearchParams(window.location.search);
    const pp = params.get('paypal');
    if (pp === 'success' || pp === 'cancelled') {
      params.delete('paypal');
      const clean = params.toString();
      window.history.replaceState({}, '', window.location.pathname + (clean ? `?${clean}` : ''));
      return pp;
    }
    return null;
  });
  const paypalPollCleanup = useRef<(() => void) | null>(null);

  // Start polling once email is available
  useEffect(() => {
    if (paypalReturn !== 'success') return;
    if (user?.email) {
      paypalPollCleanup.current?.();
      paypalPollCleanup.current = pollForUpgrade(
        user.email,
        () => setPaypalReturn('upgraded'),
        () => setPaypalReturn('timeout'),
      );
      return () => { paypalPollCleanup.current?.(); paypalPollCleanup.current = null; };
    }
    // No email yet — give auth 15s to load, then timeout
    const timer = setTimeout(() => setPaypalReturn('timeout'), 15_000);
    return () => clearTimeout(timer);
  }, [paypalReturn, user?.email]);

  // Strategy filter
  const [activeTab, setActiveTab] = useState<string>('iron-gate-day');
  const selectedStrategy = ['iron-gate', 'iron-gate-day'].includes(activeTab) ? null : activeTab;
  const { strategies } = useStrategyConfigs();

  // New Hook
  const { signals, loading, error, refresh, lastUpdated } = useOptionSignals(selectedStrategy);
  const { progress: scanProgress, startScan } = useScanProgress(user?.email || undefined, selectedStrategy);

  // Portfolio Advisor tab state
  const [portfolioTab, setPortfolioTab] = useState<'broker' | 'advisor' | 'decisions'>('advisor');
  const [advisorRefreshKey, setAdvisorRefreshKey] = useState(0);

  // Execution Modal State
  const [executingSignal, setExecutingSignal] = useState<OptionSignal | null>(null);
  const [quickTradeSignal, setQuickTradeSignal] = useState<OptionSignal | null>(null);

  const [currentView, setCurrentView] = useState<View>('karna-picks');
  const [lifecycleSymbol, setLifecycleSymbol] = useState<string | null>(null);
  const [lifecycleFrom, setLifecycleFrom] = useState<View | null>(null);
  const [activeFilter, setActiveFilter] = useState('ALL');
  const [sortBy, setSortBy] = useState('Tier');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedBrokerage, setSelectedBrokerage] = useState<string>('Alpaca');

  // Presence heartbeat
  const { selectedBroker } = useBrokerContext();
  usePresenceHeartbeat(user?.id, currentView, selectedBroker?.broker_mode?.toUpperCase());

  // ─── AUTO-REFRESH on Option Feed ───
  const autoRefreshTimer = useRef<ReturnType<typeof setInterval> | null>(null);

  const getAutoRefreshIntervalMs = useCallback(() => {
    // Only auto-refresh on signals view
    if (currentView !== 'signals') return null;
    if (!selectedStrategy) return null;

    // Get current time in ET
    const now = new Date();
    const et = new Date(now.toLocaleString('en-US', { timeZone: 'America/New_York' }));
    const day = et.getDay();
    if (day === 0 || day === 6) return null; // weekends off

    const hour = et.getHours();
    const mins = et.getMinutes();
    const timeInMins = hour * 60 + mins;

    // Before 9:30 AM or after 4:00 PM ET → no refresh
    if (timeInMins < 570 || timeInMins >= 960) return null;

    const isBeforeNoon = timeInMins < 720; // 12:00 PM

    if (isBeforeNoon) {
      return 180_000;                                         // 3 min
    } else {
      // After noon to 4 PM: 15 min for all
      return 900_000;                                         // 15 min
    }
  }, [currentView, selectedStrategy]);

  useEffect(() => {
    // Clear previous timer
    if (autoRefreshTimer.current) {
      clearInterval(autoRefreshTimer.current);
      autoRefreshTimer.current = null;
    }

    const intervalMs = getAutoRefreshIntervalMs();
    if (intervalMs) {
      autoRefreshTimer.current = setInterval(() => {
        // Re-check time each tick (handles noon crossover)
        const nowMs = getAutoRefreshIntervalMs();
        if (nowMs) {
          refresh();
        } else {
          // Market closed mid-interval, stop
          if (autoRefreshTimer.current) clearInterval(autoRefreshTimer.current);
          autoRefreshTimer.current = null;
        }
      }, intervalMs);
    }

    return () => {
      if (autoRefreshTimer.current) {
        clearInterval(autoRefreshTimer.current);
        autoRefreshTimer.current = null;
      }
    };
  }, [currentView, selectedStrategy, getAutoRefreshIntervalMs, refresh]);

  // ─── GLOBAL IRON GATE DAY SCHEDULER ───
  // Same scan times as Iron Gate Swing (CST-based, every 15 min)
  useEffect(() => {
    const IRON_GATE_DAY_WEBHOOK = 'https://prabhupadala01.app.n8n.cloud/webhook/Irorn_gate_day_trade';
    const IRON_GATE_DAY_SCAN_TIMES = [
      '08:31', '08:45', '09:00', '09:15', '09:30', '09:45',
      '10:00', '10:15', '10:30', '10:45',
      '11:00', '11:15', '11:30', '11:45',
      '12:00', '12:15', '12:30', '12:45',
      '13:00', '13:15', '13:30', '13:45',
      '14:00', '14:15', '14:30', '14:45',
    ];
    const secret = (import.meta.env.VITE_TK_WEBHOOK_SECRET as string | undefined) ?? '';
    const firedRef = new Set<string>();

    const getCSTHHMM = () => {
      const cst = new Date(new Date().toLocaleString('en-US', { timeZone: 'America/Chicago' }));
      return cst.toTimeString().slice(0, 5);
    };

    const check = () => {
      if (!secret) return;
      if (!isCSTWeekday()) return;
      const hhmm = getCSTHHMM();
      if (IRON_GATE_DAY_SCAN_TIMES.includes(hhmm) && !firedRef.has(hhmm)) {
        firedRef.add(hhmm);
        console.log(`[IronGateDay Global] Firing webhook at ${hhmm} CST → ${IRON_GATE_DAY_WEBHOOK}`);
        fetch(IRON_GATE_DAY_WEBHOOK, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-TK-Secret': secret,
          },
          body: JSON.stringify({ triggered_by: `scheduled_${hhmm}` }),
        })
          .then(async res => {
            if (res.ok) {
              const text = await res.text();
              if (!text || text.trim() === '') {
                console.error(`[IronGateDay Global] Webhook rejected at ${hhmm} — empty body (auth failure)`);
              } else {
                console.log(`[IronGateDay Global] Webhook OK at ${hhmm}`);
              }
            } else {
              console.error(`[IronGateDay Global] Webhook failed at ${hhmm}: HTTP ${res.status}`);
            }
          })
          .catch(err => console.error(`[IronGateDay Global] Webhook failed at ${hhmm}:`, err));
      }
    };

    check();
    const i = setInterval(check, 30000);
    const midnight = setInterval(() => { if (getCSTHHMM() === '00:00') firedRef.clear(); }, 60000);
    return () => { clearInterval(i); clearInterval(midnight); };
  }, []);

  // ─── GLOBAL IRON GATE SCHEDULER ───
  // Runs app-wide so webhook fires regardless of which screen is active
  useEffect(() => {
    const IRON_GATE_WEBHOOK = 'https://prabhupadala01.app.n8n.cloud/webhook/irongate-swingtrade1';
    const IRON_GATE_SCAN_TIMES = [
        '08:31', '08:45', '09:00', '09:15', '09:30', '09:45',
        '10:00', '10:15', '10:30', '10:45',
        '11:00', '11:15', '11:30', '11:45',
        '12:00', '12:15', '12:30', '12:45',
        '13:00', '13:15', '13:30', '13:45',
        '14:00', '14:15', '14:30', '14:45',
    ];
    const secret = (import.meta.env.VITE_TK_WEBHOOK_SECRET as string | undefined) ?? '';
    const firedRef = new Set<string>();

    const getCSTHHMM = () => {
      const cst = new Date(new Date().toLocaleString('en-US', { timeZone: 'America/Chicago' }));
      return cst.toTimeString().slice(0, 5);
    };

    const check = () => {
      if (!secret) { console.warn('[IronGate Global] Skipping — VITE_TK_WEBHOOK_SECRET not set'); return; }
      if (!isCSTWeekday()) { console.log('[IronGate Global] Skipping — not a CST weekday'); return; }
      const hhmm = getCSTHHMM();
      console.log(`[IronGate Global] Tick — current CST: ${hhmm} | scan times: ${IRON_GATE_SCAN_TIMES.join(', ')} | fired: ${[...firedRef].join(', ') || 'none'} | match: ${IRON_GATE_SCAN_TIMES.includes(hhmm)} | alreadyFired: ${firedRef.has(hhmm)}`);
      if (IRON_GATE_SCAN_TIMES.includes(hhmm) && !firedRef.has(hhmm)) {
        firedRef.add(hhmm);
        console.log(`[IronGate Global] Firing webhook at ${hhmm} CST → ${IRON_GATE_WEBHOOK}`);
        fetch(IRON_GATE_WEBHOOK, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-TK-Secret': secret,
          },
          body: JSON.stringify({ triggered_by: `scheduled_${hhmm}` }),
        })
          .then(async res => {
            if (res.ok) {
              const text = await res.text();
              if (!text || text.trim() === '') {
                console.error(`[IronGate Global] Webhook rejected at ${hhmm} — empty body (auth failure)`);
              } else {
                console.log(`[IronGate Global] Webhook OK at ${hhmm}`);
              }
            } else {
              console.error(`[IronGate Global] Webhook failed at ${hhmm}: HTTP ${res.status}`);
            }
          })
          .catch(err => console.error(`[IronGate Global] Webhook failed at ${hhmm}:`, err));
      }
    };

    check();
    const i = setInterval(check, 30000);
    const midnight = setInterval(() => { if (getCSTHHMM() === '00:00') firedRef.clear(); }, 60000);
    return () => { clearInterval(i); clearInterval(midnight); };
  }, []);

  // Filter & Sort Logic
  const processedSignals = useMemo(() => {
    let result = [...signals];

    // Ticker search filter
    if (searchQuery.trim()) {
      const q = searchQuery.trim().toUpperCase();
      result = result.filter(s => s.symbol.toUpperCase().includes(q));
    }

    // Filter Logic
    if (activeFilter !== 'ALL') {
      const normalize = (s: string) => s?.toUpperCase() || '';
      const signal = (s: any) => normalize(s.trading_recommendation);

      if (activeFilter === 'STRONG_BUY') {
        // Must contain STRONG and BUY
        result = result.filter(s => signal(s).includes('STRONG') && signal(s).includes('BUY'));
      } else if (activeFilter === 'BUY') {
        // Must contain BUY but NOT STRONG and NOT WEAK
        result = result.filter(s => signal(s).includes('BUY') && !signal(s).includes('STRONG') && !signal(s).includes('WEAK'));
      } else if (activeFilter === 'STRONG_SELL') {
        // Must contain STRONG and SELL
        result = result.filter(s => signal(s).includes('STRONG') && signal(s).includes('SELL'));
      } else if (activeFilter === 'SELL') {
        // Must contain SELL but NOT STRONG and NOT WEAK
        result = result.filter(s => signal(s).includes('SELL') && !signal(s).includes('STRONG') && !signal(s).includes('WEAK'));
      }
    }

    // Sort Logic
    result.sort((a, b) => {
      if (sortBy === 'Symbol') {
        return a.symbol.localeCompare(b.symbol);
      }
      if (sortBy === 'Signal') {
        // Sort by signal strength order usually? Or just string?
        // Let's do simple string for now or custom rank
        const rank = { 'STRONG BUY': 5, 'BUY': 4, 'WEAK BUY': 3, 'WEAK SELL': 2, 'SELL': 1, 'STRONG SELL': 0 };
        const getRank = (s: string) => {
          const u = s?.toUpperCase() || '';
          if (u.includes('STRONG BUY')) return 5;
          if (u === 'BUY') return 4;
          if (u.includes('WEAK BUY')) return 3;
          if (u.includes('WEAK SELL')) return 2;
          if (u === 'SELL') return 1;
          if (u.includes('STRONG SELL')) return 0;
          return -1;
        };
        return getRank(b.trading_recommendation) - getRank(a.trading_recommendation);
      }
      if (sortBy === 'Tier') {
        const rank = { 'A+': 4, 'A': 3, 'B+': 2, 'NO_TRADE': 1 };
        // @ts-ignore
        return (rank[b.tier] || 0) - (rank[a.tier] || 0);
      }
      if (sortBy === 'Analysis Time') {
        return new Date(b.analyzed_at).getTime() - new Date(a.analyzed_at).getTime();
      }
      return 0;
    });
    return result;
  }, [signals, activeFilter, sortBy, searchQuery]);

  const handleManualRefresh = async () => {
    startScan(refresh);
  };

  const handleExecute = (signal: OptionSignal) => {
    setExecutingSignal(signal);
  };

  const handleViewAnalysis = (signal: OptionSignal) => {
    console.log('View analysis:', signal);
  };

  // Auth Loading
  if (authLoading) {
    return (
      <div className="min-h-screen bg-slate-950 flex items-center justify-center">
        <div className="text-center">
          <div className="bg-rh-green p-4 rounded-2xl shadow-2xl shadow-rh-green/30 inline-block mb-4">
            <span className="material-symbols-outlined text-white text-4xl animate-spin">insights</span>
          </div>
          <p className="text-slate-400 font-medium animate-pulse">Loading...</p>
        </div>
      </div>
    );
  }

  // Not Authenticated
  if (!isAuthenticated || verificationStatus === 'unauthorized') {
    if (showRegister) {
      return <RegisterPage onBackToLogin={() => setShowRegister(false)} />;
    }
    return <LoginPage onGoogleLogin={signInWithGoogle} onShowRegister={() => setShowRegister(true)} />;
  }

  // Password Recovery — user clicked reset link in email
  if (isPasswordRecovery) {
    return <ResetPasswordView onDone={clearPasswordRecovery} onSignOut={signOut} />;
  }

  // Verifying
  if (verificationStatus === 'verifying' || verificationStatus === 'idle') {
    return (
      <div className="min-h-screen bg-slate-950 flex items-center justify-center">
        <div className="text-center">
          <div className="bg-rh-green p-4 rounded-2xl shadow-2xl shadow-rh-green/30 inline-block mb-4">
            <span className="material-symbols-outlined text-white text-4xl animate-spin">verified_user</span>
          </div>
          <p className="text-slate-400 font-medium animate-pulse">Verifying access...</p>
        </div>
      </div>
    );
  }

  // Signup
  if (verificationStatus === 'signup') {
    return <SignupForm verificationData={verificationData} session={session} onSignOut={signOut} />;
  }

  // Access Denied
  if (verificationStatus === 'denied') {
    return <AccessDeniedPage onSignOut={signOut} userEmail={verificationData.email || user?.email || undefined} message={verificationData.message} />;
  }

  // PayPal return overlay (for both trial and trial-expired users)
  if (paypalReturn && paypalReturn !== null) {
    const ppContent = paypalReturn === 'upgraded' ? (
      <div style={{ textAlign: 'center' }}>
        <div style={{ width: 64, height: 64, borderRadius: '50%', margin: '0 auto 20px', background: 'rgba(34,197,94,0.15)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <span className="material-symbols-outlined" style={{ color: '#22C55E', fontSize: 36 }}>check_circle</span>
        </div>
        <div style={{ fontSize: 20, fontWeight: 900, color: '#22C55E', marginBottom: 8 }}>You're upgraded!</div>
        <div style={{ fontSize: 13, color: '#7A8C8C', marginBottom: 24 }}>Welcome to TradingKarna Pro.</div>
        <button onClick={() => window.location.reload()} style={{ width: '100%', padding: '14px 0', borderRadius: 10, border: 'none', cursor: 'pointer', background: '#22C55E', color: '#000', fontSize: 14, fontWeight: 800 }}>Reload</button>
      </div>
    ) : paypalReturn === 'cancelled' ? (
      <div style={{ textAlign: 'center' }}>
        <div style={{ width: 64, height: 64, borderRadius: '50%', margin: '0 auto 20px', background: 'rgba(245,158,11,0.15)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <span className="material-symbols-outlined" style={{ color: '#F59E0B', fontSize: 36 }}>cancel</span>
        </div>
        <div style={{ fontSize: 18, fontWeight: 900, color: '#F59E0B', marginBottom: 8 }}>PayPal checkout was cancelled</div>
        <div style={{ fontSize: 13, color: '#7A8C8C', marginBottom: 24 }}>You have not been charged.</div>
        <button onClick={() => setPaypalReturn(null)} style={{ width: '100%', padding: '14px 0', borderRadius: 10, border: 'none', cursor: 'pointer', background: '#1F2A2A', color: '#E0F0E0', fontSize: 14, fontWeight: 800 }}>Continue</button>
      </div>
    ) : paypalReturn === 'timeout' ? (
      <div style={{ textAlign: 'center' }}>
        <div style={{ width: 64, height: 64, borderRadius: '50%', margin: '0 auto 20px', background: 'rgba(59,130,246,0.15)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <span className="material-symbols-outlined" style={{ color: '#3B82F6', fontSize: 36 }}>schedule</span>
        </div>
        <div style={{ fontSize: 18, fontWeight: 900, color: '#E0F0E0', marginBottom: 8 }}>Your payment is still processing</div>
        <div style={{ fontSize: 13, color: '#7A8C8C', marginBottom: 24, lineHeight: 1.6 }}>Your account will unlock automatically. Use Chat with Admin if it takes longer than an hour.</div>
        <div style={{ display: 'flex', gap: 10, flexDirection: 'column' }}>
          <button onClick={() => setPaypalReturn(null)} style={{ width: '100%', padding: '14px 0', borderRadius: 10, border: 'none', cursor: 'pointer', background: '#1F2A2A', color: '#E0F0E0', fontSize: 14, fontWeight: 800 }}>Continue</button>
          <button onClick={() => { setPaypalReturn(null); window.dispatchEvent(new CustomEvent('open-ask-admin')); }} style={{ width: '100%', padding: '12px 0', borderRadius: 10, border: '1px solid rgba(5,150,105,0.4)', background: 'rgba(5,150,105,0.08)', color: '#34D399', fontSize: 12, fontWeight: 700, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6 }}>
            <span className="material-symbols-outlined" style={{ fontSize: 16 }}>chat</span>Chat with Admin
          </button>
        </div>
      </div>
    ) : (
      /* success — polling */
      <div style={{ textAlign: 'center' }}>
        <div style={{ width: 64, height: 64, borderRadius: '50%', margin: '0 auto 20px', background: 'rgba(59,130,246,0.15)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <span className="material-symbols-outlined" style={{ color: '#3B82F6', fontSize: 36, animation: 'spin 1.5s linear infinite' }}>progress_activity</span>
        </div>
        <div style={{ fontSize: 18, fontWeight: 900, color: '#E0F0E0', marginBottom: 8 }}>Confirming your PayPal payment...</div>
        <div style={{ fontSize: 13, color: '#7A8C8C' }}>This usually takes a few seconds.</div>
      </div>
    );

    return (
      <div style={{ minHeight: '100vh', background: '#0D1414', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16, fontFamily: 'Inter, sans-serif', color: '#E0F0E0' }}>
        <style>{`@keyframes spin { from { transform: rotate(0deg); } to { transform: rotate(360deg); } }`}</style>
        <div style={{ background: '#131C1C', border: '1px solid #1F2A2A', borderRadius: 16, padding: '40px 28px', maxWidth: 440, width: '100%' }}>
          {ppContent}
        </div>
      </div>
    );
  }

  // Trial Expired
  if (verificationStatus === 'trial_expired') {
    return (
      <DMProvider userId={user?.id}>
        <TrialExpiredPage onSignOut={signOut} userEmail={verificationData.email || user?.email || undefined} userId={user?.id} fullName={user?.user_metadata?.full_name} />
        <AskAdminMascot />
      </DMProvider>
    );
  }

  // Disclaimer gate — block entire app until accepted
  if (disclaimerAccepted === false && user?.id) {
    return <DisclaimerGate userId={user.id} onAccepted={() => setDisclaimerAccepted(true)} />;
  }

  // Welcome screen — after disclaimer, before main app
  if (welcomeDone === false && user?.id) {
    return (
      <WelcomeScreen
        userId={user.id}
        onDone={(view) => {
          setWelcomeDone(true);
          if (view) setCurrentView(view as View);
        }}
      />
    );
  }

  return (
    <DMProvider userId={user?.id}>
    <div className="flex min-h-screen bg-white dark:bg-[#0a0712] transition-colors font-sans text-slate-900 dark:text-white">
      <Navigation activeView={currentView} onNavigate={setCurrentView} user={user} onSignOut={signOut} role={role} accessLevel={accessLevel} trialDaysLeft={trialDaysLeft} isTrialUser={isTrialUser} onOpenUpgrade={showUpgradeForUser ? () => setUpgradeOpen(true) : undefined} />
      <MessagesDrawer />
      <AskAdminMascot />

      <div className="flex-1 ml-0 md:ml-64 flex flex-col min-h-screen pt-14 md:pt-0 pb-14 md:pb-0">
        <AnnouncementBanner />
        <MarketMoodBanner />
        <MarketPulse isAdmin={role === 'admin'} userId={user?.id} />
        {showTrialBanner && (
          <div className="flex items-center justify-between gap-3 px-4 py-2 bg-amber-500/10 border-b border-amber-500/20 text-amber-400 text-xs font-bold">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="material-symbols-outlined text-sm">timer</span>
              <span>Your trial ends in {trialDaysLeft} {trialDaysLeft === 1 ? 'day' : 'days'}. Upgrade to keep access.</span>
              <button
                onClick={() => setUpgradeOpen(true)}
                className="px-3 py-1 rounded-lg bg-rh-green text-white text-[10px] font-black uppercase tracking-wide hover:bg-rh-green/90 transition-all"
              >
                Upgrade
              </button>
            </div>
            <button onClick={dismissBanner} className="text-amber-500/60 hover:text-amber-400 transition-colors flex-shrink-0">
              <span className="material-symbols-outlined text-sm">close</span>
            </button>
          </div>
        )}
      {currentView === 'chat' ? (
        <div className="flex-1 overflow-hidden">
          <GroupChat />
        </div>
      ) : currentView === 'faq' ? (
        <div className="flex-1 overflow-y-auto">
          <FAQPage />
        </div>
      ) : (
        <div className="flex-1 flex flex-col min-w-0">
          <Header
            lastUpdated={lastUpdated}
            onRefresh={handleManualRefresh}
            loading={loading}
            user={user}
            onSignOut={signOut}
            selectedBrokerage={selectedBrokerage}
            onBrokerageChange={setSelectedBrokerage}
            onNavigate={setCurrentView}
            scanProgress={scanProgress}
            isAdmin={role === 'admin'}
          />

          {currentView === 'pf-home' ? (
            <PortfolioHome onNavigate={v => setCurrentView(v as View)} />
          ) : currentView === 'signals' ? (
            <div className="flex-1 flex flex-col overflow-hidden">
              {/* ── Sub-tab bar ── */}
              <div className="flex items-center gap-1 px-8 pt-5 pb-0 border-b border-gray-100 dark:border-white/5 bg-white dark:bg-transparent">
                {([
                  { id: 'iron-gate', label: 'Iron Gate Swing', icon: 'lock', adminOnly: false },
                  { id: 'iron-gate-v3', label: 'IG Swing v3', icon: 'sprint', adminOnly: false },
                  { id: 'iron-gate-day', label: 'Iron Gate Day', icon: 'bolt', adminOnly: false },
                  { id: 'iron-gate-mr', label: 'Iron Gate MR', icon: 'magnet', adminOnly: false },
                ] as const).filter(tab => !tab.adminOnly || role === 'admin').map(tab => (
                  <button
                    key={tab.id}
                    onClick={() => setActiveTab(tab.id)}
                    className={`flex items-center gap-1.5 px-4 py-2.5 text-xs font-bold uppercase tracking-wider border-b-2 transition-all ${activeTab === tab.id
                      ? 'border-rh-green text-rh-green'
                      : 'border-transparent text-slate-400 hover:text-slate-700 dark:hover:text-white'
                      }`}
                  >
                    <span className="material-symbols-outlined text-base">{tab.icon}</span>
                    {tab.label}
                  </button>
                ))}
                {strategies.filter(s => {
                  if (['iron_gate', 'iron_gate_day', 'day_trade', 'swing_trade'].includes(s.strategy)) return false;
                  if (role !== 'admin') return false;
                  return true;
                }).map(strategy => (
                  <button
                    key={strategy.strategy}
                    onClick={() => setActiveTab(strategy.strategy)}
                    className={`flex items-center gap-1.5 px-4 py-2.5 text-xs font-bold uppercase tracking-wider border-b-2 transition-all ${activeTab === strategy.strategy
                      ? 'border-rh-green text-rh-green'
                      : 'border-transparent text-slate-400 hover:text-slate-700 dark:hover:text-white'
                      }`}
                  >
                    <span className="material-symbols-outlined text-base">{strategy.icon}</span>
                    {strategy.display_name}
                  </button>
                ))}
              </div>

              {/* ── Tab content ── */}
              {!['iron-gate', 'iron-gate-v3', 'iron-gate-day', 'iron-gate-mr'].includes(activeTab) && activeTab !== 'iron-gate-v2' && (
                <main className="flex-1 p-8 overflow-y-auto">
                  {/* Data Delay Banner */}
                  <DataDelayBanner onRefresh={refresh} loading={loading} isAdmin={role === 'admin'} />

                  {/* Scan Times + Webhook Trigger */}
                  <ScanTimesBar activeTab={activeTab} />

                  {/* Stats Bar */}
                  <OptionSignalStats signals={signals} onFilterClick={setActiveFilter} />

                  {/* Header / Filter Section */}
                  <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 mb-6">
                    <div>
                      <h2 className="text-2xl font-black text-slate-900 dark:text-white tracking-tight flex items-center gap-2">
                        Option Feed
                        <span className="text-xs font-bold text-slate-400 bg-slate-100 dark:bg-white/5 px-2 py-1 rounded-md align-middle">{processedSignals.length} Active</span>
                      </h2>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 font-medium">
                        {lastUpdated ? `Last updated ${lastUpdated.toLocaleTimeString()}` : 'Real-time data stream'} • Connected to Supabase
                      </p>
                    </div>
                    <div className="flex-1 md:flex-none">
                      <OptionSignalFilters
                        activeFilter={activeFilter}
                        onFilterChange={setActiveFilter}
                        sortBy={sortBy}
                        onSortChange={setSortBy}
                        searchQuery={searchQuery}
                        onSearchChange={setSearchQuery}
                      />
                    </div>
                  </div>

                  {error && (
                    <div className="bg-red-500/5 border border-red-500/20 rounded-xl p-4 mb-6 flex items-center gap-3">
                      <span className="material-symbols-outlined text-red-500 text-xl">error</span>
                      <div className="flex-1">
                        <p className="text-sm font-bold text-red-600 dark:text-red-400">Connection Failed</p>
                        <p className="text-xs text-red-600/70 dark:text-red-400/70">{error}</p>
                      </div>
                      <button onClick={refresh} className="text-xs font-bold text-red-500 hover:text-red-600 uppercase tracking-wide">Retry</button>
                    </div>
                  )}

                  {loading && signals.length === 0 && (
                    <div className="flex items-center justify-center h-64">
                      <div className="text-center">
                        <span className="material-symbols-outlined text-4xl text-rh-green animate-spin-slow">refresh</span>
                        <p className="text-slate-400 mt-4 font-medium animate-pulse">Syncing OptionChain Data...</p>
                      </div>
                    </div>
                  )}

                  {!loading && (
                    <OptionFeedGrid
                      signals={processedSignals}
                      onViewAnalysis={handleViewAnalysis}
                      onExecute={handleExecute}
                      onQuickTrade={setQuickTradeSignal}
                      accessLevel={accessLevel}
                      onClearFilters={() => setActiveFilter('ALL')}
                    />
                  )}

                  <div className="mt-12 text-center border-t border-gray-100 dark:border-white/5 pt-8">
                    <p className="text-[10px] text-slate-400 uppercase font-bold tracking-widest opacity-60">
                      Option Feed AI • v2.1.0 • Connected to Supabase
                    </p>
                  </div>
                </main>
              )}

              {activeTab === 'iron-gate' && (
                <div className="flex-1 overflow-y-auto">
                  <IronGateTracker onExecute={setExecutingSignal} role={role} onNavigateToLifecycle={(sym) => { setLifecycleSymbol(sym); setLifecycleFrom('signals'); setCurrentView('lifecycle'); }} />
                </div>
              )}

              {activeTab === 'iron-gate-v3' && (
                <div className="flex-1 overflow-y-auto">
                  <IronGateSwingV3 role={role} onExecute={setExecutingSignal} />
                </div>
              )}

              {activeTab === 'iron-gate-day' && (
                <div className="flex-1 overflow-y-auto">
                  <IronGateDayTracker onExecute={setExecutingSignal} />
                </div>
              )}

              {activeTab === 'iron-gate-mr' && (
                <div className="flex-1 overflow-y-auto">
                  <IronGateMRDashboard onExecute={setExecutingSignal} />
                </div>
              )}


            </div>
          ) : currentView === 'portfolio' ? (
            <PortfolioErrorBoundary><PortfolioPage onNavigate={setCurrentView} /></PortfolioErrorBoundary>
          ) : currentView === 'robinhood' ? (
            <RobinhoodPage />
          ) : currentView === 'ai-hub' ? (
            <div className="flex-1 overflow-hidden relative flex flex-col">
              <AIHub />
            </div>
          ) : currentView === 'smart-feed' ? (
            <StockFeedView onExecute={setExecutingSignal} role={role} onNavigateToLifecycle={(sym) => { setLifecycleSymbol(sym); setLifecycleFrom('smart-feed'); setCurrentView('lifecycle'); }} />
          ) : currentView === 'structure' ? (
            <div className="flex-1 overflow-y-auto">
              <StructureBoard onNavigateToLifecycle={(sym) => { setLifecycleSymbol(sym); setLifecycleFrom('structure'); setCurrentView('lifecycle'); }} />
            </div>
          ) : currentView === 'quick-trade' ? (
            <div className="flex-1 overflow-hidden">
              <QuickTradePage />
            </div>
          ) : currentView === 'auto-trade' ? (
            <AutoTradePage userId={user?.id || ''} isAdmin={role === 'admin'} autoTradeAllowed={autoTradeAllowed} />
          ) : currentView === 'settings' ? (
            <div className="flex-1 overflow-y-auto">
              <UserProfilePage />
            </div>
          ) : currentView === 'trending' ? (
            <div className="flex-1 overflow-y-auto">
              <TrendingStocks onNavigateToLifecycle={(sym) => { setLifecycleSymbol(sym); setLifecycleFrom('trending'); setCurrentView('lifecycle'); }} />
            </div>
          ) : currentView === 'market-news' ? (
            <div className="flex-1 overflow-hidden">
              <NewsFeed />
            </div>
          ) : currentView === 'lifecycle' ? (
            <div className="flex-1 overflow-hidden">
              <StockLifecycleView
                initialSymbol={lifecycleSymbol}
                onBack={lifecycleFrom ? () => { setCurrentView(lifecycleFrom!); setLifecycleSymbol(null); setLifecycleFrom(null); } : undefined}
                backLabel={lifecycleFrom === 'smart-feed' ? 'Stock Feed' : lifecycleFrom === 'signals' ? 'Option Feed' : lifecycleFrom === 'structure' ? 'Structure' : lifecycleFrom === 'trending' ? 'Trending' : undefined}
                onSymbolConsumed={() => setLifecycleSymbol(null)}
              />
            </div>
          ) : currentView === 'etf-forecast' ? (
            <div className="flex-1 overflow-y-auto">
              <ETFForecastDashboard />
            </div>
          ) : currentView === 'karna-picks' ? (
            <div className="flex-1 overflow-y-auto">
              <KarnaPicks />
            </div>
          ) : currentView === 'ict-gate' ? (
            <div className="flex-1 overflow-y-auto">
              <ICTGate />
            </div>
          ) : currentView === 'india-signals' ? (
            <div className="flex-1 overflow-y-auto">
              <IndiaSignalTracker />
            </div>
          ) : currentView === 'disclosure' ? (
            <DisclaimerPage userId={user?.id} onBack={() => setCurrentView('signals')} />
          ) : currentView === 'presence' && role === 'admin' ? (
            <AdminPresence />
          ) : currentView === 'admin' && role === 'admin' ? (
            <div className="flex-1 overflow-y-auto bg-slate-50 dark:bg-[#0a0712]">
              <AdminPanel currentUser={user} />
            </div>
          ) : (
            <div className="flex-1 flex flex-col items-center justify-center text-slate-400">
              <div className="w-24 h-24 bg-slate-100 dark:bg-white/5 rounded-full flex items-center justify-center mb-6">
                <span className="material-symbols-outlined text-5xl opacity-40">construction</span>
              </div>
              <h3 className="text-xl font-black text-slate-900 dark:text-white mb-2 uppercase tracking-tight">Coming Soon</h3>
            </div>
          )}
        </div>
      )}
      </div>

      {/* Trade Modal */}
      <ExecuteTradeModal
        isOpen={!!executingSignal}
        signal={executingSignal}
        onClose={() => setExecutingSignal(null)}
        onSuccess={() => {
          setExecutingSignal(null);
          refresh();
        }}
        onNavigate={(view) => { setExecutingSignal(null); setCurrentView(view as View); }}
      />

      {/* Upgrade Modal */}
      <UpgradeModal
        open={upgradeOpen}
        onClose={() => setUpgradeOpen(false)}
        userId={user?.id}
        userEmail={user?.email}
        trialDaysLeft={trialDaysLeft}
      />

      {/* Quick Trade Modal */}
      <QuickTradeModal
        isOpen={!!quickTradeSignal}
        signal={quickTradeSignal}
        onClose={() => setQuickTradeSignal(null)}
        onSuccess={() => {
          setQuickTradeSignal(null);
          refresh();
        }}
        onNavigate={(view) => { setQuickTradeSignal(null); setCurrentView(view as View); }}
      />
    </div>
    </DMProvider>
  );
};

export default App;
