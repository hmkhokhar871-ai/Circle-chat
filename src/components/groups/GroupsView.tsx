import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Archive,
  ArchiveRestore,
  ArrowLeft,
  Bell,
  BellOff,
  CheckCheck,
  Eye,
  Forward,
  Image as ImageIcon,
  Info,
  LogOut,
  Pin,
  PinOff,
  Plus,
  Reply,
  Search,
  Send,
  Shield,
  Smile,
  Trash2,
  UserMinus,
  UserPlus,
  Users,
  Video,
  X,
} from 'lucide-react';
import {
  addGroupMember,
  createGroup,
  deleteGroup,
  formatTimestamp,
  leaveGroup,
  markGroupRead,
  removeGroupMember,
  sendGroupMessage,
  subscribeToGroupMessages,
  toggleGroupAdmin,
  toggleGroupMessageReaction,
  updateChatPref,
  updateGroupDetails,
} from '../../lib/firestoreService';
import { uploadMediaFile } from '../../lib/storageService';
import {
  GroupDoc,
  GroupMessageDoc,
  MESSAGE_REACTIONS,
  MessageReplyPreview,
  PublicUser,
  ReactionEmoji,
  UserChatPrefDoc,
} from '../../types/chat';
import { Avatar } from '../common/Avatar';
import { EmojiPickerPopover } from '../chat/EmojiPickerPopover';

interface GroupsViewProps {
  currentUser: PublicUser;
  friends: PublicUser[];
  groups: GroupDoc[];
  userProfilesMap: Record<string, PublicUser>;
  chatPrefsMap: Record<string, UserChatPrefDoc>;
  readReceiptsEnabled: boolean;
  onMobileChatVisibilityChange?: (open: boolean) => void;
  onForwardMessage: (payload: {
    kind: 'text' | 'image' | 'video';
    text?: string;
    mediaUrl?: string;
  }) => void;
}

export const GroupsView: React.FC<GroupsViewProps> = ({
  currentUser,
  friends,
  groups,
  userProfilesMap,
  chatPrefsMap,
  readReceiptsEnabled,
  onMobileChatVisibilityChange,
  onForwardMessage,
}) => {
  const [selectedGroupId, setSelectedGroupId] = useState<string | null>(null);
  const [mobileGroupOpen, setMobileGroupOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [folderTab, setFolderTab] = useState<'active' | 'archived'>('active');
  const [messages, setMessages] = useState<GroupMessageDoc[]>([]);

  // Composer state
  const [draft, setDraft] = useState('');
  const [showEmoji, setShowEmoji] = useState(false);
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);
  const [replyingTo, setReplyingTo] = useState<MessageReplyPreview | null>(null);
  const [selectedMessageId, setSelectedMessageId] = useState<string | null>(null);
  const [activeReactionMsgId, setActiveReactionMsgId] = useState<string | null>(null);
  const [seenInfoMsg, setSeenInfoMsg] = useState<GroupMessageDoc | null>(null);
  const [highlightedId, setHighlightedId] = useState<string | null>(null);
  const imageInputRef = useRef<HTMLInputElement>(null);
  const videoInputRef = useRef<HTMLInputElement>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const messageRefs = useRef<Record<string, HTMLDivElement | null>>({});

  // Create Group Modal
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [newGroupName, setNewGroupName] = useState('');
  const [newGroupDesc, setNewGroupDesc] = useState('');
  const [newGroupAvatarFile, setNewGroupAvatarFile] = useState<File | null>(null);
  const [selectedFriendsForGroup, setSelectedFriendsForGroup] = useState<string[]>([]);
  const [creatingGroup, setCreatingGroup] = useState(false);
  const [createGroupError, setCreateGroupError] = useState<string | null>(null);

  // Group Info Modal
  const [showInfoModal, setShowInfoModal] = useState(false);
  const [editName, setEditName] = useState('');
  const [editDesc, setEditDesc] = useState('');
  const [editAvatarFile, setEditAvatarFile] = useState<File | null>(null);
  const [infoError, setInfoError] = useState<string | null>(null);
  const [savingInfo, setSavingInfo] = useState(false);
  const [confirmAction, setConfirmAction] = useState<'leave' | 'delete' | null>(null);

  const selectedGroup = useMemo(
    () => groups.find((g) => g.id === selectedGroupId) || null,
    [groups, selectedGroupId]
  );

  useEffect(() => {
    onMobileChatVisibilityChange?.(mobileGroupOpen);
  }, [mobileGroupOpen, onMobileChatVisibilityChange]);

  useEffect(() => {
    setReplyingTo(null);
    setSelectedMessageId(null);
    setActiveReactionMsgId(null);
    setSeenInfoMsg(null);
  }, [selectedGroupId]);

  useEffect(() => {
    if (selectedGroupId && !groups.some((g) => g.id === selectedGroupId)) {
      setSelectedGroupId(null);
      setMobileGroupOpen(false);
      setShowInfoModal(false);
    }
  }, [groups, selectedGroupId]);

  useEffect(() => {
    if (!selectedGroupId) {
      setMessages([]);
      return;
    }
    const unsub = subscribeToGroupMessages(selectedGroupId, currentUser.uid, (msgs) => {
      setMessages(msgs);
    });
    return () => unsub();
  }, [selectedGroupId, currentUser.uid]);

  // Mark group read when opened or new messages arrive (honoring read receipts privacy)
  useEffect(() => {
    if (!selectedGroup || !readReceiptsEnabled) return;
    const lastMsgMs = selectedGroup.lastMessageAt ? selectedGroup.lastMessageAt.toMillis() : 0;
    const lastReadMs = selectedGroup.readBy?.[currentUser.uid]
      ? selectedGroup.readBy[currentUser.uid].toMillis()
      : 0;
    if (lastMsgMs > lastReadMs) {
      void markGroupRead(selectedGroup.id, currentUser.uid).catch(() => {});
    }
  }, [selectedGroup?.id, selectedGroup?.lastMessageAt, currentUser.uid, readReceiptsEnabled]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, selectedGroupId]);

  const { activeGroups, archivedGroups } = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const active: GroupDoc[] = [];
    const archived: GroupDoc[] = [];

    groups.forEach((g) => {
      if (q && !g.name.toLowerCase().includes(q)) return;
      if (chatPrefsMap[g.id]?.isArchived) {
        archived.push(g);
      } else {
        active.push(g);
      }
    });

    const sortWithPinned = (arr: GroupDoc[]) =>
      [...arr].sort((a, b) => {
        const aPinned = chatPrefsMap[a.id]?.isPinned ? 1 : 0;
        const bPinned = chatPrefsMap[b.id]?.isPinned ? 1 : 0;
        if (aPinned !== bPinned) return bPinned - aPinned;
        const ta = a.updatedAt ? a.updatedAt.toMillis() : 0;
        const tb = b.updatedAt ? b.updatedAt.toMillis() : 0;
        return tb - ta;
      });

    return {
      activeGroups: sortWithPinned(active),
      archivedGroups: sortWithPinned(archived),
    };
  }, [groups, searchQuery, chatPrefsMap]);

  const displayedGroups = folderTab === 'archived' ? archivedGroups : activeGroups;

  const isUnread = (g: GroupDoc) => {
    if (!g.lastMessageAt) return false;
    const lastMsgMs = g.lastMessageAt.toMillis();
    const lastReadMs = g.readBy?.[currentUser.uid] ? g.readBy[currentUser.uid].toMillis() : 0;
    return lastMsgMs > lastReadMs;
  };

  const togglePref = (
    groupId: string,
    patch: Partial<Pick<UserChatPrefDoc, 'isPinned' | 'isArchived' | 'isMuted'>>,
    e?: React.MouseEvent
  ) => {
    e?.stopPropagation();
    void updateChatPref({
      uid: currentUser.uid,
      targetId: groupId,
      targetType: 'group',
      currentPref: chatPrefsMap[groupId],
      patch,
    });
  };

  const handleOpenGroup = (groupId: string) => {
    setSelectedGroupId(groupId);
    setMobileGroupOpen(true);
    setSendError(null);
  };

  const handleCreateGroup = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreateGroupError(null);
    if (!newGroupName.trim()) {
      setCreateGroupError('Enter a group name.');
      return;
    }
    setCreatingGroup(true);
    try {
      let avatarUrl = '';
      if (newGroupAvatarFile) {
        const uploaded = await uploadMediaFile(
          newGroupAvatarFile,
          `groups/${currentUser.uid}`,
          'image'
        );
        avatarUrl = uploaded.url;
      }
      const groupId = await createGroup({
        creatorUid: currentUser.uid,
        name: newGroupName,
        description: newGroupDesc,
        avatarUrl,
        memberUids: selectedFriendsForGroup,
      });
      setNewGroupName('');
      setNewGroupDesc('');
      setNewGroupAvatarFile(null);
      setSelectedFriendsForGroup([]);
      setShowCreateModal(false);
      setFolderTab('active');
      handleOpenGroup(groupId);
    } catch (err) {
      setCreateGroupError(err instanceof Error ? err.message : 'Unable to create group.');
    } finally {
      setCreatingGroup(false);
    }
  };

  const handleSendText = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedGroup || !draft.trim() || sending) return;
    const text = draft;
    const currentReply = replyingTo || undefined;
    setDraft('');
    setReplyingTo(null);
    setShowEmoji(false);
    setSending(true);
    setSendError(null);
    try {
      await sendGroupMessage({
        groupId: selectedGroup.id,
        senderId: currentUser.uid,
        senderName: currentUser.name,
        senderAvatarUrl: currentUser.avatarUrl,
        kind: 'text',
        text,
        replyTo: currentReply,
      });
    } catch (err) {
      setDraft(text);
      setReplyingTo(currentReply || null);
      setSendError(err instanceof Error ? err.message : 'Unable to send message.');
    } finally {
      setSending(false);
    }
  };

  const handleUploadMediaMessage = async (
    e: React.ChangeEvent<HTMLInputElement>,
    kind: 'image' | 'video'
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !selectedGroup) return;

    const currentReply = replyingTo || undefined;
    setSending(true);
    setSendError(null);
    setReplyingTo(null);
    try {
      const uploaded = await uploadMediaFile(file, `groups/${selectedGroup.id}`, kind);
      await sendGroupMessage({
        groupId: selectedGroup.id,
        senderId: currentUser.uid,
        senderName: currentUser.name,
        senderAvatarUrl: currentUser.avatarUrl,
        kind,
        mediaUrl: uploaded.url,
        replyTo: currentReply,
      });
    } catch (err) {
      setSendError(err instanceof Error ? err.message : `Unable to upload ${kind}.`);
    } finally {
      setSending(false);
    }
  };

  const handleReact = async (msg: GroupMessageDoc, emoji: ReactionEmoji) => {
    if (!selectedGroup) return;
    setActiveReactionMsgId(null);
    try {
      await toggleGroupMessageReaction({
        groupId: selectedGroup.id,
        messageId: msg.id,
        uid: currentUser.uid,
        currentReactions: msg.reactions,
        emoji,
      });
    } catch {
      // Handled via ErrorBoundary/console
    }
  };

  const groupReactions = (reactions?: Record<string, string>) => {
    const counts: Record<string, { count: number; byMe: boolean }> = {};
    if (!reactions) return [];
    Object.entries(reactions).forEach(([uid, emoji]) => {
      if (!counts[emoji]) counts[emoji] = { count: 0, byMe: false };
      counts[emoji].count += 1;
      if (uid === currentUser.uid) counts[emoji].byMe = true;
    });
    return Object.entries(counts);
  };

  const scrollToMessage = (messageId: string) => {
    const el = messageRefs.current[messageId];
    if (!el) return;
    el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    setHighlightedId(messageId);
    window.setTimeout(() => setHighlightedId(null), 1600);
  };

  const openInfoModal = () => {
    if (!selectedGroup) return;
    setEditName(selectedGroup.name);
    setEditDesc(selectedGroup.description || '');
    setEditAvatarFile(null);
    setInfoError(null);
    setConfirmAction(null);
    setShowInfoModal(true);
  };

  const handleSaveGroupDetails = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedGroup) return;
    setInfoError(null);
    setSavingInfo(true);
    try {
      let avatarUrl = selectedGroup.avatarUrl;
      if (editAvatarFile) {
        const uploaded = await uploadMediaFile(
          editAvatarFile,
          `groups/${selectedGroup.id}`,
          'image'
        );
        avatarUrl = uploaded.url;
      }
      await updateGroupDetails({
        groupId: selectedGroup.id,
        name: editName,
        description: editDesc,
        avatarUrl,
      });
      setEditAvatarFile(null);
    } catch (err) {
      setInfoError(err instanceof Error ? err.message : 'Unable to update group.');
    } finally {
      setSavingInfo(false);
    }
  };

  const isAdmin = selectedGroup ? selectedGroup.adminUids.includes(currentUser.uid) : false;
  const isCreator = selectedGroup ? selectedGroup.creatorUid === currentUser.uid : false;

  const friendsNotInGroup = useMemo(() => {
    if (!selectedGroup) return [];
    const memberSet = new Set(selectedGroup.memberUids);
    return friends.filter((f) => !memberSet.has(f.uid));
  }, [selectedGroup, friends]);

  const selectedPref = selectedGroup ? chatPrefsMap[selectedGroup.id] : undefined;
  const selectedPinned = Boolean(selectedPref?.isPinned);
  const selectedMuted = Boolean(selectedPref?.isMuted);
  const selectedArchived = Boolean(selectedPref?.isArchived);

  // Seen-by info calculation for a group message
  const getSeenInfoForMessage = (msg: GroupMessageDoc) => {
    if (!selectedGroup) return { seen: [], unseen: [] };
    const msgMs = msg.createdAt ? msg.createdAt.toMillis() : 0;
    const seen: Array<{ uid: string; name: string; avatarUrl?: string; seenAt: GroupDoc['lastMessageAt'] }> = [];
    const unseen: Array<{ uid: string; name: string; avatarUrl?: string }> = [];

    selectedGroup.memberUids.forEach((uid) => {
      if (uid === msg.senderId) return;
      const member = userProfilesMap[uid];
      const name = member?.name || uid;
      const readTs = selectedGroup.readBy?.[uid];
      if (readTs && msgMs > 0 && readTs.toMillis() >= msgMs) {
        seen.push({ uid, name, avatarUrl: member?.avatarUrl, seenAt: readTs });
      } else {
        unseen.push({ uid, name, avatarUrl: member?.avatarUrl });
      }
    });
    return { seen, unseen };
  };

  return (
    <div className="h-full flex">
      {/* Left Groups List Pane */}
      <div
        className={`${
          mobileGroupOpen ? 'hidden md:flex' : 'flex'
        } w-full md:w-80 lg:w-96 shrink-0 flex-col bg-[#090B14] border-r border-slate-800 h-full`}
      >
        <div className="p-4 border-b border-slate-800 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h1 className="font-display text-lg font-semibold text-white">Groups</h1>
            <button
              type="button"
              onClick={() => {
                setCreateGroupError(null);
                setShowCreateModal(true);
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-medium cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>New Group</span>
            </button>
          </div>

          <div className="relative">
            <Search className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search groups"
              className="w-full pl-10 pr-4 py-2 rounded-xl bg-[#101423] border border-slate-800 focus:border-cyan-400 focus:outline-none text-sm text-slate-100 placeholder:text-slate-500"
            />
          </div>

          {(archivedGroups.length > 0 || folderTab === 'archived') && (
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
                Groups ({activeGroups.length})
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
                Archived ({archivedGroups.length})
              </button>
            </div>
          )}
        </div>

        <div className="flex-1 overflow-y-auto divide-y divide-slate-800/70">
          {displayedGroups.length === 0 ? (
            <div className="p-8 text-center space-y-3">
              <p className="text-sm font-medium text-slate-200">
                {folderTab === 'archived'
                  ? 'No archived groups'
                  : groups.length === 0
                    ? 'No groups yet'
                    : 'No matching groups'}
              </p>
              <p className="text-xs text-slate-400 leading-relaxed">
                {folderTab === 'archived'
                  ? 'Archived groups stay out of your main list until unarchived.'
                  : groups.length === 0
                    ? 'Create a private group chat and add friends from your friends list.'
                    : 'Try another group name.'}
              </p>
              {groups.length === 0 && folderTab === 'active' && (
                <button
                  type="button"
                  onClick={() => setShowCreateModal(true)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-medium cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Create Group</span>
                </button>
              )}
            </div>
          ) : (
            displayedGroups.map((group) => {
              const selected = group.id === selectedGroupId;
              const unread = !selected && isUnread(group);
              const pref = chatPrefsMap[group.id];
              const isPinned = Boolean(pref?.isPinned);
              const isMuted = Boolean(pref?.isMuted);
              const isArchived = Boolean(pref?.isArchived);

              return (
                <div
                  key={group.id}
                  onClick={() => handleOpenGroup(group.id)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') handleOpenGroup(group.id);
                  }}
                  className={`group w-full px-4 py-3.5 flex items-center gap-3 text-left transition-colors cursor-pointer ${
                    selected ? 'bg-blue-600/15' : 'hover:bg-slate-800/35'
                  }`}
                >
                  <Avatar src={group.avatarUrl} name={group.name} size="md" />
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <p className="text-sm font-semibold text-white truncate">{group.name}</p>
                        {isPinned && <Pin className="w-3 h-3 text-cyan-400 shrink-0" />}
                        {isMuted && <BellOff className="w-3 h-3 text-slate-500 shrink-0" />}
                      </div>
                      <span className="font-mono text-[11px] text-slate-500 shrink-0">
                        {group.lastMessageAt ? formatTimestamp(group.lastMessageAt) : ''}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2 mt-0.5">
                      <p className="text-xs text-slate-400 truncate">
                        {group.lastMessageText
                          ? `${group.lastMessageSenderName || 'Member'}: ${group.lastMessageText}`
                          : `${group.memberUids.length} member${group.memberUids.length === 1 ? '' : 's'}`}
                      </p>
                      <div className="flex items-center gap-1 shrink-0">
                        {unread && (
                          <span
                            className={`w-2.5 h-2.5 rounded-full ${
                              isMuted ? 'bg-slate-500' : 'bg-cyan-400'
                            }`}
                          />
                        )}
                        <div className="hidden group-hover:flex items-center gap-0.5">
                          <button
                            type="button"
                            title={isPinned ? 'Unpin group' : 'Pin group'}
                            onClick={(e) => togglePref(group.id, { isPinned: !isPinned }, e)}
                            className="p-1 rounded hover:bg-slate-700 text-slate-400 hover:text-cyan-300 cursor-pointer"
                          >
                            {isPinned ? <PinOff className="w-3 h-3" /> : <Pin className="w-3 h-3" />}
                          </button>
                          <button
                            type="button"
                            title={isMuted ? 'Unmute group' : 'Mute group'}
                            onClick={(e) => togglePref(group.id, { isMuted: !isMuted }, e)}
                            className="p-1 rounded hover:bg-slate-700 text-slate-400 hover:text-slate-100 cursor-pointer"
                          >
                            {isMuted ? (
                              <Bell className="w-3 h-3" />
                            ) : (
                              <BellOff className="w-3 h-3" />
                            )}
                          </button>
                          <button
                            type="button"
                            title={isArchived ? 'Unarchive group' : 'Archive group'}
                            onClick={(e) => togglePref(group.id, { isArchived: !isArchived }, e)}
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

      {/* Right Active Group Window */}
      <div
        className={`${
          mobileGroupOpen ? 'flex' : 'hidden md:flex'
        } flex-1 min-w-0 flex-col bg-[#07080F] h-full`}
      >
        {!selectedGroup ? (
          <div className="flex-1 flex flex-col items-center justify-center p-8 text-center">
            <div className="w-14 h-14 rounded-2xl bg-[#101423] border border-slate-800 flex items-center justify-center mb-4">
              <Users className="w-6 h-6 text-cyan-400" />
            </div>
            <h2 className="font-display text-lg font-semibold text-white">Select a group</h2>
            <p className="mt-1.5 text-sm text-slate-400 max-w-sm">
              Choose a group on the left or create a new private group with your friends.
            </p>
          </div>
        ) : (
          <>
            {/* Group Header */}
            <header className="h-16 px-4 sm:px-6 border-b border-slate-800 bg-[#0A0C16] flex items-center justify-between gap-3 shrink-0">
              <div className="flex items-center gap-3 min-w-0">
                <button
                  type="button"
                  onClick={() => setMobileGroupOpen(false)}
                  className="md:hidden p-2 -ml-2 rounded-lg text-slate-300 hover:bg-slate-800 cursor-pointer"
                  aria-label="Back to groups"
                >
                  <ArrowLeft className="w-5 h-5" />
                </button>
                <Avatar src={selectedGroup.avatarUrl} name={selectedGroup.name} size="sm" />
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <h2 className="text-sm font-semibold text-white truncate">
                      {selectedGroup.name}
                    </h2>
                    {selectedMuted && <BellOff className="w-3.5 h-3.5 text-slate-400 shrink-0" />}
                  </div>
                  <p className="text-xs text-slate-400 truncate">
                    {selectedGroup.memberUids.length} member
                    {selectedGroup.memberUids.length === 1 ? '' : 's'}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => togglePref(selectedGroup.id, { isPinned: !selectedPinned })}
                  title={selectedPinned ? 'Unpin group' : 'Pin group'}
                  className={`p-2 rounded-lg cursor-pointer ${
                    selectedPinned
                      ? 'bg-cyan-500/15 text-cyan-300'
                      : 'text-slate-400 hover:text-white hover:bg-slate-800'
                  }`}
                >
                  {selectedPinned ? <PinOff className="w-4 h-4" /> : <Pin className="w-4 h-4" />}
                </button>
                <button
                  type="button"
                  onClick={() => togglePref(selectedGroup.id, { isMuted: !selectedMuted })}
                  title={selectedMuted ? 'Unmute notifications' : 'Mute notifications'}
                  className={`p-2 rounded-lg cursor-pointer ${
                    selectedMuted
                      ? 'bg-slate-800 text-amber-300'
                      : 'text-slate-400 hover:text-white hover:bg-slate-800'
                  }`}
                >
                  {selectedMuted ? <Bell className="w-4 h-4" /> : <BellOff className="w-4 h-4" />}
                </button>
                <button
                  type="button"
                  onClick={() => togglePref(selectedGroup.id, { isArchived: !selectedArchived })}
                  title={selectedArchived ? 'Unarchive group' : 'Archive group'}
                  className={`p-2 rounded-lg cursor-pointer ${
                    selectedArchived
                      ? 'bg-slate-800 text-cyan-300'
                      : 'text-slate-400 hover:text-white hover:bg-slate-800'
                  }`}
                >
                  {selectedArchived ? (
                    <ArchiveRestore className="w-4 h-4" />
                  ) : (
                    <Archive className="w-4 h-4" />
                  )}
                </button>
                <button
                  type="button"
                  onClick={openInfoModal}
                  className="ml-1 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#101423] border border-slate-800 hover:border-slate-700 text-xs text-slate-200 cursor-pointer"
                >
                  <Info className="w-3.5 h-3.5 text-cyan-400" />
                  <span className="hidden sm:inline">Info</span>
                </button>
              </div>
            </header>

            {/* Messages */}
            <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-5 space-y-4">
              {messages.length === 0 ? (
                <div className="h-full flex flex-col items-center justify-center text-center py-12">
                  <p className="text-sm text-slate-300 font-medium">
                    Welcome to {selectedGroup.name}
                  </p>
                  <p className="text-xs text-slate-500 mt-1">
                    Send a message, photo, or video to start the group conversation.
                  </p>
                </div>
              ) : (
                messages.map((msg) => {
                  const isOwn = msg.senderId === currentUser.uid;
                  const senderProfile = userProfilesMap[msg.senderId];
                  const senderName = senderProfile?.name || msg.senderName;
                  const senderAvatar = senderProfile?.avatarUrl || msg.senderAvatarUrl;
                  const groupedReactions = groupReactions(msg.reactions);
                  const showPicker = activeReactionMsgId === msg.id;
                  const seenCount = readReceiptsEnabled ? getSeenInfoForMessage(msg).seen.length : 0;

                  return (
                    <div
                      key={msg.id}
                      ref={(el) => {
                        messageRefs.current[msg.id] = el;
                      }}
                      className={`group flex items-end gap-2.5 rounded-xl transition-colors ${
                        highlightedId === msg.id ? 'bg-cyan-500/10 p-1 -m-1' : ''
                      } ${isOwn ? 'justify-end' : 'justify-start'}`}
                    >
                      {!isOwn && <Avatar src={senderAvatar} name={senderName} size="xs" />}

                      <div
                        className={`max-w-[78%] sm:max-w-[65%] flex flex-col ${
                          isOwn ? 'items-end' : 'items-start'
                        }`}
                      >
                        {/* Quick Action Bar */}
                        <div
                          className={`${
                            selectedMessageId === msg.id || showPicker
                              ? 'flex'
                              : 'hidden group-hover:flex'
                          } items-center gap-0.5 mb-1 ${
                            isOwn ? 'justify-end' : 'justify-start'
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() =>
                              setActiveReactionMsgId(showPicker ? null : msg.id)
                            }
                            title="React"
                            className="p-1 rounded-md bg-[#0D111E] border border-slate-800 text-slate-400 hover:text-cyan-300 cursor-pointer"
                          >
                            <Smile className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setReplyingTo({
                                messageId: msg.id,
                                senderId: msg.senderId,
                                senderName,
                                previewText:
                                  msg.text ||
                                  (msg.kind === 'image' ? 'Photo' : 'Video'),
                                kind: msg.kind,
                              })
                            }
                            title="Reply"
                            className="p-1 rounded-md bg-[#0D111E] border border-slate-800 text-slate-400 hover:text-cyan-300 cursor-pointer"
                          >
                            <Reply className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              onForwardMessage({
                                kind: msg.kind,
                                text: msg.text,
                                mediaUrl: msg.mediaUrl,
                              })
                            }
                            title="Forward"
                            className="p-1 rounded-md bg-[#0D111E] border border-slate-800 text-slate-400 hover:text-cyan-300 cursor-pointer"
                          >
                            <Forward className="w-3.5 h-3.5" />
                          </button>
                          {isOwn && (
                            <button
                              type="button"
                              onClick={() => setSeenInfoMsg(msg)}
                              title="Who saw this message"
                              className="p-1 rounded-md bg-[#0D111E] border border-slate-800 text-slate-400 hover:text-cyan-300 cursor-pointer"
                            >
                              <Eye className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>

                        {showPicker && (
                          <div className="mb-1.5 inline-flex items-center gap-1 px-2 py-1 rounded-xl bg-[#0D111E] border border-slate-700 shadow-lg">
                            {MESSAGE_REACTIONS.map((emoji) => (
                              <button
                                key={emoji}
                                type="button"
                                onClick={() => void handleReact(msg, emoji)}
                                className={`text-base px-1.5 py-0.5 rounded-lg hover:bg-slate-800 cursor-pointer ${
                                  msg.reactions?.[currentUser.uid] === emoji ? 'bg-blue-600/30' : ''
                                }`}
                              >
                                {emoji}
                              </button>
                            ))}
                          </div>
                        )}

                        <div
                          onClick={() =>
                            setSelectedMessageId((prev) => (prev === msg.id ? null : msg.id))
                          }
                          className={`rounded-2xl px-3.5 py-2.5 ${
                            isOwn
                              ? 'bg-blue-600 text-white rounded-br-md'
                              : 'bg-[#111629] border border-slate-800 text-slate-100 rounded-bl-md'
                          }`}
                        >
                          {!isOwn && (
                            <p className="text-[11px] font-semibold text-cyan-300 mb-1">
                              {senderName}
                            </p>
                          )}

                          {msg.forwarded && (
                            <p
                              className={`text-[10px] inline-flex items-center gap-1 mb-1 ${
                                isOwn ? 'text-blue-100/80' : 'text-slate-400'
                              }`}
                            >
                              <Forward className="w-3 h-3" />
                              <span>Forwarded</span>
                            </p>
                          )}

                          {msg.replyTo && (
                            <button
                              type="button"
                              onClick={() => scrollToMessage(msg.replyTo!.messageId)}
                              className={`w-full text-left mb-2 pl-2.5 pr-2 py-1.5 rounded-lg border-l-2 border-cyan-300 text-xs cursor-pointer ${
                                isOwn ? 'bg-blue-700/60 text-blue-50' : 'bg-[#090C18] text-slate-300'
                              }`}
                            >
                              <p className="font-semibold text-[11px] text-cyan-300 truncate">
                                {msg.replyTo.senderName}
                              </p>
                              <p className="truncate opacity-90">{msg.replyTo.previewText}</p>
                            </button>
                          )}

                          {msg.kind === 'image' && msg.mediaUrl && (
                            <img
                              src={msg.mediaUrl}
                              alt="Shared in group"
                              className="rounded-xl max-h-64 w-auto object-cover mb-1.5"
                            />
                          )}

                          {msg.kind === 'video' && msg.mediaUrl && (
                            <video
                              src={msg.mediaUrl}
                              controls
                              className="rounded-xl max-h-64 w-full mb-1.5 bg-black"
                            />
                          )}

                          {msg.text && (
                            <p className="text-sm leading-relaxed whitespace-pre-wrap break-words">
                              {msg.text}
                            </p>
                          )}

                          <div
                            className={`mt-1 flex items-center justify-end gap-1.5 text-[10px] font-mono ${
                              isOwn ? 'text-blue-100/80' : 'text-slate-500'
                            }`}
                          >
                            <span>{formatTimestamp(msg.createdAt)}</span>
                            {isOwn && (
                              <button
                                type="button"
                                onClick={() => setSeenInfoMsg(msg)}
                                title={
                                  readReceiptsEnabled
                                    ? `Seen by ${seenCount} — click for details`
                                    : 'Read receipts off'
                                }
                                className="inline-flex items-center gap-0.5 cursor-pointer"
                              >
                                <CheckCheck
                                  className={`w-3.5 h-3.5 ${
                                    seenCount > 0 ? 'text-cyan-200' : 'opacity-70'
                                  }`}
                                />
                                {seenCount > 0 && <span>{seenCount}</span>}
                              </button>
                            )}
                          </div>
                        </div>

                        {groupedReactions.length > 0 && (
                          <div
                            className={`mt-1 flex flex-wrap gap-1 ${
                              isOwn ? 'justify-end' : 'justify-start'
                            }`}
                          >
                            {groupedReactions.map(([emoji, info]) => (
                              <button
                                key={emoji}
                                type="button"
                                onClick={() => void handleReact(msg, emoji as ReactionEmoji)}
                                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs border cursor-pointer ${
                                  info.byMe
                                    ? 'bg-blue-600/25 border-blue-500/50 text-cyan-200'
                                    : 'bg-[#0D111E] border-slate-800 text-slate-300'
                                }`}
                              >
                                <span>{emoji}</span>
                                <span className="font-mono text-[10px]">{info.count}</span>
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
              <div ref={messagesEndRef} />
            </div>

            {sendError && (
              <div className="mx-4 mb-2 px-3.5 py-2 rounded-xl bg-rose-950/60 border border-rose-500/40 text-xs text-rose-200 flex items-center justify-between">
                <span>{sendError}</span>
                <button
                  type="button"
                  onClick={() => setSendError(null)}
                  className="text-rose-300 hover:text-white cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            {/* Composer */}
            <div className="border-t border-slate-800 bg-[#0A0C16] p-3 sm:p-4 space-y-2">
              {replyingTo && (
                <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-[#101423] border-l-2 border-cyan-400">
                  <div className="min-w-0">
                    <p className="text-[11px] font-semibold text-cyan-300 truncate">
                      Replying to {replyingTo.senderName}
                    </p>
                    <p className="text-xs text-slate-400 truncate">{replyingTo.previewText}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setReplyingTo(null)}
                    className="p-1 rounded-lg text-slate-400 hover:text-white cursor-pointer"
                    aria-label="Cancel reply"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              )}

              <form onSubmit={handleSendText} className="relative flex items-center gap-2">
                {showEmoji && (
                  <EmojiPickerPopover
                    onSelect={(emoji) => setDraft((prev) => `${prev}${emoji}`)}
                    onClose={() => setShowEmoji(false)}
                  />
                )}

                <input
                  ref={imageInputRef}
                  type="file"
                  accept="image/*"
                  onChange={(e) => void handleUploadMediaMessage(e, 'image')}
                  className="hidden"
                />
                <input
                  ref={videoInputRef}
                  type="file"
                  accept="video/*"
                  onChange={(e) => void handleUploadMediaMessage(e, 'video')}
                  className="hidden"
                />

                <button
                  type="button"
                  onClick={() => imageInputRef.current?.click()}
                  disabled={sending}
                  title="Send photo"
                  aria-label="Send photo"
                  className="p-2.5 rounded-xl text-slate-400 hover:text-slate-100 hover:bg-slate-800 cursor-pointer"
                >
                  <ImageIcon className="w-5 h-5" />
                </button>

                <button
                  type="button"
                  onClick={() => videoInputRef.current?.click()}
                  disabled={sending}
                  title="Send video"
                  aria-label="Send video"
                  className="p-2.5 rounded-xl text-slate-400 hover:text-slate-100 hover:bg-slate-800 cursor-pointer"
                >
                  <Video className="w-5 h-5" />
                </button>

                <button
                  type="button"
                  onClick={() => setShowEmoji((v) => !v)}
                  aria-label="Insert emoji"
                  className="p-2.5 rounded-xl text-slate-400 hover:text-slate-100 hover:bg-slate-800 cursor-pointer"
                >
                  <Smile className="w-5 h-5" />
                </button>

                <input
                  type="text"
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  placeholder={`Message ${selectedGroup.name}...`}
                  maxLength={2000}
                  className="flex-1 min-w-0 px-4 py-2.5 rounded-xl bg-[#101423] border border-slate-800 focus:border-cyan-400 focus:outline-none text-sm text-slate-100 placeholder:text-slate-500"
                />

                <button
                  type="submit"
                  disabled={!draft.trim() || sending}
                  className="inline-flex items-center justify-center px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white text-sm font-medium cursor-pointer"
                  aria-label="Send group message"
                >
                  <Send className="w-4 h-4" />
                </button>
              </form>
            </div>
          </>
        )}
      </div>

      {/* Group Message "Who Has Seen My Message" Modal */}
      {seenInfoMsg && selectedGroup && (
        <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4">
          <div className="w-full max-w-md max-h-[82vh] flex flex-col rounded-2xl bg-[#0D111E] border border-slate-800 shadow-2xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-800 flex items-center justify-between shrink-0">
              <div className="flex items-center gap-2">
                <Eye className="w-4 h-4 text-cyan-400" />
                <h3 className="font-display text-sm font-semibold text-white">Message Seen By</h3>
              </div>
              <button
                type="button"
                onClick={() => setSeenInfoMsg(null)}
                className="p-1 rounded-lg text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-4">
              <div className="p-3 rounded-xl bg-[#07080F] border border-slate-800 text-xs text-slate-300">
                {seenInfoMsg.text || (seenInfoMsg.kind === 'image' ? 'Photo attachment' : 'Video attachment')}
              </div>

              {!readReceiptsEnabled ? (
                <p className="text-xs text-slate-400">
                  Read receipts are turned off in your Profile Privacy settings.
                </p>
              ) : (
                (() => {
                  const { seen, unseen } = getSeenInfoForMessage(seenInfoMsg);
                  return (
                    <div className="space-y-4">
                      <div className="space-y-2">
                        <p className="text-xs font-semibold text-cyan-300">
                          Read by ({seen.length})
                        </p>
                        <div className="rounded-xl bg-[#07080F] border border-slate-800 divide-y divide-slate-800">
                          {seen.length === 0 ? (
                            <p className="p-3 text-xs text-slate-500">Nobody has seen this yet.</p>
                          ) : (
                            seen.map((item) => (
                              <div
                                key={item.uid}
                                className="px-3.5 py-2.5 flex items-center justify-between gap-2"
                              >
                                <div className="flex items-center gap-2.5 min-w-0">
                                  <Avatar src={item.avatarUrl} name={item.name} size="xs" />
                                  <span className="text-xs text-white truncate">{item.name}</span>
                                </div>
                                <span className="text-[11px] font-mono text-slate-400">
                                  {formatTimestamp(item.seenAt)}
                                </span>
                              </div>
                            ))
                          )}
                        </div>
                      </div>

                      {unseen.length > 0 && (
                        <div className="space-y-2">
                          <p className="text-xs font-semibold text-slate-400">
                            Delivered / Not seen yet ({unseen.length})
                          </p>
                          <div className="rounded-xl bg-[#07080F] border border-slate-800 divide-y divide-slate-800">
                            {unseen.map((item) => (
                              <div
                                key={item.uid}
                                className="px-3.5 py-2.5 flex items-center gap-2.5"
                              >
                                <Avatar src={item.avatarUrl} name={item.name} size="xs" />
                                <span className="text-xs text-slate-400 truncate">{item.name}</span>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })()
              )}
            </div>
          </div>
        </div>
      )}

      {/* Create Group Modal */}
      {showCreateModal && (
        <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-2xl bg-[#0D111E] border border-slate-800 shadow-2xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-800 flex items-center justify-between">
              <h2 className="font-display text-base font-semibold text-white">Create Group</h2>
              <button
                type="button"
                onClick={() => setShowCreateModal(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleCreateGroup} className="p-5 space-y-4">
              {createGroupError && (
                <div className="rounded-xl bg-rose-950/50 border border-rose-500/40 px-4 py-3 text-xs text-rose-200">
                  {createGroupError}
                </div>
              )}

              <div>
                <label htmlFor="cg-name" className="block text-xs font-medium text-slate-300 mb-1.5">
                  Group Name
                </label>
                <input
                  id="cg-name"
                  type="text"
                  required
                  maxLength={60}
                  value={newGroupName}
                  onChange={(e) => setNewGroupName(e.target.value)}
                  placeholder="Weekend Crew"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#07080F] border border-slate-800 focus:border-cyan-400 focus:outline-none text-sm text-slate-100"
                />
              </div>

              <div>
                <label htmlFor="cg-desc" className="block text-xs font-medium text-slate-300 mb-1.5">
                  Description (Optional)
                </label>
                <textarea
                  id="cg-desc"
                  rows={2}
                  maxLength={240}
                  value={newGroupDesc}
                  onChange={(e) => setNewGroupDesc(e.target.value)}
                  placeholder="What is this group about?"
                  className="w-full px-3.5 py-2 rounded-xl bg-[#07080F] border border-slate-800 focus:border-cyan-400 focus:outline-none text-sm text-slate-100 resize-none"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">
                  Group Picture (Optional)
                </label>
                <input
                  type="file"
                  accept="image/*"
                  onChange={(e) => setNewGroupAvatarFile(e.target.files?.[0] || null)}
                  className="w-full text-xs text-slate-400 file:mr-3 file:px-3 file:py-1.5 file:rounded-lg file:border-0 file:bg-slate-800 file:text-slate-200 file:cursor-pointer"
                />
              </div>

              <div>
                <p className="text-xs font-medium text-slate-300 mb-1.5">
                  Add Friends ({selectedFriendsForGroup.length} selected)
                </p>
                <div className="max-h-40 overflow-y-auto divide-y divide-slate-800 rounded-xl bg-[#07080F] border border-slate-800">
                  {friends.length === 0 ? (
                    <p className="p-4 text-xs text-slate-500 text-center">
                      No friends yet. You can still create the group and add friends later.
                    </p>
                  ) : (
                    friends.map((friend) => {
                      const checked = selectedFriendsForGroup.includes(friend.uid);
                      return (
                        <label
                          key={friend.uid}
                          className="flex items-center justify-between gap-3 px-3.5 py-2.5 cursor-pointer hover:bg-slate-800/30"
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <Avatar src={friend.avatarUrl} name={friend.name} size="xs" />
                            <div className="min-w-0">
                              <p className="text-xs font-medium text-slate-200 truncate">
                                {friend.name}
                              </p>
                              <p className="text-[11px] font-mono text-slate-500 truncate">
                                @{friend.username}
                              </p>
                            </div>
                          </div>
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() =>
                              setSelectedFriendsForGroup((prev) =>
                                checked
                                  ? prev.filter((id) => id !== friend.uid)
                                  : [...prev, friend.uid]
                              )
                            }
                            className="w-4 h-4 accent-cyan-400"
                          />
                        </label>
                      );
                    })
                  )}
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowCreateModal(false)}
                  className="px-4 py-2 rounded-xl border border-slate-700 text-xs text-slate-300 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={creatingGroup}
                  className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-medium disabled:opacity-60 cursor-pointer"
                >
                  {creatingGroup ? 'Creating...' : 'Create Group'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Group Info & Member Management Modal */}
      {showInfoModal && selectedGroup && (
        <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4">
          <div className="w-full max-w-lg max-h-[88vh] flex flex-col rounded-2xl bg-[#0D111E] border border-slate-800 shadow-2xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-800 flex items-center justify-between shrink-0">
              <h2 className="font-display text-base font-semibold text-white">Group Info</h2>
              <button
                type="button"
                onClick={() => setShowInfoModal(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-6">
              {infoError && (
                <div className="rounded-xl bg-rose-950/50 border border-rose-500/40 px-4 py-3 text-xs text-rose-200">
                  {infoError}
                </div>
              )}

              {isAdmin ? (
                <form onSubmit={handleSaveGroupDetails} className="space-y-3">
                  <div className="flex items-center gap-3">
                    <Avatar src={selectedGroup.avatarUrl} name={selectedGroup.name} size="lg" />
                    <div className="flex-1 min-w-0">
                      <input
                        type="text"
                        required
                        maxLength={60}
                        value={editName}
                        onChange={(e) => setEditName(e.target.value)}
                        className="w-full px-3 py-2 rounded-xl bg-[#07080F] border border-slate-800 focus:border-cyan-400 focus:outline-none text-sm font-semibold text-white"
                      />
                    </div>
                  </div>
                  <textarea
                    rows={2}
                    maxLength={240}
                    value={editDesc}
                    onChange={(e) => setEditDesc(e.target.value)}
                    placeholder="Group description..."
                    className="w-full px-3 py-2 rounded-xl bg-[#07080F] border border-slate-800 focus:border-cyan-400 focus:outline-none text-xs text-slate-200 resize-none"
                  />
                  <div className="flex items-center justify-between gap-2">
                    <input
                      type="file"
                      accept="image/*"
                      onChange={(e) => setEditAvatarFile(e.target.files?.[0] || null)}
                      className="text-xs text-slate-400 file:mr-2 file:px-2.5 file:py-1 file:rounded-lg file:border-0 file:bg-slate-800 file:text-slate-200"
                    />
                    <button
                      type="submit"
                      disabled={savingInfo}
                      className="px-3.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-medium disabled:opacity-60 cursor-pointer shrink-0"
                    >
                      {savingInfo ? 'Saving...' : 'Save Changes'}
                    </button>
                  </div>
                </form>
              ) : (
                <div className="flex items-start gap-3">
                  <Avatar src={selectedGroup.avatarUrl} name={selectedGroup.name} size="lg" />
                  <div className="min-w-0">
                    <h3 className="text-base font-semibold text-white">{selectedGroup.name}</h3>
                    <p className="text-xs text-slate-400 mt-1">
                      {selectedGroup.description || 'No description'}
                    </p>
                  </div>
                </div>
              )}

              {isAdmin && friendsNotInGroup.length > 0 && (
                <div className="space-y-2">
                  <p className="text-xs font-semibold text-slate-300">Add Friends to Group</p>
                  <div className="flex flex-wrap gap-2">
                    {friendsNotInGroup.map((friend) => (
                      <button
                        key={friend.uid}
                        type="button"
                        onClick={() => void addGroupMember(selectedGroup, friend.uid)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#07080F] border border-slate-800 hover:border-cyan-400/60 text-xs text-slate-200 cursor-pointer"
                      >
                        <UserPlus className="w-3.5 h-3.5 text-cyan-400" />
                        <span>{friend.name}</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div className="space-y-2">
                <p className="text-xs font-semibold text-slate-300">
                  Members ({selectedGroup.memberUids.length})
                </p>
                <div className="divide-y divide-slate-800 rounded-xl bg-[#07080F] border border-slate-800">
                  {selectedGroup.memberUids.map((uid) => {
                    const member = uid === currentUser.uid ? currentUser : userProfilesMap[uid];
                    const memberIsCreator = uid === selectedGroup.creatorUid;
                    const memberIsAdmin = selectedGroup.adminUids.includes(uid);
                    return (
                      <div
                        key={uid}
                        className="px-3.5 py-2.5 flex items-center justify-between gap-2"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <Avatar
                            src={member?.avatarUrl}
                            name={member?.name || uid}
                            size="sm"
                          />
                          <div className="min-w-0">
                            <p className="text-xs font-semibold text-white truncate">
                              {member?.name || uid}
                              {uid === currentUser.uid ? ' (You)' : ''}
                            </p>
                            <p className="text-[11px] font-mono text-slate-400 truncate">
                              {member ? `@${member.username}` : ''}
                            </p>
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          {memberIsCreator ? (
                            <span className="text-[10px] font-medium px-2 py-0.5 rounded-md bg-purple-500/15 text-purple-300 border border-purple-500/30">
                              Creator
                            </span>
                          ) : memberIsAdmin ? (
                            <span className="text-[10px] font-medium px-2 py-0.5 rounded-md bg-cyan-500/15 text-cyan-300 border border-cyan-500/30">
                              Admin
                            </span>
                          ) : null}

                          {isAdmin && !memberIsCreator && uid !== currentUser.uid && (
                            <>
                              <button
                                type="button"
                                onClick={() => void toggleGroupAdmin(selectedGroup, uid)}
                                title={memberIsAdmin ? 'Remove admin' : 'Make admin'}
                                className="p-1.5 rounded-lg text-slate-400 hover:text-cyan-300 hover:bg-slate-800 cursor-pointer"
                              >
                                <Shield className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => void removeGroupMember(selectedGroup, uid)}
                                title="Remove member"
                                className="p-1.5 rounded-lg text-slate-400 hover:text-rose-300 hover:bg-slate-800 cursor-pointer"
                              >
                                <UserMinus className="w-3.5 h-3.5" />
                              </button>
                            </>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="pt-2 border-t border-slate-800">
                {isCreator ? (
                  confirmAction === 'delete' ? (
                    <div className="flex items-center justify-between gap-3 p-3 rounded-xl bg-rose-950/40 border border-rose-500/40">
                      <span className="text-xs text-rose-200">Delete this group permanently?</span>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setConfirmAction(null)}
                          className="px-2.5 py-1 rounded-lg text-xs text-slate-300 border border-slate-700 cursor-pointer"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            await deleteGroup(selectedGroup.id);
                            setShowInfoModal(false);
                          }}
                          className="px-2.5 py-1 rounded-lg text-xs bg-rose-600 text-white cursor-pointer"
                        >
                          Confirm Delete
                        </button>
                      </div>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmAction('delete')}
                      className="w-full py-2.5 rounded-xl bg-rose-950/40 border border-rose-500/40 hover:bg-rose-900/50 text-rose-200 text-xs font-medium inline-flex items-center justify-center gap-2 cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                      <span>Delete Group</span>
                    </button>
                  )
                ) : confirmAction === 'leave' ? (
                  <div className="flex items-center justify-between gap-3 p-3 rounded-xl bg-rose-950/40 border border-rose-500/40">
                    <span className="text-xs text-rose-200">Leave {selectedGroup.name}?</span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setConfirmAction(null)}
                        className="px-2.5 py-1 rounded-lg text-xs text-slate-300 border border-slate-700 cursor-pointer"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          await leaveGroup(selectedGroup, currentUser.uid);
                          setShowInfoModal(false);
                        }}
                        className="px-2.5 py-1 rounded-lg text-xs bg-rose-600 text-white cursor-pointer"
                      >
                        Leave
                      </button>
                    </div>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmAction('leave')}
                    className="w-full py-2.5 rounded-xl border border-rose-500/40 text-rose-200 hover:bg-rose-950/30 text-xs font-medium inline-flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <LogOut className="w-4 h-4" />
                    <span>Leave Group</span>
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
