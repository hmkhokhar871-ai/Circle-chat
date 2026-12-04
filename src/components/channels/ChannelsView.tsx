import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Bell,
  Image as ImageIcon,
  Lock,
  Plus,
  Radio,
  Search,
  Send,
  Trash2,
  Users,
  Video,
  X,
} from 'lucide-react';
import {
  createChannel,
  deleteChannel,
  deleteChannelPost,
  followChannel,
  formatTimestamp,
  markChannelRead,
  normalizeUsername,
  publishChannelPost,
  subscribeToChannelPosts,
  unfollowChannel,
} from '../../lib/firestoreService';
import { uploadMediaFile } from '../../lib/storageService';
import {
  ChannelDoc,
  ChannelPostDoc,
  FollowedChannelDoc,
  PublicUser,
} from '../../types/chat';
import { Avatar } from '../common/Avatar';

interface ChannelsViewProps {
  currentUser: PublicUser;
  channels: ChannelDoc[];
  followedMap: Record<string, FollowedChannelDoc>;
  onMobileChannelVisibilityChange?: (open: boolean) => void;
}

export const ChannelsView: React.FC<ChannelsViewProps> = ({
  currentUser,
  channels,
  followedMap,
  onMobileChannelVisibilityChange,
}) => {
  const [listTab, setListTab] = useState<'following' | 'discover'>('following');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedChannelId, setSelectedChannelId] = useState<string | null>(null);
  const [mobileChannelOpen, setMobileChannelOpen] = useState(false);
  const [posts, setPosts] = useState<ChannelPostDoc[]>([]);

  // Broadcast composer state (Admin only)
  const [draft, setDraft] = useState('');
  const [publishing, setPublishing] = useState(false);
  const [publishError, setPublishError] = useState<string | null>(null);
  const imageInputRef = useRef<HTMLInputElement>(null);
  const videoInputRef = useRef<HTMLInputElement>(null);
  const postsEndRef = useRef<HTMLDivElement>(null);

  // Create Channel Modal
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [channelName, setChannelName] = useState('');
  const [channelUsername, setChannelUsername] = useState('');
  const [channelDesc, setChannelDesc] = useState('');
  const [channelAvatarFile, setChannelAvatarFile] = useState<File | null>(null);
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);

  const [followBusyId, setFollowBusyId] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const selectedChannel = useMemo(
    () => channels.find((c) => c.id === selectedChannelId) || null,
    [channels, selectedChannelId]
  );

  useEffect(() => {
    onMobileChannelVisibilityChange?.(mobileChannelOpen);
  }, [mobileChannelOpen, onMobileChannelVisibilityChange]);

  useEffect(() => {
    if (selectedChannelId && !channels.some((c) => c.id === selectedChannelId)) {
      setSelectedChannelId(null);
      setMobileChannelOpen(false);
    }
  }, [channels, selectedChannelId]);

  useEffect(() => {
    if (!selectedChannelId) {
      setPosts([]);
      return;
    }
    const unsub = subscribeToChannelPosts(selectedChannelId, (list) => {
      setPosts(list);
    });
    return () => unsub();
  }, [selectedChannelId]);

  // Mark followed channel read when opened or receiving a new post
  useEffect(() => {
    if (!selectedChannel) return;
    const followed = followedMap[selectedChannel.id];
    if (!followed) return;
    const lastPostMs = selectedChannel.lastPostAt ? selectedChannel.lastPostAt.toMillis() : 0;
    const lastReadMs = followed.lastReadAt ? followed.lastReadAt.toMillis() : 0;
    if (lastPostMs > lastReadMs) {
      void markChannelRead(currentUser.uid, selectedChannel.id).catch(() => {});
    }
  }, [selectedChannel?.id, selectedChannel?.lastPostAt, followedMap, currentUser.uid]);

  useEffect(() => {
    postsEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [posts.length, selectedChannelId]);

  const hasUnreadPost = (channel: ChannelDoc) => {
    const followed = followedMap[channel.id];
    if (!followed || !channel.lastPostAt) return false;
    const lastPostMs = channel.lastPostAt.toMillis();
    const lastReadMs = followed.lastReadAt ? followed.lastReadAt.toMillis() : 0;
    return lastPostMs > lastReadMs;
  };

  const myAndFollowedChannels = useMemo(() => {
    return channels.filter(
      (c) => Boolean(followedMap[c.id]) || c.adminUids.includes(currentUser.uid)
    );
  }, [channels, followedMap, currentUser.uid]);

  const filteredChannels = useMemo(() => {
    const base = listTab === 'following' ? myAndFollowedChannels : channels;
    const q = searchQuery.trim().toLowerCase().replace(/^@/, '');
    if (!q) return base;
    return base.filter(
      (c) => c.name.toLowerCase().includes(q) || c.username.toLowerCase().includes(q)
    );
  }, [listTab, myAndFollowedChannels, channels, searchQuery]);

  const handleOpenChannel = (channelId: string) => {
    setSelectedChannelId(channelId);
    setMobileChannelOpen(true);
    setConfirmDelete(false);
    setPublishError(null);
  };

  const handleCreateChannel = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreateError(null);
    setCreating(true);
    try {
      let avatarUrl = '';
      if (channelAvatarFile) {
        const uploaded = await uploadMediaFile(
          channelAvatarFile,
          `channels/${currentUser.uid}`,
          'image'
        );
        avatarUrl = uploaded.url;
      }

      const id = await createChannel({
        ownerUid: currentUser.uid,
        name: channelName,
        username: channelUsername,
        description: channelDesc,
        avatarUrl,
      });

      // Automatically follow own newly created channel so notifications & list work seamlessly
      await followChannel(id, currentUser.uid).catch(() => {});

      setChannelName('');
      setChannelUsername('');
      setChannelDesc('');
      setChannelAvatarFile(null);
      setShowCreateModal(false);
      setListTab('following');
      handleOpenChannel(id);
    } catch (err) {
      setCreateError(err instanceof Error ? err.message : 'Unable to create channel.');
    } finally {
      setCreating(false);
    }
  };

  const handleToggleFollow = async (channel: ChannelDoc) => {
    setFollowBusyId(channel.id);
    try {
      if (followedMap[channel.id]) {
        await unfollowChannel(channel.id, currentUser.uid);
      } else {
        await followChannel(channel.id, currentUser.uid);
      }
    } finally {
      setFollowBusyId(null);
    }
  };

  const handlePublishText = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedChannel || !draft.trim() || publishing) return;
    const text = draft;
    setDraft('');
    setPublishing(true);
    setPublishError(null);
    try {
      await publishChannelPost({
        channelId: selectedChannel.id,
        authorId: currentUser.uid,
        authorName: currentUser.name,
        kind: 'text',
        text,
      });
    } catch (err) {
      setDraft(text);
      setPublishError(err instanceof Error ? err.message : 'Unable to publish update.');
    } finally {
      setPublishing(false);
    }
  };

  const handlePublishMedia = async (
    e: React.ChangeEvent<HTMLInputElement>,
    kind: 'image' | 'video'
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !selectedChannel) return;
    setPublishing(true);
    setPublishError(null);
    try {
      const uploaded = await uploadMediaFile(file, `channels/${selectedChannel.id}`, kind);
      await publishChannelPost({
        channelId: selectedChannel.id,
        authorId: currentUser.uid,
        authorName: currentUser.name,
        kind,
        mediaUrl: uploaded.url,
      });
    } catch (err) {
      setPublishError(err instanceof Error ? err.message : `Unable to upload ${kind}.`);
    } finally {
      setPublishing(false);
    }
  };

  const isAdmin = selectedChannel ? selectedChannel.adminUids.includes(currentUser.uid) : false;
  const isOwner = selectedChannel ? selectedChannel.ownerUid === currentUser.uid : false;
  const isFollowing = selectedChannel ? Boolean(followedMap[selectedChannel.id]) : false;

  return (
    <div className="h-full flex">
      {/* Left Channels Directory */}
      <div
        className={`${
          mobileChannelOpen ? 'hidden md:flex' : 'flex'
        } w-full md:w-80 lg:w-96 shrink-0 flex-col bg-[#090B14] border-r border-slate-800 h-full`}
      >
        <div className="p-4 border-b border-slate-800 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h1 className="font-display text-lg font-semibold text-white">Channels</h1>
            <button
              type="button"
              onClick={() => {
                setCreateError(null);
                setShowCreateModal(true);
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-medium cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Create</span>
            </button>
          </div>

          <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-[#101423] border border-slate-800">
            <button
              type="button"
              onClick={() => setListTab('following')}
              className={`py-1.5 rounded-lg text-xs font-medium cursor-pointer ${
                listTab === 'following' ? 'bg-blue-600 text-white' : 'text-slate-400 hover:text-white'
              }`}
            >
              Following ({myAndFollowedChannels.length})
            </button>
            <button
              type="button"
              onClick={() => setListTab('discover')}
              className={`py-1.5 rounded-lg text-xs font-medium cursor-pointer ${
                listTab === 'discover' ? 'bg-blue-600 text-white' : 'text-slate-400 hover:text-white'
              }`}
            >
              Discover ({channels.length})
            </button>
          </div>

          <div className="relative">
            <Search className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search name or @username"
              className="w-full pl-10 pr-4 py-2 rounded-xl bg-[#101423] border border-slate-800 focus:border-cyan-400 focus:outline-none text-sm text-slate-100 placeholder:text-slate-500"
            />
          </div>
        </div>

        <div className="flex-1 overflow-y-auto divide-y divide-slate-800/70">
          {filteredChannels.length === 0 ? (
            <div className="p-8 text-center space-y-3">
              <p className="text-sm font-medium text-slate-200">
                {listTab === 'following'
                  ? 'Not following any channels yet'
                  : 'No public channels found'}
              </p>
              <p className="text-xs text-slate-400 leading-relaxed">
                {listTab === 'following'
                  ? 'Switch to Discover to find public channels or create your own.'
                  : 'Create the first public channel to broadcast updates.'}
              </p>
              {listTab === 'following' && (
                <button
                  type="button"
                  onClick={() => setListTab('discover')}
                  className="px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-medium cursor-pointer"
                >
                  Browse Discover
                </button>
              )}
            </div>
          ) : (
            filteredChannels.map((channel) => {
              const selected = channel.id === selectedChannelId;
              const unread = !selected && hasUnreadPost(channel);
              const following = Boolean(followedMap[channel.id]);

              return (
                <div
                  key={channel.id}
                  onClick={() => handleOpenChannel(channel.id)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') handleOpenChannel(channel.id);
                  }}
                  className={`px-4 py-3.5 flex items-center gap-3 transition-colors cursor-pointer ${
                    selected ? 'bg-blue-600/15' : 'hover:bg-slate-800/35'
                  }`}
                >
                  <Avatar src={channel.avatarUrl} name={channel.name} size="md" />
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-sm font-semibold text-white truncate">{channel.name}</p>
                      {unread ? (
                        <span className="inline-flex items-center gap-1 text-[10px] font-semibold px-1.5 py-0.5 rounded bg-cyan-500/15 text-cyan-300 border border-cyan-500/30">
                          <Bell className="w-3 h-3" />
                          New
                        </span>
                      ) : (
                        <span className="font-mono text-[11px] text-slate-500 shrink-0">
                          {channel.followerCount}
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] font-mono text-cyan-400 truncate">
                      @{channel.username}
                    </p>
                    <p className="text-xs text-slate-400 truncate mt-0.5">
                      {channel.lastPostText || channel.description || 'Public broadcast channel'}
                    </p>
                  </div>

                  {listTab === 'discover' && (
                    <button
                      type="button"
                      disabled={followBusyId === channel.id}
                      onClick={(e) => {
                        e.stopPropagation();
                        void handleToggleFollow(channel);
                      }}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-medium shrink-0 cursor-pointer ${
                        following
                          ? 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                          : 'bg-blue-600 text-white hover:bg-blue-500'
                      }`}
                    >
                      {following ? 'Following' : 'Follow'}
                    </button>
                  )}
                </div>
              );
            })
          )}
        </div>
      </div>

      {/* Right Channel Feed */}
      <div
        className={`${
          mobileChannelOpen ? 'flex' : 'hidden md:flex'
        } flex-1 min-w-0 flex-col bg-[#07080F] h-full`}
      >
        {!selectedChannel ? (
          <div className="flex-1 flex flex-col items-center justify-center p-8 text-center">
            <div className="w-14 h-14 rounded-2xl bg-[#101423] border border-slate-800 flex items-center justify-center mb-4">
              <Radio className="w-6 h-6 text-cyan-400" />
            </div>
            <h2 className="font-display text-lg font-semibold text-white">Select a channel</h2>
            <p className="mt-1.5 text-sm text-slate-400 max-w-sm">
              Follow public channels for updates or create your own broadcast channel.
            </p>
          </div>
        ) : (
          <>
            {/* Channel Header */}
            <header className="px-4 sm:px-6 py-3 border-b border-slate-800 bg-[#0A0C16] flex items-center justify-between gap-3 shrink-0">
              <div className="flex items-center gap-3 min-w-0">
                <button
                  type="button"
                  onClick={() => setMobileChannelOpen(false)}
                  className="md:hidden p-2 -ml-2 rounded-lg text-slate-300 hover:bg-slate-800 cursor-pointer"
                  aria-label="Back to channels"
                >
                  <ArrowLeft className="w-5 h-5" />
                </button>
                <Avatar src={selectedChannel.avatarUrl} name={selectedChannel.name} size="sm" />
                <div className="min-w-0">
                  <h2 className="text-sm font-semibold text-white truncate">
                    {selectedChannel.name}
                  </h2>
                  <div className="flex items-center gap-2 text-xs text-slate-400">
                    <span className="font-mono text-cyan-400">@{selectedChannel.username}</span>
                    <span>·</span>
                    <span className="inline-flex items-center gap-1">
                      <Users className="w-3 h-3" />
                      {selectedChannel.followerCount} follower
                      {selectedChannel.followerCount === 1 ? '' : 's'}
                    </span>
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  disabled={followBusyId === selectedChannel.id}
                  onClick={() => void handleToggleFollow(selectedChannel)}
                  className={`px-3.5 py-1.5 rounded-lg text-xs font-medium cursor-pointer ${
                    isFollowing
                      ? 'bg-slate-800 hover:bg-slate-700 text-slate-200'
                      : 'bg-blue-600 hover:bg-blue-500 text-white'
                  }`}
                >
                  {isFollowing ? 'Following' : 'Follow'}
                </button>

                {isOwner &&
                  (confirmDelete ? (
                    <button
                      type="button"
                      onClick={() => void deleteChannel(selectedChannel)}
                      className="px-3 py-1.5 rounded-lg bg-rose-600 text-white text-xs font-medium cursor-pointer"
                    >
                      Confirm Delete
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmDelete(true)}
                      title="Delete channel"
                      className="p-2 rounded-lg text-slate-400 hover:text-rose-300 hover:bg-slate-800 cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  ))}
              </div>
            </header>

            {selectedChannel.description && (
              <div className="px-6 py-2.5 bg-[#090B14] border-b border-slate-800/70 text-xs text-slate-400">
                {selectedChannel.description}
              </div>
            )}

            {/* Posts Feed */}
            <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-5 space-y-4">
              {posts.length === 0 ? (
                <div className="h-full flex flex-col items-center justify-center text-center py-12">
                  <p className="text-sm text-slate-300 font-medium">No updates published yet</p>
                  <p className="text-xs text-slate-500 mt-1">
                    {isAdmin
                      ? 'Publish your first update below.'
                      : 'Follow this channel to receive new updates here.'}
                  </p>
                </div>
              ) : (
                posts.map((post) => (
                  <article
                    key={post.id}
                    className="max-w-2xl rounded-2xl bg-[#0D111E] border border-slate-800 p-4 space-y-2.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <Avatar
                          src={selectedChannel.avatarUrl}
                          name={selectedChannel.name}
                          size="xs"
                        />
                        <span className="text-xs font-semibold text-white truncate">
                          {selectedChannel.name}
                        </span>
                        <span className="text-[11px] font-mono text-slate-500">
                          {formatTimestamp(post.createdAt)}
                        </span>
                      </div>

                      {isAdmin && (
                        <button
                          type="button"
                          onClick={() => void deleteChannelPost(selectedChannel.id, post.id)}
                          title="Delete post"
                          className="p-1 rounded-md text-slate-500 hover:text-rose-300 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>

                    {post.kind === 'image' && post.mediaUrl && (
                      <img
                        src={post.mediaUrl}
                        alt="Channel update"
                        className="rounded-xl max-h-80 w-auto object-cover"
                      />
                    )}

                    {post.kind === 'video' && post.mediaUrl && (
                      <video
                        src={post.mediaUrl}
                        controls
                        className="rounded-xl max-h-80 w-full bg-black"
                      />
                    )}

                    {post.text && (
                      <p className="text-sm text-slate-100 leading-relaxed whitespace-pre-wrap break-words">
                        {post.text}
                      </p>
                    )}
                  </article>
                ))
              )}
              <div ref={postsEndRef} />
            </div>

            {publishError && (
              <div className="mx-4 mb-2 px-3.5 py-2 rounded-xl bg-rose-950/60 border border-rose-500/40 text-xs text-rose-200 flex items-center justify-between">
                <span>{publishError}</span>
                <button
                  type="button"
                  onClick={() => setPublishError(null)}
                  className="text-rose-300 hover:text-white cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            {/* Admin-only Broadcast Composer vs Read-Only Follower Notice */}
            {isAdmin ? (
              <form
                onSubmit={handlePublishText}
                className="p-3 sm:p-4 border-t border-slate-800 bg-[#0A0C16] flex items-center gap-2"
              >
                <input
                  ref={imageInputRef}
                  type="file"
                  accept="image/*"
                  onChange={(e) => void handlePublishMedia(e, 'image')}
                  className="hidden"
                />
                <input
                  ref={videoInputRef}
                  type="file"
                  accept="video/*"
                  onChange={(e) => void handlePublishMedia(e, 'video')}
                  className="hidden"
                />

                <button
                  type="button"
                  onClick={() => imageInputRef.current?.click()}
                  disabled={publishing}
                  title="Post photo"
                  className="p-2.5 rounded-xl text-slate-400 hover:text-slate-100 hover:bg-slate-800 cursor-pointer"
                >
                  <ImageIcon className="w-5 h-5" />
                </button>

                <button
                  type="button"
                  onClick={() => videoInputRef.current?.click()}
                  disabled={publishing}
                  title="Post video"
                  className="p-2.5 rounded-xl text-slate-400 hover:text-slate-100 hover:bg-slate-800 cursor-pointer"
                >
                  <Video className="w-5 h-5" />
                </button>

                <input
                  type="text"
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  placeholder={`Broadcast an update to ${selectedChannel.name}...`}
                  maxLength={2000}
                  className="flex-1 min-w-0 px-4 py-2.5 rounded-xl bg-[#101423] border border-slate-800 focus:border-cyan-400 focus:outline-none text-sm text-slate-100 placeholder:text-slate-500"
                />

                <button
                  type="submit"
                  disabled={!draft.trim() || publishing}
                  className="inline-flex items-center justify-center px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white text-sm font-medium cursor-pointer"
                  aria-label="Publish post"
                >
                  <Send className="w-4 h-4" />
                </button>
              </form>
            ) : (
              <div className="px-4 py-3.5 border-t border-slate-800 bg-[#0A0C16] flex items-center justify-center gap-2 text-xs text-slate-400">
                <Lock className="w-3.5 h-3.5 text-slate-500" />
                <span>Only channel admins can publish updates to this channel.</span>
              </div>
            )}
          </>
        )}
      </div>

      {/* Create Channel Modal */}
      {showCreateModal && (
        <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-2xl bg-[#0D111E] border border-slate-800 shadow-2xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-800 flex items-center justify-between">
              <h2 className="font-display text-base font-semibold text-white">Create Channel</h2>
              <button
                type="button"
                onClick={() => setShowCreateModal(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleCreateChannel} className="p-5 space-y-4">
              {createError && (
                <div className="rounded-xl bg-rose-950/50 border border-rose-500/40 px-4 py-3 text-xs text-rose-200">
                  {createError}
                </div>
              )}

              <div>
                <label htmlFor="ch-name" className="block text-xs font-medium text-slate-300 mb-1.5">
                  Unique Channel Name
                </label>
                <input
                  id="ch-name"
                  type="text"
                  required
                  maxLength={60}
                  value={channelName}
                  onChange={(e) => setChannelName(e.target.value)}
                  placeholder="Tech News Daily"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#07080F] border border-slate-800 focus:border-cyan-400 focus:outline-none text-sm text-slate-100"
                />
              </div>

              <div>
                <label htmlFor="ch-user" className="block text-xs font-medium text-slate-300 mb-1.5">
                  Unique Channel Username
                </label>
                <div className="relative">
                  <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-500 font-mono text-sm">
                    @
                  </span>
                  <input
                    id="ch-user"
                    type="text"
                    required
                    maxLength={20}
                    value={channelUsername}
                    onChange={(e) => setChannelUsername(normalizeUsername(e.target.value))}
                    placeholder="technews"
                    className="w-full pl-8 pr-3.5 py-2.5 rounded-xl bg-[#07080F] border border-slate-800 focus:border-cyan-400 focus:outline-none text-sm font-mono text-slate-100"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="ch-desc" className="block text-xs font-medium text-slate-300 mb-1.5">
                  Description (Optional)
                </label>
                <textarea
                  id="ch-desc"
                  rows={2}
                  maxLength={240}
                  value={channelDesc}
                  onChange={(e) => setChannelDesc(e.target.value)}
                  placeholder="Tell followers what you broadcast here..."
                  className="w-full px-3.5 py-2 rounded-xl bg-[#07080F] border border-slate-800 focus:border-cyan-400 focus:outline-none text-sm text-slate-100 resize-none"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">
                  Channel Picture (Optional)
                </label>
                <input
                  type="file"
                  accept="image/*"
                  onChange={(e) => setChannelAvatarFile(e.target.files?.[0] || null)}
                  className="w-full text-xs text-slate-400 file:mr-3 file:px-3 file:py-1.5 file:rounded-lg file:border-0 file:bg-slate-800 file:text-slate-200 file:cursor-pointer"
                />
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
                  disabled={creating}
                  className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-medium disabled:opacity-60 cursor-pointer"
                >
                  {creating ? 'Creating...' : 'Create Channel'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
