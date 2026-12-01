import { useEffect, useState, type FormEvent, type MouseEvent } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Bookmark,
  CheckCircle2,
  Github,
  KeyRound,
  Layers,
  Loader2,
  Lock,
  Mail,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { useFirebaseAuth } from '../contexts/FirebaseAuthContext';
import { isPlainLeftClick } from '../lib/profileRoutes';

interface AuthNavProps {
  onNavigate: (path: string) => void;
  redirectTo?: string;
}

function GoogleGlyph() {
  return (
    <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
      />
      <path
        fill="#34A853"
        d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
      />
      <path
        fill="#FBBC05"
        d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
      />
      <path
        fill="#EA4335"
        d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
      />
    </svg>
  );
}

function AuthPageShell({
  title,
  subtitle,
  badge,
  onNavigate,
  children,
}: {
  title: string;
  subtitle: string;
  badge: string;
  onNavigate: (path: string) => void;
  children: React.ReactNode;
}) {
  const handleLink = (path: string) => (e: MouseEvent<HTMLAnchorElement>) => {
    if (!isPlainLeftClick(e)) return;
    e.preventDefault();
    onNavigate(path);
  };

  return (
    <section className="max-w-[1120px] mx-auto px-4 sm:px-6 py-10 sm:py-16">
      <div className="mb-6">
        <a
          href="/"
          onClick={handleLink('/')}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-400 hover:text-[#111318] dark:hover:text-slate-100 transition-colors"
        >
          <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
          Back to GitiHub
        </a>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-start">
        <div className="lg:col-span-6 xl:col-span-5">
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#11151F] p-6 sm:p-8 shadow-xs">
            <div className="text-xs font-mono uppercase tracking-wider text-[#1D4ED8] dark:text-[#60A5FA] mb-2">
              {badge}
            </div>
            <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[#111318] dark:text-slate-100">
              {title}
            </h1>
            <p className="mt-2 text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
              {subtitle}
            </p>
            <div className="mt-6">{children}</div>
          </div>
        </div>

        <aside className="lg:col-span-6 xl:col-span-7 space-y-4">
          <div className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-white/70 dark:bg-[#10141D] p-6 sm:p-7">
            <h2 className="font-display text-lg font-semibold text-[#111318] dark:text-slate-100">
              Developer identity built for open-source discovery
            </h2>
            <p className="mt-2 text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
              Your GitiHub account keeps your curated repositories, custom software stacks, and
              technical reviews synced securely across desktop, tablet, and mobile devices.
            </p>

            <dl className="mt-6 grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="rounded-lg border border-slate-200/80 dark:border-slate-800/80 bg-[#F8F9FB] dark:bg-[#0B0E14] p-4">
                <dt className="flex items-center gap-2 text-xs font-semibold text-[#111318] dark:text-slate-100">
                  <Bookmark className="w-4 h-4 text-[#1D4ED8] dark:text-[#60A5FA]" aria-hidden="true" />
                  Cloud-Synced Library
                </dt>
                <dd className="mt-1.5 text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                  Organize repositories with tags, private notes, wishlists, and JSON exports.
                </dd>
              </div>
              <div className="rounded-lg border border-slate-200/80 dark:border-slate-800/80 bg-[#F8F9FB] dark:bg-[#0B0E14] p-4">
                <dt className="flex items-center gap-2 text-xs font-semibold text-[#111318] dark:text-slate-100">
                  <Layers className="w-4 h-4 text-[#1D4ED8] dark:text-[#60A5FA]" aria-hidden="true" />
                  Public & Private Collections
                </dt>
                <dd className="mt-1.5 text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                  Publish shareable software stacks or keep internal engineering lists private.
                </dd>
              </div>
              <div className="rounded-lg border border-slate-200/80 dark:border-slate-800/80 bg-[#F8F9FB] dark:bg-[#0B0E14] p-4">
                <dt className="flex items-center gap-2 text-xs font-semibold text-[#111318] dark:text-slate-100">
                  <ShieldCheck className="w-4 h-4 text-[#1D4ED8] dark:text-[#60A5FA]" aria-hidden="true" />
                  Granular Privacy Centre
                </dt>
                <dd className="mt-1.5 text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                  Private by default. Choose individually which profile sections appear publicly.
                </dd>
              </div>
              <div className="rounded-lg border border-slate-200/80 dark:border-slate-800/80 bg-[#F8F9FB] dark:bg-[#0B0E14] p-4">
                <dt className="flex items-center gap-2 text-xs font-semibold text-[#111318] dark:text-slate-100">
                  <Sparkles className="w-4 h-4 text-[#1D4ED8] dark:text-[#60A5FA]" aria-hidden="true" />
                  Reputation & Reviews
                </dt>
                <dd className="mt-1.5 text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                  Publish technical reviews and earn verified community curator tiers over time.
                </dd>
              </div>
            </dl>
          </div>
        </aside>
      </div>
    </section>
  );
}

function OAuthAccountCard({
  mode,
  onNavigate,
  redirectTo,
}: AuthNavProps & { mode: 'login' | 'register' }) {
  const {
    user,
    authLoading,
    authError,
    clearAuthError,
    signInWithGitHub,
    signInWithGoogle,
  } = useFirebaseAuth();

  useEffect(() => {
    clearAuthError();
  }, [mode]);

  const targetDestination = redirectTo || '/dashboard';

  const handleProviderSignIn = async (provider: 'github' | 'google') => {
    const ok =
      provider === 'github' ? await signInWithGitHub() : await signInWithGoogle();
    if (ok) {
      onNavigate(targetDestination);
    }
  };

  const handleLink = (path: string) => (e: MouseEvent<HTMLAnchorElement>) => {
    if (!isPlainLeftClick(e)) return;
    e.preventDefault();
    onNavigate(path);
  };

  if (user) {
    return (
      <div className="space-y-4">
        <div className="rounded-lg border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/70 dark:bg-emerald-950/30 p-4">
          <div className="flex items-start gap-3">
            <CheckCircle2 className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
            <div className="min-w-0">
              <p className="text-sm font-semibold text-emerald-900 dark:text-emerald-100">
                You are already signed in
              </p>
              <p className="mt-1 text-xs text-emerald-800/90 dark:text-emerald-300 truncate">
                {user.displayName || user.email || 'Active GitiHub session'}
              </p>
            </div>
          </div>
        </div>
        <button
          type="button"
          onClick={() => onNavigate(targetDestination)}
          className="w-full min-h-[44px] px-4 py-2.5 rounded-lg bg-[#111318] dark:bg-slate-100 text-white dark:text-[#0B0E14] text-sm font-medium hover:bg-[#1D4ED8] dark:hover:bg-[#3B82F6] dark:hover:text-white inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
        >
          Continue to {targetDestination === '/dashboard' ? 'Account Dashboard' : 'Requested Page'}
          <ArrowRight className="w-4 h-4" aria-hidden="true" />
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {redirectTo && (
        <div className="rounded-lg border border-blue-200/80 dark:border-blue-900/60 bg-blue-50/70 dark:bg-blue-950/30 px-3.5 py-2.5 text-xs text-blue-900 dark:text-blue-200">
          Sign in to continue to <span className="font-mono font-medium">{redirectTo}</span>.
        </div>
      )}

      {authError && (
        <div
          role="alert"
          className="rounded-lg border border-rose-200 dark:border-rose-900/70 bg-rose-50 dark:bg-rose-950/35 p-3.5 text-xs text-rose-800 dark:text-rose-200 flex items-start gap-2.5"
        >
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-600 dark:text-rose-400" />
          <span className="leading-relaxed">{authError}</span>
        </div>
      )}

      <div className="space-y-2.5">
        <button
          type="button"
          disabled={authLoading}
          onClick={() => void handleProviderSignIn('github')}
          className="w-full min-h-[46px] px-4 py-2.5 rounded-lg bg-[#111318] hover:bg-[#1F242D] dark:bg-slate-100 dark:hover:bg-white text-white dark:text-[#0B0E14] text-sm font-semibold inline-flex items-center justify-center gap-2.5 transition-colors disabled:opacity-60 cursor-pointer"
        >
          {authLoading ? (
            <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
          ) : (
            <Github className="w-4 h-4 shrink-0" aria-hidden="true" />
          )}
          {mode === 'login' ? 'Continue with GitHub' : 'Sign up with GitHub'}
        </button>

        <button
          type="button"
          disabled={authLoading}
          onClick={() => void handleProviderSignIn('google')}
          className="w-full min-h-[46px] px-4 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#151A26] hover:bg-slate-50 dark:hover:bg-[#1C2232] text-[#111318] dark:text-slate-100 text-sm font-semibold inline-flex items-center justify-center gap-2.5 transition-colors disabled:opacity-60 cursor-pointer"
        >
          {authLoading ? (
            <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
          ) : (
            <GoogleGlyph />
          )}
          {mode === 'login' ? 'Continue with Google' : 'Sign up with Google'}
        </button>
      </div>

      <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed pt-1">
        GitiHub uses Firebase Authentication with OAuth providers so you never need to manage an
        extra password. Local bookmarks merge automatically on sign-in.
      </p>

      <div className="pt-4 border-t border-slate-200/80 dark:border-slate-800/80 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
        {mode === 'login' ? (
          <span className="text-slate-600 dark:text-slate-400">
            New to GitiHub?{' '}
            <a
              href={redirectTo ? `/register?redirect=${encodeURIComponent(redirectTo)}` : '/register'}
              onClick={handleLink(
                redirectTo ? `/register?redirect=${encodeURIComponent(redirectTo)}` : '/register'
              )}
              className="font-semibold text-[#1D4ED8] dark:text-[#60A5FA] hover:underline"
            >
              Create account
            </a>
          </span>
        ) : (
          <span className="text-slate-600 dark:text-slate-400">
            Already have an account?{' '}
            <a
              href={redirectTo ? `/login?redirect=${encodeURIComponent(redirectTo)}` : '/login'}
              onClick={handleLink(
                redirectTo ? `/login?redirect=${encodeURIComponent(redirectTo)}` : '/login'
              )}
              className="font-semibold text-[#1D4ED8] dark:text-[#60A5FA] hover:underline"
            >
              Sign in
            </a>
          </span>
        )}
        <a
          href="/forgot-password"
          onClick={handleLink('/forgot-password')}
          className="text-slate-500 dark:text-slate-400 hover:text-[#111318] dark:hover:text-slate-200 hover:underline"
        >
          Account recovery
        </a>
      </div>

      <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
        By continuing, you agree to the{' '}
        <a
          href="/terms"
          onClick={handleLink('/terms')}
          className="underline hover:text-[#111318] dark:hover:text-slate-200"
        >
          Terms of Service
        </a>{' '}
        and{' '}
        <a
          href="/privacy"
          onClick={handleLink('/privacy')}
          className="underline hover:text-[#111318] dark:hover:text-slate-200"
        >
          Privacy Policy
        </a>
        .
      </p>
    </div>
  );
}

export function LoginPage({ onNavigate, redirectTo }: AuthNavProps) {
  return (
    <AuthPageShell
      badge="Sign In"
      title="Welcome back to GitiHub"
      subtitle="Sign in with GitHub or Google to sync your saved repositories, custom collections, and curator profile."
      onNavigate={onNavigate}
    >
      <OAuthAccountCard mode="login" onNavigate={onNavigate} redirectTo={redirectTo} />
    </AuthPageShell>
  );
}

export function RegisterPage({ onNavigate, redirectTo }: AuthNavProps) {
  return (
    <AuthPageShell
      badge="Create Account"
      title="Join the GitiHub community"
      subtitle="Create your developer profile in seconds. All visibility settings default to private until you choose what to share."
      onNavigate={onNavigate}
    >
      <OAuthAccountCard mode="register" onNavigate={onNavigate} redirectTo={redirectTo} />
    </AuthPageShell>
  );
}

export function ForgotPasswordPage({ onNavigate }: { onNavigate: (path: string) => void }) {
  const { sendPasswordReset, authLoading } = useFirebaseAuth();
  const [email, setEmail] = useState('');
  const [status, setStatus] = useState<'idle' | 'sent' | 'error'>('idle');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    const res = await sendPasswordReset(email);
    if (res.ok) {
      setStatus('sent');
    } else {
      setStatus('error');
      setErrorMsg(res.error || 'Could not send password recovery email.');
    }
  };

  const handleLink = (path: string) => (e: MouseEvent<HTMLAnchorElement>) => {
    if (!isPlainLeftClick(e)) return;
    e.preventDefault();
    onNavigate(path);
  };

  return (
    <AuthPageShell
      badge="Account Recovery"
      title="Reset your password"
      subtitle="Enter your email address to request a Firebase password recovery link. If you sign in with GitHub or Google, manage your password directly with your provider."
      onNavigate={onNavigate}
    >
      {status === 'sent' ? (
        <div className="space-y-4">
          <div className="rounded-lg border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/70 dark:bg-emerald-950/30 p-4 text-xs text-emerald-900 dark:text-emerald-200 flex items-start gap-2.5">
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-600 dark:text-emerald-400" />
            <div>
              <p className="font-semibold">Recovery email sent</p>
              <p className="mt-1 leading-relaxed">
                If an email/password account exists for <span className="font-mono">{email}</span>,
                you will receive reset instructions shortly.
              </p>
            </div>
          </div>
          <a
            href="/login"
            onClick={handleLink('/login')}
            className="w-full min-h-[44px] px-4 py-2.5 rounded-lg bg-[#111318] dark:bg-slate-100 text-white dark:text-[#0B0E14] text-sm font-medium inline-flex items-center justify-center gap-2"
          >
            Return to Sign In
          </a>
        </div>
      ) : (
        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4" noValidate>
          {errorMsg && (
            <div
              role="alert"
              className="rounded-lg border border-rose-200 dark:border-rose-900/70 bg-rose-50 dark:bg-rose-950/35 p-3 text-xs text-rose-800 dark:text-rose-200 flex items-start gap-2"
            >
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          <div>
            <label
              htmlFor="recovery-email"
              className="block text-xs font-semibold text-[#111318] dark:text-slate-200 mb-1.5"
            >
              Email address
            </label>
            <div className="relative">
              <Mail
                className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                id="recovery-email"
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@domain.com"
                className="w-full min-h-[44px] pl-10 pr-3.5 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0E14] text-sm text-[#111318] dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]/30 focus:border-[#1D4ED8]"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={authLoading || !email.trim()}
            className="w-full min-h-[44px] px-4 py-2.5 rounded-lg bg-[#111318] hover:bg-[#1D4ED8] dark:bg-slate-100 dark:text-[#0B0E14] dark:hover:bg-[#3B82F6] dark:hover:text-white text-white text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors disabled:opacity-60 cursor-pointer"
          >
            {authLoading ? (
              <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
            ) : (
              <KeyRound className="w-4 h-4" aria-hidden="true" />
            )}
            Send recovery email
          </button>

          <div className="pt-3 border-t border-slate-200/80 dark:border-slate-800/80 flex items-center justify-between text-xs">
            <a
              href="/login"
              onClick={handleLink('/login')}
              className="font-medium text-[#1D4ED8] dark:text-[#60A5FA] hover:underline"
            >
              Back to Sign In
            </a>
            <a
              href="/reset-password"
              onClick={handleLink('/reset-password')}
              className="text-slate-500 dark:text-slate-400 hover:underline"
            >
              Have a reset code?
            </a>
          </div>
        </form>
      )}
    </AuthPageShell>
  );
}

export function ResetPasswordPage({
  oobCode,
  onNavigate,
}: {
  oobCode?: string;
  onNavigate: (path: string) => void;
}) {
  const { confirmResetPassword, authLoading } = useFirebaseAuth();
  const [code, setCode] = useState(oobCode ?? '');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (!code.trim()) {
      setErrorMsg('Please provide the password reset code from your email link.');
      return;
    }
    if (password.length < 8) {
      setErrorMsg('New password must be at least 8 characters long.');
      return;
    }
    if (password !== confirm) {
      setErrorMsg('Passwords do not match.');
      return;
    }
    const res = await confirmResetPassword(code, password);
    if (res.ok) {
      setDone(true);
    } else {
      setErrorMsg(res.error || 'Unable to reset password.');
    }
  };

  const handleLink = (path: string) => (e: MouseEvent<HTMLAnchorElement>) => {
    if (!isPlainLeftClick(e)) return;
    e.preventDefault();
    onNavigate(path);
  };

  return (
    <AuthPageShell
      badge="Set New Password"
      title="Choose a new password"
      subtitle="Enter the reset code from your recovery link along with your new password."
      onNavigate={onNavigate}
    >
      {done ? (
        <div className="space-y-4">
          <div className="rounded-lg border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/70 dark:bg-emerald-950/30 p-4 text-xs text-emerald-900 dark:text-emerald-200 flex items-start gap-2.5">
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-600 dark:text-emerald-400" />
            <div>
              <p className="font-semibold">Password updated</p>
              <p className="mt-1">You can now sign in with your updated credentials.</p>
            </div>
          </div>
          <a
            href="/login"
            onClick={handleLink('/login')}
            className="w-full min-h-[44px] px-4 py-2.5 rounded-lg bg-[#111318] dark:bg-slate-100 text-white dark:text-[#0B0E14] text-sm font-medium inline-flex items-center justify-center"
          >
            Continue to Sign In
          </a>
        </div>
      ) : (
        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4" noValidate>
          {errorMsg && (
            <div
              role="alert"
              className="rounded-lg border border-rose-200 dark:border-rose-900/70 bg-rose-50 dark:bg-rose-950/35 p-3 text-xs text-rose-800 dark:text-rose-200 flex items-start gap-2"
            >
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          <div>
            <label
              htmlFor="reset-code"
              className="block text-xs font-semibold text-[#111318] dark:text-slate-200 mb-1.5"
            >
              Reset code
            </label>
            <input
              id="reset-code"
              type="text"
              required
              value={code}
              onChange={(e) => setCode(e.target.value)}
              placeholder="Paste code from recovery link"
              className="w-full min-h-[44px] px-3.5 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0E14] font-mono text-xs text-[#111318] dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]/30 focus:border-[#1D4ED8]"
            />
          </div>

          <div>
            <label
              htmlFor="new-password"
              className="block text-xs font-semibold text-[#111318] dark:text-slate-200 mb-1.5"
            >
              New password
            </label>
            <input
              id="new-password"
              type="password"
              required
              minLength={8}
              autoComplete="new-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Minimum 8 characters"
              className="w-full min-h-[44px] px-3.5 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0E14] text-sm text-[#111318] dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]/30 focus:border-[#1D4ED8]"
            />
          </div>

          <div>
            <label
              htmlFor="confirm-password"
              className="block text-xs font-semibold text-[#111318] dark:text-slate-200 mb-1.5"
            >
              Confirm new password
            </label>
            <input
              id="confirm-password"
              type="password"
              required
              minLength={8}
              autoComplete="new-password"
              value={confirm}
              onChange={(e) => setConfirm(e.target.value)}
              placeholder="Repeat new password"
              className="w-full min-h-[44px] px-3.5 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0E14] text-sm text-[#111318] dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]/30 focus:border-[#1D4ED8]"
            />
          </div>

          <button
            type="submit"
            disabled={authLoading}
            className="w-full min-h-[44px] px-4 py-2.5 rounded-lg bg-[#111318] hover:bg-[#1D4ED8] dark:bg-slate-100 dark:text-[#0B0E14] dark:hover:bg-[#3B82F6] dark:hover:text-white text-white text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors disabled:opacity-60 cursor-pointer"
          >
            {authLoading ? (
              <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
            ) : (
              <Lock className="w-4 h-4" aria-hidden="true" />
            )}
            Update password
          </button>

          <div className="pt-3 border-t border-slate-200/80 dark:border-slate-800/80 text-xs">
            <a
              href="/forgot-password"
              onClick={handleLink('/forgot-password')}
              className="text-[#1D4ED8] dark:text-[#60A5FA] hover:underline"
            >
              Request a new recovery email
            </a>
          </div>
        </form>
      )}
    </AuthPageShell>
  );
}
