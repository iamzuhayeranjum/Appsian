# Firestore Security Rules Specification

## 1. Data Invariants
1. **Admin Authority**: Only verified authenticated administrators (`email_verified == true` and bootstrapped admin email or `/admins/{uid}` document) may create, update, publish, unpublish, duplicate, or delete `resources` and `slug_redirects`, or view draft resources.
2. **Draft Confidentiality**: Unauthenticated visitors and non-admin users may read ONLY `resources` whose `status == 'published'` and published `slug_redirects` via `get`. Draft resources are strictly unreadable to non-admins.
3. **Slug Integrity**: Every resource `slug` must be 3–60 lowercase alphanumeric/hyphenated characters, never matching reserved system paths (`admin`, `api`, `login`, `new`, `book`, `privacy`, `resources`, `terms`). Every `slug_redirect` must reference an existing `resources/{resourceId}` document.
4. **Immutable Ownership & Timestamps**: `ownerUid` and `createdAt` cannot be modified after creation. `createdAt` and `updatedAt` must equal server `request.time`.
5. **Bounded Payloads**: Every string field has an explicit `.size()` ceiling and optional `files` arrays are bounded to `<= 10` entries.

## 2. Dirty Dozen Adversarial Payloads
1. Unauthenticated create on `/resources/{id}` -> **PERMISSION_DENIED**
2. Non-admin verified user create on `/resources/{id}` -> **PERMISSION_DENIED**
3. Unverified email spoof (`email_verified: false`) matching admin email -> **PERMISSION_DENIED**
4. Public `get` or `list` targeting a `status: 'draft'` resource -> **PERMISSION_DENIED**
5. Shadow field injection (`ghostFlag: true`) on `/resources/{id}` create/update -> **PERMISSION_DENIED**
6. Reserved slug (`slug: 'admin'` or `slug: 'api'`) on resource create/update -> **PERMISSION_DENIED**
7. Invalid slug uppercase/characters (`slug: 'My_Slug!'`) -> **PERMISSION_DENIED**
8. Oversized ID poisoning (>128 chars or invalid chars) on single-doc path -> **PERMISSION_DENIED**
9. Spoofed `ownerUid` mismatching `request.auth.uid` on create -> **PERMISSION_DENIED**
10. Backdated/client-forged `createdAt` or `updatedAt` != `request.time` -> **PERMISSION_DENIED**
11. Mutating immutable `ownerUid` or `createdAt` on resource update -> **PERMISSION_DENIED**
12. Orphaned `slug_redirects` referencing non-existent `resourceId` -> **PERMISSION_DENIED**
