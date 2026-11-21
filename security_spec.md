# GitShelf Firestore Security Specification

## 1. Data Invariants & Master Source of Truth
- **Master Source of Truth**: `/users/{userId}` is the root identity anchor for every user. All synchronized repositories live in `/users/{userId}/library/{itemId}` and require the parent `/users/{userId}` document to exist on writes (Master Gate).
- **Private Isolation**: Neither `/users/{userId}` nor `/users/{userId}/library/{itemId}` may be read, listed, created, updated, or deleted by any user other than `request.auth.uid == userId`.
- **Verified Identity**: All write operations require an authenticated, email-verified user (`request.auth != null && request.auth.token.email_verified == true`).
- **Temporal & Field Immutability**: `createdAt` and `updatedAt` must equal `request.time` on creation; `createdAt`, `uid`, `ownerUid`, `fullName`, `owner`, and `repo` are immutable on updates.
- **No Shadow Fields / Volumetric Bounds**: Every string has strict `.size()` limits synchronized verbatim with `firebase-blueprint.json`, IDs match `^[a-zA-Z0-9_\-]+$`, and `hasAll`/`hasOnly` + `affectedKeys().hasOnly()` reject unknown fields.

## 2. The "Dirty Dozen" Adversarial Payloads (All Must Return PERMISSION_DENIED)
1. **Unauthenticated Read/Write**: `get` or `create` on `/users/alice/library/ollama__ollama` with `auth == null`.
2. **Cross-User Read**: Authenticated user `bob` reading `/users/alice/library/ollama__ollama`.
3. **Cross-User List Scraping**: Authenticated user `bob` listing `/users/alice/library`.
4. **Identity Spoofing on User Create**: User `alice` creating `/users/alice` with `uid: "bob"`.
5. **Identity Spoofing on Library Create**: User `alice` creating `/users/alice/library/ollama__ollama` with `ownerUid: "bob"`.
6. **Shadow Field Injection (Ghost Field)**: User `alice` creating or updating `/users/alice` with extra field `role: "admin"` or `isVerified: true`.
7. **Orphaned Library Write (Master Gate Bypass)**: User `alice` creating `/users/alice/library/ollama__ollama` before `/users/alice` exists.
8. **ID Poisoning**: User `alice` creating `/users/alice/library/bad..id$with/junk` or an ID > 128 characters.
9. **Value Poisoning (Oversized String / Bad Type)**: User `alice` updating `description` with a 10,000-character string or `stars: "many"`.
10. **Immortal Field Tampering**: User `alice` updating `createdAt` or `ownerUid` or `fullName` on an existing saved repository.
11. **Timestamp Forgery**: User `alice` creating a document with a client-forged past `createdAt` instead of `request.time`.
12. **Unverified Email Write**: Authenticated user `alice` with `email_verified: false` attempting to create or update `/users/alice` or `/users/alice/library/ollama__ollama`.
