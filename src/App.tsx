import React, { useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, signOut, User } from 'firebase/auth';
import { Bell, X } from 'lucide-react';
import { auth } from './lib/firebase';
import {
  acceptFriendRequest,
  getCanonicalPairId,
  getPublicUser,
  rejectOrCancelFriendRequest,
  removeFriend,
  setOnlineStatus,
  subscribeToChatPrefs,
  subscribeToConversations,
  subscribeToFollowedChannels,
  subscribeToFriendRequests,
  subscribeToFriends,
  subscribeToGroups,
  subscribeToMessages,
  subscribeToPrivateUser,
  subscribeToPublicChannels,
  subscribeToPublicUser,
  subscribeToStatuses,
} from './lib/firestoreService';
import {
  AppRoute,
  AppSection,
  ChannelDoc,
  ChatMessageDoc,
  ConversationDoc,
  FollowedChannelDoc,
  FriendRequestDoc,
  GroupDoc,
  PrivateUserDoc,
  PublicUser,
  StatusDoc,
  UserChatPrefDoc,
} from './types/chat';
import { ErrorBoundary } from './components/common/ErrorBoundary';
import { OfflineIndicator } from './components/common/OfflineIndicator';
import { WelcomePage } from './components/welcome/WelcomePage';
import {
  AuthMode,
  AuthPage,
  OnboardingCard,
  VerifyEmailCard,
} from './components/auth/AuthPage';
import { AppShell } from './components/layout/AppShell';
import { ChatListPane } from './components/chat/ChatListPane';
import { ChatWindow } from './components/chat/ChatWindow';
import { ForwardMessageModal } from './components/chat/ForwardMessageModal';
import { FriendsView } from './components/friends/FriendsView';
import { AddFriendModal } from './components/friends/AddFriendModal';
import { ProfileView } from './components/profile/ProfileView';
import { StatusView } from './components/status/StatusView';
import { GroupsView } from './components/groups/GroupsView';
import { ChannelsView } from './components/channels/ChannelsView';

function CircleChatApp() {
  const [authReady, setAuthReady] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [publicProfile, setPublicProfile] = useState<PublicUser | null>(null);
  const [privateUser, setPrivateUser] = useState<PrivateUserDoc | null>(null);
  const [profileChecked, setProfileChecked] = useState(false);
  const [pendingRegisterDraft, setPendingRegisterDraft] = useState<{
    name: string;
    username: string;
    bio: string;
  } | null>(null);

  const [entryView, setEntryView] = useState<'welcome' | 'auth'>('welcome');
  const [authMode, setAuthMode] = useState<AuthMode>('login');
  const [activeSection, setActiveSection] = useState<AppSection>('chats');
  const [chatsViewMode, setChatsViewMode] = useState<'messages' | 'friends'>('messages');

  const [friendUids, setFriendUids] = useState<string[]>([]);
  const [incomingRequests, setIncomingRequests] = useState<FriendRequestDoc[]>([]);
  const [outgoingRequests, setOutgoingRequests] = useState<FriendRequestDoc[]>([]);
  const [userProfilesMap, setUserProfilesMap] = useState<Record<string, PublicUser>>({});
  const [conversations, setConversations] = useState<ConversationDoc[]>([]);
  const [selectedConversationId, setSelectedConversationId] = useState<string | null>(null);
  const [activeMessages, setActiveMessages] = useState<ChatMessageDoc[]>([]);

  // Phase 3 & Upgrade Real-Time State
  const [statuses, setStatuses] = useState<StatusDoc[]>([]);
  const [groups, setGroups] = useState<GroupDoc[]>([]);
  const [channels, setChannels] = useState<ChannelDoc[]>([]);
  const [followedChannelsMap, setFollowedChannelsMap] = useState<
    Record<string, FollowedChannelDoc>
  >({});
  const [chatPrefsMap, setChatPrefsMap] = useState<Record<string, UserChatPrefDoc>>({});

  const [forwardPayload, setForwardPayload] = useState<{
    kind: 'text' | 'image' | 'video';
    text?: string;
    mediaUrl?: string;
  } | null>(null);

  const [channelToast, setChannelToast] = useState<{
    channelName: string;
    preview: string;
  } | null>(null);
  const prevChannelPostMsRef = useRef<Record<string, number>>({});
  const channelsInitializedRef = useRef(false);

  const [mobileChatOpen, setMobileChatOpen] = useState(false);
  const [mobileGroupOpen, setMobileGroupOpen] = useState(false);
  const [mobileChannelOpen, setMobileChannelOpen] = useState(false);
  const [showAddFriendModal, setShowAddFriendModal] = useState(false);

  const showPresence = privateUser?.showPresence !== false;
  const readReceiptsEnabled = privateUser?.readReceiptsEnabled !== false;

  // Listen to real Firebase Authentication state
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (user) => {
      setFirebaseUser(user);
      setAuthReady(true);

      if (!user) {
        setPublicProfile(null);
        setPrivateUser(null);
        setProfileChecked(true);
        setFriendUids([]);
        setIncomingRequests([]);
        setOutgoingRequests([]);
        setConversations([]);
        setActiveMessages([]);
        setSelectedConversationId(null);
        setStatuses([]);
        setGroups([]);
        setChannels([]);
        setFollowedChannelsMap({});
        setChatPrefsMap({});
        prevChannelPostMsRef.current = {};
        channelsInitializedRef.current = false;
        return;
      }

      setProfileChecked(false);
      try {
        const profile = await getPublicUser(user.uid);
        setPublicProfile(profile);
      } finally {
        setProfileChecked(true);
      }
    });

    return () => unsub();
  }, []);

  // Subscribe to current user's public/private profile, prefs, friends, requests, conversations, statuses, groups & channels
  useEffect(() => {
    if (!firebaseUser || !firebaseUser.emailVerified || !publicProfile) return;
    const uid = firebaseUser.uid;

    const unsubUser = subscribeToPublicUser(uid, (u) => {
      if (u) setPublicProfile(u);
    });
    const unsubPrivate = subscribeToPrivateUser(uid, (priv) => {
      setPrivateUser(priv);
      if (priv?.showPresence === false) {
        void setOnlineStatus(uid, false);
      } else if (document.visibilityState === 'visible') {
        void setOnlineStatus(uid, true);
      }
    });
    const unsubPrefs = subscribeToChatPrefs(uid, (prefs) => {
      setChatPrefsMap(prefs);
    });
    const unsubFriends = subscribeToFriends(uid, (uids) => {
      setFriendUids(uids);
    });
    const unsubRequests = subscribeToFriendRequests(uid, (inc, out) => {
      setIncomingRequests(inc);
      setOutgoingRequests(out);
    });
    const unsubConvs = subscribeToConversations(uid, (convs) => {
      setConversations(convs);
    });
    const unsubStatuses = subscribeToStatuses(uid, (list) => {
      setStatuses(list);
    });
    const unsubGroups = subscribeToGroups(uid, (list) => {
      setGroups(list);
    });
    const unsubChannels = subscribeToPublicChannels((list) => {
      setChannels(list);
    });
    const unsubFollowed = subscribeToFollowedChannels(uid, (map) => {
      setFollowedChannelsMap(map);
    });

    return () => {
      unsubUser();
      unsubPrivate();
      unsubPrefs();
      unsubFriends();
      unsubRequests();
      unsubConvs();
      unsubStatuses();
      unsubGroups();
      unsubChannels();
      unsubFollowed();
    };
  }, [firebaseUser?.uid, firebaseUser?.emailVerified, Boolean(publicProfile)]);

  // Respect showPresence privacy setting on tab visibility changes
  useEffect(() => {
    if (!firebaseUser || !firebaseUser.emailVerified || !publicProfile) return;
    const uid = firebaseUser.uid;

    const handleVisibility = () => {
      const nextOnline = showPresence && document.visibilityState === 'visible';
      void setOnlineStatus(uid, nextOnline);
    };
    document.addEventListener('visibilitychange', handleVisibility);
    return () => document.removeEventListener('visibilitychange', handleVisibility);
  }, [firebaseUser?.uid, firebaseUser?.emailVerified, Boolean(publicProfile), showPresence]);

  // Fetch and cache public profiles for friends, pending peers, status authors, and group members
  useEffect(() => {
    if (!firebaseUser || !publicProfile) return;

    const neededUids = Array.from(
      new Set([
        ...friendUids,
        ...incomingRequests.map((r) => r.fromUid),
        ...outgoingRequests.map((r) => r.toUid),
        ...statuses.map((s) => s.authorUid),
        ...groups.flatMap((g) => g.memberUids),
      ])
    ).filter((id) => id && id !== firebaseUser.uid && !userProfilesMap[id]);

    if (neededUids.length === 0) return;

    let cancelled = false;
    Promise.all(neededUids.map((id) => getPublicUser(id))).then((results) => {
      if (cancelled) return;
      setUserProfilesMap((prev) => {
        const next = { ...prev };
        results.forEach((profile) => {
          if (profile) next[profile.uid] = profile;
        });
        return next;
      });
    });

    return () => {
      cancelled = true;
    };
  }, [
    friendUids,
    incomingRequests,
    outgoingRequests,
    statuses,
    groups,
    firebaseUser?.uid,
    Boolean(publicProfile),
  ]);

  // Subscribe to real-time messages for the selected 1-to-1 conversation
  useEffect(() => {
    if (!firebaseUser || !selectedConversationId) {
      setActiveMessages([]);
      return;
    }

    const unsub = subscribeToMessages(selectedConversationId, firebaseUser.uid, (msgs) => {
      setActiveMessages(msgs);
    });

    return () => unsub();
  }, [firebaseUser?.uid, selectedConversationId]);

  // Notify followers in real time when a followed channel publishes a new post
  useEffect(() => {
    if (!publicProfile || channels.length === 0) return;

    const prevMap = prevChannelPostMsRef.current;
    if (!channelsInitializedRef.current) {
      channels.forEach((c) => {
        prevMap[c.id] = c.lastPostAt ? c.lastPostAt.toMillis() : 0;
      });
      channelsInitializedRef.current = true;
      return;
    }

    channels.forEach((c) => {
      const nextMs = c.lastPostAt ? c.lastPostAt.toMillis() : 0;
      const prevMs = prevMap[c.id] || 0;
      if (
        nextMs > prevMs &&
        followedChannelsMap[c.id] &&
        !c.adminUids.includes(publicProfile.uid)
      ) {
        setChannelToast({
          channelName: c.name,
          preview: c.lastPostText || 'Published a new channel update',
        });
      }
      prevMap[c.id] = nextMs;
    });
  }, [channels, followedChannelsMap, publicProfile?.uid]);

  useEffect(() => {
    if (!channelToast) return;
    const timer = window.setTimeout(() => setChannelToast(null), 5000);
    return () => window.clearTimeout(timer);
  }, [channelToast]);

  const friends = useMemo(
    () => friendUids.map((id) => userProfilesMap[id]).filter((u): u is PublicUser => Boolean(u)),
    [friendUids, userProfilesMap]
  );

  const selectedConversation = useMemo(
    () => conversations.find((c) => c.id === selectedConversationId) || null,
    [conversations, selectedConversationId]
  );

  const selectedPeerUser = useMemo(() => {
    if (!selectedConversation || !firebaseUser) return null;
    const peerUid = selectedConversation.participants.find((id) => id !== firebaseUser.uid);
    if (!peerUid || !friendUids.includes(peerUid)) return null;
    return userProfilesMap[peerUid] || null;
  }, [selectedConversation, firebaseUser, friendUids, userProfilesMap]);

  const unreadGroupsCount = useMemo(() => {
    if (!publicProfile) return 0;
    return groups.filter((g) => {
      const pref = chatPrefsMap[g.id];
      if (pref?.isMuted || pref?.isArchived) return false;
      if (!g.lastMessageAt) return false;
      const lastMsgMs = g.lastMessageAt.toMillis();
      const lastReadMs = g.readBy?.[publicProfile.uid]
        ? g.readBy[publicProfile.uid].toMillis()
        : 0;
      return lastMsgMs > lastReadMs;
    }).length;
  }, [groups, publicProfile, chatPrefsMap]);

  const unreadChannelsCount = useMemo(() => {
    return channels.filter((c) => {
      const followed = followedChannelsMap[c.id];
      if (!followed || !c.lastPostAt) return false;
      const lastPostMs = c.lastPostAt.toMillis();
      const lastReadMs = followed.lastReadAt ? followed.lastReadAt.toMillis() : 0;
      return lastPostMs > lastReadMs;
    }).length;
  }, [channels, followedChannelsMap]);

  const handleOpenConversation = (conversationId: string) => {
    setSelectedConversationId(conversationId);
    setActiveSection('chats');
    setChatsViewMode('messages');
    setMobileChatOpen(true);
  };

  const handleOpenChatWithFriend = (friendUid: string) => {
    if (!firebaseUser) return;
    const pairId = getCanonicalPairId(firebaseUser.uid, friendUid);
    handleOpenConversation(pairId);
  };

  const handleAcceptRequest = async (request: FriendRequestDoc) => {
    const convId = await acceptFriendRequest(request);
    setSelectedConversationId(convId);
  };

  const handleSignOut = async () => {
    if (firebaseUser) {
      await setOnlineStatus(firebaseUser.uid, false);
    }
    await signOut(auth);
    setEntryView('welcome');
  };

  let route: AppRoute = 'welcome';
  if (!authReady || (firebaseUser && !profileChecked)) {
    return (
      <div className="min-h-screen bg-[#07080F] text-slate-300 flex items-center justify-center text-sm">
        Connecting to CIRCLE CHAT...
      </div>
    );
  }

  if (!firebaseUser) {
    route = entryView;
  } else if (!firebaseUser.emailVerified) {
    route = 'verify-email';
  } else if (!publicProfile) {
    route = 'onboarding';
  } else {
    route = 'app';
  }

  const hideMobileChrome =
    (activeSection === 'chats' && chatsViewMode === 'messages' && mobileChatOpen) ||
    (activeSection === 'groups' && mobileGroupOpen) ||
    (activeSection === 'channels' && mobileChannelOpen);

  return (
    <>
      {route === 'welcome' && (
        <WelcomePage
          onGetStarted={(mode) => {
            setAuthMode(mode);
            setEntryView('auth');
          }}
        />
      )}

      {route === 'auth' && (
        <AuthPage
          initialMode={authMode}
          onBack={() => setEntryView('welcome')}
          onPendingRegisterProfile={(draft) => setPendingRegisterDraft(draft)}
        />
      )}

      {route === 'verify-email' && firebaseUser && (
        <VerifyEmailCard
          firebaseUser={firebaseUser}
          onVerified={async () => {
            const profile = await getPublicUser(firebaseUser.uid);
            setPublicProfile(profile);
          }}
        />
      )}

      {route === 'onboarding' && firebaseUser && (
        <OnboardingCard
          firebaseUser={firebaseUser}
          initialDraft={pendingRegisterDraft}
          onComplete={(profile) => {
            setPublicProfile(profile);
            setPendingRegisterDraft(null);
          }}
        />
      )}

      {route === 'app' && publicProfile && (
        <>
          <AppShell
            currentUser={publicProfile}
            activeSection={activeSection}
            onSelectSection={(sec) => {
              setActiveSection(sec);
              if (sec === 'chats') {
                setChatsViewMode('messages');
              } else {
                setMobileChatOpen(false);
              }
              if (sec !== 'groups') setMobileGroupOpen(false);
              if (sec !== 'channels') setMobileChannelOpen(false);
            }}
            incomingRequestsCount={incomingRequests.length}
            unreadGroupsCount={unreadGroupsCount}
            unreadChannelsCount={unreadChannelsCount}
            hideMobileChrome={hideMobileChrome}
            onSignOut={handleSignOut}
          >
            {activeSection === 'chats' &&
              (chatsViewMode === 'friends' ? (
                <FriendsView
                  friends={friends}
                  incomingRequests={incomingRequests}
                  outgoingRequests={outgoingRequests}
                  userProfilesMap={userProfilesMap}
                  onOpenAddFriend={() => setShowAddFriendModal(true)}
                  onAcceptRequest={handleAcceptRequest}
                  onRejectRequest={rejectOrCancelFriendRequest}
                  onCancelRequest={rejectOrCancelFriendRequest}
                  onRemoveFriend={(friendUid) => removeFriend(publicProfile.uid, friendUid)}
                  onOpenChatWithFriend={handleOpenChatWithFriend}
                  onBackToChats={() => setChatsViewMode('messages')}
                />
              ) : (
                <div className="h-full flex">
                  <div
                    className={`${
                      mobileChatOpen ? 'hidden md:block' : 'block'
                    } w-full md:w-80 lg:w-96 shrink-0 h-full`}
                  >
                    <ChatListPane
                      conversations={conversations}
                      friends={friends}
                      currentUserId={publicProfile.uid}
                      selectedConversationId={selectedConversationId}
                      incomingRequestsCount={incomingRequests.length}
                      chatPrefsMap={chatPrefsMap}
                      onSelectConversation={handleOpenConversation}
                      onOpenAddFriend={() => setShowAddFriendModal(true)}
                      onOpenFriends={() => {
                        setMobileChatOpen(false);
                        setChatsViewMode('friends');
                      }}
                    />
                  </div>

                  <div
                    className={`${
                      mobileChatOpen ? 'block' : 'hidden md:block'
                    } flex-1 min-w-0 h-full`}
                  >
                    <ChatWindow
                      conversation={selectedConversation}
                      peerUser={selectedPeerUser}
                      currentUser={publicProfile}
                      messages={activeMessages}
                      readReceiptsEnabled={readReceiptsEnabled}
                      chatPref={selectedConversationId ? chatPrefsMap[selectedConversationId] : undefined}
                      onBackMobile={() => setMobileChatOpen(false)}
                      onOpenAddFriend={() => setShowAddFriendModal(true)}
                      onForwardMessage={(payload) => setForwardPayload(payload)}
                    />
                  </div>
                </div>
              ))}

            {activeSection === 'status' && (
              <StatusView
                currentUser={publicProfile}
                email={firebaseUser?.email}
                friends={friends}
                statuses={statuses}
                userProfilesMap={userProfilesMap}
                readReceiptsEnabled={readReceiptsEnabled}
              />
            )}

            {activeSection === 'groups' && (
              <GroupsView
                currentUser={publicProfile}
                friends={friends}
                groups={groups}
                userProfilesMap={userProfilesMap}
                chatPrefsMap={chatPrefsMap}
                readReceiptsEnabled={readReceiptsEnabled}
                onMobileChatVisibilityChange={setMobileGroupOpen}
                onForwardMessage={(payload) => setForwardPayload(payload)}
              />
            )}

            {activeSection === 'channels' && (
              <ChannelsView
                currentUser={publicProfile}
                channels={channels}
                followedMap={followedChannelsMap}
                onMobileChannelVisibilityChange={setMobileChannelOpen}
              />
            )}

            {activeSection === 'profile' && (
              <ProfileView
                currentUser={publicProfile}
                privateUser={privateUser}
                email={firebaseUser?.email}
                onSignOut={handleSignOut}
              />
            )}
          </AppShell>

          <AddFriendModal
            open={showAddFriendModal}
            onClose={() => setShowAddFriendModal(false)}
            currentUser={publicProfile}
            friendUids={friendUids}
            incomingRequests={incomingRequests}
            outgoingRequests={outgoingRequests}
          />

          <ForwardMessageModal
            open={Boolean(forwardPayload)}
            onClose={() => setForwardPayload(null)}
            currentUser={publicProfile}
            friends={friends}
            groups={groups}
            payload={forwardPayload}
          />

          {channelToast && (
            <div className="fixed top-4 right-4 z-50 max-w-xs rounded-xl bg-[#0D111E] border border-cyan-500/40 shadow-xl px-4 py-3 flex items-start gap-3">
              <Bell className="w-4 h-4 text-cyan-400 shrink-0 mt-0.5" />
              <div className="min-w-0 flex-1">
                <p className="text-xs font-semibold text-white truncate">
                  {channelToast.channelName}
                </p>
                <p className="text-xs text-slate-300 truncate mt-0.5">{channelToast.preview}</p>
              </div>
              <button
                type="button"
                onClick={() => setChannelToast(null)}
                className="text-slate-400 hover:text-white cursor-pointer"
                aria-label="Dismiss notification"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
        </>
      )}

      <OfflineIndicator />
    </>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <CircleChatApp />
    </ErrorBoundary>
  );
}
