import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Eye,
  Image as ImageIcon,
  Lock,
  Plus,
  Trash2,
  Type,
  Video,
  X,
} from 'lucide-react';
import {
  createStatus,
  deleteStatus,
  formatTimestamp,
  getPrivateUser,
  getStatusViewStatus,
  recordStatusView,
  subscribeToStatusViews,
  updateStatusPrivacy,
} from '../../lib/firestoreService';
import { uploadMediaFile } from '../../lib/storageService';
import {
  PublicUser,
  StatusDoc,
  StatusPrivacyMode,
  StatusViewDoc,
} from '../../types/chat';
import { Avatar } from '../common/Avatar';

interface StatusViewProps {
  currentUser: PublicUser;
  email?: string | null;
  friends: PublicUser[];
  statuses: StatusDoc[];
  userProfilesMap: Record<string, PublicUser>;
  readReceiptsEnabled: boolean;
}

const TEXT_BG_SWATCHES = [
  '#1E3A8A',
  '#0F766E',
  '#581C87',
  '#0E7490',
  '#881337',
  '#1E293B',
];

export const StatusView: React.FC<StatusViewProps> = ({
  currentUser,
  email,
  friends,
  statuses,
  userProfilesMap,
  readReceiptsEnabled,
}) => {
  const [viewedIds, setViewedIds] = useState<Record<string, boolean>>({});
  const [privacyMode, setPrivacyMode] = useState<StatusPrivacyMode>('all_friends');
  const [privacyUids, setPrivacyUids] = useState<string[]>([]);

  const [showCreateModal, setShowCreateModal] = useState(false);
  const [showPrivacyModal, setShowPrivacyModal] = useState(false);

  // Create Status Modal State
  const [createTab, setCreateTab] = useState<'text' | 'image' | 'video'>('text');
  const [textBody, setTextBody] = useState('');
  const [bgColor, setBgColor] = useState(TEXT_BG_SWATCHES[0]);
  const [caption, setCaption] = useState('');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [posting, setPosting] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Privacy Modal State
  const [draftPrivacyMode, setDraftPrivacyMode] = useState<StatusPrivacyMode>('all_friends');
  const [draftPrivacyUids, setDraftPrivacyUids] = useState<string[]>([]);
  const [savingPrivacy, setSavingPrivacy] = useState(false);
  const [privacyError, setPrivacyError] = useState<string | null>(null);

  // Viewer Modal State
  const [viewerAuthorUid, setViewerAuthorUid] = useState<string | null>(null);
  const [viewerIndex, setViewerIndex] = useState(0);
  const [ownerViews, setOwnerViews] = useState<StatusViewDoc[]>([]);
  const [showViewersSheet, setShowViewersSheet] = useState(false);

  const friendUidSet = useMemo(() => new Set(friends.map((f) => f.uid)), [friends]);

  // Load saved status privacy settings
  useEffect(() => {
    let cancelled = false;
    getPrivateUser(currentUser.uid)
      .then((priv) => {
        if (cancelled || !priv) return;
        const mode = priv.statusPrivacyMode || 'all_friends';
        const uids = priv.statusPrivacyUids || [];
        setPrivacyMode(mode);
        setPrivacyUids(uids);
        setDraftPrivacyMode(mode);
        setDraftPrivacyUids(uids);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [currentUser.uid]);

  // Group active statuses by author (only current user + actual accepted friends)
  const { myStatuses, friendBuckets } = useMemo(() => {
    const mine: StatusDoc[] = [];
    const byFriend: Record<string, StatusDoc[]> = {};

    statuses.forEach((s) => {
      if (s.authorUid === currentUser.uid) {
        mine.push(s);
      } else if (friendUidSet.has(s.authorUid)) {
        if (!byFriend[s.authorUid]) byFriend[s.authorUid] = [];
        byFriend[s.authorUid].push(s);
      }
    });

    const buckets = Object.entries(byFriend)
      .flatMap(([uid, items]) => {
        const author = userProfilesMap[uid] || friends.find((f) => f.uid === uid);
        if (!author) return [];
        return [
          {
            author,
            uid,
            items,
            latestAt: items[items.length - 1]?.createdAt ?? null,
          },
        ];
      })
      .sort((a, b) => {
        const ta = a.latestAt ? a.latestAt.toMillis() : 0;
        const tb = b.latestAt ? b.latestAt.toMillis() : 0;
        return tb - ta;
      });

    return { myStatuses: mine, friendBuckets: buckets };
  }, [statuses, currentUser.uid, friendUidSet, userProfilesMap, friends]);

  // Check which friend statuses have already been viewed
  useEffect(() => {
    let cancelled = false;
    const friendStatuses = statuses.filter(
      (s) => s.authorUid !== currentUser.uid && friendUidSet.has(s.authorUid) && !(s.id in viewedIds)
    );
    if (friendStatuses.length === 0) return;

    Promise.all(
      friendStatuses.map(async (s) => ({
        id: s.id,
        seen: await getStatusViewStatus(s.id, currentUser.uid),
      }))
    ).then((results) => {
      if (cancelled) return;
      setViewedIds((prev) => {
        const next = { ...prev };
        results.forEach((r) => {
          next[r.id] = r.seen;
        });
        return next;
      });
    });

    return () => {
      cancelled = true;
    };
  }, [statuses, currentUser.uid, friendUidSet]);

  // Active stories list inside Viewer modal
  const activeViewerStories = useMemo(() => {
    if (!viewerAuthorUid) return [];
    if (viewerAuthorUid === currentUser.uid) return myStatuses;
    return friendBuckets.find((b) => b.uid === viewerAuthorUid)?.items || [];
  }, [viewerAuthorUid, currentUser.uid, myStatuses, friendBuckets]);

  const currentStory = activeViewerStories[viewerIndex] || null;
  const currentStoryAuthor =
    viewerAuthorUid === currentUser.uid
      ? currentUser
      : userProfilesMap[viewerAuthorUid || ''] || null;

  // Record view receipt when viewing a friend's status (honoring read receipts privacy)
  useEffect(() => {
    if (!currentStory) return;
    if (currentStory.authorUid !== currentUser.uid) {
      setViewedIds((prev) => ({ ...prev, [currentStory.id]: true }));
      if (readReceiptsEnabled) {
        void recordStatusView(currentStory.id, currentUser.uid).catch(() => {});
      }
      setOwnerViews([]);
      return;
    }

    if (!readReceiptsEnabled) {
      setOwnerViews([]);
      return;
    }

    const unsub = subscribeToStatusViews(currentStory.id, (views) => {
      setOwnerViews(views);
    });
    return () => unsub();
  }, [currentStory?.id, currentStory?.authorUid, currentUser.uid, readReceiptsEnabled]);

  // Clean up object URL on unmount / file change
  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  const resetCreateForm = () => {
    setTextBody('');
    setCaption('');
    setSelectedFile(null);
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setPreviewUrl(null);
    setCreateError(null);
  };

  const handleSelectFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setSelectedFile(file);
    setPreviewUrl(URL.createObjectURL(file));
    setCreateError(null);
  };

  const handlePublishStatus = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreateError(null);

    if (createTab === 'text' && !textBody.trim()) {
      setCreateError('Write something for your text status.');
      return;
    }
    if ((createTab === 'image' || createTab === 'video') && !selectedFile) {
      setCreateError(`Select a ${createTab} file to share.`);
      return;
    }

    setPosting(true);
    try {
      let mediaUrl: string | undefined;
      if ((createTab === 'image' || createTab === 'video') && selectedFile) {
        const uploaded = await uploadMediaFile(
          selectedFile,
          `statuses/${currentUser.uid}`,
          createTab
        );
        mediaUrl = uploaded.url;
      }

      await createStatus({
        authorUid: currentUser.uid,
        kind: createTab,
        text: createTab === 'text' ? textBody : caption,
        mediaUrl,
        bgColor: createTab === 'text' ? bgColor : undefined,
        privacyMode,
        privacyUids,
        friendUids: friends.map((f) => f.uid),
      });

      resetCreateForm();
      setShowCreateModal(false);
    } catch (err) {
      setCreateError(err instanceof Error ? err.message : 'Unable to post status.');
    } finally {
      setPosting(false);
    }
  };

  const handleSavePrivacy = async () => {
    setPrivacyError(null);
    setSavingPrivacy(true);
    try {
      await updateStatusPrivacy({
        uid: currentUser.uid,
        email: email || '',
        mode: draftPrivacyMode,
        selectedUids: draftPrivacyUids,
      });
      setPrivacyMode(draftPrivacyMode);
      setPrivacyUids(draftPrivacyUids);
      setShowPrivacyModal(false);
    } catch (err) {
      setPrivacyError(err instanceof Error ? err.message : 'Unable to save privacy settings.');
    } finally {
      setSavingPrivacy(false);
    }
  };

  const openViewer = (authorUid: string) => {
    setViewerAuthorUid(authorUid);
    setViewerIndex(0);
    setShowViewersSheet(false);
  };

  const handleDeleteCurrentStory = async (storyId: string) => {
    await deleteStatus(storyId);
    if (activeViewerStories.length <= 1) {
      setViewerAuthorUid(null);
    } else if (viewerIndex >= activeViewerStories.length - 1) {
      setViewerIndex(Math.max(0, viewerIndex - 1));
    }
  };

  const privacyLabel =
    privacyMode === 'only_selected'
      ? `Only ${privacyUids.length} friend${privacyUids.length === 1 ? '' : 's'}`
      : privacyMode === 'hide_from'
        ? `Friends except ${privacyUids.length}`
        : 'All friends';

  return (
    <div className="h-full overflow-y-auto px-5 py-6 sm:px-8 sm:py-8">
      <div className="max-w-4xl mx-auto space-y-6">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-800 pb-5">
          <div>
            <h1 className="font-display text-2xl font-semibold text-white">Status</h1>
            <p className="mt-1 text-sm text-slate-400">
              Share photos, short videos, or notes that expire after 24 hours.
            </p>
          </div>
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => {
                setDraftPrivacyMode(privacyMode);
                setDraftPrivacyUids(privacyUids);
                setShowPrivacyModal(true);
              }}
              className="inline-flex items-center gap-2 px-3.5 py-2.5 rounded-xl bg-[#0D111E] border border-slate-800 hover:border-slate-700 text-slate-200 text-xs font-medium cursor-pointer"
            >
              <Lock className="w-3.5 h-3.5 text-cyan-400" />
              <span>Privacy: {privacyLabel}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                resetCreateForm();
                setShowCreateModal(true);
              }}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-medium cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Add Status</span>
            </button>
          </div>
        </div>

        {/* Horizontal Stories Rail */}
        <section className="rounded-2xl bg-[#0D111E] border border-slate-800 p-4">
          <div className="flex items-center gap-4 overflow-x-auto pb-1">
            {/* My Status Bubble */}
            <button
              type="button"
              onClick={() => {
                if (myStatuses.length > 0) {
                  openViewer(currentUser.uid);
                } else {
                  resetCreateForm();
                  setShowCreateModal(true);
                }
              }}
              className="flex flex-col items-center gap-2 shrink-0 w-20 group cursor-pointer"
            >
              <div
                className={`relative p-0.5 rounded-full ${
                  myStatuses.length > 0
                    ? 'bg-gradient-to-tr from-blue-500 via-cyan-400 to-purple-500'
                    : 'border-2 border-dashed border-slate-700'
                }`}
              >
                <div className="p-0.5 rounded-full bg-[#0D111E]">
                  <Avatar src={currentUser.avatarUrl} name={currentUser.name} size="lg" />
                </div>
                <span className="absolute bottom-0 right-0 w-6 h-6 rounded-full bg-blue-600 border-2 border-[#0D111E] flex items-center justify-center text-white">
                  <Plus className="w-3.5 h-3.5" />
                </span>
              </div>
              <span className="text-xs text-slate-200 font-medium truncate w-full text-center">
                My Status
              </span>
            </button>

            {/* Real Friends' Status Rings */}
            {friendBuckets.map((bucket) => {
              const hasUnviewed = bucket.items.some((item) => !viewedIds[item.id]);
              return (
                <button
                  key={bucket.uid}
                  type="button"
                  onClick={() => openViewer(bucket.uid)}
                  className="flex flex-col items-center gap-2 shrink-0 w-20 cursor-pointer"
                >
                  <div
                    className={`p-0.5 rounded-full ${
                      hasUnviewed
                        ? 'bg-gradient-to-tr from-blue-500 via-cyan-400 to-purple-500'
                        : 'bg-slate-700'
                    }`}
                  >
                    <div className="p-0.5 rounded-full bg-[#0D111E]">
                      <Avatar
                        src={bucket.author.avatarUrl}
                        name={bucket.author.name}
                        size="lg"
                      />
                    </div>
                  </div>
                  <span className="text-xs text-slate-200 font-medium truncate w-full text-center">
                    {bucket.author.name.split(' ')[0]}
                  </span>
                </button>
              );
            })}

            {friendBuckets.length === 0 && (
              <p className="text-xs text-slate-500 pl-2">
                {friends.length === 0
                  ? 'Add friends to see their 24-hour status updates here.'
                  : 'No active status updates from your friends yet.'}
              </p>
            )}
          </div>
        </section>

        {/* My Active Updates */}
        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-200">
              My Updates ({myStatuses.length})
            </h2>
            {myStatuses.length > 0 && (
              <button
                type="button"
                onClick={() => openViewer(currentUser.uid)}
                className="text-xs text-cyan-400 hover:text-cyan-300 cursor-pointer"
              >
                Open Viewer
              </button>
            )}
          </div>

          {myStatuses.length === 0 ? (
            <div className="rounded-2xl bg-[#0D111E] border border-slate-800 p-6 text-center space-y-2">
              <p className="text-sm text-slate-300">You have not posted a status in the last 24 hours.</p>
              <p className="text-xs text-slate-500">
                Share a text note, photo, or short video with your friends.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {myStatuses.map((st, idx) => (
                <div
                  key={st.id}
                  className="rounded-2xl bg-[#0D111E] border border-slate-800 p-4 flex items-center justify-between gap-3"
                >
                  <button
                    type="button"
                    onClick={() => {
                      setViewerAuthorUid(currentUser.uid);
                      setViewerIndex(idx);
                      setShowViewersSheet(true);
                    }}
                    className="flex items-center gap-3 min-w-0 flex-1 text-left cursor-pointer"
                  >
                    {st.kind === 'image' && st.mediaUrl ? (
                      <img
                        src={st.mediaUrl}
                        alt="Status thumbnail"
                        className="w-12 h-12 rounded-xl object-cover shrink-0 border border-slate-700"
                      />
                    ) : st.kind === 'video' ? (
                      <div className="w-12 h-12 rounded-xl bg-blue-950/60 border border-blue-500/30 flex items-center justify-center shrink-0">
                        <Video className="w-5 h-5 text-cyan-400" />
                      </div>
                    ) : (
                      <div
                        className="w-12 h-12 rounded-xl flex items-center justify-center shrink-0 text-[10px] text-white font-medium p-1 text-center overflow-hidden"
                        style={{ backgroundColor: st.bgColor || '#1E3A8A' }}
                      >
                        Text
                      </div>
                    )}
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-white truncate">
                        {st.text || (st.kind === 'image' ? 'Photo status' : 'Video status')}
                      </p>
                      <p className="text-xs text-slate-400 mt-0.5">
                        Posted {formatTimestamp(st.createdAt)} · Tap to inspect viewers
                      </p>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => void deleteStatus(st.id)}
                    title="Delete status"
                    aria-label="Delete status"
                    className="p-2 rounded-lg text-slate-400 hover:text-rose-300 hover:bg-slate-800 cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Friends' Recent Updates List */}
        {friendBuckets.length > 0 && (
          <section className="space-y-3">
            <h2 className="text-sm font-semibold text-slate-200">
              Recent Friend Updates ({friendBuckets.length})
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {friendBuckets.map((bucket) => {
                const hasUnviewed = bucket.items.some((item) => !viewedIds[item.id]);
                return (
                  <button
                    key={bucket.uid}
                    type="button"
                    onClick={() => openViewer(bucket.uid)}
                    className="rounded-2xl bg-[#0D111E] border border-slate-800 hover:border-slate-700 p-4 flex items-center gap-3 text-left cursor-pointer"
                  >
                    <div
                      className={`p-0.5 rounded-full shrink-0 ${
                        hasUnviewed
                          ? 'bg-gradient-to-tr from-blue-500 via-cyan-400 to-purple-500'
                          : 'bg-slate-700'
                      }`}
                    >
                      <div className="p-0.5 rounded-full bg-[#0D111E]">
                        <Avatar
                          src={bucket.author.avatarUrl}
                          name={bucket.author.name}
                          size="md"
                        />
                      </div>
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-semibold text-white truncate">
                        {bucket.author.name}
                      </p>
                      <p className="text-xs text-slate-400 truncate">
                        {bucket.items.length} update{bucket.items.length === 1 ? '' : 's'} ·{' '}
                        {formatTimestamp(bucket.latestAt)}
                      </p>
                    </div>
                    {hasUnviewed && (
                      <span className="text-[11px] font-medium px-2 py-0.5 rounded-md bg-cyan-500/15 text-cyan-300 border border-cyan-500/30">
                        New
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </section>
        )}
      </div>

      {/* Create Status Modal */}
      {showCreateModal && (
        <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-2xl bg-[#0D111E] border border-slate-800 shadow-2xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-800 flex items-center justify-between">
              <h2 className="font-display text-base font-semibold text-white">Create Status</h2>
              <button
                type="button"
                onClick={() => setShowCreateModal(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handlePublishStatus} className="p-5 space-y-4">
              {/* Type Tabs */}
              <div className="grid grid-cols-3 gap-2 p-1 rounded-xl bg-[#07080F] border border-slate-800">
                {(
                  [
                    { id: 'text', label: 'Text', icon: Type },
                    { id: 'image', label: 'Photo', icon: ImageIcon },
                    { id: 'video', label: 'Video', icon: Video },
                  ] as const
                ).map((t) => {
                  const Icon = t.icon;
                  const active = createTab === t.id;
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => {
                        setCreateTab(t.id);
                        setSelectedFile(null);
                        if (previewUrl) URL.revokeObjectURL(previewUrl);
                        setPreviewUrl(null);
                        setCreateError(null);
                      }}
                      className={`py-2 rounded-lg text-xs font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer ${
                        active ? 'bg-blue-600 text-white' : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      <Icon className="w-3.5 h-3.5" />
                      <span>{t.label}</span>
                    </button>
                  );
                })}
              </div>

              {createError && (
                <div className="rounded-xl bg-rose-950/50 border border-rose-500/40 px-4 py-3 text-xs text-rose-200">
                  {createError}
                </div>
              )}

              {createTab === 'text' ? (
                <div className="space-y-3">
                  <div
                    className="rounded-xl p-5 min-h-[160px] flex items-center justify-center"
                    style={{ backgroundColor: bgColor }}
                  >
                    <textarea
                      rows={4}
                      maxLength={500}
                      value={textBody}
                      onChange={(e) => setTextBody(e.target.value)}
                      placeholder="Type a status update..."
                      className="w-full bg-transparent text-center text-white placeholder:text-white/60 text-base font-medium focus:outline-none resize-none"
                    />
                  </div>
                  <div className="flex items-center justify-center gap-2">
                    {TEXT_BG_SWATCHES.map((swatch) => (
                      <button
                        key={swatch}
                        type="button"
                        onClick={() => setBgColor(swatch)}
                        aria-label={`Select color ${swatch}`}
                        className={`w-7 h-7 rounded-full border-2 cursor-pointer ${
                          bgColor === swatch ? 'border-white scale-110' : 'border-transparent'
                        }`}
                        style={{ backgroundColor: swatch }}
                      />
                    ))}
                  </div>
                </div>
              ) : (
                <div className="space-y-3">
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept={createTab === 'image' ? 'image/*' : 'video/*'}
                    onChange={handleSelectFile}
                    className="hidden"
                  />

                  {previewUrl ? (
                    <div className="relative rounded-xl overflow-hidden bg-black border border-slate-800">
                      {createTab === 'image' ? (
                        <img
                          src={previewUrl}
                          alt="Status preview"
                          className="w-full max-h-60 object-contain"
                        />
                      ) : (
                        <video
                          src={previewUrl}
                          controls
                          className="w-full max-h-60 object-contain"
                        />
                      )}
                      <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        className="absolute top-2 right-2 px-2.5 py-1 rounded-lg bg-black/70 text-xs text-white hover:bg-black cursor-pointer"
                      >
                        Change
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="w-full py-10 rounded-xl border border-dashed border-slate-700 hover:border-cyan-400 bg-[#07080F] text-slate-300 flex flex-col items-center gap-2 cursor-pointer"
                    >
                      {createTab === 'image' ? (
                        <ImageIcon className="w-6 h-6 text-cyan-400" />
                      ) : (
                        <Video className="w-6 h-6 text-cyan-400" />
                      )}
                      <span className="text-xs font-medium">
                        Choose {createTab === 'image' ? 'an image' : 'a short video'} (max 15 MB)
                      </span>
                    </button>
                  )}

                  <input
                    type="text"
                    maxLength={200}
                    value={caption}
                    onChange={(e) => setCaption(e.target.value)}
                    placeholder="Add a caption (optional)"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[#07080F] border border-slate-800 focus:border-cyan-400 focus:outline-none text-sm text-slate-100 placeholder:text-slate-500"
                  />
                </div>
              )}

              <div className="flex items-center justify-between pt-2">
                <span className="text-[11px] text-slate-500">Expires in 24h · {privacyLabel}</span>
                <button
                  type="submit"
                  disabled={posting}
                  className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-medium disabled:opacity-60 cursor-pointer"
                >
                  {posting ? 'Uploading...' : 'Share Status'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Privacy Settings Modal */}
      {showPrivacyModal && (
        <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-2xl bg-[#0D111E] border border-slate-800 shadow-2xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-800 flex items-center justify-between">
              <h2 className="font-display text-base font-semibold text-white">Status Privacy</h2>
              <button
                type="button"
                onClick={() => setShowPrivacyModal(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4">
              {privacyError && (
                <div className="rounded-xl bg-rose-950/50 border border-rose-500/40 px-4 py-3 text-xs text-rose-200">
                  {privacyError}
                </div>
              )}

              <div className="space-y-2">
                {(
                  [
                    {
                      id: 'all_friends',
                      title: 'All Friends',
                      desc: 'Everyone in your friends list can view new statuses.',
                    },
                    {
                      id: 'only_selected',
                      title: 'Only Share With...',
                      desc: 'Only selected friends can view new statuses.',
                    },
                    {
                      id: 'hide_from',
                      title: 'Hide From...',
                      desc: 'All friends except selected people can view new statuses.',
                    },
                  ] as const
                ).map((opt) => (
                  <label
                    key={opt.id}
                    className={`flex items-start gap-3 p-3 rounded-xl border cursor-pointer ${
                      draftPrivacyMode === opt.id
                        ? 'bg-blue-600/10 border-blue-500/40'
                        : 'bg-[#07080F] border-slate-800'
                    }`}
                  >
                    <input
                      type="radio"
                      name="status-privacy"
                      checked={draftPrivacyMode === opt.id}
                      onChange={() => setDraftPrivacyMode(opt.id)}
                      className="mt-0.5 accent-cyan-400"
                    />
                    <div>
                      <p className="text-xs font-semibold text-white">{opt.title}</p>
                      <p className="text-[11px] text-slate-400 mt-0.5">{opt.desc}</p>
                    </div>
                  </label>
                ))}
              </div>

              {draftPrivacyMode !== 'all_friends' && (
                <div className="space-y-2">
                  <p className="text-xs font-medium text-slate-300">
                    Select Friends ({draftPrivacyUids.length} chosen)
                  </p>
                  <div className="max-h-44 overflow-y-auto divide-y divide-slate-800 rounded-xl bg-[#07080F] border border-slate-800">
                    {friends.length === 0 ? (
                      <p className="p-4 text-xs text-slate-500 text-center">No friends yet.</p>
                    ) : (
                      friends.map((friend) => {
                        const checked = draftPrivacyUids.includes(friend.uid);
                        return (
                          <label
                            key={friend.uid}
                            className="flex items-center justify-between gap-3 px-3.5 py-2.5 cursor-pointer hover:bg-slate-800/30"
                          >
                            <div className="flex items-center gap-2.5 min-w-0">
                              <Avatar src={friend.avatarUrl} name={friend.name} size="xs" />
                              <span className="text-xs text-slate-200 truncate">{friend.name}</span>
                            </div>
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() =>
                                setDraftPrivacyUids((prev) =>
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
              )}

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowPrivacyModal(false)}
                  className="px-4 py-2 rounded-xl border border-slate-700 text-xs text-slate-300 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleSavePrivacy}
                  disabled={savingPrivacy}
                  className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-medium disabled:opacity-60 cursor-pointer"
                >
                  {savingPrivacy ? 'Saving...' : 'Save Settings'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Story Viewer Modal */}
      {viewerAuthorUid && currentStory && (
        <div className="fixed inset-0 z-50 bg-black/95 flex items-center justify-center p-3 sm:p-6">
          <div className="relative w-full max-w-md h-[86vh] max-h-[760px] rounded-2xl bg-[#0A0C16] border border-slate-800 flex flex-col overflow-hidden">
            {/* Progress Bars */}
            <div className="p-3 pb-0 flex gap-1.5">
              {activeViewerStories.map((st, idx) => (
                <button
                  key={st.id}
                  type="button"
                  onClick={() => setViewerIndex(idx)}
                  aria-label={`View status ${idx + 1}`}
                  className="flex-1 h-1 rounded-full bg-slate-700 overflow-hidden cursor-pointer"
                >
                  <div
                    className={`h-full ${
                      idx <= viewerIndex ? 'bg-cyan-400 w-full' : 'w-0'
                    }`}
                  />
                </button>
              ))}
            </div>

            {/* Viewer Header */}
            <div className="px-4 py-3 flex items-center justify-between gap-3 border-b border-slate-800/70">
              <div className="flex items-center gap-2.5 min-w-0">
                <Avatar
                  src={currentStoryAuthor?.avatarUrl}
                  name={currentStoryAuthor?.name || 'User'}
                  size="sm"
                />
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-white truncate">
                    {viewerAuthorUid === currentUser.uid ? 'My Status' : currentStoryAuthor?.name}
                  </p>
                  <p className="text-[11px] text-slate-400">
                    {formatTimestamp(currentStory.createdAt)}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-1.5">
                {currentStory.authorUid === currentUser.uid && (
                  <button
                    type="button"
                    onClick={() => void handleDeleteCurrentStory(currentStory.id)}
                    title="Delete status"
                    className="p-2 rounded-lg text-rose-300 hover:bg-slate-800 cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setViewerAuthorUid(null)}
                  className="p-2 rounded-lg text-slate-300 hover:bg-slate-800 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Story Media / Content */}
            <div className="relative flex-1 min-h-0 flex items-center justify-center bg-black overflow-hidden">
              {currentStory.kind === 'text' && (
                <div
                  className="w-full h-full flex items-center justify-center p-8 text-center"
                  style={{ backgroundColor: currentStory.bgColor || '#1E3A8A' }}
                >
                  <p className="text-xl font-medium text-white whitespace-pre-wrap break-words">
                    {currentStory.text}
                  </p>
                </div>
              )}

              {currentStory.kind === 'image' && currentStory.mediaUrl && (
                <img
                  src={currentStory.mediaUrl}
                  alt={currentStory.text || 'Status photo'}
                  className="max-w-full max-h-full object-contain"
                />
              )}

              {currentStory.kind === 'video' && currentStory.mediaUrl && (
                <video
                  src={currentStory.mediaUrl}
                  controls
                  autoPlay
                  playsInline
                  className="max-w-full max-h-full object-contain"
                />
              )}

              {currentStory.kind !== 'text' && currentStory.text && (
                <div className="absolute bottom-4 left-4 right-4 px-4 py-2.5 rounded-xl bg-black/75 text-center text-xs text-white">
                  {currentStory.text}
                </div>
              )}

              {viewerIndex > 0 && (
                <button
                  type="button"
                  onClick={() => setViewerIndex((i) => Math.max(0, i - 1))}
                  aria-label="Previous status"
                  className="absolute left-2 top-1/2 -translate-y-1/2 p-2 rounded-full bg-black/60 text-white hover:bg-black/80 cursor-pointer"
                >
                  <ChevronLeft className="w-5 h-5" />
                </button>
              )}

              {viewerIndex < activeViewerStories.length - 1 && (
                <button
                  type="button"
                  onClick={() =>
                    setViewerIndex((i) => Math.min(activeViewerStories.length - 1, i + 1))
                  }
                  aria-label="Next status"
                  className="absolute right-2 top-1/2 -translate-y-1/2 p-2 rounded-full bg-black/60 text-white hover:bg-black/80 cursor-pointer"
                >
                  <ChevronRight className="w-5 h-5" />
                </button>
              )}
            </div>

            {/* Owner Viewers Footer */}
            {currentStory.authorUid === currentUser.uid && (
              <div className="border-t border-slate-800 bg-[#0D111E]">
                <button
                  type="button"
                  onClick={() => setShowViewersSheet((v) => !v)}
                  className="w-full px-4 py-3 flex items-center justify-between text-xs text-slate-200 hover:bg-slate-800/50 cursor-pointer"
                >
                  <span className="inline-flex items-center gap-2 font-medium">
                    <Eye className="w-4 h-4 text-cyan-400" />
                    <span>
                      {readReceiptsEnabled
                        ? `Seen by ${ownerViews.length} friend${ownerViews.length === 1 ? '' : 's'}`
                        : 'Status view receipts are off'}
                    </span>
                  </span>
                  <span className="text-slate-400">{showViewersSheet ? 'Hide' : 'View list'}</span>
                </button>

                {showViewersSheet && (
                  <div className="max-h-40 overflow-y-auto border-t border-slate-800 divide-y divide-slate-800/70">
                    {!readReceiptsEnabled ? (
                      <p className="p-3 text-center text-xs text-slate-400">
                        Turn on Read Receipts & Status View Receipts in Profile Privacy to see who
                        viewed your status.
                      </p>
                    ) : ownerViews.length === 0 ? (
                      <p className="p-3 text-center text-xs text-slate-500">No views yet.</p>
                    ) : (
                      ownerViews.map((v) => {
                        const viewer = userProfilesMap[v.viewerUid];
                        return (
                          <div
                            key={v.viewerUid}
                            className="px-4 py-2.5 flex items-center justify-between gap-2"
                          >
                            <div className="flex items-center gap-2.5 min-w-0">
                              <Avatar
                                src={viewer?.avatarUrl}
                                name={viewer?.name || v.viewerUid}
                                size="xs"
                              />
                              <span className="text-xs text-slate-200 truncate">
                                {viewer ? viewer.name : v.viewerUid}
                              </span>
                            </div>
                            <span className="text-[11px] font-mono text-slate-500">
                              {formatTimestamp(v.viewedAt)}
                            </span>
                          </div>
                        );
                      })
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
