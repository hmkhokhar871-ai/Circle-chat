import React, { useMemo, useState } from 'react';
import { Check, Forward, Search, Users, X } from 'lucide-react';
import { forwardMessageToTargets } from '../../lib/firestoreService';
import { GroupDoc, PublicUser } from '../../types/chat';
import { Avatar } from '../common/Avatar';

interface ForwardMessagePayload {
  kind: 'text' | 'image' | 'video';
  text?: string;
  mediaUrl?: string;
}

interface ForwardMessageModalProps {
  open: boolean;
  onClose: () => void;
  currentUser: PublicUser;
  friends: PublicUser[];
  groups: GroupDoc[];
  payload: ForwardMessagePayload | null;
}

export const ForwardMessageModal: React.FC<ForwardMessageModalProps> = ({
  open,
  onClose,
  currentUser,
  friends,
  groups,
  payload,
}) => {
  const [query, setQuery] = useState('');
  const [selectedFriends, setSelectedFriends] = useState<string[]>([]);
  const [selectedGroups, setSelectedGroups] = useState<string[]>([]);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const filteredFriends = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return friends;
    return friends.filter(
      (f) => f.name.toLowerCase().includes(q) || f.username.toLowerCase().includes(q)
    );
  }, [friends, query]);

  const filteredGroups = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return groups;
    return groups.filter((g) => g.name.toLowerCase().includes(q));
  }, [groups, query]);

  if (!open || !payload) return null;

  const totalSelected = selectedFriends.length + selectedGroups.length;

  const handleClose = () => {
    if (sending) return;
    setSelectedFriends([]);
    setSelectedGroups([]);
    setQuery('');
    setError(null);
    onClose();
  };

  const handleForward = async () => {
    if (totalSelected === 0 || sending) return;
    setSending(true);
    setError(null);
    try {
      await forwardMessageToTargets({
        sender: currentUser,
        kind: payload.kind,
        text: payload.text,
        mediaUrl: payload.mediaUrl,
        targetFriendUids: selectedFriends,
        targetGroupIds: selectedGroups,
      });
      setSelectedFriends([]);
      setSelectedGroups([]);
      setQuery('');
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to forward message.');
    } finally {
      setSending(false);
    }
  };

  const previewLabel =
    payload.kind === 'image'
      ? payload.text || 'Photo attachment'
      : payload.kind === 'video'
        ? payload.text || 'Video attachment'
        : payload.text || '';

  return (
    <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4">
      <div className="w-full max-w-md max-h-[85vh] flex flex-col rounded-2xl bg-[#0D111E] border border-slate-800 shadow-2xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-800 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2">
            <Forward className="w-4 h-4 text-cyan-400" />
            <h2 className="font-display text-base font-semibold text-white">Forward Message</h2>
          </div>
          <button
            type="button"
            onClick={handleClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 border-b border-slate-800 space-y-3 shrink-0">
          <div className="px-3 py-2 rounded-xl bg-[#07080F] border border-slate-800 text-xs text-slate-300 truncate">
            {previewLabel}
          </div>

          <div className="relative">
            <Search className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search friends or groups"
              className="w-full pl-10 pr-4 py-2 rounded-xl bg-[#07080F] border border-slate-800 focus:border-cyan-400 focus:outline-none text-sm text-slate-100 placeholder:text-slate-500"
            />
          </div>
        </div>

        {error && (
          <div className="mx-4 mt-3 rounded-xl bg-rose-950/50 border border-rose-500/40 px-4 py-2.5 text-xs text-rose-200">
            {error}
          </div>
        )}

        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          {/* Friends */}
          <div className="space-y-1.5">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              Friends ({filteredFriends.length})
            </p>
            {filteredFriends.length === 0 ? (
              <p className="text-xs text-slate-500 py-2">No matching friends.</p>
            ) : (
              <div className="divide-y divide-slate-800/70 rounded-xl bg-[#07080F] border border-slate-800">
                {filteredFriends.map((friend) => {
                  const checked = selectedFriends.includes(friend.uid);
                  return (
                    <button
                      key={friend.uid}
                      type="button"
                      onClick={() =>
                        setSelectedFriends((prev) =>
                          checked ? prev.filter((id) => id !== friend.uid) : [...prev, friend.uid]
                        )
                      }
                      className="w-full px-3.5 py-2.5 flex items-center justify-between gap-3 text-left hover:bg-slate-800/30 cursor-pointer"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <Avatar src={friend.avatarUrl} name={friend.name} size="xs" />
                        <div className="min-w-0">
                          <p className="text-xs font-medium text-white truncate">{friend.name}</p>
                          <p className="text-[11px] font-mono text-slate-500 truncate">
                            @{friend.username}
                          </p>
                        </div>
                      </div>
                      <span
                        className={`w-5 h-5 rounded-md border flex items-center justify-center shrink-0 ${
                          checked
                            ? 'bg-blue-600 border-blue-500 text-white'
                            : 'border-slate-700 bg-transparent'
                        }`}
                      >
                        {checked && <Check className="w-3.5 h-3.5" />}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Groups */}
          <div className="space-y-1.5">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              Groups ({filteredGroups.length})
            </p>
            {filteredGroups.length === 0 ? (
              <p className="text-xs text-slate-500 py-2">No matching groups.</p>
            ) : (
              <div className="divide-y divide-slate-800/70 rounded-xl bg-[#07080F] border border-slate-800">
                {filteredGroups.map((group) => {
                  const checked = selectedGroups.includes(group.id);
                  return (
                    <button
                      key={group.id}
                      type="button"
                      onClick={() =>
                        setSelectedGroups((prev) =>
                          checked ? prev.filter((id) => id !== group.id) : [...prev, group.id]
                        )
                      }
                      className="w-full px-3.5 py-2.5 flex items-center justify-between gap-3 text-left hover:bg-slate-800/30 cursor-pointer"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <Avatar src={group.avatarUrl} name={group.name} size="xs" />
                        <div className="min-w-0">
                          <p className="text-xs font-medium text-white truncate">{group.name}</p>
                          <p className="text-[11px] text-slate-500 inline-flex items-center gap-1">
                            <Users className="w-3 h-3" />
                            <span>{group.memberUids.length} members</span>
                          </p>
                        </div>
                      </div>
                      <span
                        className={`w-5 h-5 rounded-md border flex items-center justify-center shrink-0 ${
                          checked
                            ? 'bg-blue-600 border-blue-500 text-white'
                            : 'border-slate-700 bg-transparent'
                        }`}
                      >
                        {checked && <Check className="w-3.5 h-3.5" />}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        <div className="px-5 py-3.5 border-t border-slate-800 bg-[#0A0C16] flex items-center justify-between gap-3 shrink-0">
          <span className="text-xs text-slate-400">
            {totalSelected} destination{totalSelected === 1 ? '' : 's'} selected
          </span>
          <button
            type="button"
            disabled={totalSelected === 0 || sending}
            onClick={handleForward}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white text-xs font-medium cursor-pointer"
          >
            <Forward className="w-3.5 h-3.5" />
            <span>{sending ? 'Forwarding...' : `Forward (${totalSelected})`}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
