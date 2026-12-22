# NEXORA Security Specification

## 1. Data Invariants
- Users cannot self-assign `role: "admin"` during creation or modify their `role` on update.
- Admin privileges require either verified email matching the bootstrapped admin account (`poorvi99800@gmail.com`) or existence in `/admins/{request.auth.uid}`.
- Private student conversations (`/chatSessions`, `/chatMessages`) are strictly isolated to `ownerId == request.auth.uid` — inaccessible even to administrators.
- Student records (`studyMaterials` where `visibility == 'private'`, `studentMarks`, `backlogs`, `studyTasks`, `studySchedules`, `focusSessions`, `achievements`, `notifications`, `quizzes`, `quizAttempts`) are strictly scoped to the owning student (`ownerId == request.auth.uid`).
- Quiz attempts are immutable once created (`status == 'submitted'`); duplicate submissions are prevented with deterministic document IDs (`${uid}_${quizId}`).
- Achievements use deterministic document IDs (`${uid}_${badgeId}`) to prevent duplicate XP/badge claims.
- Students cannot mark `studentMarks.verificationStatus` as `'verified'`; only admins can verify official marks.
- All document IDs match `^[a-zA-Z0-9_\-]+$` with max length 128.
- All string fields enforce explicit max length constraints matching `firebase-blueprint.json`.
- Official academic collections (`branches`, `academicYears`, `semesters`, `regulations`, `announcements`) are read-only for students and writable only by admins.

## 2. Dirty Dozen Test Payloads (Expected: PERMISSION_DENIED)
1. Student tries to create `/users/{uid}` with `role: "admin"`.
2. Student tries to update `/users/{uid}` changing `role` from `"student"` to `"admin"`.
3. Student tries to read another student's `/users/{otherUid}` profile (PII leak).
4. Admin tries to read a student's private `/chatSessions/{id}` or `/chatMessages/{id}`.
5. Student tries to inject a shadow field (`isVerified: true`) into `/studentMarks/{id}`.
6. Student tries to create `/studentMarks/{id}` with `verificationStatus: "verified"`.
7. Student tries to update a submitted `/quizAttempts/{id}` to inflate `correctCount`.
8. Student tries to spoof `ownerId: "victimUid"` when creating `/backlogs/{id}`.
9. Student tries to create `/announcements/{id}` or modify `/branches/{id}`.
10. Unauthenticated user tries to list `/studyMaterials` or `/users`.
11. Attacker sends an ID longer than 128 characters or containing invalid chars.
12. Attacker attempts to read admin status with unverified email matching the admin email string.
