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
  LibraryCollection,
  LibraryItem,
} from '../types/store';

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
