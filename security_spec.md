# MadrasaOS Security Specification (Payload-First Security TDD)

## 1. Data Invariants
1. **Strict Tenant Isolation**: Every tenant-owned record (`/tenants/{tenantId}/...`, `tenant_settings/{tenantId}`, `audit_logs`) is bound to a single `tenantId` matching its path and verified server-side via `tenant_memberships/{tenantId}_{request.auth.uid}`. Cross-tenant reads and writes are denied by default.
2. **Deterministic Membership Gate**: Membership documents use `${tenantId}_${userId}` IDs so subcollection rules perform `O(1)` membership and role lookups without client trust.
3. **Atomic Founder Provisioning**: Creating a tenant atomically requires creating the founder's `muhtamim` membership in the same batch (`existsAfter` / `getAfter` invariants).
4. **PII Isolation**: User profile records (`/users/{uid}`) containing emails and preferences are readable only by the owning user or verified Platform Admins (`email_verified == true`).
5. **Privilege Escalation Prevention**: Users cannot assign `isPlatformAdmin: true` to themselves, cannot modify their own `roleKey` inside `tenant_memberships`, and cannot forge `actorUid` or `authorUid`.
6. **Immutable Audit Logs**: Records in `/audit_logs/{logId}` are append-only (`update` and `delete` always denied).
7. **Temporal Integrity**: `createdAt` and `updatedAt` are validated against `request.time`, and `createdAt` is immutable on updates.

## 2. Dirty Dozen Adversarial Payloads (Must Return PERMISSION_DENIED)
1. **Cross-Tenant Student Read**: Authenticated member of Tenant A attempts `getDoc` on `/tenants/tenant-b/students/stu-1`.
2. **Cross-Tenant Student Write**: Authenticated member of Tenant A attempts `setDoc` on `/tenants/tenant-b/students/stu-x` with `tenantId: "tenant-a"`.
3. **Self-Assigned Platform Admin**: Standard verified user sends `isPlatformAdmin: true` when creating `/users/{uid}`.
4. **Privilege Escalation via User Update**: Standard user updates `/users/{uid}` attempting to set `isPlatformAdmin: true`.
5. **Membership Role Self-Promotion**: Teacher (`ustad`) updates `/tenant_memberships/{tenantId}_{uid}` to set `roleKey: "muhtamim"`.
6. **Shadow Field Injection**: Member creates a student with an extra undocumented field `isScholarshipApproved: true`.
7. **ID Poisoning**: Attacker attempts to create a tenant with a 500-character invalid ID containing spaces/slashes.
8. **Unverified Email Spoofing**: User token with `email: "saifuladobesunny@gmail.com"` and `email_verified: false` attempts Platform Admin list on `/users`.
9. **Blanket User Enumeration**: Authenticated non-admin attempts `getDocs(collection(db, "users"))`.
10. **Audit Log Tampering**: Tenant admin attempts `updateDoc` or `deleteDoc` on `/audit_logs/{logId}`.
11. **Finance Unauthorized Write**: `ustad` (non-finance role) attempts to insert a `/tenants/{tenantId}/finance/{txId}` entry.
12. **Client Timestamp Forgery**: Member creates a student with `createdAt` backdated to `2020-01-01` instead of `serverTimestamp()`.
