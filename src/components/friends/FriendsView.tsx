import React, { useState } from 'react';
import { ArrowLeft, Check, MessageSquare, UserMinus, UserPlus, X } from 'lucide-react';
import { FriendRequestDoc, PublicUser } from '../../types/chat';
import { Avatar } from '../common/Avatar';

interface FriendsViewProps {
  friends: PublicUser[];
  incomingRequests: FriendRequestDoc[];
  outgoingRequests: FriendRequestDoc[];
  userProfilesMap: Record<string, PublicUser>;
  onOpenAddFriend: () => void;
  onAcceptRequest: (request: FriendRequestDoc) => Promise<void>;
  onRejectRequest: (requestId: string) => Promise<void>;
  onCancelRequest: (requestId: string) => Promise<void>;
  onRemoveFriend: (friendUid: string) => Promise<void>;
  onOpenChatWithFriend: (friendUid: string) => void;
  onBackToChats?: () => void;
}

type FriendsTab = 'friends' | 'requests';

export const FriendsView: React.FC<FriendsViewProps> = ({
  friends,
  incomingRequests,
  outgoingRequests,
  userProfilesMap,
  onOpenAddFriend,
  onAcceptRequest,
  onRejectRequest,
  onCancelRequest,
  onRemoveFriend,
  onOpenChatWithFriend,
  onBackToChats,
}) => {
  const [tab, setTab] = useState<FriendsTab>('friends');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const totalPending = incomingRequests.length + outgoingRequests.length;

  const runAction = async (id: string, fn: () => Promise<void>) => {
    setError(null);
    setBusyId(id);
    try {
      await fn();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Action failed. Please try again.');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="h-full overflow-y-auto px-5 py-6 sm:px-8 sm:py-8">
      <div className="max-w-4xl mx-auto space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-800 pb-5">
          <div>
            {onBackToChats && (
              <button
                type="button"
                onClick={onBackToChats}
                className="inline-flex items-center gap-1.5 text-xs text-cyan-400 hover:text-cyan-300 mb-2 cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Back to Chats</span>
              </button>
            )}
            <h1 className="font-display text-2xl font-semibold text-white">Friends</h1>
            <p className="mt-1 text-sm text-slate-400">
              Add friends by exact username or User ID and manage pending requests.
            </p>
          </div>
          <button
            type="button"
            onClick={onOpenAddFriend}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <UserPlus className="w-4 h-4" />
            <span>Add Friend</span>
          </button>
        </div>

        {error && (
          <div className="rounded-xl bg-rose-950/50 border border-rose-500/40 px-4 py-3 text-xs text-rose-200">
            {error}
          </div>
        )}

        <div className="inline-flex gap-1 p-1 rounded-xl bg-[#0D111E] border border-slate-800">
          <button
            type="button"
            onClick={() => setTab('friends')}
            className={`px-4 py-2 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
              tab === 'friends' ? 'bg-blue-600 text-white' : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            Friends ({friends.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('requests')}
            className={`px-4 py-2 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
              tab === 'requests' ? 'bg-blue-600 text-white' : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            Pending Requests ({totalPending})
          </button>
        </div>

        {tab === 'friends' ? (
          <div className="rounded-2xl bg-[#0D111E] border border-slate-800 divide-y divide-slate-800">
            {friends.length === 0 ? (
              <div className="p-10 text-center space-y-3">
                <p className="text-base font-medium text-slate-200">Your friends list is empty</p>
                <p className="text-sm text-slate-400 max-w-md mx-auto">
                  Click Add Friend to search for someone by their exact username or User ID and send
                  a friend request.
                </p>
                <button
                  type="button"
                  onClick={onOpenAddFriend}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-sm font-medium cursor-pointer"
                >
                  <UserPlus className="w-4 h-4" />
                  <span>Add Friend</span>
                </button>
              </div>
            ) : (
              friends.map((friend) => (
                <div
                  key={friend.uid}
                  className="px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                >
                  <div className="flex items-center gap-3.5 min-w-0">
                    <Avatar
                      src={friend.avatarUrl}
                      name={friend.name}
                      size="md"
                      isOnline={friend.isOnline}
                      showPresence
                    />
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-white truncate">{friend.name}</p>
                      <p className="text-xs font-mono text-cyan-400 truncate">@{friend.username}</p>
                      {friend.bio && (
                        <p className="text-xs text-slate-400 truncate mt-0.5">{friend.bio}</p>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => onOpenChatWithFriend(friend.uid)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-medium cursor-pointer"
                    >
                      <MessageSquare className="w-3.5 h-3.5" />
                      <span>Message</span>
                    </button>
                    <button
                      type="button"
                      disabled={busyId === friend.uid}
                      onClick={() => runAction(friend.uid, () => onRemoveFriend(friend.uid))}
                      title="Remove friend"
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-800 hover:bg-rose-950/60 hover:text-rose-200 text-slate-300 text-xs font-medium cursor-pointer"
                    >
                      <UserMinus className="w-3.5 h-3.5" />
                      <span>Remove</span>
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        ) : (
          <div className="space-y-6">
            <div className="rounded-2xl bg-[#0D111E] border border-slate-800 divide-y divide-slate-800">
              <div className="px-5 py-3.5">
                <h2 className="font-display text-sm font-semibold text-slate-200">
                  Incoming Requests ({incomingRequests.length})
                </h2>
              </div>

              {incomingRequests.length === 0 ? (
                <p className="p-6 text-xs text-slate-500">No incoming friend requests.</p>
              ) : (
                incomingRequests.map((req) => {
                  const sender = userProfilesMap[req.fromUid];
                  return (
                    <div
                      key={req.id}
                      className="px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <Avatar
                          src={sender?.avatarUrl}
                          name={sender?.name || req.fromUid}
                          size="md"
                        />
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-white truncate">
                            {sender?.name || 'Registered User'}
                          </p>
                          <p className="text-xs font-mono text-slate-400 truncate">
                            {sender ? `@${sender.username}` : req.fromUid}
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          disabled={busyId === req.id}
                          onClick={() => runAction(req.id, () => onAcceptRequest(req))}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-medium cursor-pointer disabled:opacity-60"
                        >
                          <Check className="w-3.5 h-3.5" />
                          <span>Accept</span>
                        </button>
                        <button
                          type="button"
                          disabled={busyId === req.id}
                          onClick={() => runAction(req.id, () => onRejectRequest(req.id))}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-medium cursor-pointer disabled:opacity-60"
                        >
                          <X className="w-3.5 h-3.5" />
                          <span>Reject</span>
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            <div className="rounded-2xl bg-[#0D111E] border border-slate-800 divide-y divide-slate-800">
              <div className="px-5 py-3.5">
                <h2 className="font-display text-sm font-semibold text-slate-200">
                  Sent Requests ({outgoingRequests.length})
                </h2>
              </div>

              {outgoingRequests.length === 0 ? (
                <p className="p-6 text-xs text-slate-500">No pending sent requests.</p>
              ) : (
                outgoingRequests.map((req) => {
                  const recipient = userProfilesMap[req.toUid];
                  return (
                    <div
                      key={req.id}
                      className="px-5 py-4 flex items-center justify-between gap-4"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <Avatar
                          src={recipient?.avatarUrl}
                          name={recipient?.name || req.toUid}
                          size="md"
                        />
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-white truncate">
                            {recipient?.name || 'Registered User'}
                          </p>
                          <p className="text-xs font-mono text-slate-400 truncate">
                            {recipient ? `@${recipient.username}` : req.toUid} · Pending
                          </p>
                        </div>
                      </div>

                      <button
                        type="button"
                        disabled={busyId === req.id}
                        onClick={() => runAction(req.id, () => onCancelRequest(req.id))}
                        className="px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-medium text-slate-200 cursor-pointer disabled:opacity-60"
                      >
                        Cancel
                      </button>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
