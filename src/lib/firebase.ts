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
  deleteField,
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
  PublicCuratorProfileData,
  PublicCuratorShowcaseRepo,
  PublishedShareSummary,
  RepoReviewItem,
  UserCommunityActivityItem,
  UserDeveloperProfile,
} from '../types/store';
import {
  buildCloudRepoShareUrl,
  buildCloudShareUrl,
  generateShareId,
  isValidCuratorSlug,
  isValidShareId,
  MAX_CLOUD_SHARE_REPOS,
  sanitizeRepoDetailTab,
  type RepoDetailTabId,
  type SharedLibrarySnapshot,
  type SharedLibrarySnapshotItem,
  type SharedRepoFinding,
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

export function sanitizeCollectionDescription(value: string | null | undefined): string {
  return (value ?? '').trim().slice(0, 280);
}

export function sanitizeProfileBio(value: string | null | undefined): string {
  return (value ?? '').trim().slice(0, 280);
}

export function sanitizeProfileRole(value: string | null | undefined): string {
  return (value ?? '').trim().slice(0, 80);
}

export function sanitizeProfileLocation(value: string | null | undefined): string {
  return (value ?? '').trim().slice(0, 80);
}

export function sanitizeHttpsWebsiteUrl(value: string | null | undefined): string | null {
  const trimmed = (value ?? '').trim().slice(0, 240);
  if (!trimmed) return null;
  if (!/^https:\/\/[^\s]+$/.test(trimmed)) return null;
  return trimmed;
}

export function sanitizePreferredStack(items: string[] | null | undefined): string[] {
  if (!Array.isArray(items)) return [];
  const seen = new Set<string>();
  const cleaned: string[] = [];
  for (const raw of items) {
    if (typeof raw !== 'string') continue;
    const trimmed = raw.trim().replace(/\s+/g, ' ').slice(0, 24);
    if (!trimmed) continue;
    const key = trimmed.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    cleaned.push(trimmed);
    if (cleaned.length >= 8) break;
  }
  return cleaned;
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
  profile: UserDeveloperProfile;
}> {
  if (!VALID_ID_REGEX.test(user.uid)) {
    throw new Error('Invalid user UID format.');
  }

  const userPath = `users/${user.uid}`;
  const userRef = doc(db, 'users', user.uid);
  const safeGithubUsername = sanitizeGitHubUsername(githubUsername);
  const fallbackDisplayName = clampString(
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
        displayName: fallbackDisplayName,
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
      return {
        githubUsername: safeGithubUsername,
        starsSync: null,
        profile: {
          displayName: fallbackDisplayName,
          githubUsername: safeGithubUsername,
          photoUrl: photoUrl || null,
          bio: '',
          role: '',
          location: '',
          websiteUrl: '',
          preferredStack: [],
          publicProfileEnabled: false,
          publicProfileSlug: null,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        },
      };
    } else {
      const existingData = snap.data();
      const persistedDisplayName =
        typeof existingData.displayName === 'string' && existingData.displayName.trim()
          ? existingData.displayName.trim().slice(0, 120)
          : fallbackDisplayName;
      const persistedUsername =
        safeGithubUsername ??
        sanitizeGitHubUsername(
          typeof existingData.githubUsername === 'string' ? existingData.githubUsername : null
        );
      const starsLastSyncedTs =
        existingData.starsLastSyncedAt instanceof Timestamp
          ? existingData.starsLastSyncedAt.toDate()
          : null;
      const createdTs =
        existingData.createdAt instanceof Timestamp ? existingData.createdAt.toDate() : null;
      const updatedTs =
        existingData.updatedAt instanceof Timestamp ? existingData.updatedAt.toDate() : null;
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
        displayName: persistedDisplayName,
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

      const persistedProfile: UserDeveloperProfile = {
        displayName: persistedDisplayName,
        githubUsername: persistedUsername,
        photoUrl:
          photoUrl ||
          (typeof existingData.photoUrl === 'string' && existingData.photoUrl
            ? existingData.photoUrl
            : null),
        bio: sanitizeProfileBio(typeof existingData.bio === 'string' ? existingData.bio : ''),
        role: sanitizeProfileRole(typeof existingData.role === 'string' ? existingData.role : ''),
        location: sanitizeProfileLocation(
          typeof existingData.location === 'string' ? existingData.location : ''
        ),
        websiteUrl:
          sanitizeHttpsWebsiteUrl(
            typeof existingData.websiteUrl === 'string' ? existingData.websiteUrl : null
          ) ?? '',
        preferredStack: sanitizePreferredStack(
          Array.isArray(existingData.preferredStack) ? existingData.preferredStack : []
        ),
        publicProfileEnabled: Boolean(existingData.publicProfileEnabled),
        publicProfileSlug:
          typeof existingData.publicProfileSlug === 'string' &&
          isValidCuratorSlug(existingData.publicProfileSlug)
            ? existingData.publicProfileSlug
            : null,
        createdAt: createdTs ? createdTs.toISOString() : null,
        updatedAt: updatedTs ? updatedTs.toISOString() : null,
      };

      return {
        githubUsername: persistedUsername,
        starsSync: persistedStarsSync,
        profile: persistedProfile,
      };
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, userPath);
  }
}

/**
 * Updates editable developer profile & public curator showcase settings on /users/{user.uid}.
 */
export async function updateUserDeveloperProfile(
  user: User,
  patch: {
    displayName?: string;
    githubUsername?: string | null;
    bio?: string;
    role?: string;
    location?: string;
    websiteUrl?: string;
    preferredStack?: string[];
    publicProfileEnabled?: boolean;
    publicProfileSlug?: string | null;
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

  if (typeof patch.displayName === 'string') {
    const cleanName = clampString(patch.displayName, 120);
    if (cleanName) updatePayload.displayName = cleanName;
  }
  if ('githubUsername' in patch) {
    const cleanGh = sanitizeGitHubUsername(patch.githubUsername);
    updatePayload.githubUsername = cleanGh ? cleanGh : deleteField();
  }
  if ('bio' in patch) {
    updatePayload.bio = sanitizeProfileBio(patch.bio);
  }
  if ('role' in patch) {
    updatePayload.role = sanitizeProfileRole(patch.role);
  }
  if ('location' in patch) {
    updatePayload.location = sanitizeProfileLocation(patch.location);
  }
  if ('websiteUrl' in patch) {
    const raw = (patch.websiteUrl ?? '').trim();
    if (!raw) {
      updatePayload.websiteUrl = deleteField();
    } else {
      const safeUrl = sanitizeHttpsWebsiteUrl(raw);
      if (!safeUrl) {
        throw new Error('Website URL must start with https:// and contain no spaces.');
      }
      updatePayload.websiteUrl = safeUrl;
    }
  }
  if ('preferredStack' in patch) {
    updatePayload.preferredStack = sanitizePreferredStack(patch.preferredStack);
  }
  if (typeof patch.publicProfileEnabled === 'boolean') {
    updatePayload.publicProfileEnabled = patch.publicProfileEnabled;
  }
  if ('publicProfileSlug' in patch) {
    const rawSlug = (patch.publicProfileSlug ?? '').trim().toLowerCase();
    if (!rawSlug) {
      updatePayload.publicProfileSlug = deleteField();
    } else if (isValidCuratorSlug(rawSlug)) {
      updatePayload.publicProfileSlug = rawSlug;
    } else {
      throw new Error('Profile handle must be 3-32 lowercase letters, numbers, or hyphens.');
    }
  }

  try {
    await updateDoc(userRef, updatePayload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, userPath);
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
  if (typeof item.pinned === 'boolean') {
    mutableFields.pinned = item.pinned;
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
 * Updates only personal curation fields (collectionId, note, tags, pinned) on an existing saved repository.
 */
export async function updateSavedRepositoryCuration(
  user: User,
  owner: string,
  repo: string,
  patch: {
    collectionId?: string | null;
    note?: string;
    tags?: string[];
    pinned?: boolean;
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
  if (typeof patch.pinned === 'boolean') {
    updatePayload.pinned = patch.pinned;
  }

  try {
    await updateDoc(itemRef, updatePayload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, itemPath);
  }
}

/**
 * Batch-updates personal curation fields across multiple saved repositories atomically.
 */
export async function batchUpdateSavedRepositoriesCuration(
  user: User,
  updates: Array<{
    owner: string;
    repo: string;
    patch: {
      collectionId?: string | null;
      tags?: string[];
      pinned?: boolean;
    };
  }>
): Promise<void> {
  if (updates.length === 0) return;
  const path = `users/${user.uid}/library`;
  try {
    const CHUNK_SIZE = 400;
    for (let i = 0; i < updates.length; i += CHUNK_SIZE) {
      const slice = updates.slice(i, i + CHUNK_SIZE);
      const batch = writeBatch(db);
      for (const entry of slice) {
        const itemId = toLibraryDocId(entry.owner, entry.repo);
        const itemRef = doc(db, 'users', user.uid, 'library', itemId);
        const payload: Record<string, unknown> = {
          updatedAt: serverTimestamp(),
        };
        if ('collectionId' in entry.patch) {
          payload.collectionId = sanitizeCollectionId(entry.patch.collectionId);
        }
        if ('tags' in entry.patch) {
          payload.tags = sanitizePersonalTags(entry.patch.tags);
        }
        if (typeof entry.patch.pinned === 'boolean') {
          payload.pinned = entry.patch.pinned;
        }
        batch.update(itemRef, payload);
      }
      await batch.commit();
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

/**
 * Batch-deletes selected saved repositories atomically.
 */
export async function batchDeleteSavedRepositories(
  user: User,
  items: Array<{ owner: string; repo: string }>
): Promise<void> {
  if (items.length === 0) return;
  const path = `users/${user.uid}/library`;
  try {
    const CHUNK_SIZE = 400;
    for (let i = 0; i < items.length; i += CHUNK_SIZE) {
      const slice = items.slice(i, i + CHUNK_SIZE);
      const batch = writeBatch(db);
      for (const item of slice) {
        const itemId = toLibraryDocId(item.owner, item.repo);
        batch.delete(doc(db, 'users', user.uid, 'library', itemId));
      }
      await batch.commit();
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

/**
 * Creates or updates a user collection inside /users/{user.uid}/collections/{collectionId}.
 */
export async function upsertLibraryCollection(
  user: User,
  col: { id: string; name: string; color: CollectionColor; description?: string }
): Promise<void> {
  const safeId = sanitizeCollectionId(col.id);
  const safeName = clampString(col.name, 40);
  if (!safeId || !safeName) {
    throw new Error('Collection name must be between 1 and 40 characters.');
  }
  const safeColor = sanitizeCollectionColor(col.color);
  const safeDescription =
    col.description !== undefined ? sanitizeCollectionDescription(col.description) : undefined;
  const colPath = `users/${user.uid}/collections/${safeId}`;
  const colRef = doc(db, 'users', user.uid, 'collections', safeId);

  try {
    const existingSnap = await getDoc(colRef);
    if (!existingSnap.exists()) {
      const payload: Record<string, unknown> = {
        id: safeId,
        ownerUid: user.uid,
        name: safeName,
        color: safeColor,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (safeDescription) {
        payload.description = safeDescription;
      }
      await setDoc(colRef, payload);
    } else {
      const updatePayload: Record<string, unknown> = {
        name: safeName,
        color: safeColor,
        updatedAt: serverTimestamp(),
      };
      if (safeDescription !== undefined) {
        updatePayload.description = safeDescription;
      }
      await updateDoc(colRef, updatePayload);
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
          description:
            typeof data.description === 'string' ? data.description.slice(0, 280) : '',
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
          pinned: Boolean(data.pinned),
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

/**
 * Publishes an immutable public shareable snapshot of a single repository finding
 * to /sharedRepos/{shareId} so anyone with the unique link can open the repository
 * directly with its curated note, tags, and target view tab.
 */
export async function publishSharedRepoLink(
  user: User,
  options: {
    owner: string;
    repo: string;
    name: string;
    description: string;
    category: string;
    language: string;
    stars: number;
    defaultBranch: string;
    curator?: string | null;
    note?: string | null;
    tags?: string[] | null;
    activeTab?: RepoDetailTabId;
  }
): Promise<{ shareId: string }> {
  if (!VALID_ID_REGEX.test(user.uid)) {
    throw new Error('Invalid user UID.');
  }

  const safeOwner = clampString(options.owner, 100);
  const safeRepo = clampString(options.repo, 100);
  const safeFullName = `${safeOwner}/${safeRepo}`;
  if (
    !SLUG_SEGMENT_REGEX.test(safeOwner) ||
    !SLUG_SEGMENT_REGEX.test(safeRepo) ||
    safeOwner === '.' ||
    safeOwner === '..' ||
    safeRepo === '.' ||
    safeRepo === '..' ||
    safeFullName.length < 3 ||
    safeFullName.length > 205
  ) {
    throw new Error('Invalid repository identifier.');
  }

  const shareId = generateShareId(10);
  const safeStars = Number.isFinite(options.stars)
    ? Math.min(Math.max(Math.round(options.stars), 0), 10_000_000)
    : 0;

  // Strip email-like strings from public curator attribution (PII isolation)
  const rawCurator = (options.curator ?? '').trim();
  const safeCurator =
    rawCurator && !rawCurator.includes('@gmail.') && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(rawCurator)
      ? rawCurator.slice(0, 60)
      : '';

  const cleanNote = sanitizePersonalNote(options.note);
  const cleanTags = sanitizePersonalTags(options.tags);
  const safeTab = sanitizeRepoDetailTab(options.activeTab);

  const sharePath = `sharedRepos/${shareId}`;
  const shareRef = doc(db, 'sharedRepos', shareId);

  const payload: Record<string, unknown> = {
    id: shareId,
    ownerUid: user.uid,
    fullName: safeFullName,
    owner: safeOwner,
    repo: safeRepo,
    name: clampString(options.name, 120, safeRepo),
    description: clampString(options.description, 500, ''),
    category: clampString(options.category, 60, 'Developer Tools'),
    language: clampString(options.language, 60, 'Multi-language'),
    stars: safeStars,
    defaultBranch: clampString(options.defaultBranch, 100, 'main'),
    createdAt: serverTimestamp(),
  };

  if (safeCurator) {
    payload.curator = safeCurator;
  }
  if (cleanNote) {
    payload.note = cleanNote;
  }
  if (cleanTags.length > 0) {
    payload.tags = cleanTags;
  }
  if (safeTab) {
    payload.activeTab = safeTab;
  }

  try {
    await setDoc(shareRef, payload);
    return { shareId };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, sharePath);
  }
}

/**
 * Loads a public shared repository finding by its unique shareId from Firestore.
 */
export async function fetchSharedRepoLink(
  shareId: string
): Promise<SharedRepoFinding | null> {
  if (!isValidShareId(shareId)) {
    return null;
  }

  const sharePath = `sharedRepos/${shareId}`;
  try {
    const snap = await getDoc(doc(db, 'sharedRepos', shareId));
    if (!snap.exists()) {
      return null;
    }

    const d = snap.data();
    const safeOwner = String(d.owner ?? '').trim();
    const safeRepo = String(d.repo ?? '').trim();
    if (!SLUG_SEGMENT_REGEX.test(safeOwner) || !SLUG_SEGMENT_REGEX.test(safeRepo)) {
      return null;
    }

    const createdTs = d.createdAt instanceof Timestamp ? d.createdAt.toDate() : null;
    const rawTags = Array.isArray(d.tags)
      ? d.tags.filter((t): t is string => typeof t === 'string' && t.trim().length > 0).slice(0, 5)
      : [];

    return {
      id: shareId,
      source: 'cloud',
      fullName: `${safeOwner}/${safeRepo}`,
      owner: safeOwner,
      repo: safeRepo,
      name: String(d.name ?? safeRepo),
      description: String(d.description ?? ''),
      category: String(d.category ?? 'Developer Tools'),
      language: String(d.language ?? 'Multi-language'),
      stars: typeof d.stars === 'number' ? d.stars : 0,
      defaultBranch: String(d.defaultBranch ?? 'main'),
      curator: typeof d.curator === 'string' && d.curator.trim() ? d.curator.trim() : undefined,
      note: typeof d.note === 'string' && d.note.trim() ? d.note.trim() : undefined,
      tags: rawTags.length > 0 ? rawTags : undefined,
      activeTab: sanitizeRepoDetailTab(d.activeTab),
      createdAt: createdTs ? createdTs.toISOString() : new Date().toISOString(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, sharePath);
  }
}

const REPO_KEY_REGEX = /^[a-zA-Z0-9_.-]{3,160}$/;

export function toRepoCommunityKey(owner: string, repo: string): string {
  const safeOwner = owner.trim().replace(/[^a-zA-Z0-9_.-]/g, '-');
  const safeRepo = repo.trim().replace(/[^a-zA-Z0-9_.-]/g, '-');
  return `${safeOwner}__${safeRepo}`.toLowerCase().slice(0, 160);
}

function sanitizePublicAuthorName(raw: string | null | undefined, fallback = 'Community Member'): string {
  const trimmed = (raw ?? '').trim();
  if (!trimmed) return fallback;
  if (trimmed.includes('@gmail.') || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) {
    return fallback;
  }
  return trimmed.slice(0, 60);
}

/**
 * Fetches public community upvote voter UIDs and community reviews for a repository.
 * Queries strictly constrain repoKey == repoKey to satisfy Pillar 8 list rules.
 */
export async function fetchRepoCommunityData(
  owner: string,
  repo: string
): Promise<{ voterUids: string[]; reviews: RepoReviewItem[] }> {
  const repoKey = toRepoCommunityKey(owner, repo);
  if (!REPO_KEY_REGEX.test(repoKey)) {
    return { voterUids: [], reviews: [] };
  }

  const votesPath = `repoUpvotes/${repoKey}/votes`;
  const reviewsPath = `repoReviews/${repoKey}/reviews`;

  try {
    const [votesSnap, reviewsSnap] = await Promise.all([
      getDocs(query(collection(db, 'repoUpvotes', repoKey, 'votes'), where('repoKey', '==', repoKey))),
      getDocs(query(collection(db, 'repoReviews', repoKey, 'reviews'), where('repoKey', '==', repoKey))),
    ]);

    const voterUids = votesSnap.docs
      .map((docSnap) => {
        const d = docSnap.data();
        return typeof d.ownerUid === 'string' && d.ownerUid ? d.ownerUid : docSnap.id;
      })
      .filter((uid) => Boolean(uid));

    const reviews: RepoReviewItem[] = reviewsSnap.docs
      .map((docSnap) => {
        const d = docSnap.data();
        const createdTs = d.createdAt instanceof Timestamp ? d.createdAt.toDate() : null;
        const updatedTs = d.updatedAt instanceof Timestamp ? d.updatedAt.toDate() : null;
        const rawRating = typeof d.rating === 'number' ? Math.round(d.rating) : 5;
        return {
          id: docSnap.id,
          repoKey: String(d.repoKey ?? repoKey),
          fullName: String(d.fullName ?? `${owner}/${repo}`),
          ownerUid: String(d.ownerUid ?? docSnap.id),
          authorName: sanitizePublicAuthorName(
            typeof d.authorName === 'string' ? d.authorName : undefined
          ),
          rating: Math.min(5, Math.max(1, rawRating)),
          useCase:
            typeof d.useCase === 'string' && d.useCase.trim().length > 0
              ? d.useCase.trim().slice(0, 40)
              : undefined,
          body: String(d.body ?? ''),
          createdAt: createdTs ? createdTs.toISOString() : new Date().toISOString(),
          updatedAt: updatedTs ? updatedTs.toISOString() : new Date().toISOString(),
        };
      })
      .filter((r) => r.body.trim().length >= 10)
      .sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt));

    return { voterUids, reviews };
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, `${votesPath} | ${reviewsPath}`);
  }
}

/**
 * Toggles the signed-in verified user's upvote document at /repoUpvotes/{repoKey}/votes/{uid}
 * and atomically mirrors it in /users/{uid}/communityActivity/upvote__{repoKey}.
 */
export async function toggleRepoUpvote(
  user: User,
  owner: string,
  repo: string,
  currentlyUpvoted: boolean
): Promise<boolean> {
  if (!VALID_ID_REGEX.test(user.uid)) {
    throw new Error('Invalid user UID.');
  }
  const safeOwner = clampString(owner, 100);
  const safeRepo = clampString(repo, 100);
  const fullName = `${safeOwner}/${safeRepo}`;
  const repoKey = toRepoCommunityKey(safeOwner, safeRepo);
  if (
    !SLUG_SEGMENT_REGEX.test(safeOwner) ||
    !SLUG_SEGMENT_REGEX.test(safeRepo) ||
    !REPO_KEY_REGEX.test(repoKey)
  ) {
    throw new Error('Invalid repository identifier.');
  }

  const votePath = `repoUpvotes/${repoKey}/votes/${user.uid}`;
  const voteRef = doc(db, 'repoUpvotes', repoKey, 'votes', user.uid);
  const activityKey = `upvote__${repoKey}`;
  const activityRef = doc(db, 'users', user.uid, 'communityActivity', activityKey);

  if (currentlyUpvoted) {
    try {
      const batch = writeBatch(db);
      batch.delete(voteRef);
      batch.delete(activityRef);
      await batch.commit();
      return false;
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, votePath);
    }
  } else {
    try {
      const batch = writeBatch(db);
      batch.set(voteRef, {
        repoKey,
        fullName,
        ownerUid: user.uid,
        createdAt: serverTimestamp(),
      });
      batch.set(activityRef, {
        activityKey,
        ownerUid: user.uid,
        kind: 'upvote',
        repoKey,
        fullName,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      await batch.commit();
      return true;
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, votePath);
    }
  }
}

/**
 * Publishes or updates the signed-in verified user's review at /repoReviews/{repoKey}/reviews/{uid}
 * and atomically mirrors it in /users/{uid}/communityActivity/review__{repoKey}.
 */
export async function upsertRepoReview(
  user: User,
  options: {
    owner: string;
    repo: string;
    authorName?: string | null;
    rating: number;
    useCase?: string | null;
    body: string;
  }
): Promise<RepoReviewItem> {
  if (!VALID_ID_REGEX.test(user.uid)) {
    throw new Error('Invalid user UID.');
  }
  const safeOwner = clampString(options.owner, 100);
  const safeRepo = clampString(options.repo, 100);
  const fullName = `${safeOwner}/${safeRepo}`;
  const repoKey = toRepoCommunityKey(safeOwner, safeRepo);
  if (
    !SLUG_SEGMENT_REGEX.test(safeOwner) ||
    !SLUG_SEGMENT_REGEX.test(safeRepo) ||
    !REPO_KEY_REGEX.test(repoKey)
  ) {
    throw new Error('Invalid repository identifier.');
  }

  const safeBody = options.body.trim().slice(0, 600);
  if (safeBody.length < 10) {
    throw new Error('Please write at least 10 characters for your review.');
  }
  const safeRating = Math.min(5, Math.max(1, Math.round(options.rating)));
  const safeAuthor = sanitizePublicAuthorName(
    options.authorName ?? user.displayName,
    'Community Member'
  );
  const safeUseCase = (options.useCase ?? '').trim().slice(0, 40);

  const reviewPath = `repoReviews/${repoKey}/reviews/${user.uid}`;
  const reviewRef = doc(db, 'repoReviews', repoKey, 'reviews', user.uid);
  const activityKey = `review__${repoKey}`;
  const activityRef = doc(db, 'users', user.uid, 'communityActivity', activityKey);
  const nowIso = new Date().toISOString();

  try {
    const [existingSnap, existingActivitySnap] = await Promise.all([
      getDoc(reviewRef),
      getDoc(activityRef),
    ]);
    const batch = writeBatch(db);

    if (existingSnap.exists()) {
      batch.update(reviewRef, {
        authorName: safeAuthor,
        rating: safeRating,
        useCase: safeUseCase,
        body: safeBody,
        updatedAt: serverTimestamp(),
      });
      if (existingActivitySnap.exists()) {
        batch.update(activityRef, {
          rating: safeRating,
          useCase: safeUseCase,
          body: safeBody,
          updatedAt: serverTimestamp(),
        });
      } else {
        const activityCreate: Record<string, unknown> = {
          activityKey,
          ownerUid: user.uid,
          kind: 'review',
          repoKey,
          fullName,
          rating: safeRating,
          body: safeBody,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        };
        if (safeUseCase) activityCreate.useCase = safeUseCase;
        batch.set(activityRef, activityCreate);
      }
      await batch.commit();

      const existingData = existingSnap.data();
      const createdTs =
        existingData.createdAt instanceof Timestamp ? existingData.createdAt.toDate() : null;
      return {
        id: user.uid,
        repoKey,
        fullName,
        ownerUid: user.uid,
        authorName: safeAuthor,
        rating: safeRating,
        useCase: safeUseCase || undefined,
        body: safeBody,
        createdAt: createdTs ? createdTs.toISOString() : nowIso,
        updatedAt: nowIso,
      };
    }

    const createPayload: Record<string, unknown> = {
      repoKey,
      fullName,
      ownerUid: user.uid,
      authorName: safeAuthor,
      rating: safeRating,
      body: safeBody,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (safeUseCase) {
      createPayload.useCase = safeUseCase;
    }

    const activityPayload: Record<string, unknown> = {
      activityKey,
      ownerUid: user.uid,
      kind: 'review',
      repoKey,
      fullName,
      rating: safeRating,
      body: safeBody,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (safeUseCase) {
      activityPayload.useCase = safeUseCase;
    }

    batch.set(reviewRef, createPayload);
    batch.set(activityRef, activityPayload);
    await batch.commit();

    return {
      id: user.uid,
      repoKey,
      fullName,
      ownerUid: user.uid,
      authorName: safeAuthor,
      rating: safeRating,
      useCase: safeUseCase || undefined,
      body: safeBody,
      createdAt: nowIso,
      updatedAt: nowIso,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, reviewPath);
  }
}

/**
 * Deletes the signed-in verified user's review at /repoReviews/{repoKey}/reviews/{uid}
 * and atomically deletes the activity mirror.
 */
export async function deleteRepoReview(
  user: User,
  owner: string,
  repo: string
): Promise<void> {
  if (!VALID_ID_REGEX.test(user.uid)) {
    throw new Error('Invalid user UID.');
  }
  const repoKey = toRepoCommunityKey(owner, repo);
  if (!REPO_KEY_REGEX.test(repoKey)) {
    throw new Error('Invalid repository identifier.');
  }
  const reviewPath = `repoReviews/${repoKey}/reviews/${user.uid}`;
  const activityKey = `review__${repoKey}`;
  try {
    const batch = writeBatch(db);
    batch.delete(doc(db, 'repoReviews', repoKey, 'reviews', user.uid));
    batch.delete(doc(db, 'users', user.uid, 'communityActivity', activityKey));
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, reviewPath);
  }
}

/**
 * Real-time subscription to /users/{uid}/communityActivity constrained by ownerUid == uid.
 */
export function subscribeUserCommunityActivity(
  user: User,
  onItems: (items: UserCommunityActivityItem[]) => void,
  onSyncError?: (err: Error) => void
): Unsubscribe {
  const path = `users/${user.uid}/communityActivity`;
  const q = query(
    collection(db, 'users', user.uid, 'communityActivity'),
    where('ownerUid', '==', user.uid)
  );
  return onSnapshot(
    q,
    (snapshot) => {
      const list: UserCommunityActivityItem[] = snapshot.docs.map((docSnap) => {
        const d = docSnap.data();
        const createdTs = d.createdAt instanceof Timestamp ? d.createdAt.toDate() : null;
        const updatedTs = d.updatedAt instanceof Timestamp ? d.updatedAt.toDate() : null;
        const kind = d.kind === 'review' ? 'review' : 'upvote';
        return {
          activityKey: String(d.activityKey ?? docSnap.id),
          kind,
          repoKey: String(d.repoKey ?? ''),
          fullName: String(d.fullName ?? ''),
          rating: typeof d.rating === 'number' ? d.rating : undefined,
          useCase: typeof d.useCase === 'string' && d.useCase ? d.useCase : undefined,
          body: typeof d.body === 'string' && d.body ? d.body : undefined,
          createdAt: createdTs ? createdTs.toISOString() : new Date().toISOString(),
          updatedAt: updatedTs ? updatedTs.toISOString() : new Date().toISOString(),
        };
      });
      list.sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt));
      onItems(list);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        if (onSyncError && wrapped instanceof Error) {
          onSyncError(wrapped);
        }
      }
    }
  );
}

/**
 * Lists all public shared libraries and shared repositories published by the signed-in owner.
 */
export async function fetchUserPublishedShares(user: User): Promise<PublishedShareSummary[]> {
  if (!VALID_ID_REGEX.test(user.uid)) return [];
  const path = `sharedLibraries | sharedRepos (${user.uid})`;
  try {
    const [libsSnap, reposSnap] = await Promise.all([
      getDocs(query(collection(db, 'sharedLibraries'), where('ownerUid', '==', user.uid))),
      getDocs(query(collection(db, 'sharedRepos'), where('ownerUid', '==', user.uid))),
    ]);

    const shares: PublishedShareSummary[] = [];
    for (const docSnap of libsSnap.docs) {
      const d = docSnap.data();
      const shareId = String(d.id ?? docSnap.id);
      const createdTs = d.createdAt instanceof Timestamp ? d.createdAt.toDate() : null;
      const itemCount = typeof d.itemCount === 'number' ? d.itemCount : 0;
      shares.push({
        id: shareId,
        kind: 'library',
        title: String(d.title ?? 'Shared Collection'),
        subtitle: `${itemCount} ${itemCount === 1 ? 'repository' : 'repositories'}`,
        url: buildCloudShareUrl(shareId),
        itemCount,
        color: sanitizeCollectionColor(typeof d.color === 'string' ? d.color : undefined),
        createdAt: createdTs ? createdTs.toISOString() : new Date().toISOString(),
      });
    }

    for (const docSnap of reposSnap.docs) {
      const d = docSnap.data();
      const shareId = String(d.id ?? docSnap.id);
      const createdTs = d.createdAt instanceof Timestamp ? d.createdAt.toDate() : null;
      const fullName = String(d.fullName ?? '');
      const activeTab = typeof d.activeTab === 'string' ? d.activeTab : undefined;
      shares.push({
        id: shareId,
        kind: 'repo',
        title: String(d.name ?? fullName),
        subtitle: fullName,
        url: buildCloudRepoShareUrl(shareId),
        activeTab,
        createdAt: createdTs ? createdTs.toISOString() : new Date().toISOString(),
      });
    }

    shares.sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
    return shares;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

/**
 * Permanently revokes a published SharedLibrary and all of its /items documents.
 */
export async function revokeSharedLibrary(user: User, shareId: string): Promise<void> {
  if (!isValidShareId(shareId) || !VALID_ID_REGEX.test(user.uid)) return;
  const path = `sharedLibraries/${shareId}`;
  try {
    const itemsSnap = await getDocs(
      query(collection(db, 'sharedLibraries', shareId, 'items'), where('shareId', '==', shareId))
    );
    const batch = writeBatch(db);
    for (const itemDoc of itemsSnap.docs) {
      batch.delete(itemDoc.ref);
    }
    batch.delete(doc(db, 'sharedLibraries', shareId));
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

/**
 * Permanently revokes a published SharedRepository link.
 */
export async function revokeSharedRepo(user: User, shareId: string): Promise<void> {
  if (!isValidShareId(shareId) || !VALID_ID_REGEX.test(user.uid)) return;
  const path = `sharedRepos/${shareId}`;
  try {
    await deleteDoc(doc(db, 'sharedRepos', shareId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

/**
 * Checks whether a public curator handle is unclaimed or already owned by the current user.
 */
export async function checkPublicProfileSlugAvailable(
  slug: string,
  currentUid: string
): Promise<{ available: boolean; ownedByMe: boolean }> {
  const clean = slug.trim().toLowerCase();
  if (!isValidCuratorSlug(clean)) {
    return { available: false, ownedByMe: false };
  }
  const path = `publicProfiles/${clean}`;
  try {
    const snap = await getDoc(doc(db, 'publicProfiles', clean));
    if (!snap.exists()) {
      return { available: true, ownedByMe: false };
    }
    const ownerUid = String(snap.data().ownerUid ?? '');
    return { available: ownerUid === currentUid, ownedByMe: ownerUid === currentUid };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

/**
 * Publishes or updates the user's PII-free public curator profile at /publicProfiles/{slug}
 * and atomically syncs up to 12 featured showcase repositories in /publicProfiles/{slug}/showcase.
 */
export async function publishPublicCuratorProfile(
  user: User,
  options: {
    slug: string;
    previousSlug?: string | null;
    profile: UserDeveloperProfile;
    showcaseItems: LibraryItem[];
    stats: {
      savedReposCount: number;
      collectionsCount: number;
      reviewsCount: number;
      upvotesCount: number;
    };
  }
): Promise<string> {
  if (!VALID_ID_REGEX.test(user.uid)) {
    throw new Error('Invalid user UID.');
  }
  const cleanSlug = options.slug.trim().toLowerCase();
  if (!isValidCuratorSlug(cleanSlug)) {
    throw new Error('Handle must be 3-32 lowercase letters, numbers, or hyphens.');
  }

  const profilePath = `publicProfiles/${cleanSlug}`;
  const profileRef = doc(db, 'publicProfiles', cleanSlug);

  try {
    const existingSnap = await getDoc(profileRef);
    if (existingSnap.exists() && String(existingSnap.data().ownerUid ?? '') !== user.uid) {
      throw new Error(`The handle "@${cleanSlug}" is already taken. Try another handle.`);
    }

    // Clear existing showcase items on this slug first so every item write is a clean create
    const oldShowcaseSnap = await getDocs(
      query(collection(db, 'publicProfiles', cleanSlug, 'showcase'), where('slug', '==', cleanSlug))
    );
    if (oldShowcaseSnap.docs.length > 0) {
      const clearBatch = writeBatch(db);
      for (const docSnap of oldShowcaseSnap.docs) {
        clearBatch.delete(docSnap.ref);
      }
      await clearBatch.commit();
    }

    const safeDisplayName = sanitizePublicAuthorName(
      options.profile.displayName || options.profile.githubUsername,
      'Open-Source Curator'
    ).slice(0, 80);
    const safeGh = sanitizeGitHubUsername(options.profile.githubUsername);
    const safeAvatar = clampString(options.profile.photoUrl ?? user.photoURL, 500, '');
    const safeBio = sanitizeProfileBio(options.profile.bio);
    const safeRole = sanitizeProfileRole(options.profile.role);
    const safeLocation = sanitizeProfileLocation(options.profile.location);
    const safeWebsite = sanitizeHttpsWebsiteUrl(options.profile.websiteUrl);
    const safeStack = sanitizePreferredStack(options.profile.preferredStack);

    const clampInt = (n: number, max: number) =>
      Number.isFinite(n) ? Math.min(max, Math.max(0, Math.round(n))) : 0;

    const mutableFields: Record<string, unknown> = {
      displayName: safeDisplayName,
      bio: safeBio,
      role: safeRole,
      location: safeLocation,
      preferredStack: safeStack,
      savedReposCount: clampInt(options.stats.savedReposCount, 100_000),
      collectionsCount: clampInt(options.stats.collectionsCount, 1_000),
      reviewsCount: clampInt(options.stats.reviewsCount, 10_000),
      upvotesCount: clampInt(options.stats.upvotesCount, 100_000),
      updatedAt: serverTimestamp(),
    };

    if (safeGh) {
      mutableFields.githubUsername = safeGh;
    } else if (existingSnap.exists()) {
      mutableFields.githubUsername = deleteField();
    }

    if (safeAvatar) {
      mutableFields.avatarUrl = safeAvatar;
    } else if (existingSnap.exists()) {
      mutableFields.avatarUrl = deleteField();
    }

    if (safeWebsite) {
      mutableFields.websiteUrl = safeWebsite;
    } else if (existingSnap.exists()) {
      mutableFields.websiteUrl = deleteField();
    }

    // Pick up to 12 valid showcase items (pinned prioritized by caller)
    const validShowcase: LibraryItem[] = [];
    const seen = new Set<string>();
    for (const item of options.showcaseItems) {
      const safeOwner = clampString(item.owner, 100);
      const safeRepo = clampString(item.repo, 100);
      const fullName = `${safeOwner}/${safeRepo}`;
      if (!SLUG_SEGMENT_REGEX.test(safeOwner) || !SLUG_SEGMENT_REGEX.test(safeRepo)) continue;
      const key = fullName.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      validShowcase.push(item);
      if (validShowcase.length >= 12) break;
    }

    const batch = writeBatch(db);
    if (existingSnap.exists()) {
      batch.update(profileRef, mutableFields);
    } else {
      batch.set(profileRef, {
        slug: cleanSlug,
        ownerUid: user.uid,
        ...mutableFields,
        createdAt: serverTimestamp(),
      });
    }

    for (const item of validShowcase) {
      const safeOwner = clampString(item.owner, 100);
      const safeRepo = clampString(item.repo, 100);
      const itemId = toLibraryDocId(safeOwner, safeRepo);
      const itemRef = doc(db, 'publicProfiles', cleanSlug, 'showcase', itemId);
      const safeStars = Number.isFinite(item.stars)
        ? Math.min(Math.max(Math.round(item.stars), 0), 10_000_000)
        : 0;
      const itemPayload: Record<string, unknown> = {
        slug: cleanSlug,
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
        pinned: Boolean(item.pinned),
        createdAt: serverTimestamp(),
      };
      const cleanNote = sanitizePersonalNote(item.note);
      if (cleanNote) itemPayload.note = cleanNote;
      const cleanTags = sanitizePersonalTags(item.tags);
      if (cleanTags.length > 0) itemPayload.tags = cleanTags;
      batch.set(itemRef, itemPayload);
    }

    // Update private /users/{uid} pointer in the same atomic commit
    batch.update(doc(db, 'users', user.uid), {
      publicProfileEnabled: true,
      publicProfileSlug: cleanSlug,
      updatedAt: serverTimestamp(),
    });

    await batch.commit();

    // If user renamed their slug, remove the old public slug cleanly
    const oldSlug = options.previousSlug?.trim().toLowerCase();
    if (oldSlug && oldSlug !== cleanSlug && isValidCuratorSlug(oldSlug)) {
      const prevSnap = await getDocs(
        query(collection(db, 'publicProfiles', oldSlug, 'showcase'), where('slug', '==', oldSlug))
      );
      const cleanupBatch = writeBatch(db);
      for (const docSnap of prevSnap.docs) {
        cleanupBatch.delete(docSnap.ref);
      }
      cleanupBatch.delete(doc(db, 'publicProfiles', oldSlug));
      await cleanupBatch.commit();
    }

    return cleanSlug;
  } catch (error) {
    if (error instanceof Error && error.message.includes('already taken')) {
      throw error;
    }
    handleFirestoreError(error, OperationType.WRITE, profilePath);
  }
}

/**
 * Unpublishes and deletes the user's public curator profile & showcase items.
 */
export async function unpublishPublicCuratorProfile(
  user: User,
  slug: string | null | undefined
): Promise<void> {
  if (!VALID_ID_REGEX.test(user.uid)) return;
  const cleanSlug = slug?.trim().toLowerCase();
  const path = cleanSlug ? `publicProfiles/${cleanSlug}` : `users/${user.uid}`;
  try {
    const batch = writeBatch(db);
    if (cleanSlug && isValidCuratorSlug(cleanSlug)) {
      const showcaseSnap = await getDocs(
        query(
          collection(db, 'publicProfiles', cleanSlug, 'showcase'),
          where('slug', '==', cleanSlug)
        )
      );
      for (const docSnap of showcaseSnap.docs) {
        batch.delete(docSnap.ref);
      }
      batch.delete(doc(db, 'publicProfiles', cleanSlug));
    }
    batch.update(doc(db, 'users', user.uid), {
      publicProfileEnabled: false,
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

/**
 * Loads a public curator profile and its featured showcase repositories by slug.
 */
export async function fetchPublicCuratorProfile(
  slug: string
): Promise<PublicCuratorProfileData | null> {
  const cleanSlug = slug.trim().toLowerCase();
  if (!isValidCuratorSlug(cleanSlug)) return null;
  const path = `publicProfiles/${cleanSlug}`;
  try {
    const rootSnap = await getDoc(doc(db, 'publicProfiles', cleanSlug));
    if (!rootSnap.exists()) return null;

    const d = rootSnap.data();
    const updatedTs = d.updatedAt instanceof Timestamp ? d.updatedAt.toDate() : null;
    const showcaseSnap = await getDocs(
      query(
        collection(db, 'publicProfiles', cleanSlug, 'showcase'),
        where('slug', '==', cleanSlug)
      )
    );

    const showcase: PublicCuratorShowcaseRepo[] = showcaseSnap.docs
      .map((docSnap) => {
        const s = docSnap.data();
        return {
          fullName: String(s.fullName ?? ''),
          owner: String(s.owner ?? ''),
          repo: String(s.repo ?? ''),
          name: String(s.name ?? s.repo ?? ''),
          description: String(s.description ?? ''),
          category: String(s.category ?? 'Developer Tools'),
          language: String(s.language ?? 'Multi-language'),
          stars: typeof s.stars === 'number' ? s.stars : 0,
          defaultBranch: String(s.defaultBranch ?? 'main'),
          pinned: Boolean(s.pinned),
          note: typeof s.note === 'string' && s.note ? s.note : undefined,
          tags: Array.isArray(s.tags)
            ? s.tags.filter((t): t is string => typeof t === 'string')
            : undefined,
        };
      })
      .sort((a, b) => Number(Boolean(b.pinned)) - Number(Boolean(a.pinned)) || b.stars - a.stars);

    return {
      slug: cleanSlug,
      ownerUid: String(d.ownerUid ?? ''),
      displayName: String(d.displayName ?? 'Open-Source Curator'),
      githubUsername:
        typeof d.githubUsername === 'string' && d.githubUsername ? d.githubUsername : undefined,
      avatarUrl: typeof d.avatarUrl === 'string' && d.avatarUrl ? d.avatarUrl : undefined,
      bio: typeof d.bio === 'string' && d.bio ? d.bio : undefined,
      role: typeof d.role === 'string' && d.role ? d.role : undefined,
      location: typeof d.location === 'string' && d.location ? d.location : undefined,
      websiteUrl: typeof d.websiteUrl === 'string' && d.websiteUrl ? d.websiteUrl : undefined,
      preferredStack: Array.isArray(d.preferredStack)
        ? d.preferredStack.filter((t): t is string => typeof t === 'string')
        : [],
      savedReposCount: typeof d.savedReposCount === 'number' ? d.savedReposCount : showcase.length,
      collectionsCount: typeof d.collectionsCount === 'number' ? d.collectionsCount : 0,
      reviewsCount: typeof d.reviewsCount === 'number' ? d.reviewsCount : 0,
      upvotesCount: typeof d.upvotesCount === 'number' ? d.upvotesCount : 0,
      updatedAt: updatedTs ? updatedTs.toISOString() : new Date().toISOString(),
      showcase,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}


