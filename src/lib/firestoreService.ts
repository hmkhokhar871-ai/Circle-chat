import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  increment,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
  Unsubscribe,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from './firebase';
import {
  ChannelDoc,
  ChannelPostDoc,
  ChatMessageDoc,
  ConversationDoc,
  FollowedChannelDoc,
  FriendRequestDoc,
  GroupDoc,
  GroupMessageDoc,
  MessageReplyPreview,
  PrivateUserDoc,
  PublicUser,
  ReactionEmoji,
  StatusDoc,
  StatusPrivacyMode,
  StatusViewDoc,
  UserChatPrefDoc,
} from '../types/chat';

export const USERNAME_REGEX = /^[a-z0-9_]{3,20}$/;

export function normalizeUsername(raw: string): string {
  return raw.trim().toLowerCase().replace(/^@/, '');
}

export function getCanonicalPairId(uidA: string, uidB: string): string {
  return uidA < uidB ? `${uidA}_${uidB}` : `${uidB}_${uidA}`;
}

export function formatTimestamp(ts?: Timestamp | null): string {
  if (!ts) return 'Sending...';
  const date = ts.toDate();
  const now = new Date();
  const isSameDay =
    date.getFullYear() === now.getFullYear() &&
    date.getMonth() === now.getMonth() &&
    date.getDate() === now.getDate();

  if (isSameDay) {
    return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
  }
  return date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

export async function checkUsernameAvailable(rawUsername: string): Promise<boolean> {
  const username = normalizeUsername(rawUsername);
  if (!USERNAME_REGEX.test(username)) return false;
  const path = `usernames/${username}`;
  try {
    const snap = await getDoc(doc(db, 'usernames', username));
    return !snap.exists();
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, path);
  }
}

export async function getPublicUser(uid: string): Promise<PublicUser | null> {
  const path = `users_public/${uid}`;
  try {
    const snap = await getDoc(doc(db, 'users_public', uid));
    if (!snap.exists()) return null;
    return snap.data() as PublicUser;
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, path);
  }
}

export async function createAccountProfile(params: {
  uid: string;
  name: string;
  username: string;
  email: string;
  avatarUrl?: string;
  bio?: string;
}): Promise<PublicUser> {
  const username = normalizeUsername(params.username);
  if (!USERNAME_REGEX.test(username)) {
    throw new Error('Username must be 3–20 lowercase letters, numbers, or underscores.');
  }

  const trimmedName = params.name.trim().slice(0, 60);
  if (!trimmedName) {
    throw new Error('Display name is required.');
  }

  const available = await checkUsernameAvailable(username);
  if (!available) {
    throw new Error(`@${username} is already taken. Choose another username.`);
  }

  const batch = writeBatch(db);
  const now = serverTimestamp();

  batch.set(doc(db, 'usernames', username), {
    uid: params.uid,
    username,
    createdAt: now,
  });

  const publicProfilePayload = {
    uid: params.uid,
    username,
    name: trimmedName,
    avatarUrl: (params.avatarUrl || '').slice(0, 80000),
    bio: (params.bio || '').trim().slice(0, 180),
    isOnline: true,
    lastSeen: now,
    createdAt: now,
  };

  batch.set(doc(db, 'users_public', params.uid), publicProfilePayload);

  batch.set(doc(db, 'users_private', params.uid), {
    uid: params.uid,
    email: params.email.trim().slice(0, 254),
    updatedAt: now,
  });

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `users_public/${params.uid}`);
  }

  const created = await getPublicUser(params.uid);
  if (!created) {
    throw new Error('Profile created, but failed to load profile data.');
  }
  return created;
}

export async function updatePublicProfile(params: {
  uid: string;
  name: string;
  username: string;
  previousUsername: string;
  bio: string;
  avatarUrl: string;
  isOnline: boolean;
}): Promise<void> {
  const nextUsername = normalizeUsername(params.username);
  const prevUsername = normalizeUsername(params.previousUsername);

  if (!USERNAME_REGEX.test(nextUsername)) {
    throw new Error('Username must be 3–20 lowercase letters, numbers, or underscores.');
  }
  const trimmedName = params.name.trim().slice(0, 60);
  if (!trimmedName) {
    throw new Error('Display name cannot be empty.');
  }

  if (nextUsername !== prevUsername) {
    const available = await checkUsernameAvailable(nextUsername);
    if (!available) {
      throw new Error(`@${nextUsername} is already taken.`);
    }
  }

  const batch = writeBatch(db);
  const now = serverTimestamp();

  if (nextUsername !== prevUsername) {
    batch.set(doc(db, 'usernames', nextUsername), {
      uid: params.uid,
      username: nextUsername,
      createdAt: now,
    });
    batch.delete(doc(db, 'usernames', prevUsername));
  }

  batch.update(doc(db, 'users_public', params.uid), {
    username: nextUsername,
    name: trimmedName,
    bio: params.bio.trim().slice(0, 180),
    avatarUrl: params.avatarUrl.trim().slice(0, 80000),
    isOnline: params.isOnline,
    lastSeen: now,
  });

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `users_public/${params.uid}`);
  }
}

export async function setOnlineStatus(uid: string, isOnline: boolean): Promise<void> {
  try {
    await updateDoc(doc(db, 'users_public', uid), {
      isOnline,
      lastSeen: serverTimestamp(),
    });
  } catch {
    // Presence update failure on unload is non-fatal
  }
}

export async function findUserByExactQuery(rawQuery: string): Promise<PublicUser | null> {
  const cleaned = rawQuery.trim();
  if (!cleaned) return null;

  // 1. Try exact username lookup if valid handle format (with or without leading @)
  const possibleUsername = normalizeUsername(cleaned);
  if (USERNAME_REGEX.test(possibleUsername) && !cleaned.startsWith(' ') && cleaned.length <= 21) {
    try {
      const unameSnap = await getDoc(doc(db, 'usernames', possibleUsername));
      if (unameSnap.exists()) {
        const uid = (unameSnap.data() as { uid: string }).uid;
        return await getPublicUser(uid);
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.GET, `usernames/${possibleUsername}`);
    }
  }

  // 2. Try exact User ID lookup
  if (/^[a-zA-Z0-9_-]{1,128}$/.test(cleaned)) {
    return await getPublicUser(cleaned);
  }

  return null;
}

export async function sendFriendRequest(fromUid: string, toUid: string): Promise<void> {
  if (!fromUid || !toUid) {
    throw new Error('Invalid user identifiers.');
  }
  if (fromUid === toUid) {
    throw new Error('You cannot send a friend request to yourself.');
  }

  const friendSnap = await getDoc(doc(db, 'users_public', fromUid, 'friends', toUid));
  if (friendSnap.exists()) {
    throw new Error('You are already friends with this user.');
  }

  const pairId = getCanonicalPairId(fromUid, toUid);
  const existingReq = await getDoc(doc(db, 'friend_requests', pairId));
  if (existingReq.exists()) {
    const data = existingReq.data() as FriendRequestDoc;
    if (data.fromUid === fromUid) {
      throw new Error('You already sent a friend request to this user.');
    }
    throw new Error('This user already sent you a friend request. Check Pending Requests to accept it.');
  }

  try {
    await setDoc(doc(db, 'friend_requests', pairId), {
      fromUid,
      toUid,
      status: 'pending',
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `friend_requests/${pairId}`);
  }
}

export async function acceptFriendRequest(request: FriendRequestDoc): Promise<string> {
  const pairId = getCanonicalPairId(request.fromUid, request.toUid);
  const participants = [request.fromUid, request.toUid].sort();
  const convRef = doc(db, 'conversations', pairId);
  const existingConv = await getDoc(convRef);

  const batch = writeBatch(db);
  const now = serverTimestamp();

  batch.set(doc(db, 'users_public', request.fromUid, 'friends', request.toUid), {
    friendUid: request.toUid,
    createdAt: now,
  });

  batch.set(doc(db, 'users_public', request.toUid, 'friends', request.fromUid), {
    friendUid: request.fromUid,
    createdAt: now,
  });

  if (!existingConv.exists()) {
    batch.set(convRef, {
      id: pairId,
      participants,
      lastMessageText: '',
      updatedAt: now,
      createdAt: now,
    });
  }

  batch.delete(doc(db, 'friend_requests', pairId));

  try {
    await batch.commit();
    return pairId;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `friend_requests/${pairId}`);
  }
}

export async function rejectOrCancelFriendRequest(requestId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'friend_requests', requestId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `friend_requests/${requestId}`);
  }
}

export async function removeFriend(currentUid: string, friendUid: string): Promise<void> {
  const batch = writeBatch(db);
  batch.delete(doc(db, 'users_public', currentUid, 'friends', friendUid));
  batch.delete(doc(db, 'users_public', friendUid, 'friends', currentUid));
  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `users_public/${currentUid}/friends/${friendUid}`);
  }
}

function sanitizeReplyPreview(replyTo?: MessageReplyPreview): MessageReplyPreview | undefined {
  if (!replyTo) return undefined;
  const senderName = replyTo.senderName.trim().slice(0, 60) || 'User';
  const previewText = replyTo.previewText.trim().slice(0, 200) || 'Message';
  return {
    messageId: replyTo.messageId,
    senderId: replyTo.senderId,
    senderName,
    previewText,
    ...(replyTo.kind ? { kind: replyTo.kind } : {}),
  };
}

export async function sendTextMessage(params: {
  conversationId: string;
  senderId: string;
  participants: string[];
  kind?: 'text' | 'image' | 'video';
  text?: string;
  mediaUrl?: string;
  replyTo?: MessageReplyPreview;
  forwarded?: boolean;
}): Promise<void> {
  const kind = params.kind || 'text';
  const trimmed = (params.text || '').trim().slice(0, 2000);
  const trimmedMedia = (params.mediaUrl || '').trim().slice(0, 850000);
  if (kind === 'text' && !trimmed) return;
  if ((kind === 'image' || kind === 'video') && !trimmedMedia) return;

  const messagesRef = collection(db, 'conversations', params.conversationId, 'messages');
  const newMsgRef = doc(messagesRef);
  const convRef = doc(db, 'conversations', params.conversationId);
  const now = serverTimestamp();

  const payload: Record<string, unknown> = {
    conversationId: params.conversationId,
    senderId: params.senderId,
    participants: params.participants,
    kind,
    createdAt: now,
  };
  if (trimmed) payload.text = trimmed;
  if (trimmedMedia) payload.mediaUrl = trimmedMedia;
  const cleanReply = sanitizeReplyPreview(params.replyTo);
  if (cleanReply) payload.replyTo = cleanReply;
  if (params.forwarded) payload.forwarded = true;

  const summary =
    kind === 'image'
      ? trimmed || 'Shared a photo'
      : kind === 'video'
        ? trimmed || 'Shared a video'
        : trimmed;

  const batch = writeBatch(db);
  batch.set(newMsgRef, payload);

  batch.update(convRef, {
    lastMessageText: summary.slice(0, 500),
    lastMessageSenderId: params.senderId,
    [`readBy.${params.senderId}`]: now,
    updatedAt: now,
  });

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `conversations/${params.conversationId}/messages`);
  }
}

export async function markConversationRead(conversationId: string, uid: string): Promise<void> {
  try {
    await updateDoc(doc(db, 'conversations', conversationId), {
      [`readBy.${uid}`]: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `conversations/${conversationId}`);
  }
}

export function subscribeToPublicUser(
  uid: string,
  onChange: (user: PublicUser | null) => void
): Unsubscribe {
  const path = `users_public/${uid}`;
  return onSnapshot(
    doc(db, 'users_public', uid),
    (snap) => {
      onChange(snap.exists() ? (snap.data() as PublicUser) : null);
    },
    (err) => handleFirestoreError(err, OperationType.GET, path)
  );
}

export function subscribeToFriends(
  uid: string,
  onChange: (friendUids: string[]) => void
): Unsubscribe {
  const path = `users_public/${uid}/friends`;
  return onSnapshot(
    collection(db, 'users_public', uid, 'friends'),
    (snap) => {
      onChange(snap.docs.map((d) => d.id));
    },
    (err) => handleFirestoreError(err, OperationType.LIST, path)
  );
}

export function subscribeToFriendRequests(
  uid: string,
  onChange: (incoming: FriendRequestDoc[], outgoing: FriendRequestDoc[]) => void
): Unsubscribe {
  let latestIncoming: FriendRequestDoc[] = [];
  let latestOutgoing: FriendRequestDoc[] = [];

  const qIn = query(collection(db, 'friend_requests'), where('toUid', '==', uid));
  const qOut = query(collection(db, 'friend_requests'), where('fromUid', '==', uid));

  const unsubIn = onSnapshot(
    qIn,
    (snap) => {
      latestIncoming = snap.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<FriendRequestDoc, 'id'>),
      }));
      onChange(latestIncoming, latestOutgoing);
    },
    (err) => handleFirestoreError(err, OperationType.LIST, 'friend_requests')
  );

  const unsubOut = onSnapshot(
    qOut,
    (snap) => {
      latestOutgoing = snap.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<FriendRequestDoc, 'id'>),
      }));
      onChange(latestIncoming, latestOutgoing);
    },
    (err) => handleFirestoreError(err, OperationType.LIST, 'friend_requests')
  );

  return () => {
    unsubIn();
    unsubOut();
  };
}

export function subscribeToConversations(
  uid: string,
  onChange: (conversations: ConversationDoc[]) => void
): Unsubscribe {
  const q = query(collection(db, 'conversations'), where('participants', 'array-contains', uid));
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs.map((d) => d.data() as ConversationDoc);
      list.sort((a, b) => {
        const ta = a.updatedAt ? a.updatedAt.toMillis() : 0;
        const tb = b.updatedAt ? b.updatedAt.toMillis() : 0;
        return tb - ta;
      });
      onChange(list);
    },
    (err) => handleFirestoreError(err, OperationType.LIST, 'conversations')
  );
}

export function subscribeToMessages(
  conversationId: string,
  uid: string,
  onChange: (messages: ChatMessageDoc[]) => void
): Unsubscribe {
  const path = `conversations/${conversationId}/messages`;
  const q = query(
    collection(db, 'conversations', conversationId, 'messages'),
    where('participants', 'array-contains', uid)
  );
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<ChatMessageDoc, 'id'>),
      }));
      list.sort((a, b) => {
        const ta = a.createdAt ? a.createdAt.toMillis() : Date.now();
        const tb = b.createdAt ? b.createdAt.toMillis() : Date.now();
        return ta - tb;
      });
      onChange(list);
    },
    (err) => handleFirestoreError(err, OperationType.LIST, path)
  );
}

// ============================================================
// PHASE 3: STATUS / STORIES
// ============================================================

export async function getPrivateUser(uid: string): Promise<PrivateUserDoc | null> {
  const path = `users_private/${uid}`;
  try {
    const snap = await getDoc(doc(db, 'users_private', uid));
    return snap.exists() ? (snap.data() as PrivateUserDoc) : null;
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, path);
  }
}

export async function updateStatusPrivacy(params: {
  uid: string;
  email: string;
  mode: StatusPrivacyMode;
  selectedUids: string[];
}): Promise<void> {
  const path = `users_private/${params.uid}`;
  const cleanUids = Array.from(new Set(params.selectedUids.filter(Boolean))).slice(0, 100);
  try {
    const ref = doc(db, 'users_private', params.uid);
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, {
        uid: params.uid,
        email: params.email.trim().slice(0, 254),
        statusPrivacyMode: params.mode,
        statusPrivacyUids: cleanUids,
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        statusPrivacyMode: params.mode,
        statusPrivacyUids: cleanUids,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export function computeVisibleStatusUids(params: {
  authorUid: string;
  friendUids: string[];
  privacyMode: StatusPrivacyMode;
  privacyUids: string[];
}): string[] {
  const friendSet = new Set(params.friendUids);
  let audience: string[] = [];

  if (params.privacyMode === 'only_selected') {
    audience = params.privacyUids.filter((id) => friendSet.has(id));
  } else if (params.privacyMode === 'hide_from') {
    const hidden = new Set(params.privacyUids);
    audience = params.friendUids.filter((id) => !hidden.has(id));
  } else {
    audience = [...params.friendUids];
  }

  return Array.from(new Set([params.authorUid, ...audience])).slice(0, 101);
}

export async function createStatus(params: {
  authorUid: string;
  kind: 'text' | 'image' | 'video';
  text?: string;
  mediaUrl?: string;
  bgColor?: string;
  privacyMode: StatusPrivacyMode;
  privacyUids: string[];
  friendUids: string[];
}): Promise<string> {
  const statusesCol = collection(db, 'statuses');
  const statusRef = doc(statusesCol);
  const visibleToUids = computeVisibleStatusUids({
    authorUid: params.authorUid,
    friendUids: params.friendUids,
    privacyMode: params.privacyMode,
    privacyUids: params.privacyUids,
  });

  const payload: Record<string, unknown> = {
    id: statusRef.id,
    authorUid: params.authorUid,
    kind: params.kind,
    privacyMode: params.privacyMode,
    visibleToUids,
    createdAt: serverTimestamp(),
    expiresAt: Timestamp.fromMillis(Date.now() + 24 * 60 * 60 * 1000),
  };

  if (params.text && params.text.trim()) {
    payload.text = params.text.trim().slice(0, 500);
  }
  if (params.mediaUrl && params.mediaUrl.trim()) {
    payload.mediaUrl = params.mediaUrl.trim().slice(0, 850000);
  }
  if (params.bgColor && params.bgColor.trim()) {
    payload.bgColor = params.bgColor.trim().slice(0, 40);
  }

  try {
    await setDoc(statusRef, payload);
    return statusRef.id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `statuses/${statusRef.id}`);
  }
}

export async function deleteStatus(statusId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'statuses', statusId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `statuses/${statusId}`);
  }
}

export async function recordStatusView(statusId: string, viewerUid: string): Promise<void> {
  const path = `statuses/${statusId}/views/${viewerUid}`;
  const viewRef = doc(db, 'statuses', statusId, 'views', viewerUid);
  try {
    const existing = await getDoc(viewRef);
    if (existing.exists()) return;
    await setDoc(viewRef, {
      viewerUid,
      viewedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function getStatusViewStatus(statusId: string, viewerUid: string): Promise<boolean> {
  try {
    const snap = await getDoc(doc(db, 'statuses', statusId, 'views', viewerUid));
    return snap.exists();
  } catch {
    return false;
  }
}

export function subscribeToStatuses(
  uid: string,
  onChange: (statuses: StatusDoc[]) => void
): Unsubscribe {
  const q = query(collection(db, 'statuses'), where('visibleToUids', 'array-contains', uid));
  return onSnapshot(
    q,
    (snap) => {
      const nowMs = Date.now();
      const active: StatusDoc[] = [];
      snap.docs.forEach((d) => {
        const data = d.data() as StatusDoc;
        const expMs = data.expiresAt ? data.expiresAt.toMillis() : 0;
        if (expMs > nowMs) {
          active.push(data);
        } else if (data.authorUid === uid) {
          // Clean up author's expired status automatically
          void deleteDoc(doc(db, 'statuses', d.id)).catch(() => {});
        }
      });
      active.sort((a, b) => {
        const ta = a.createdAt ? a.createdAt.toMillis() : Date.now();
        const tb = b.createdAt ? b.createdAt.toMillis() : Date.now();
        return ta - tb;
      });
      onChange(active);
    },
    (err) => handleFirestoreError(err, OperationType.LIST, 'statuses')
  );
}

export function subscribeToStatusViews(
  statusId: string,
  onChange: (views: StatusViewDoc[]) => void
): Unsubscribe {
  const path = `statuses/${statusId}/views`;
  return onSnapshot(
    collection(db, 'statuses', statusId, 'views'),
    (snap) => {
      const views = snap.docs.map((d) => d.data() as StatusViewDoc);
      views.sort((a, b) => {
        const ta = a.viewedAt ? a.viewedAt.toMillis() : 0;
        const tb = b.viewedAt ? b.viewedAt.toMillis() : 0;
        return tb - ta;
      });
      onChange(views);
    },
    (err) => handleFirestoreError(err, OperationType.LIST, path)
  );
}

// ============================================================
// PHASE 3: GROUP CHATS
// ============================================================

export async function createGroup(params: {
  creatorUid: string;
  name: string;
  description?: string;
  avatarUrl?: string;
  memberUids: string[];
}): Promise<string> {
  const trimmedName = params.name.trim().slice(0, 60);
  if (!trimmedName) {
    throw new Error('Group name is required.');
  }

  const groupRef = doc(collection(db, 'groups'));
  const cleanMembers = Array.from(new Set([params.creatorUid, ...params.memberUids])).slice(0, 50);
  const now = serverTimestamp();

  const payload: Record<string, unknown> = {
    id: groupRef.id,
    name: trimmedName,
    creatorUid: params.creatorUid,
    adminUids: [params.creatorUid],
    memberUids: cleanMembers,
    lastMessageText: '',
    readBy: { [params.creatorUid]: now },
    createdAt: now,
    updatedAt: now,
  };

  if (params.description && params.description.trim()) {
    payload.description = params.description.trim().slice(0, 240);
  }
  if (params.avatarUrl && params.avatarUrl.trim()) {
    payload.avatarUrl = params.avatarUrl.trim().slice(0, 250000);
  }

  try {
    await setDoc(groupRef, payload);
    return groupRef.id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `groups/${groupRef.id}`);
  }
}

export async function updateGroupDetails(params: {
  groupId: string;
  name: string;
  description: string;
  avatarUrl?: string;
}): Promise<void> {
  const trimmedName = params.name.trim().slice(0, 60);
  if (!trimmedName) {
    throw new Error('Group name cannot be empty.');
  }
  const updateData: Record<string, unknown> = {
    name: trimmedName,
    description: params.description.trim().slice(0, 240),
    updatedAt: serverTimestamp(),
  };
  if (params.avatarUrl !== undefined) {
    updateData.avatarUrl = params.avatarUrl.trim().slice(0, 250000);
  }
  try {
    await updateDoc(doc(db, 'groups', params.groupId), updateData);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `groups/${params.groupId}`);
  }
}

export async function addGroupMember(group: GroupDoc, memberUid: string): Promise<void> {
  if (group.memberUids.includes(memberUid)) return;
  if (group.memberUids.length >= 50) {
    throw new Error('Groups support up to 50 members.');
  }
  const nextMembers = [...group.memberUids, memberUid];
  try {
    await updateDoc(doc(db, 'groups', group.id), {
      memberUids: nextMembers,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `groups/${group.id}`);
  }
}

export async function removeGroupMember(group: GroupDoc, targetUid: string): Promise<void> {
  if (targetUid === group.creatorUid) {
    throw new Error('The group creator cannot be removed.');
  }
  const nextMembers = group.memberUids.filter((id) => id !== targetUid);
  const nextAdmins = group.adminUids.filter((id) => id !== targetUid);
  try {
    await updateDoc(doc(db, 'groups', group.id), {
      memberUids: nextMembers,
      adminUids: nextAdmins,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `groups/${group.id}`);
  }
}

export async function toggleGroupAdmin(group: GroupDoc, targetUid: string): Promise<void> {
  if (targetUid === group.creatorUid) {
    throw new Error('The group creator is always an admin.');
  }
  const isAdmin = group.adminUids.includes(targetUid);
  const nextAdmins = isAdmin
    ? group.adminUids.filter((id) => id !== targetUid)
    : Array.from(new Set([...group.adminUids, targetUid])).slice(0, 20);
  try {
    await updateDoc(doc(db, 'groups', group.id), {
      adminUids: nextAdmins,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `groups/${group.id}`);
  }
}

export async function leaveGroup(group: GroupDoc, currentUid: string): Promise<void> {
  if (currentUid === group.creatorUid) {
    throw new Error('Group creators cannot leave. Delete the group instead.');
  }
  const nextMembers = group.memberUids.filter((id) => id !== currentUid);
  const nextAdmins = group.adminUids.filter((id) => id !== currentUid);
  try {
    await updateDoc(doc(db, 'groups', group.id), {
      memberUids: nextMembers,
      adminUids: nextAdmins,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `groups/${group.id}`);
  }
}

export async function deleteGroup(groupId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'groups', groupId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `groups/${groupId}`);
  }
}

export async function sendGroupMessage(params: {
  groupId: string;
  senderId: string;
  senderName: string;
  senderAvatarUrl?: string;
  kind: 'text' | 'image' | 'video';
  text?: string;
  mediaUrl?: string;
  replyTo?: MessageReplyPreview;
  forwarded?: boolean;
}): Promise<void> {
  const groupRef = doc(db, 'groups', params.groupId);
  const groupSnap = await getDoc(groupRef);
  if (!groupSnap.exists()) {
    throw new Error('Group no longer exists.');
  }
  const groupData = groupSnap.data() as GroupDoc;

  const trimmedText = (params.text || '').trim().slice(0, 2000);
  const trimmedMedia = (params.mediaUrl || '').trim().slice(0, 850000);
  if (params.kind === 'text' && !trimmedText) return;
  if ((params.kind === 'image' || params.kind === 'video') && !trimmedMedia) {
    throw new Error('Media attachment is missing.');
  }

  const msgRef = doc(collection(db, 'groups', params.groupId, 'messages'));
  const now = serverTimestamp();

  const msgPayload: Record<string, unknown> = {
    groupId: params.groupId,
    senderId: params.senderId,
    senderName: params.senderName.trim().slice(0, 60) || 'Member',
    memberUids: groupData.memberUids,
    kind: params.kind,
    createdAt: now,
  };
  if (params.senderAvatarUrl) {
    msgPayload.senderAvatarUrl = params.senderAvatarUrl.slice(0, 80000);
  }
  if (trimmedText) {
    msgPayload.text = trimmedText;
  }
  if (trimmedMedia) {
    msgPayload.mediaUrl = trimmedMedia;
  }
  const cleanReply = sanitizeReplyPreview(params.replyTo);
  if (cleanReply) {
    msgPayload.replyTo = cleanReply;
  }
  if (params.forwarded) {
    msgPayload.forwarded = true;
  }

  const summary =
    params.kind === 'image'
      ? trimmedText || 'Shared a photo'
      : params.kind === 'video'
        ? trimmedText || 'Shared a video'
        : trimmedText;

  const batch = writeBatch(db);
  batch.set(msgRef, msgPayload);
  batch.update(groupRef, {
    lastMessageText: summary.slice(0, 500),
    lastMessageSenderName: params.senderName.trim().slice(0, 60) || 'Member',
    lastMessageAt: now,
    [`readBy.${params.senderId}`]: now,
    updatedAt: now,
  });

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `groups/${params.groupId}/messages`);
  }
}

export async function markGroupRead(groupId: string, uid: string): Promise<void> {
  try {
    await updateDoc(doc(db, 'groups', groupId), {
      [`readBy.${uid}`]: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `groups/${groupId}`);
  }
}

export function subscribeToGroups(
  uid: string,
  onChange: (groups: GroupDoc[]) => void
): Unsubscribe {
  const q = query(collection(db, 'groups'), where('memberUids', 'array-contains', uid));
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs.map((d) => d.data() as GroupDoc);
      list.sort((a, b) => {
        const ta = a.updatedAt ? a.updatedAt.toMillis() : 0;
        const tb = b.updatedAt ? b.updatedAt.toMillis() : 0;
        return tb - ta;
      });
      onChange(list);
    },
    (err) => handleFirestoreError(err, OperationType.LIST, 'groups')
  );
}

export function subscribeToGroupMessages(
  groupId: string,
  uid: string,
  onChange: (messages: GroupMessageDoc[]) => void
): Unsubscribe {
  const path = `groups/${groupId}/messages`;
  const q = query(
    collection(db, 'groups', groupId, 'messages'),
    where('memberUids', 'array-contains', uid)
  );
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<GroupMessageDoc, 'id'>),
      }));
      list.sort((a, b) => {
        const ta = a.createdAt ? a.createdAt.toMillis() : Date.now();
        const tb = b.createdAt ? b.createdAt.toMillis() : Date.now();
        return ta - tb;
      });
      onChange(list);
    },
    (err) => handleFirestoreError(err, OperationType.LIST, path)
  );
}

// ============================================================
// PHASE 3: CHANNELS
// ============================================================

export function normalizeChannelNameKey(rawName: string): string {
  return rawName
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 60);
}

export async function createChannel(params: {
  ownerUid: string;
  name: string;
  username: string;
  description?: string;
  avatarUrl?: string;
}): Promise<string> {
  const trimmedName = params.name.trim().slice(0, 60);
  const nameKey = normalizeChannelNameKey(trimmedName);
  const username = normalizeUsername(params.username);

  if (trimmedName.length < 2 || nameKey.length < 2) {
    throw new Error('Channel name must contain at least 2 letters or numbers.');
  }
  if (!USERNAME_REGEX.test(username)) {
    throw new Error('Channel username must be 3–20 lowercase letters, numbers, or underscores.');
  }

  const [unameSnap, nameSnap] = await Promise.all([
    getDoc(doc(db, 'channel_usernames', username)),
    getDoc(doc(db, 'channel_names', nameKey)),
  ]);

  if (unameSnap.exists()) {
    throw new Error(`Channel username @${username} is already taken.`);
  }
  if (nameSnap.exists()) {
    throw new Error(`Channel name "${trimmedName}" is already taken.`);
  }

  const channelRef = doc(collection(db, 'channels'));
  const now = serverTimestamp();

  const channelPayload: Record<string, unknown> = {
    id: channelRef.id,
    name: trimmedName,
    username,
    ownerUid: params.ownerUid,
    adminUids: [params.ownerUid],
    isPublic: true,
    followerCount: 0,
    createdAt: now,
    updatedAt: now,
  };
  if (params.description && params.description.trim()) {
    channelPayload.description = params.description.trim().slice(0, 240);
  }
  if (params.avatarUrl && params.avatarUrl.trim()) {
    channelPayload.avatarUrl = params.avatarUrl.trim().slice(0, 250000);
  }

  const batch = writeBatch(db);
  batch.set(doc(db, 'channel_usernames', username), {
    channelId: channelRef.id,
    username,
    ownerUid: params.ownerUid,
    createdAt: now,
  });
  batch.set(doc(db, 'channel_names', nameKey), {
    channelId: channelRef.id,
    nameKey,
    ownerUid: params.ownerUid,
    createdAt: now,
  });
  batch.set(channelRef, channelPayload);

  try {
    await batch.commit();
    return channelRef.id;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `channels/${channelRef.id}`);
  }
}

export async function followChannel(channelId: string, uid: string): Promise<void> {
  const followerRef = doc(db, 'channels', channelId, 'followers', uid);
  const existing = await getDoc(followerRef);
  if (existing.exists()) return;

  const now = serverTimestamp();
  const batch = writeBatch(db);
  batch.set(followerRef, {
    uid,
    createdAt: now,
  });
  batch.set(doc(db, 'users_public', uid, 'followed_channels', channelId), {
    channelId,
    lastReadAt: now,
    createdAt: now,
  });
  batch.update(doc(db, 'channels', channelId), {
    followerCount: increment(1),
    updatedAt: now,
  });

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `channels/${channelId}/followers/${uid}`);
  }
}

export async function unfollowChannel(channelId: string, uid: string): Promise<void> {
  const followerRef = doc(db, 'channels', channelId, 'followers', uid);
  const existing = await getDoc(followerRef);
  if (!existing.exists()) return;

  const batch = writeBatch(db);
  batch.delete(followerRef);
  batch.delete(doc(db, 'users_public', uid, 'followed_channels', channelId));
  batch.update(doc(db, 'channels', channelId), {
    followerCount: increment(-1),
    updatedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `channels/${channelId}/followers/${uid}`);
  }
}

export async function markChannelRead(uid: string, channelId: string): Promise<void> {
  const path = `users_public/${uid}/followed_channels/${channelId}`;
  try {
    const ref = doc(db, 'users_public', uid, 'followed_channels', channelId);
    const snap = await getDoc(ref);
    if (!snap.exists()) return;
    await updateDoc(ref, {
      lastReadAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function publishChannelPost(params: {
  channelId: string;
  authorId: string;
  authorName: string;
  kind: 'text' | 'image' | 'video';
  text?: string;
  mediaUrl?: string;
}): Promise<void> {
  const trimmedText = (params.text || '').trim().slice(0, 2000);
  const trimmedMedia = (params.mediaUrl || '').trim().slice(0, 850000);

  if (params.kind === 'text' && !trimmedText) return;
  if ((params.kind === 'image' || params.kind === 'video') && !trimmedMedia) {
    throw new Error('Media attachment is missing.');
  }

  const postRef = doc(collection(db, 'channels', params.channelId, 'posts'));
  const now = serverTimestamp();

  const postPayload: Record<string, unknown> = {
    channelId: params.channelId,
    authorId: params.authorId,
    authorName: params.authorName.trim().slice(0, 60) || 'Admin',
    kind: params.kind,
    isPublic: true,
    createdAt: now,
  };
  if (trimmedText) postPayload.text = trimmedText;
  if (trimmedMedia) postPayload.mediaUrl = trimmedMedia;

  const summary =
    params.kind === 'image'
      ? trimmedText || 'Posted a photo'
      : params.kind === 'video'
        ? trimmedText || 'Posted a video'
        : trimmedText;

  const batch = writeBatch(db);
  batch.set(postRef, postPayload);
  batch.update(doc(db, 'channels', params.channelId), {
    lastPostText: summary.slice(0, 500),
    lastPostAt: now,
    updatedAt: now,
  });

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `channels/${params.channelId}/posts`);
  }
}

export async function deleteChannelPost(channelId: string, postId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'channels', channelId, 'posts', postId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `channels/${channelId}/posts/${postId}`);
  }
}

export async function deleteChannel(channel: ChannelDoc): Promise<void> {
  const nameKey = normalizeChannelNameKey(channel.name);
  const batch = writeBatch(db);
  batch.delete(doc(db, 'channels', channel.id));
  batch.delete(doc(db, 'channel_usernames', channel.username));
  if (nameKey.length >= 2) {
    batch.delete(doc(db, 'channel_names', nameKey));
  }
  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `channels/${channel.id}`);
  }
}

export function subscribeToPublicChannels(onChange: (channels: ChannelDoc[]) => void): Unsubscribe {
  const q = query(collection(db, 'channels'), where('isPublic', '==', true));
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs.map((d) => d.data() as ChannelDoc);
      list.sort((a, b) => {
        const ta = a.lastPostAt ? a.lastPostAt.toMillis() : a.updatedAt ? a.updatedAt.toMillis() : 0;
        const tb = b.lastPostAt ? b.lastPostAt.toMillis() : b.updatedAt ? b.updatedAt.toMillis() : 0;
        return tb - ta;
      });
      onChange(list);
    },
    (err) => handleFirestoreError(err, OperationType.LIST, 'channels')
  );
}

export function subscribeToFollowedChannels(
  uid: string,
  onChange: (followed: Record<string, FollowedChannelDoc>) => void
): Unsubscribe {
  const path = `users_public/${uid}/followed_channels`;
  return onSnapshot(
    collection(db, 'users_public', uid, 'followed_channels'),
    (snap) => {
      const map: Record<string, FollowedChannelDoc> = {};
      snap.docs.forEach((d) => {
        map[d.id] = d.data() as FollowedChannelDoc;
      });
      onChange(map);
    },
    (err) => handleFirestoreError(err, OperationType.LIST, path)
  );
}

export function subscribeToChannelPosts(
  channelId: string,
  onChange: (posts: ChannelPostDoc[]) => void
): Unsubscribe {
  const path = `channels/${channelId}/posts`;
  const q = query(collection(db, 'channels', channelId, 'posts'), where('isPublic', '==', true));
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<ChannelPostDoc, 'id'>),
      }));
      list.sort((a, b) => {
        const ta = a.createdAt ? a.createdAt.toMillis() : Date.now();
        const tb = b.createdAt ? b.createdAt.toMillis() : Date.now();
        return ta - tb;
      });
      onChange(list);
    },
    (err) => handleFirestoreError(err, OperationType.LIST, path)
  );
}

// ============================================================
// PRIVACY, REACTIONS, FORWARDING, PIN / ARCHIVE / MUTE PREFS
// ============================================================

export function subscribeToPrivateUser(
  uid: string,
  onChange: (priv: PrivateUserDoc | null) => void
): Unsubscribe {
  const path = `users_private/${uid}`;
  return onSnapshot(
    doc(db, 'users_private', uid),
    (snap) => {
      onChange(snap.exists() ? (snap.data() as PrivateUserDoc) : null);
    },
    (err) => handleFirestoreError(err, OperationType.GET, path)
  );
}

export async function updatePrivacyPreferences(params: {
  uid: string;
  email: string;
  readReceiptsEnabled: boolean;
  showPresence: boolean;
  statusPrivacyMode?: StatusPrivacyMode;
  statusPrivacyUids?: string[];
}): Promise<void> {
  const path = `users_private/${params.uid}`;
  const ref = doc(db, 'users_private', params.uid);
  const now = serverTimestamp();
  try {
    const snap = await getDoc(ref);
    const updatePayload: Record<string, unknown> = {
      readReceiptsEnabled: params.readReceiptsEnabled,
      showPresence: params.showPresence,
      updatedAt: now,
    };
    if (params.statusPrivacyMode) {
      updatePayload.statusPrivacyMode = params.statusPrivacyMode;
    }
    if (params.statusPrivacyUids) {
      updatePayload.statusPrivacyUids = Array.from(
        new Set(params.statusPrivacyUids.filter(Boolean))
      ).slice(0, 100);
    }

    if (!snap.exists()) {
      await setDoc(ref, {
        uid: params.uid,
        email: params.email.trim().slice(0, 254),
        ...updatePayload,
      });
    } else {
      await updateDoc(ref, updatePayload);
    }

    // Reflect online presence toggle on public profile immediately
    await updateDoc(doc(db, 'users_public', params.uid), {
      isOnline: params.showPresence,
      lastSeen: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export function subscribeToChatPrefs(
  uid: string,
  onChange: (prefs: Record<string, UserChatPrefDoc>) => void
): Unsubscribe {
  const path = `users_private/${uid}/chat_prefs`;
  return onSnapshot(
    collection(db, 'users_private', uid, 'chat_prefs'),
    (snap) => {
      const map: Record<string, UserChatPrefDoc> = {};
      snap.docs.forEach((d) => {
        map[d.id] = d.data() as UserChatPrefDoc;
      });
      onChange(map);
    },
    (err) => handleFirestoreError(err, OperationType.LIST, path)
  );
}

export async function updateChatPref(params: {
  uid: string;
  targetId: string;
  targetType: 'conversation' | 'group';
  currentPref?: UserChatPrefDoc;
  patch: Partial<Pick<UserChatPrefDoc, 'isPinned' | 'isArchived' | 'isMuted'>>;
}): Promise<void> {
  const path = `users_private/${params.uid}/chat_prefs/${params.targetId}`;
  const ref = doc(db, 'users_private', params.uid, 'chat_prefs', params.targetId);

  const nextPinned = params.patch.isPinned ?? params.currentPref?.isPinned ?? false;
  const nextArchived = params.patch.isArchived ?? params.currentPref?.isArchived ?? false;
  const nextMuted = params.patch.isMuted ?? params.currentPref?.isMuted ?? false;

  // Keep pin and archive mutually clean
  const resolvedPinned = params.patch.isArchived === true ? false : nextPinned;
  const resolvedArchived = params.patch.isPinned === true ? false : nextArchived;

  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, {
        targetId: params.targetId,
        targetType: params.targetType,
        isPinned: resolvedPinned,
        isArchived: resolvedArchived,
        isMuted: nextMuted,
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        isPinned: resolvedPinned,
        isArchived: resolvedArchived,
        isMuted: nextMuted,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function toggleConversationMessageReaction(params: {
  conversationId: string;
  messageId: string;
  uid: string;
  currentReactions?: Record<string, string>;
  emoji: ReactionEmoji;
}): Promise<void> {
  const path = `conversations/${params.conversationId}/messages/${params.messageId}`;
  const nextReactions: Record<string, string> = { ...(params.currentReactions || {}) };
  if (nextReactions[params.uid] === params.emoji) {
    delete nextReactions[params.uid];
  } else {
    nextReactions[params.uid] = params.emoji;
  }

  try {
    await updateDoc(doc(db, 'conversations', params.conversationId, 'messages', params.messageId), {
      reactions: nextReactions,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function toggleGroupMessageReaction(params: {
  groupId: string;
  messageId: string;
  uid: string;
  currentReactions?: Record<string, string>;
  emoji: ReactionEmoji;
}): Promise<void> {
  const path = `groups/${params.groupId}/messages/${params.messageId}`;
  const nextReactions: Record<string, string> = { ...(params.currentReactions || {}) };
  if (nextReactions[params.uid] === params.emoji) {
    delete nextReactions[params.uid];
  } else {
    nextReactions[params.uid] = params.emoji;
  }

  try {
    await updateDoc(doc(db, 'groups', params.groupId, 'messages', params.messageId), {
      reactions: nextReactions,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function forwardMessageToTargets(params: {
  sender: PublicUser;
  kind: 'text' | 'image' | 'video';
  text?: string;
  mediaUrl?: string;
  targetFriendUids: string[];
  targetGroupIds: string[];
}): Promise<void> {
  const safeText = (params.text || '').trim().slice(0, 2000);
  const safeMedia = (params.mediaUrl || '').trim().slice(0, 850000);
  const summary =
    params.kind === 'image'
      ? safeText || 'Forwarded a photo'
      : params.kind === 'video'
        ? safeText || 'Forwarded a video'
        : safeText;

  // Forward to selected 1-to-1 friends
  for (const friendUid of params.targetFriendUids) {
    const pairId = getCanonicalPairId(params.sender.uid, friendUid);
    const convRef = doc(db, 'conversations', pairId);
    const convSnap = await getDoc(convRef);
    const participants = convSnap.exists()
      ? (convSnap.data() as ConversationDoc).participants
      : [params.sender.uid, friendUid].sort();
    const now = serverTimestamp();

    const msgRef = doc(collection(db, 'conversations', pairId, 'messages'));
    const msgPayload: Record<string, unknown> = {
      conversationId: pairId,
      senderId: params.sender.uid,
      participants,
      kind: params.kind,
      forwarded: true,
      createdAt: now,
    };
    if (safeText) msgPayload.text = safeText;
    if (safeMedia) msgPayload.mediaUrl = safeMedia;

    const batch = writeBatch(db);
    if (!convSnap.exists()) {
      batch.set(convRef, {
        id: pairId,
        participants,
        lastMessageText: summary.slice(0, 500),
        lastMessageSenderId: params.sender.uid,
        readBy: { [params.sender.uid]: now },
        createdAt: now,
        updatedAt: now,
      });
    } else {
      batch.update(convRef, {
        lastMessageText: summary.slice(0, 500),
        lastMessageSenderId: params.sender.uid,
        [`readBy.${params.sender.uid}`]: now,
        updatedAt: now,
      });
    }
    batch.set(msgRef, msgPayload);

    try {
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `conversations/${pairId}/messages`);
    }
  }

  // Forward to selected groups
  for (const groupId of params.targetGroupIds) {
    await sendGroupMessage({
      groupId,
      senderId: params.sender.uid,
      senderName: params.sender.name,
      senderAvatarUrl: params.sender.avatarUrl,
      kind: params.kind,
      text: safeText,
      mediaUrl: safeMedia,
      forwarded: true,
    });
  }
}


