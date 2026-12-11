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
  enableNetwork,
  getDoc,
  getDocs,
  getDocFromServer,
  getFirestore,
  initializeFirestore,
  limit,
  memoryLocalCache,
  onSnapshot,
  persistentLocalCache,
  persistentMultipleTabManager,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
  type Firestore,
  type FirestoreSettings,
  type Unsubscribe,
  type WriteBatch,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import type {
  AccountPrivacyMode,
  AchievementBadge,
  AppSubmission,
  AppSubmissionInput,
  AppSubmissionUpdateInput,
  BlockedUserRecord,
  CategoryFeedSubscription,
  CollectionColor,
  ConnectedOrganization,
  FollowRequestRecord,
  GitHubStarsSyncConfig,
  LibraryCollection,
  LibraryItem,
  MemberFollowRecord,
  MembershipLevel,
  ModerationReportInput,
  PlatformId,
  ProfilePrivacySettings,
  ProfileSocialLinks,
  PublicActivitySummary,
  PublicCollectionSummary,
  PublicCuratorProfileData,
  PublicCuratorShowcaseRepo,
  PublicReviewSummary,
  PublishedShareSummary,
  RepoReviewItem,
  StoreCategory,
  TrendingSince,
  UserCommunityActivityItem,
  UserDeveloperProfile,
  UserNotification,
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
import {
  DEFAULT_PRIVACY_SETTINGS,
  normalizePrivacySettings,
  projectPublicProfile,
  sanitizeExternalLinks,
} from './privacy';
import { evaluateReputation, getLevelForPoints } from './reputation';
import {
  SOCIAL_AVATAR_THUMB_MAX_BYTES,
  buildMemberSearchPrefixes,
  generateUsernameCandidates,
  getUsernameCooldownStatus,
  validateProfileImageValue,
  validateUsername,
} from './profileRoutes';

/**
 * Keeps denormalized social avatars (reviews, follows, follow requests) compact by
 * downscaling custom base64 images to <= 4 KB (64x64 WebP) while preserving external HTTPS URLs.
 */
async function compactSocialAvatarUrl(
  avatarUrl: string | null | undefined
): Promise<string | undefined> {
  const trimmed = (avatarUrl ?? '').trim();
  if (!trimmed) return undefined;
  if (trimmed.startsWith('https://')) {
    return validateProfileImageValue(trimmed).valid ? trimmed : undefined;
  }
  if (!trimmed.startsWith('data:image/')) {
    return undefined;
  }
  if (trimmed.length <= SOCIAL_AVATAR_THUMB_MAX_BYTES) {
    return validateProfileImageValue(trimmed).valid ? trimmed : undefined;
  }
  if (typeof document === 'undefined' || typeof Image === 'undefined') {
    return validateProfileImageValue(trimmed).valid ? trimmed : undefined;
  }

  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('decode failed'));
      el.src = trimmed;
    });
    const canvas = document.createElement('canvas');
    for (const size of [64, 48, 36]) {
      canvas.width = size;
      canvas.height = size;
      const ctx = canvas.getContext('2d');
      if (!ctx) break;
      ctx.clearRect(0, 0, size, size);
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      const sw = img.naturalWidth || img.width;
      const sh = img.naturalHeight || img.height;
      const scale = Math.max(size / sw, size / sh);
      const dw = sw * scale;
      const dh = sh * scale;
      ctx.drawImage(img, (size - dw) / 2, (size - dh) / 2, dw, dh);

      for (const quality of [0.76, 0.62, 0.48, 0.36]) {
        const webp = canvas.toDataURL('image/webp', quality);
        if (webp.startsWith('data:image/webp') && webp.length <= SOCIAL_AVATAR_THUMB_MAX_BYTES) {
          return webp;
        }
        const jpeg = canvas.toDataURL('image/jpeg', quality);
        if (jpeg.startsWith('data:image/jpeg') && jpeg.length <= SOCIAL_AVATAR_THUMB_MAX_BYTES) {
          return jpeg;
        }
      }
    }
  } catch {
    // Fall through to standard validation
  }

  return validateProfileImageValue(trimmed).valid ? trimmed : undefined;
}

const app: FirebaseApp =
  getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);

function createFirestoreDb(firebaseApp: FirebaseApp): Firestore {
  const baseTransportSettings: FirestoreSettings = {
    // Force HTTP long-polling so buffering proxies, VPNs, and preview iframes
    // do not stall streaming WebChannel connections for 10s into offline mode.
    experimentalForceLongPolling: true,
    experimentalLongPollingOptions: {
      timeoutSeconds: 20,
    },
  };

  if (typeof window !== 'undefined' && 'indexedDB' in window) {
    try {
      return initializeFirestore(
        firebaseApp,
        {
          ...baseTransportSettings,
          localCache: persistentLocalCache({
            tabManager: persistentMultipleTabManager(),
          }),
        },
        firebaseConfig.firestoreDatabaseId
      );
    } catch {
      // Fall through to memory cache or existing Firestore instance
    }
  }

  try {
    return initializeFirestore(
      firebaseApp,
      {
        ...baseTransportSettings,
        localCache: memoryLocalCache(),
      },
      firebaseConfig.firestoreDatabaseId
    );
  } catch {
    return getFirestore(firebaseApp, firebaseConfig.firestoreDatabaseId);
  }
}

export const db = createFirestoreDb(app);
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
  const probe = () => getDocFromServer(doc(db, 'test', 'connection'));
  try {
    await probe();
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      // Retry once after nudging the network transport in case cold boot hit a brief stall
      if (typeof navigator === 'undefined' || navigator.onLine !== false) {
        try {
          await enableNetwork(db).catch(() => {});
          await new Promise((resolve) => setTimeout(resolve, 1500));
          await probe();
          return;
        } catch (retryError) {
          if (
            retryError instanceof Error &&
            retryError.message.includes('the client is offline')
          ) {
            console.error('Please check your Firebase configuration.');
          }
          return;
        }
      }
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

function isFirestorePermissionError(error: unknown): boolean {
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code?: unknown }).code ?? '')
      : '';
  const msg = error instanceof Error ? error.message : String(error ?? '');
  return (
    /permission[-_ ]denied/i.test(code) ||
    /permission[-_ ]denied|missing or insufficient permissions/i.test(msg)
  );
}

function isFirestoreOfflineError(error: unknown): boolean {
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code?: unknown }).code ?? '')
      : '';
  const msg = error instanceof Error ? error.message : String(error ?? '');
  return (
    /unavailable|failed-precondition/i.test(code) ||
    /client is offline|could not reach cloud firestore backend|unavailable/i.test(msg)
  );
}

/**
 * Retries a Firestore read once after re-enabling network transport if a transient
 * cold-start offline error occurred while the browser reports online connectivity.
 */
async function withOfflineNetworkRetry<T>(operation: () => Promise<T>): Promise<T> {
  try {
    return await operation();
  } catch (firstError) {
    if (
      !isFirestoreOfflineError(firstError) ||
      (typeof navigator !== 'undefined' && navigator.onLine === false)
    ) {
      throw firstError;
    }
    try {
      await enableNetwork(db);
    } catch {
      // Ignore enableNetwork failures and still attempt one retry
    }
    await new Promise((resolve) => setTimeout(resolve, 1200));
    return await operation();
  }
}

/**
 * Retries a Firestore write once after forcing a Firebase Auth ID token refresh
 * if the first attempt fails with permission-denied (e.g. stale mobile tab token).
 */
async function withFreshTokenRetry<T>(user: User, operation: () => Promise<T>): Promise<T> {
  try {
    return await operation();
  } catch (firstError) {
    if (!isFirestorePermissionError(firstError)) {
      throw firstError;
    }
    try {
      await user.getIdToken(true);
    } catch {
      throw firstError;
    }
    return await operation();
  }
}

/**
 * Commits a Firestore WriteBatch with a single fresh-token retry on permission-denied.
 * Always creates a brand-new WriteBatch per attempt because Firestore seals a WriteBatch
 * the moment commit() is invoked (reusing it throws
 * "A write batch can no longer be used after commit() has been called.").
 */
async function commitWriteBatchWithRetry(
  user: User,
  populate: (batch: WriteBatch) => void
): Promise<void> {
  await withFreshTokenRetry(user, () => {
    const freshBatch = writeBatch(db);
    populate(freshBatch);
    return freshBatch.commit();
  });
}

/**
 * Converts raw Firestore errors (including serialized FirestoreErrorInfo JSON)
 * into clean, actionable user-facing messages without exposing UIDs, emails,
 * provider metadata, or raw JSON in UI banners.
 */
export function formatUserFacingFirestoreError(
  error: unknown,
  fallback = 'Unable to sync changes right now. Please try again.'
): string {
  const raw = error instanceof Error ? error.message : String(error ?? '');
  const trimmed = raw.trim();
  if (!trimmed) return fallback;

  let underlyingError = trimmed;
  let path: string | null = null;
  let emailVerified: boolean | null | undefined;

  if (trimmed.startsWith('{') && trimmed.includes('"error"')) {
    try {
      const parsed = JSON.parse(trimmed) as Partial<FirestoreErrorInfo>;
      if (typeof parsed.error === 'string' && parsed.error.trim()) {
        underlyingError = parsed.error.trim();
      }
      if (typeof parsed.path === 'string') {
        path = parsed.path;
      }
      if (parsed.authInfo && typeof parsed.authInfo.emailVerified === 'boolean') {
        emailVerified = parsed.authInfo.emailVerified;
      }
    } catch {
      // Fall back to string inspection below
    }
  }

  if (emailVerified === false) {
    return 'Please verify your email address before saving changes to your account.';
  }

  if (/permission[-_ ]denied|missing or insufficient permissions/i.test(underlyingError)) {
    if (path && path.startsWith('usernames/')) {
      return 'Permission denied while claiming your @username handle. Please refresh the page or sign in again and try saving once more.';
    }
    if (path && path.includes('/showcase')) {
      return 'Permission denied while syncing your featured repositories. Please refresh the page and try saving once more.';
    }
    if (path && path.includes('/privateContent/')) {
      return 'Permission denied while syncing your private profile details. Please refresh the page or sign in again and try saving once more.';
    }
    if (path && path.startsWith('publicProfiles/')) {
      return 'Permission denied while publishing your public profile. Please refresh the page or sign in again and try saving once more.';
    }
    if (path && path.startsWith('users/')) {
      return 'Permission denied while saving your account profile. Please refresh the page or sign in again and try saving once more.';
    }
    return 'Cloud sync permission check failed. Please refresh the page or sign out and sign back in.';
  }

  if (/client is offline|unavailable|network|failed to fetch/i.test(underlyingError)) {
    return 'Network connection interrupted. Please check your connection and try again.';
  }

  if (/resource[-_ ]exhausted|quota/i.test(underlyingError)) {
    return 'Cloud sync is temporarily busy. Please wait a moment and try again.';
  }

  if (/exceeds the maximum|invalid[-_ ]argument/i.test(underlyingError)) {
    return 'Some profile fields exceed the allowed size or format. Please review your inputs and try again.';
  }

  if (/write batch can no longer be used/i.test(underlyingError)) {
    return 'Profile sync encountered an interrupted save request. Please try saving again.';
  }

  // Never render raw JSON objects directly into UI banners
  if (underlyingError.startsWith('{') && underlyingError.endsWith('}')) {
    return fallback;
  }

  return underlyingError;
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

const ALLOWED_USER_PROFILE_KEYS: ReadonlySet<string> = new Set([
  'uid',
  'displayName',
  'githubUsername',
  'photoUrl',
  'provider',
  'starsAutoImport',
  'starsUsername',
  'starsCollectionId',
  'starsLastSyncedAt',
  'headline',
  'bio',
  'role',
  'location',
  'websiteUrl',
  'socialLinksJson',
  'preferredStack',
  'featuredRepoIds',
  'featuredCollectionIds',
  'privacyJson',
  'publicProfileEnabled',
  'publicProfileSlug',
  'usernameChangedAt',
  'accountPrivacy',
  'createdAt',
  'updatedAt',
]);

const ALLOWED_PUBLIC_PROFILE_KEYS: ReadonlySet<string> = new Set([
  'slug',
  'ownerUid',
  'displayName',
  'handleLower',
  'displayNameLower',
  'searchPrefixes',
  'accountPrivacy',
  'isDiscoverable',
  'githubUsername',
  'avatarUrl',
  'headline',
  'bio',
  'role',
  'location',
  'websiteUrl',
  'socialLinksJson',
  'preferredStack',
  'memberSince',
  'membershipLevel',
  'reputationPoints',
  'savedReposCount',
  'collectionsCount',
  'reviewsCount',
  'upvotesCount',
  'followersCount',
  'followingCount',
  'directoryListed',
  'showStatistics',
  'showFollowLists',
  'achievementsJson',
  'publicCollectionsJson',
  'publicReviewsJson',
  'publicActivityJson',
  'createdAt',
  'updatedAt',
]);

const REPO_SLUG_REGEX = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/;

/**
 * Inspects an existing /users/{uid} snapshot and returns self-healing patches
 * (deleteField() or sanitized replacements) for ANY unknown legacy key or
 * malformed optional/required field that would cause isValidUserProfile() to
 * reject an otherwise valid update.
 */
function collectUserProfileSelfHealFields(
  existingData: Record<string, unknown> | null | undefined,
  fallbacks?: { displayName?: string; provider?: 'github.com' | 'google.com' | 'other' }
): Record<string, unknown> {
  if (!existingData) return {};
  const heal: Record<string, unknown> = {};

  // Strip ANY unknown or removed legacy key (coverUrl, isVerified, verificationLabel, email, etc.)
  for (const key of Object.keys(existingData)) {
    if (!ALLOWED_USER_PROFILE_KEYS.has(key)) {
      heal[key] = deleteField();
    }
  }

  if (
    typeof existingData.displayName !== 'string' ||
    existingData.displayName.trim().length === 0 ||
    existingData.displayName.length > 120
  ) {
    heal.displayName = clampString(
      typeof existingData.displayName === 'string' ? existingData.displayName : fallbacks?.displayName,
      120,
      'GitiStore User'
    );
  }

  if (
    existingData.provider !== 'github.com' &&
    existingData.provider !== 'google.com' &&
    existingData.provider !== 'other'
  ) {
    heal.provider = fallbacks?.provider ?? 'other';
  }

  if (!('createdAt' in existingData) || !(existingData.createdAt instanceof Timestamp)) {
    heal.createdAt = serverTimestamp();
  }

  if (
    'photoUrl' in existingData &&
    (typeof existingData.photoUrl !== 'string' ||
      existingData.photoUrl.length > 940 * 1024 ||
      (existingData.photoUrl.trim().length > 0 &&
        !validateProfileImageValue(existingData.photoUrl).valid))
  ) {
    heal.photoUrl = deleteField();
  }

  if (
    'githubUsername' in existingData &&
    (typeof existingData.githubUsername !== 'string' ||
      !sanitizeGitHubUsername(existingData.githubUsername))
  ) {
    heal.githubUsername = deleteField();
  }

  if (
    'websiteUrl' in existingData &&
    (typeof existingData.websiteUrl !== 'string' ||
      !sanitizeHttpsWebsiteUrl(existingData.websiteUrl))
  ) {
    heal.websiteUrl = deleteField();
  }

  if (
    'starsUsername' in existingData &&
    (typeof existingData.starsUsername !== 'string' ||
      !sanitizeGitHubUsername(existingData.starsUsername))
  ) {
    heal.starsUsername = deleteField();
  }

  if (
    'starsCollectionId' in existingData &&
    (typeof existingData.starsCollectionId !== 'string' ||
      !sanitizeCollectionId(existingData.starsCollectionId))
  ) {
    heal.starsCollectionId = deleteField();
  }

  if ('starsAutoImport' in existingData && typeof existingData.starsAutoImport !== 'boolean') {
    heal.starsAutoImport = deleteField();
  }

  if (
    'starsLastSyncedAt' in existingData &&
    !(existingData.starsLastSyncedAt instanceof Timestamp)
  ) {
    heal.starsLastSyncedAt = deleteField();
  }

  if (
    'usernameChangedAt' in existingData &&
    !(existingData.usernameChangedAt instanceof Timestamp)
  ) {
    heal.usernameChangedAt = deleteField();
  }

  if (
    'publicProfileSlug' in existingData &&
    (typeof existingData.publicProfileSlug !== 'string' ||
      !isValidCuratorSlug(existingData.publicProfileSlug))
  ) {
    heal.publicProfileSlug = deleteField();
  }

  const optionalBoundedStrings: Array<[string, number]> = [
    ['headline', 120],
    ['bio', 280],
    ['role', 80],
    ['location', 80],
    ['socialLinksJson', 1500],
    ['privacyJson', 4000],
  ];
  for (const [key, maxLen] of optionalBoundedStrings) {
    if (
      key in existingData &&
      (typeof existingData[key] !== 'string' || (existingData[key] as string).length > maxLen)
    ) {
      heal[key] = deleteField();
    }
  }

  if ('preferredStack' in existingData) {
    const rawStack = existingData.preferredStack;
    const isValidExistingStack =
      Array.isArray(rawStack) &&
      rawStack.length <= 8 &&
      rawStack.every((item) => typeof item === 'string' && item.length >= 1 && item.length <= 24);
    if (!isValidExistingStack) {
      heal.preferredStack = Array.isArray(rawStack)
        ? sanitizePreferredStack(rawStack as string[])
        : deleteField();
    }
  }

  if ('featuredRepoIds' in existingData) {
    const rawRepos = existingData.featuredRepoIds;
    const isValidExistingRepos =
      Array.isArray(rawRepos) &&
      rawRepos.length <= 6 &&
      rawRepos.every(
        (item) =>
          typeof item === 'string' &&
          item.length >= 3 &&
          item.length <= 205 &&
          REPO_SLUG_REGEX.test(item)
      );
    if (!isValidExistingRepos) {
      heal.featuredRepoIds = Array.isArray(rawRepos)
        ? rawRepos
            .filter(
              (r): r is string =>
                typeof r === 'string' && r.trim().length >= 3 && r.trim().length <= 205 && REPO_SLUG_REGEX.test(r.trim())
            )
            .map((r) => r.trim())
            .slice(0, 6)
        : deleteField();
    }
  }

  if ('featuredCollectionIds' in existingData) {
    const rawCols = existingData.featuredCollectionIds;
    const isValidExistingCols =
      Array.isArray(rawCols) &&
      rawCols.length <= 4 &&
      rawCols.every((item) => typeof item === 'string' && Boolean(sanitizeCollectionId(item)));
    if (!isValidExistingCols) {
      heal.featuredCollectionIds = Array.isArray(rawCols)
        ? rawCols
            .map((c) => (typeof c === 'string' ? sanitizeCollectionId(c) : null))
            .filter((c): c is string => Boolean(c))
            .slice(0, 4)
        : deleteField();
    }
  }

  if (
    'publicProfileEnabled' in existingData &&
    typeof existingData.publicProfileEnabled !== 'boolean'
  ) {
    heal.publicProfileEnabled = deleteField();
  }
  if (
    'accountPrivacy' in existingData &&
    existingData.accountPrivacy !== 'public' &&
    existingData.accountPrivacy !== 'private'
  ) {
    heal.accountPrivacy = deleteField();
  }

  return heal;
}

/**
 * Removes ANY unknown/legacy field on an existing /publicProfiles/{slug} doc
 * that is not in isValidPublicCuratorProfile's allowed key list, and heals a
 * missing or corrupted createdAt timestamp if ever present.
 */
function collectPublicProfileLegacyCleanupFields(
  existingData: Record<string, unknown> | null | undefined
): Record<string, unknown> {
  if (!existingData) return {};
  const heal: Record<string, unknown> = {};
  for (const key of Object.keys(existingData)) {
    if (!ALLOWED_PUBLIC_PROFILE_KEYS.has(key)) {
      heal[key] = deleteField();
    }
  }
  if (!('createdAt' in existingData) || !(existingData.createdAt instanceof Timestamp)) {
    heal.createdAt = serverTimestamp();
  }
  return heal;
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
    const snap = await withOfflineNetworkRetry(() => getDoc(userRef));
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
          headline: '',
          bio: '',
          role: '',
          location: '',
          websiteUrl: '',
          socialLinks: {},
          preferredStack: [],
          featuredRepoIds: [],
          featuredCollectionIds: [],
          privacy: { ...DEFAULT_PRIVACY_SETTINGS },
          isVerified: false,
          verificationLabel: null,
          publicProfileEnabled: false,
          publicProfileSlug: null,
          usernameChangedAt: null,
          accountPrivacy: 'public',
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

      // Preserve any valid custom uploaded avatar instead of clobbering it with OAuth photoUrl;
      // heal invalid/oversized legacy photoUrl or legacy coverUrl so sync never fails rules validation.
      const rawExistingPhoto =
        typeof existingData.photoUrl === 'string' && existingData.photoUrl.trim()
          ? existingData.photoUrl.trim()
          : '';
      const existingPhotoValid =
        !rawExistingPhoto || validateProfileImageValue(rawExistingPhoto).valid;
      const existingPhoto = existingPhotoValid ? rawExistingPhoto : '';
      const resolvedPhoto = existingPhoto || photoUrl;
      const hasLegacyCover = 'coverUrl' in existingData;
      const selfHealFields = collectUserProfileSelfHealFields(existingData, {
        displayName: persistedDisplayName,
        provider,
      });

      const needsDisplayNameUpdate = existingData.displayName !== persistedDisplayName;
      const needsProviderUpdate = existingData.provider !== provider;
      const needsGithubUpdate = Boolean(
        safeGithubUsername && existingData.githubUsername !== safeGithubUsername
      );
      const needsPhotoUpdate =
        !existingPhotoValid || (!existingPhoto && Boolean(photoUrl));
      const hasSelfHealFields = Object.keys(selfHealFields).length > 0;

      if (
        needsDisplayNameUpdate ||
        needsProviderUpdate ||
        needsGithubUpdate ||
        needsPhotoUpdate ||
        hasSelfHealFields
      ) {
        const updatePayload: Record<string, unknown> = {
          ...selfHealFields,
          updatedAt: serverTimestamp(),
        };
        if (needsDisplayNameUpdate) {
          updatePayload.displayName = persistedDisplayName;
        }
        if (needsProviderUpdate) {
          updatePayload.provider = provider;
        }
        if (needsGithubUpdate && safeGithubUsername) {
          updatePayload.githubUsername = safeGithubUsername;
        }
        if (needsPhotoUpdate) {
          updatePayload.photoUrl = resolvedPhoto ? resolvedPhoto : deleteField();
        }
        await withFreshTokenRetry(user, () => updateDoc(userRef, updatePayload));
      }

      // Best-effort cleanup of legacy fields on the user's published public profile if present
      if (
        (hasLegacyCover || hasSelfHealFields) &&
        typeof existingData.publicProfileSlug === 'string' &&
        isValidCuratorSlug(existingData.publicProfileSlug)
      ) {
        const pubRef = doc(db, 'publicProfiles', existingData.publicProfileSlug);
        void getDoc(pubRef)
          .then((pubSnap) => {
            if (pubSnap.exists() && String(pubSnap.data().ownerUid ?? '') === user.uid) {
              const legacyPub = collectPublicProfileLegacyCleanupFields(pubSnap.data());
              if (Object.keys(legacyPub).length > 0) {
                return updateDoc(pubRef, {
                  ...legacyPub,
                  updatedAt: serverTimestamp(),
                });
              }
            }
            return undefined;
          })
          .catch(() => {
            // Non-blocking legacy cleanup
          });
      }

      let parsedSocialLinks: ProfileSocialLinks = {};
      if (typeof existingData.socialLinksJson === 'string' && existingData.socialLinksJson) {
        try {
          const parsed = JSON.parse(existingData.socialLinksJson) as ProfileSocialLinks;
          parsedSocialLinks = sanitizeExternalLinks(parsed) ?? {};
        } catch {
          parsedSocialLinks = {};
        }
      }

      let parsedPrivacyRaw: Partial<ProfilePrivacySettings> | null = null;
      if (typeof existingData.privacyJson === 'string' && existingData.privacyJson) {
        try {
          parsedPrivacyRaw = JSON.parse(existingData.privacyJson) as Partial<ProfilePrivacySettings>;
        } catch {
          parsedPrivacyRaw = null;
        }
      }
      const normalizedPrivacy = normalizePrivacySettings(
        parsedPrivacyRaw,
        Boolean(existingData.publicProfileEnabled)
      );

      const usernameChangedTs =
        existingData.usernameChangedAt instanceof Timestamp
          ? existingData.usernameChangedAt.toDate()
          : null;
      const persistedAccountPrivacy: AccountPrivacyMode =
        existingData.accountPrivacy === 'private' || normalizedPrivacy.accountPrivacy === 'private'
          ? 'private'
          : 'public';
      const syncedPrivacy: ProfilePrivacySettings = {
        ...normalizedPrivacy,
        accountPrivacy: persistedAccountPrivacy,
      };

      const persistedProfile: UserDeveloperProfile = {
        displayName: persistedDisplayName,
        githubUsername: persistedUsername,
        photoUrl: resolvedPhoto || null,
        headline:
          typeof existingData.headline === 'string' ? existingData.headline.slice(0, 120) : '',
        bio: sanitizeProfileBio(typeof existingData.bio === 'string' ? existingData.bio : ''),
        role: sanitizeProfileRole(typeof existingData.role === 'string' ? existingData.role : ''),
        location: sanitizeProfileLocation(
          typeof existingData.location === 'string' ? existingData.location : ''
        ),
        websiteUrl:
          sanitizeHttpsWebsiteUrl(
            typeof existingData.websiteUrl === 'string' ? existingData.websiteUrl : null
          ) ?? '',
        socialLinks: parsedSocialLinks,
        preferredStack: sanitizePreferredStack(
          Array.isArray(existingData.preferredStack) ? existingData.preferredStack : []
        ),
        featuredRepoIds: Array.isArray(existingData.featuredRepoIds)
          ? existingData.featuredRepoIds
              .filter((v): v is string => typeof v === 'string' && v.includes('/'))
              .slice(0, 6)
          : [],
        featuredCollectionIds: Array.isArray(existingData.featuredCollectionIds)
          ? existingData.featuredCollectionIds
              .filter((v): v is string => typeof v === 'string' && v.length > 0)
              .slice(0, 4)
          : [],
        privacy: syncedPrivacy,
        isVerified: Boolean(existingData.isVerified),
        verificationLabel:
          typeof existingData.verificationLabel === 'string'
            ? existingData.verificationLabel
            : null,
        publicProfileEnabled: syncedPrivacy.publicProfile,
        publicProfileSlug:
          typeof existingData.publicProfileSlug === 'string' &&
          isValidCuratorSlug(existingData.publicProfileSlug)
            ? existingData.publicProfileSlug
            : null,
        usernameChangedAt: usernameChangedTs ? usernameChangedTs.toISOString() : null,
        accountPrivacy: persistedAccountPrivacy,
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
 * Updates editable developer profile, media, featured portfolio & privacy settings on /users/{user.uid}.
 */
export async function updateUserDeveloperProfile(
  user: User,
  patch: {
    displayName?: string;
    githubUsername?: string | null;
    photoUrl?: string | null;
    headline?: string;
    bio?: string;
    role?: string;
    location?: string;
    websiteUrl?: string;
    socialLinks?: ProfileSocialLinks;
    preferredStack?: string[];
    featuredRepoIds?: string[];
    featuredCollectionIds?: string[];
    privacy?: ProfilePrivacySettings;
    accountPrivacy?: AccountPrivacyMode;
    publicProfileEnabled?: boolean;
    publicProfileSlug?: string | null;
  }
): Promise<{ renamed: boolean; usernameChangedAt: string | null }> {
  if (!VALID_ID_REGEX.test(user.uid)) {
    throw new Error('Invalid user UID format.');
  }

  const userPath = `users/${user.uid}`;
  const userRef = doc(db, 'users', user.uid);

  try {
    const existingSnap = await getDoc(userRef);
    const existingData = existingSnap.exists() ? existingSnap.data() : null;

    // Build a 100% clean, schema-verified UserProfile document from scratch so
    // stale, legacy, or malformed fields can never trigger permission-denied.
    const existingProvider =
      existingData &&
      (existingData.provider === 'github.com' ||
        existingData.provider === 'google.com' ||
        existingData.provider === 'other')
        ? existingData.provider
        : getProviderLabel(user);

    const existingDisplayName =
      existingData &&
      typeof existingData.displayName === 'string' &&
      existingData.displayName.trim().length > 0
        ? existingData.displayName.trim().slice(0, 120)
        : clampString(user.displayName, 120, 'GitiStore User');

    const nextDisplayName =
      typeof patch.displayName === 'string' && patch.displayName.trim().length > 0
        ? patch.displayName.trim().slice(0, 120)
        : existingDisplayName;

    const cleanDoc: Record<string, unknown> = {
      uid: user.uid,
      displayName: nextDisplayName,
      provider: existingProvider,
      createdAt:
        existingData && existingData.createdAt instanceof Timestamp
          ? existingData.createdAt
          : serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    // Preserve valid GitHub Stars sync settings
    if (existingData && typeof existingData.starsAutoImport === 'boolean') {
      cleanDoc.starsAutoImport = existingData.starsAutoImport;
    }
    if (existingData && typeof existingData.starsUsername === 'string') {
      const cleanStarsUser = sanitizeGitHubUsername(existingData.starsUsername);
      if (cleanStarsUser) cleanDoc.starsUsername = cleanStarsUser;
    }
    if (existingData && typeof existingData.starsCollectionId === 'string') {
      const cleanStarsCol = sanitizeCollectionId(existingData.starsCollectionId);
      if (cleanStarsCol) cleanDoc.starsCollectionId = cleanStarsCol;
    }
    if (existingData && existingData.starsLastSyncedAt instanceof Timestamp) {
      cleanDoc.starsLastSyncedAt = existingData.starsLastSyncedAt;
    }

    // githubUsername
    if ('githubUsername' in patch) {
      const cleanGh = sanitizeGitHubUsername(patch.githubUsername);
      if (cleanGh) cleanDoc.githubUsername = cleanGh;
    } else if (existingData && typeof existingData.githubUsername === 'string') {
      const cleanGh = sanitizeGitHubUsername(existingData.githubUsername);
      if (cleanGh) cleanDoc.githubUsername = cleanGh;
    }

    // photoUrl
    if ('photoUrl' in patch) {
      const raw = (patch.photoUrl ?? '').trim();
      if (raw) {
        const check = validateProfileImageValue(raw);
        if (!check.valid) throw new Error(check.error || 'Invalid avatar image.');
        cleanDoc.photoUrl = raw;
      }
    } else if (
      existingData &&
      typeof existingData.photoUrl === 'string' &&
      existingData.photoUrl.trim().length > 0 &&
      validateProfileImageValue(existingData.photoUrl).valid
    ) {
      cleanDoc.photoUrl = existingData.photoUrl.trim();
    }

    // headline, bio, role, location
    const applyBoundedString = (
      key: 'headline' | 'bio' | 'role' | 'location',
      maxLen: number,
      sanitizer: (v: string) => string
    ) => {
      if (key in patch) {
        const val = sanitizer(patch[key] ?? '').slice(0, maxLen);
        cleanDoc[key] = val;
      } else if (
        existingData &&
        typeof existingData[key] === 'string' &&
        (existingData[key] as string).length <= maxLen
      ) {
        cleanDoc[key] = existingData[key];
      }
    };
    applyBoundedString('headline', 120, (v) => v.trim());
    applyBoundedString('bio', 280, sanitizeProfileBio);
    applyBoundedString('role', 80, sanitizeProfileRole);
    applyBoundedString('location', 80, sanitizeProfileLocation);

    // websiteUrl
    if ('websiteUrl' in patch) {
      const raw = (patch.websiteUrl ?? '').trim();
      if (raw) {
        const safeUrl = sanitizeHttpsWebsiteUrl(raw);
        if (!safeUrl) {
          throw new Error('Website URL must start with https:// and contain no spaces.');
        }
        cleanDoc.websiteUrl = safeUrl;
      }
    } else if (existingData && typeof existingData.websiteUrl === 'string') {
      const safeUrl = sanitizeHttpsWebsiteUrl(existingData.websiteUrl);
      if (safeUrl) cleanDoc.websiteUrl = safeUrl;
    }

    // socialLinksJson
    if ('socialLinks' in patch) {
      const cleanLinks = sanitizeExternalLinks(patch.socialLinks);
      if (cleanLinks) {
        const serialized = JSON.stringify(cleanLinks);
        if (serialized.length <= 1500) {
          cleanDoc.socialLinksJson = serialized;
        }
      }
    } else if (
      existingData &&
      typeof existingData.socialLinksJson === 'string' &&
      existingData.socialLinksJson.length <= 1500
    ) {
      cleanDoc.socialLinksJson = existingData.socialLinksJson;
    }

    // preferredStack
    if ('preferredStack' in patch) {
      cleanDoc.preferredStack = sanitizePreferredStack(patch.preferredStack);
    } else if (existingData && Array.isArray(existingData.preferredStack)) {
      cleanDoc.preferredStack = sanitizePreferredStack(existingData.preferredStack as string[]);
    }

    // featuredRepoIds
    const sanitizeFeaturedRepos = (list: unknown): string[] =>
      Array.isArray(list)
        ? list
            .filter((r): r is string => typeof r === 'string')
            .map((r) => r.trim())
            .filter((r) => r.length >= 3 && r.length <= 205 && REPO_SLUG_REGEX.test(r))
            .slice(0, 6)
        : [];
    if ('featuredRepoIds' in patch) {
      cleanDoc.featuredRepoIds = sanitizeFeaturedRepos(patch.featuredRepoIds);
    } else if (existingData && Array.isArray(existingData.featuredRepoIds)) {
      cleanDoc.featuredRepoIds = sanitizeFeaturedRepos(existingData.featuredRepoIds);
    }

    // featuredCollectionIds
    const sanitizeFeaturedCols = (list: unknown): string[] =>
      Array.isArray(list)
        ? list
            .map((c) => (typeof c === 'string' ? sanitizeCollectionId(c) : null))
            .filter((c): c is string => Boolean(c))
            .slice(0, 4)
        : [];
    if ('featuredCollectionIds' in patch) {
      cleanDoc.featuredCollectionIds = sanitizeFeaturedCols(patch.featuredCollectionIds);
    } else if (existingData && Array.isArray(existingData.featuredCollectionIds)) {
      cleanDoc.featuredCollectionIds = sanitizeFeaturedCols(existingData.featuredCollectionIds);
    }

    // privacyJson, publicProfileEnabled, accountPrivacy
    if ('privacy' in patch && patch.privacy) {
      const normalized = normalizePrivacySettings(patch.privacy);
      const serialized = JSON.stringify(normalized);
      if (serialized.length <= 4000) {
        cleanDoc.privacyJson = serialized;
      }
      cleanDoc.publicProfileEnabled = normalized.publicProfile;
      cleanDoc.accountPrivacy = normalized.accountPrivacy;
    } else if (
      existingData &&
      typeof existingData.privacyJson === 'string' &&
      existingData.privacyJson.length <= 4000
    ) {
      cleanDoc.privacyJson = existingData.privacyJson;
    }

    if (patch.accountPrivacy === 'public' || patch.accountPrivacy === 'private') {
      cleanDoc.accountPrivacy = patch.accountPrivacy;
    } else if (
      !('accountPrivacy' in cleanDoc) &&
      existingData &&
      (existingData.accountPrivacy === 'public' || existingData.accountPrivacy === 'private')
    ) {
      cleanDoc.accountPrivacy = existingData.accountPrivacy;
    }

    if (typeof patch.publicProfileEnabled === 'boolean') {
      cleanDoc.publicProfileEnabled = patch.publicProfileEnabled;
    } else if (
      !('publicProfileEnabled' in cleanDoc) &&
      existingData &&
      typeof existingData.publicProfileEnabled === 'boolean'
    ) {
      cleanDoc.publicProfileEnabled = existingData.publicProfileEnabled;
    }

    // Handle publicProfileSlug & usernameChangedAt with strict 14-day cooldown preservation
    const existingValidSlug =
      existingData &&
      typeof existingData.publicProfileSlug === 'string' &&
      isValidCuratorSlug(existingData.publicProfileSlug)
        ? existingData.publicProfileSlug
        : null;
    const existingChangedTs =
      existingData && existingData.usernameChangedAt instanceof Timestamp
        ? existingData.usernameChangedAt
        : null;

    let renamed = false;
    let resolvedChangedAtIso: string | null = existingChangedTs
      ? existingChangedTs.toDate().toISOString()
      : null;

    if (existingValidSlug) {
      cleanDoc.publicProfileSlug = existingValidSlug;
    }
    if (existingChangedTs) {
      cleanDoc.usernameChangedAt = existingChangedTs;
    }

    if ('publicProfileSlug' in patch) {
      const rawSlug = (patch.publicProfileSlug ?? '').trim().toLowerCase().replace(/^@+/, '');
      if (rawSlug) {
        if (existingValidSlug !== rawSlug) {
          const check = validateUsername(rawSlug, {
            allowLegacyHyphen: existingValidSlug === rawSlug,
          });
          if (!check.valid) {
            throw new Error(check.error || 'Invalid username.');
          }
          if (existingValidSlug) {
            const cooldown = getUsernameCooldownStatus(resolvedChangedAtIso);
            if (cooldown.locked) {
              throw new Error(
                `You can change your @username again on ${cooldown.nextChangeLabel} (${cooldown.daysRemaining}d remaining).`
              );
            }
            cleanDoc.usernameChangedAt = serverTimestamp();
            renamed = true;
            resolvedChangedAtIso = new Date().toISOString();
          }
          cleanDoc.publicProfileSlug = check.normalized;
        }
      }
    }

    await withFreshTokenRetry(user, () => setDoc(userRef, cleanDoc));
    return { renamed, usernameChangedAt: resolvedChangedAtIso };
  } catch (error) {
    if (
      error instanceof Error &&
      (error.message.includes('Invalid username') ||
        error.message.includes('change your @username again') ||
        error.message.includes('Website URL must start with') ||
        error.message.includes('Invalid avatar image'))
    ) {
      throw error;
    }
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
  if (typeof item.pinned === 'boolean') {
    mutableFields.pinned = item.pinned;
  }
  if (typeof item.wishlisted === 'boolean') {
    mutableFields.wishlisted = item.wishlisted;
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
 * Updates only personal curation fields (collectionId, note, tags, pinned, wishlisted) on an existing saved repository.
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
    wishlisted?: boolean;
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
  if (typeof patch.wishlisted === 'boolean') {
    updatePayload.wishlisted = patch.wishlisted;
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
  col: {
    id: string;
    name: string;
    color: CollectionColor;
    description?: string;
    isPublic?: boolean;
  }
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
        isPublic: Boolean(col.isPublic),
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
      if (typeof col.isPublic === 'boolean') {
        updatePayload.isPublic = col.isPublic;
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
          isPublic: Boolean(data.isPublic),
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
          wishlisted: Boolean(data.wishlisted),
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
          authorUsername:
            typeof d.authorUsername === 'string' && isValidCuratorSlug(d.authorUsername)
              ? d.authorUsername
              : undefined,
          authorAvatarUrl:
            typeof d.authorAvatarUrl === 'string' && d.authorAvatarUrl
              ? d.authorAvatarUrl
              : undefined,
          authorLevel:
            typeof d.authorLevel === 'string' &&
            ['Explorer', 'Contributor', 'Curator', 'Expert', 'Legend'].includes(d.authorLevel)
              ? (d.authorLevel as MembershipLevel)
              : undefined,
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

export interface RepoArchiveDownloadCounts {
  zipCount: number;
  tarCount: number;
}

/**
 * Fetches persisted GitiHub ZIP and TAR source archive download counts for a repository.
 */
export async function fetchRepoArchiveDownloadStats(
  owner: string,
  repo: string
): Promise<RepoArchiveDownloadCounts> {
  const safeOwner = clampString(owner, 100);
  const safeRepo = clampString(repo, 100);
  const repoKey = toRepoCommunityKey(safeOwner, safeRepo);
  if (!REPO_KEY_REGEX.test(repoKey)) {
    return { zipCount: 0, tarCount: 0 };
  }

  const docPath = `repoArchiveDownloads/${repoKey}`;
  try {
    const snap = await getDoc(doc(db, 'repoArchiveDownloads', repoKey));
    if (!snap.exists()) {
      return { zipCount: 0, tarCount: 0 };
    }
    const data = snap.data();
    const zipCount =
      typeof data.zipCount === 'number' && Number.isFinite(data.zipCount) && data.zipCount >= 0
        ? Math.floor(data.zipCount)
        : 0;
    const tarCount =
      typeof data.tarCount === 'number' && Number.isFinite(data.tarCount) && data.tarCount >= 0
        ? Math.floor(data.tarCount)
        : 0;
    return { zipCount, tarCount };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, docPath);
  }
}

/**
 * Atomically increments the persisted ZIP or TAR source archive download count
 * at /repoArchiveDownloads/{repoKey} by +1 for verified signed-in users.
 */
export async function recordRepoArchiveDownload(
  user: User | null,
  owner: string,
  repo: string,
  format: 'zip' | 'tar'
): Promise<RepoArchiveDownloadCounts | null> {
  if (!user || !user.emailVerified || !VALID_ID_REGEX.test(user.uid)) {
    return null;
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
    return null;
  }

  const docPath = `repoArchiveDownloads/${repoKey}`;
  const counterRef = doc(db, 'repoArchiveDownloads', repoKey);
  const userRef = doc(db, 'users', user.uid);

  try {
    const userSnap = await getDoc(userRef);
    if (!userSnap.exists()) {
      return null;
    }

    return await runTransaction(db, async (tx) => {
      const snap = await tx.get(counterRef);
      if (!snap.exists()) {
        const nextZip = format === 'zip' ? 1 : 0;
        const nextTar = format === 'tar' ? 1 : 0;
        tx.set(counterRef, {
          repoKey,
          fullName,
          zipCount: nextZip,
          tarCount: nextTar,
          updatedAt: serverTimestamp(),
        });
        return { zipCount: nextZip, tarCount: nextTar };
      }

      const data = snap.data();
      const curZip =
        typeof data.zipCount === 'number' && Number.isFinite(data.zipCount) && data.zipCount >= 0
          ? Math.floor(data.zipCount)
          : 0;
      const curTar =
        typeof data.tarCount === 'number' && Number.isFinite(data.tarCount) && data.tarCount >= 0
          ? Math.floor(data.tarCount)
          : 0;

      if (format === 'zip' && curZip >= 100000000) {
        return { zipCount: curZip, tarCount: curTar };
      }
      if (format === 'tar' && curTar >= 100000000) {
        return { zipCount: curZip, tarCount: curTar };
      }

      const nextZip = curZip + (format === 'zip' ? 1 : 0);
      const nextTar = curTar + (format === 'tar' ? 1 : 0);

      tx.update(counterRef, {
        zipCount: nextZip,
        tarCount: nextTar,
        updatedAt: serverTimestamp(),
      });
      return { zipCount: nextZip, tarCount: nextTar };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, docPath);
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
    authorUsername?: string | null;
    authorAvatarUrl?: string | null;
    authorLevel?: MembershipLevel | null;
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
  const safeAuthorUsername =
    options.authorUsername && isValidCuratorSlug(options.authorUsername.trim().toLowerCase())
      ? options.authorUsername.trim().toLowerCase()
      : undefined;
  const safeAuthorAvatar = await compactSocialAvatarUrl(options.authorAvatarUrl);
  const safeAuthorLevel: MembershipLevel | undefined =
    options.authorLevel &&
    ['Explorer', 'Contributor', 'Curator', 'Expert', 'Legend'].includes(options.authorLevel)
      ? options.authorLevel
      : undefined;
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
      const reviewUpdate: Record<string, unknown> = {
        authorName: safeAuthor,
        rating: safeRating,
        useCase: safeUseCase,
        body: safeBody,
        updatedAt: serverTimestamp(),
      };
      if (safeAuthorUsername) reviewUpdate.authorUsername = safeAuthorUsername;
      if (safeAuthorAvatar) reviewUpdate.authorAvatarUrl = safeAuthorAvatar;
      if (safeAuthorLevel) reviewUpdate.authorLevel = safeAuthorLevel;
      batch.update(reviewRef, reviewUpdate);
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
        authorUsername: safeAuthorUsername,
        authorAvatarUrl: safeAuthorAvatar,
        authorLevel: safeAuthorLevel,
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
    if (safeAuthorUsername) createPayload.authorUsername = safeAuthorUsername;
    if (safeAuthorAvatar) createPayload.authorAvatarUrl = safeAuthorAvatar;
    if (safeAuthorLevel) createPayload.authorLevel = safeAuthorLevel;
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

// Short-TTL in-memory cache for discoverable GitiHub members (keeps unified search instant)
let memberSearchCache: { fetchedAt: number; members: PublicCuratorProfileData[] } | null = null;

export function invalidateMemberSearchCache(): void {
  memberSearchCache = null;
}

/**
 * Checks whether a unique handle is unclaimed or already owned by the current user,
 * inspecting both the atomic /usernames/{handle} lock and legacy /publicProfiles/{handle}.
 */
export async function checkPublicProfileSlugAvailable(
  slug: string,
  currentUid: string
): Promise<{ available: boolean; ownedByMe: boolean }> {
  const clean = slug.trim().toLowerCase().replace(/^@+/, '');
  if (!isValidCuratorSlug(clean)) {
    return { available: false, ownedByMe: false };
  }
  const path = `usernames/${clean}`;
  try {
    const [claimSnap, profileSnap] = await Promise.all([
      getDoc(doc(db, 'usernames', clean)),
      getDoc(doc(db, 'publicProfiles', clean)),
    ]);

    const claimOwner = claimSnap.exists() ? String(claimSnap.data().ownerUid ?? '') : null;
    const profileOwner = profileSnap.exists() ? String(profileSnap.data().ownerUid ?? '') : null;

    if (claimOwner && claimOwner !== currentUid) {
      return { available: false, ownedByMe: false };
    }
    if (profileOwner && profileOwner !== currentUid) {
      return { available: false, ownedByMe: false };
    }
    const ownedByMe = claimOwner === currentUid || profileOwner === currentUid;
    return { available: true, ownedByMe };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

/**
 * Generates and live-verifies up to 5 available @username suggestions in parallel.
 */
export async function findAvailableUsernameSuggestions(
  params: {
    desired?: string | null;
    displayName?: string | null;
    githubUsername?: string | null;
    exclude?: string | null;
  },
  currentUid: string,
  maxSuggestions = 5
): Promise<string[]> {
  const candidates = generateUsernameCandidates(params).slice(0, 9);
  if (candidates.length === 0) return [];

  const checks = await Promise.all(
    candidates.map(async (candidate) => {
      try {
        const res = await checkPublicProfileSlugAvailable(candidate, currentUid);
        return res.available && !res.ownedByMe ? candidate : null;
      } catch {
        return null;
      }
    })
  );

  return checks.filter((c): c is string => Boolean(c)).slice(0, maxSuggestions);
}

/**
 * Publishes or updates the user's PII-free profile at /publicProfiles/{slug},
 * atomically claims /usernames/{slug} with 14-day rename cooldown enforcement,
 * and enforces Private Account follower-gating at the database layer via /privateContent/bundle.
 */
export async function publishPublicCuratorProfile(
  user: User,
  options: {
    slug: string;
    previousSlug?: string | null;
    profile: UserDeveloperProfile;
    showcaseItems: LibraryItem[];
    collections?: LibraryCollection[];
    communityActivity?: UserCommunityActivityItem[];
    followersCount?: number;
    followingCount?: number;
    skipUserDocSync?: boolean;
    stats: {
      savedReposCount: number;
      collectionsCount: number;
      reviewsCount: number;
      upvotesCount: number;
    };
  }
): Promise<{ slug: string; renamed: boolean; usernameChangedAt: string | null }> {
  if (!VALID_ID_REGEX.test(user.uid)) {
    throw new Error('Invalid user UID.');
  }

  const oldSlug = options.previousSlug?.trim().toLowerCase().replace(/^@+/, '') || null;
  const allowLegacySameHandle = Boolean(
    oldSlug && oldSlug === options.slug.trim().toLowerCase().replace(/^@+/, '')
  );
  const usernameCheck = validateUsername(options.slug, {
    allowLegacyHyphen: allowLegacySameHandle,
  });
  if (!usernameCheck.valid) {
    throw new Error(usernameCheck.error || 'Invalid username.');
  }
  const cleanSlug = usernameCheck.normalized;
  const isRenaming = Boolean(oldSlug && oldSlug !== cleanSlug);

  // Check 14-day rename cooldown upfront for a clear UX message (also enforced in Firestore rules)
  if (isRenaming) {
    const cooldown = getUsernameCooldownStatus(options.profile.usernameChangedAt);
    if (cooldown.locked) {
      throw new Error(
        `You can change your @username again on ${cooldown.nextChangeLabel} (${cooldown.daysRemaining} ${cooldown.daysRemaining === 1 ? 'day' : 'days'} remaining).`
      );
    }
  }

  const profilePath = `publicProfiles/${cleanSlug}`;
  const profileRef = doc(db, 'publicProfiles', cleanSlug);
  const claimRef = doc(db, 'usernames', cleanSlug);
  const privateBundleRef = doc(db, 'publicProfiles', cleanSlug, 'privateContent', 'bundle');

  try {
    const [existingSnap, existingClaimSnap, existingUserSnap] = await Promise.all([
      getDoc(profileRef),
      getDoc(claimRef),
      getDoc(doc(db, 'users', user.uid)),
    ]);

    if (existingSnap.exists() && String(existingSnap.data().ownerUid ?? '') !== user.uid) {
      throw new Error(`The username "@${cleanSlug}" is already taken. Try another handle.`);
    }
    if (existingClaimSnap.exists() && String(existingClaimSnap.data().ownerUid ?? '') !== user.uid) {
      throw new Error(`The username "@${cleanSlug}" is already taken. Try another handle.`);
    }

    // Verify against server-persisted slug/cooldown on /users/{uid} as well
    const rawServerSlug =
      existingUserSnap.exists() &&
      typeof existingUserSnap.data().publicProfileSlug === 'string' &&
      isValidCuratorSlug(existingUserSnap.data().publicProfileSlug)
        ? existingUserSnap.data().publicProfileSlug
        : null;
    const serverExistingSlug = rawServerSlug ? rawServerSlug.trim().toLowerCase() : null;
    const serverRenaming = Boolean(rawServerSlug && rawServerSlug !== cleanSlug);
    if (serverRenaming) {
      const serverChangedTs =
        existingUserSnap.exists() && existingUserSnap.data().usernameChangedAt instanceof Timestamp
          ? (existingUserSnap.data().usernameChangedAt as Timestamp).toDate().toISOString()
          : null;
      const serverCooldown = getUsernameCooldownStatus(serverChangedTs);
      if (serverCooldown.locked) {
        throw new Error(
          `You can change your @username again on ${serverCooldown.nextChangeLabel} (${serverCooldown.daysRemaining} ${serverCooldown.daysRemaining === 1 ? 'day' : 'days'} remaining).`
        );
      }
    }

    if (!existingUserSnap.exists()) {
      await ensureUserProfile(user, options.profile.githubUsername ?? null);
    }

    const privacy = normalizePrivacySettings(options.profile.privacy, true);
    const accountPrivacy: AccountPrivacyMode =
      options.profile.accountPrivacy === 'private' || privacy.accountPrivacy === 'private'
        ? 'private'
        : 'public';
    const effectivePrivacy: ProfilePrivacySettings = {
      ...privacy,
      publicProfile: true,
      accountPrivacy,
    };
    const collections = options.collections ?? [];
    const activity = options.communityActivity ?? [];
    const existingFollowersCount =
      existingSnap.exists() && typeof existingSnap.data().followersCount === 'number'
        ? Math.max(0, Math.round(existingSnap.data().followersCount as number))
        : 0;
    const existingFollowingCount =
      existingSnap.exists() && typeof existingSnap.data().followingCount === 'number'
        ? Math.max(0, Math.round(existingSnap.data().followingCount as number))
        : 0;
    const resolvedFollowersCount =
      typeof options.followersCount === 'number' ? options.followersCount : existingFollowersCount;
    const resolvedFollowingCount =
      typeof options.followingCount === 'number' ? options.followingCount : existingFollowingCount;

    const reputation = evaluateReputation({
      profile: {
        ...options.profile,
        publicProfileEnabled: true,
        publicProfileSlug: cleanSlug,
      },
      library: options.showcaseItems,
      collections,
      communityActivity: activity,
      followersCount: resolvedFollowersCount,
    });

    // Strict privacy projection: strips any private field before writing to /publicProfiles
    const projected = projectPublicProfile({
      slug: cleanSlug,
      ownerUid: user.uid,
      profile: { ...options.profile, accountPrivacy },
      privacy: effectivePrivacy,
      library: options.showcaseItems,
      collections,
      communityActivity: activity,
      reputation,
      followersCount: resolvedFollowersCount,
      followingCount: resolvedFollowingCount,
    });

    const clampInt = (n: number | undefined, max: number) =>
      typeof n === 'number' && Number.isFinite(n)
        ? Math.min(max, Math.max(0, Math.round(n)))
        : 0;

    const isUpdate = existingSnap.exists();
    const isPrivateAccount = accountPrivacy === 'private';
    const cleanDisplayName =
      sanitizePublicAuthorName(projected.displayName, `@${cleanSlug}`).trim().slice(0, 80) ||
      `@${cleanSlug}`.slice(0, 80);
    const cleanDisplayNameLower = cleanDisplayName.toLowerCase().slice(0, 80) || cleanSlug;
    const searchPrefixes = buildMemberSearchPrefixes(
      cleanSlug,
      cleanDisplayName,
      isPrivateAccount ? null : projected.githubUsername
    );

    // Derive reputationPoints and membershipLevel together so rules thresholds ALWAYS match
    const clampedReputationPoints = clampInt(projected.reputationPoints, 1880);
    const syncedMembershipLevel = getLevelForPoints(clampedReputationPoints).level;

    // Build a 100% clean, complete PublicCuratorProfile document for atomic setDoc()
    // so stale/legacy fields can never linger and trigger permission-denied.
    const cleanPublicDoc: Record<string, unknown> = {
      slug: cleanSlug,
      ownerUid: user.uid,
      displayName: cleanDisplayName,
      handleLower: cleanSlug,
      displayNameLower: cleanDisplayNameLower,
      searchPrefixes,
      accountPrivacy,
      isDiscoverable: true,
      preferredStack: isPrivateAccount ? [] : sanitizePreferredStack(projected.preferredStack),
      membershipLevel: syncedMembershipLevel,
      directoryListed: Boolean(projected.directoryListed),
      showStatistics: Boolean(projected.showStatistics),
      showFollowLists: Boolean(projected.showFollowLists),
      followersCount: clampInt(resolvedFollowersCount, 1_000_000),
      followingCount: clampInt(resolvedFollowingCount, 100_000),
      createdAt:
        isUpdate && existingSnap.data().createdAt instanceof Timestamp
          ? existingSnap.data().createdAt
          : serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    const rawAvatar = (projected.avatarUrl ?? '').trim();
    if (rawAvatar && validateProfileImageValue(rawAvatar).valid) {
      cleanPublicDoc.avatarUrl = rawAvatar;
    }

    const setIfNonEmpty = (key: string, val: string | undefined | null) => {
      if (typeof val === 'string' && val.length > 0) {
        cleanPublicDoc[key] = val;
      }
    };

    setIfNonEmpty('headline', projected.headline?.trim().slice(0, 120));
    setIfNonEmpty('bio', projected.bio ? sanitizeProfileBio(projected.bio) : undefined);
    setIfNonEmpty('role', projected.role ? sanitizeProfileRole(projected.role) : undefined);
    setIfNonEmpty('memberSince', projected.memberSince?.trim().slice(0, 40));

    // Numeric statistics are ONLY persisted when showStatistics == true (database privacy invariant)
    if (projected.showStatistics) {
      cleanPublicDoc.reputationPoints = clampedReputationPoints;
      cleanPublicDoc.savedReposCount = clampInt(projected.savedReposCount, 100_000);
      cleanPublicDoc.collectionsCount = clampInt(projected.collectionsCount, 1_000);
      cleanPublicDoc.reviewsCount = clampInt(projected.reviewsCount, 10_000);
      cleanPublicDoc.upvotesCount = clampInt(projected.upvotesCount, 100_000);
    }

    const safeGithub = sanitizeGitHubUsername(projected.githubUsername);
    const safeLocation = projected.location ? sanitizeProfileLocation(projected.location) : undefined;
    const safeWebsite = projected.websiteUrl
      ? sanitizeHttpsWebsiteUrl(projected.websiteUrl)
      : undefined;
    const safeSocialJson = projected.socialLinks
      ? JSON.stringify(projected.socialLinks).slice(0, 1500)
      : undefined;
    const achJson =
      projected.achievements.length > 0 ? JSON.stringify(projected.achievements) : undefined;
    const safeAchJson = achJson && achJson.length <= 4000 ? achJson : undefined;
    const colsJson =
      projected.publicCollections.length > 0
        ? JSON.stringify(projected.publicCollections)
        : undefined;
    const safeColsJson = colsJson && colsJson.length <= 20000 ? colsJson : undefined;
    const revsJson =
      projected.publicReviews.length > 0 ? JSON.stringify(projected.publicReviews) : undefined;
    const safeRevsJson = revsJson && revsJson.length <= 24000 ? revsJson : undefined;
    const actJson =
      projected.publicActivity.length > 0 ? JSON.stringify(projected.publicActivity) : undefined;
    const safeActJson = actJson && actJson.length <= 12000 ? actJson : undefined;

    // Pick up to 12 valid showcase items deduplicated by Firestore document ID
    const validShowcase: PublicCuratorShowcaseRepo[] = [];
    const seenDocIds = new Set<string>();
    for (const item of projected.showcase) {
      const safeOwner = clampString(item.owner, 100);
      const safeRepo = clampString(item.repo, 100);
      if (!SLUG_SEGMENT_REGEX.test(safeOwner) || !SLUG_SEGMENT_REGEX.test(safeRepo)) continue;
      const docKey = toLibraryDocId(safeOwner, safeRepo);
      if (seenDocIds.has(docKey)) continue;
      seenDocIds.add(docKey);
      validShowcase.push(item);
      if (validShowcase.length >= 12) break;
    }

    if (!isPrivateAccount) {
      setIfNonEmpty('githubUsername', safeGithub);
      setIfNonEmpty('location', safeLocation);
      setIfNonEmpty('websiteUrl', safeWebsite);
      setIfNonEmpty('socialLinksJson', safeSocialJson);
      setIfNonEmpty('achievementsJson', safeAchJson);
      setIfNonEmpty('publicCollectionsJson', safeColsJson);
      setIfNonEmpty('publicReviewsJson', safeRevsJson);
      setIfNonEmpty('publicActivityJson', safeActJson);
    }

    // Prepare private bundle payload if private account
    let privateBundlePayload: Record<string, unknown> | null = null;
    if (isPrivateAccount) {
      const bundlePayload: Record<string, unknown> = {
        slug: cleanSlug,
        ownerUid: user.uid,
        preferredStack: sanitizePreferredStack(projected.preferredStack),
        updatedAt: serverTimestamp(),
      };
      if (safeGithub) bundlePayload.githubUsername = safeGithub;
      if (safeLocation) bundlePayload.location = safeLocation;
      if (safeWebsite) bundlePayload.websiteUrl = safeWebsite;
      if (safeSocialJson) bundlePayload.socialLinksJson = safeSocialJson;
      if (safeAchJson) bundlePayload.achievementsJson = safeAchJson;
      if (safeColsJson) bundlePayload.publicCollectionsJson = safeColsJson;
      if (safeRevsJson) bundlePayload.publicReviewsJson = safeRevsJson;
      if (safeActJson) bundlePayload.publicActivityJson = safeActJson;
      if (validShowcase.length > 0) {
        const showcaseJson = JSON.stringify(validShowcase);
        if (showcaseJson.length <= 32000) {
          bundlePayload.showcaseJson = showcaseJson;
        }
      }
      privateBundlePayload = bundlePayload;
    }

    let activePath = profilePath;
    let activeOp = isUpdate ? OperationType.UPDATE : OperationType.CREATE;
    let createdNewClaim = false;

    try {
      // Step 1: Claim /usernames/{cleanSlug} if not already claimed by this user
      if (!existingClaimSnap.exists()) {
        activePath = `usernames/${cleanSlug}`;
        activeOp = OperationType.CREATE;
        await withFreshTokenRetry(user, () =>
          setDoc(claimRef, {
            handle: cleanSlug,
            ownerUid: user.uid,
            claimedAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          })
        );
        createdNewClaim = true;
      }

      // Step 2: Write clean full document to /publicProfiles/{cleanSlug}
      activePath = profilePath;
      activeOp = isUpdate ? OperationType.UPDATE : OperationType.CREATE;
      await withFreshTokenRetry(user, () => setDoc(profileRef, cleanPublicDoc));

      // Step 3: Upsert private bundle when accountPrivacy == 'private'
      if (privateBundlePayload) {
        activePath = `publicProfiles/${cleanSlug}/privateContent/bundle`;
        activeOp = OperationType.WRITE;
        const bundleData = privateBundlePayload;
        await withFreshTokenRetry(user, () => setDoc(privateBundleRef, bundleData));
      }

      // Step 4: Sync /users/{uid} pointer, privacy & rename cooldown timestamp via clean full setDoc
      if (!options.skipUserDocSync) {
        activePath = `users/${user.uid}`;
        activeOp = OperationType.UPDATE;
        await updateUserDeveloperProfile(user, {
          publicProfileEnabled: true,
          publicProfileSlug: cleanSlug,
          accountPrivacy,
          privacy: effectivePrivacy,
        });
      }

      // Step 5: Sync showcase subcollection in small chunks (max 5 items per batch)
      activePath = `publicProfiles/${cleanSlug}/showcase`;
      activeOp = OperationType.WRITE;
      const oldShowcaseSnap = await getDocs(
        query(collection(db, 'publicProfiles', cleanSlug, 'showcase'), where('slug', '==', cleanSlug))
      );
      const nextShowcaseIds = new Set<string>(
        isPrivateAccount
          ? []
          : validShowcase.map((item) =>
              toLibraryDocId(clampString(item.owner, 100), clampString(item.repo, 100))
            )
      );
      const staleShowcaseDocs = oldShowcaseSnap.docs.filter(
        (docSnap) => !nextShowcaseIds.has(docSnap.id)
      );
      for (let i = 0; i < staleShowcaseDocs.length; i += 10) {
        const chunk = staleShowcaseDocs.slice(i, i + 10);
        await commitWriteBatchWithRetry(user, (clearBatch) => {
          for (const docSnap of chunk) {
            clearBatch.delete(docSnap.ref);
          }
        });
      }

      if (!isPrivateAccount && validShowcase.length > 0) {
        const SHOWCASE_CHUNK_SIZE = 5;
        for (let i = 0; i < validShowcase.length; i += SHOWCASE_CHUNK_SIZE) {
          const chunk = validShowcase.slice(i, i + SHOWCASE_CHUNK_SIZE);
          await commitWriteBatchWithRetry(user, (showcaseBatch) => {
            for (const item of chunk) {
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
              showcaseBatch.set(itemRef, itemPayload);
            }
          });
        }
      }
    } catch (stepError) {
      // Roll back newly created username claim only if Step 2 (public profile write) failed
      if (createdNewClaim && activePath === profilePath) {
        try {
          await deleteDoc(claimRef);
        } catch {
          // Ignore rollback failure
        }
      }
      handleFirestoreError(stepError, activeOp, activePath);
    }

    // Best-effort cleanup of stale private bundle when switching back to public
    if (!isPrivateAccount) {
      try {
        await deleteDoc(privateBundleRef);
      } catch {
        // Ignore if bundle did not exist
      }
    }

    // If user renamed their handle, release the old profile & username claim cleanly
    const slugToCleanup = serverExistingSlug || oldSlug;
    if (slugToCleanup && slugToCleanup !== cleanSlug && isValidCuratorSlug(slugToCleanup)) {
      try {
        const prevSnap = await getDocs(
          query(
            collection(db, 'publicProfiles', slugToCleanup, 'showcase'),
            where('slug', '==', slugToCleanup)
          )
        );
        const cleanupBatch = writeBatch(db);
        for (const docSnap of prevSnap.docs) {
          cleanupBatch.delete(docSnap.ref);
        }
        cleanupBatch.delete(doc(db, 'publicProfiles', slugToCleanup));
        const oldClaimSnap = await getDoc(doc(db, 'usernames', slugToCleanup));
        if (oldClaimSnap.exists() && String(oldClaimSnap.data().ownerUid ?? '') === user.uid) {
          cleanupBatch.delete(doc(db, 'usernames', slugToCleanup));
        }
        await cleanupBatch.commit();
        try {
          await deleteDoc(doc(db, 'publicProfiles', slugToCleanup, 'privateContent', 'bundle'));
        } catch {
          // Ignore if no private bundle existed
        }
      } catch {
        // Non-fatal cleanup error after primary publish succeeded
      }
    }

    invalidateMemberSearchCache();
    return {
      slug: cleanSlug,
      renamed: serverRenaming,
      usernameChangedAt: serverRenaming
        ? new Date().toISOString()
        : options.profile.usernameChangedAt ?? null,
    };
  } catch (error) {
    if (
      error instanceof Error &&
      (error.message.includes('already taken') ||
        error.message.includes('change your @username again') ||
        (error.message.startsWith('{') && error.message.includes('"operationType"')))
    ) {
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
  slug: string | null | undefined,
  privacy?: ProfilePrivacySettings
): Promise<void> {
  if (!VALID_ID_REGEX.test(user.uid)) return;
  const cleanSlug = slug?.trim().toLowerCase().replace(/^@+/, '');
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
    const userUpdate: Record<string, unknown> = {
      publicProfileEnabled: false,
      updatedAt: serverTimestamp(),
    };
    if (privacy) {
      userUpdate.privacyJson = JSON.stringify({ ...privacy, publicProfile: false }).slice(0, 4000);
    }
    batch.update(doc(db, 'users', user.uid), userUpdate);
    await batch.commit();

    if (cleanSlug && isValidCuratorSlug(cleanSlug)) {
      try {
        await deleteDoc(doc(db, 'publicProfiles', cleanSlug, 'privateContent', 'bundle'));
      } catch {
        // Ignore if not present
      }
    }
    invalidateMemberSearchCache();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

function parseJsonSafe<T>(raw: unknown, fallback: T): T {
  if (typeof raw !== 'string' || !raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function decodePublicProfileDoc(
  slug: string,
  d: Record<string, unknown>,
  showcase: PublicCuratorShowcaseRepo[],
  options?: { privateContentLocked?: boolean }
): PublicCuratorProfileData {
  const updatedTs = d.updatedAt instanceof Timestamp ? d.updatedAt.toDate() : null;
  const createdTs = d.createdAt instanceof Timestamp ? d.createdAt.toDate() : null;
  const rawLevel = typeof d.membershipLevel === 'string' ? d.membershipLevel : 'Explorer';
  const membershipLevel: MembershipLevel = [
    'Explorer',
    'Contributor',
    'Curator',
    'Expert',
    'Legend',
  ].includes(rawLevel)
    ? (rawLevel as MembershipLevel)
    : 'Explorer';

  const accountPrivacy: AccountPrivacyMode = d.accountPrivacy === 'private' ? 'private' : 'public';
  const socialLinks = sanitizeExternalLinks(
    parseJsonSafe<ProfileSocialLinks | null>(d.socialLinksJson, null)
  );
  const achievements = parseJsonSafe<AchievementBadge[]>(d.achievementsJson, []);
  const publicCollections = parseJsonSafe<PublicCollectionSummary[]>(d.publicCollectionsJson, []);
  const publicReviews = parseJsonSafe<PublicReviewSummary[]>(d.publicReviewsJson, []);
  const publicActivity = parseJsonSafe<PublicActivitySummary[]>(d.publicActivityJson, []);

  return {
    slug,
    ownerUid: String(d.ownerUid ?? ''),
    displayName: String(d.displayName ?? `@${slug}`),
    githubUsername:
      typeof d.githubUsername === 'string' && d.githubUsername ? d.githubUsername : undefined,
    avatarUrl: typeof d.avatarUrl === 'string' && d.avatarUrl ? d.avatarUrl : undefined,
    headline: typeof d.headline === 'string' && d.headline ? d.headline : undefined,
    bio: typeof d.bio === 'string' && d.bio ? d.bio : undefined,
    role: typeof d.role === 'string' && d.role ? d.role : undefined,
    location: typeof d.location === 'string' && d.location ? d.location : undefined,
    websiteUrl: typeof d.websiteUrl === 'string' && d.websiteUrl ? d.websiteUrl : undefined,
    socialLinks,
    preferredStack: Array.isArray(d.preferredStack)
      ? d.preferredStack.filter((t): t is string => typeof t === 'string')
      : [],
    memberSince:
      typeof d.memberSince === 'string' && d.memberSince
        ? d.memberSince
        : createdTs
          ? createdTs.toISOString()
          : undefined,
    isVerified: Boolean(d.isVerified),
    verificationLabel:
      typeof d.verificationLabel === 'string' && d.verificationLabel
        ? d.verificationLabel
        : undefined,
    membershipLevel,
    reputationPoints:
      d.showStatistics !== false && typeof d.reputationPoints === 'number'
        ? d.reputationPoints
        : undefined,
    savedReposCount:
      d.showStatistics !== false && typeof d.savedReposCount === 'number'
        ? d.savedReposCount
        : undefined,
    collectionsCount:
      d.showStatistics !== false && typeof d.collectionsCount === 'number'
        ? d.collectionsCount
        : undefined,
    reviewsCount:
      d.showStatistics !== false && typeof d.reviewsCount === 'number'
        ? d.reviewsCount
        : undefined,
    upvotesCount:
      d.showStatistics !== false && typeof d.upvotesCount === 'number'
        ? d.upvotesCount
        : undefined,
    followersCount: typeof d.followersCount === 'number' ? Math.max(0, d.followersCount) : 0,
    followingCount: typeof d.followingCount === 'number' ? Math.max(0, d.followingCount) : 0,
    directoryListed: Boolean(d.directoryListed),
    isDiscoverable: d.isDiscoverable !== false,
    accountPrivacy,
    privateContentLocked: options?.privateContentLocked ?? false,
    showStatistics: d.showStatistics !== false,
    showFollowLists: d.showFollowLists !== false,
    updatedAt: updatedTs ? updatedTs.toISOString() : new Date().toISOString(),
    showcase,
    publicCollections: Array.isArray(publicCollections) ? publicCollections : [],
    publicReviews: Array.isArray(publicReviews) ? publicReviews : [],
    publicActivity: Array.isArray(publicActivity) ? publicActivity : [],
    achievements: Array.isArray(achievements) ? achievements : [],
  };
}

/**
 * Loads a GitiHub member profile by username/slug.
 * For Private Accounts, attempts to unlock follower-gated /privateContent/bundle
 * (enforced by Firestore rules for owner or approved followers only).
 */
export async function fetchPublicCuratorProfile(
  slug: string,
  viewerUid?: string | null
): Promise<PublicCuratorProfileData | null> {
  const cleanSlug = slug.trim().toLowerCase().replace(/^@+/, '');
  if (!isValidCuratorSlug(cleanSlug)) return null;
  const path = `publicProfiles/${cleanSlug}`;
  try {
    const rootSnap = await getDoc(doc(db, 'publicProfiles', cleanSlug));
    if (!rootSnap.exists()) return null;

    const d = rootSnap.data() as Record<string, unknown>;
    const isPrivateAccount = d.accountPrivacy === 'private';

    if (isPrivateAccount) {
      if (viewerUid) {
        try {
          const bundleSnap = await getDoc(
            doc(db, 'publicProfiles', cleanSlug, 'privateContent', 'bundle')
          );
          if (bundleSnap.exists()) {
            const b = bundleSnap.data() as Record<string, unknown>;
            const merged: Record<string, unknown> = {
              ...d,
              githubUsername: b.githubUsername ?? d.githubUsername,
              location: b.location ?? d.location,
              websiteUrl: b.websiteUrl ?? d.websiteUrl,
              socialLinksJson: b.socialLinksJson ?? d.socialLinksJson,
              preferredStack: Array.isArray(b.preferredStack) ? b.preferredStack : d.preferredStack,
              publicCollectionsJson: b.publicCollectionsJson ?? d.publicCollectionsJson,
              publicReviewsJson: b.publicReviewsJson ?? d.publicReviewsJson,
              publicActivityJson: b.publicActivityJson ?? d.publicActivityJson,
              achievementsJson: b.achievementsJson ?? d.achievementsJson,
            };
            const showcase = parseJsonSafe<PublicCuratorShowcaseRepo[]>(b.showcaseJson, []);
            return decodePublicProfileDoc(cleanSlug, merged, showcase, {
              privateContentLocked: false,
            });
          }
        } catch {
          // Permission denied for non-followers: fall through to locked header-only view
        }
      }
      return decodePublicProfileDoc(cleanSlug, d, [], { privateContentLocked: true });
    }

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

    return decodePublicProfileDoc(cleanSlug, d, showcase, { privateContentLocked: false });
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

/**
 * Fetches directory-listed & discoverable public members for /members discovery & Who to Follow.
 */
export async function fetchDirectoryMembers(maxCount = 48): Promise<PublicCuratorProfileData[]> {
  const path = 'publicProfiles (directoryListed / isDiscoverable)';
  try {
    const capped = Math.min(100, Math.max(1, maxCount));
    const [listedSnap, discoverableSnap] = await Promise.all([
      getDocs(query(collection(db, 'publicProfiles'), where('directoryListed', '==', true), limit(capped))),
      getDocs(query(collection(db, 'publicProfiles'), where('isDiscoverable', '==', true), limit(capped))),
    ]);

    const bySlug = new Map<string, PublicCuratorProfileData>();
    for (const docSnap of [...listedSnap.docs, ...discoverableSnap.docs]) {
      if (!bySlug.has(docSnap.id)) {
        bySlug.set(
          docSnap.id,
          decodePublicProfileDoc(docSnap.id, docSnap.data() as Record<string, unknown>, [])
        );
      }
    }

    const profiles = Array.from(bySlug.values());
    profiles.sort(
      (a, b) =>
        (b.followersCount ?? 0) - (a.followersCount ?? 0) ||
        (b.reputationPoints ?? 0) - (a.reputationPoints ?? 0) ||
        Date.parse(b.updatedAt) - Date.parse(a.updatedAt)
    );
    memberSearchCache = { fetchedAt: Date.now(), members: profiles };
    return profiles.slice(0, capped);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

/**
 * Fast Instagram/X-style search across GitiHub users (by exact @handle, prefix, displayName, role, or stack).
 * Never requires composite Firestore indexes; uses exact doc lookup + cached discoverable pool.
 */
export async function searchGitiHubMembers(
  rawQuery: string,
  maxResults = 8
): Promise<PublicCuratorProfileData[]> {
  const trimmed = rawQuery.trim().toLowerCase().replace(/^@+/, '');

  try {
    let pool: PublicCuratorProfileData[];
    const cacheValid = memberSearchCache && Date.now() - memberSearchCache.fetchedAt < 30_000;
    if (cacheValid && memberSearchCache) {
      pool = memberSearchCache.members;
    } else {
      pool = await fetchDirectoryMembers(80);
    }

    const bySlug = new Map<string, PublicCuratorProfileData>();
    for (const member of pool) {
      bySlug.set(member.slug, member);
    }

    // Direct exact @handle lookup (finds handles even if not in the top-80 pool)
    if (trimmed && isValidCuratorSlug(trimmed) && !bySlug.has(trimmed)) {
      try {
        const exactSnap = await getDoc(doc(db, 'publicProfiles', trimmed));
        if (exactSnap.exists()) {
          const decoded = decodePublicProfileDoc(
            trimmed,
            exactSnap.data() as Record<string, unknown>,
            []
          );
          bySlug.set(trimmed, decoded);
        }
      } catch {
        // Ignore exact lookup error
      }
    }

    const all = Array.from(bySlug.values());
    if (!trimmed) {
      return all.slice(0, maxResults);
    }

    const scored = all
      .map((member) => {
        const slug = member.slug.toLowerCase();
        const name = member.displayName.toLowerCase();
        const gh = (member.githubUsername ?? '').toLowerCase();
        const role = (member.role ?? '').toLowerCase();
        const headline = (member.headline ?? '').toLowerCase();
        const bio = (member.bio ?? '').toLowerCase();
        const stack = member.preferredStack.join(' ').toLowerCase();

        let score = 0;
        if (slug === trimmed) score += 200;
        else if (slug.startsWith(trimmed)) score += 130;
        else if (slug.includes(trimmed)) score += 75;

        if (name === trimmed) score += 160;
        else if (name.startsWith(trimmed)) score += 110;
        else if (name.split(/\s+/).some((w) => w.startsWith(trimmed))) score += 85;
        else if (name.includes(trimmed)) score += 55;

        if (gh && gh.startsWith(trimmed)) score += 50;
        if (role.includes(trimmed) || headline.includes(trimmed)) score += 30;
        if (bio.includes(trimmed) || stack.includes(trimmed)) score += 20;

        if (score > 0) {
          score += Math.min(25, Math.floor((member.followersCount ?? 0) / 2));
          if (member.isVerified) score += 12;
        }
        return { member, score };
      })
      .filter((entry) => entry.score > 0)
      .sort((a, b) => b.score - a.score || (b.member.followersCount ?? 0) - (a.member.followersCount ?? 0));

    return scored.slice(0, maxResults).map((entry) => entry.member);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'publicProfiles (search)');
  }
}

function decodeFollowDoc(docSnap: {
  id: string;
  data: () => Record<string, unknown>;
}): MemberFollowRecord {
  const d = docSnap.data();
  const createdTs = d.createdAt instanceof Timestamp ? d.createdAt.toDate() : null;
  return {
    id: String(d.id ?? docSnap.id),
    followerUid: String(d.followerUid ?? ''),
    followerUsername: typeof d.followerUsername === 'string' ? d.followerUsername : undefined,
    followerDisplayName:
      typeof d.followerDisplayName === 'string' ? d.followerDisplayName : undefined,
    followerAvatarUrl:
      typeof d.followerAvatarUrl === 'string' ? d.followerAvatarUrl : undefined,
    targetUid: String(d.targetUid ?? ''),
    targetUsername: String(d.targetUsername ?? ''),
    targetDisplayName: String(d.targetDisplayName ?? ''),
    targetAvatarUrl: typeof d.targetAvatarUrl === 'string' ? d.targetAvatarUrl : undefined,
    targetAccountPrivacy: d.targetAccountPrivacy === 'private' ? 'private' : 'public',
    createdAt: createdTs ? createdTs.toISOString() : new Date().toISOString(),
  };
}

function decodeFollowRequestDoc(docSnap: {
  id: string;
  data: () => Record<string, unknown>;
}): FollowRequestRecord {
  const d = docSnap.data();
  const createdTs = d.createdAt instanceof Timestamp ? d.createdAt.toDate() : null;
  return {
    id: String(d.id ?? docSnap.id),
    requesterUid: String(d.requesterUid ?? ''),
    requesterUsername: typeof d.requesterUsername === 'string' ? d.requesterUsername : undefined,
    requesterDisplayName: String(d.requesterDisplayName ?? 'Member'),
    requesterAvatarUrl:
      typeof d.requesterAvatarUrl === 'string' ? d.requesterAvatarUrl : undefined,
    targetUid: String(d.targetUid ?? ''),
    targetUsername: String(d.targetUsername ?? ''),
    targetDisplayName: String(d.targetDisplayName ?? ''),
    targetAvatarUrl: typeof d.targetAvatarUrl === 'string' ? d.targetAvatarUrl : undefined,
    createdAt: createdTs ? createdTs.toISOString() : new Date().toISOString(),
  };
}

/**
 * Subscribes to the signed-in member's outgoing follows and incoming followers.
 */
export function subscribeUserFollows(
  user: User,
  onChange: (data: { following: MemberFollowRecord[]; followers: MemberFollowRecord[] }) => void
): Unsubscribe {
  let following: MemberFollowRecord[] = [];
  let followers: MemberFollowRecord[] = [];
  const emit = () => onChange({ following, followers });

  const unsubFollowing = onSnapshot(
    query(collection(db, 'memberFollows'), where('followerUid', '==', user.uid)),
    (snap) => {
      following = snap.docs
        .map(decodeFollowDoc)
        .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
      emit();
    },
    () => {}
  );

  const unsubFollowers = onSnapshot(
    query(collection(db, 'memberFollows'), where('targetUid', '==', user.uid)),
    (snap) => {
      followers = snap.docs
        .map(decodeFollowDoc)
        .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
      emit();
    },
    () => {}
  );

  return () => {
    unsubFollowing();
    unsubFollowers();
  };
}

/**
 * Subscribes to incoming and outgoing follow requests for Private Accounts.
 */
export function subscribeUserFollowRequests(
  user: User,
  onChange: (data: { incoming: FollowRequestRecord[]; outgoing: FollowRequestRecord[] }) => void
): Unsubscribe {
  let incoming: FollowRequestRecord[] = [];
  let outgoing: FollowRequestRecord[] = [];
  const emit = () => onChange({ incoming, outgoing });

  const unsubIncoming = onSnapshot(
    query(collection(db, 'followRequests'), where('targetUid', '==', user.uid)),
    (snap) => {
      incoming = snap.docs
        .map(decodeFollowRequestDoc)
        .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
      emit();
    },
    () => {}
  );

  const unsubOutgoing = onSnapshot(
    query(collection(db, 'followRequests'), where('requesterUid', '==', user.uid)),
    (snap) => {
      outgoing = snap.docs
        .map(decodeFollowRequestDoc)
        .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
      emit();
    },
    () => {}
  );

  return () => {
    unsubIncoming();
    unsubOutgoing();
  };
}

/**
 * Fetches Followers or Following list for a GitiHub profile modal (and mutual connection hints).
 * Uses equality-only queries that satisfy Pillar 8 Firestore security rules without composite indexes.
 */
export async function fetchProfileFollowList(
  targetUid: string,
  kind: 'followers' | 'following',
  options?: { isOwner?: boolean; targetAccountPrivacy?: AccountPrivacyMode }
): Promise<MemberFollowRecord[]> {
  if (!VALID_ID_REGEX.test(targetUid)) return [];
  const isOwner = Boolean(options?.isOwner);
  const path = `memberFollows (${kind}:${targetUid})`;
  try {
    let q;
    if (kind === 'followers') {
      if (isOwner) {
        q = query(collection(db, 'memberFollows'), where('targetUid', '==', targetUid), limit(200));
      } else {
        if (options?.targetAccountPrivacy === 'private') {
          return [];
        }
        q = query(
          collection(db, 'memberFollows'),
          where('targetUid', '==', targetUid),
          where('targetAccountPrivacy', '==', 'public'),
          limit(200)
        );
      }
    } else {
      if (isOwner) {
        q = query(
          collection(db, 'memberFollows'),
          where('followerUid', '==', targetUid),
          limit(200)
        );
      } else {
        q = query(
          collection(db, 'memberFollows'),
          where('followerUid', '==', targetUid),
          where('targetAccountPrivacy', '==', 'public'),
          limit(200)
        );
      }
    }

    const snap = await getDocs(q);
    return snap.docs
      .map(decodeFollowDoc)
      .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

/**
 * Follows or unfollows a GitiHub member with atomic live counter sync on /publicProfiles/{slug}.
 * If the target is a Private Account and not yet followed, creates a Follow Request instead!
 */
export async function toggleMemberFollow(
  user: User,
  target: {
    targetUid: string;
    targetUsername: string;
    targetDisplayName: string;
    targetAvatarUrl?: string | null;
    targetAccountPrivacy?: AccountPrivacyMode;
    followerUsername?: string | null;
    followerDisplayName: string;
    followerAvatarUrl?: string | null;
  },
  currentlyFollowing: boolean
): Promise<'following' | 'requested' | 'unfollowed'> {
  if (!VALID_ID_REGEX.test(user.uid) || !VALID_ID_REGEX.test(target.targetUid)) {
    throw new Error('Invalid member identifier.');
  }
  if (user.uid === target.targetUid) {
    throw new Error('You cannot follow your own profile.');
  }

  const targetSlug = target.targetUsername.trim().toLowerCase().replace(/^@+/, '');
  if (!isValidCuratorSlug(targetSlug)) {
    throw new Error('Only GitiHub members with a valid profile handle can be followed.');
  }
  const safeFollowerSlug = target.followerUsername?.trim().toLowerCase().replace(/^@+/, '') || null;
  const followId = `${user.uid}__${target.targetUid}`;
  const followRef = doc(db, 'memberFollows', followId);
  const path = `memberFollows/${followId}`;

  try {
    const [targetProfileSnap, myProfileSnap] = await Promise.all([
      getDoc(doc(db, 'publicProfiles', targetSlug)),
      safeFollowerSlug && isValidCuratorSlug(safeFollowerSlug)
        ? getDoc(doc(db, 'publicProfiles', safeFollowerSlug))
        : Promise.resolve(null),
    ]);

    const resolvedPrivacy: AccountPrivacyMode =
      targetProfileSnap.exists() && targetProfileSnap.data().accountPrivacy === 'private'
        ? 'private'
        : target.targetAccountPrivacy === 'private'
          ? 'private'
          : 'public';

    if (currentlyFollowing) {
      const batch = writeBatch(db);
      batch.delete(followRef);

      if (targetProfileSnap.exists()) {
        const currentFollowers =
          typeof targetProfileSnap.data().followersCount === 'number'
            ? Math.max(0, Math.round(targetProfileSnap.data().followersCount as number))
            : 0;
        if (currentFollowers > 0) {
          batch.update(targetProfileSnap.ref, { followersCount: currentFollowers - 1 });
        }
      }
      if (myProfileSnap && myProfileSnap.exists() && myProfileSnap.data().ownerUid === user.uid) {
        const currentFollowing =
          typeof myProfileSnap.data().followingCount === 'number'
            ? Math.max(0, Math.round(myProfileSnap.data().followingCount as number))
            : 0;
        if (currentFollowing > 0) {
          batch.update(myProfileSnap.ref, {
            followingCount: currentFollowing - 1,
            updatedAt: serverTimestamp(),
          });
        }
      }

      await batch.commit();
      invalidateMemberSearchCache();
      return 'unfollowed';
    }

    // Private Account -> Send Follow Request instead of direct follow
    if (resolvedPrivacy === 'private') {
      await sendFollowRequest(user, {
        targetUid: target.targetUid,
        targetUsername: targetSlug,
        targetDisplayName: target.targetDisplayName,
        targetAvatarUrl: target.targetAvatarUrl,
        requesterUsername: safeFollowerSlug,
        requesterDisplayName: target.followerDisplayName,
        requesterAvatarUrl: target.followerAvatarUrl,
      });
      return 'requested';
    }

    // Public Account -> Direct follow + atomic counter increments
    const payload: Record<string, unknown> = {
      id: followId,
      followerUid: user.uid,
      followerDisplayName: clampString(target.followerDisplayName, 80, 'Community Member'),
      targetUid: target.targetUid,
      targetUsername: targetSlug,
      targetDisplayName: clampString(target.targetDisplayName, 80, `@${targetSlug}`),
      targetAccountPrivacy: 'public',
      createdAt: serverTimestamp(),
    };
    if (safeFollowerSlug && isValidCuratorSlug(safeFollowerSlug)) {
      payload.followerUsername = safeFollowerSlug;
    }
    const [compactFollowerAvatar, compactTargetAvatar] = await Promise.all([
      compactSocialAvatarUrl(target.followerAvatarUrl),
      compactSocialAvatarUrl(target.targetAvatarUrl),
    ]);
    if (compactFollowerAvatar) {
      payload.followerAvatarUrl = compactFollowerAvatar;
    }
    if (compactTargetAvatar) {
      payload.targetAvatarUrl = compactTargetAvatar;
    }

    const batch = writeBatch(db);
    batch.set(followRef, payload);

    if (targetProfileSnap.exists()) {
      const currentFollowers =
        typeof targetProfileSnap.data().followersCount === 'number'
          ? Math.max(0, Math.round(targetProfileSnap.data().followersCount as number))
          : 0;
      batch.update(targetProfileSnap.ref, { followersCount: currentFollowers + 1 });
    }
    if (myProfileSnap && myProfileSnap.exists() && myProfileSnap.data().ownerUid === user.uid) {
      const currentFollowing =
        typeof myProfileSnap.data().followingCount === 'number'
          ? Math.max(0, Math.round(myProfileSnap.data().followingCount as number))
          : 0;
      batch.update(myProfileSnap.ref, {
        followingCount: currentFollowing + 1,
        updatedAt: serverTimestamp(),
      });
    }

    await batch.commit();
    invalidateMemberSearchCache();

    // Best-effort notification to target member
    try {
      const notifId = `follow_${user.uid}_${Date.now()}`.slice(0, 120);
      const notifPayload: Record<string, unknown> = {
        id: notifId,
        recipientUid: target.targetUid,
        actorUid: user.uid,
        actorName: clampString(target.followerDisplayName, 80, 'Community Member'),
        kind: 'follow',
        title: 'New follower',
        message: `${clampString(target.followerDisplayName, 60, 'A member')} started following you on GitiHub.`,
        read: false,
        createdAt: serverTimestamp(),
      };
      if (safeFollowerSlug && isValidCuratorSlug(safeFollowerSlug)) {
        notifPayload.actorUsername = safeFollowerSlug;
        notifPayload.targetPath = `/@${safeFollowerSlug}`;
      }
      await setDoc(doc(db, 'users', target.targetUid, 'notifications', notifId), notifPayload);
    } catch {
      // Non-fatal
    }

    return 'following';
  } catch (error) {
    handleFirestoreError(error, currentlyFollowing ? OperationType.DELETE : OperationType.CREATE, path);
  }
}

/**
 * Sends a follow request to a Private Account at /followRequests/{requesterUid}__{targetUid}.
 */
export async function sendFollowRequest(
  user: User,
  target: {
    targetUid: string;
    targetUsername: string;
    targetDisplayName: string;
    targetAvatarUrl?: string | null;
    requesterUsername?: string | null;
    requesterDisplayName: string;
    requesterAvatarUrl?: string | null;
  }
): Promise<void> {
  if (!VALID_ID_REGEX.test(user.uid) || !VALID_ID_REGEX.test(target.targetUid)) {
    throw new Error('Invalid member identifier.');
  }
  if (user.uid === target.targetUid) {
    throw new Error('You cannot request to follow yourself.');
  }
  const targetSlug = target.targetUsername.trim().toLowerCase().replace(/^@+/, '');
  const reqId = `${user.uid}__${target.targetUid}`;
  const reqPath = `followRequests/${reqId}`;

  const payload: Record<string, unknown> = {
    id: reqId,
    requesterUid: user.uid,
    requesterDisplayName: clampString(target.requesterDisplayName, 80, 'Community Member'),
    targetUid: target.targetUid,
    targetUsername: targetSlug,
    targetDisplayName: clampString(target.targetDisplayName, 80, `@${targetSlug}`),
    createdAt: serverTimestamp(),
  };
  const safeReqSlug = target.requesterUsername?.trim().toLowerCase().replace(/^@+/, '');
  if (safeReqSlug && isValidCuratorSlug(safeReqSlug)) {
    payload.requesterUsername = safeReqSlug;
  }
  const [compactReqAvatar, compactTargetAvatar] = await Promise.all([
    compactSocialAvatarUrl(target.requesterAvatarUrl),
    compactSocialAvatarUrl(target.targetAvatarUrl),
  ]);
  if (compactReqAvatar) {
    payload.requesterAvatarUrl = compactReqAvatar;
  }
  if (compactTargetAvatar) {
    payload.targetAvatarUrl = compactTargetAvatar;
  }

  try {
    await setDoc(doc(db, 'followRequests', reqId), payload);

    // Best-effort follow request notification
    try {
      const notifId = `freq_${user.uid}_${Date.now()}`.slice(0, 120);
      const notifPayload: Record<string, unknown> = {
        id: notifId,
        recipientUid: target.targetUid,
        actorUid: user.uid,
        actorName: clampString(target.requesterDisplayName, 80, 'Community Member'),
        kind: 'follow_request',
        title: 'New follow request',
        message: `${clampString(target.requesterDisplayName, 60, 'A member')} requested to follow your private profile.`,
        targetPath: '/dashboard/notifications',
        read: false,
        createdAt: serverTimestamp(),
      };
      if (safeReqSlug && isValidCuratorSlug(safeReqSlug)) {
        notifPayload.actorUsername = safeReqSlug;
      }
      await setDoc(doc(db, 'users', target.targetUid, 'notifications', notifId), notifPayload);
    } catch {
      // Non-fatal
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, reqPath);
  }
}

/**
 * Cancels an outgoing follow request sent by the signed-in user.
 */
export async function cancelFollowRequest(user: User, targetUid: string): Promise<void> {
  if (!VALID_ID_REGEX.test(user.uid) || !VALID_ID_REGEX.test(targetUid)) return;
  const reqId = `${user.uid}__${targetUid}`;
  const reqPath = `followRequests/${reqId}`;
  try {
    await deleteDoc(doc(db, 'followRequests', reqId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, reqPath);
  }
}

/**
 * Approves an incoming follow request atomically:
 * deletes /followRequests/{reqId}, creates /memberFollows/{reqId}, updates both live counters,
 * and sends a follow_approved notification to the requester.
 */
export async function approveFollowRequest(
  user: User,
  request: FollowRequestRecord,
  myProfile: { slug?: string | null; displayName: string; avatarUrl?: string | null }
): Promise<void> {
  if (!VALID_ID_REGEX.test(user.uid) || !VALID_ID_REGEX.test(request.requesterUid)) {
    throw new Error('Invalid follow request identifier.');
  }
  const reqId = `${request.requesterUid}__${user.uid}`;
  const reqRef = doc(db, 'followRequests', reqId);
  const followRef = doc(db, 'memberFollows', reqId);
  const mySlug =
    myProfile.slug?.trim().toLowerCase().replace(/^@+/, '') ||
    request.targetUsername.trim().toLowerCase();
  const reqSlug = request.requesterUsername?.trim().toLowerCase().replace(/^@+/, '') || null;

  try {
    const [myProfileSnap, requesterProfileSnap] = await Promise.all([
      isValidCuratorSlug(mySlug) ? getDoc(doc(db, 'publicProfiles', mySlug)) : Promise.resolve(null),
      reqSlug && isValidCuratorSlug(reqSlug)
        ? getDoc(doc(db, 'publicProfiles', reqSlug))
        : Promise.resolve(null),
    ]);

    const followPayload: Record<string, unknown> = {
      id: reqId,
      followerUid: request.requesterUid,
      followerDisplayName: clampString(request.requesterDisplayName, 80, 'Community Member'),
      targetUid: user.uid,
      targetUsername: mySlug,
      targetDisplayName: clampString(myProfile.displayName, 80, `@${mySlug}`),
      targetAccountPrivacy: 'private',
      createdAt: serverTimestamp(),
    };
    if (reqSlug && isValidCuratorSlug(reqSlug)) {
      followPayload.followerUsername = reqSlug;
    }
    const [compactReqAvatar, compactMyAvatar] = await Promise.all([
      compactSocialAvatarUrl(request.requesterAvatarUrl),
      compactSocialAvatarUrl(myProfile.avatarUrl),
    ]);
    if (compactReqAvatar) {
      followPayload.followerAvatarUrl = compactReqAvatar;
    }
    if (compactMyAvatar) {
      followPayload.targetAvatarUrl = compactMyAvatar;
    }

    const batch = writeBatch(db);
    batch.delete(reqRef);
    batch.set(followRef, followPayload);

    if (myProfileSnap && myProfileSnap.exists() && myProfileSnap.data().ownerUid === user.uid) {
      const curFollowers =
        typeof myProfileSnap.data().followersCount === 'number'
          ? Math.max(0, Math.round(myProfileSnap.data().followersCount as number))
          : 0;
      batch.update(myProfileSnap.ref, {
        followersCount: curFollowers + 1,
        updatedAt: serverTimestamp(),
      });
    }
    if (
      requesterProfileSnap &&
      requesterProfileSnap.exists() &&
      requesterProfileSnap.data().ownerUid === request.requesterUid
    ) {
      const curFollowing =
        typeof requesterProfileSnap.data().followingCount === 'number'
          ? Math.max(0, Math.round(requesterProfileSnap.data().followingCount as number))
          : 0;
      // Tier 2B atomic followingCount increment (updatedAt untouched!)
      batch.update(requesterProfileSnap.ref, {
        followingCount: curFollowing + 1,
      });
    }

    await batch.commit();
    invalidateMemberSearchCache();

    // Best-effort approval notification
    try {
      const notifId = `fapp_${user.uid}_${Date.now()}`.slice(0, 120);
      const notifPayload: Record<string, unknown> = {
        id: notifId,
        recipientUid: request.requesterUid,
        actorUid: user.uid,
        actorName: clampString(myProfile.displayName, 80, `@${mySlug}`),
        actorUsername: mySlug,
        kind: 'follow_approved',
        title: 'Follow request approved',
        message: `@${mySlug} approved your follow request. You can now view their profile.`,
        targetPath: `/@${mySlug}`,
        read: false,
        createdAt: serverTimestamp(),
      };
      await setDoc(doc(db, 'users', request.requesterUid, 'notifications', notifId), notifPayload);
    } catch {
      // Non-fatal
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `followRequests/${reqId}`);
  }
}

/**
 * Declines and deletes an incoming follow request.
 */
export async function declineFollowRequest(user: User, requesterUid: string): Promise<void> {
  if (!VALID_ID_REGEX.test(user.uid) || !VALID_ID_REGEX.test(requesterUid)) return;
  const reqId = `${requesterUid}__${user.uid}`;
  try {
    await deleteDoc(doc(db, 'followRequests', reqId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `followRequests/${reqId}`);
  }
}

/**
 * Allows an account owner to remove a follower from their Followers list with live counter sync.
 */
export async function removeFollower(
  user: User,
  follower: MemberFollowRecord,
  mySlug?: string | null
): Promise<void> {
  if (!VALID_ID_REGEX.test(user.uid) || !VALID_ID_REGEX.test(follower.followerUid)) return;
  const followId = `${follower.followerUid}__${user.uid}`;
  const followRef = doc(db, 'memberFollows', followId);
  const cleanMySlug =
    mySlug?.trim().toLowerCase().replace(/^@+/, '') ||
    follower.targetUsername.trim().toLowerCase();
  const followerSlug = follower.followerUsername?.trim().toLowerCase().replace(/^@+/, '') || null;

  try {
    const [myProfileSnap, followerProfileSnap] = await Promise.all([
      isValidCuratorSlug(cleanMySlug)
        ? getDoc(doc(db, 'publicProfiles', cleanMySlug))
        : Promise.resolve(null),
      followerSlug && isValidCuratorSlug(followerSlug)
        ? getDoc(doc(db, 'publicProfiles', followerSlug))
        : Promise.resolve(null),
    ]);

    const batch = writeBatch(db);
    batch.delete(followRef);

    if (myProfileSnap && myProfileSnap.exists() && myProfileSnap.data().ownerUid === user.uid) {
      const curFollowers =
        typeof myProfileSnap.data().followersCount === 'number'
          ? Math.max(0, Math.round(myProfileSnap.data().followersCount as number))
          : 0;
      if (curFollowers > 0) {
        batch.update(myProfileSnap.ref, {
          followersCount: curFollowers - 1,
          updatedAt: serverTimestamp(),
        });
      }
    }
    if (
      followerProfileSnap &&
      followerProfileSnap.exists() &&
      followerProfileSnap.data().ownerUid === follower.followerUid
    ) {
      const curFollowing =
        typeof followerProfileSnap.data().followingCount === 'number'
          ? Math.max(0, Math.round(followerProfileSnap.data().followingCount as number))
          : 0;
      if (curFollowing > 0) {
        // Tier 2B atomic followingCount decrement
        batch.update(followerProfileSnap.ref, {
          followingCount: curFollowing - 1,
        });
      }
    }

    await batch.commit();
    invalidateMemberSearchCache();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `memberFollows/${followId}`);
  }
}

/**
 * Fetches helpful vote voter UIDs for a set of reviews on a repository.
 */
export async function fetchReviewHelpfulVotes(
  owner: string,
  repo: string,
  reviewAuthorUids: string[]
): Promise<Record<string, string[]>> {
  const repoKey = toRepoCommunityKey(owner, repo);
  if (!REPO_KEY_REGEX.test(repoKey) || reviewAuthorUids.length === 0) return {};

  const entries = await Promise.all(
    reviewAuthorUids.slice(0, 30).map(async (authorUid) => {
      if (!VALID_ID_REGEX.test(authorUid)) return [authorUid, []] as const;
      try {
        const snap = await getDocs(
          query(
            collection(db, 'repoReviews', repoKey, 'reviews', authorUid, 'helpfulVotes'),
            where('repoKey', '==', repoKey),
            where('authorUid', '==', authorUid)
          )
        );
        return [
          authorUid,
          snap.docs.map((d) => String(d.data().voterUid ?? d.id)),
        ] as const;
      } catch {
        return [authorUid, []] as const;
      }
    })
  );

  return Object.fromEntries(entries);
}

/**
 * Toggles a single per-user helpful vote on another member's repository review.
 */
export async function toggleReviewHelpfulVote(
  user: User,
  params: {
    owner: string;
    repo: string;
    authorUid: string;
    voterName: string;
    voterUsername?: string | null;
  },
  currentlyVoted: boolean
): Promise<boolean> {
  if (!VALID_ID_REGEX.test(user.uid) || !VALID_ID_REGEX.test(params.authorUid)) {
    throw new Error('Invalid user identifier.');
  }
  if (user.uid === params.authorUid) {
    throw new Error('You cannot mark your own review as helpful.');
  }
  const repoKey = toRepoCommunityKey(params.owner, params.repo);
  if (!REPO_KEY_REGEX.test(repoKey)) {
    throw new Error('Invalid repository identifier.');
  }
  const voteRef = doc(
    db,
    'repoReviews',
    repoKey,
    'reviews',
    params.authorUid,
    'helpfulVotes',
    user.uid
  );
  const path = `repoReviews/${repoKey}/reviews/${params.authorUid}/helpfulVotes/${user.uid}`;

  try {
    if (currentlyVoted) {
      await deleteDoc(voteRef);
      return false;
    }
    await setDoc(voteRef, {
      repoKey,
      authorUid: params.authorUid,
      voterUid: user.uid,
      createdAt: serverTimestamp(),
    });

    // Best-effort helpful review notification
    try {
      const notifId = `helpful_${repoKey}_${user.uid}`.slice(0, 120);
      const safeVoterSlug = params.voterUsername?.trim().toLowerCase();
      const notifPayload: Record<string, unknown> = {
        id: notifId,
        recipientUid: params.authorUid,
        actorUid: user.uid,
        actorName: clampString(params.voterName, 80, 'Community Member'),
        kind: 'helpful_review',
        title: 'Review marked helpful',
        message: `${clampString(params.voterName, 60, 'A member')} found your review of ${params.owner}/${params.repo} helpful.`,
        read: false,
        createdAt: serverTimestamp(),
      };
      if (safeVoterSlug && isValidCuratorSlug(safeVoterSlug)) {
        notifPayload.actorUsername = safeVoterSlug;
      }
      await setDoc(doc(db, 'users', params.authorUid, 'notifications', notifId), notifPayload);
    } catch {
      // Non-fatal
    }

    return true;
  } catch (error) {
    handleFirestoreError(error, currentlyVoted ? OperationType.DELETE : OperationType.CREATE, path);
  }
}

/**
 * Subscribes to private notifications at /users/{uid}/notifications.
 */
export function subscribeUserNotifications(
  user: User,
  onNotifications: (items: UserNotification[]) => void
): Unsubscribe {
  const q = query(
    collection(db, 'users', user.uid, 'notifications'),
    where('recipientUid', '==', user.uid)
  );
  return onSnapshot(
    q,
    (snap) => {
      const items: UserNotification[] = snap.docs
        .map((docSnap) => {
          const d = docSnap.data();
          const createdTs = d.createdAt instanceof Timestamp ? d.createdAt.toDate() : null;
          const kind =
            d.kind === 'follow' ||
            d.kind === 'follow_request' ||
            d.kind === 'follow_approved' ||
            d.kind === 'helpful_review' ||
            d.kind === 'achievement'
              ? d.kind
              : 'system';
          return {
            id: String(d.id ?? docSnap.id),
            recipientUid: String(d.recipientUid ?? user.uid),
            actorUid: typeof d.actorUid === 'string' ? d.actorUid : undefined,
            actorName: String(d.actorName ?? 'GitiHub'),
            actorUsername: typeof d.actorUsername === 'string' ? d.actorUsername : undefined,
            kind: kind as UserNotification['kind'],
            title: String(d.title ?? 'Notification'),
            message: String(d.message ?? ''),
            targetPath: typeof d.targetPath === 'string' ? d.targetPath : undefined,
            read: Boolean(d.read),
            createdAt: createdTs ? createdTs.toISOString() : new Date().toISOString(),
          };
        })
        .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
      onNotifications(items);
    },
    () => {}
  );
}

export async function markNotificationRead(user: User, notificationId: string): Promise<void> {
  if (!VALID_ID_REGEX.test(user.uid) || !VALID_ID_REGEX.test(notificationId)) return;
  const path = `users/${user.uid}/notifications/${notificationId}`;
  try {
    await updateDoc(doc(db, 'users', user.uid, 'notifications', notificationId), {
      read: true,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteNotification(user: User, notificationId: string): Promise<void> {
  if (!VALID_ID_REGEX.test(user.uid) || !VALID_ID_REGEX.test(notificationId)) return;
  const path = `users/${user.uid}/notifications/${notificationId}`;
  try {
    await deleteDoc(doc(db, 'users', user.uid, 'notifications', notificationId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

/**
 * Subscribes to owner-only blocked member list at /users/{uid}/blockedUsers.
 */
export function subscribeBlockedUsers(
  user: User,
  onBlocked: (items: BlockedUserRecord[]) => void
): Unsubscribe {
  const q = query(
    collection(db, 'users', user.uid, 'blockedUsers'),
    where('ownerUid', '==', user.uid)
  );
  return onSnapshot(
    q,
    (snap) => {
      const items: BlockedUserRecord[] = snap.docs
        .map((docSnap) => {
          const d = docSnap.data();
          const createdTs = d.createdAt instanceof Timestamp ? d.createdAt.toDate() : null;
          return {
            blockedUid: String(d.blockedUid ?? docSnap.id),
            blockedUsername:
              typeof d.blockedUsername === 'string' ? d.blockedUsername : undefined,
            blockedDisplayName:
              typeof d.blockedDisplayName === 'string' ? d.blockedDisplayName : undefined,
            reason: typeof d.reason === 'string' ? d.reason : undefined,
            createdAt: createdTs ? createdTs.toISOString() : new Date().toISOString(),
          };
        })
        .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
      onBlocked(items);
    },
    () => {}
  );
}

export async function blockMemberAccount(
  user: User,
  target: { blockedUid: string; blockedUsername?: string; blockedDisplayName?: string; reason?: string }
): Promise<void> {
  if (!VALID_ID_REGEX.test(user.uid) || !VALID_ID_REGEX.test(target.blockedUid)) {
    throw new Error('Invalid user identifier.');
  }
  if (user.uid === target.blockedUid) {
    throw new Error('You cannot block yourself.');
  }
  const path = `users/${user.uid}/blockedUsers/${target.blockedUid}`;
  const payload: Record<string, unknown> = {
    ownerUid: user.uid,
    blockedUid: target.blockedUid,
    createdAt: serverTimestamp(),
  };
  if (target.blockedUsername && isValidCuratorSlug(target.blockedUsername.trim().toLowerCase())) {
    payload.blockedUsername = target.blockedUsername.trim().toLowerCase();
  }
  if (target.blockedDisplayName) {
    payload.blockedDisplayName = clampString(target.blockedDisplayName, 80);
  }
  if (target.reason) {
    payload.reason = clampString(target.reason, 200);
  }
  try {
    await setDoc(doc(db, 'users', user.uid, 'blockedUsers', target.blockedUid), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function unblockMemberAccount(user: User, blockedUid: string): Promise<void> {
  if (!VALID_ID_REGEX.test(user.uid) || !VALID_ID_REGEX.test(blockedUid)) return;
  const path = `users/${user.uid}/blockedUsers/${blockedUid}`;
  try {
    await deleteDoc(doc(db, 'users', user.uid, 'blockedUsers', blockedUid));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

/**
 * Submits a write-only moderation report to /moderationReports/{reportId}.
 */
export async function submitModerationReport(
  user: User,
  input: ModerationReportInput
): Promise<void> {
  if (!VALID_ID_REGEX.test(user.uid)) {
    throw new Error('Sign in with a verified account to submit a report.');
  }
  const details = input.details.trim().slice(0, 500);
  if (details.length < 10) {
    throw new Error('Please provide at least 10 characters explaining the issue.');
  }
  const reportId = `rep_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
  const path = `moderationReports/${reportId}`;
  const payload: Record<string, unknown> = {
    id: reportId,
    reporterUid: user.uid,
    targetType: input.targetType,
    targetId: clampString(input.targetId, 200, 'unknown'),
    reason: input.reason,
    details,
    createdAt: serverTimestamp(),
  };
  if (input.targetOwnerUid && VALID_ID_REGEX.test(input.targetOwnerUid)) {
    payload.targetOwnerUid = input.targetOwnerUid;
  }
  try {
    await setDoc(doc(db, 'moderationReports', reportId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

/**
 * Permanently deletes the signed-in user's cloud profile, public projection,
 * library, collections, organizations, notifications, follows, blocked users, and root account doc.
 */
export async function deleteUserAccountData(
  user: User,
  publicSlug: string | null | undefined
): Promise<void> {
  if (!VALID_ID_REGEX.test(user.uid)) {
    throw new Error('Invalid user UID.');
  }
  const path = `users/${user.uid}`;
  try {
    // 1. Delete public profile, private bundle, username claim & showcase if present
    if (publicSlug && isValidCuratorSlug(publicSlug.trim().toLowerCase())) {
      const slug = publicSlug.trim().toLowerCase();
      const showcaseSnap = await getDocs(
        query(collection(db, 'publicProfiles', slug, 'showcase'), where('slug', '==', slug))
      );
      const pubBatch = writeBatch(db);
      for (const d of showcaseSnap.docs) pubBatch.delete(d.ref);
      pubBatch.delete(doc(db, 'publicProfiles', slug));
      const claimSnap = await getDoc(doc(db, 'usernames', slug));
      if (claimSnap.exists() && String(claimSnap.data().ownerUid ?? '') === user.uid) {
        pubBatch.delete(doc(db, 'usernames', slug));
      }
      await pubBatch.commit();
      try {
        await deleteDoc(doc(db, 'publicProfiles', slug, 'privateContent', 'bundle'));
      } catch {
        // Ignore if no private bundle existed
      }
    }

    // 2. Delete outgoing follows & follow requests
    const [followsSnap, outgoingReqSnap, incomingReqSnap] = await Promise.all([
      getDocs(query(collection(db, 'memberFollows'), where('followerUid', '==', user.uid))),
      getDocs(query(collection(db, 'followRequests'), where('requesterUid', '==', user.uid))),
      getDocs(query(collection(db, 'followRequests'), where('targetUid', '==', user.uid))),
    ]);
    const socialDocs = [...followsSnap.docs, ...outgoingReqSnap.docs, ...incomingReqSnap.docs];
    if (socialDocs.length > 0) {
      const followBatch = writeBatch(db);
      for (const d of socialDocs) followBatch.delete(d.ref);
      await followBatch.commit();
    }

    // 3. Delete private subcollections
    const subcollections = [
      { name: 'library', field: 'ownerUid' },
      { name: 'collections', field: 'ownerUid' },
      { name: 'organizations', field: 'ownerUid' },
      { name: 'communityActivity', field: 'ownerUid' },
      { name: 'notifications', field: 'recipientUid' },
      { name: 'blockedUsers', field: 'ownerUid' },
      { name: 'feedSubscriptions', field: 'ownerUid' },
    ] as const;

    for (const sub of subcollections) {
      const snap = await getDocs(
        query(collection(db, 'users', user.uid, sub.name), where(sub.field, '==', user.uid))
      );
      if (snap.docs.length > 0) {
        const CHUNK = 400;
        for (let i = 0; i < snap.docs.length; i += CHUNK) {
          const batch = writeBatch(db);
          for (const d of snap.docs.slice(i, i + CHUNK)) {
            batch.delete(d.ref);
          }
          await batch.commit();
        }
      }
    }

    // 4. Delete root /users/{uid} document
    await deleteDoc(doc(db, 'users', user.uid));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

const FEED_CATEGORY_SLUG_CLEAN = /^[a-z0-9-]{2,48}$/;

function sanitizeFeedSince(val: unknown): TrendingSince {
  if (val === 'weekly' || val === 'monthly') return val;
  return 'daily';
}

/**
 * Real-time subscription to /users/{user.uid}/feedSubscriptions constrained by ownerUid == user.uid.
 */
export function subscribeFeedSubscriptions(
  user: User,
  onSubscriptions: (subscriptions: CategoryFeedSubscription[]) => void,
  onSyncError?: (err: Error) => void
): Unsubscribe {
  const collectionPath = `users/${user.uid}/feedSubscriptions`;
  const subsQuery = query(
    collection(db, 'users', user.uid, 'feedSubscriptions'),
    where('ownerUid', '==', user.uid)
  );

  return onSnapshot(
    subsQuery,
    (snapshot) => {
      const list: CategoryFeedSubscription[] = snapshot.docs
        .map((docSnap) => {
          const data = docSnap.data();
          const slug = String(data.categorySlug ?? docSnap.id).trim().toLowerCase();
          if (!FEED_CATEGORY_SLUG_CLEAN.test(slug)) return null;
          const createdTs = data.createdAt instanceof Timestamp ? data.createdAt.toDate() : null;
          const updatedTs = data.updatedAt instanceof Timestamp ? data.updatedAt.toDate() : null;
          const lastReadTs = data.lastReadAt instanceof Timestamp ? data.lastReadAt.toDate() : null;
          return {
            categorySlug: slug,
            categoryName: String(data.categoryName ?? slug).slice(0, 60) as Exclude<
              StoreCategory,
              'All Apps'
            >,
            since: sanitizeFeedSince(data.since),
            lastReadAt: lastReadTs ? lastReadTs.toISOString() : null,
            createdAt: createdTs ? createdTs.toISOString() : new Date().toISOString(),
            updatedAt: updatedTs ? updatedTs.toISOString() : new Date().toISOString(),
          };
        })
        .filter((item): item is CategoryFeedSubscription => Boolean(item));

      list.sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());
      onSubscriptions(list);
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
 * Creates or updates a user's category feed subscription under /users/{user.uid}/feedSubscriptions/{categorySlug}.
 */
export async function upsertFeedSubscription(
  user: User,
  input: {
    categorySlug: string;
    categoryName: Exclude<StoreCategory, 'All Apps'>;
    since?: TrendingSince;
    markReadNow?: boolean;
  }
): Promise<void> {
  const safeSlug = input.categorySlug.trim().toLowerCase();
  const safeName = clampString(input.categoryName, 60);
  if (!FEED_CATEGORY_SLUG_CLEAN.test(safeSlug) || !safeName) {
    throw new Error('Invalid category subscription.');
  }
  const safeSince = sanitizeFeedSince(input.since);
  const subPath = `users/${user.uid}/feedSubscriptions/${safeSlug}`;
  const subRef = doc(db, 'users', user.uid, 'feedSubscriptions', safeSlug);

  try {
    const existingSnap = await getDoc(subRef);
    if (!existingSnap.exists()) {
      const payload: Record<string, unknown> = {
        categorySlug: safeSlug,
        ownerUid: user.uid,
        categoryName: safeName,
        since: safeSince,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (input.markReadNow) {
        payload.lastReadAt = serverTimestamp();
      }
      await setDoc(subRef, payload);
    } else {
      const updatePayload: Record<string, unknown> = {
        categoryName: safeName,
        since: safeSince,
        updatedAt: serverTimestamp(),
      };
      if (input.markReadNow) {
        updatePayload.lastReadAt = serverTimestamp();
      }
      await updateDoc(subRef, updatePayload);
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, subPath);
  }
}

/**
 * Deletes a user's category feed subscription under /users/{user.uid}/feedSubscriptions/{categorySlug}.
 */
export async function deleteFeedSubscription(
  user: User,
  categorySlug: string
): Promise<void> {
  const safeSlug = categorySlug.trim().toLowerCase();
  if (!FEED_CATEGORY_SLUG_CLEAN.test(safeSlug)) return;
  const subPath = `users/${user.uid}/feedSubscriptions/${safeSlug}`;
  try {
    await deleteDoc(doc(db, 'users', user.uid, 'feedSubscriptions', safeSlug));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, subPath);
  }
}

// --- Community App Submissions (/appSubmissions/{repoKey}) ---

const ALLOWED_SUBMISSION_CATEGORIES: ReadonlySet<Exclude<StoreCategory, 'All Apps'>> = new Set([
  'Developer Tools',
  'Desktop Apps',
  'AI & Local ML',
  'Creative & Media',
  'CLI & Systems',
  'Self-Hosted',
  'Web & UI Frameworks',
  'Databases & Backend',
  'Security & Privacy',
  'DevOps & Cloud',
  'Mobile & Cross-Platform',
  'Game Dev & 3D Graphics',
  'Data Science & Engineering',
  'Automation & AI Agents',
]);

const ALLOWED_SUBMISSION_PLATFORMS: ReadonlySet<Exclude<PlatformId, 'all'>> = new Set([
  'macos',
  'windows',
  'linux',
  'android',
  'web',
]);

function sanitizeSubmissionPlatforms(
  platforms: readonly string[] | null | undefined
): Exclude<PlatformId, 'all'>[] {
  const unique: Exclude<PlatformId, 'all'>[] = [];
  for (const p of platforms ?? []) {
    const clean = String(p).trim().toLowerCase() as Exclude<PlatformId, 'all'>;
    if (ALLOWED_SUBMISSION_PLATFORMS.has(clean) && !unique.includes(clean)) {
      unique.push(clean);
    }
    if (unique.length >= 5) break;
  }
  return unique.length > 0 ? unique : ['macos', 'windows', 'linux'];
}

function sanitizeSubmissionCategory(
  category: string | null | undefined
): Exclude<StoreCategory, 'All Apps'> {
  const trimmed = (category ?? '').trim() as Exclude<StoreCategory, 'All Apps'>;
  return ALLOWED_SUBMISSION_CATEGORIES.has(trimmed) ? trimmed : 'Developer Tools';
}

function sanitizeSubmissionAvatarUrl(value: string | null | undefined): string | null {
  const trimmed = (value ?? '').trim().slice(0, 500);
  if (!trimmed || trimmed.length < 9 || !/^https:\/\/[^\s]+$/i.test(trimmed)) {
    return null;
  }
  return trimmed;
}

function parseAppSubmissionDoc(
  docId: string,
  data: Record<string, unknown>
): AppSubmission | null {
  const owner = String(data.owner ?? '').trim();
  const repo = String(data.repo ?? '').trim();
  if (!owner || !repo) return null;
  const createdTs = data.createdAt instanceof Timestamp ? data.createdAt.toDate() : null;
  const updatedTs = data.updatedAt instanceof Timestamp ? data.updatedAt.toDate() : null;
  const rawPlatforms = Array.isArray(data.platforms)
    ? data.platforms.map((item) => String(item))
    : [];

  return {
    repoKey: String(data.repoKey ?? docId),
    fullName: String(data.fullName ?? `${owner}/${repo}`),
    owner,
    repo,
    name: clampString(String(data.name ?? repo), 120, repo),
    tagline: clampString(String(data.tagline ?? ''), 180, 'Open-source GitHub application'),
    description: clampString(String(data.description ?? ''), 500, ''),
    category: sanitizeSubmissionCategory(String(data.category ?? 'Developer Tools')),
    platforms: sanitizeSubmissionPlatforms(rawPlatforms),
    language: clampString(String(data.language ?? 'Unknown'), 60, 'Unknown'),
    license: clampString(String(data.license ?? 'Open Source'), 80, 'Open Source'),
    stars: typeof data.stars === 'number' && Number.isFinite(data.stars) ? data.stars : 0,
    defaultBranch: clampString(String(data.defaultBranch ?? 'main'), 100, 'main'),
    latestVersion: clampString(String(data.latestVersion ?? 'main'), 60, 'main'),
    homepage:
      typeof data.homepage === 'string' && data.homepage.startsWith('https://')
        ? data.homepage
        : undefined,
    installLabel:
      typeof data.installLabel === 'string' && data.installLabel.trim()
        ? data.installLabel.trim()
        : undefined,
    installCommand:
      typeof data.installCommand === 'string' && data.installCommand.trim()
        ? data.installCommand.trim()
        : undefined,
    avatarUrl:
      typeof data.avatarUrl === 'string' && data.avatarUrl.startsWith('https://')
        ? data.avatarUrl
        : undefined,
    submitterUid: String(data.submitterUid ?? ''),
    submitterName: clampString(String(data.submitterName ?? 'Developer'), 60, 'Developer'),
    submitterUsername:
      typeof data.submitterUsername === 'string' && data.submitterUsername.trim()
        ? data.submitterUsername.trim()
        : undefined,
    submitterNote:
      typeof data.submitterNote === 'string' && data.submitterNote.trim()
        ? data.submitterNote.trim()
        : undefined,
    status: 'published',
    createdAt: createdTs ? createdTs.toISOString() : new Date().toISOString(),
    updatedAt: updatedTs ? updatedTs.toISOString() : new Date().toISOString(),
  };
}

/**
 * Checks whether a GitHub repository has already been submitted under /appSubmissions/{repoKey}.
 */
export async function getAppSubmission(
  owner: string,
  repo: string
): Promise<AppSubmission | null> {
  const repoKey = toRepoCommunityKey(owner, repo);
  const path = `appSubmissions/${repoKey}`;
  try {
    const snap = await getDoc(doc(db, 'appSubmissions', repoKey));
    if (!snap.exists()) return null;
    return parseAppSubmissionDoc(snap.id, snap.data() as Record<string, unknown>);
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

/**
 * Fetches published community app submissions (bounded to maxItems for quota efficiency).
 */
export async function fetchPublishedAppSubmissions(
  maxItems = 40
): Promise<AppSubmission[]> {
  const path = 'appSubmissions';
  try {
    const q = query(
      collection(db, 'appSubmissions'),
      where('status', '==', 'published'),
      limit(Math.min(Math.max(maxItems, 1), 60))
    );
    const snap = await getDocs(q);
    const list = snap.docs
      .map((docSnap) =>
        parseAppSubmissionDoc(docSnap.id, docSnap.data() as Record<string, unknown>)
      )
      .filter((item): item is AppSubmission => Boolean(item));

    list.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
    return list;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

/**
 * Fetches submissions authored by the signed-in user.
 */
export async function fetchUserAppSubmissions(user: User): Promise<AppSubmission[]> {
  const path = 'appSubmissions';
  try {
    const q = query(
      collection(db, 'appSubmissions'),
      where('submitterUid', '==', user.uid),
      limit(40)
    );
    const snap = await getDocs(q);
    const list = snap.docs
      .map((docSnap) =>
        parseAppSubmissionDoc(docSnap.id, docSnap.data() as Record<string, unknown>)
      )
      .filter((item): item is AppSubmission => Boolean(item));

    list.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
    return list;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

/**
 * Publishes a validated GitHub repository submission under /appSubmissions/{repoKey}.
 */
export async function createAppSubmission(
  user: User,
  input: AppSubmissionInput
): Promise<AppSubmission> {
  const safeOwner = clampString(input.owner, 100);
  const safeRepo = clampString(input.repo, 100);
  if (!SLUG_SEGMENT_REGEX.test(safeOwner) || !SLUG_SEGMENT_REGEX.test(safeRepo)) {
    throw new Error('Invalid GitHub repository owner or name.');
  }

  const repoKey = toRepoCommunityKey(safeOwner, safeRepo);
  const fullName = `${safeOwner}/${safeRepo}`;
  const path = `appSubmissions/${repoKey}`;

  const safeName = clampString(input.name, 120, safeRepo);
  const safeTagline = clampString(input.tagline, 180);
  if (safeTagline.length < 4) {
    throw new Error('Please enter a short tagline of at least 4 characters.');
  }
  const safeDescription = clampString(input.description, 500, safeTagline);
  const safeCategory = sanitizeSubmissionCategory(input.category);
  const safePlatforms = sanitizeSubmissionPlatforms(input.platforms);
  const safeLanguage = clampString(input.language, 60, 'Unknown');
  const safeLicense = clampString(input.license, 80, 'Open Source');
  const safeStars = Math.max(0, Math.min(10000000, Math.round(Number(input.stars) || 0)));
  const safeBranch = clampString(input.defaultBranch, 100, 'main');
  const safeVersion = clampString(input.latestVersion, 60, safeBranch);
  const safeHomepage = sanitizeHttpsWebsiteUrl(input.homepage);
  const safeInstallLabel = clampString(input.installLabel, 40);
  const safeInstallCommand = clampString(input.installCommand, 240);
  const safeAvatarUrl = sanitizeSubmissionAvatarUrl(input.avatarUrl);
  const rawSubmitterName = clampString(input.submitterName, 60, 'Developer');
  const safeSubmitterName = rawSubmitterName.includes('@')
    ? rawSubmitterName.split('@')[0].slice(0, 60) || 'Developer'
    : rawSubmitterName;
  const safeSubmitterUsername =
    input.submitterUsername && isValidCuratorSlug(input.submitterUsername)
      ? input.submitterUsername.trim().toLowerCase()
      : null;
  const safeNote = clampString(input.submitterNote, 400);

  await ensureUserProfile(user, null);

  const payload: Record<string, unknown> = {
    repoKey,
    fullName,
    owner: safeOwner,
    repo: safeRepo,
    name: safeName,
    tagline: safeTagline,
    description: safeDescription,
    category: safeCategory,
    platforms: safePlatforms,
    language: safeLanguage,
    license: safeLicense,
    stars: safeStars,
    defaultBranch: safeBranch,
    latestVersion: safeVersion,
    submitterUid: user.uid,
    submitterName: safeSubmitterName,
    status: 'published',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  if (safeHomepage) payload.homepage = safeHomepage;
  if (safeInstallLabel) payload.installLabel = safeInstallLabel;
  if (safeInstallCommand) payload.installCommand = safeInstallCommand;
  if (safeAvatarUrl) payload.avatarUrl = safeAvatarUrl;
  if (safeSubmitterUsername) payload.submitterUsername = safeSubmitterUsername;
  if (safeNote) payload.submitterNote = safeNote;

  try {
    await withFreshTokenRetry(user, () => setDoc(doc(db, 'appSubmissions', repoKey), payload));
    const nowIso = new Date().toISOString();
    return {
      repoKey,
      fullName,
      owner: safeOwner,
      repo: safeRepo,
      name: safeName,
      tagline: safeTagline,
      description: safeDescription,
      category: safeCategory,
      platforms: safePlatforms,
      language: safeLanguage,
      license: safeLicense,
      stars: safeStars,
      defaultBranch: safeBranch,
      latestVersion: safeVersion,
      homepage: safeHomepage ?? undefined,
      installLabel: safeInstallLabel || undefined,
      installCommand: safeInstallCommand || undefined,
      avatarUrl: safeAvatarUrl ?? undefined,
      submitterUid: user.uid,
      submitterName: safeSubmitterName,
      submitterUsername: safeSubmitterUsername ?? undefined,
      submitterNote: safeNote || undefined,
      status: 'published',
      createdAt: nowIso,
      updatedAt: nowIso,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

/**
 * Updates mutable curation fields on a submission owned by the signed-in user.
 */
export async function updateAppSubmission(
  user: User,
  repoKey: string,
  updates: AppSubmissionUpdateInput
): Promise<void> {
  const path = `appSubmissions/${repoKey}`;
  const safeName = clampString(updates.name, 120);
  const safeTagline = clampString(updates.tagline, 180);
  if (!safeName || safeTagline.length < 4) {
    throw new Error('App name and a tagline (4+ characters) are required.');
  }

  const safeHomepage = sanitizeHttpsWebsiteUrl(updates.homepage);
  const safeInstallLabel = clampString(updates.installLabel, 40);
  const safeInstallCommand = clampString(updates.installCommand, 240);
  const safeNote = clampString(updates.submitterNote, 400);

  const payload: Record<string, unknown> = {
    name: safeName,
    tagline: safeTagline,
    category: sanitizeSubmissionCategory(updates.category),
    platforms: sanitizeSubmissionPlatforms(updates.platforms),
    homepage: safeHomepage ?? deleteField(),
    installLabel: safeInstallLabel ? safeInstallLabel : deleteField(),
    installCommand: safeInstallCommand ? safeInstallCommand : deleteField(),
    submitterNote: safeNote ? safeNote : deleteField(),
    updatedAt: serverTimestamp(),
  };

  try {
    await withFreshTokenRetry(user, () => updateDoc(doc(db, 'appSubmissions', repoKey), payload));
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

/**
 * Withdraws (deletes) a submission owned by the signed-in user.
 */
export async function deleteAppSubmission(user: User, repoKey: string): Promise<void> {
  const path = `appSubmissions/${repoKey}`;
  try {
    await withFreshTokenRetry(user, () => deleteDoc(doc(db, 'appSubmissions', repoKey)));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

