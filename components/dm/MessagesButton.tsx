import React from 'react';
import { useDM } from './DMProvider';

const MessagesButton: React.FC = () => {
  const { totalUnread, setDrawerOpen, drawerOpen } = useDM();

  return (
    <button
      onClick={() => setDrawerOpen(!drawerOpen)}
      className={`relative w-8 h-8 flex items-center justify-center rounded-lg transition-colors hover:bg-white/5 ${
        totalUnread > 0 ? 'text-zinc-300' : 'text-zinc-300/60'
      }`}
      title="Messages"
    >
      <span className="material-symbols-outlined text-xl">chat</span>
      {totalUnread > 0 && (
        <span className="absolute -top-0.5 -right-0.5 min-w-[18px] h-[18px] flex items-center justify-center rounded-full text-[10px] font-black text-white px-1 bg-emerald-500">
          {totalUnread > 9 ? '9+' : totalUnread}
        </span>
      )}
    </button>
  );
};

export default MessagesButton;
