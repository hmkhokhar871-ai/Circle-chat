import React, { useState } from 'react';
import {
  createUserWithEmailAndPassword,
  reload,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
  User,
} from 'firebase/auth';
import { ArrowLeft, CheckCircle2, Eye, EyeOff, KeyRound, Mail, RefreshCw, User as UserIcon } from 'lucide-react';
import { auth, googleProvider } from '../../lib/firebase';
import {
  checkUsernameAvailable,
  createAccountProfile,
  normalizeUsername,
  USERNAME_REGEX,
} from '../../lib/firestoreService';
import { PublicUser } from '../../types/chat';
import { BrandLogo } from '../common/BrandLogo';

export type AuthMode = 'login' | 'register' | 'reset';

interface AuthPageProps {
  initialMode: AuthMode;
  onBack: () => void;
  onPendingRegisterProfile: (draft: { name: string; username: string; bio: string }) => void;
}

function formatAuthError(err: unknown): string {
  const code = (err as { code?: string })?.code || '';
  if (code === 'auth/operation-not-allowed') {
    return 'Email/Password sign-in is not enabled yet in Firebase Console (Authentication → Sign-in method → Email/Password). You can use Sign in with Google right now, or enable Email/Password in Firebase Console.';
  }
  if (code === 'auth/email-already-in-use') {
    return 'An account with this email already exists. Try signing in instead.';
  }
  if (code === 'auth/invalid-credential' || code === 'auth/wrong-password' || code === 'auth/user-not-found') {
    return 'Incorrect email or password.';
  }
  if (code === 'auth/weak-password') {
    return 'Password should be at least 6 characters.';
  }
  if (code === 'auth/popup-closed-by-user') {
    return 'Google sign-in window was closed before completing.';
  }
  return err instanceof Error ? err.message : 'Authentication failed. Please try again.';
}

export const AuthPage: React.FC<AuthPageProps> = ({
  initialMode,
  onBack,
  onPendingRegisterProfile,
}) => {
  const [mode, setMode] = useState<AuthMode>(initialMode);
  const [name, setName] = useState('');
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [bio, setBio] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [resetSent, setResetSent] = useState(false);

  const normalizedHandle = normalizeUsername(username);
  const isHandleValid = USERNAME_REGEX.test(normalizedHandle);

  const handleGoogleSignIn = async () => {
    setError(null);
    setSubmitting(true);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      setError(formatAuthError(err));
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const trimmedEmail = email.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      setError('Please enter a valid email address.');
      return;
    }

    setSubmitting(true);
    try {
      if (mode === 'reset') {
        await sendPasswordResetEmail(auth, trimmedEmail);
        setResetSent(true);
        return;
      }

      if (password.length < 6) {
        setError('Password must be at least 6 characters.');
        return;
      }

      if (mode === 'register') {
        if (name.trim().length < 2) {
          setError('Please enter your display name (at least 2 characters).');
          return;
        }
        if (!isHandleValid) {
          setError('Username must be 3–20 lowercase letters, numbers, or underscores.');
          return;
        }

        onPendingRegisterProfile({
          name: name.trim(),
          username: normalizedHandle,
          bio: bio.trim(),
        });

        const cred = await createUserWithEmailAndPassword(auth, trimmedEmail, password);
        await updateProfile(cred.user, { displayName: name.trim() });
        if (!cred.user.emailVerified) {
          await sendEmailVerification(cred.user);
        }
        return;
      }

      await signInWithEmailAndPassword(auth, trimmedEmail, password);
    } catch (err) {
      setError(formatAuthError(err));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#07080F] text-slate-100 flex flex-col">
      <header className="px-5 py-4 border-b border-slate-800/80 bg-[#0A0C16] flex items-center justify-between">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-2 text-sm text-slate-300 hover:text-white min-h-[40px] cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Back</span>
        </button>
        <BrandLogo size="sm" />
        <div className="w-16" aria-hidden="true" />
      </header>

      <main className="flex-1 flex items-center justify-center px-4 py-10">
        <div className="w-full max-w-md rounded-2xl bg-[#0D111E] border border-slate-800 p-6 sm:p-8 space-y-6">
          <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-[#07080F] border border-slate-800">
            {(['login', 'register', 'reset'] as AuthMode[]).map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => {
                  setMode(tab);
                  setError(null);
                  setResetSent(false);
                }}
                className={`py-2 text-xs font-medium rounded-lg transition-colors cursor-pointer ${
                  mode === tab
                    ? 'bg-blue-600 text-white'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {tab === 'login' ? 'Sign In' : tab === 'register' ? 'Register' : 'Reset'}
              </button>
            ))}
          </div>

          <div>
            <h1 className="font-display text-2xl font-semibold text-white">
              {mode === 'login' && 'Sign in to CIRCLE CHAT'}
              {mode === 'register' && 'Create your account'}
              {mode === 'reset' && 'Reset password'}
            </h1>
            <p className="mt-1 text-sm text-slate-400">
              {mode === 'login' && 'Access your real-time friends list and chats.'}
              {mode === 'register' && 'Register with a unique username and personal User ID.'}
              {mode === 'reset' && 'Receive a password reset email via Firebase Auth.'}
            </p>
          </div>

          {error && (
            <div
              role="alert"
              className="rounded-xl bg-rose-950/50 border border-rose-500/40 px-4 py-3 text-xs text-rose-200 leading-relaxed"
            >
              {error}
            </div>
          )}

          {mode !== 'reset' && (
            <>
              <button
                type="button"
                disabled={submitting}
                onClick={handleGoogleSignIn}
                className="w-full py-2.5 px-4 rounded-xl bg-white hover:bg-slate-100 text-slate-900 text-sm font-medium flex items-center justify-center gap-2.5 transition-colors disabled:opacity-60 cursor-pointer"
              >
                <svg className="w-4 h-4" viewBox="0 0 24 24" aria-hidden="true">
                  <path
                    fill="#4285F4"
                    d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
                  />
                  <path
                    fill="#34A853"
                    d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
                  />
                  <path
                    fill="#FBBC05"
                    d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
                  />
                  <path
                    fill="#EA4335"
                    d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
                  />
                </svg>
                <span>Continue with Google</span>
              </button>

              <div className="flex items-center gap-3 text-xs text-slate-500">
                <div className="h-px flex-1 bg-slate-800" />
                <span>or email &amp; password</span>
                <div className="h-px flex-1 bg-slate-800" />
              </div>
            </>
          )}

          {resetSent && mode === 'reset' ? (
            <div className="rounded-xl bg-cyan-950/40 border border-cyan-500/40 p-4 space-y-3">
              <div className="flex items-center gap-2 text-cyan-300 text-sm font-medium">
                <CheckCircle2 className="w-4 h-4" />
                <span>Password reset email sent</span>
              </div>
              <p className="text-xs text-slate-300">
                Check your inbox for <span className="text-white font-medium">{email}</span>.
              </p>
              <button
                type="button"
                onClick={() => {
                  setResetSent(false);
                  setMode('login');
                }}
                className="w-full py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-medium text-white cursor-pointer"
              >
                Back to Sign In
              </button>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              {mode === 'register' && (
                <>
                  <div>
                    <label htmlFor="auth-name" className="block text-xs font-medium text-slate-300 mb-1.5">
                      Display Name
                    </label>
                    <div className="relative">
                      <UserIcon className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
                      <input
                        id="auth-name"
                        type="text"
                        required
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        placeholder="Your name"
                        className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-[#07080F] border border-slate-800 focus:border-cyan-400 focus:outline-none text-sm text-slate-100"
                      />
                    </div>
                  </div>

                  <div>
                    <div className="flex items-center justify-between mb-1.5">
                      <label htmlFor="auth-username" className="block text-xs font-medium text-slate-300">
                        Unique Username
                      </label>
                      {username.length > 0 && (
                        <span
                          className={`text-[11px] ${
                            isHandleValid ? 'text-cyan-400' : 'text-amber-400'
                          }`}
                        >
                          {isHandleValid ? 'Valid format' : '3–20 chars: a-z, 0-9, _'}
                        </span>
                      )}
                    </div>
                    <div className="relative">
                      <span className="text-slate-500 text-sm font-mono absolute left-3.5 top-1/2 -translate-y-1/2">
                        @
                      </span>
                      <input
                        id="auth-username"
                        type="text"
                        required
                        value={username}
                        onChange={(e) => setUsername(e.target.value.toLowerCase())}
                        placeholder="username"
                        className="w-full pl-8 pr-4 py-2.5 rounded-xl bg-[#07080F] border border-slate-800 focus:border-cyan-400 focus:outline-none text-sm font-mono text-slate-100"
                      />
                    </div>
                  </div>
                </>
              )}

              <div>
                <label htmlFor="auth-email" className="block text-xs font-medium text-slate-300 mb-1.5">
                  Email
                </label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    id="auth-email"
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@example.com"
                    className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-[#07080F] border border-slate-800 focus:border-cyan-400 focus:outline-none text-sm text-slate-100"
                  />
                </div>
              </div>

              {mode !== 'reset' && (
                <div>
                  <label htmlFor="auth-password" className="block text-xs font-medium text-slate-300 mb-1.5">
                    Password
                  </label>
                  <div className="relative">
                    <KeyRound className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      id="auth-password"
                      type={showPassword ? 'text' : 'password'}
                      required
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Minimum 6 characters"
                      className="w-full pl-10 pr-11 py-2.5 rounded-xl bg-[#07080F] border border-slate-800 focus:border-cyan-400 focus:outline-none text-sm text-slate-100"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((v) => !v)}
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                      className="absolute right-2 top-1/2 -translate-y-1/2 p-2 text-slate-400 hover:text-slate-200 cursor-pointer"
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>
              )}

              {mode === 'register' && (
                <div>
                  <label htmlFor="auth-bio" className="block text-xs font-medium text-slate-300 mb-1.5">
                    Short Bio (Optional)
                  </label>
                  <input
                    id="auth-bio"
                    type="text"
                    maxLength={120}
                    value={bio}
                    onChange={(e) => setBio(e.target.value)}
                    placeholder="Say hello..."
                    className="w-full px-4 py-2.5 rounded-xl bg-[#07080F] border border-slate-800 focus:border-cyan-400 focus:outline-none text-sm text-slate-100"
                  />
                </div>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="w-full py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-sm font-medium transition-colors disabled:opacity-60 cursor-pointer"
              >
                {submitting
                  ? 'Please wait...'
                  : mode === 'login'
                  ? 'Sign In'
                  : mode === 'register'
                  ? 'Create Account'
                  : 'Send Reset Link'}
              </button>
            </form>
          )}
        </div>
      </main>
    </div>
  );
};

interface OnboardingCardProps {
  firebaseUser: User;
  initialDraft?: { name: string; username: string; bio: string } | null;
  onComplete: (profile: PublicUser) => void;
}

export const OnboardingCard: React.FC<OnboardingCardProps> = ({
  firebaseUser,
  initialDraft,
  onComplete,
}) => {
  const suggestedHandle =
    initialDraft?.username ||
    normalizeUsername((firebaseUser.email || '').split('@')[0] || 'user').replace(/[^a-z0-9_]/g, '') ||
    '';

  const [name, setName] = useState(initialDraft?.name || firebaseUser.displayName || '');
  const [username, setUsername] = useState(suggestedHandle);
  const [bio, setBio] = useState(initialDraft?.bio || '');
  const [availability, setAvailability] = useState<'idle' | 'checking' | 'available' | 'taken'>('idle');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const normalized = normalizeUsername(username);
  const isValidFormat = USERNAME_REGEX.test(normalized);

  const handleCheck = async () => {
    if (!isValidFormat) return;
    setAvailability('checking');
    try {
      const ok = await checkUsernameAvailable(normalized);
      setAvailability(ok ? 'available' : 'taken');
    } catch {
      setAvailability('idle');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (name.trim().length < 2) {
      setError('Display name must be at least 2 characters.');
      return;
    }
    if (!isValidFormat) {
      setError('Username must be 3–20 lowercase letters, numbers, or underscores.');
      return;
    }

    setSaving(true);
    try {
      const profile = await createAccountProfile({
        uid: firebaseUser.uid,
        name: name.trim(),
        username: normalized,
        email: firebaseUser.email || `${firebaseUser.uid}@circlechat.local`,
        avatarUrl: firebaseUser.photoURL || '',
        bio,
      });
      onComplete(profile);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create profile.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#07080F] text-slate-100 flex items-center justify-center p-4">
      <div className="w-full max-w-md rounded-2xl bg-[#0D111E] border border-slate-800 p-6 sm:p-8 space-y-5">
        <div className="flex items-center justify-between">
          <BrandLogo size="sm" />
          <button
            type="button"
            onClick={() => signOut(auth)}
            className="text-xs text-slate-400 hover:text-slate-200 cursor-pointer"
          >
            Sign out
          </button>
        </div>

        <div>
          <h1 className="font-display text-xl font-semibold text-white">Complete your profile</h1>
          <p className="mt-1 text-sm text-slate-400">
            Pick a unique username so friends can find you and send requests.
          </p>
        </div>

        {error && (
          <div className="rounded-xl bg-rose-950/50 border border-rose-500/40 px-4 py-3 text-xs text-rose-200">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label htmlFor="ob-name" className="block text-xs font-medium text-slate-300 mb-1.5">
              Display Name
            </label>
            <input
              id="ob-name"
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Your name"
              className="w-full px-3.5 py-2.5 rounded-xl bg-[#07080F] border border-slate-800 focus:border-cyan-400 focus:outline-none text-sm text-slate-100"
            />
          </div>

          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label htmlFor="ob-username" className="block text-xs font-medium text-slate-300">
                Unique Username
              </label>
              {availability === 'available' && (
                <span className="text-[11px] text-cyan-400">Available</span>
              )}
              {availability === 'taken' && (
                <span className="text-[11px] text-rose-400">Already taken</span>
              )}
            </div>
            <div className="flex gap-2">
              <div className="relative flex-1">
                <span className="text-slate-500 text-sm font-mono absolute left-3.5 top-1/2 -translate-y-1/2">
                  @
                </span>
                <input
                  id="ob-username"
                  type="text"
                  required
                  value={username}
                  onChange={(e) => {
                    setUsername(e.target.value.toLowerCase());
                    setAvailability('idle');
                  }}
                  placeholder="username"
                  className="w-full pl-8 pr-3 py-2.5 rounded-xl bg-[#07080F] border border-slate-800 focus:border-cyan-400 focus:outline-none text-sm font-mono text-slate-100"
                />
              </div>
              <button
                type="button"
                disabled={!isValidFormat || availability === 'checking'}
                onClick={handleCheck}
                className="px-3.5 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-medium text-slate-200 disabled:opacity-50 cursor-pointer"
              >
                Check
              </button>
            </div>
          </div>

          <div>
            <label htmlFor="ob-bio" className="block text-xs font-medium text-slate-300 mb-1.5">
              Bio (Optional)
            </label>
            <input
              id="ob-bio"
              type="text"
              maxLength={180}
              value={bio}
              onChange={(e) => setBio(e.target.value)}
              placeholder="A short line about you"
              className="w-full px-3.5 py-2.5 rounded-xl bg-[#07080F] border border-slate-800 focus:border-cyan-400 focus:outline-none text-sm text-slate-100"
            />
          </div>

          <button
            type="submit"
            disabled={saving}
            className="w-full py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-sm font-medium transition-colors disabled:opacity-60 cursor-pointer"
          >
            {saving ? 'Saving Profile...' : 'Save & Continue'}
          </button>
        </form>
      </div>
    </div>
  );
};

interface VerifyEmailCardProps {
  firebaseUser: User;
  onVerified: () => void;
}

export const VerifyEmailCard: React.FC<VerifyEmailCardProps> = ({ firebaseUser, onVerified }) => {
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const handleCheck = async () => {
    setBusy(true);
    setStatusMessage(null);
    try {
      await reload(firebaseUser);
      if (auth.currentUser?.emailVerified) {
        onVerified();
      } else {
        setStatusMessage('Email is not verified yet. Please click the link sent to your inbox.');
      }
    } catch (err) {
      setStatusMessage(err instanceof Error ? err.message : 'Unable to check verification status.');
    } finally {
      setBusy(false);
    }
  };

  const handleResend = async () => {
    setBusy(true);
    setStatusMessage(null);
    try {
      await sendEmailVerification(firebaseUser);
      setStatusMessage('Verification email resent. Check your inbox or spam folder.');
    } catch (err) {
      setStatusMessage(err instanceof Error ? err.message : 'Unable to resend email.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#07080F] text-slate-100 flex items-center justify-center p-4">
      <div className="w-full max-w-md rounded-2xl bg-[#0D111E] border border-slate-800 p-6 sm:p-8 space-y-5">
        <BrandLogo size="sm" />
        <div>
          <h1 className="font-display text-xl font-semibold text-white">Verify your email</h1>
          <p className="mt-1.5 text-sm text-slate-400 leading-relaxed">
            We sent a verification link to{' '}
            <span className="text-slate-200 font-medium">{firebaseUser.email}</span>. Verify your
            email to protect friend requests and conversations.
          </p>
        </div>

        {statusMessage && (
          <div className="rounded-xl bg-[#13182A] border border-slate-700 px-4 py-3 text-xs text-slate-200">
            {statusMessage}
          </div>
        )}

        <div className="space-y-2.5">
          <button
            type="button"
            disabled={busy}
            onClick={handleCheck}
            className="w-full py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-sm font-medium flex items-center justify-center gap-2 cursor-pointer"
          >
            <RefreshCw className="w-4 h-4" />
            <span>I&apos;ve Verified — Continue</span>
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={handleResend}
            className="w-full py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-medium cursor-pointer"
          >
            Resend Verification Email
          </button>
          <button
            type="button"
            onClick={() => signOut(auth)}
            className="w-full py-2 text-xs text-slate-400 hover:text-slate-200 cursor-pointer"
          >
            Sign Out / Switch Account
          </button>
        </div>
      </div>
    </div>
  );
};
