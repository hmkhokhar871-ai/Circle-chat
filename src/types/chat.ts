import { Timestamp } from 'firebase/firestore';

export type AppRoute = 'welcome' | 'auth' | 'onboarding' | 'verify-email' | 'app';

export type AppSection = 'chats' | 'status' | 'groups' | 'channels' | 'profile';

export type StatusPrivacyMode = 'all_friends' | 'only_selected' | 'hide_from';

export const MESSAGE_REACTIONS = ['❤️', '😂', '👍', '😮', '😢'] as const;
export type ReactionEmoji = (typeof MESSAGE_REACTIONS)[number];

export interface MessageReplyPreview {
  messageId: string;
  senderId: string;
  senderName: string;
  previewText: string;
  kind?: 'text' | 'image' | 'video';
}

export interface PublicUser {
  uid: string;
  username: string;
  name: string;
  avatarUrl?: string;
  bio?: string;
  isOnline: boolean;
  lastSeen?: Timestamp | null;
  createdAt?: Timestamp | null;
}

export interface PrivateUserDoc {
  uid: string;
  email: string;
  statusPrivacyMode?: StatusPrivacyMode;
  statusPrivacyUids?: string[];
  readReceiptsEnabled?: boolean;
  showPresence?: boolean;
  updatedAt?: Timestamp | null;
}

export interface UserChatPrefDoc {
  targetId: string;
  targetType: 'conversation' | 'group';
  isPinned: boolean;
  isArchived: boolean;
  isMuted: boolean;
  updatedAt?: Timestamp | null;
}

export interface FriendRequestDoc {
  id: string;
  fromUid: string;
  toUid: string;
  status: 'pending';
  createdAt?: Timestamp | null;
}

export interface ConversationDoc {
  id: string;
  participants: string[];
  lastMessageText: string;
  lastMessageSenderId?: string;
  readBy?: Record<string, Timestamp>;
  updatedAt?: Timestamp | null;
  createdAt?: Timestamp | null;
}

export interface ChatMessageDoc {
  id: string;
  conversationId: string;
  senderId: string;
  participants: string[];
  kind?: 'text' | 'image' | 'video';
  text?: string;
  mediaUrl?: string;
  replyTo?: MessageReplyPreview;
  forwarded?: boolean;
  reactions?: Record<string, string>;
  createdAt?: Timestamp | null;
}

export interface StatusDoc {
  id: string;
  authorUid: string;
  kind: 'text' | 'image' | 'video';
  text?: string;
  mediaUrl?: string;
  bgColor?: string;
  privacyMode: StatusPrivacyMode;
  visibleToUids: string[];
  createdAt?: Timestamp | null;
  expiresAt: Timestamp;
}

export interface StatusViewDoc {
  viewerUid: string;
  viewedAt?: Timestamp | null;
}

export interface GroupDoc {
  id: string;
  name: string;
  description?: string;
  avatarUrl?: string;
  creatorUid: string;
  adminUids: string[];
  memberUids: string[];
  lastMessageText: string;
  lastMessageSenderName?: string;
  lastMessageAt?: Timestamp | null;
  readBy?: Record<string, Timestamp>;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface GroupMessageDoc {
  id: string;
  groupId: string;
  senderId: string;
  senderName: string;
  senderAvatarUrl?: string;
  memberUids: string[];
  kind: 'text' | 'image' | 'video';
  text?: string;
  mediaUrl?: string;
  replyTo?: MessageReplyPreview;
  forwarded?: boolean;
  reactions?: Record<string, string>;
  createdAt?: Timestamp | null;
}

export interface ChannelDoc {
  id: string;
  name: string;
  username: string;
  description?: string;
  avatarUrl?: string;
  ownerUid: string;
  adminUids: string[];
  isPublic: boolean;
  followerCount: number;
  lastPostText?: string;
  lastPostAt?: Timestamp | null;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface FollowedChannelDoc {
  channelId: string;
  lastReadAt?: Timestamp | null;
  createdAt?: Timestamp | null;
}

export interface ChannelPostDoc {
  id: string;
  channelId: string;
  authorId: string;
  authorName: string;
  kind: 'text' | 'image' | 'video';
  text?: string;
  mediaUrl?: string;
  isPublic: boolean;
  createdAt?: Timestamp | null;
}
