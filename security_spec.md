# TALK3D Firestore Security Specification

## 1. Data Invariants
1. Every document in `/users/{userId}` is strictly private to the verified owner (`request.auth.uid == userId && request.auth.token.email_verified == true`). No cross-user reads or writes are allowed.
2. Users cannot self-assign `plan: "premium"` on create or elevate `plan` on update; `plan` is initialized to `"free"` and immutable from client writes.
3. Every document in `/users/{userId}/projects/{projectId}` requires the parent `/users/{userId}` document to exist, `ownerId == userId == request.auth.uid`, and valid bounded fields.
4. All IDs match `^[a-zA-Z0-9_\-]+$` (max 128 chars). All strings have explicit `.size()` checks. Arrays (`favoriteCharacterIds`, `recentCharacterIds`) are strictly bounded (`<= 20` and `<= 10`) and type-guarded.
5. `createdAt` is strictly equal to `request.time` on create and immutable on update. `updatedAt` equals `request.time` on create and update.

## 2. The "Dirty Dozen" Attack Payloads (All Must Return PERMISSION_DENIED)
1. **Unauthenticated read** of `/users/userA`
2. **Cross-user PII read** of `/users/userA` by `userB`
3. **Unverified email create** on `/users/userA` (`email_verified: false`)
4. **Privilege escalation on create**: creating `/users/userA` with `plan: "premium"`
5. **Privilege escalation on update**: updating `/users/userA` changing `plan` from `"free"` to `"premium"`
6. **Shadow field injection**: creating `/users/userA` with extra field `isAdmin: true`
7. **ID poisoning**: creating `/users/userA/projects/bad..id$with#chars`
8. **Orphaned project write**: creating `/users/userA/projects/proj1` when `/users/userA` does not exist
9. **Owner spoofing**: creating `/users/userA/projects/proj1` with `ownerId: "userB"`
10. **Immutable field tampering**: updating `/users/userA/projects/proj1` modifying `createdAt` or `ownerId`
11. **Value/Size poisoning**: updating `/users/userA/projects/proj1` with a 5,000-character `transcript` or invalid `emotion: "hacked"`
12. **Array overflow poisoning**: updating `/users/userA` with 25 entries in `favoriteCharacterIds` or non-string first element
