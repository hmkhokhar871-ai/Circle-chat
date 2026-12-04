import React, { useMemo, useState } from 'react';
import {
  Archive,
  ArchiveRestore,
  Bell,
  BellOff,
  Pin,
  PinOff,
  Search,
  UserPlus,
  Users,
} from 'lucide-react';
import { formatTimestamp, updateChatPref } from '../../lib/firestoreService';
import { ConversationDoc, PublicUser, UserChatPrefDoc } from '../../types/chat';
import { Avatar } from '../common/Avatar';

interface ChatListPaneProps {
  conversations: ConversationDoc[];
  friends: PublicUser[];
  currentUserId: string;
  selectedConversationId: string | null;
  incomingRequestsCount: number;
  chatPrefsMap: Record<string, UserChatPrefDoc>;
  onSelectConversation: (conversationId: string) => void;
  onOpenAddFriend: () => void;
  onOpenFriends: () => void;
}

export const ChatListPane: React.FC<ChatListPaneProps> = ({
  conversations,
  friends,
  currentUserId,
  selectedConversationId,
  incomingRequestsCount,
  chatPrefsMap,
  onSelectConversation,
  onOpenAddFriend,
  onOpenFriends,
}) => {
  const [query, setQuery] = useState('');
  const [folderTab, setFolderTab] = useState<'active' | 'archived'>('active');

  const friendMap = useMemo(() => {
    const map: Record<string, PublicUser> = {};
    friends.forEach((f) => {
      map[f.uid] = f;
    });
    return map;
  }, [friends]);

  const { activeList, archivedList } = useMemo(() => {
    const q = query.trim().toLowerCase();
    const active: ConversationDoc[] = [];
    const archived: ConversationDoc[] = [];

    conversations.forEach((conv) => {
      const peerUid = conv.participants.find((id) => id !== currentUserId);
      if (!peerUid || !friendMap[peerUid]) return;
      const peer = friendMap[peerUid];
      if (
        q &&
        !peer.name.toLowerCase().includes(q) &&
        !peer.username.toLowerCase().includes(q)
      ) {
        return;
      }
      if (chatPrefsMap[conv.id]?.isArchived) {
        archived.push(conv);
      } else {
        active.push(conv);
      }
    });

    const sortWithPinned = (arr: ConversationDoc[]) =>
      [...arr].sort((a, b) => {
        const aPinned = chatPrefsMap[a.id]?.isPinned ? 1 : 0;
        const bPinned = chatPrefsMap[b.id]?.isPinned ? 1 : 0;
        if (aPinned !== bPinned) return bPinned - aPinned;
        const ta = a.updatedAt ? a.updatedAt.toMillis() : 0;
        const tb = b.updatedAt ? b.updatedAt.toMillis() : 0;
        return tb - ta;
      });

    return {
      activeList: sortWithPinned(active),
      archivedList: sortWithPinned(archived),
    };
  }, [conversations, currentUserId, friendMap, query, chatPrefsMap]);

  const displayedList = folderTab === 'archived' ? archivedList : activeList;

  const togglePref = (
    e: React.MouseEvent,
    convId: string,
    patch: Partial<Pick<UserChatPrefDoc, 'isPinned' | 'isArchived' | 'isMuted'>>
  ) => {
    e.stopPropagation();
    void updateChatPref({
      uid: currentUserId,
      targetId: convId,
      targetType: 'conversation',
      currentPref: chatPrefsMap[convId],
      patch,
    });
  };

  return (
    <div className="h-full flex flex-col bg-[#090B14] border-r border-slate-800">
      <div className="p-4 border-b border-slate-800 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h1 className="font-display text-lg font-semibold text-white">Chats</h1>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={onOpenFriends}
              className="relative inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#101423] border border-slate-800 hover:border-slate-700 text-slate-200 text-xs font-medium cursor-pointer"
            >
              <Users className="w-3.5 h-3.5 text-cyan-400" />
              <span>Friends</span>
              {incomingRequestsCount > 0 && (
                <span className="font-mono text-[10px] font-semibold px-1.5 py-0.2 rounded-full bg-blue-600 text-white">
                  {incomingRequestsCount}
                </span>
              )}
            </button>
            <button
              type="button"
              onClick={onOpenAddFriend}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-medium cursor-pointer"
            >
              <UserPlus className="w-3.5 h-3.5" />
              <span>Add</span>
            </button>
          </div>
        </div>

        <div className="relative">
          <Search className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search friends"
            className="w-full pl-10 pr-4 py-2 rounded-xl bg-[#101423] border border-slate-800 focus:border-cyan-400 focus:outline-none text-sm text-slate-100 placeholder:text-slate-500"
          />
        </div>

        {(archivedList.length > 0 || folderTab === 'archived') && (
          <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-[#101423] border border-slate-800">
            <button
              type="button"
              onClick={() => setFolderTab('active')}
              className={`py-1.5 rounded-lg text-xs font-medium cursor-pointer ${
                folderTab === 'active'
                  ? 'bg-blue-600 text-white'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              Chats ({activeList.length})
            </button>
            <button
              type="button"
              onClick={() => setFolderTab('archived')}
              className={`py-1.5 rounded-lg text-xs font-medium cursor-pointer ${
                folderTab === 'archived'
                  ? 'bg-blue-600 text-white'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              Archived ({archivedList.length})
            </button>
          </div>
        )}
      </div>

      <div className="flex-1 overflow-y-auto divide-y divide-slate-800/70">
        {displayedList.length === 0 ? (
          <div className="p-8 text-center space-y-3">
            <p className="text-sm font-medium text-slate-200">
              {folderTab === 'archived'
                ? 'No archived conversations'
                : friends.length === 0
                  ? 'No chats yet'
                  : 'No matching friend chats'}
            </p>
            <p className="text-xs text-slate-400 leading-relaxed">
              {folderTab === 'archived'
                ? 'Archived chats stay hidden from your main list until unarchived.'
                : friends.length === 0
                  ? 'Add a friend and accept a request to start messaging in real time.'
                  : 'Try another name or username.'}
            </p>
            {friends.length === 0 && folderTab === 'active' && (
              <button
                type="button"
                onClick={onOpenAddFriend}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-medium cursor-pointer"
              >
                <UserPlus className="w-3.5 h-3.5" />
                <span>Add Friend</span>
              </button>
            )}
          </div>
        ) : (
          displayedList.map((conv) => {
            const peerUid = conv.participants.find((id) => id !== currentUserId) || '';
            const peer = friendMap[peerUid];
            if (!peer) return null;
            const selected = conv.id === selectedConversationId;
            const pref = chatPrefsMap[conv.id];
            const isPinned = Boolean(pref?.isPinned);
            const isMuted = Boolean(pref?.isMuted);
            const isArchived = Boolean(pref?.isArchived);

            const lastReadMs = conv.readBy?.[currentUserId]?.toMillis() || 0;
            const updatedMs = conv.updatedAt?.toMillis() || 0;
            const hasUnread =
              !selected &&
              conv.lastMessageSenderId &&
              conv.lastMessageSenderId !== currentUserId &&
              updatedMs > lastReadMs;

            return (
              <div
                key={conv.id}
                onClick={() => onSelectConversation(conv.id)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') onSelectConversation(conv.id);
                }}
                className={`group w-full px-4 py-3.5 flex items-center gap-3 text-left transition-colors cursor-pointer ${
                  selected ? 'bg-blue-600/15' : 'hover:bg-slate-800/35'
                }`}
              >
                <Avatar
                  src={peer.avatarUrl}
                  name={peer.name}
                  size="md"
                  isOnline={peer.isOnline}
                  showPresence
                />
                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <p className="text-sm font-semibold text-white truncate">{peer.name}</p>
                      {isPinned && <Pin className="w-3 h-3 text-cyan-400 shrink-0" />}
                      {isMuted && <BellOff className="w-3 h-3 text-slate-500 shrink-0" />}
                    </div>
                    <span className="font-mono text-[11px] text-slate-500 shrink-0">
                      {conv.updatedAt ? formatTimestamp(conv.updatedAt) : ''}
                    </span>
                  </div>

                  <div className="flex items-center justify-between gap-2 mt-0.5">
                    <p className="text-xs text-slate-400 truncate">
                      {conv.lastMessageText || `Say hello to @${peer.username}`}
                    </p>
                    <div className="flex items-center gap-1 shrink-0">
                      {hasUnread && (
                        <span
                          className={`w-2 h-2 rounded-full ${
                            isMuted ? 'bg-slate-500' : 'bg-cyan-400'
                          }`}
                        />
                      )}
                      <div className="hidden group-hover:flex items-center gap-0.5">
                        <button
                          type="button"
                          title={isPinned ? 'Unpin chat' : 'Pin chat'}
                          onClick={(e) => togglePref(e, conv.id, { isPinned: !isPinned })}
                          className="p-1 rounded hover:bg-slate-700 text-slate-400 hover:text-cyan-300 cursor-pointer"
                        >
                          {isPinned ? <PinOff className="w-3 h-3" /> : <Pin className="w-3 h-3" />}
                        </button>
                        <button
                          type="button"
                          title={isMuted ? 'Unmute chat' : 'Mute chat'}
                          onClick={(e) => togglePref(e, conv.id, { isMuted: !isMuted })}
                          className="p-1 rounded hover:bg-slate-700 text-slate-400 hover:text-slate-100 cursor-pointer"
                        >
                          {isMuted ? <Bell className="w-3 h-3" /> : <BellOff className="w-3 h-3" />}
                        </button>
                        <button
                          type="button"
                          title={isArchived ? 'Unarchive chat' : 'Archive chat'}
                          onClick={(e) => togglePref(e, conv.id, { isArchived: !isArchived })}
                          className="p-1 rounded hover:bg-slate-700 text-slate-400 hover:text-slate-100 cursor-pointer"
                        >
                          {isArchived ? (
                            <ArchiveRestore className="w-3 h-3" />
                          ) : (
                            <Archive className="w-3 h-3" />
                          )}
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};
