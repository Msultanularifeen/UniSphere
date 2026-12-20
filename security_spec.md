# CampusReel Security Specification

## Core Data Invariants
1. **Allowlist-Enforced Roles**: A non-admin user can only create `/users/{uid}` when `/allowlist/{normalizedRoll}` exists with `claimed == false`, and `users/{uid}.role` strictly equals `allowlist.role`.
2. **Unique Roll Number**: Creating `/users/{uid}` requires atomically creating `/rollLocks/{normalizedRoll}` (never updatable, only admin-deletable) and marking `allowlist.claimed == true`.
3. **Unique Mobile Number**: Creating `/userSecrets/{uid}` requires atomically creating `/phoneLocks/{normalizedPhone}` (never updatable, only admin-deletable).
4. **Section Isolation**: `boys` posts are readable only by `boy`, `teacher`, and `admin`. `girls` posts are readable only by `girl`, `teacher`, and `admin`. `collective` posts are readable by all verified members.
5. **PII Separation**: Email and mobile phone live only in `/userSecrets/{uid}`, readable exclusively by the document owner and admins.
6. **Immutability & Spoofing Prevention**: Post and comment `ownerUid`, `ownerRole`, and `ownerRoll` must match the authenticated user's verified profile and cannot be altered on update.

## Red Team Attack Scenarios Covered
1. Boy submits `role: "girl"` with a boy roll number -> DENIED (role mismatch vs allowlist).
2. Unlisted roll number tries to register -> DENIED (missing allowlist doc).
3. Duplicate roll number tries to register -> DENIED (`allowlist.claimed == true` & existing `rollLocks`).
4. Duplicate phone number tries to register -> DENIED (existing `phoneLocks`).
5. Boy lists or reads a `girls` memory -> DENIED (`canViewSection` rejects).
6. Girl lists or reads a `boys` memory -> DENIED (`canViewSection` rejects).
7. Student tries to spoof `role: "admin"` -> DENIED (`isAdmin()` requires verified admin email or `/admins/{uid}`).
8. Student reads another student's `/userSecrets/{otherUid}` -> DENIED (PII isolation).
9. Student sends shadow field (`isVerified: true`) on update -> DENIED (`hasOnly` validation blueprint).
10. Unverified email spoofing admin email -> DENIED (`email_verified == true` check).
11. Student creates memory pretending to be another roll number -> DENIED (`ownerRoll` matches user profile).
12. Student modifies `likesCount` arbitrarily without a matching `likes/{uid}` atomic batch -> DENIED (`existsAfter` / `!existsAfter`).
