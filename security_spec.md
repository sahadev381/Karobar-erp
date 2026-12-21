# Security Specification — LedgerSheet Retail Shop ERP

## 1. Data Invariants
1. **Strict Owner Isolation (Tenant Boundary)**: Every shop profile and subcollection record (`products`, `sales`, `purchases`, `expenses`, `customers`, `suppliers`, `scratchCells`) resides under `/users/{userId}` and requires `request.auth.uid == userId` and `email_verified == true` for all reads and writes.
2. **Parent Existence (Master Gate)**: No subcollection document may be created, updated, or deleted unless the parent `/users/{userId}` shop profile exists.
3. **Immutable Ownership & Creation Timestamps**: `ownerId` and `createdAt` are locked after creation; `createdAt` and `updatedAt` must equal `request.time`.
4. **Strict Schema Enforcement (No Shadow Fields)**: Every `create` checks `keys().hasAll(...)` and `keys().hasOnly(...)`. Every `update` wraps `isValid[Entity](incoming())` and uses `affectedKeys().hasOnly(...)`.
5. **Terminal State Locking**: Sales marked `Voided` and Purchases marked `Cancelled` cannot be mutated again.
6. **PII Isolation**: Customer and supplier contact fields (`phone`, `email`) live strictly inside the owner-isolated `/users/{userId}/customers` and `/users/{userId}/suppliers` subcollections with no cross-user reads or blanket `isSignedIn()` lists.
7. **Numeric & String Boundaries**: Every string enforces `.size()` matching `firebase-blueprint.json`; prices, quantities, discounts, taxes, and amounts are bounded to finite realistic ranges (`0` to `100000000`, `qty > 0` for sales/purchases).
8. **ID Poisoning Guard**: Every document ID path variable passes `isValidId(id)` (`^[a-zA-Z0-9_\-]+$`, max 128 chars).

## 2. The "Dirty Dozen" Malicious Payloads (Must All Return PERMISSION_DENIED)
1. **Cross-Tenant Product Read/List**: User B attempts `list` on `/users/USER_A/products`.
2. **Unverified Email Write**: Authenticated user with `email_verified: false` attempts `create` on `/users/USER_A`.
3. **Owner Spoofing on Create**: User A attempts `create` on `/users/USER_A/products/p1` with `ownerId: "USER_B"`.
4. **Shadow Field Injection**: User A attempts `create` on `/users/USER_A/products/p1` with extra field `isAdmin: true`.
5. **ID Poisoning**: User A attempts `create` on `/users/USER_A/products/${"a".repeat(200)}`.
6. **Backdated Timestamp Spoofing**: User A attempts `create` on `/users/USER_A/sales/s1` with client-supplied `createdAt: "2020-01-01T00:00:00Z"`.
7. **Negative Price / Quantity Poisoning**: User A attempts `create` on `/users/USER_A/products/p1` with `costPrice: -50`.
8. **Invalid Enum Injection**: User A attempts `create` on `/users/USER_A/sales/s1` with `paymentMethod: "CryptoHack"`.
9. **Terminal State Bypass (Voided Sale)**: User A attempts `update` on a `Sale` whose existing `status` is `"Voided"`.
10. **Terminal State Bypass (Cancelled Purchase)**: User A attempts `update` on a `Purchase` whose existing `status` is `"Cancelled"`.
11. **PII Leak Attempt**: User B attempts `get` on `/users/USER_A/customers/c1`.
12. **Value Poisoning on Update**: User A attempts `update` on `/users/USER_A/products/p1` setting `name` to a 500-character string or changing immutable `ownerId`.
