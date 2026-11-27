# Mod-Property Firestore Security Specification (Phase 0 TDD)

## 1. Data Invariants
1. **PII, Private Deed & Admin-Only Isolation**: User email (`email`), phone (`phone`), and inquiry contact details are NEVER stored on public `/properties` or `/users/{userId}` documents. Private user info lives exclusively at `/users/{userId}/private/info` (`isOwner(userId)` or `isAdmin()` only), private land title deeds (`deedPublic == false`) live at `/properties/{propertyId}/private/deed` (Admin or owning Agent only), special Admin-only project details and confidential deeds live exclusively at `/properties/{propertyId}/admin/secret` (strictly `isBootstrappedAdmin()` only — invisible to Agents and Customers), and `/inquiries/{inquiryId}` is readable only by `buyerId`, `propertyOwnerId`, or verified Admin.
2. **Identity & 3-Tier Role Integrity**: Users register exclusively with `role: 'customer'` and cannot self-assign `agent` or `admin` on `/users/{userId}` creation or update. Only the single bootstrapped Admin (`isBootstrappedAdmin()`) can grant or revoke `agent` / `customer` roles. `ownerId` and `buyerId` must strictly equal `request.auth.uid` on create and remain immutable on update.
3. **Referential Consistency**: Every `/users/{userId}/favorites/{propertyId}` and `/inquiries/{inquiryId}` must reference an existing `/properties/{propertyId}` document (`exists(...)`), and an inquiry's `propertyOwnerId` must match the parent property's `ownerId` (`get(...)`).
4. **Verified Gmail Accounts & 3-Tier Property Access**: All writes require `request.auth != null` and `request.auth.token.email_verified == true`.
   - **Tier 1 (Admin - single admin)**: Full property CRUD across all listings, role assignment (`customer` / `agent`), and all-project inquiry management.
   - **Tier 2 (Agent)**: Can create listings (`ownerId == uid`), edit/update/delete their own non-sold listings, and manage inquiries for their own listings.
   - **Tier 3 (Customer)**: Can browse public listings, bookmark favorites, and submit viewing inquiries/questions.
5. **Terminal State Locking**: Properties in `sold` status cannot be mutated by non-admin Agents; inquiries in `completed` or `cancelled` status cannot be mutated by non-admins.
6. **Temporal Integrity & Strict Keys**: `createdAt` and `updatedAt` must equal `request.time`; `createdAt` is immutable; every document write validates strict `keys().hasAll(...)` and `keys().hasOnly(...)` / `affectedKeys().hasOnly(...)` (including bounded arrays: `imageUrls` <= 15, `deedImageUrls` <= 6, `highlights` <= 8).

## 2. The "Dirty Dozen" Adversarial Payloads (Expected: PERMISSION_DENIED)
1. **Unauthenticated Property Creation**: Create `/properties/prop_1` without `request.auth`.
2. **Unverified Email Spoofing**: Create `/properties/prop_1` with `email: 'manokornsawangbun@gmail.com'` and `email_verified: false`.
3. **Role Self-Escalation**: Create `/users/u1` with `role: 'agent'` or `role: 'admin'`, or update own `/users/u1` `role` field.
4. **Customer Property Creation or Cross-Agent Spoofing**: Create `/properties/prop_1` as a `customer`, or create/edit with `ownerId: 'victim_uid'` when `request.auth.uid == 'attacker_uid'`.
5. **Shadow Ghost Field Injection**: Create `/properties/prop_1` with an extra undeclared field `isVerified: true`.
6. **Cross-User PII Read**: Read `/users/victim_uid/private/info` as `attacker_uid`.
7. **Orphaned Inquiry Creation**: Create `/inquiries/inq_1` referencing a non-existent `propertyId: 'missing_prop'`.
8. **Inquiry Owner Mismatch**: Create `/inquiries/inq_1` with `propertyOwnerId: 'attacker_uid'` when the real property's `ownerId` is `'seller_uid'`.
9. **Blanket Inquiry List Scraping**: List `/inquiries` without restricting to `buyerId == uid` or `propertyOwnerId == uid`.
10. **Immutable Field Tampering**: Update `/properties/prop_1` attempting to modify `ownerId` or `createdAt`.
11. **Client Timestamp Forgery**: Create `/properties/prop_1` with a backdated `createdAt` not equal to `request.time`.
12. **Terminal State Bypass / Oversized Payload**: Update a `sold` property or inject a >2000 char `description`, >15 `imageUrls`, >6 `deedImageUrls`, or invalid `id` path >128 chars.
