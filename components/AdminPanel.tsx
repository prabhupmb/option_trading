import React, { useState, useEffect } from 'react';
import { supabase } from '../services/supabase';
import { UserProfile, UserRole, AccessLevel } from '../types';
import type { User } from '@supabase/supabase-js';
import AdminMissedTrades from './AdminMissedTrades';
import AdminMascotFAQ from './AdminMascotFAQ';
import AdminScorecard from './AdminScorecard';
import AdminTradeReview from './AdminTradeReview';

type AdminTab = 'overview' | 'missed-trades' | 'scorecard' | 'trade-review' | 'mascot-faq';


const WEBHOOK_APPROVE_USER = import.meta.env.VITE_WEBHOOK_APPROVE_USER || 'https://prabhupadala01.app.n8n.cloud/webhook/approve-user';
const WEBHOOK_UPGRADE_USER = import.meta.env.VITE_WEBHOOK_UPGRADE_USER || 'https://prabhupadala01.app.n8n.cloud/webhook/upgrade-user';

interface UpgradeRequest {
    id: number;
    user_id: string;
    email: string;
    full_name: string | null;
    current_level: string;
    requested_level: string;
    request_source: string;
    message: string | null;
    status: string;
    reviewed_by: string | null;
    review_note: string | null;
    reviewed_at: string | null;
    created_at: string;
    updated_at: string;
}

interface AdminPanelProps {
    currentUser: User | null;
}

const AdminPanel: React.FC<AdminPanelProps> = ({ currentUser }) => {
    const [adminTab, setAdminTab] = useState<AdminTab>('overview');
    const [users, setUsers] = useState<UserProfile[]>([]);
    const [trialExpiredUsers, setTrialExpiredUsers] = useState<any[]>([]);
    const [upgradeRequests, setUpgradeRequests] = useState<UpgradeRequest[]>([]);
    const [loading, setLoading] = useState(true);
    const [refreshing, setRefreshing] = useState(false);
    const [editingUser, setEditingUser] = useState<UserProfile | null>(null);
    const [actionReason, setActionReason] = useState('');
    const [showConfirm, setShowConfirm] = useState(false);
    const [pendingChange, setPendingChange] = useState<{ field: keyof UserProfile, value: any } | null>(null);
    const [pendingOpen, setPendingOpen] = useState(true);
    const [upgradeOpen, setUpgradeOpen] = useState(true);

    // ── Reject user state ──
    const [rejectDialog, setRejectDialog] = useState<{ userId: string; userName: string; email: string } | null>(null);
    const [rejectMessage, setRejectMessage] = useState('');
    const [isRejecting, setIsRejecting] = useState(false);

    // ── Delete user state ──
    const [deletingUser, setDeletingUser] = useState<UserProfile | null>(null);
    const [deleteConfirmInput, setDeleteConfirmInput] = useState('');
    const [isDeleting, setIsDeleting] = useState(false);
    const [toast, setToast] = useState<{ msg: string; type: 'success' | 'error' } | null>(null);

    // ── Announcements state ──
    const [announcements, setAnnouncements] = useState<{ id: string; message: string; type: string; is_active: boolean; created_at: string }[]>([]);
    const [newMsg, setNewMsg] = useState('');
    const [newType, setNewType] = useState<'info' | 'warning' | 'success'>('info');
    const [posting, setPosting] = useState(false);
    const [announcementsOpen, setAnnouncementsOpen] = useState(true);

    const showToast = (msg: string, type: 'success' | 'error' = 'success') => {
        setToast({ msg, type });
        setTimeout(() => setToast(null), 5000);
    };

    const openDeleteModal = (user: UserProfile) => {
        setDeletingUser(user);
        setDeleteConfirmInput('');
    };

    const handleDeleteUser = async () => {
        if (!deletingUser) return;
        const userName = deletingUser.username || deletingUser.user_name || '';
        if (deleteConfirmInput !== userName) return;

        setIsDeleting(true);
        try {
            const { data: { session } } = await supabase.auth.getSession();
            const response = await fetch(
                'https://prabhupadala01.app.n8n.cloud/webhook/admin-delete-user',
                {
                    method: 'POST',
                    headers: {
                        'Content-Type': 'application/json',
                        'Authorization': `Bearer ${session?.access_token || ''}`,
                    },
                    body: JSON.stringify({ targetUserName: userName }),
                }
            );

            let result: any = {};
            try { result = await response.json(); } catch { /* non-JSON body */ }

            // n8n wraps Supabase Auth 409 as a 200 response with error message in body
            const is409 = response.status === 409 ||
                (result.error || result.message || '').toString().includes('409');

            if (is409) {
                // User already removed from Auth — just clean up public.users
                await supabase.from('users').delete().eq('user_name', userName);
                showToast(`✅ User "${userName}" removed successfully`, 'success');
                setDeletingUser(null);
                await fetchUsers();
                return;
            }

            if (response.ok && result.success !== false) {
                showToast(`✅ User "${userName}" deleted successfully`, 'success');
                setDeletingUser(null);
                await fetchUsers();
            } else {
                showToast(result.error || result.message || `Delete failed (${response.status})`, 'error');
            }
        } catch (err: any) {
            showToast(err?.message || 'Network error during delete', 'error');
        } finally {
            setIsDeleting(false);
        }
    };

    const fetchAnnouncements = async () => {
        const { data } = await supabase
            .from('announcements')
            .select('*')
            .order('created_at', { ascending: false })
            .limit(10);
        setAnnouncements(data ?? []);
    };

    const handlePostAnnouncement = async () => {
        if (!newMsg.trim() || posting) return;
        setPosting(true);
        try {
            await supabase.from('announcements').insert({ message: newMsg.trim(), type: newType, is_active: true });
            setNewMsg('');
            await fetchAnnouncements();
            showToast('Announcement posted to all customers', 'success');
        } finally {
            setPosting(false);
        }
    };

    const handleToggleAnnouncement = async (id: string, is_active: boolean) => {
        await supabase.from('announcements').update({ is_active: !is_active }).eq('id', id);
        await fetchAnnouncements();
    };

    const handleDeleteAnnouncement = async (id: string) => {
        await supabase.from('announcements').delete().eq('id', id);
        await fetchAnnouncements();
    };

    const fetchTrialExpired = async () => {
        const { data } = await supabase
            .from('v_admin_trial_expired')
            .select('*')
            .order('trial_ends_at', { ascending: true });
        setTrialExpiredUsers(data ?? []);
    };

    useEffect(() => {
        fetchUsers();
        fetchTrialExpired();
        fetchUpgradeRequests();
        fetchAnnouncements();
    }, []);

    const fetchUsers = async () => {
        setLoading(true);
        const { data, error } = await supabase
            .from('users')
            .select('*')
            .order('created_at', { ascending: false });

        if (error) {
            console.error('Error fetching users:', error);
        } else {
            setUsers(data || []);
        }
        setLoading(false);
    };

    const fetchUpgradeRequests = async () => {
        const { data, error } = await supabase
            .from('upgrade_requests')
            .select('*')
            .eq('status', 'pending')
            .order('created_at', { ascending: false });

        if (error) {
            console.error('Error fetching upgrade requests:', error);
        } else {
            setUpgradeRequests(data || []);
        }
    };

    const handleEditClick = (user: UserProfile) => {
        setEditingUser(user);
        setActionReason('');
        setShowConfirm(false);
        setPendingChange(null);
    };

    const confirmChange = (field: keyof UserProfile, value: any) => {
        setPendingChange({ field, value });
        setShowConfirm(true);
    };

    const executeChange = async () => {
        if (!editingUser || !pendingChange || !currentUser) return;

        const oldValue = editingUser[pendingChange.field];
        const newValue = pendingChange.value;

        // 1. Update User — use .select() to verify the update actually happened
        const { data: updatedRows, error: updateError } = await supabase
            .from('users')
            .update({ [pendingChange.field]: newValue })
            .eq('id', editingUser.id)
            .select();

        if (updateError) {
            alert('Failed to update user: ' + updateError.message);
            console.error('Update error:', updateError);
            return;
        }

        if (!updatedRows || updatedRows.length === 0) {
            alert('Update failed: No rows were affected. This may be a permissions (RLS) issue. Check your Supabase RLS policies on the "users" table allow admin updates.');
            console.error('Update returned 0 rows. RLS may be blocking the update. User ID:', editingUser.id, 'Field:', pendingChange.field, 'Value:', newValue);
            return;
        }

        console.log('User updated successfully:', updatedRows[0]);

        // 2. Log Access Change
        const { error: logError } = await supabase
            .from('user_access_log')
            .insert({
                user_id: editingUser.id,
                changed_field: pendingChange.field,
                old_value: String(oldValue),
                new_value: String(newValue),
                changed_by: currentUser.email,
                reason: actionReason || 'Admin Update'
            });

        if (logError) {
            console.error('Failed to log access change:', logError);
        }

        // Refresh & Close
        await fetchUsers();
        setEditingUser(null);
        setShowConfirm(false);
    };

    const quickAction = async (userId: string, updates: Record<string, any>, reason: string, userEmail?: string, userName?: string) => {
        // Determine which webhook to call based on the action
        const isApproval = 'is_active' in updates;
        const webhookUrl = isApproval ? WEBHOOK_APPROVE_USER : WEBHOOK_UPGRADE_USER;

        if (!webhookUrl) {
            alert('Webhook URL not configured. Set VITE_WEBHOOK_APPROVE_USER / VITE_WEBHOOK_UPGRADE_USER in your .env file.');
            return;
        }

        try {
            const response = await fetch(webhookUrl, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    user_id: userId,
                    action: reason,
                    updates,
                    admin_email: currentUser?.email || 'unknown',
                    user_email: userEmail || undefined,
                    user_name: userName || undefined,
                    send_welcome_email: isApproval && updates.is_active === true,
                    timestamp: new Date().toISOString(),
                }),
            });

            if (!response.ok) {
                const errorText = await response.text();
                alert('Webhook failed: ' + errorText);
                return;
            }

            await fetchUsers();
        } catch (err: any) {
            alert('Webhook request failed: ' + (err.message || 'Network error'));
        }
    };

    const handleRejectWithMessage = async () => {
        if (!rejectDialog || !rejectMessage.trim()) return;
        setIsRejecting(true);
        try {
            await quickAction(rejectDialog.userId, { is_active: false, rejection_message: rejectMessage.trim() }, `Rejected: ${rejectMessage.trim()}`, rejectDialog.email, rejectDialog.userName);
            showToast(`User "${rejectDialog.userName}" rejected with message sent.`, 'success');
            setRejectDialog(null);
            setRejectMessage('');
        } finally {
            setIsRejecting(false);
        }
    };

    const handleUpgradeAction = async (request: UpgradeRequest, action: 'approved' | 'rejected', newLevel?: string) => {
        const reviewNote = action === 'approved'
            ? `Upgraded to ${newLevel || request.requested_level} access`
            : 'Request rejected by admin';

        try {
            const response = await fetch('https://prabhupadala01.app.n8n.cloud/webhook/upgrade-review', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    request_id: request.id,
                    action: action === 'approved' ? 'approve' : 'reject',
                    reviewed_by: currentUser?.id || currentUser?.email || 'unknown',
                    review_note: reviewNote,
                }),
            });

            if (!response.ok) {
                const errorText = await response.text();
                alert('Failed to process request: ' + errorText);
                return;
            }
        } catch (err: any) {
            alert('Request failed: ' + (err.message || 'Network error'));
            return;
        }

        await fetchUpgradeRequests();
        await fetchUsers();
    };

    const timeAgo = (dateStr: string) => {
        const diff = Date.now() - new Date(dateStr).getTime();
        const mins = Math.floor(diff / 60000);
        if (mins < 60) return `${mins}m ago`;
        const hrs = Math.floor(mins / 60);
        if (hrs < 24) return `${hrs}h ago`;
        const days = Math.floor(hrs / 24);
        return `${days}d ago`;
    };

    const formatDate = (dateStr?: string) => {
        if (!dateStr) return 'N/A';
        return new Date(dateStr).toLocaleDateString('en-US', {
            month: 'short', day: 'numeric', year: 'numeric',
        });
    };

    const getDisplayName = (user: UserProfile) =>
        user.full_name || user.name || user.username || user.user_name || 'Unnamed';

    const handleRefresh = async () => {
        setRefreshing(true);
        await Promise.all([fetchUsers(), fetchTrialExpired(), fetchUpgradeRequests()]);
        setRefreshing(false);
    };

    const handleTrialAction = async (user: any, action: 'approve' | 'extend' | 'reject') => {
        const now = new Date().toISOString();
        let updates: Record<string, any>;
        if (action === 'approve') {
            updates = { is_active: true, access_level: 'trade', review_decision: 'approved', reviewed_at: now };
        } else if (action === 'extend') {
            const ext = new Date();
            ext.setDate(ext.getDate() + 15);
            updates = { is_active: true, trial_ends_at: ext.toISOString(), review_decision: null };
        } else {
            updates = { review_decision: 'rejected', reviewed_at: now };
        }
        const { error } = await supabase.from('users').update(updates).eq('id', user.id);
        if (error) {
            showToast(`Failed: ${error.message}`, 'error');
            return;
        }
        showToast(
            action === 'approve' ? `${user.email} approved for paid access` :
            action === 'extend' ? `${user.email} trial extended 15 days` :
            `${user.email} rejected`,
            'success'
        );
        await Promise.all([fetchUsers(), fetchTrialExpired()]);
    };

    return (
        <div className="p-8 max-w-7xl mx-auto text-slate-900 dark:text-white">

            {/* Toast */}
            {toast && (
                <div className={`fixed top-5 right-5 z-[200] px-5 py-3 rounded-xl border text-sm font-bold shadow-2xl transition-all ${toast.type === 'success'
                        ? 'bg-emerald-950/95 border-emerald-600/50 text-emerald-300'
                        : 'bg-red-950/95 border-red-600/50 text-red-300'
                    }`}>
                    {toast.msg}
                </div>
            )}
            <div className="flex items-center justify-between mb-8">
                <h1 className="text-3xl font-black flex items-center gap-3">
                    <span className="material-symbols-outlined text-4xl text-rh-green">admin_panel_settings</span>
                    Admin Panel
                </h1>
                <button
                    onClick={handleRefresh}
                    disabled={refreshing}
                    className="flex items-center gap-2 bg-white dark:bg-white/5 hover:bg-slate-50 dark:hover:bg-white/10 border border-gray-200 dark:border-white/10 text-slate-700 dark:text-white font-bold py-2.5 px-5 rounded-xl transition-all active:scale-[0.97] disabled:opacity-60"
                >
                    <span className={`material-symbols-outlined text-lg ${refreshing ? 'animate-spin' : ''}`}>sync</span>
                    <span className="text-sm">{refreshing ? 'Refreshing...' : 'Refresh'}</span>
                </button>
            </div>

            {/* ── Tab Bar ── */}
            <div className="flex items-center gap-1 mb-6 border-b border-gray-200 dark:border-white/10">
                {([
                    { id: 'overview' as AdminTab, label: 'Overview', icon: 'dashboard' },
                    { id: 'missed-trades' as AdminTab, label: 'Missed Trades', icon: 'search_off' },
                    { id: 'scorecard' as AdminTab, label: 'Scorecard', icon: 'scoreboard' },
                    { id: 'trade-review' as AdminTab, label: 'Trade Review', icon: 'rate_review' },
                    { id: 'mascot-faq' as AdminTab, label: 'Mascot FAQ', icon: 'psychology' },
                ]).map(tab => (
                    <button
                        key={tab.id}
                        onClick={() => setAdminTab(tab.id)}
                        className={`flex items-center gap-1.5 px-4 py-2.5 text-xs font-bold uppercase tracking-wider border-b-2 transition-all ${adminTab === tab.id
                            ? 'border-rh-green text-rh-green'
                            : 'border-transparent text-slate-400 hover:text-slate-700 dark:hover:text-white'
                            }`}
                    >
                        <span className="material-symbols-outlined text-base">{tab.icon}</span>
                        {tab.label}
                    </button>
                ))}
            </div>

            {adminTab === 'missed-trades' ? (
                <AdminMissedTrades />
            ) : adminTab === 'scorecard' ? (
                <AdminScorecard />
            ) : adminTab === 'trade-review' ? (
                <AdminTradeReview />
            ) : adminTab === 'mascot-faq' ? (
                <AdminMascotFAQ />
            ) : (
            <>
            {/* ── Announcements Section ── */}
            <div className="mb-6 bg-white dark:bg-[#1e2124] rounded-2xl border border-[#00BCD4]/20 shadow-lg overflow-hidden">
                <button
                    onClick={() => setAnnouncementsOpen(!announcementsOpen)}
                    className="w-full flex items-center justify-between p-5 hover:bg-[#00BCD4]/5 transition-colors"
                >
                    <div className="flex items-center gap-3">
                        <span className="material-symbols-outlined text-[#00BCD4]">campaign</span>
                        <span className="font-bold text-sm text-slate-900 dark:text-white">Announcements</span>
                        {announcements.filter(a => a.is_active).length > 0 && (
                            <span className="bg-[#00BCD4] text-white text-[10px] font-black px-2 py-0.5 rounded-full">
                                {announcements.filter(a => a.is_active).length} active
                            </span>
                        )}
                    </div>
                    <span className="material-symbols-outlined text-slate-400">{announcementsOpen ? 'expand_less' : 'expand_more'}</span>
                </button>
                {announcementsOpen && (
                    <div className="border-t border-[#00BCD4]/10 p-5 space-y-4">
                        {/* Compose */}
                        <div className="space-y-3">
                            <p className="text-xs text-slate-500 dark:text-slate-400 font-medium">Post a new announcement — all customers see it as a banner when they log in.</p>
                            <textarea
                                value={newMsg}
                                onChange={e => setNewMsg(e.target.value)}
                                placeholder="Type your announcement message..."
                                rows={2}
                                className="w-full bg-slate-50 dark:bg-black/30 border border-gray-200 dark:border-white/10 rounded-xl px-4 py-3 text-sm text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-[#00BCD4]/30 focus:border-[#00BCD4]/50 transition-all resize-none"
                            />
                            <div className="flex items-center gap-3">
                                {/* Type picker */}
                                <div className="flex gap-2">
                                    {(['info', 'warning', 'success'] as const).map(t => (
                                        <button
                                            key={t}
                                            onClick={() => setNewType(t)}
                                            className={`px-3 py-1.5 rounded-lg text-xs font-bold capitalize transition-all ${newType === t
                                                ? t === 'info' ? 'bg-[#00BCD4] text-white'
                                                    : t === 'warning' ? 'bg-amber-500 text-white'
                                                        : 'bg-rh-green text-white'
                                                : 'bg-slate-100 dark:bg-white/5 text-slate-500 dark:text-gray-400 border border-gray-200 dark:border-white/10'
                                                }`}
                                        >
                                            {t === 'info' ? 'Info' : t === 'warning' ? 'Warning' : 'Success'}
                                        </button>
                                    ))}
                                </div>
                                <button
                                    onClick={handlePostAnnouncement}
                                    disabled={!newMsg.trim() || posting}
                                    className="ml-auto flex items-center gap-2 bg-[#00BCD4] hover:bg-[#00BCD4]/80 disabled:opacity-40 disabled:cursor-not-allowed text-white font-bold py-2 px-4 rounded-xl text-sm transition-all active:scale-[0.97]"
                                >
                                    {posting ? (
                                        <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                                    ) : (
                                        <span className="material-symbols-outlined text-lg">send</span>
                                    )}
                                    {posting ? 'Posting...' : 'Post'}
                                </button>
                            </div>
                        </div>

                        {/* Existing announcements */}
                        {announcements.length > 0 && (
                            <div className="space-y-2 pt-2 border-t border-gray-100 dark:border-white/5">
                                <p className="text-[10px] text-slate-400 font-bold uppercase tracking-widest">Recent</p>
                                {announcements.map(a => (
                                    <div key={a.id} className={`flex items-start gap-3 p-3 rounded-xl border transition-colors ${a.is_active
                                        ? a.type === 'info' ? 'bg-[#00BCD4]/5 border-[#00BCD4]/20'
                                            : a.type === 'warning' ? 'bg-amber-500/5 border-amber-500/20'
                                                : 'bg-rh-green/5 border-rh-green/20'
                                        : 'bg-slate-50 dark:bg-white/[0.02] border-gray-100 dark:border-white/5 opacity-50'
                                        }`}>
                                        <span className={`material-symbols-outlined text-lg flex-shrink-0 mt-0.5 ${a.type === 'info' ? 'text-[#00BCD4]' : a.type === 'warning' ? 'text-amber-400' : 'text-rh-green'}`}>
                                            {a.type === 'info' ? 'info' : a.type === 'warning' ? 'warning' : 'campaign'}
                                        </span>
                                        <div className="flex-1 min-w-0">
                                            <p className="text-sm text-slate-900 dark:text-white leading-snug">{a.message}</p>
                                            <p className="text-[10px] text-slate-400 mt-1">{new Date(a.created_at).toLocaleString()}</p>
                                        </div>
                                        <div className="flex items-center gap-1 flex-shrink-0">
                                            <button
                                                onClick={() => handleToggleAnnouncement(a.id, a.is_active)}
                                                title={a.is_active ? 'Deactivate' : 'Activate'}
                                                className={`w-8 h-8 rounded-lg flex items-center justify-center transition-colors ${a.is_active ? 'text-rh-green hover:bg-rh-green/10' : 'text-slate-400 hover:bg-slate-100 dark:hover:bg-white/5'}`}
                                            >
                                                <span className="material-symbols-outlined text-lg">{a.is_active ? 'visibility' : 'visibility_off'}</span>
                                            </button>
                                            <button
                                                onClick={() => handleDeleteAnnouncement(a.id)}
                                                title="Delete"
                                                className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:text-red-400 hover:bg-red-500/10 transition-colors"
                                            >
                                                <span className="material-symbols-outlined text-lg">delete</span>
                                            </button>
                                        </div>
                                    </div>
                                ))}
                            </div>
                        )}
                    </div>
                )}
            </div>

            {loading ? (
                <div className="flex justify-center py-20">
                    <span className="material-symbols-outlined animate-spin text-4xl text-rh-green">sync</span>
                </div>
            ) : (
                <>
                    {/* Section A: Trial Expired */}
                    <div className="mb-6 bg-white dark:bg-[#1e2124] rounded-2xl border border-amber-500/20 shadow-lg overflow-hidden">
                        <button
                            onClick={() => setPendingOpen(!pendingOpen)}
                            className="w-full flex items-center justify-between p-5 hover:bg-amber-500/5 transition-colors"
                        >
                            <div className="flex items-center gap-3">
                                <span className="material-symbols-outlined text-amber-500">timer_off</span>
                                <span className="font-bold text-sm text-slate-900 dark:text-white">Trial Expired</span>
                                {trialExpiredUsers.length > 0 && (
                                    <span className="bg-amber-500 text-white text-[10px] font-black px-2 py-0.5 rounded-full">
                                        {trialExpiredUsers.length}
                                    </span>
                                )}
                            </div>
                            <span className={`material-symbols-outlined text-slate-400 transition-transform ${pendingOpen ? 'rotate-180' : ''}`}>
                                expand_more
                            </span>
                        </button>

                        {pendingOpen && (
                            <div className="border-t border-amber-500/10">
                                {trialExpiredUsers.length === 0 ? (
                                    <div className="p-6 text-center text-slate-400 text-sm">
                                        <span className="material-symbols-outlined text-3xl mb-2 block text-slate-300 dark:text-slate-600">check_circle</span>
                                        No expired trials waiting for review.
                                    </div>
                                ) : (
                                    <div className="divide-y divide-amber-500/10">
                                        {trialExpiredUsers.map((user: any) => (
                                            <div key={user.id} className="flex items-center justify-between p-4 px-5 hover:bg-amber-500/5 transition-colors">
                                                <div className="flex-1 min-w-0">
                                                    <p className="font-bold text-sm text-slate-900 dark:text-white truncate">{user.full_name || user.user_name || user.email}</p>
                                                    <p className="text-xs text-slate-400 truncate">{user.email}</p>
                                                    <p className="text-[10px] text-slate-500 mt-0.5">
                                                        Trial ended {formatDate(user.trial_ends_at)} · joined {formatDate(user.created_at)}
                                                    </p>
                                                </div>
                                                <div className="flex items-center gap-2 ml-4 flex-shrink-0">
                                                    <button
                                                        onClick={() => handleTrialAction(user, 'approve')}
                                                        className="flex items-center gap-1.5 bg-rh-green/10 hover:bg-rh-green/20 text-rh-green px-3 py-1.5 rounded-lg text-xs font-bold transition-colors"
                                                    >
                                                        <span className="material-symbols-outlined text-sm">check</span>
                                                        Approve (paid)
                                                    </button>
                                                    <button
                                                        onClick={() => handleTrialAction(user, 'extend')}
                                                        className="flex items-center gap-1.5 bg-white/5 hover:bg-white/10 text-slate-300 px-3 py-1.5 rounded-lg text-xs font-bold transition-colors border border-white/10"
                                                    >
                                                        <span className="material-symbols-outlined text-sm">update</span>
                                                        +15 days
                                                    </button>
                                                    <button
                                                        onClick={() => handleTrialAction(user, 'reject')}
                                                        className="flex items-center gap-1.5 bg-red-500/10 hover:bg-red-500/20 text-red-400 px-3 py-1.5 rounded-lg text-xs font-bold transition-colors"
                                                    >
                                                        <span className="material-symbols-outlined text-sm">close</span>
                                                        Reject
                                                    </button>
                                                </div>
                                            </div>
                                        ))}
                                    </div>
                                )}
                            </div>
                        )}
                    </div>

                    {/* Section B: Upgrade Requests */}
                    <div className="mb-6 bg-white dark:bg-[#1e2124] rounded-2xl border border-blue-500/20 shadow-lg overflow-hidden">
                        <button
                            onClick={() => setUpgradeOpen(!upgradeOpen)}
                            className="w-full flex items-center justify-between p-5 hover:bg-blue-500/5 transition-colors"
                        >
                            <div className="flex items-center gap-3">
                                <span className="material-symbols-outlined text-blue-500">upgrade</span>
                                <span className="font-bold text-sm text-slate-900 dark:text-white">Upgrade Requests</span>
                                {upgradeRequests.length > 0 && (
                                    <span className="bg-blue-500 text-white text-[10px] font-black px-2 py-0.5 rounded-full">
                                        {upgradeRequests.length}
                                    </span>
                                )}
                            </div>
                            <span className={`material-symbols-outlined text-slate-400 transition-transform ${upgradeOpen ? 'rotate-180' : ''}`}>
                                expand_more
                            </span>
                        </button>

                        {upgradeOpen && (
                            <div className="border-t border-blue-500/10">
                                {upgradeRequests.length === 0 ? (
                                    <div className="p-6 text-center text-slate-400 text-sm">
                                        <span className="material-symbols-outlined text-3xl mb-2 block text-slate-300 dark:text-slate-600">verified</span>
                                        No pending upgrade requests
                                    </div>
                                ) : (
                                    <div className="divide-y divide-blue-500/10">
                                        {upgradeRequests.map(req => (
                                            <div key={req.id} className="flex items-center justify-between p-4 px-5 hover:bg-blue-500/5 transition-colors">
                                                <div className="flex-1 min-w-0">
                                                    <p className="font-bold text-sm text-slate-900 dark:text-white truncate">{req.full_name || 'Unknown'}</p>
                                                    <p className="text-xs text-slate-400 truncate">{req.email}</p>
                                                    <div className="flex items-center gap-2 mt-1 flex-wrap">
                                                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wide ${req.current_level === 'paper' ? 'bg-blue-500/10 text-blue-500' : 'bg-orange-500/10 text-orange-500'}`}>
                                                            {req.current_level}
                                                        </span>
                                                        <span className="material-symbols-outlined text-[12px] text-slate-500">arrow_forward</span>
                                                        <span className="px-2 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wide bg-rh-green/10 text-rh-green">
                                                            {req.requested_level}
                                                        </span>
                                                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wide ${req.request_source === 'trial_expired' ? 'bg-amber-500/10 text-amber-500' : 'bg-slate-500/10 text-slate-400'}`}>
                                                            {req.request_source === 'trial_expired' ? 'Trial Expired' : 'Settings'}
                                                        </span>
                                                        <span className="text-[10px] text-slate-500 font-medium">
                                                            {timeAgo(req.created_at)}
                                                        </span>
                                                    </div>
                                                    {req.message && (
                                                        <p className="text-[11px] text-slate-400 mt-1.5 italic">&ldquo;{req.message}&rdquo;</p>
                                                    )}
                                                </div>
                                                <div className="flex items-center gap-2 ml-4">
                                                    <button
                                                        onClick={() => handleUpgradeAction(req, 'approved', 'paper')}
                                                        className="flex items-center gap-1.5 bg-blue-500/10 hover:bg-blue-500/20 text-blue-400 px-3 py-1.5 rounded-lg text-xs font-bold transition-colors"
                                                    >
                                                        <span className="material-symbols-outlined text-sm">description</span>
                                                        Paper
                                                    </button>
                                                    <button
                                                        onClick={() => handleUpgradeAction(req, 'approved', 'trade')}
                                                        className="flex items-center gap-1.5 bg-rh-green/10 hover:bg-rh-green/20 text-rh-green px-3 py-1.5 rounded-lg text-xs font-bold transition-colors"
                                                    >
                                                        <span className="material-symbols-outlined text-sm">trending_up</span>
                                                        Trade
                                                    </button>
                                                    <button
                                                        onClick={() => handleUpgradeAction(req, 'rejected')}
                                                        className="flex items-center gap-1.5 bg-red-500/10 hover:bg-red-500/20 text-red-400 px-3 py-1.5 rounded-lg text-xs font-bold transition-colors"
                                                    >
                                                        <span className="material-symbols-outlined text-sm">close</span>
                                                        Reject
                                                    </button>
                                                </div>
                                            </div>
                                        ))}
                                    </div>
                                )}
                            </div>
                        )}
                    </div>

                    {/* Existing Users Table */}
                    <div className="bg-white dark:bg-[#1e2124] rounded-3xl border border-gray-200 dark:border-white/5 overflow-hidden shadow-xl">
                        <div className="overflow-x-auto">
                            <table className="w-full text-left border-collapse">
                                <thead>
                                    <tr className="bg-slate-50 dark:bg-white/5 border-b border-gray-200 dark:border-white/10 text-xs uppercase tracking-widest font-bold text-slate-500">
                                        <th className="p-6">User</th>
                                        <th className="p-6">Email</th>
                                        <th className="p-6">Role</th>
                                        <th className="p-6">Access Level</th>
                                        <th className="p-6 text-center">Status</th>
                                        <th className="p-6 text-center">Auto-Trade</th>
                                        <th className="p-6 text-right">Actions</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-gray-100 dark:divide-white/5">
                                    {users.map(user => {
                                        const displayName = getDisplayName(user);
                                        const username = user.username || user.user_name;

                                        return (
                                            <tr key={user.id} className="hover:bg-slate-50 dark:hover:bg-white/5 transition-colors">
                                                <td className="p-6">
                                                    <div className="flex flex-col">
                                                        <span className="font-bold text-sm text-slate-900 dark:text-white">{displayName}</span>
                                                        {username && username !== displayName && (
                                                            <span className="text-[10px] font-mono text-slate-400">@{username}</span>
                                                        )}
                                                    </div>
                                                </td>
                                                <td className="p-6">
                                                    <span className="text-xs text-slate-500 font-medium">{user.email}</span>
                                                </td>
                                                <td className="p-6">
                                                    <span className={`px-3 py-1 rounded-full text-[10px] font-black uppercase tracking-wide ${user.role === 'admin' ? 'bg-purple-500/10 text-purple-500' : 'bg-slate-100 dark:bg-white/10 text-slate-500'
                                                        }`}>
                                                        {user.role}
                                                    </span>
                                                </td>
                                                <td className="p-6">
                                                    <span className={`px-3 py-1 rounded-full text-[10px] font-black uppercase tracking-wide ${user.access_level === 'trade' ? 'bg-rh-green/10 text-rh-green' :
                                                        user.access_level === 'paper' ? 'bg-blue-500/10 text-blue-500' :
                                                            'bg-orange-500/10 text-orange-500'
                                                        }`}>
                                                        {user.access_level}
                                                    </span>
                                                </td>
                                                <td className="p-6 text-center">
                                                    <button
                                                        onClick={() => confirmChange('is_active', !user.is_active)}
                                                        className={`w-10 h-6 rounded-full relative transition-colors duration-300 ${user.is_active ? 'bg-rh-green' : 'bg-slate-300 dark:bg-white/20'}`}
                                                    >
                                                        <div className={`absolute top-1 left-1 w-4 h-4 rounded-full bg-white shadow-sm transition-transform duration-300 ${user.is_active ? 'translate-x-4' : ''}`}></div>
                                                    </button>
                                                </td>
                                                <td className="p-6 text-center">
                                                    <button
                                                        onClick={() => { setEditingUser(user); setPendingChange({ field: 'auto_trade_allowed' as keyof UserProfile, value: !(user as any).auto_trade_allowed }); setShowConfirm(true); setActionReason(''); }}
                                                        className={`w-10 h-6 rounded-full relative transition-colors duration-300 ${(user as any).auto_trade_allowed ? 'bg-purple-500' : 'bg-slate-300 dark:bg-white/20'}`}
                                                    >
                                                        <div className={`absolute top-1 left-1 w-4 h-4 rounded-full bg-white shadow-sm transition-transform duration-300 ${(user as any).auto_trade_allowed ? 'translate-x-4' : ''}`}></div>
                                                    </button>
                                                </td>
                                                <td className="p-6 text-right">
                                                    <div className="flex items-center justify-end gap-1">
                                                        <button
                                                            onClick={() => handleEditClick(user)}
                                                            className="text-slate-400 hover:text-white transition-colors p-2 hover:bg-white/10 rounded-lg"
                                                            title="Edit user"
                                                        >
                                                            <span className="material-symbols-outlined">edit</span>
                                                        </button>
                                                        {user.role !== 'admin' && (
                                                            <button
                                                                onClick={() => openDeleteModal(user)}
                                                                className="text-red-500/60 hover:text-red-400 transition-colors p-2 hover:bg-red-500/10 rounded-lg"
                                                                title="Delete user"
                                                            >
                                                                <span className="material-symbols-outlined">delete</span>
                                                            </button>
                                                        )}
                                                    </div>
                                                </td>
                                            </tr>
                                        );
                                    })}
                                </tbody>
                            </table>
                        </div>
                    </div>
                </>
            )}
            </>
            )}

            {/* Edit Modal */}
            {editingUser && (
                <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4 animate-in fade-in">
                    <div className="w-full max-w-md bg-[#1e2124] rounded-2xl border border-white/10 shadow-2xl overflow-hidden p-6 space-y-6">
                        <div className="flex justify-between items-start">
                            <h3 className="text-xl font-bold text-white">Edit User Access</h3>
                            <button onClick={() => setEditingUser(null)} className="text-slate-500 hover:text-white"><span className="material-symbols-outlined">close</span></button>
                        </div>

                        <div className="space-y-4">
                            <div>
                                <label className="text-xs font-bold text-slate-400 uppercase tracking-widest mb-2 block">Role</label>
                                <select
                                    value={editingUser.role}
                                    onChange={(e) => confirmChange('role', e.target.value)}
                                    className="w-full bg-black/20 border border-white/10 rounded-xl px-4 py-3 text-white focus:outline-none focus:border-rh-green font-medium"
                                >
                                    <option value="customer">Customer</option>
                                    <option value="admin">Admin</option>
                                </select>
                            </div>

                            <div>
                                <label className="text-xs font-bold text-slate-400 uppercase tracking-widest mb-2 block">Access Level</label>
                                <select
                                    value={editingUser.access_level}
                                    onChange={(e) => confirmChange('access_level', e.target.value)}
                                    className="w-full bg-black/20 border border-white/10 rounded-xl px-4 py-3 text-white focus:outline-none focus:border-rh-green font-medium"
                                >
                                    <option value="signal">Signal Only</option>
                                    <option value="paper">Paper Trading</option>
                                    <option value="trade">Live Trading</option>
                                </select>
                            </div>

                            <div>
                                <label className="text-xs font-bold text-slate-400 uppercase tracking-widest mb-2 block">Is Active?</label>
                                <div className="flex items-center gap-3">
                                    <button
                                        onClick={() => confirmChange('is_active', !editingUser.is_active)}
                                        className={`px-4 py-2 rounded-xl text-xs font-bold uppercase tracking-wide border transition-all ${editingUser.is_active
                                            ? 'bg-rh-green text-white border-rh-green'
                                            : 'bg-transparent text-slate-400 border-white/10 hover:border-white/30'
                                            }`}
                                    >
                                        {editingUser.is_active ? 'Active' : 'Inactive'}
                                    </button>
                                </div>
                            </div>

                            <div>
                                <label className="text-xs font-bold text-slate-400 uppercase tracking-widest mb-2 block">Auto-Trade Approved?</label>
                                <div className="flex items-center gap-3">
                                    <button
                                        onClick={() => confirmChange('auto_trade_allowed' as keyof UserProfile, !(editingUser as any).auto_trade_allowed)}
                                        className={`px-4 py-2 rounded-xl text-xs font-bold uppercase tracking-wide border transition-all ${(editingUser as any).auto_trade_allowed
                                            ? 'bg-purple-500 text-white border-purple-500'
                                            : 'bg-transparent text-slate-400 border-white/10 hover:border-white/30'
                                            }`}
                                    >
                                        {(editingUser as any).auto_trade_allowed ? 'Approved' : 'Not Approved'}
                                    </button>
                                </div>
                            </div>
                        </div>

                        {/* Confirmation Sub-Modal */}
                        {showConfirm && (
                            <div className="mt-4 p-4 bg-yellow-500/10 border border-yellow-500/20 rounded-xl animate-in slide-in-from-top-2">
                                <p className="text-sm font-bold text-yellow-500 mb-2">Confirm Change</p>
                                <p className="text-xs text-slate-400 mb-3">
                                    Changing <span className="font-bold text-white">{pendingChange?.field}</span> to <span className="font-bold text-white">{String(pendingChange?.value)}</span>.
                                </p>
                                <input
                                    type="text"
                                    placeholder="Enter reason for change..."
                                    value={actionReason}
                                    onChange={(e) => setActionReason(e.target.value)}
                                    className="w-full bg-black/20 border border-white/10 rounded-lg px-3 py-2 text-xs text-white mb-3 focus:border-yellow-500 outline-none"
                                />
                                <div className="flex gap-2">
                                    <button
                                        onClick={executeChange}
                                        disabled={!actionReason}
                                        className="flex-1 bg-yellow-500 hover:bg-yellow-400 text-black font-bold py-2 rounded-lg text-xs uppercase tracking-wide disabled:opacity-50"
                                    >
                                        Update
                                    </button>
                                    <button
                                        onClick={() => setShowConfirm(false)}
                                        className="px-3 bg-white/5 hover:bg-white/10 text-white font-bold py-2 rounded-lg text-xs uppercase"
                                    >
                                        Cancel
                                    </button>
                                </div>
                            </div>
                        )}
                    </div>
                </div>
            )}
            {/* ── Reject with Message Modal ── */}
            {rejectDialog && (
                <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/80 backdrop-blur-sm p-4" onClick={() => setRejectDialog(null)}>
                    <div className="w-full max-w-md bg-[#1e2124] rounded-2xl border border-red-500/30 shadow-2xl overflow-hidden" onClick={e => e.stopPropagation()}>
                        <div className="h-px bg-gradient-to-r from-transparent via-red-500/60 to-transparent" />
                        <div className="p-5 border-b border-red-500/10 flex justify-between items-center">
                            <h3 className="text-base font-black text-red-400 flex items-center gap-2">
                                <span className="material-symbols-outlined text-lg">block</span>
                                Reject Registration
                            </h3>
                            <button onClick={() => setRejectDialog(null)} className="text-slate-500 hover:text-white">
                                <span className="material-symbols-outlined">close</span>
                            </button>
                        </div>
                        <div className="p-5 space-y-4">
                            <div className="bg-red-500/10 border border-red-500/20 rounded-xl p-3 text-sm text-red-200/80">
                                Rejecting <span className="font-black text-white">{rejectDialog.userName}</span>
                                <span className="block text-xs text-slate-500 mt-0.5">{rejectDialog.email}</span>
                            </div>
                            <div>
                                <label className="block text-xs font-bold text-slate-400 uppercase tracking-widest mb-2">
                                    Rejection message <span className="text-red-400">*</span>
                                </label>
                                <textarea
                                    value={rejectMessage}
                                    onChange={e => setRejectMessage(e.target.value)}
                                    placeholder="e.g. The email address you provided appears invalid. Please re-register with a valid email ID."
                                    rows={3}
                                    autoFocus
                                    className="w-full bg-black/30 border border-white/10 rounded-xl px-4 py-2.5 text-sm text-white placeholder-slate-600 focus:outline-none focus:border-red-500 resize-none"
                                />
                                <p className="text-[10px] text-slate-600 mt-1">This message will be sent to the user via email.</p>
                            </div>
                            <div className="flex gap-2">
                                <button
                                    onClick={handleRejectWithMessage}
                                    disabled={!rejectMessage.trim() || isRejecting}
                                    className="flex-1 bg-red-500 hover:bg-red-400 disabled:opacity-40 disabled:cursor-not-allowed text-white font-bold py-2.5 rounded-xl text-xs uppercase tracking-wide transition-colors"
                                >
                                    {isRejecting ? 'Rejecting...' : 'Reject & Send Message'}
                                </button>
                                <button
                                    onClick={() => setRejectDialog(null)}
                                    className="px-4 bg-white/5 hover:bg-white/10 text-white font-bold py-2.5 rounded-xl text-xs uppercase transition-colors"
                                >
                                    Cancel
                                </button>
                            </div>
                        </div>
                    </div>
                </div>
            )}

            {/* ── Delete Confirm Modal ── */}
            {deletingUser && (
                <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/80 backdrop-blur-sm p-4" onClick={() => setDeletingUser(null)}>
                    <div className="w-full max-w-md bg-[#1e2124] rounded-2xl border border-red-500/30 shadow-2xl overflow-hidden" onClick={e => e.stopPropagation()}>
                        <div className="h-px bg-gradient-to-r from-transparent via-red-500/60 to-transparent" />
                        <div className="p-5 border-b border-red-500/10 flex justify-between items-center">
                            <h3 className="text-base font-black text-red-400 flex items-center gap-2">
                                <span className="material-symbols-outlined text-lg">warning</span>
                                Delete User Account
                            </h3>
                            <button onClick={() => setDeletingUser(null)} className="text-slate-500 hover:text-white">
                                <span className="material-symbols-outlined">close</span>
                            </button>
                        </div>
                        <div className="p-5 space-y-4">
                            <div className="bg-red-500/10 border border-red-500/20 rounded-xl p-4 text-sm text-red-200/80 leading-relaxed">
                                Are you sure you want to delete <span className="font-black text-white">&ldquo;{deletingUser.username || deletingUser.user_name}&rdquo;</span> ({deletingUser.email})?
                                <br /><br />
                                This will permanently remove their account, credentials, watchlists, and all trade data. <span className="font-black text-red-400">This cannot be undone.</span>
                            </div>
                            <div>
                                <label className="block text-xs font-bold text-slate-400 uppercase tracking-widest mb-2">
                                    Type <span className="text-white font-mono">{deletingUser.username || deletingUser.user_name}</span> to confirm
                                </label>
                                <input
                                    type="text"
                                    value={deleteConfirmInput}
                                    onChange={e => setDeleteConfirmInput(e.target.value)}
                                    placeholder={deletingUser.username || deletingUser.user_name || ''}
                                    className="w-full bg-black/30 border border-white/10 rounded-xl px-4 py-2.5 text-sm text-white focus:outline-none focus:border-red-500 font-mono"
                                    autoFocus
                                />
                            </div>
                            <div className="flex gap-3 pt-1">
                                <button
                                    onClick={() => setDeletingUser(null)}
                                    className="flex-1 py-3 border border-white/10 text-slate-400 font-bold rounded-xl hover:bg-white/5 transition text-xs uppercase tracking-wide"
                                >
                                    Cancel
                                </button>
                                <button
                                    onClick={handleDeleteUser}
                                    disabled={deleteConfirmInput !== (deletingUser.username || deletingUser.user_name) || isDeleting}
                                    className="flex-[2] py-3 bg-red-600 hover:bg-red-500 text-white font-black rounded-xl text-xs uppercase tracking-wide disabled:opacity-40 disabled:cursor-not-allowed transition flex items-center justify-center gap-2"
                                >
                                    {isDeleting ? (
                                        <><div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" /> Deleting...</>
                                    ) : (
                                        <><span className="material-symbols-outlined text-sm">delete_forever</span> Delete Permanently</>
                                    )}
                                </button>
                            </div>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
};

export default AdminPanel;
