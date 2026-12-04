import React, { useState } from 'react';
import { Check, Copy, QrCode, Search, UserPlus } from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import { findUserByExactQuery, sendFriendRequest } from '../../lib/firestoreService';
import { FriendRequestDoc, PublicUser } from '../../types/chat';
import { Avatar } from '../common/Avatar';
import { Modal } from '../common/Modal';

interface AddFriendModalProps {
  open: boolean;
  onClose: () => void;
  currentUser: PublicUser;
  friendUids: string[];
  incomingRequests: FriendRequestDoc[];
  outgoingRequests: FriendRequestDoc[];
}

export const AddFriendModal: React.FC<AddFriendModalProps> = ({
  open,
  onClose,
  currentUser,
  friendUids,
  incomingRequests,
  outgoingRequests,
}) => {
  const [tab, setTab] = useState<'search' | 'mycode'>('search');
  const [queryText, setQueryText] = useState('');
  const [searching, setSearching] = useState(false);
  const [searchPerformed, setSearchPerformed] = useState(false);
  const [foundUser, setFoundUser] = useState<PublicUser | null>(null);
  const [sending, setSending] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'error' | 'success'; text: string } | null>(null);
  const [copiedField, setCopiedField] = useState<'id' | 'username' | null>(null);

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = queryText.trim();
    if (!cleaned) return;

    setSearching(true);
    setSearchPerformed(false);
    setFoundUser(null);
    setFeedback(null);

    try {
      const result = await findUserByExactQuery(cleaned);
      setFoundUser(result);
      setSearchPerformed(true);
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Unable to search users.',
      });
    } finally {
      setSearching(false);
    }
  };

  const handleSendRequest = async () => {
    if (!foundUser) return;
    setSending(true);
    setFeedback(null);
    try {
      await sendFriendRequest(currentUser.uid, foundUser.uid);
      setFeedback({
        type: 'success',
        text: `Friend request sent to @${foundUser.username}.`,
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to send friend request.',
      });
    } finally {
      setSending(false);
    }
  };

  const handleCopy = async (value: string, field: 'id' | 'username') => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedField(field);
      window.setTimeout(() => setCopiedField(null), 1800);
    } catch {
      // Clipboard fallback omitted
    }
  };

  const isSelf = foundUser?.uid === currentUser.uid;
  const isAlreadyFriend = foundUser ? friendUids.includes(foundUser.uid) : false;
  const isOutgoingPending = foundUser
    ? outgoingRequests.some((r) => r.toUid === foundUser.uid)
    : false;
  const isIncomingPending = foundUser
    ? incomingRequests.some((r) => r.fromUid === foundUser.uid)
    : false;

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Add Friend"
      subtitle="Search by exact username or unique User ID"
    >
      <div className="space-y-5">
        <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-[#07080F] border border-slate-800">
          <button
            type="button"
            onClick={() => setTab('search')}
            className={`py-2 text-xs font-medium rounded-lg transition-colors cursor-pointer ${
              tab === 'search' ? 'bg-blue-600 text-white' : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            Find User
          </button>
          <button
            type="button"
            onClick={() => setTab('mycode')}
            className={`py-2 text-xs font-medium rounded-lg transition-colors inline-flex items-center justify-center gap-1.5 cursor-pointer ${
              tab === 'mycode' ? 'bg-blue-600 text-white' : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <QrCode className="w-3.5 h-3.5" />
            <span>My ID &amp; QR</span>
          </button>
        </div>

        {tab === 'search' ? (
          <div className="space-y-4">
            <form onSubmit={handleSearch} className="flex gap-2">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={queryText}
                  onChange={(e) => setQueryText(e.target.value)}
                  placeholder="Exact username or User ID"
                  className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-[#07080F] border border-slate-800 focus:border-cyan-400 focus:outline-none text-sm text-slate-100 placeholder:text-slate-500"
                />
              </div>
              <button
                type="submit"
                disabled={searching || !queryText.trim()}
                className="px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-sm font-medium disabled:opacity-50 cursor-pointer shrink-0"
              >
                {searching ? 'Searching...' : 'Search'}
              </button>
            </form>

            {feedback && (
              <div
                className={`rounded-xl px-4 py-3 text-xs border ${
                  feedback.type === 'error'
                    ? 'bg-rose-950/50 border-rose-500/40 text-rose-200'
                    : 'bg-cyan-950/40 border-cyan-500/40 text-cyan-200'
                }`}
              >
                {feedback.text}
              </div>
            )}

            {searchPerformed && !foundUser && (
              <div className="rounded-xl bg-[#090C17] border border-slate-800 p-5 text-center space-y-1">
                <p className="text-sm font-medium text-slate-200">No registered user found</p>
                <p className="text-xs text-slate-400">
                  Check that the exact @username or User ID matches a registered CIRCLE CHAT
                  account.
                </p>
              </div>
            )}

            {foundUser && (
              <div className="rounded-xl bg-[#090C17] border border-slate-800 p-4 space-y-4">
                <div className="flex items-center gap-3.5">
                  <Avatar
                    src={foundUser.avatarUrl}
                    name={foundUser.name}
                    size="md"
                    isOnline={foundUser.isOnline}
                    showPresence
                  />
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-semibold text-white truncate">{foundUser.name}</p>
                    <p className="text-xs font-mono text-cyan-400 truncate">
                      @{foundUser.username}
                    </p>
                    <p className="text-[11px] font-mono text-slate-500 truncate mt-0.5">
                      ID: {foundUser.uid}
                    </p>
                  </div>
                </div>

                {foundUser.bio && (
                  <p className="text-xs text-slate-400 leading-relaxed">{foundUser.bio}</p>
                )}

                <div className="pt-1">
                  {isSelf ? (
                    <span className="inline-block text-xs text-slate-400">
                      This is your own account.
                    </span>
                  ) : isAlreadyFriend ? (
                    <span className="inline-block text-xs text-cyan-400 font-medium">
                      Already in your friends list
                    </span>
                  ) : isOutgoingPending ? (
                    <span className="inline-block text-xs text-slate-300 font-medium">
                      Friend request already sent (pending)
                    </span>
                  ) : isIncomingPending ? (
                    <span className="inline-block text-xs text-cyan-300 font-medium">
                      This user already sent you a request — accept it in Pending Requests.
                    </span>
                  ) : (
                    <button
                      type="button"
                      disabled={sending}
                      onClick={handleSendRequest}
                      className="w-full py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-sm font-medium inline-flex items-center justify-center gap-2 disabled:opacity-60 cursor-pointer"
                    >
                      <UserPlus className="w-4 h-4" />
                      <span>{sending ? 'Sending...' : 'Send Friend Request'}</span>
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>
        ) : (
          <div className="space-y-4 text-center">
            <div className="inline-block p-4 rounded-2xl bg-white">
              <QRCodeSVG value={currentUser.uid} size={156} />
            </div>
            <p className="text-xs text-slate-400">
              Share your username or User ID so friends can find and add you.
            </p>

            <div className="space-y-2 text-left">
              <div className="flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl bg-[#07080F] border border-slate-800">
                <div className="min-w-0">
                  <p className="text-[11px] text-slate-500">Username</p>
                  <p className="text-xs font-mono text-cyan-300 truncate">@{currentUser.username}</p>
                </div>
                <button
                  type="button"
                  onClick={() => handleCopy(currentUser.username, 'username')}
                  className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs text-slate-200 inline-flex items-center gap-1 cursor-pointer"
                >
                  {copiedField === 'username' ? (
                    <Check className="w-3.5 h-3.5 text-cyan-400" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                  <span>{copiedField === 'username' ? 'Copied' : 'Copy'}</span>
                </button>
              </div>

              <div className="flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl bg-[#07080F] border border-slate-800">
                <div className="min-w-0">
                  <p className="text-[11px] text-slate-500">Unique User ID</p>
                  <p className="text-xs font-mono text-slate-200 truncate">{currentUser.uid}</p>
                </div>
                <button
                  type="button"
                  onClick={() => handleCopy(currentUser.uid, 'id')}
                  className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs text-slate-200 inline-flex items-center gap-1 cursor-pointer"
                >
                  {copiedField === 'id' ? (
                    <Check className="w-3.5 h-3.5 text-cyan-400" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                  <span>{copiedField === 'id' ? 'Copied' : 'Copy'}</span>
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
};
