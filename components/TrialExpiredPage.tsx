import React, { useState, useEffect } from 'react';
import { supabase } from '../services/supabase';

interface TrialExpiredPageProps {
    onSignOut: () => void;
    userEmail?: string;
    userId?: string;
    fullName?: string;
}

const TrialExpiredPage: React.FC<TrialExpiredPageProps> = ({ onSignOut, userEmail, userId, fullName }) => {
    const [requestSent, setRequestSent] = useState(false);
    const [sending, setSending] = useState(false);

    // Check if a pending request already exists
    useEffect(() => {
        if (!userId) return;
        supabase.from('upgrade_requests').select('id')
            .eq('user_id', userId).eq('status', 'pending')
            .limit(1).maybeSingle()
            .then(({ data }) => { if (data) setRequestSent(true); });
    }, [userId]);

    const handleRequestUpgrade = async () => {
        setSending(true);
        try {
            // Double-check no pending request exists
            if (userId) {
                const { data: existing } = await supabase.from('upgrade_requests').select('id')
                    .eq('user_id', userId).eq('status', 'pending')
                    .limit(1).maybeSingle();
                if (existing) { setRequestSent(true); setSending(false); return; }
            }

            const response = await fetch('https://prabhupadala01.app.n8n.cloud/webhook/upgrade-request', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    user_id: userId || null,
                    email: userEmail || null,
                    full_name: fullName || 'Unknown',
                    current_level: 'signal',
                    requested_level: 'trade',
                    request_source: 'trial_expired',
                    message: null,
                }),
            });

            if (response.ok) {
                setRequestSent(true);
            }
        } catch (e) {
            console.error('Upgrade request failed:', e);
        } finally {
            setSending(false);
        }
    };

    return (
        <div className="min-h-screen bg-gradient-to-br from-slate-950 via-slate-900 to-slate-800 flex items-center justify-center p-6 relative overflow-hidden">
            {/* Animated background */}
            <div className="absolute inset-0 overflow-hidden pointer-events-none">
                <div className="absolute -top-40 -right-40 w-96 h-96 bg-amber-500/10 rounded-full blur-3xl animate-pulse" />
                <div className="absolute -bottom-40 -left-40 w-96 h-96 bg-amber-600/5 rounded-full blur-3xl animate-pulse" style={{ animationDelay: '1s' }} />
            </div>

            <div className="relative w-full max-w-md text-center">
                {/* Icon */}
                <div className="inline-flex items-center justify-center mb-6">
                    <div className="bg-amber-500/10 border-amber-500/20 p-5 rounded-2xl border">
                        <span className="material-symbols-outlined text-amber-400 text-5xl">timer_off</span>
                    </div>
                </div>

                {/* Title */}
                <h1 className="text-3xl font-black tracking-tight mb-3 text-white">
                    Free Trial Expired
                </h1>

                <p className="text-slate-400 text-sm mb-2">
                    Your 15-day free trial has ended. Upgrade your plan to continue using Signal Feed.
                </p>
                <p className="text-slate-500 text-xs mb-6">
                    Your access request has been sent to the admin.
                </p>

                {userEmail && (
                    <p className="text-slate-500 text-xs mb-6">
                        Signed in as <span className="text-slate-300 font-medium">{userEmail}</span>
                    </p>
                )}

                {/* Info Card */}
                <div className="bg-white/[0.03] backdrop-blur-2xl rounded-2xl border border-white/[0.08] p-6 mb-6">
                    <div className="flex items-start gap-3 text-left">
                        <span className="material-symbols-outlined text-amber-400 text-xl mt-0.5">rocket_launch</span>
                        <div>
                            <p className="text-sm text-slate-300 font-medium mb-1">Upgrade to Continue</p>
                            <p className="text-xs text-slate-500 leading-relaxed">
                                Request an upgrade to unlock full access to the Signal Feed trading terminal.
                            </p>
                        </div>
                    </div>
                </div>

                {/* Request Upgrade Button */}
                {requestSent ? (
                    <div className="w-full flex items-center justify-center gap-2 bg-rh-green/10 text-rh-green font-medium py-3 px-6 rounded-xl border border-rh-green/20 mb-3">
                        <span className="material-symbols-outlined text-lg">check_circle</span>
                        <span className="text-sm">Request Sent — An admin will review your request shortly</span>
                    </div>
                ) : (
                    <button
                        onClick={handleRequestUpgrade}
                        disabled={sending}
                        className="w-full flex items-center justify-center gap-2 bg-amber-500 hover:bg-amber-400 text-black font-bold py-3 px-6 rounded-xl transition-all duration-200 active:scale-[0.98] mb-3 disabled:opacity-60"
                    >
                        <span className={`material-symbols-outlined text-lg ${sending ? 'animate-spin' : ''}`}>{sending ? 'sync' : 'upgrade'}</span>
                        <span className="text-sm">{sending ? 'Sending Request...' : 'Request Upgrade'}</span>
                    </button>
                )}

                {/* Sign Out Button */}
                <button
                    onClick={onSignOut}
                    className="w-full flex items-center justify-center gap-2 bg-white/5 hover:bg-white/10 text-white font-medium py-3 px-6 rounded-xl border border-white/10 transition-all duration-200 active:scale-[0.98]"
                >
                    <span className="material-symbols-outlined text-lg">logout</span>
                    <span className="text-sm">Sign Out & Switch Account</span>
                </button>
            </div>
        </div>
    );
};

export default TrialExpiredPage;
