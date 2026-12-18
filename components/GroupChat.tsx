import React, { useState, useRef, useEffect, useMemo, useCallback } from 'react';
import { useAuth } from '../services/useAuth';
import {
    fetchMessages as fetchMessagesService,
    sendMessage as sendMessageService,
    sendSignal as sendSignalService,
    setSignalResponse as setSignalResponseService,
    toggleReaction as toggleReactionService,
    fetchTodaySignals as fetchTodaySignalsService,
    subscribeToMessages,
    subscribeToReactions,
    subscribeToSignalResponses,
    subscribeToPresence,
    clearGroupMessages as clearGroupMessagesService,
} from '../services/groupChatService';
import { supabase } from '../services/supabase';
import { useNotifications } from '../context/NotificationProvider';
import { playSound } from '../lib/notificationSounds';
import PushBroadcastModal from './PushBroadcastModal';

// ─── TYPES ─────────────────────────────────────────────────────
interface Reaction {
    emoji: string;
    count: number;
    reacted: boolean;
}

interface SignalData {
    id: string;
    symbol: string;
    action: 'BUY' | 'SELL';
    strikePrice: number;
    expiry: string;
    stopLoss: number;
    target: number;
    riskReward: string;
    currentPrice: number;
    responses: { in: number; skip: number; watching: number };
    myResponse?: 'in' | 'skip' | 'watching' | null;
}

interface ChatMessage {
    id: string;
    senderId: string;
    senderName: string;
    senderInitials: string;
    senderColor: string;
    text: string;
    timestamp: string;
    reactions: Reaction[];
    signal?: SignalData;
}

interface Member {
    id: string;
    name: string;
    initials: string;
    online: boolean;
    color: string;
    role?: string;
    message_count?: number;
    last_message_at?: string | null;
}

interface GroupStats {
    total_members: number;
    online: number;
    participants: number;
    messages: number;
}

interface TodaySignal {
    symbol: string;
    action: 'BUY' | 'SELL';
    pnl: string;
    status: 'pending' | 'win' | 'loss';
    time: string;
    sender: string;
}

interface SignalFormData {
    symbol: string;
    action: 'BUY' | 'SELL';
    strikePrice: string;
    expiry: string;
    stopLoss: string;
    target: string;
}

// ─── HELPERS ───────────────────────────────────────────────────
const USER_COLORS = [
    '#00C853', '#2196F3', '#E040FB', '#FF9800', '#00BCD4',
    '#FF5252', '#FFD740', '#69F0AE', '#448AFF', '#FF80AB',
];

const getUserColor = (id: string): string => {
    let hash = 0;
    for (let i = 0; i < id.length; i++) hash = id.charCodeAt(i) + ((hash << 5) - hash);
    return USER_COLORS[Math.abs(hash) % USER_COLORS.length];
};

const getInitials = (name: string): string =>
    name.split(' ').filter(Boolean).map(w => w[0]).join('').toUpperCase().slice(0, 2);

const renderMessageText = (text: string) => {
    const parts = text.split(/(@\w[\w\s]*?\b(?=\s|$|[.!?,]))/g);
    return parts.map((part, i) =>
        part.startsWith('@') ? (
            <span key={i} className="text-[#00BCD4] font-semibold bg-[#00BCD4]/10 px-1 rounded">{part}</span>
        ) : (
            <span key={i}>{part}</span>
        )
    );
};

// ─── RELATIVE TIME HELPER ─────────────────────────────────────
function relativeTime(iso: string | null | undefined): string {
    if (!iso) return '';
    const diff = Date.now() - new Date(iso).getTime();
    if (diff < 0) return 'just now';
    const mins = Math.floor(diff / 60_000);
    if (mins < 1) return 'just now';
    if (mins < 60) return `${mins}m ago`;
    const hrs = Math.floor(mins / 60);
    if (hrs < 24) return `${hrs}h ago`;
    return `${Math.floor(hrs / 24)}d ago`;
}

// ─── DATE DIVIDER HELPER ──────────────────────────────────────
function getDateLabel(isoOrTime: string): string {
    // The timestamp field might be "HH:MM AM" or ISO string
    // We'll parse from the message's raw created_at if available
    const d = new Date(isoOrTime);
    if (isNaN(d.getTime())) return '';
    const today = new Date();
    const yesterday = new Date(today);
    yesterday.setDate(yesterday.getDate() - 1);
    if (d.toDateString() === today.toDateString()) return 'Today';
    if (d.toDateString() === yesterday.toDateString()) return 'Yesterday';
    return d.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
}

// ─── COMPONENT ─────────────────────────────────────────────────
const GroupChat: React.FC = () => {
    const { dbUserId, verificationData, role } = useAuth();
    const { setActiveGroupId, muted } = useNotifications();

    const [groupId, setGroupId] = useState<string | null>(null);
    const [messages, setMessages] = useState<ChatMessage[]>([]);
    const [members, setMembers] = useState<Member[]>([]);
    const [groupStats, setGroupStats] = useState<GroupStats>({ total_members: 0, online: 0, participants: 0, messages: 0 });
    const [todaySignals, setTodaySignals] = useState<TodaySignal[]>([]);
    const [chatCleared, setChatCleared] = useState(false);
    const [loading, setLoading] = useState(true);
    const [inputText, setInputText] = useState('');
    const [showMentions, setShowMentions] = useState(false);
    const [mentionFilter, setMentionFilter] = useState('');
    const [showSignalModal, setShowSignalModal] = useState(false);
    const [showMobileMembers, setShowMobileMembers] = useState(false);
    const [showMobileSignals, setShowMobileSignals] = useState(false);
    const [sending, setSending] = useState(false);
    const [onlineUserIds, setOnlineUserIds] = useState<Set<string>>(new Set());
    const [showClearConfirm, setShowClearConfirm] = useState(false);
    const [clearing, setClearing] = useState(false);
    const [showNewMsgPill, setShowNewMsgPill] = useState(false);
    const [showBroadcast, setShowBroadcast] = useState(false);

    const chatEndRef = useRef<HTMLDivElement>(null);
    const chatContainerRef = useRef<HTMLDivElement>(null);
    const inputRef = useRef<HTMLInputElement>(null);
    const groupIdRef = useRef<string | null>(null);
    const isNearBottomRef = useRef(true);

    // Track if user is near bottom of chat
    const checkNearBottom = useCallback(() => {
        const el = chatContainerRef.current;
        if (!el) return true;
        return el.scrollHeight - el.scrollTop - el.clientHeight < 100;
    }, []);

    const scrollToBottom = useCallback((behavior: ScrollBehavior = 'smooth') => {
        chatEndRef.current?.scrollIntoView({ behavior });
        setShowNewMsgPill(false);
    }, []);

    const [signalForm, setSignalForm] = useState<SignalFormData>({
        symbol: '', action: 'BUY', strikePrice: '', expiry: '', stopLoss: '', target: '',
    });

    // Current user display info (from members list or auth fallback)
    const currentMember = useMemo(
        () => members.find(m => m.id === dbUserId),
        [members, dbUserId]
    );
    const currentUserName = currentMember?.name ?? verificationData.fullName ?? 'You';
    const currentUserInitials = currentMember?.initials ?? getInitials(currentUserName);
    const currentUserColor = currentMember?.color ?? (dbUserId ? getUserColor(dbUserId) : '#00C853');

    const riskReward = useMemo(() => {
        const entry = parseFloat(signalForm.strikePrice);
        const sl = parseFloat(signalForm.stopLoss);
        const tgt = parseFloat(signalForm.target);
        if (!entry || !sl || !tgt || entry === sl) return '-';
        const risk = Math.abs(entry - sl);
        const reward = Math.abs(tgt - entry);
        return `1:${(reward / risk).toFixed(1)}`;
    }, [signalForm.strikePrice, signalForm.stopLoss, signalForm.target]);

    // Smart auto-scroll: only scroll down if user is near bottom
    useEffect(() => {
        if (isNearBottomRef.current) {
            scrollToBottom('smooth');
        } else if (messages.length > 0) {
            const last = messages[messages.length - 1];
            if (last.senderId !== dbUserId) {
                setShowNewMsgPill(true);
            }
        }
    }, [messages, dbUserId, scrollToBottom]);

    // Re-fetch all messages — used by reaction/response subscriptions
    const refetchMessages = useCallback(async () => {
        const gid = groupIdRef.current;
        if (!gid) return;
        try {
            const msgs = await fetchMessagesService(gid);
            setMessages(msgs);
        } catch (e) {
            console.error('refetchMessages error:', e);
        }
    }, []);

    // Fetch members via RPC
    const fetchGroupMembers = useCallback(async (gid: string) => {
        try {
            const { data, error } = await supabase.rpc('get_group_members', { p_group_id: gid });
            if (error) throw error;
            const rows = (data || []).map((r: any) => ({
                id: r.user_id,
                name: r.name || 'Unknown',
                initials: r.initials || getInitials(r.name || 'U'),
                online: r.is_online ?? false,
                color: getUserColor(r.user_id),
                role: r.role,
                message_count: r.message_count ?? 0,
                last_message_at: r.last_message_at,
            }));
            setMembers(rows);
        } catch (e) {
            console.error('fetchGroupMembers error:', e);
        }
    }, []);

    // Fetch group stats via RPC
    const fetchGroupStats = useCallback(async (gid: string) => {
        try {
            const { data, error } = await supabase.rpc('get_group_stats', { p_group_id: gid });
            if (error) throw error;
            if (data) {
                // RPC may return a single object or array with one row
                const s = Array.isArray(data) ? data[0] : data;
                setGroupStats({
                    total_members: s.total_members ?? 0,
                    online: s.online ?? 0,
                    participants: s.participants ?? 0,
                    messages: s.messages ?? 0,
                });
            }
        } catch (e) {
            console.error('fetchGroupStats error:', e);
        }
    }, []);

    // Re-fetch members + stats (used on new sender, polling, focus)
    const refreshMembersAndStats = useCallback(() => {
        const gid = groupIdRef.current;
        if (!gid) return;
        fetchGroupMembers(gid);
        fetchGroupStats(gid);
    }, [fetchGroupMembers, fetchGroupStats]);

    // Re-fetch everything (messages + members + stats + signals) — for window focus
    const refetchAll = useCallback(async () => {
        const gid = groupIdRef.current;
        if (!gid) return;
        try {
            const msgs = await fetchMessagesService(gid);
            setMessages(msgs);
            setChatCleared(msgs.length === 0);
        } catch (e) {
            console.error('refetchAll messages error:', e);
        }
        fetchGroupMembers(gid);
        fetchGroupStats(gid);
        try {
            const sigs = await fetchTodaySignalsService(gid);
            setTodaySignals(sigs);
        } catch (e) {
            console.error('refetchAll signals error:', e);
        }
    }, [fetchGroupMembers, fetchGroupStats]);

    // Initial load + realtime subscriptions
    useEffect(() => {
        if (!dbUserId) return;

        let unsubs: (() => void)[] = [];

        const init = async () => {
            try {
                // Get the user's first group membership
                const { data: membership } = await supabase
                    .from('group_members')
                    .select('group_id')
                    .eq('user_id', dbUserId)
                    .limit(1)
                    .single();

                if (!membership?.group_id) {
                    setLoading(false);
                    return;
                }

                const gid: string = membership.group_id;
                setGroupId(gid);
                groupIdRef.current = gid;
                setActiveGroupId(gid);

                // Parallel initial data fetch (members via RPC)
                const [msgs, , , sigs] = await Promise.all([
                    fetchMessagesService(gid),
                    fetchGroupMembers(gid),
                    fetchGroupStats(gid),
                    fetchTodaySignalsService(gid),
                ]);

                setMessages(msgs);
                setChatCleared(msgs.length === 0);
                setTodaySignals(sigs);
                setLoading(false);

                // Presence: track who's online in real-time
                const unsubPresence = subscribeToPresence(gid, dbUserId!, (ids) => {
                    setOnlineUserIds(new Set(ids));
                });

                // Track known sender IDs to detect new participants
                const knownSenderIds = new Set<string>();
                msgs.forEach((m: ChatMessage) => knownSenderIds.add(m.senderId));

                // subscribeToMessages: hands back a fully-enriched ChatMessage
                const unsubMessages = subscribeToMessages(gid, (newMsg: ChatMessage) => {
                    setChatCleared(false);
                    setMessages(prev => {
                        const withoutTemp = prev.filter(m =>
                            !(m.id.startsWith('temp_') && m.senderId === newMsg.senderId && m.text === newMsg.text)
                        );
                        if (withoutTemp.find(m => m.id === newMsg.id)) return withoutTemp;
                        if (newMsg.senderId !== dbUserId && !muted) playSound('CHAT');
                        return [...withoutTemp, newMsg];
                    });
                    // If sender is new, re-fetch members + stats
                    if (!knownSenderIds.has(newMsg.senderId)) {
                        knownSenderIds.add(newMsg.senderId);
                        fetchGroupMembers(gid);
                        fetchGroupStats(gid);
                    }
                });

                // Subscribe to DELETE on group_messages (daily reset)
                const deleteChannel = supabase
                    .channel(`gm_delete_${gid}`)
                    .on('postgres_changes', { event: 'DELETE', schema: 'public', table: 'group_messages', filter: `group_id=eq.${gid}` }, (payload) => {
                        const oldId = (payload.old as any)?.id;
                        if (oldId) {
                            setMessages(prev => {
                                const next = prev.filter(m => m.id !== oldId);
                                if (next.length === 0) setChatCleared(true);
                                return next;
                            });
                        } else {
                            // Bulk delete (no old row) — clear everything
                            setMessages([]);
                            setTodaySignals([]);
                            setChatCleared(true);
                        }
                        fetchGroupMembers(gid);
                        fetchGroupStats(gid);
                    })
                    .subscribe();

                const unsubReactions = subscribeToReactions(gid, () => refetchMessages());
                const unsubResponses = subscribeToSignalResponses(gid, () => refetchMessages());

                // Poll members + stats every 60s for online status
                const pollInterval = setInterval(() => {
                    fetchGroupMembers(gid);
                    fetchGroupStats(gid);
                }, 60_000);

                // Re-fetch on window focus (catches overnight reset)
                const onFocus = () => { refetchAll(); };
                window.addEventListener('focus', onFocus);

                unsubs = [
                    unsubPresence, unsubMessages, unsubReactions, unsubResponses,
                    () => { supabase.removeChannel(deleteChannel); },
                    () => { clearInterval(pollInterval); },
                    () => { window.removeEventListener('focus', onFocus); },
                ];
            } catch (e) {
                console.error('GroupChat init error:', e);
                setLoading(false);
            }
        };

        init();

        return () => {
            unsubs.forEach(fn => fn());
            setActiveGroupId(null);
        };
    }, [dbUserId, refetchMessages, setActiveGroupId, fetchGroupMembers, fetchGroupStats, refetchAll]);

    // ─── Handlers ──────────────────────────────────────────────
    const handleSendMessage = async () => {
        const text = inputText.trim();
        if (!text || !groupId || sending) return;

        const tempId = `temp_${Date.now()}`;
        const optimistic: ChatMessage = {
            id: tempId,
            senderId: dbUserId!,
            senderName: currentUserName,
            senderInitials: currentUserInitials,
            senderColor: currentUserColor,
            text,
            timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
            reactions: [],
        };

        setMessages(prev => [...prev, optimistic]);
        setInputText('');
        setShowMentions(false);

        try {
            await sendMessageService(groupId, text);
            // Realtime subscription will replace the temp message with the real one
        } catch (e) {
            console.error('sendMessage error:', e);
            setMessages(prev => prev.filter(m => m.id !== tempId));
        }
    };

    const handleReaction = async (msgId: string, emoji: string) => {
        // Optimistic update immediately
        setMessages(prev => prev.map(m => {
            if (m.id !== msgId) return m;
            const existing = m.reactions.find(r => r.emoji === emoji);
            if (existing) {
                return {
                    ...m,
                    reactions: m.reactions
                        .map(r => r.emoji === emoji
                            ? { ...r, count: r.reacted ? r.count - 1 : r.count + 1, reacted: !r.reacted }
                            : r
                        )
                        .filter(r => r.count > 0),
                };
            }
            return { ...m, reactions: [...m.reactions, { emoji, count: 1, reacted: true }] };
        }));

        try {
            await toggleReactionService(msgId, emoji);
        } catch (e) {
            console.error('toggleReaction error:', e);
            refetchMessages(); // revert via re-fetch on failure
        }
    };

    const handleSignalResponse = async (
        msgId: string,
        signalId: string,
        response: 'in' | 'skip' | 'watching'
    ) => {
        // Skip optimistic on temp signals (not yet persisted)
        if (signalId.startsWith('temp_')) return;

        // Optimistic update
        setMessages(prev => prev.map(m => {
            if (m.id !== msgId || !m.signal) return m;
            const prev_ = m.signal.myResponse;
            const newResponses = { ...m.signal.responses };
            if (prev_) {
                newResponses[prev_] = Math.max(0, newResponses[prev_] - 1);
            }
            if (prev_ === response) {
                return { ...m, signal: { ...m.signal, responses: newResponses, myResponse: null } };
            }
            newResponses[response]++;
            return { ...m, signal: { ...m.signal, responses: newResponses, myResponse: response } };
        }));

        try {
            await setSignalResponseService(signalId, response);
        } catch (e) {
            console.error('setSignalResponse error:', e);
            refetchMessages();
        }
    };

    const handleShareSignal = async () => {
        if (!signalForm.symbol || !signalForm.strikePrice || !groupId || sending) return;
        setSending(true);

        const tempId = `temp_${Date.now()}`;
        const optimistic: ChatMessage = {
            id: tempId,
            senderId: dbUserId!,
            senderName: currentUserName,
            senderInitials: currentUserInitials,
            senderColor: currentUserColor,
            text: '',
            timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
            reactions: [],
            signal: {
                id: tempId,
                symbol: signalForm.symbol.toUpperCase(),
                action: signalForm.action,
                strikePrice: parseFloat(signalForm.strikePrice) || 0,
                expiry: signalForm.expiry || 'TBD',
                stopLoss: parseFloat(signalForm.stopLoss) || 0,
                target: parseFloat(signalForm.target) || 0,
                riskReward,
                currentPrice: parseFloat(signalForm.strikePrice) || 0,
                responses: { in: 0, skip: 0, watching: 0 },
                myResponse: null,
            },
        };

        setMessages(prev => [...prev, optimistic]);
        setShowSignalModal(false);
        setSignalForm({ symbol: '', action: 'BUY', strikePrice: '', expiry: '', stopLoss: '', target: '' });

        try {
            await sendSignalService(groupId, {
                symbol: signalForm.symbol.toUpperCase(),
                action: signalForm.action,
                strikePrice: parseFloat(signalForm.strikePrice) || 0,
                expiry: signalForm.expiry || 'TBD',
                stopLoss: parseFloat(signalForm.stopLoss) || 0,
                target: parseFloat(signalForm.target) || 0,
            });
            // Realtime will replace temp with real message
        } catch (e) {
            console.error('sendSignal error:', e);
            setMessages(prev => prev.filter(m => m.id !== tempId));
        } finally {
            setSending(false);
        }
    };

    const handleClearMessages = async () => {
        if (!groupId || clearing) return;
        setClearing(true);
        try {
            await clearGroupMessagesService(groupId);
            setMessages([]);
            setTodaySignals([]);
            setShowClearConfirm(false);
        } catch (e) {
            console.error('clearGroupMessages error:', e);
        } finally {
            setClearing(false);
        }
    };

    const handleInputChange = (val: string) => {
        setInputText(val);
        const lastAt = val.lastIndexOf('@');
        if (lastAt !== -1) {
            const afterAt = val.slice(lastAt + 1);
            if (!afterAt.includes(' ') || afterAt.length < 15) {
                setShowMentions(true);
                setMentionFilter(afterAt.toLowerCase());
                return;
            }
        }
        if (!val.includes('@')) setShowMentions(false);
    };

    const insertMention = (name: string) => {
        const lastAt = inputText.lastIndexOf('@');
        const before = inputText.slice(0, lastAt);
        setInputText(`${before}@${name} `);
        setShowMentions(false);
        inputRef.current?.focus();
    };

    const filteredMembers = members.filter(m =>
        m.name.toLowerCase().includes(mentionFilter)
    );

    // @all option for admins
    const showAllOption = role === 'admin' && 'all'.includes(mentionFilter.toLowerCase());

    const signalWins = todaySignals.filter(s => s.status === 'win').length;
    const signalLosses = todaySignals.filter(s => s.status === 'loss').length;

    // ─── LOADING / EMPTY STATES ────────────────────────────────
    if (loading) {
        return (
            <div className="flex h-full items-center justify-center bg-[#0D1117]">
                <div className="text-center">
                    <div className="w-8 h-8 border-2 border-[#00BCD4] border-t-transparent rounded-full animate-spin mx-auto mb-3"></div>
                    <p className="text-xs text-gray-500">Loading chat...</p>
                </div>
            </div>
        );
    }

    if (!groupId) {
        return (
            <div className="flex h-full items-center justify-center bg-[#0D1117]">
                <p className="text-sm text-gray-500">You are not a member of any group yet.</p>
            </div>
        );
    }

    // ─── RENDER ────────────────────────────────────────────────
    return (
        <div className="flex h-full bg-[#0D1117] text-white overflow-hidden" style={{ fontFamily: "'Inter', sans-serif" }}>

            {/* ─── LEFT SIDEBAR: Active Today ─── */}
            <div className={`${showMobileMembers ? 'fixed inset-0 z-50 bg-[#0D1117]' : 'hidden'} lg:block lg:relative lg:w-[200px] flex-shrink-0 border-r border-[#30363D] flex flex-col`}>
                <div className="flex items-center justify-between p-4 border-b border-[#30363D] lg:hidden">
                    <span className="text-sm font-bold">Active Today</span>
                    <button onClick={() => setShowMobileMembers(false)} className="text-gray-400 hover:text-white">
                        <span className="material-symbols-outlined text-lg">close</span>
                    </button>
                </div>
                <div className="p-4 border-b border-[#30363D]">
                    <div className="flex items-center justify-between">
                        <span className="text-xs font-bold text-gray-400 uppercase tracking-widest">Active Today</span>
                        <span className="bg-[#00BCD4]/15 text-[#00BCD4] px-1.5 py-0.5 rounded text-[10px] font-bold">{groupStats.participants}</span>
                    </div>
                    <div className="flex items-center gap-1.5 mt-1.5">
                        <span className="w-1.5 h-1.5 rounded-full bg-[#00C853]"></span>
                        <span className="text-[10px] text-gray-500">{groupStats.online} online · {groupStats.total_members} members</span>
                    </div>
                </div>
                <div className="flex-1 overflow-y-auto p-2 space-y-0.5">
                    {members.length === 0 ? (
                        <div className="flex flex-col items-center justify-center py-8 px-3 text-center">
                            <span className="text-2xl mb-2">👋</span>
                            <p className="text-[11px] text-gray-500 leading-relaxed">No one has posted yet today. Be the first!</p>
                        </div>
                    ) : (
                        members.map(m => (
                            <div key={m.id} className="flex items-center gap-2.5 px-2 py-2 rounded-lg hover:bg-[#161B22] transition-colors cursor-pointer group">
                                <div className="relative flex-shrink-0">
                                    <div className="w-8 h-8 rounded-full flex items-center justify-center text-[11px] font-bold" style={{ backgroundColor: m.color + '20', color: m.color }}>
                                        {m.initials}
                                    </div>
                                    <span className={`absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full border-2 border-[#0D1117] ${m.online || onlineUserIds.has(m.id) ? 'bg-[#00C853]' : 'bg-gray-600'}`}></span>
                                </div>
                                <div className="min-w-0 flex-1">
                                    <p className="text-xs font-semibold text-gray-200 truncate group-hover:text-white transition-colors">{m.name}</p>
                                    <p className="text-[10px] text-gray-500">
                                        {m.message_count || 0} msgs{m.last_message_at ? ` · ${relativeTime(m.last_message_at)}` : ''}
                                    </p>
                                </div>
                            </div>
                        ))
                    )}
                </div>
            </div>

            {/* ─── CENTER: Chat Window ─── */}
            <div className="flex-1 flex flex-col min-w-0">
                {/* Top Bar */}
                <div className="flex items-center justify-between px-5 py-3 border-b border-[#30363D] bg-[#0D1117]/80 backdrop-blur-sm flex-shrink-0">
                    <div className="flex items-center gap-3">
                        <button onClick={() => setShowMobileMembers(true)} className="lg:hidden text-gray-400 hover:text-white">
                            <span className="material-symbols-outlined text-xl">group</span>
                        </button>
                        <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-[#00C853] to-[#00BCD4] flex items-center justify-center flex-shrink-0">
                            <span className="material-symbols-outlined text-white text-lg">forum</span>
                        </div>
                        <div>
                            <h2 className="text-sm font-bold text-white">TradingKarna Team</h2>
                            <span className="text-[10px] text-gray-500">{groupStats.online} online · {groupStats.messages} messages today</span>
                        </div>
                    </div>
                    <div className="flex items-center gap-2">
                        <button onClick={() => setShowMobileSignals(true)} className="lg:hidden w-8 h-8 rounded-lg hover:bg-[#161B22] flex items-center justify-center text-gray-400 hover:text-white transition-colors">
                            <span className="material-symbols-outlined text-lg">signal_cellular_alt</span>
                        </button>
                        {role === 'admin' && (
                            <>
                                <button
                                    onClick={() => setShowBroadcast(true)}
                                    className="w-8 h-8 rounded-lg hover:bg-amber-500/10 flex items-center justify-center text-gray-400 hover:text-amber-400 transition-colors"
                                    title="Push Broadcast"
                                >
                                    <span className="material-symbols-outlined text-lg">campaign</span>
                                </button>
                                <button
                                    onClick={() => setShowClearConfirm(true)}
                                    className="w-8 h-8 rounded-lg hover:bg-red-500/10 flex items-center justify-center text-gray-400 hover:text-red-400 transition-colors"
                                    title="Clear all messages"
                                >
                                    <span className="material-symbols-outlined text-lg">delete_sweep</span>
                                </button>
                            </>
                        )}
                        <button className="w-8 h-8 rounded-lg hover:bg-[#161B22] flex items-center justify-center text-gray-400 hover:text-white transition-colors">
                            <span className="material-symbols-outlined text-lg">settings</span>
                        </button>
                    </div>
                </div>

                {/* Messages Area */}
                <div
                    ref={chatContainerRef}
                    className="flex-1 overflow-y-auto px-5 py-4 space-y-4 relative"
                    onScroll={() => { isNearBottomRef.current = checkNearBottom(); }}
                >
                    {/* Daily reset banner */}
                    {chatCleared && messages.length === 0 && (
                        <div className="flex flex-col items-center justify-center py-12 text-center">
                            <span className="material-symbols-outlined text-3xl text-gray-600 mb-2">wb_sunny</span>
                            <p className="text-sm text-gray-400 font-semibold">New day — chat cleared at midnight CT</p>
                            <p className="text-[10px] text-gray-600 mt-1">Start a conversation or share a signal</p>
                        </div>
                    )}
                    {messages.map((msg, idx) => {
                        // Date divider: show when date changes between consecutive messages
                        const prevMsg = idx > 0 ? messages[idx - 1] : null;
                        const curLabel = getDateLabel(msg.timestamp);
                        const prevLabel = prevMsg ? getDateLabel(prevMsg.timestamp) : '';
                        const showDivider = curLabel && curLabel !== prevLabel;
                        return (
                        <React.Fragment key={msg.id}>
                        {showDivider && (
                            <div className="flex items-center gap-3 py-2">
                                <div className="flex-1 h-px bg-[#30363D]" />
                                <span className="text-[10px] font-bold text-gray-500 uppercase tracking-widest">{curLabel}</span>
                                <div className="flex-1 h-px bg-[#30363D]" />
                            </div>
                        )}
                        <div className="group/msg animate-in fade-in duration-200">
                            {msg.signal ? (
                                /* ─── Signal Card Message ─── */
                                <div className="flex items-start gap-3">
                                    <div className="w-9 h-9 rounded-full flex items-center justify-center text-xs font-bold flex-shrink-0 mt-1" style={{ backgroundColor: msg.senderColor + '20', color: msg.senderColor }}>
                                        {msg.senderInitials}
                                    </div>
                                    <div className="flex-1 min-w-0">
                                        <div className="flex items-center gap-2 mb-1.5">
                                            <span className="text-sm font-bold" style={{ color: msg.senderColor }}>{msg.senderName}</span>
                                            <span className="text-[10px] text-gray-500">{msg.timestamp}</span>
                                        </div>
                                        <div className={`rounded-xl border-2 overflow-hidden ${msg.signal.action === 'BUY' ? 'border-[#00C853]/40 bg-[#00C853]/5' : 'border-[#FF1744]/40 bg-[#FF1744]/5'}`}>
                                            {/* Signal Header */}
                                            <div className={`px-4 py-2 flex items-center gap-2 ${msg.signal.action === 'BUY' ? 'bg-[#00C853]/10' : 'bg-[#FF1744]/10'}`}>
                                                <span className="text-base">🚨</span>
                                                <span className={`px-2 py-0.5 rounded text-[10px] font-black tracking-wider ${msg.signal.action === 'BUY' ? 'bg-[#00C853]/20 text-[#00C853]' : 'bg-[#FF1744]/20 text-[#FF1744]'}`}>SIGNAL</span>
                                                <span className="text-xs text-gray-400">from {msg.senderName}</span>
                                            </div>
                                            {/* Signal Body */}
                                            <div className="px-4 py-3 space-y-2.5">
                                                <div className="flex items-center gap-3">
                                                    <span className="text-xl font-black text-white tracking-tight" style={{ fontFamily: "'JetBrains Mono', monospace" }}>{msg.signal.symbol}</span>
                                                    <span className={`px-2 py-0.5 rounded text-[11px] font-bold ${msg.signal.action === 'BUY' ? 'bg-[#00C853] text-black' : 'bg-[#FF1744] text-white'}`}>{msg.signal.action}</span>
                                                </div>
                                                <div className="grid grid-cols-2 gap-x-6 gap-y-1.5 text-xs">
                                                    <div className="flex justify-between">
                                                        <span className="text-gray-500">Strike</span>
                                                        <span className="text-white font-mono font-semibold">${msg.signal.strikePrice.toFixed(2)}</span>
                                                    </div>
                                                    <div className="flex justify-between">
                                                        <span className="text-gray-500">Expiry</span>
                                                        <span className="text-white font-semibold">{msg.signal.expiry}</span>
                                                    </div>
                                                    <div className="flex justify-between">
                                                        <span className="text-gray-500">Stop Loss</span>
                                                        <span className="text-[#FF1744] font-mono font-semibold">${msg.signal.stopLoss.toFixed(2)}</span>
                                                    </div>
                                                    <div className="flex justify-between">
                                                        <span className="text-gray-500">Target</span>
                                                        <span className="text-[#00C853] font-mono font-semibold">${msg.signal.target.toFixed(2)}</span>
                                                    </div>
                                                    <div className="flex justify-between">
                                                        <span className="text-gray-500">R/R Ratio</span>
                                                        <span className="text-[#00BCD4] font-mono font-bold">{msg.signal.riskReward}</span>
                                                    </div>
                                                    <div className="flex justify-between">
                                                        <span className="text-gray-500">Current</span>
                                                        <span className="text-white font-mono font-semibold">${msg.signal.currentPrice.toFixed(2)}</span>
                                                    </div>
                                                </div>
                                                {/* Action Buttons */}
                                                <div className="flex gap-2 pt-1">
                                                    <button
                                                        onClick={() => handleSignalResponse(msg.id, msg.signal!.id, 'in')}
                                                        className={`px-3 py-1.5 rounded-lg text-[11px] font-bold transition-all active:scale-95 flex items-center gap-1 ${msg.signal.myResponse === 'in' ? 'bg-[#00C853] text-black' : 'bg-[#00C853]/10 text-[#00C853] border border-[#00C853]/30 hover:bg-[#00C853]/20'}`}
                                                    >
                                                        ✅ I'm In
                                                    </button>
                                                    <button
                                                        onClick={() => handleSignalResponse(msg.id, msg.signal!.id, 'skip')}
                                                        className={`px-3 py-1.5 rounded-lg text-[11px] font-bold transition-all active:scale-95 flex items-center gap-1 ${msg.signal.myResponse === 'skip' ? 'bg-[#FF1744] text-white' : 'bg-[#FF1744]/10 text-[#FF1744] border border-[#FF1744]/30 hover:bg-[#FF1744]/20'}`}
                                                    >
                                                        ❌ Skip
                                                    </button>
                                                    <button
                                                        onClick={() => handleSignalResponse(msg.id, msg.signal!.id, 'watching')}
                                                        className={`px-3 py-1.5 rounded-lg text-[11px] font-bold transition-all active:scale-95 flex items-center gap-1 ${msg.signal.myResponse === 'watching' ? 'bg-[#FFD740] text-black' : 'bg-[#FFD740]/10 text-[#FFD740] border border-[#FFD740]/30 hover:bg-[#FFD740]/20'}`}
                                                    >
                                                        👀 Watching
                                                    </button>
                                                </div>
                                                {/* Response Counter */}
                                                <div className="text-[10px] text-gray-500 flex gap-3 pt-0.5">
                                                    <span>✅ {msg.signal.responses.in} In</span>
                                                    <span>❌ {msg.signal.responses.skip} Skip</span>
                                                    <span>👀 {msg.signal.responses.watching} Watching</span>
                                                </div>
                                            </div>
                                        </div>
                                        {/* Reactions */}
                                        <div className="flex gap-1.5 mt-1.5 flex-wrap">
                                            {msg.reactions.map((r, ri) => (
                                                <button key={ri} onClick={() => handleReaction(msg.id, r.emoji)}
                                                    className={`px-2 py-0.5 rounded-full text-xs flex items-center gap-1 transition-all hover:scale-105 ${r.reacted ? 'bg-[#00BCD4]/15 border border-[#00BCD4]/40 text-[#00BCD4]' : 'bg-[#161B22] border border-[#30363D] text-gray-400 hover:border-gray-500'}`}
                                                >
                                                    <span>{r.emoji}</span>
                                                    <span className="font-mono text-[10px]">{r.count}</span>
                                                </button>
                                            ))}
                                            <span className="opacity-0 group-hover/msg:opacity-100 transition-opacity">
                                                {['👍', '✅', '🔥'].filter(e => !msg.reactions.find(r => r.emoji === e)).map(e => (
                                                    <button key={e} onClick={() => handleReaction(msg.id, e)}
                                                        className="px-1.5 py-0.5 rounded-full text-xs bg-[#161B22] border border-[#30363D] text-gray-500 hover:border-gray-400 hover:text-gray-300 transition-all mr-1"
                                                    >
                                                        {e}
                                                    </button>
                                                ))}
                                            </span>
                                        </div>
                                    </div>
                                </div>
                            ) : (
                                /* ─── Regular Text Message ─── */
                                <div className="flex items-start gap-3">
                                    <div className="w-9 h-9 rounded-full flex items-center justify-center text-xs font-bold flex-shrink-0 mt-0.5" style={{ backgroundColor: msg.senderColor + '20', color: msg.senderColor }}>
                                        {msg.senderInitials}
                                    </div>
                                    <div className="flex-1 min-w-0">
                                        <div className="flex items-center gap-2 mb-0.5">
                                            <span className="text-sm font-bold" style={{ color: msg.senderColor }}>{msg.senderName}</span>
                                            <span className="text-[10px] text-gray-500">{msg.timestamp}</span>
                                        </div>
                                        <p className="text-[13px] text-gray-300 leading-relaxed">{renderMessageText(msg.text)}</p>
                                        {/* Reactions */}
                                        <div className="flex gap-1.5 mt-1.5 flex-wrap">
                                            {msg.reactions.map((r, ri) => (
                                                <button key={ri} onClick={() => handleReaction(msg.id, r.emoji)}
                                                    className={`px-2 py-0.5 rounded-full text-xs flex items-center gap-1 transition-all hover:scale-105 ${r.reacted ? 'bg-[#00BCD4]/15 border border-[#00BCD4]/40 text-[#00BCD4]' : 'bg-[#161B22] border border-[#30363D] text-gray-400 hover:border-gray-500'}`}
                                                >
                                                    <span>{r.emoji}</span>
                                                    <span className="font-mono text-[10px]">{r.count}</span>
                                                </button>
                                            ))}
                                            <span className="opacity-0 group-hover/msg:opacity-100 transition-opacity">
                                                {['👍', '✅', '🔥'].filter(e => !msg.reactions.find(r => r.emoji === e)).map(e => (
                                                    <button key={e} onClick={() => handleReaction(msg.id, e)}
                                                        className="px-1.5 py-0.5 rounded-full text-xs bg-[#161B22] border border-[#30363D] text-gray-500 hover:border-gray-400 hover:text-gray-300 transition-all mr-1"
                                                    >
                                                        {e}
                                                    </button>
                                                ))}
                                            </span>
                                        </div>
                                    </div>
                                </div>
                            )}
                        </div>
                        </React.Fragment>
                        );
                    })}
                    <div ref={chatEndRef} />
                    {/* New messages pill */}
                    {showNewMsgPill && (
                        <button
                            onClick={() => scrollToBottom('smooth')}
                            className="sticky bottom-3 left-1/2 -translate-x-1/2 px-4 py-1.5 rounded-full bg-[#00BCD4] text-black text-xs font-bold shadow-lg shadow-[#00BCD4]/20 hover:bg-[#00BCD4]/90 transition-all z-10"
                        >
                            New messages
                        </button>
                    )}
                </div>

                {/* Input Area */}
                <div className="px-5 py-3 border-t border-[#30363D] bg-[#0D1117]/90 backdrop-blur-sm flex-shrink-0 relative">
                    {/* Mention Dropdown */}
                    {showMentions && (
                        <div className="absolute bottom-full left-5 mb-2 w-60 bg-[#161B22] border border-[#30363D] rounded-xl shadow-2xl shadow-black/50 overflow-hidden z-20">
                            <div className="px-3 py-2 text-[10px] text-gray-500 font-bold uppercase tracking-widest border-b border-[#30363D]">Mention a member</div>
                            <div className="max-h-48 overflow-y-auto">
                                {showAllOption && (
                                    <button onClick={() => insertMention('all')}
                                        className="w-full flex items-center gap-2.5 px-3 py-2 hover:bg-[#00BCD4]/10 transition-colors text-left border-b border-[#30363D]/50"
                                    >
                                        <div className="w-6 h-6 rounded-full flex items-center justify-center text-[9px] font-bold bg-amber-500/20 text-amber-400">
                                            @
                                        </div>
                                        <span className="text-xs text-amber-300 font-semibold">@all — notify everyone</span>
                                    </button>
                                )}
                                {filteredMembers.map(m => (
                                    <button key={m.id} onClick={() => insertMention(m.name)}
                                        className="w-full flex items-center gap-2.5 px-3 py-2 hover:bg-[#00BCD4]/10 transition-colors text-left"
                                    >
                                        <div className="w-6 h-6 rounded-full flex items-center justify-center text-[9px] font-bold" style={{ backgroundColor: m.color + '20', color: m.color }}>
                                            {m.initials}
                                        </div>
                                        <span className="text-xs text-gray-200">{m.name}</span>
                                    </button>
                                ))}
                            </div>
                        </div>
                    )}
                    <div className="flex items-center gap-2">
                        <button
                            onClick={() => setShowSignalModal(true)}
                            className="w-10 h-10 rounded-xl bg-[#161B22] border border-[#30363D] flex items-center justify-center text-[#00BCD4] hover:bg-[#00BCD4]/10 hover:border-[#00BCD4]/30 transition-all flex-shrink-0"
                            title="Share Signal"
                        >
                            <span className="material-symbols-outlined text-lg">monitoring</span>
                        </button>
                        <div className="flex-1 relative">
                            <input
                                ref={inputRef}
                                type="text"
                                value={inputText}
                                onChange={(e) => handleInputChange(e.target.value)}
                                onKeyDown={(e) => e.key === 'Enter' && handleSendMessage()}
                                placeholder="Type a message... use @ to mention"
                                className="w-full bg-[#161B22] border border-[#30363D] rounded-xl px-4 py-2.5 text-sm text-white placeholder-gray-500 focus:outline-none focus:border-[#00BCD4]/50 focus:ring-1 focus:ring-[#00BCD4]/20 transition-colors"
                            />
                        </div>
                        <button
                            onClick={handleSendMessage}
                            disabled={!inputText.trim() || sending}
                            className="w-10 h-10 rounded-xl bg-[#00BCD4] flex items-center justify-center text-white hover:bg-[#00BCD4]/80 transition-all active:scale-95 disabled:opacity-30 disabled:cursor-not-allowed flex-shrink-0"
                        >
                            <span className="material-symbols-outlined text-lg">send</span>
                        </button>
                    </div>
                    <p className="text-[9px] text-gray-600 mt-1.5 text-center">Chat resets daily at midnight CT</p>
                </div>
            </div>

            {/* ─── RIGHT SIDEBAR: Today's Signals ─── */}
            <div className={`${showMobileSignals ? 'fixed inset-0 z-50 bg-[#0D1117]' : 'hidden'} lg:block lg:relative lg:w-[250px] flex-shrink-0 border-l border-[#30363D] flex flex-col`}>
                <div className="flex items-center justify-between p-4 border-b border-[#30363D] lg:hidden">
                    <span className="text-sm font-bold">Today's Signals</span>
                    <button onClick={() => setShowMobileSignals(false)} className="text-gray-400 hover:text-white">
                        <span className="material-symbols-outlined text-lg">close</span>
                    </button>
                </div>
                <div className="p-4 border-b border-[#30363D]">
                    <div className="flex items-center justify-between">
                        <span className="text-xs font-bold text-gray-400 uppercase tracking-widest">Today's Signals</span>
                        <span className="bg-[#00BCD4]/15 text-[#00BCD4] px-1.5 py-0.5 rounded text-[10px] font-bold">{todaySignals.length}</span>
                    </div>
                </div>
                <div className="flex-1 overflow-y-auto p-3 space-y-2">
                    {todaySignals.map((s, i) => (
                        <div key={i} className="bg-[#161B22] rounded-xl border border-[#30363D] p-3 hover:border-[#30363D]/80 transition-colors">
                            <div className="flex items-center justify-between mb-1.5">
                                <div className="flex items-center gap-2">
                                    <span className="text-sm font-black text-white" style={{ fontFamily: "'JetBrains Mono', monospace" }}>{s.symbol}</span>
                                    <span className={`px-1.5 py-0.5 rounded text-[9px] font-bold ${s.action === 'BUY' ? 'bg-[#00C853]/15 text-[#00C853]' : 'bg-[#FF1744]/15 text-[#FF1744]'}`}>
                                        {s.action}
                                    </span>
                                </div>
                                <span className={`text-xs font-bold font-mono ${s.status === 'win' ? 'text-[#00C853]' : s.status === 'loss' ? 'text-[#FF1744]' : 'text-gray-400'}`}>
                                    {s.pnl}
                                </span>
                            </div>
                            <div className="flex items-center justify-between text-[10px] text-gray-500">
                                <span>{s.sender}</span>
                                <span>{s.time}</span>
                            </div>
                        </div>
                    ))}
                </div>
                {/* Footer Summary */}
                <div className="p-3 border-t border-[#30363D]">
                    <div className="bg-[#161B22] rounded-lg px-3 py-2 text-center">
                        <p className="text-[10px] text-gray-400 font-semibold">
                            Today: <span className="text-white">{todaySignals.length} Signals</span> | <span className="text-[#00C853]">{signalWins} ✅</span> | <span className="text-[#FF1744]">{signalLosses} ❌</span>
                        </p>
                    </div>
                </div>
            </div>

            {/* ─── CLEAR MESSAGES CONFIRM MODAL (Admin only) ─── */}
            {showClearConfirm && (
                <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/60 backdrop-blur-sm" onClick={() => setShowClearConfirm(false)}>
                    <div className="w-full max-w-sm bg-[#161B22] border border-[#30363D] rounded-2xl shadow-2xl shadow-black/50 overflow-hidden" onClick={e => e.stopPropagation()}>
                        <div className="flex items-center justify-between px-5 py-4 border-b border-[#30363D]">
                            <div className="flex items-center gap-2">
                                <span className="material-symbols-outlined text-red-400 text-xl">delete_sweep</span>
                                <h3 className="text-sm font-bold text-white">Clear All Messages</h3>
                            </div>
                            <button onClick={() => setShowClearConfirm(false)} className="text-gray-400 hover:text-white transition-colors">
                                <span className="material-symbols-outlined text-lg">close</span>
                            </button>
                        </div>
                        <div className="px-5 py-4 space-y-4">
                            <div className="bg-red-500/10 border border-red-500/20 rounded-xl p-4 flex items-start gap-3">
                                <span className="material-symbols-outlined text-red-400 text-lg mt-0.5 flex-shrink-0">warning</span>
                                <p className="text-sm text-red-300 leading-relaxed">
                                    This will permanently delete <span className="font-bold text-white">all {messages.length} messages</span>, signals, and reactions in this group. This cannot be undone.
                                </p>
                            </div>
                            <div className="flex gap-3">
                                <button
                                    onClick={() => setShowClearConfirm(false)}
                                    className="flex-1 py-2.5 rounded-xl border border-[#30363D] text-gray-400 text-sm font-bold hover:bg-[#0D1117] transition-all"
                                >
                                    Cancel
                                </button>
                                <button
                                    onClick={handleClearMessages}
                                    disabled={clearing}
                                    className="flex-1 py-2.5 rounded-xl bg-red-600 hover:bg-red-500 text-white text-sm font-bold transition-all disabled:opacity-40 disabled:cursor-not-allowed flex items-center justify-center gap-2"
                                >
                                    {clearing ? (
                                        <><div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" /> Clearing...</>
                                    ) : (
                                        <><span className="material-symbols-outlined text-sm">delete_forever</span> Clear All</>
                                    )}
                                </button>
                            </div>
                        </div>
                    </div>
                </div>
            )}

            {/* ─── SIGNAL COMPOSER MODAL ─── */}
            {showSignalModal && (
                <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/60 backdrop-blur-sm" onClick={() => setShowSignalModal(false)}>
                    <div className="w-full max-w-md bg-[#161B22] border border-[#30363D] rounded-2xl shadow-2xl shadow-black/50 overflow-hidden" onClick={e => e.stopPropagation()}>
                        {/* Modal Header */}
                        <div className="flex items-center justify-between px-5 py-4 border-b border-[#30363D]">
                            <div className="flex items-center gap-2">
                                <span className="material-symbols-outlined text-[#00BCD4] text-xl">monitoring</span>
                                <h3 className="text-sm font-bold text-white">Share Signal</h3>
                            </div>
                            <button onClick={() => setShowSignalModal(false)} className="text-gray-400 hover:text-white transition-colors">
                                <span className="material-symbols-outlined text-lg">close</span>
                            </button>
                        </div>
                        {/* Modal Body */}
                        <div className="px-5 py-4 space-y-4">
                            <div>
                                <label className="text-[10px] text-gray-400 font-bold uppercase tracking-widest block mb-1.5">Symbol</label>
                                <input value={signalForm.symbol} onChange={e => setSignalForm(p => ({ ...p, symbol: e.target.value.toUpperCase() }))}
                                    placeholder="e.g. AAPL" className="w-full bg-[#0D1117] border border-[#30363D] rounded-lg px-3 py-2 text-sm text-white placeholder-gray-600 focus:outline-none focus:border-[#00BCD4]/50" />
                            </div>
                            <div>
                                <label className="text-[10px] text-gray-400 font-bold uppercase tracking-widest block mb-1.5">Action</label>
                                <div className="flex gap-2">
                                    <button onClick={() => setSignalForm(p => ({ ...p, action: 'BUY' }))}
                                        className={`flex-1 py-2 rounded-lg text-xs font-bold transition-all ${signalForm.action === 'BUY' ? 'bg-[#00C853] text-black' : 'bg-[#00C853]/10 text-[#00C853] border border-[#00C853]/30'}`}>
                                        BUY
                                    </button>
                                    <button onClick={() => setSignalForm(p => ({ ...p, action: 'SELL' }))}
                                        className={`flex-1 py-2 rounded-lg text-xs font-bold transition-all ${signalForm.action === 'SELL' ? 'bg-[#FF1744] text-white' : 'bg-[#FF1744]/10 text-[#FF1744] border border-[#FF1744]/30'}`}>
                                        SELL
                                    </button>
                                </div>
                            </div>
                            <div className="grid grid-cols-2 gap-3">
                                <div>
                                    <label className="text-[10px] text-gray-400 font-bold uppercase tracking-widest block mb-1.5">Strike Price</label>
                                    <input value={signalForm.strikePrice} onChange={e => setSignalForm(p => ({ ...p, strikePrice: e.target.value }))}
                                        placeholder="$0.00" type="number" className="w-full bg-[#0D1117] border border-[#30363D] rounded-lg px-3 py-2 text-sm text-white placeholder-gray-600 focus:outline-none focus:border-[#00BCD4]/50 font-mono" />
                                </div>
                                <div>
                                    <label className="text-[10px] text-gray-400 font-bold uppercase tracking-widest block mb-1.5">Expiry Date</label>
                                    <input value={signalForm.expiry} onChange={e => setSignalForm(p => ({ ...p, expiry: e.target.value }))}
                                        placeholder="Mar 28, 2025" className="w-full bg-[#0D1117] border border-[#30363D] rounded-lg px-3 py-2 text-sm text-white placeholder-gray-600 focus:outline-none focus:border-[#00BCD4]/50" />
                                </div>
                            </div>
                            <div className="grid grid-cols-2 gap-3">
                                <div>
                                    <label className="text-[10px] text-gray-400 font-bold uppercase tracking-widest block mb-1.5">Stop Loss</label>
                                    <input value={signalForm.stopLoss} onChange={e => setSignalForm(p => ({ ...p, stopLoss: e.target.value }))}
                                        placeholder="$0.00" type="number" className="w-full bg-[#0D1117] border border-[#30363D] rounded-lg px-3 py-2 text-sm text-[#FF1744] placeholder-gray-600 focus:outline-none focus:border-[#FF1744]/50 font-mono" />
                                </div>
                                <div>
                                    <label className="text-[10px] text-gray-400 font-bold uppercase tracking-widest block mb-1.5">Target Price</label>
                                    <input value={signalForm.target} onChange={e => setSignalForm(p => ({ ...p, target: e.target.value }))}
                                        placeholder="$0.00" type="number" className="w-full bg-[#0D1117] border border-[#30363D] rounded-lg px-3 py-2 text-sm text-[#00C853] placeholder-gray-600 focus:outline-none focus:border-[#00C853]/50 font-mono" />
                                </div>
                            </div>
                            {/* Live R/R */}
                            <div className="bg-[#0D1117] rounded-lg border border-[#30363D] px-4 py-3 flex items-center justify-between">
                                <span className="text-[10px] text-gray-400 font-bold uppercase tracking-widest">Risk / Reward</span>
                                <span className="text-lg font-black text-[#00BCD4] font-mono">{riskReward}</span>
                            </div>
                        </div>
                        {/* Modal Footer */}
                        <div className="px-5 py-4 border-t border-[#30363D]">
                            <button onClick={handleShareSignal}
                                disabled={!signalForm.symbol || !signalForm.strikePrice || sending}
                                className="w-full py-2.5 rounded-xl bg-gradient-to-r from-[#00BCD4] to-[#00C853] text-black text-sm font-bold transition-all hover:opacity-90 active:scale-[0.98] disabled:opacity-30 disabled:cursor-not-allowed flex items-center justify-center gap-2"
                            >
                                <span className="material-symbols-outlined text-lg">share</span>
                                {sending ? 'Sharing...' : 'Share Signal'}
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {/* Push Broadcast Modal (Admin only) */}
            <PushBroadcastModal open={showBroadcast} onClose={() => setShowBroadcast(false)} />
        </div>
    );
};

export default GroupChat;
