import React from 'react';
import { ArrowRight, MessageSquare, ShieldCheck, UserPlus } from 'lucide-react';
import { BrandLogo } from '../common/BrandLogo';
import { PWAInstallButton } from '../common/PWAInstallButton';

interface WelcomePageProps {
  onGetStarted: (mode: 'login' | 'register') => void;
}

export const WelcomePage: React.FC<WelcomePageProps> = ({ onGetStarted }) => {
  return (
    <div className="min-h-screen bg-[#07080F] text-slate-100 flex flex-col">
      <header className="border-b border-slate-800/80 bg-[#0A0C16]">
        <div className="max-w-5xl mx-auto px-5 py-4 flex items-center justify-between gap-4">
          <BrandLogo size="md" />
          <div className="flex items-center gap-3">
            <PWAInstallButton variant="header" />
            <button
              type="button"
              onClick={() => onGetStarted('login')}
              className="px-4 py-2 rounded-lg text-sm font-medium text-slate-200 hover:text-white hover:bg-slate-800/60 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => onGetStarted('register')}
              className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Create Account
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 flex items-center">
        <div className="max-w-5xl mx-auto w-full px-5 py-14 sm:py-20 space-y-14">
          <section className="max-w-2xl space-y-5">
            <p className="text-sm font-medium text-cyan-400">Your People. Your Space.</p>
            <h1
              className="font-display text-4xl sm:text-5xl font-semibold tracking-tight text-white leading-tight"
              style={{ textWrap: 'balance' }}
            >
              Simple, private messaging for real friends.
            </h1>
            <p className="text-base sm:text-lg text-slate-300 leading-relaxed">
              Connect using your unique username or User ID, accept friend requests on your terms,
              and chat in real time on desktop or mobile.
            </p>
            <div className="pt-2 flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => onGetStarted('register')}
                className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-sm font-medium transition-colors cursor-pointer"
              >
                <span>Get Started</span>
                <ArrowRight className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => onGetStarted('login')}
                className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-[#101423] border border-slate-700 hover:border-slate-500 text-slate-200 text-sm font-medium transition-colors cursor-pointer"
              >
                <span>Sign In</span>
              </button>
            </div>
          </section>

          <section className="grid grid-cols-1 md:grid-cols-3 gap-5">
            <div className="rounded-xl bg-[#0D111E] border border-slate-800 p-5 space-y-2.5">
              <UserPlus className="w-5 h-5 text-cyan-400" />
              <h2 className="font-display text-base font-semibold text-slate-100">
                Add Friends by Username or ID
              </h2>
              <p className="text-sm text-slate-400 leading-relaxed">
                Every account gets a unique @username, User ID, and personal QR code. Only accepted
                friends can message you.
              </p>
            </div>

            <div className="rounded-xl bg-[#0D111E] border border-slate-800 p-5 space-y-2.5">
              <MessageSquare className="w-5 h-5 text-blue-400" />
              <h2 className="font-display text-base font-semibold text-slate-100">
                Real-Time Messaging
              </h2>
              <p className="text-sm text-slate-400 leading-relaxed">
                Send text and emoji messages instantly with timestamps and clear sent and read
                status.
              </p>
            </div>

            <div className="rounded-xl bg-[#0D111E] border border-slate-800 p-5 space-y-2.5">
              <ShieldCheck className="w-5 h-5 text-violet-400" />
              <h2 className="font-display text-base font-semibold text-slate-100">
                Protected by Firebase
              </h2>
              <p className="text-sm text-slate-400 leading-relaxed">
                Real Firebase Authentication and strict Firestore security rules keep your friend
                requests and conversations private.
              </p>
            </div>
          </section>
        </div>
      </main>

      <footer className="border-t border-slate-800/80 py-6 px-5">
        <div className="max-w-5xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-slate-500">
          <span>CIRCLE CHAT · Your People. Your Space.</span>
          <span>Installable Progressive Web App</span>
        </div>
      </footer>
    </div>
  );
};
