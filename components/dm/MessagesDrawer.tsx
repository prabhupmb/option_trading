import React, { useEffect, useState } from 'react';
import { useDM } from './DMProvider';
import InboxList from './InboxList';
import ThreadView from './ThreadView';

const MessagesDrawer: React.FC = () => {
  const { drawerOpen, setDrawerOpen, openConversationId, closeThread, toast, dismissToast, openThread, error, clearError } = useDM();
  const [notifPerm, setNotifPerm] = useState<NotificationPermission>(
    typeof Notification !== 'undefined' ? Notification.permission : 'default'
  );

  // Close on Escape
  useEffect(() => {
    if (!drawerOpen) return;
    const handler = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (openConversationId) {
          closeThread();
        } else {
          setDrawerOpen(false);
        }
      }
    };
    document.addEventListener('keydown', handler);
    return () => document.removeEventListener('keydown', handler);
  }, [drawerOpen, openConversationId, closeThread, setDrawerOpen]);

  return (
    <>
      {/* Toast notification */}
      {toast && (
        <div
          className="fixed top-4 right-4 z-[100] max-w-sm animate-slide-in-right"
          onClick={() => {
            dismissToast();
            setDrawerOpen(true);
            openThread(toast.conversationId);
          }}
        >
          <div className="bg-[#1a1f2e] border border-white/10 rounded-xl shadow-2xl shadow-black/50 px-4 py-3 cursor-pointer hover:bg-[#1e2430] transition-colors">
            <div className="flex items-center gap-3">
              <div className="w-8 h-8 rounded-full bg-emerald-500/20 flex items-center justify-center flex-shrink-0">
                <span className="material-symbols-outlined text-emerald-400 text-lg">chat</span>
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-xs font-bold text-white truncate">{toast.name}</p>
                <p className="text-[11px] text-zinc-400 truncate">{toast.preview}</p>
              </div>
              <button
                onClick={(e) => { e.stopPropagation(); dismissToast(); }}
                className="text-zinc-600 hover:text-zinc-400 transition-colors flex-shrink-0"
              >
                <span className="material-symbols-outlined text-sm">close</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Error toast */}
      {error && (
        <div className="fixed bottom-20 md:bottom-4 right-4 z-[100] max-w-sm">
          <div className="bg-red-500/10 border border-red-500/20 rounded-xl shadow-2xl px-4 py-3 flex items-center gap-3">
            <span className="material-symbols-outlined text-red-400 text-lg">error</span>
            <p className="text-xs text-red-300 flex-1">{error}</p>
            <button onClick={clearError} className="text-red-400 hover:text-red-300 transition-colors flex-shrink-0">
              <span className="material-symbols-outlined text-sm">close</span>
            </button>
          </div>
        </div>
      )}

      {/* Backdrop */}
      {drawerOpen && (
        <div
          className="fixed inset-0 bg-black/40 backdrop-blur-sm z-[70]"
          onClick={() => setDrawerOpen(false)}
        />
      )}

      {/* Drawer */}
      <div
        className={`fixed top-0 right-0 bottom-0 z-[80] w-full sm:w-[420px] bg-[#0d1117] border-l border-white/5 shadow-2xl shadow-black/50 flex flex-col transition-transform duration-300 ease-out ${
          drawerOpen ? 'translate-x-0' : 'translate-x-full'
        }`}
      >
        {/* Drawer header (inbox view only) */}
        {!openConversationId && (
          <div className="flex items-center justify-between px-4 pt-4 pb-3 border-b border-white/5 flex-shrink-0">
            <div className="flex items-center gap-3">
              <h3 className="text-xs font-black uppercase tracking-widest text-zinc-200">Messages</h3>
              {notifPerm === 'default' && (
                <button
                  onClick={() => {
                    if (typeof Notification !== 'undefined') {
                      Notification.requestPermission().then(p => setNotifPerm(p));
                    }
                  }}
                  className="text-[10px] text-emerald-400 hover:text-emerald-300 font-semibold transition-colors flex items-center gap-1"
                >
                  <span className="material-symbols-outlined text-xs">notifications</span>
                  Enable notifications
                </button>
              )}
            </div>
            <button
              onClick={() => setDrawerOpen(false)}
              className="text-zinc-500 hover:text-zinc-300 transition-colors"
            >
              <span className="material-symbols-outlined text-lg">close</span>
            </button>
          </div>
        )}

        {/* Content */}
        <div className="flex-1 flex flex-col overflow-hidden">
          {openConversationId ? (
            <ThreadView conversationId={openConversationId} />
          ) : (
            <InboxList />
          )}
        </div>
      </div>
    </>
  );
};

export default MessagesDrawer;
