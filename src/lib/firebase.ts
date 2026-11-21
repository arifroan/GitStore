import { initializeApp } from 'firebase/app';
import {
  getAuth,
  GithubAuthProvider,
  GoogleAuthProvider,
  type User,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocFromServer,
  getFirestore,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import type { LibraryItem } from '../types/store';

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);

export const githubProvider = new GithubAuthProvider();
githubProvider.addScope('read:user');
githubProvider.addScope('user:email');

export const googleProvider = new GoogleAuthProvider();

export const FIREBASE_PROJECT_ID = firebaseConfig.projectId;
export const FIREBASE_AUTH_CALLBACK_URL = `https://${firebaseConfig.authDomain}/__/auth/handler`;

// Startup connection check per Firebase integration guidelines
async function testConnection() {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}
void testConnection();

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

// --- Blueprint-Synchronized Sanitization Helpers ---
const VALID_ID_REGEX = /^[a-zA-Z0-9_-]+$/;
const SLUG_SEGMENT_REGEX = /^[A-Za-z0-9_.-]+$/;
const GITHUB_USERNAME_REGEX = /^[A-Za-z0-9-]+$/;

function clampString(value: string | null | undefined, maxLength: number, fallback = ''): string {
  const trimmed = (value ?? '').trim();
  const safe = trimmed.length > 0 ? trimmed : fallback;
  return safe.slice(0, maxLength);
}

export function sanitizeGitHubUsername(value: string | null | undefined): string | null {
  const cleaned = (value ?? '').trim().replace(/^@+/, '').slice(0, 39);
  if (!cleaned || !GITHUB_USERNAME_REGEX.test(cleaned)) {
    return null;
  }
  return cleaned;
}

/**
 * Generates a deterministic Firestore document ID matching ^[a-zA-Z0-9_-]+$ (max 128 chars).
 */
export function toLibraryDocId(owner: string, repo: string): string {
  const safeOwner = owner.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 60) || 'owner';
  const safeRepo = repo.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 60) || 'repo';
  const combined = `${safeOwner}__${safeRepo}`.slice(0, 128);
  return VALID_ID_REGEX.test(combined) ? combined : 'repo_item';
}

function getProviderLabel(user: User): 'github.com' | 'google.com' | 'other' {
  const id = user.providerData?.[0]?.providerId;
  if (id === 'github.com') return 'github.com';
  if (id === 'google.com') return 'google.com';
  return 'other';
}

/**
 * Creates or refreshes /users/{user.uid} (Master Gate parent document for private library)
 * and returns the persisted GitHub username if available.
 */
export async function ensureUserProfile(
  user: User,
  githubUsername?: string | null
): Promise<{ githubUsername: string | null }> {
  if (!VALID_ID_REGEX.test(user.uid)) {
    throw new Error('Invalid user UID format.');
  }

  const userPath = `users/${user.uid}`;
  const userRef = doc(db, 'users', user.uid);
  const safeGithubUsername = sanitizeGitHubUsername(githubUsername);
  const displayName = clampString(
    user.displayName || safeGithubUsername || user.email?.split('@')[0],
    120,
    'GitiStore User'
  );
  const photoUrl = clampString(user.photoURL, 500, '');
  const provider = getProviderLabel(user);

  try {
    const snap = await getDoc(userRef);
    if (!snap.exists()) {
      const payload: Record<string, unknown> = {
        uid: user.uid,
        displayName,
        provider,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (safeGithubUsername) {
        payload.githubUsername = safeGithubUsername;
      }
      if (photoUrl) {
        payload.photoUrl = photoUrl;
      }
      await setDoc(userRef, payload);
      return { githubUsername: safeGithubUsername };
    } else {
      const existingData = snap.data();
      const persistedUsername =
        safeGithubUsername ??
        sanitizeGitHubUsername(
          typeof existingData.githubUsername === 'string' ? existingData.githubUsername : null
        );
      const updatePayload: Record<string, unknown> = {
        displayName,
        provider,
        updatedAt: serverTimestamp(),
      };
      if (safeGithubUsername) {
        updatePayload.githubUsername = safeGithubUsername;
      }
      if (photoUrl) {
        updatePayload.photoUrl = photoUrl;
      }
      await updateDoc(userRef, updatePayload);
      return { githubUsername: persistedUsername };
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, userPath);
  }
}

/**
 * Saves or updates a repository inside /users/{user.uid}/library/{itemId}.
 */
export async function upsertSavedRepository(user: User, item: LibraryItem): Promise<void> {
  const owner = clampString(item.owner, 100);
  const repo = clampString(item.repo, 100);
  if (!SLUG_SEGMENT_REGEX.test(owner) || !SLUG_SEGMENT_REGEX.test(repo)) {
    throw new Error('Invalid repository owner or name.');
  }

  const fullName = `${owner}/${repo}`.slice(0, 205);
  const itemId = toLibraryDocId(owner, repo);
  const itemPath = `users/${user.uid}/library/${itemId}`;
  const itemRef = doc(db, 'users', user.uid, 'library', itemId);

  const safeStars = Number.isFinite(item.stars)
    ? Math.min(Math.max(Math.round(item.stars), 0), 10_000_000)
    : 0;
  const safeInstallCommand = clampString(item.installCommand, 240, '');

  const mutableFields: Record<string, unknown> = {
    name: clampString(item.name, 120, repo),
    description: clampString(item.description, 500, ''),
    category: clampString(item.category, 60, 'Developer Tools'),
    language: clampString(item.language, 60, 'Multi-language'),
    stars: safeStars,
    defaultBranch: clampString(item.defaultBranch, 100, 'main'),
    updatedAt: serverTimestamp(),
  };
  if (safeInstallCommand) {
    mutableFields.installCommand = safeInstallCommand;
  }

  try {
    const existingSnap = await getDoc(itemRef);
    if (!existingSnap.exists()) {
      const createPayload: Record<string, unknown> = {
        ownerUid: user.uid,
        fullName,
        owner,
        repo,
        ...mutableFields,
        createdAt: serverTimestamp(),
      };
      await setDoc(itemRef, createPayload);
    } else {
      await updateDoc(itemRef, mutableFields);
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, itemPath);
  }
}

/**
 * Deletes a saved repository from /users/{user.uid}/library/{itemId}.
 */
export async function deleteSavedRepository(user: User, owner: string, repo: string): Promise<void> {
  const itemId = toLibraryDocId(owner, repo);
  const itemPath = `users/${user.uid}/library/${itemId}`;
  try {
    await deleteDoc(doc(db, 'users', user.uid, 'library', itemId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, itemPath);
  }
}

/**
 * Clears all saved repositories for the signed-in user in a batch.
 */
export async function clearSavedRepositories(user: User, items: LibraryItem[]): Promise<void> {
  if (items.length === 0) return;
  const path = `users/${user.uid}/library`;
  try {
    const batch = writeBatch(db);
    for (const item of items) {
      const itemId = toLibraryDocId(item.owner, item.repo);
      batch.delete(doc(db, 'users', user.uid, 'library', itemId));
    }
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

/**
 * Real-time subscription to /users/{user.uid}/library constrained by ownerUid == user.uid.
 */
export function subscribeUserLibrary(
  user: User,
  onItems: (items: LibraryItem[]) => void,
  onSyncError?: (err: Error) => void
): Unsubscribe {
  const collectionPath = `users/${user.uid}/library`;
  const libraryQuery = query(
    collection(db, 'users', user.uid, 'library'),
    where('ownerUid', '==', user.uid)
  );

  return onSnapshot(
    libraryQuery,
    (snapshot) => {
      const items: LibraryItem[] = snapshot.docs.map((docSnap) => {
        const data = docSnap.data();
        const createdTs = data.createdAt instanceof Timestamp ? data.createdAt.toDate() : null;
        return {
          fullName: String(data.fullName ?? ''),
          owner: String(data.owner ?? ''),
          repo: String(data.repo ?? ''),
          name: String(data.name ?? data.repo ?? ''),
          description: String(data.description ?? ''),
          category: String(data.category ?? 'Developer Tools'),
          language: String(data.language ?? 'Multi-language'),
          stars: typeof data.stars === 'number' ? data.stars : 0,
          defaultBranch: String(data.defaultBranch ?? 'main'),
          installCommand:
            typeof data.installCommand === 'string' && data.installCommand
              ? data.installCommand
              : undefined,
          savedAt: createdTs ? createdTs.toISOString() : new Date().toISOString(),
        };
      });

      items.sort((a, b) => new Date(b.savedAt).getTime() - new Date(a.savedAt).getTime());
      onItems(items);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, collectionPath);
      } catch (wrapped) {
        if (onSyncError && wrapped instanceof Error) {
          onSyncError(wrapped);
        }
      }
    }
  );
}
