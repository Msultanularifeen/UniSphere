# UniSphere Security Specification

## Core Data Invariants
1. **Single Owner Admin Lock**: Only the first user who claims `/settings/adminLock` atomically alongside `/admins/{uid}` (or the verified owner email `msultanularifeenofficial@gmail.com`) can hold `admin` privileges. Once `/settings/adminLock` exists, no other user can ever create `/admins/{uid}` or assign `role: "admin"`.
2. **Unique Roll Number & Phone**: Creating `/users/{uid}` requires atomically creating `/rollLocks/{normalizedRoll}` and `/phoneLocks/{normalizedPhone}` (never updatable, only admin-deletable). When `/settings/brand.requireAllowlist == true`, non-admin signup additionally requires an unclaimed `/allowlist/{normalizedRoll}` doc whose `role` matches the incoming profile `role`.
3. **Section Isolation**: `boys` posts are readable only by `boy`, `teacher`, and `admin`. `girls` posts are readable only by `girl`, `teacher`, and `admin`. `collective` posts are readable by all signed-in members.
4. **PII Separation**: Mobile numbers and auth emails live exclusively in `/userSecrets/{uid}`, readable only by the owner and admin. No plaintext passwords are ever stored anywhere in Firestore.
5. **Chat Room Isolation**: Room reads/writes enforce strict room access (`group_boys` restricted to boys/teachers/admin, `group_girls` to girls/teachers/admin, `dm_*` restricted to participants, `support_*` admin-only).
6. **Immutability & Spoofing Prevention**: Post, comment, and message ownership fields must match `request.auth.uid` and the user's Firestore profile and cannot be altered on update.
7. **Write-Only Public Dropboxes**: Unauthenticated visitors may ONLY create validated `/resetRequests` (`status == 'pending'`) and `/supportInquiries` documents — they can never read, list, update, or delete them.

## Red Team Attack Scenarios Covered
1. Second user tries to create `/settings/adminLock` or `/admins/{uid}` -> DENIED (lock already exists).
2. Boy tries to register `role: "admin"` -> DENIED (`role` restricted to `['boy', 'girl', 'teacher']` outside admin bootstrap).
3. Duplicate roll number or phone tries to register -> DENIED (existing immutable lock docs).
4. Boy lists or reads a `girls` memory -> DENIED (`canViewSection` rejects).
5. Girl lists or reads a `boys` memory -> DENIED (`canViewSection` rejects).
6. Student reads another student's `/userSecrets/{otherUid}` -> DENIED (PII isolation).
7. Student reads `/resetRequests` or `/supportInquiries` -> DENIED (admin-only reads).
8. Boy enters `group_girls` chat or reads another pair's `dm_*` room -> DENIED (`canAccessRoomId` rejects).
9. Student sends shadow field (`isVerified: true`) on create or update -> DENIED (`hasOnly` validation blueprint).
10. Unverified email tries to spoof owner admin email -> DENIED (`email_verified == true` check on email fallback).
11. Student modifies `likesCount` arbitrarily without matching `likes/{uid}` doc -> DENIED (`existsAfter` / `!existsAfter`).
12. Student updates someone else's post or message text -> DENIED (owner UID check).
