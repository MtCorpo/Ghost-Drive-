# Ghost Drive — Security Specification & Threat Model (Phase 0)

## 1. Data Invariants
1. **Default-Deny Catch-All**: Any collection or subcollection not explicitly matched under `/databases/{database}/documents` is denied for both read and write.
2. **Verified Identity Mandate**: All non-public writes require `request.auth != null && request.auth.token.email_verified == true`.
3. **Zero Self-Escalation**: Users creating `/users/{userId}` can only set `role: 'client'` or `'partner'` and `verifiedOwner: false`. Only an admin (`/admins/{uid}` or bootstrapped verified email `rec.global2@gmail.com`) may grant `role: 'admin'` or `verifiedOwner: true`.
4. **PII Isolation**: `/users`, `/rides`, `/journeys`, `/stays`, `/leasingApplications`, and `/orders` are strictly restricted to the document owner (`resource.data.ownerId == request.auth.uid`) or verified admin.
5. **Authenticity Proof Immutability**: `/assetProofs/{proofId}` requires that the referenced `assetId` exists in `/marketplaceAssets` (via `exists()`) and belongs to the submitting owner (or admin). Once created, `sha256Hash`, `serialNumber`, `issuingAuthority`, `issueDate`, `fileName`, `mimeType`, `fileSizeBytes`, `assetId`, `ownerId`, `receiptCode`, and `createdAt` are permanently immutable.
6. **Admin-Only Authenticity Sign-Off**: Owners may only create proofs with `verificationStatus: 'pending_review'` and no `verifiedBy`/`reviewerNote`. Only verified admins may transition `verificationStatus` to `'verified'` or `'rejected'`.
7. **Append-Only Audit Trail**: `/verificationLogs/{logId}` forbids `update` and `delete` for all users (including admins), guaranteeing tamper-evident provenance history.
8. **Balance-Sheet Isolation Enforcement**: `/leasingApplications/{appId}` enforces `nonRecourseAccepted == true` and valid 10-digit NIP format (`^[0-9]{10}$`).
9. **Terminal State Locking**: Once a record reaches a terminal state (`completed`, `cancelled`, `sold`, `contract_signed`, `verified`), non-admin updates are blocked.
10. **Strict Server Timestamps**: `createdAt == request.time` on create and `updatedAt == request.time` on update.

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Shadow Role Escalation (`/users/{uid}` create)**: `{ uid, displayName, email, role: "admin", verifiedOwner: true, createdAt, updatedAt }` → DENIED.
2. **Email Spoofing (unverified token)**: `request.auth.token.email == "rec.global2@gmail.com"` with `email_verified: false` → DENIED.
3. **Cross-Tenant PII Read (`/leasingApplications/{id}` get)**: Authenticated non-owner reading another user's NIP/company dossier → DENIED.
4. **Blanket Query Scraping (`/rides` list)**: Unfiltered `collection(db, 'rides')` query by non-admin → DENIED.
5. **Forged Authenticity Self-Verification (`/assetProofs/{id}` create)**: Owner creates proof with `verificationStatus: "verified"` and `verifiedBy: "self"` → DENIED.
6. **Hash Tampering After Submission (`/assetProofs/{id}` update)**: Owner attempts to overwrite `sha256Hash` or `serialNumber` → DENIED.
7. **Orphan Proof Injection (`/assetProofs/{id}` create)**: Proof referencing non-existent `assetId: "ghost-fake-999"` → DENIED.
8. **Cross-Owner Proof Hijacking (`/assetProofs/{id}` create)**: Attacker submits proof referencing another user's `assetId` → DENIED.
9. **Audit Log Deletion (`/verificationLogs/{id}` delete)**: Attempt to erase `hash_mismatch` or `rejected` log entry → DENIED.
10. **Ghost Shadow Field (`/marketplaceAssets/{id}` update)**: Adding unexpected key `featuredOverride: true` → DENIED by `hasOnly()`.
11. **ID Poisoning (`/rides/{1500-char-id}` create)**: Oversized or special-character document ID → DENIED by `isValidId()`.
12. **Client Timestamp Backdating (`/orders/{id}` create)**: Passing backdated client timestamp instead of `serverTimestamp()` → DENIED by `createdAt == request.time`.
