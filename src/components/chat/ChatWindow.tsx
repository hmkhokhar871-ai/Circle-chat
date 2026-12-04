import React, { useEffect, useRef, useState } from 'react';
import {
  Archive,
  ArchiveRestore,
  ArrowLeft,
  Bell,
  BellOff,
  Check,
  CheckCheck,
  Eye,
  Forward,
  Image as ImageIcon,
  Pin,
  PinOff,
  Reply,
  Send,
  Smile,
  UserPlus,
  Video,
  X,
} from 'lucide-react';
import {
  formatTimestamp,
  markConversationRead,
  sendTextMessage,
  toggleConversationMessageReaction,
  updateChatPref,
} from '../../lib/firestoreService';
import { uploadMediaFile } from '../../lib/storageService';
import {
  ChatMessageDoc,
  ConversationDoc,
  MESSAGE_REACTIONS,
  MessageReplyPreview,
  PublicUser,
  ReactionEmoji,
  UserChatPrefDoc,
} from '../../types/chat';
import { Avatar } from '../common/Avatar';
import { EmojiPickerPopover } from './EmojiPickerPopover';

interface ChatWindowProps {
  conversation: ConversationDoc | null;
  peerUser: PublicUser | null;
  currentUser: PublicUser;
  messages: ChatMessageDoc[];
  readReceiptsEnabled: boolean;
  chatPref?: UserChatPrefDoc;
  onBackMobile: () => void;
  onOpenAddFriend: () => void;
  onForwardMessage: (payload: {
    kind: 'text' | 'image' | 'video';
    text?: string;
    mediaUrl?: string;
  }) => void;
}

export const ChatWindow: React.FC<ChatWindowProps> = ({
  conversation,
  peerUser,
  currentUser,
  messages,
  readReceiptsEnabled,
  chatPref,
  onBackMobile,
  onOpenAddFriend,
  onForwardMessage,
}) => {
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [showEmojiPicker, setShowEmojiPicker] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);
  const [replyingTo, setReplyingTo] = useState<MessageReplyPreview | null>(null);
  const [selectedMessageId, setSelectedMessageId] = useState<string | null>(null);
  const [activeReactionMsgId, setActiveReactionMsgId] = useState<string | null>(null);
  const [seenInfoMsg, setSeenInfoMsg] = useState<ChatMessageDoc | null>(null);
  const [highlightedId, setHighlightedId] = useState<string | null>(null);
  const imageInputRef = useRef<HTMLInputElement | null>(null);
  const videoInputRef = useRef<HTMLInputElement | null>(null);
  const endRef = useRef<HTMLDivElement | null>(null);
  const messageRefs = useRef<Record<string, HTMLDivElement | null>>({});

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, conversation?.id]);

  useEffect(() => {
    setReplyingTo(null);
    setSelectedMessageId(null);
    setActiveReactionMsgId(null);
    setSeenInfoMsg(null);
  }, [conversation?.id]);

  useEffect(() => {
    if (!conversation || !peerUser || !readReceiptsEnabled) return;
    const lastMsg = messages[messages.length - 1];
    if (lastMsg && lastMsg.senderId === peerUser.uid) {
      const peerSentMs = lastMsg.createdAt ? lastMsg.createdAt.toMillis() : Date.now();
      const myReadMs = conversation.readBy?.[currentUser.uid]?.toMillis() || 0;
      if (peerSentMs > myReadMs) {
        void markConversationRead(conversation.id, currentUser.uid);
      }
    }
  }, [conversation?.id, messages.length, peerUser?.uid, currentUser.uid, readReceiptsEnabled]);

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

  const isPinned = Boolean(chatPref?.isPinned);
  const isMuted = Boolean(chatPref?.isMuted);
  const isArchived = Boolean(chatPref?.isArchived);

  const togglePref = (
    patch: Partial<Pick<UserChatPrefDoc, 'isPinned' | 'isArchived' | 'isMuted'>>
  ) => {
    if (!conversation) return;
    void updateChatPref({
      uid: currentUser.uid,
      targetId: conversation.id,
      targetType: 'conversation',
      currentPref: chatPref,
      patch,
    });
  };

  if (!conversation || !peerUser) {
    return (
      <div className="h-full flex flex-col items-center justify-center p-8 text-center bg-[#07080F]">
        <div className="max-w-sm space-y-3">
          <h2 className="font-display text-xl font-semibold text-white">
            Select a friend to chat
          </h2>
          <p className="text-sm text-slate-400">
            Accepted friends appear in your chat list. If your list is empty, click Add Friend to
            connect with someone.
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
      </div>
    );
  }

  const peerReadAt = conversation.readBy?.[peerUser.uid] || null;
  const peerReadAtMs = peerReadAt ? peerReadAt.toMillis() : 0;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const text = draft.trim();
    if (!text || sending) return;

    const currentReply = replyingTo || undefined;
    setSending(true);
    setSendError(null);
    setDraft('');
    setReplyingTo(null);
    setShowEmojiPicker(false);

    try {
      await sendTextMessage({
        conversationId: conversation.id,
        senderId: currentUser.uid,
        participants: conversation.participants,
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
    if (!file || !conversation) return;

    const currentReply = replyingTo || undefined;
    setSending(true);
    setSendError(null);
    setReplyingTo(null);
    setShowEmojiPicker(false);

    try {
      const uploaded = await uploadMediaFile(file, `chats/${conversation.id}`, kind);
      await sendTextMessage({
        conversationId: conversation.id,
        senderId: currentUser.uid,
        participants: conversation.participants,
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

  const handleReact = async (msg: ChatMessageDoc, emoji: ReactionEmoji) => {
    setActiveReactionMsgId(null);
    try {
      await toggleConversationMessageReaction({
        conversationId: conversation.id,
        messageId: msg.id,
        uid: currentUser.uid,
        currentReactions: msg.reactions,
        emoji,
      });
    } catch {
      // Handled by error boundary/console
    }
  };

  return (
    <div className="h-full flex flex-col bg-[#07080F]">
      {/* Chat Header with Pin / Mute / Archive */}
      <header className="h-16 shrink-0 px-4 sm:px-6 border-b border-slate-800 bg-[#0A0C16] flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={onBackMobile}
            aria-label="Back to chats"
            className="md:hidden min-h-[40px] min-w-[40px] -ml-2 flex items-center justify-center rounded-xl text-slate-300 hover:bg-slate-800 cursor-pointer"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>

          <Avatar
            src={peerUser.avatarUrl}
            name={peerUser.name}
            size="md"
            isOnline={peerUser.isOnline}
            showPresence
          />

          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <h2 className="font-display text-base font-semibold text-white truncate">
                {peerUser.name}
              </h2>
              {isMuted && <BellOff className="w-3.5 h-3.5 text-slate-400 shrink-0" />}
            </div>
            <p className="text-xs text-slate-400 truncate">
              @{peerUser.username} · {peerUser.isOnline ? 'Online' : 'Offline'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => togglePref({ isPinned: !isPinned })}
            title={isPinned ? 'Unpin chat' : 'Pin chat'}
            className={`p-2 rounded-lg text-xs cursor-pointer ${
              isPinned
                ? 'bg-cyan-500/15 text-cyan-300'
                : 'text-slate-400 hover:text-white hover:bg-slate-800'
            }`}
          >
            {isPinned ? <PinOff className="w-4 h-4" /> : <Pin className="w-4 h-4" />}
          </button>
          <button
            type="button"
            onClick={() => togglePref({ isMuted: !isMuted })}
            title={isMuted ? 'Unmute notifications' : 'Mute notifications'}
            className={`p-2 rounded-lg text-xs cursor-pointer ${
              isMuted
                ? 'bg-slate-800 text-amber-300'
                : 'text-slate-400 hover:text-white hover:bg-slate-800'
            }`}
          >
            {isMuted ? <Bell className="w-4 h-4" /> : <BellOff className="w-4 h-4" />}
          </button>
          <button
            type="button"
            onClick={() => togglePref({ isArchived: !isArchived })}
            title={isArchived ? 'Unarchive chat' : 'Archive chat'}
            className={`p-2 rounded-lg text-xs cursor-pointer ${
              isArchived
                ? 'bg-slate-800 text-cyan-300'
                : 'text-slate-400 hover:text-white hover:bg-slate-800'
            }`}
          >
            {isArchived ? (
              <ArchiveRestore className="w-4 h-4" />
            ) : (
              <Archive className="w-4 h-4" />
            )}
          </button>
        </div>
      </header>

      {/* Real-Time Messages */}
      <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-5 space-y-4">
        {messages.length === 0 ? (
          <div className="h-full flex items-center justify-center text-center">
            <p className="text-sm text-slate-500">
              You and {peerUser.name} are now friends. Send your first message below.
            </p>
          </div>
        ) : (
          messages.map((msg) => {
            const isOwn = msg.senderId === currentUser.uid;
            const sender = isOwn ? currentUser : peerUser;
            const msgMs = msg.createdAt ? msg.createdAt.toMillis() : 0;
            const isRead = readReceiptsEnabled && isOwn && msgMs > 0 && peerReadAtMs >= msgMs;
            const groupedReactions = groupReactions(msg.reactions);
            const showPicker = activeReactionMsgId === msg.id;

            return (
              <div
                key={msg.id}
                ref={(el) => {
                  messageRefs.current[msg.id] = el;
                }}
                className={`group flex items-end gap-2.5 rounded-xl transition-colors ${
                  highlightedId === msg.id ? 'bg-cyan-500/10 p-1 -m-1' : ''
                } ${isOwn ? 'flex-row-reverse' : 'flex-row'}`}
              >
                <Avatar src={sender.avatarUrl} name={sender.name} size="xs" />

                <div
                  className={`max-w-[78%] sm:max-w-[65%] flex flex-col ${
                    isOwn ? 'items-end' : 'items-start'
                  }`}
                >
                  <div className="flex items-center gap-2 mb-1 px-1">
                    <span className="text-[11px] font-medium text-slate-400">{sender.name}</span>
                  </div>

                  <div className="relative">
                    {/* Quick Action Bar */}
                    <div
                      className={`${
                        selectedMessageId === msg.id || showPicker ? 'flex' : 'hidden group-hover:flex'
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
                            senderName: sender.name,
                            previewText:
                              msg.text ||
                              (msg.kind === 'image' ? 'Photo' : msg.kind === 'video' ? 'Video' : 'Message'),
                            kind: msg.kind || 'text',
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
                            kind: msg.kind || 'text',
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
                      <div
                        className={`mb-1.5 inline-flex items-center gap-1 px-2 py-1 rounded-xl bg-[#0D111E] border border-slate-700 shadow-lg ${
                          isOwn ? 'float-right' : ''
                        }`}
                      >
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
                      className={`clear-both rounded-2xl px-4 py-2.5 border ${
                        isOwn
                          ? 'bg-blue-600 border-blue-500 text-white'
                          : 'bg-[#111526] border-slate-800 text-slate-100'
                      }`}
                    >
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
                          alt="Shared media"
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
                        className={`mt-1 flex items-center justify-end gap-1.5 text-[11px] font-mono ${
                          isOwn ? 'text-blue-100/80' : 'text-slate-500'
                        }`}
                      >
                        <span>{formatTimestamp(msg.createdAt)}</span>
                        {isOwn && (
                          <button
                            type="button"
                            onClick={() => setSeenInfoMsg(msg)}
                            title={
                              !readReceiptsEnabled
                                ? 'Read receipts off'
                                : isRead
                                  ? 'Seen — click for details'
                                  : 'Sent'
                            }
                            className="inline-flex items-center cursor-pointer"
                          >
                            {isRead ? (
                              <CheckCheck className="w-3.5 h-3.5 text-cyan-200" />
                            ) : (
                              <Check className="w-3.5 h-3.5" />
                            )}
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
              </div>
            );
          })
        )}
        <div ref={endRef} />
      </div>

      {/* Composer */}
      <div className="shrink-0 border-t border-slate-800 bg-[#0A0C16] p-3 sm:p-4 space-y-2">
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

        {sendError && <p className="text-xs text-rose-300 px-1">{sendError}</p>}

        <form onSubmit={handleSubmit} className="relative flex items-center gap-2">
          {showEmojiPicker && (
            <EmojiPickerPopover
              onSelect={(emoji) => setDraft((prev) => `${prev}${emoji}`)}
              onClose={() => setShowEmojiPicker(false)}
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
            className="min-h-[44px] min-w-[40px] flex items-center justify-center rounded-xl text-slate-400 hover:text-cyan-300 hover:bg-slate-800 transition-colors cursor-pointer"
          >
            <ImageIcon className="w-5 h-5" />
          </button>

          <button
            type="button"
            onClick={() => videoInputRef.current?.click()}
            disabled={sending}
            title="Send video"
            aria-label="Send video"
            className="min-h-[44px] min-w-[40px] flex items-center justify-center rounded-xl text-slate-400 hover:text-cyan-300 hover:bg-slate-800 transition-colors cursor-pointer"
          >
            <Video className="w-5 h-5" />
          </button>

          <button
            type="button"
            onClick={() => setShowEmojiPicker((v) => !v)}
            aria-label="Open emoji picker"
            className="min-h-[44px] min-w-[40px] flex items-center justify-center rounded-xl text-slate-400 hover:text-cyan-300 hover:bg-slate-800 transition-colors cursor-pointer"
          >
            <Smile className="w-5 h-5" />
          </button>

          <input
            type="text"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            placeholder={`Message ${peerUser.name}...`}
            className="flex-1 min-w-0 px-4 py-2.5 rounded-xl bg-[#101423] border border-slate-800 focus:border-cyan-400 focus:outline-none text-sm text-slate-100 placeholder:text-slate-500"
          />

          <button
            type="submit"
            disabled={!draft.trim() || sending}
            aria-label="Send message"
            className="min-h-[44px] px-4 flex items-center justify-center gap-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-sm font-medium disabled:opacity-50 transition-colors cursor-pointer"
          >
            <Send className="w-4 h-4" />
            <span className="hidden sm:inline">Send</span>
          </button>
        </form>
      </div>

      {/* Who Has Seen My Message Modal */}
      {seenInfoMsg && (
        <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4">
          <div className="w-full max-w-sm rounded-2xl bg-[#0D111E] border border-slate-800 shadow-2xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-800 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Eye className="w-4 h-4 text-cyan-400" />
                <h3 className="font-display text-sm font-semibold text-white">Message Info</h3>
              </div>
              <button
                type="button"
                onClick={() => setSeenInfoMsg(null)}
                className="p-1 rounded-lg text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-4">
              <div className="p-3 rounded-xl bg-[#07080F] border border-slate-800 text-xs text-slate-300">
                {seenInfoMsg.text || 'Media message'}
              </div>
              {!readReceiptsEnabled ? (
                <p className="text-xs text-slate-400">
                  Read receipts are turned off in your Profile Privacy settings.
                </p>
              ) : (
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <Avatar src={peerUser.avatarUrl} name={peerUser.name} size="sm" />
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-white truncate">{peerUser.name}</p>
                      <p className="text-[11px] font-mono text-slate-400">@{peerUser.username}</p>
                    </div>
                  </div>
                  {seenInfoMsg.createdAt && peerReadAtMs >= seenInfoMsg.createdAt.toMillis() ? (
                    <span className="text-xs text-cyan-300 font-mono">
                      Seen · {formatTimestamp(peerReadAt)}
                    </span>
                  ) : (
                    <span className="text-xs text-slate-500">Not seen yet</span>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
