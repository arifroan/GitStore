import React, { createContext, useContext, useEffect, useState } from 'react';
import {
  confirmPasswordReset,
  getAdditionalUserInfo,
  onAuthStateChanged,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import {
  auth,
  FIREBASE_PROJECT_ID,
  githubProvider,
  googleProvider,
  sanitizeGitHubUsername,
} from '../lib/firebase';

const GITHUB_USERNAME_STORAGE_PREFIX = 'gitshelf_gh_username_';

function loadCachedGitHubUsername(uid: string): string | null {
  try {
    return sanitizeGitHubUsername(localStorage.getItem(`${GITHUB_USERNAME_STORAGE_PREFIX}${uid}`));
  } catch {
    return null;
  }
}

function saveCachedGitHubUsername(uid: string, username: string | null): void {
  try {
    const key = `${GITHUB_USERNAME_STORAGE_PREFIX}${uid}`;
    if (username) {
      localStorage.setItem(key, username);
    } else {
      localStorage.removeItem(key);
    }
  } catch {
    // Storage unavailable
  }
}

interface FirebaseAuthContextValue {
  user: User | null;
  githubUsername: string | null;
  authReady: boolean;
  authLoading: boolean;
  authError: string | null;
  verificationSent: boolean;
  clearAuthError: () => void;
  setSyncedGitHubUsername: (username: string | null) => void;
  signInWithGitHub: () => Promise<boolean>;
  signInWithGoogle: () => Promise<boolean>;
  signOutUser: () => Promise<void>;
  sendVerification: () => Promise<void>;
  refreshAuthUser: () => Promise<void>;
  sendPasswordReset: (email: string) => Promise<{ ok: boolean; error?: string }>;
  confirmResetPassword: (oobCode: string, newPassword: string) => Promise<{ ok: boolean; error?: string }>;
}

const FirebaseAuthContext = createContext<FirebaseAuthContextValue | null>(null);

function mapFirebaseAuthError(error: unknown): string {
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code?: string }).code)
      : '';

  if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
    return '';
  }
  if (code === 'auth/operation-not-allowed') {
    return `GitHub sign-in is not yet enabled in Firebase project "${FIREBASE_PROJECT_ID}". Enable the GitHub provider in Firebase Console using the callback URL below, or tap Continue with Google above to sync immediately.`;
  }
  if (code === 'auth/account-exists-with-different-credential') {
    return 'An account already exists with the same email address using a different sign-in provider. Please sign in with your original provider.';
  }
  if (code === 'auth/popup-blocked') {
    return 'Sign-in popup was blocked by your browser. Please allow popups for this site and try again.';
  }
  if (code === 'auth/unauthorized-domain') {
    const host = typeof window !== 'undefined' ? window.location.hostname : 'this domain';
    return `Domain "${host}" is not authorized in Firebase Authentication. Add it under Authentication -> Settings -> Authorized domains in Firebase project "${FIREBASE_PROJECT_ID}".`;
  }
  if (code === 'auth/invalid-credential' || code === 'auth/internal-error') {
    return 'GitHub OAuth configuration mismatch. Verify your GitHub OAuth App Client ID, Client Secret, and Authorization Callback URL in Firebase Console.';
  }
  return error instanceof Error ? error.message : 'Unable to complete sign-in. Please try again.';
}

export function FirebaseAuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [githubUsername, setGithubUsername] = useState<string | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [verificationSent, setVerificationSent] = useState(false);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
      if (nextUser) {
        const cached = loadCachedGitHubUsername(nextUser.uid);
        setGithubUsername((prev) => prev ?? cached);
      } else {
        setGithubUsername(null);
        setVerificationSent(false);
      }
    });
    return () => unsubscribe();
  }, []);

  const setSyncedGitHubUsername = (username: string | null) => {
    const clean = sanitizeGitHubUsername(username);
    setGithubUsername(clean);
    if (auth.currentUser && clean) {
      saveCachedGitHubUsername(auth.currentUser.uid, clean);
    }
  };

  const signInWithGitHub = async (): Promise<boolean> => {
    setAuthLoading(true);
    setAuthError(null);
    try {
      const credential = await signInWithPopup(auth, githubProvider);
      const additionalInfo = getAdditionalUserInfo(credential);
      const capturedUsername = sanitizeGitHubUsername(additionalInfo?.username);
      if (capturedUsername) {
        setGithubUsername(capturedUsername);
        saveCachedGitHubUsername(credential.user.uid, capturedUsername);
      }
      return true;
    } catch (error) {
      const msg = mapFirebaseAuthError(error);
      if (msg) setAuthError(msg);
      return false;
    } finally {
      setAuthLoading(false);
    }
  };

  const signInWithGoogle = async (): Promise<boolean> => {
    setAuthLoading(true);
    setAuthError(null);
    try {
      await signInWithPopup(auth, googleProvider);
      return true;
    } catch (error) {
      const msg = mapFirebaseAuthError(error);
      if (msg) setAuthError(msg);
      return false;
    } finally {
      setAuthLoading(false);
    }
  };

  const signOutUser = async (): Promise<void> => {
    setAuthLoading(true);
    setAuthError(null);
    try {
      await signOut(auth);
      setGithubUsername(null);
    } catch (error) {
      setAuthError(mapFirebaseAuthError(error));
    } finally {
      setAuthLoading(false);
    }
  };

  const sendVerification = async (): Promise<void> => {
    if (!auth.currentUser) return;
    setAuthLoading(true);
    setAuthError(null);
    try {
      await sendEmailVerification(auth.currentUser);
      setVerificationSent(true);
    } catch (error) {
      setAuthError(mapFirebaseAuthError(error));
    } finally {
      setAuthLoading(false);
    }
  };

  const refreshAuthUser = async (): Promise<void> => {
    if (!auth.currentUser) return;
    setAuthLoading(true);
    try {
      await auth.currentUser.reload();
      await auth.currentUser.getIdToken(true);
      setUser({ ...auth.currentUser } as User);
    } catch {
      // Ignore reload errors
    } finally {
      setAuthLoading(false);
    }
  };

  const sendPasswordReset = async (email: string): Promise<{ ok: boolean; error?: string }> => {
    const cleanEmail = email.trim();
    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      return { ok: false, error: 'Please enter a valid email address.' };
    }
    setAuthLoading(true);
    setAuthError(null);
    try {
      await sendPasswordResetEmail(auth, cleanEmail);
      return { ok: true };
    } catch (error) {
      const msg = mapFirebaseAuthError(error) || 'Unable to send password recovery email.';
      setAuthError(msg);
      return { ok: false, error: msg };
    } finally {
      setAuthLoading(false);
    }
  };

  const confirmResetPassword = async (
    oobCode: string,
    newPassword: string
  ): Promise<{ ok: boolean; error?: string }> => {
    const cleanCode = oobCode.trim();
    if (!cleanCode) {
      return { ok: false, error: 'Missing or invalid password reset code.' };
    }
    if (newPassword.length < 8) {
      return { ok: false, error: 'New password must be at least 8 characters long.' };
    }
    setAuthLoading(true);
    setAuthError(null);
    try {
      await confirmPasswordReset(auth, cleanCode, newPassword);
      return { ok: true };
    } catch (error) {
      const msg = mapFirebaseAuthError(error) || 'Unable to reset password. The link may have expired.';
      setAuthError(msg);
      return { ok: false, error: msg };
    } finally {
      setAuthLoading(false);
    }
  };

  return (
    <FirebaseAuthContext.Provider
      value={{
        user,
        githubUsername,
        authReady,
        authLoading,
        authError,
        verificationSent,
        clearAuthError: () => setAuthError(null),
        setSyncedGitHubUsername,
        signInWithGitHub,
        signInWithGoogle,
        signOutUser,
        sendVerification,
        refreshAuthUser,
        sendPasswordReset,
        confirmResetPassword,
      }}
    >
      {children}
    </FirebaseAuthContext.Provider>
  );
}

export function useFirebaseAuth(): FirebaseAuthContextValue {
  const ctx = useContext(FirebaseAuthContext);
  if (!ctx) {
    throw new Error('useFirebaseAuth must be used inside FirebaseAuthProvider');
  }
  return ctx;
}
