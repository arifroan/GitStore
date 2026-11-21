import { useState } from 'react';
import { Check, ChevronDown, Copy, ExternalLink, Loader2, X } from 'lucide-react';
import { useFirebaseAuth } from '../contexts/FirebaseAuthContext';
import { FIREBASE_AUTH_CALLBACK_URL, FIREBASE_PROJECT_ID } from '../lib/firebase';

interface AuthModalProps {
  open: boolean;
  localItemCount: number;
  onClose: () => void;
}

export default function AuthModal({
  open,
  localItemCount,
  onClose,
}: AuthModalProps) {
  const {
    authLoading,
    authError,
    clearAuthError,
    signInWithGitHub,
    signInWithGoogle,
  } = useFirebaseAuth();
  const [copiedField, setCopiedField] = useState<'callback' | 'homepage' | null>(null);
  const [setupOpen, setSetupOpen] = useState(false);

  if (!open) return null;

  const appHomepageUrl =
    typeof window !== 'undefined' && window.location.origin
      ? window.location.origin
      : 'https://key-forklift-rtpfc.firebaseapp.com';

  const handleClose = () => {
    clearAuthError();
    onClose();
  };

  const handleGitHub = async () => {
    const ok = await signInWithGitHub();
    if (ok) onClose();
  };

  const handleGoogle = async () => {
    const ok = await signInWithGoogle();
    if (ok) onClose();
  };

  const handleCopy = async (value: string, field: 'callback' | 'homepage') => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedField(field);
      setTimeout(() => setCopiedField(null), 1800);
    } catch {
      // Clipboard blocked
    }
  };

  const showGitHubSetupHint = Boolean(
    authError &&
      (authError.includes('not yet enabled') ||
        authError.includes('OAuth configuration mismatch') ||
        authError.includes('not authorized'))
  );
  const isSetupVisible = setupOpen || showGitHubSetupHint;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/45 dark:bg-black/65 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="auth-modal-title"
      onClick={handleClose}
    >
      <div
        className="w-full max-w-md bg-white dark:bg-[#121620] rounded-xl border border-slate-200 dark:border-slate-800 p-6 max-h-[90vh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2
              id="auth-modal-title"
              className="font-display text-xl font-semibold text-[#111318] dark:text-slate-100"
            >
              Sign in to sync your library
            </h2>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
              Connect your GitHub account to personalize your library with your GitHub username and keep saved repositories synced across devices.
            </p>
          </div>
          <button
            type="button"
            onClick={handleClose}
            aria-label="Close sign in dialog"
            className="w-9 h-9 inline-flex items-center justify-center rounded-lg text-slate-500 dark:text-slate-400 hover:text-[#111318] dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors shrink-0 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {localItemCount > 0 && (
          <div className="mt-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-[#F8F9FB] dark:bg-[#0E121B] px-3.5 py-2.5 text-xs text-slate-600 dark:text-slate-400">
            Your <span className="font-mono font-medium text-[#111318] dark:text-slate-100 tabular-nums">{localItemCount}</span> locally saved{' '}
            {localItemCount === 1 ? 'repository' : 'repositories'} will automatically merge into your cloud library after sign-in.
          </div>
        )}

        <div className="mt-5 space-y-2.5">
          <button
            type="button"
            disabled={authLoading}
            onClick={handleGitHub}
            className="w-full py-2.5 px-4 rounded-lg bg-[#111318] hover:bg-[#1D4ED8] dark:bg-slate-100 dark:text-[#0B0E14] dark:hover:bg-[#3B82F6] dark:hover:text-white disabled:opacity-60 text-white text-sm font-medium inline-flex items-center justify-center gap-2.5 transition-colors whitespace-nowrap cursor-pointer"
          >
            {authLoading ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <svg
                className="w-4 h-4 fill-current shrink-0"
                viewBox="0 0 24 24"
                aria-hidden="true"
              >
                <path d="M12 0C5.37 0 0 5.37 0 12c0 5.31 3.435 9.795 8.205 11.385.6.105.825-.255.825-.57 0-.285-.015-1.23-.015-2.235-3.015.555-3.795-.735-4.035-1.41-.135-.345-.72-1.41-1.23-1.695-.42-.225-1.02-.78-.015-.795.945-.015 1.62.87 1.845 1.23 1.08 1.815 2.805 1.305 3.495.99.105-.78.42-1.305.765-1.605-2.67-.3-5.46-1.335-5.46-5.925 0-1.305.465-2.385 1.23-3.225-.12-.3-.54-1.53.12-3.18 0 0 1.005-.315 3.3 1.23.96-.27 1.98-.405 3-.405s2.04.135 3 .405c2.295-1.56 3.3-1.23 3.3-1.23.66 1.65.24 2.88.12 3.18.765.84 1.23 1.905 1.23 3.225 0 4.605-2.805 5.625-5.475 5.925.435.375.81 1.095.81 2.22 0 1.605-.015 2.895-.015 3.3 0 .315.225.69.825.57A12.02 12.02 0 0 0 24 12c0-6.63-5.37-12-12-12Z" />
              </svg>
            )}
            <span>Sign in with GitHub</span>
          </button>

          <button
            type="button"
            disabled={authLoading}
            onClick={handleGoogle}
            className="w-full py-2.5 px-4 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0E121B] hover:border-slate-300 dark:hover:border-slate-600 disabled:opacity-60 text-[#111318] dark:text-slate-100 text-sm font-medium inline-flex items-center justify-center gap-2.5 transition-colors whitespace-nowrap cursor-pointer"
          >
            <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
              <path
                fill="#4285F4"
                d="M23.745 12.27c0-.79-.07-1.54-.19-2.27h-11.3v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82Z"
              />
              <path
                fill="#34A853"
                d="M12.255 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96h-3.98v3.09C3.515 21.3 7.565 24 12.255 24Z"
              />
              <path
                fill="#FBBC05"
                d="M5.525 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62h-3.98a11.86 11.86 0 0 0 0 10.76l3.98-3.09Z"
              />
              <path
                fill="#EA4335"
                d="M12.255 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C18.205 1.19 15.495 0 12.255 0c-4.69 0-8.74 2.7-10.71 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96Z"
              />
            </svg>
            <span>Continue with Google</span>
          </button>
        </div>

        {authError && (
          <div
            role="alert"
            className="mt-4 rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50/70 dark:bg-red-950/40 p-3.5 text-xs text-red-700 dark:text-red-300 leading-relaxed"
          >
            <p>{authError}</p>
          </div>
        )}

        {/* GitHub OAuth Callback & Configuration Reference */}
        <div className="mt-4 pt-4 border-t border-slate-100 dark:border-slate-800/80">
          <button
            type="button"
            onClick={() => setSetupOpen((prev) => !prev)}
            aria-expanded={isSetupVisible}
            className="w-full flex items-center justify-between gap-2 text-xs font-medium text-slate-600 dark:text-slate-400 hover:text-[#111318] dark:hover:text-slate-100 transition-colors cursor-pointer"
          >
            <span>GitHub OAuth callback configuration</span>
            <ChevronDown
              className={`w-3.5 h-3.5 transition-transform ${isSetupVisible ? 'rotate-180' : ''}`}
            />
          </button>

          {isSetupVisible && (
            <div className="mt-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-[#F8F9FB] dark:bg-[#0E121B] p-3.5 space-y-3 text-xs">
              <div>
                <div className="text-[11px] font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Authorization callback URL
                </div>
                <div className="flex items-center gap-2 bg-white dark:bg-[#0B0E14] rounded border border-slate-200 dark:border-slate-700 px-2.5 py-1.5">
                  <code className="flex-1 font-mono text-[11px] text-[#111318] dark:text-slate-100 truncate">
                    {FIREBASE_AUTH_CALLBACK_URL}
                  </code>
                  <button
                    type="button"
                    onClick={() => handleCopy(FIREBASE_AUTH_CALLBACK_URL, 'callback')}
                    className="text-slate-500 dark:text-slate-400 hover:text-[#1D4ED8] dark:hover:text-[#60A5FA] shrink-0 cursor-pointer"
                    aria-label="Copy authorization callback URL"
                  >
                    {copiedField === 'callback' ? (
                      <Check className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                  </button>
                </div>
              </div>

              <div>
                <div className="text-[11px] font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Homepage URL
                </div>
                <div className="flex items-center gap-2 bg-white dark:bg-[#0B0E14] rounded border border-slate-200 dark:border-slate-700 px-2.5 py-1.5">
                  <code className="flex-1 font-mono text-[11px] text-[#111318] dark:text-slate-100 truncate">
                    {appHomepageUrl}
                  </code>
                  <button
                    type="button"
                    onClick={() => handleCopy(appHomepageUrl, 'homepage')}
                    className="text-slate-500 dark:text-slate-400 hover:text-[#1D4ED8] dark:hover:text-[#60A5FA] shrink-0 cursor-pointer"
                    aria-label="Copy homepage URL"
                  >
                    {copiedField === 'homepage' ? (
                      <Check className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                  </button>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 pt-1 text-[11px] font-medium">
                <a
                  href="https://github.com/settings/applications/new"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-[#1D4ED8] dark:text-[#60A5FA] hover:underline underline-offset-2"
                >
                  <span>1. GitHub OAuth App</span>
                  <ExternalLink className="w-3 h-3" />
                </a>
                <span aria-hidden="true" className="text-slate-400">·</span>
                <a
                  href={`https://console.firebase.google.com/project/${encodeURIComponent(FIREBASE_PROJECT_ID)}/authentication/providers`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-[#1D4ED8] dark:text-[#60A5FA] hover:underline underline-offset-2"
                >
                  <span>2. Enable in Firebase Console</span>
                  <ExternalLink className="w-3 h-3" />
                </a>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
