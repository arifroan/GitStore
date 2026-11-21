import React, { createContext, useContext, useEffect, useState } from 'react';
import {
  onAuthStateChanged,
  sendEmailVerification,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import {
  auth,
  FIREBASE_PROJECT_ID,
  githubProvider,
  googleProvider,
} from '../lib/firebase';

interface FirebaseAuthContextValue {
  user: User | null;
  authReady: boolean;
  authLoading: boolean;
  authError: string | null;
  verificationSent: boolean;
  clearAuthError: () => void;
  signInWithGitHub: () => Promise<boolean>;
  signInWithGoogle: () => Promise<boolean>;
  signOutUser: () => Promise<void>;
  sendVerification: () => Promise<void>;
  refreshAuthUser: () => Promise<void>;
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
    return `GitHub sign-in is not yet enabled in Firebase project "${FIREBASE_PROJECT_ID}". Enable GitHub under Authentication -> Sign-in method in the Firebase Console, or sign in with Google below.`;
  }
  if (code === 'auth/account-exists-with-different-credential') {
    return 'An account already exists with the same email address using a different sign-in provider. Please sign in with your original provider.';
  }
  if (code === 'auth/popup-blocked') {
    return 'Sign-in popup was blocked by your browser. Please allow popups for this site and try again.';
  }
  if (code === 'auth/unauthorized-domain') {
    return 'This domain is not authorized in Firebase Authentication. Add this domain under Authentication -> Settings -> Authorized domains in Firebase Console.';
  }
  return error instanceof Error ? error.message : 'Unable to complete sign-in. Please try again.';
}

export function FirebaseAuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [verificationSent, setVerificationSent] = useState(false);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
      if (!nextUser) {
        setVerificationSent(false);
      }
    });
    return () => unsubscribe();
  }, []);

  const signInWithGitHub = async (): Promise<boolean> => {
    setAuthLoading(true);
    setAuthError(null);
    try {
      await signInWithPopup(auth, githubProvider);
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

  return (
    <FirebaseAuthContext.Provider
      value={{
        user,
        authReady,
        authLoading,
        authError,
        verificationSent,
        clearAuthError: () => setAuthError(null),
        signInWithGitHub,
        signInWithGoogle,
        signOutUser,
        sendVerification,
        refreshAuthUser,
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
