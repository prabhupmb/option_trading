import React, { createContext, useContext } from 'react';
import { useDirectMessages, InboxRow, DmMessage, DmToast } from '../../hooks/useDirectMessages';

interface DMContextValue {
  inbox: InboxRow[];
  totalUnread: number;
  drawerOpen: boolean;
  setDrawerOpen: (open: boolean) => void;
  openConversationId: string | null;
  thread: DmMessage[];
  threadLoading: boolean;
  toast: DmToast | null;
  error: string | null;
  fetchInbox: () => Promise<void>;
  openThread: (conversationId: string) => Promise<void>;
  loadOlder: () => Promise<boolean | undefined>;
  sendMessage: (body: string) => Promise<void>;
  retryMessage: (tempId: string) => Promise<void>;
  startConversation: (otherUserId: string) => Promise<string | null>;
  closeThread: () => void;
  dismissToast: () => void;
  clearError: () => void;
  userId: string | undefined;
}

const DMContext = createContext<DMContextValue | null>(null);

export const useDM = () => {
  const ctx = useContext(DMContext);
  if (!ctx) throw new Error('useDM must be used within DMProvider');
  return ctx;
};

export const DMProvider: React.FC<{ userId: string | undefined; children: React.ReactNode }> = ({ userId, children }) => {
  const dm = useDirectMessages(userId);
  return (
    <DMContext.Provider value={{ ...dm, userId }}>
      {children}
    </DMContext.Provider>
  );
};
