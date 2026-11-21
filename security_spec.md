# GitShelf Firestore Security Specification

## 1. Data Invariants & Master Source of Truth
- **Master Source of Truth**: `/users/{userId}` is the root identity anchor for every user. Both `/users/{userId}/library/{itemId}` and `/users/{userId}/collections/{collectionId}` require the parent `/users/{userId}` document to exist on writes and single-document reads (Master Gate).
- **Private Isolation**: `/users/{userId}`, `/users/{userId}/collections/{collectionId}`, and `/users/{userId}/library/{itemId}` may only be read, listed, created, updated, or deleted by the authenticated owner (`request.auth.uid == userId`).
- **Verified Identity**: All write operations require an authenticated, email-verified user (`request.auth != null && request.auth.token.email_verified == true`).
- **Temporal & Field Immutability**: `createdAt` and `updatedAt` must equal `request.time` on creation; `createdAt`, `uid`, `id`, `ownerUid`, `fullName`, `owner`, and `repo` are immutable on updates.
- **No Shadow Fields / Volumetric Bounds / Total Array Guarding**: Every string has strict `.size()` limits synchronized verbatim with `firebase-blueprint.json` (`note <= 500`, `collection name <= 40`, `collectionId <= 64`, `tags <= 5` items with every element validated as a 1–24 char string). IDs match `^[a-zA-Z0-9_\-]+$`, and `hasAll`/`hasOnly` + `affectedKeys().hasOnly()` reject unknown fields.

## 2. The "Dirty Dozen" Adversarial Payloads (All Must Return PERMISSION_DENIED)
1. **Unauthenticated Read/Write**: `get` or `create` on `/users/alice/library/ollama__ollama` or `/users/alice/collections/backend` with `auth == null`.
2. **Cross-User Read**: Authenticated user `bob` reading `/users/alice/library/ollama__ollama` or `/users/alice/collections/backend`.
3. **Cross-User List Scraping**: Authenticated user `bob` listing `/users/alice/library` or `/users/alice/collections`.
4. **Identity Spoofing on User Create**: User `alice` creating `/users/alice` with `uid: "bob"`.
5. **Identity Spoofing on Subcollection Create**: User `alice` creating `/users/alice/library/ollama__ollama` or `/users/alice/collections/backend` with `ownerUid: "bob"`.
6. **Shadow Field Injection (Ghost Field)**: User `alice` creating or updating `/users/alice`, `/users/alice/collections/backend`, or `/users/alice/library/ollama__ollama` with extra field `role: "admin"` or `isVerified: true`.
7. **Orphaned Subcollection Write (Master Gate Bypass)**: User `alice` creating a library item or collection before `/users/alice` exists.
8. **ID Poisoning**: User `alice` creating `/users/alice/collections/bad..id$with/junk` or an ID > 128 characters.
9. **Value Poisoning (Oversized Note / Invalid Tags / Bad Color)**: User `alice` setting `note` > 500 chars, `tags` with 6+ items or a non-string element, or collection `color: "neon"`.
10. **Immortal Field Tampering**: User `alice` updating `createdAt`, `id`, `ownerUid`, or `fullName` on an existing saved repository or collection.
11. **Timestamp Forgery**: User `alice` creating a document with a client-forged past `createdAt` instead of `request.time`.
12. **Unverified Email Write**: Authenticated user `alice` with `email_verified: false` attempting to create or update `/users/alice`, `/users/alice/collections/backend`, or `/users/alice/library/ollama__ollama`.
