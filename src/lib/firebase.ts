import { getApp, getApps, initializeApp, type FirebaseApp } from 'firebase/app';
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
  getDocs,
  getDocFromServer,
  getFirestore,
  initializeFirestore,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
  type Firestore,
  type Unsubscribe,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import type {
  CollectionColor,
  ConnectedOrganization,
  GitHubStarsSyncConfig,
  LibraryCollection,
  LibraryItem,
} from '../types/store';
import {
  generateShareId,
  isValidShareId,
  MAX_CLOUD_SHARE_REPOS,
  type SharedLibrarySnapshot,
  type SharedLibrarySnapshotItem,
} from './libraryShare';

const app: FirebaseApp =
  getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);

function createFirestoreInstance(
  firebaseApp: FirebaseApp,
  databaseId: string
): Firestore {
  try {
    return initializeFirestore(
      firebaseApp,
      {
        experimentalForceLongPolling: true,
        experimentalLongPollingOptions: {
          timeoutSeconds: 20,
        },
      },
      databaseId
    );
  } catch {
    return getFirestore(firebaseApp, databaseId);
  }
}

export const db = createFirestoreInstance(
  app,
  firebaseConfig.firestoreDatabaseId
);
export const auth = getAuth(app);

export const githubProvider = new GithubAuthProvider();
githubProvider.addScope('read:user');
githubProvider.addScope('user:email');
githubProvider.setCustomParameters({ allow_signup: 'true' });

export const googleProvider = new GoogleAuthProvider();

export const FIREBASE_PROJECT_ID = firebaseConfig.projectId;
export const FIREBASE_AUTH_CALLBACK_URL = `https://${firebaseConfig.authDomain || 'key-forklift-rtpfc.firebaseapp.com'}/__/auth/handler`;

// Startup connection check per Firebase integration guidelines
async function testConnection() {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return;
  }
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
const VALID_COLLECTION_ID_REGEX = /^[a-zA-Z0-9_-]{1,64}$/;
const SLUG_SEGMENT_REGEX = /^[A-Za-z0-9_.-]+$/;
const GITHUB_USERNAME_REGEX = /^[A-Za-z0-9-]+$/;
const ALLOWED_COLLECTION_COLORS: ReadonlySet<CollectionColor> = new Set([
  'blue',
  'emerald',
  'amber',
  'violet',
  'rose',
  'slate',
]);

function clampString(value: string | null | undefined, maxLength: number, fallback = ''): string {
  const trimmed = (value ?? '').trim();
  const safe = trimmed.length > 0 ? trimmed : fallback;
  return safe.slice(0, maxLength);
}

export function sanitizeCollectionId(value: string | null | undefined): string | null {
  const cleaned = (value ?? '').trim().slice(0, 64);
  if (!cleaned || !VALID_COLLECTION_ID_REGEX.test(cleaned)) {
    return null;
  }
  return cleaned;
}

export function sanitizeCollectionColor(value: string | null | undefined): CollectionColor {
  if (value && ALLOWED_COLLECTION_COLORS.has(value as CollectionColor)) {
    return value as CollectionColor;
  }
  return 'blue';
}

export function sanitizePersonalNote(value: string | null | undefined): string {
  return (value ?? '').trim().slice(0, 500);
}

export function sanitizePersonalTags(tags: string[] | null | undefined): string[] {
  if (!Array.isArray(tags)) return [];
  const seen = new Set<string>();
  const cleaned: string[] = [];
  for (const raw of tags) {
    if (typeof raw !== 'string') continue;
    const trimmed = raw.trim().replace(/\s+/g, ' ').slice(0, 24);
    if (!trimmed) continue;
    const key = trimmed.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    cleaned.push(trimmed);
    if (cleaned.length >= 5) break;
  }
  return cleaned;
}

export function generateCollectionId(name: string): string {
  const slug = name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 36);
  const suffix = Math.random().toString(36).slice(2, 8);
  const id = `col_${slug || 'list'}_${suffix}`.slice(0, 64);
  return VALID_COLLECTION_ID_REGEX.test(id) ? id : `col_${suffix}`;
}

export function sanitizeGitHubUsername(value: string | null | undefined): string | null {
  const cleaned = (value ?? '').trim().replace(/^@+/, '').slice(0, 39);
  if (!cleaned || !GITHUB_USERNAME_REGEX.test(cleaned)) {
    return null;
  }
  return cleaned;
}

export function sanitizeOrgLogin(value: string | null | undefined): string | null {
  const cleaned = (value ?? '').trim().replace(/^@+/, '').slice(0, 39);
  if (!cleaned || !GITHUB_USERNAME_REGEX.test(cleaned)) {
    return null;
  }
  return cleaned;
}

export function toOrgDocId(login: string): string {
  return login.trim().toLowerCase().replace(/[^a-z0-9-]/g, '').slice(0, 39);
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
 * and returns the persisted GitHub username and optional GitHub Stars auto-import config.
 */
export async function ensureUserProfile(
  user: User,
  githubUsername?: string | null
): Promise<{
  githubUsername: string | null;
  starsSync: GitHubStarsSyncConfig | null;
}> {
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
      return { githubUsername: safeGithubUsername, starsSync: null };
    } else {
      const existingData = snap.data();
      const persistedUsername =
        safeGithubUsername ??
        sanitizeGitHubUsername(
          typeof existingData.githubUsername === 'string' ? existingData.githubUsername : null
        );
      const starsLastSyncedTs =
        existingData.starsLastSyncedAt instanceof Timestamp
          ? existingData.starsLastSyncedAt.toDate()
          : null;
      const persistedStarsSync: GitHubStarsSyncConfig | null =
        typeof existingData.starsAutoImport === 'boolean' ||
        typeof existingData.starsUsername === 'string'
          ? {
              enabled: Boolean(existingData.starsAutoImport),
              username: sanitizeGitHubUsername(
                typeof existingData.starsUsername === 'string' ? existingData.starsUsername : null
              ),
              collectionId: sanitizeCollectionId(
                typeof existingData.starsCollectionId === 'string'
                  ? existingData.starsCollectionId
                  : null
              ),
              lastSyncedAt: starsLastSyncedTs ? starsLastSyncedTs.toISOString() : null,
            }
          : null;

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
      return { githubUsername: persistedUsername, starsSync: persistedStarsSync };
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, userPath);
  }
}

/**
 * Persists the user's optional GitHub Stars auto-import settings on /users/{user.uid}.
 */
export async function updateUserStarsSyncConfig(
  user: User,
  patch: {
    enabled?: boolean;
    username?: string | null;
    collectionId?: string | null;
    markSyncedNow?: boolean;
  }
): Promise<void> {
  if (!VALID_ID_REGEX.test(user.uid)) {
    throw new Error('Invalid user UID format.');
  }

  const userPath = `users/${user.uid}`;
  const userRef = doc(db, 'users', user.uid);
  const updatePayload: Record<string, unknown> = {
    updatedAt: serverTimestamp(),
  };

  if (typeof patch.enabled === 'boolean') {
    updatePayload.starsAutoImport = patch.enabled;
  }
  const safeUsername = sanitizeGitHubUsername(patch.username);
  if (safeUsername) {
    updatePayload.starsUsername = safeUsername;
  }
  const safeCollectionId = sanitizeCollectionId(patch.collectionId);
  if (safeCollectionId) {
    updatePayload.starsCollectionId = safeCollectionId;
  }
  if (patch.markSyncedNow) {
    updatePayload.starsLastSyncedAt = serverTimestamp();
  }

  try {
    await updateDoc(userRef, updatePayload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, userPath);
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
  const safeCollectionId = sanitizeCollectionId(item.collectionId);
  const safeNote = sanitizePersonalNote(item.note);
  const safeTags = sanitizePersonalTags(item.tags);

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
  if (item.collectionId !== undefined) {
    mutableFields.collectionId = safeCollectionId;
  }
  if (item.note !== undefined) {
    mutableFields.note = safeNote;
  }
  if (item.tags !== undefined) {
    mutableFields.tags = safeTags;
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
 * Updates only personal curation fields (collectionId, note, tags) on an existing saved repository.
 */
export async function updateSavedRepositoryCuration(
  user: User,
  owner: string,
  repo: string,
  patch: {
    collectionId?: string | null;
    note?: string;
    tags?: string[];
  }
): Promise<void> {
  const itemId = toLibraryDocId(owner, repo);
  const itemPath = `users/${user.uid}/library/${itemId}`;
  const itemRef = doc(db, 'users', user.uid, 'library', itemId);

  const updatePayload: Record<string, unknown> = {
    updatedAt: serverTimestamp(),
  };
  if ('collectionId' in patch) {
    updatePayload.collectionId = sanitizeCollectionId(patch.collectionId);
  }
  if ('note' in patch) {
    updatePayload.note = sanitizePersonalNote(patch.note);
  }
  if ('tags' in patch) {
    updatePayload.tags = sanitizePersonalTags(patch.tags);
  }

  try {
    await updateDoc(itemRef, updatePayload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, itemPath);
  }
}

/**
 * Creates or updates a user collection inside /users/{user.uid}/collections/{collectionId}.
 */
export async function upsertLibraryCollection(
  user: User,
  col: { id: string; name: string; color: CollectionColor }
): Promise<void> {
  const safeId = sanitizeCollectionId(col.id);
  const safeName = clampString(col.name, 40);
  if (!safeId || !safeName) {
    throw new Error('Collection name must be between 1 and 40 characters.');
  }
  const safeColor = sanitizeCollectionColor(col.color);
  const colPath = `users/${user.uid}/collections/${safeId}`;
  const colRef = doc(db, 'users', user.uid, 'collections', safeId);

  try {
    const existingSnap = await getDoc(colRef);
    if (!existingSnap.exists()) {
      await setDoc(colRef, {
        id: safeId,
        ownerUid: user.uid,
        name: safeName,
        color: safeColor,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(colRef, {
        name: safeName,
        color: safeColor,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, colPath);
  }
}

/**
 * Deletes a collection and unassigns any library repositories currently referencing it.
 */
export async function deleteLibraryCollection(
  user: User,
  collectionId: string,
  affectedItems: LibraryItem[]
): Promise<void> {
  const safeId = sanitizeCollectionId(collectionId);
  if (!safeId) return;
  const colPath = `users/${user.uid}/collections/${safeId}`;

  try {
    const batch = writeBatch(db);
    batch.delete(doc(db, 'users', user.uid, 'collections', safeId));
    for (const item of affectedItems) {
      if (item.collectionId === safeId) {
        const itemId = toLibraryDocId(item.owner, item.repo);
        batch.update(doc(db, 'users', user.uid, 'library', itemId), {
          collectionId: null,
          updatedAt: serverTimestamp(),
        });
      }
    }
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, colPath);
  }
}

/**
 * Real-time subscription to /users/{user.uid}/collections constrained by ownerUid == user.uid.
 */
export function subscribeUserCollections(
  user: User,
  onCollections: (collections: LibraryCollection[]) => void,
  onSyncError?: (err: Error) => void
): Unsubscribe {
  const collectionPath = `users/${user.uid}/collections`;
  const collectionsQuery = query(
    collection(db, 'users', user.uid, 'collections'),
    where('ownerUid', '==', user.uid)
  );

  return onSnapshot(
    collectionsQuery,
    (snapshot) => {
      const list: LibraryCollection[] = snapshot.docs.map((docSnap) => {
        const data = docSnap.data();
        const createdTs = data.createdAt instanceof Timestamp ? data.createdAt.toDate() : null;
        const updatedTs = data.updatedAt instanceof Timestamp ? data.updatedAt.toDate() : null;
        return {
          id: String(data.id ?? docSnap.id),
          name: String(data.name ?? 'Collection'),
          color: sanitizeCollectionColor(typeof data.color === 'string' ? data.color : 'blue'),
          createdAt: createdTs ? createdTs.toISOString() : new Date().toISOString(),
          updatedAt: updatedTs ? updatedTs.toISOString() : new Date().toISOString(),
        };
      });

      list.sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());
      onCollections(list);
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
          collectionId:
            typeof data.collectionId === 'string' && data.collectionId
              ? data.collectionId
              : null,
          note: typeof data.note === 'string' ? data.note : '',
          tags: Array.isArray(data.tags)
            ? data.tags.filter((t): t is string => typeof t === 'string')
            : [],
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

/**
 * Batch-upserts multiple repositories with bounded concurrency while preserving
 * existing personal notes, tags, and createdAt timestamps.
 */
export async function upsertSavedRepositoriesBatch(
  user: User,
  items: LibraryItem[]
): Promise<void> {
  if (items.length === 0) return;
  const CONCURRENCY = 6;
  let cursor = 0;

  const worker = async () => {
    while (cursor < items.length) {
      const idx = cursor;
      cursor += 1;
      await upsertSavedRepository(user, items[idx]);
    }
  };

  await Promise.all(
    Array.from({ length: Math.min(CONCURRENCY, items.length) }, () => worker())
  );
}

/**
 * Creates or updates a connected GitHub Organization inside /users/{user.uid}/organizations/{orgId}.
 */
export async function upsertConnectedOrganization(
  user: User,
  org: {
    login: string;
    name: string;
    avatarUrl?: string | null;
    description?: string | null;
    collectionId: string;
    publicReposCount: number;
    importedCount: number;
    includeForks: boolean;
    includeArchived: boolean;
  }
): Promise<void> {
  const safeLogin = sanitizeOrgLogin(org.login);
  const safeId = safeLogin ? toOrgDocId(safeLogin) : '';
  const safeCollectionId = sanitizeCollectionId(org.collectionId);
  if (!safeLogin || !safeId || !safeCollectionId) {
    throw new Error('Invalid GitHub organization or linked collection.');
  }

  const orgPath = `users/${user.uid}/organizations/${safeId}`;
  const orgRef = doc(db, 'users', user.uid, 'organizations', safeId);

  const safeAvatar = clampString(org.avatarUrl ?? '', 500, '');
  const safeDescription = clampString(org.description ?? '', 300, '');
  const safePublicRepos = Number.isFinite(org.publicReposCount)
    ? Math.min(Math.max(Math.round(org.publicReposCount), 0), 100_000)
    : 0;
  const safeImported = Number.isFinite(org.importedCount)
    ? Math.min(Math.max(Math.round(org.importedCount), 0), 1_000)
    : 0;

  const mutableFields: Record<string, unknown> = {
    name: clampString(org.name, 100, safeLogin),
    collectionId: safeCollectionId,
    publicReposCount: safePublicRepos,
    importedCount: safeImported,
    includeForks: Boolean(org.includeForks),
    includeArchived: Boolean(org.includeArchived),
    lastSyncedAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  if (safeAvatar) {
    mutableFields.avatarUrl = safeAvatar;
  }
  if (safeDescription) {
    mutableFields.description = safeDescription;
  }

  try {
    const existingSnap = await getDoc(orgRef);
    if (!existingSnap.exists()) {
      await setDoc(orgRef, {
        id: safeId,
        ownerUid: user.uid,
        login: safeLogin,
        ...mutableFields,
        createdAt: serverTimestamp(),
      });
    } else {
      await updateDoc(orgRef, mutableFields);
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, orgPath);
  }
}

/**
 * Deletes a connected GitHub Organization from /users/{user.uid}/organizations/{orgId}.
 */
export async function deleteConnectedOrganization(
  user: User,
  orgId: string
): Promise<void> {
  const safeId = toOrgDocId(orgId);
  if (!safeId) return;
  const orgPath = `users/${user.uid}/organizations/${safeId}`;
  try {
    await deleteDoc(doc(db, 'users', user.uid, 'organizations', safeId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, orgPath);
  }
}

/**
 * Real-time subscription to /users/{user.uid}/organizations constrained by ownerUid == user.uid.
 */
export function subscribeUserOrganizations(
  user: User,
  onOrganizations: (orgs: ConnectedOrganization[]) => void,
  onSyncError?: (err: Error) => void
): Unsubscribe {
  const collectionPath = `users/${user.uid}/organizations`;
  const orgsQuery = query(
    collection(db, 'users', user.uid, 'organizations'),
    where('ownerUid', '==', user.uid)
  );

  return onSnapshot(
    orgsQuery,
    (snapshot) => {
      const list: ConnectedOrganization[] = snapshot.docs.map((docSnap) => {
        const data = docSnap.data();
        const createdTs = data.createdAt instanceof Timestamp ? data.createdAt.toDate() : null;
        const updatedTs = data.updatedAt instanceof Timestamp ? data.updatedAt.toDate() : null;
        const syncedTs =
          data.lastSyncedAt instanceof Timestamp ? data.lastSyncedAt.toDate() : null;
        return {
          id: String(data.id ?? docSnap.id),
          login: String(data.login ?? docSnap.id),
          name: String(data.name ?? data.login ?? docSnap.id),
          avatarUrl:
            typeof data.avatarUrl === 'string' && data.avatarUrl ? data.avatarUrl : undefined,
          description:
            typeof data.description === 'string' && data.description
              ? data.description
              : undefined,
          collectionId: String(data.collectionId ?? ''),
          publicReposCount:
            typeof data.publicReposCount === 'number' ? data.publicReposCount : 0,
          importedCount: typeof data.importedCount === 'number' ? data.importedCount : 0,
          includeForks: Boolean(data.includeForks),
          includeArchived: Boolean(data.includeArchived),
          lastSyncedAt: syncedTs ? syncedTs.toISOString() : new Date().toISOString(),
          createdAt: createdTs ? createdTs.toISOString() : new Date().toISOString(),
          updatedAt: updatedTs ? updatedTs.toISOString() : new Date().toISOString(),
        };
      });

      list.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
      onOrganizations(list);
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

/**
 * Publishes an immutable public snapshot of a curated collection to
 * /sharedLibraries/{shareId} and /sharedLibraries/{shareId}/items/{itemId}
 * in an atomic batch so friends can view and import it via URL or QR code.
 */
export async function publishSharedLibrarySnapshot(
  user: User,
  options: {
    title: string;
    curator?: string | null;
    color: CollectionColor;
    items: LibraryItem[];
    includeNotes: boolean;
  }
): Promise<{ shareId: string; itemCount: number; truncatedCount: number }> {
  if (!VALID_ID_REGEX.test(user.uid)) {
    throw new Error('Invalid user UID.');
  }

  // Filter valid repository slugs and cap at 100 items (blueprint + rules invariant)
  const validItems: LibraryItem[] = [];
  const seen = new Set<string>();
  for (const item of options.items) {
    const safeOwner = clampString(item.owner, 100);
    const safeRepo = clampString(item.repo, 100);
    const safeFullName = `${safeOwner}/${safeRepo}`;
    if (
      !SLUG_SEGMENT_REGEX.test(safeOwner) ||
      !SLUG_SEGMENT_REGEX.test(safeRepo) ||
      safeFullName.length < 3 ||
      safeFullName.length > 205
    ) {
      continue;
    }
    const key = safeFullName.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    validItems.push(item);
    if (validItems.length >= MAX_CLOUD_SHARE_REPOS) break;
  }

  if (validItems.length === 0) {
    throw new Error('Add at least one valid repository before sharing.');
  }

  const shareId = generateShareId(10);
  const safeTitle = clampString(options.title, 80, 'Curated Library');
  const safeColor = sanitizeCollectionColor(options.color);
  // Strip any email-like strings from public curator label (PII isolation)
  const rawCurator = (options.curator ?? '').trim();
  const safeCurator =
    rawCurator && !rawCurator.includes('@gmail.') && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(rawCurator)
      ? rawCurator.slice(0, 60)
      : '';

  const sharePath = `sharedLibraries/${shareId}`;
  const shareRef = doc(db, 'sharedLibraries', shareId);

  const rootPayload: Record<string, unknown> = {
    id: shareId,
    ownerUid: user.uid,
    title: safeTitle,
    color: safeColor,
    itemCount: validItems.length,
    createdAt: serverTimestamp(),
  };
  if (safeCurator) {
    rootPayload.curator = safeCurator;
  }

  try {
    const batch = writeBatch(db);
    batch.set(shareRef, rootPayload);

    for (const item of validItems) {
      const safeOwner = clampString(item.owner, 100);
      const safeRepo = clampString(item.repo, 100);
      const docId = toLibraryDocId(safeOwner, safeRepo);
      const itemRef = doc(db, 'sharedLibraries', shareId, 'items', docId);
      const safeStars = Number.isFinite(item.stars)
        ? Math.min(Math.max(Math.round(item.stars), 0), 10_000_000)
        : 0;

      const itemPayload: Record<string, unknown> = {
        shareId,
        ownerUid: user.uid,
        fullName: `${safeOwner}/${safeRepo}`,
        owner: safeOwner,
        repo: safeRepo,
        name: clampString(item.name, 120, safeRepo),
        description: clampString(item.description, 500, ''),
        category: clampString(item.category, 60, 'Developer Tools'),
        language: clampString(item.language, 60, 'Multi-language'),
        stars: safeStars,
        defaultBranch: clampString(item.defaultBranch, 100, 'main'),
        createdAt: serverTimestamp(),
      };

      if (options.includeNotes) {
        const cleanNote = sanitizePersonalNote(item.note);
        if (cleanNote) itemPayload.note = cleanNote;
        const cleanTags = sanitizePersonalTags(item.tags);
        if (cleanTags.length > 0) itemPayload.tags = cleanTags;
      }

      batch.set(itemRef, itemPayload);
    }

    await batch.commit();
    return {
      shareId,
      itemCount: validItems.length,
      truncatedCount: Math.max(0, options.items.length - validItems.length),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, sharePath);
  }
}

/**
 * Loads a public shared library snapshot and its items from Firestore.
 */
export async function fetchSharedLibrarySnapshot(
  shareId: string
): Promise<SharedLibrarySnapshot | null> {
  if (!isValidShareId(shareId)) {
    return null;
  }

  const sharePath = `sharedLibraries/${shareId}`;
  try {
    const rootSnap = await getDoc(doc(db, 'sharedLibraries', shareId));
    if (!rootSnap.exists()) {
      return null;
    }

    const rootData = rootSnap.data();
    const createdTs =
      rootData.createdAt instanceof Timestamp ? rootData.createdAt.toDate() : null;

    // Pillar 8: query explicitly constrains shareId == shareId to satisfy secure list rule
    const itemsQuery = query(
      collection(db, 'sharedLibraries', shareId, 'items'),
      where('shareId', '==', shareId)
    );
    const itemsSnap = await getDocs(itemsQuery);

    const items: SharedLibrarySnapshotItem[] = itemsSnap.docs.map((docSnap) => {
      const d = docSnap.data();
      return {
        fullName: String(d.fullName ?? ''),
        owner: String(d.owner ?? ''),
        repo: String(d.repo ?? ''),
        name: String(d.name ?? d.repo ?? ''),
        description: String(d.description ?? ''),
        category: String(d.category ?? 'Developer Tools'),
        language: String(d.language ?? 'Multi-language'),
        stars: typeof d.stars === 'number' ? d.stars : 0,
        defaultBranch: String(d.defaultBranch ?? 'main'),
        note: typeof d.note === 'string' && d.note ? d.note : undefined,
        tags: Array.isArray(d.tags)
          ? d.tags.filter((t): t is string => typeof t === 'string')
          : undefined,
      };
    });

    items.sort((a, b) => b.stars - a.stars || a.name.localeCompare(b.name));

    return {
      id: shareId,
      source: 'cloud',
      title: String(rootData.title ?? 'Shared Collection'),
      curator: typeof rootData.curator === 'string' && rootData.curator ? rootData.curator : undefined,
      color: sanitizeCollectionColor(typeof rootData.color === 'string' ? rootData.color : undefined),
      createdAt: createdTs ? createdTs.toISOString() : new Date().toISOString(),
      items,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, sharePath);
  }
}

