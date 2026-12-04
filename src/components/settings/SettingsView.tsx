import React from 'react';
import { LogOut } from 'lucide-react';
import { PublicUser } from '../../types/chat';
import { PWAInstallButton } from '../common/PWAInstallButton';

interface SettingsViewProps {
  currentUser: PublicUser;
  email?: string | null;
  onSignOut: () => void;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  currentUser,
  email,
  onSignOut,
}) => {
  return (
    <div className="h-full overflow-y-auto px-5 py-6 sm:px-8 sm:py-8">
      <div className="max-w-2xl mx-auto space-y-6">
        <div className="border-b border-slate-800 pb-5">
          <h1 className="font-display text-2xl font-semibold text-white">Settings</h1>
          <p className="mt-1 text-sm text-slate-400">Account information and app installation.</p>
        </div>

        <section className="rounded-2xl bg-[#0D111E] border border-slate-800 p-6 space-y-4">
          <h2 className="font-display text-base font-semibold text-white">Account</h2>
          <div className="space-y-2 text-sm">
            <div className="flex items-center justify-between gap-4 py-2 border-b border-slate-800">
              <span className="text-slate-400">Username</span>
              <span className="font-mono text-cyan-400">@{currentUser.username}</span>
            </div>
            <div className="flex items-center justify-between gap-4 py-2 border-b border-slate-800">
              <span className="text-slate-400">User ID</span>
              <span className="font-mono text-xs text-slate-200 truncate max-w-[240px]">
                {currentUser.uid}
              </span>
            </div>
            {email && (
              <div className="flex items-center justify-between gap-4 py-2">
                <span className="text-slate-400">Email</span>
                <span className="text-slate-200 truncate">{email}</span>
              </div>
            )}
          </div>
        </section>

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
