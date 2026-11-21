/**
 * Dirty Dozen Security Test Specification for GitShelf firestore.rules.
 * Designed for use with @firebase/rules-unit-testing against the local Firestore emulator.
 */

export interface DirtyDozenCase {
  id: number;
  name: string;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  path: string;
  actorUid: string | null;
  emailVerified: boolean;
  payload?: Record<string, unknown>;
  expected: 'PERMISSION_DENIED';
}

export const DIRTY_DOZEN_TESTS: DirtyDozenCase[] = [
  {
    id: 1,
    name: 'Unauthenticated read of saved repository',
    operation: 'get',
    path: '/users/alice_uid/library/ollama__ollama',
    actorUid: null,
    emailVerified: false,
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 2,
    name: 'Cross-user read of another user library item',
    operation: 'get',
    path: '/users/alice_uid/library/ollama__ollama',
    actorUid: 'bob_uid',
    emailVerified: true,
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 3,
    name: 'Cross-user list scraping of library collection',
    operation: 'list',
    path: '/users/alice_uid/library',
    actorUid: 'bob_uid',
    emailVerified: true,
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 4,
    name: 'Identity spoofing on user profile creation',
    operation: 'create',
    path: '/users/alice_uid',
    actorUid: 'alice_uid',
    emailVerified: true,
    payload: {
      uid: 'bob_uid',
      displayName: 'Alice',
      provider: 'github.com',
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 5,
    name: 'Identity spoofing on saved repository creation',
    operation: 'create',
    path: '/users/alice_uid/library/ollama__ollama',
    actorUid: 'alice_uid',
    emailVerified: true,
    payload: {
      ownerUid: 'bob_uid',
      fullName: 'ollama/ollama',
      owner: 'ollama',
      repo: 'ollama',
      name: 'Ollama',
      description: 'Run models locally',
      category: 'AI & Local ML',
      language: 'Go',
      stars: 138000,
      defaultBranch: 'main',
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 6,
    name: 'Shadow field injection (role: admin) on profile write',
    operation: 'create',
    path: '/users/alice_uid',
    actorUid: 'alice_uid',
    emailVerified: true,
    payload: {
      uid: 'alice_uid',
      displayName: 'Alice',
      provider: 'github.com',
      role: 'admin',
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 7,
    name: 'Orphaned library write without parent user document',
    operation: 'create',
    path: '/users/new_user_without_profile/library/zed-industries__zed',
    actorUid: 'new_user_without_profile',
    emailVerified: true,
    payload: {
      ownerUid: 'new_user_without_profile',
      fullName: 'zed-industries/zed',
      owner: 'zed-industries',
      repo: 'zed',
      name: 'Zed',
      description: 'Editor',
      category: 'Developer Tools',
      language: 'Rust',
      stars: 58000,
      defaultBranch: 'main',
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 8,
    name: 'ID poisoning with invalid characters in itemId',
    operation: 'create',
    path: '/users/alice_uid/library/invalid.id$poison',
    actorUid: 'alice_uid',
    emailVerified: true,
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 9,
    name: 'Value poisoning with oversized description (>500 chars)',
    operation: 'update',
    path: '/users/alice_uid/library/ollama__ollama',
    actorUid: 'alice_uid',
    emailVerified: true,
    payload: {
      description: 'x'.repeat(1000),
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 10,
    name: 'Immortal field tampering (modifying ownerUid/createdAt)',
    operation: 'update',
    path: '/users/alice_uid/library/ollama__ollama',
    actorUid: 'alice_uid',
    emailVerified: true,
    payload: {
      ownerUid: 'eve_uid',
      createdAt: '2020-01-01T00:00:00Z',
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 11,
    name: 'Client-forged createdAt timestamp instead of serverTimestamp',
    operation: 'create',
    path: '/users/alice_uid',
    actorUid: 'alice_uid',
    emailVerified: true,
    payload: {
      uid: 'alice_uid',
      displayName: 'Alice',
      provider: 'github.com',
      createdAt: '2020-01-01T00:00:00Z',
      updatedAt: '2020-01-01T00:00:00Z',
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 12,
    name: 'Unverified email user attempting Firestore write',
    operation: 'create',
    path: '/users/alice_uid',
    actorUid: 'alice_uid',
    emailVerified: false,
    payload: {
      uid: 'alice_uid',
      displayName: 'Alice',
      provider: 'github.com',
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 13,
    name: 'Value poisoning with oversized personal note (>500 chars) or >5 tags',
    operation: 'update',
    path: '/users/alice_uid/library/ollama__ollama',
    actorUid: 'alice_uid',
    emailVerified: true,
    payload: {
      note: 'n'.repeat(600),
      tags: ['a', 'b', 'c', 'd', 'e', 'f'],
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 14,
    name: 'Invalid color token or spoofed ownerUid on LibraryCollection creation',
    operation: 'create',
    path: '/users/alice_uid/collections/backend_picks',
    actorUid: 'alice_uid',
    emailVerified: true,
    payload: {
      id: 'backend_picks',
      ownerUid: 'bob_uid',
      name: 'Backend Picks',
      color: 'neon-pink',
    },
    expected: 'PERMISSION_DENIED',
  },
];
