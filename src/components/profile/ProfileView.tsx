import React, { useEffect, useRef, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Copy,
  LogOut,
  QrCode,
  Save,
  Shield,
  Upload,
} from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import {
  updatePrivacyPreferences,
  updatePublicProfile,
} from '../../lib/firestoreService';
import { uploadMediaFile } from '../../lib/storageService';
import { PrivateUserDoc, PublicUser } from '../../types/chat';
import { Avatar } from '../common/Avatar';
import { PWAInstallButton } from '../common/PWAInstallButton';

interface ProfileViewProps {
  currentUser: PublicUser;
  privateUser: PrivateUserDoc | null;
  email?: string | null;
  onSignOut: () => void;
}

export const ProfileView: React.FC<ProfileViewProps> = ({
  currentUser,
  privateUser,
  email,
  onSignOut,
}) => {
  const [name, setName] = useState(currentUser.name);
  const [username, setUsername] = useState(currentUser.username);
  const [bio, setBio] = useState(currentUser.bio || '');
  const [avatarUrl, setAvatarUrl] = useState(currentUser.avatarUrl || '');
  const [isOnline, setIsOnline] = useState(currentUser.isOnline);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [saving, setSaving] = useState(false);
  const [savedBanner, setSavedBanner] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState(false);
  const avatarInputRef = useRef<HTMLInputElement>(null);

  // Privacy Settings State
  const [readReceiptsEnabled, setReadReceiptsEnabled] = useState(
    privateUser?.readReceiptsEnabled !== false
  );
  const [showPresence, setShowPresence] = useState(privateUser?.showPresence !== false);
  const [savingPrivacy, setSavingPrivacy] = useState(false);
  const [privacySaved, setPrivacySaved] = useState(false);
  const [privacyError, setPrivacyError] = useState<string | null>(null);

  useEffect(() => {
    if (!privateUser) return;
    setReadReceiptsEnabled(privateUser.readReceiptsEnabled !== false);
    setShowPresence(privateUser.showPresence !== false);
  }, [privateUser?.readReceiptsEnabled, privateUser?.showPresence]);

  const handleCopyUid = async () => {
    try {
      await navigator.clipboard.writeText(currentUser.uid);
      setCopiedId(true);
      window.setTimeout(() => setCopiedId(false), 1800);
    } catch {
      // Clipboard unavailable
    }
  };

  const handleUploadAvatar = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setError(null);
    setUploadingAvatar(true);
    try {
      const uploaded = await uploadMediaFile(file, `avatars/${currentUser.uid}`, 'image');
      setAvatarUrl(uploaded.url);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to upload profile picture.');
    } finally {
      setUploadingAvatar(false);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSavedBanner(false);
    setSaving(true);
    try {
      await updatePublicProfile({
        uid: currentUser.uid,
        name,
        username,
        previousUsername: currentUser.username,
        bio,
        avatarUrl,
        isOnline: showPresence ? isOnline : false,
      });
      setSavedBanner(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save profile.');
    } finally {
      setSaving(false);
    }
  };

  const handleSavePrivacy = async (nextReadReceipts: boolean, nextShowPresence: boolean) => {
    setReadReceiptsEnabled(nextReadReceipts);
    setShowPresence(nextShowPresence);
    setIsOnline(nextShowPresence);
    setPrivacySaved(false);
    setPrivacyError(null);
    setSavingPrivacy(true);
    try {
      await updatePrivacyPreferences({
        uid: currentUser.uid,
        email: email || privateUser?.email || '',
        readReceiptsEnabled: nextReadReceipts,
        showPresence: nextShowPresence,
      });
      setPrivacySaved(true);
      window.setTimeout(() => setPrivacySaved(false), 2000);
    } catch (err) {
      setPrivacyError(err instanceof Error ? err.message : 'Unable to save privacy preferences.');
    } finally {
      setSavingPrivacy(false);
    }
  };

  const statusAudienceLabel =
    privateUser?.statusPrivacyMode === 'only_selected'
      ? `Only ${privateUser.statusPrivacyUids?.length || 0} selected friends`
      : privateUser?.statusPrivacyMode === 'hide_from'
        ? `Friends except ${privateUser.statusPrivacyUids?.length || 0}`
        : 'All accepted friends';

  return (
    <div className="h-full overflow-y-auto px-5 py-6 sm:px-8 sm:py-8">
      <div className="max-w-3xl mx-auto space-y-6">
        <div className="border-b border-slate-800 pb-5">
          <h1 className="font-display text-2xl font-semibold text-white">Profile & Privacy</h1>
          <p className="mt-1 text-sm text-slate-400">
            Manage your identity, QR code, read receipts, and visibility preferences.
          </p>
        </div>

        {/* Shareable Identity & QR Card */}
        <section className="rounded-2xl bg-[#0D111E] border border-slate-800 p-6 flex flex-col sm:flex-row items-center justify-between gap-6">
          <div className="space-y-3 min-w-0 flex-1 w-full">
            <div className="flex items-center gap-4">
              <Avatar
                src={currentUser.avatarUrl}
                name={currentUser.name}
                size="lg"
                isOnline={currentUser.isOnline && showPresence}
                showPresence
              />
              <div className="min-w-0">
                <h2 className="font-display text-lg font-semibold text-white truncate">
                  {currentUser.name}
                </h2>
                <p className="text-xs font-mono text-cyan-400 truncate">@{currentUser.username}</p>
                {email && <p className="text-xs text-slate-400 truncate mt-0.5">{email}</p>}
              </div>
            </div>

            <div className="flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl bg-[#07080F] border border-slate-800">
              <div className="min-w-0">
                <p className="text-[11px] text-slate-500">Unique User ID</p>
                <p className="text-xs font-mono text-slate-200 truncate">{currentUser.uid}</p>
              </div>
              <button
                type="button"
                onClick={handleCopyUid}
                className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs text-slate-200 inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
              >
                {copiedId ? (
                  <Check className="w-3.5 h-3.5 text-cyan-400" />
                ) : (
                  <Copy className="w-3.5 h-3.5" />
                )}
                <span>{copiedId ? 'Copied' : 'Copy ID'}</span>
              </button>
            </div>
          </div>

          <div className="flex flex-col items-center gap-2 shrink-0">
            <div className="p-3 rounded-xl bg-white">
              <QRCodeSVG value={currentUser.uid} size={108} />
            </div>
            <span className="inline-flex items-center gap-1 text-[11px] text-slate-400">
              <QrCode className="w-3 h-3" />
              <span>Personal QR</span>
            </span>
          </div>
        </section>

        {/* Privacy Controls */}
        <section className="rounded-2xl bg-[#0D111E] border border-slate-800 p-6 space-y-4">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Shield className="w-4 h-4 text-cyan-400" />
              <h2 className="font-display text-base font-semibold text-white">Privacy Settings</h2>
            </div>
            {savingPrivacy && <span className="text-xs text-slate-400">Saving...</span>}
            {privacySaved && (
              <span className="text-xs text-cyan-300 inline-flex items-center gap-1">
                <CheckCircle2 className="w-3.5 h-3.5" />
                Saved
              </span>
            )}
          </div>

          {privacyError && (
            <div className="rounded-xl bg-rose-950/50 border border-rose-500/40 px-4 py-2.5 text-xs text-rose-200">
              {privacyError}
            </div>
          )}

          <label className="flex items-center justify-between gap-4 px-4 py-3 rounded-xl bg-[#07080F] border border-slate-800 cursor-pointer">
            <div>
              <p className="text-xs font-medium text-slate-200">
                Read Receipts & Status View Receipts
              </p>
              <p className="text-[11px] text-slate-400 mt-0.5">
                If turned off, others will not see when you read their messages or view their
                statuses, and you will not see theirs.
              </p>
            </div>
            <input
              type="checkbox"
              checked={readReceiptsEnabled}
              onChange={(e) => void handleSavePrivacy(e.target.checked, showPresence)}
              className="w-4 h-4 accent-cyan-400 shrink-0"
            />
          </label>

          <label className="flex items-center justify-between gap-4 px-4 py-3 rounded-xl bg-[#07080F] border border-slate-800 cursor-pointer">
            <div>
              <p className="text-xs font-medium text-slate-200">Online & Last Seen Indicator</p>
              <p className="text-[11px] text-slate-400 mt-0.5">
                Allow friends to see when you are currently online.
              </p>
            </div>
            <input
              type="checkbox"
              checked={showPresence}
              onChange={(e) => void handleSavePrivacy(readReceiptsEnabled, e.target.checked)}
              className="w-4 h-4 accent-cyan-400 shrink-0"
            />
          </label>

          <div className="flex items-center justify-between gap-4 px-4 py-3 rounded-xl bg-[#07080F] border border-slate-800">
            <div>
              <p className="text-xs font-medium text-slate-200">Who Can See My Status</p>
              <p className="text-[11px] text-slate-400 mt-0.5">
                Manage friend audience inside the Status tab Privacy button.
              </p>
            </div>
            <span className="text-xs font-medium text-cyan-300 shrink-0">
              {statusAudienceLabel}
            </span>
          </div>
        </section>

        {/* Edit Profile Form */}
        <form
          onSubmit={handleSave}
          className="rounded-2xl bg-[#0D111E] border border-slate-800 p-6 space-y-5"
        >
          <h2 className="font-display text-base font-semibold text-white">Edit Details</h2>

          {error && (
            <div className="rounded-xl bg-rose-950/50 border border-rose-500/40 px-4 py-3 text-xs text-rose-200">
              {error}
            </div>
          )}

          {savedBanner && (
            <div className="rounded-xl bg-cyan-950/40 border border-cyan-500/40 px-4 py-3 text-xs text-cyan-200 flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-cyan-400" />
              <span>Profile updated in Firestore.</span>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="p-name" className="block text-xs font-medium text-slate-300 mb-1.5">
                Display Name
              </label>
              <input
                id="p-name"
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#07080F] border border-slate-800 focus:border-cyan-400 focus:outline-none text-sm text-slate-100"
              />
            </div>

            <div>
              <label htmlFor="p-username" className="block text-xs font-medium text-slate-300 mb-1.5">
                Unique Username
              </label>
              <input
                id="p-username"
                type="text"
                required
                value={username}
                onChange={(e) => setUsername(e.target.value.toLowerCase())}
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#07080F] border border-slate-800 focus:border-cyan-400 focus:outline-none text-sm font-mono text-slate-100"
              />
            </div>
          </div>

          <div>
            <label htmlFor="p-avatar" className="block text-xs font-medium text-slate-300 mb-1.5">
              Profile Picture (Upload or URL)
            </label>
            <div className="flex items-center gap-2">
              <input
                id="p-avatar"
                type="url"
                value={avatarUrl}
                onChange={(e) => setAvatarUrl(e.target.value)}
                placeholder="https://..."
                className="flex-1 min-w-0 px-3.5 py-2.5 rounded-xl bg-[#07080F] border border-slate-800 focus:border-cyan-400 focus:outline-none text-sm text-slate-100"
              />
              <input
                ref={avatarInputRef}
                type="file"
                accept="image/*"
                onChange={(e) => void handleUploadAvatar(e)}
                className="hidden"
              />
              <button
                type="button"
                disabled={uploadingAvatar}
                onClick={() => avatarInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-medium text-slate-200 shrink-0 cursor-pointer disabled:opacity-60"
              >
                <Upload className="w-3.5 h-3.5" />
                <span>{uploadingAvatar ? 'Uploading...' : 'Upload'}</span>
              </button>
            </div>
          </div>

          <div>
            <label htmlFor="p-bio" className="block text-xs font-medium text-slate-300 mb-1.5">
              Bio
            </label>
            <textarea
              id="p-bio"
              rows={3}
              maxLength={180}
              value={bio}
              onChange={(e) => setBio(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl bg-[#07080F] border border-slate-800 focus:border-cyan-400 focus:outline-none text-sm text-slate-100 resize-none"
            />
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={saving || uploadingAvatar}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-sm font-medium disabled:opacity-60 cursor-pointer"
            >
              <Save className="w-4 h-4" />
              <span>{saving ? 'Saving...' : 'Save Profile'}</span>
            </button>
          </div>
        </form>

        {/* Install & Session */}
        <section className="rounded-2xl bg-[#0D111E] border border-slate-800 p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-base font-semibold text-white">Install App</h2>
            <p className="text-xs text-slate-400 mt-1">
              Add CIRCLE CHAT to your home screen or desktop.
            </p>
          </div>
          <PWAInstallButton variant="card" />
        </section>

        <section className="rounded-2xl bg-[#0D111E] border border-slate-800 p-6 flex items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-base font-semibold text-white">Session</h2>
            <p className="text-xs text-slate-400 mt-1">Sign out of your Firebase account.</p>
          </div>
          <button
            type="button"
            onClick={onSignOut}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-rose-950/50 border border-rose-500/40 hover:bg-rose-900/60 text-rose-200 text-xs font-medium cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
            <span>Sign Out</span>
          </button>
        </section>
      </div>
    </div>
  );
};
