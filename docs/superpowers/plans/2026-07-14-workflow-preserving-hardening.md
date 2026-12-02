# Workflow-Preserving Hardening Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Harden immediate guest-ticket issuance, revocable guest sessions, protected photo persistence, business passwords, and telemetry without changing the current operator or guest workflow.

**Architecture:** Add small pure policy modules for ticket issuance, guest-session versions, business-password normalization, and telemetry aggregation. Keep transactions and route ownership in `server/index.ts`; keep protected photo authorization in `server/imageRoutes.ts`; change frontend monitoring only after the server contract is real.

**Tech Stack:** TypeScript 5.8, Node test runner, Express 4, MySQL JSON state, bcryptjs, React 19, Vite 6.

## Global Constraints

- Public self-registration continues to issue a usable multi-entry ticket immediately when enabled.
- Guest lookup, one-hour configurable browser restoration, dynamic QR refresh, scan check-in, re-entry cooldown, and admin ticket management keep their current interaction flow.
- Existing tickets, photos, encrypted business passwords, and browser sessions remain readable during migration.
- No public response may expose ticket photos, identity details, plaintext business passwords, filesystem paths, or signing material.
- Every state mutation that affects a ticket remains protected by the existing database transaction and state-version checks.
- The repository has no initial Git commit; do not initialize Git or rewrite repository history as part of this plan.

---

### Task 1: Immediate-Issuance Invariants

**Files:**
- Modify: `server/publicTicketPolicy.ts`
- Modify: `server/publicTicketPolicy.test.ts`
- Modify: `server/index.ts`

**Interfaces:**
- Produces: `assertGuestTicketCanBeCreated(tickets, eventId, identityKey)` and `createUniqueTicketNumber(prefix, existingNumbers, randomBytes?)`.
- Consumes: normalized identity keys from `normalizeIdentity` and the existing locked state transaction.

- [ ] **Step 1: Write failing policy tests**

Cover the explicit 10,000-ticket capacity error, duplicate normalized identity within one event, same identity in another event, first-attempt number success, collision retry, and bounded collision failure.

- [ ] **Step 2: Verify RED**

Run: `npm test -- server/publicTicketPolicy.test.ts`

Expected: FAIL because the new policy exports do not exist.

- [ ] **Step 3: Implement the pure policy**

Use these contracts:

```ts
export const MAX_TICKETS = 10_000;

export class GuestTicketCreationError extends Error {
  constructor(public status: 409 | 503, message: string) { super(message); }
}

export function assertGuestTicketCanBeCreated(
  tickets: any[], eventId: string, identityKey: string,
): void;

export function createUniqueTicketNumber(
  prefix: unknown,
  existingNumbers: Iterable<unknown>,
  randomBytes?: (size: number) => Buffer,
): string;
```

Use the alphabet `ABCDEFGHJKLMNPQRSTUVWXYZ23456789`, a six-character suffix, a trimmed prefix capped at eight characters with `Z` fallback, case-insensitive collision checks, and eight attempts.

- [ ] **Step 4: Integrate inside `/api/public/guest-ticket`**

Call both policies after `readStateLocked` and normalized identity validation, remove `.slice(0, 10000)`, return the policy status/message, and keep immediate `entryMode: 'multiple'` issuance.

- [ ] **Step 5: Verify GREEN**

Run: `npm test -- server/publicTicketPolicy.test.ts`

Expected: PASS.

### Task 2: Revocable Guest Ticket Sessions

**Files:**
- Modify: `server/guestTicketSessionPolicy.ts`
- Modify: `server/guestTicketSessionPolicy.test.ts`
- Create: `server/ticketAccessVersionPolicy.ts`
- Create: `server/ticketAccessVersionPolicy.test.ts`
- Modify: `server/index.ts`
- Modify: `server/imageRoutes.ts`
- Modify: `server/imageRoutes.test.ts`
- Modify: `src/store.ts`

**Interfaces:**
- Produces: token claim `accessVersion`, `normalizeTicketAccessVersion`, and `mergeTicketAccessVersion`.
- Consumes: current ticket state in every token-authorized route.

- [ ] **Step 1: Write failing token and merge tests**

Verify old signed tokens without `accessVersion` normalize to version `1`, new tokens preserve the version, a current ticket rejects mismatched claims, and admin changes to `name`, `phone`, `phoneCode`, `idType`, `idNumber`, `eventId`, `verifyCode`, or `photo` increment the version exactly once. Entry-state-only changes must not increment it.

- [ ] **Step 2: Verify RED**

Run: `npm test -- server/guestTicketSessionPolicy.test.ts server/ticketAccessVersionPolicy.test.ts server/imageRoutes.test.ts`

Expected: FAIL on missing version behavior.

- [ ] **Step 3: Implement version helpers**

Use these contracts:

```ts
export function normalizeTicketAccessVersion(value: unknown): number;
export function mergeTicketAccessVersion(incoming: any, existing: any): number;
```

Normalize invalid or missing values to `1`. Compare only the sensitive fields listed in Step 1, ignore client-supplied version changes, and return the existing version plus one only when a sensitive value changed.

- [ ] **Step 4: Bind tokens and routes to the version**

Add `accessVersion` to signed claims and token issuance. `guestTicketAccessClaims` and the protected image route must compare claims with the current ticket. During `/api/state` ticket merge derive the version server-side. New public tickets start at `1`.

- [ ] **Step 5: Verify GREEN**

Run the command from Step 2 and expect PASS.

### Task 3: Protected Content-Addressed Ticket Photos

**Files:**
- Modify: `server/imageStorage.ts`
- Modify: `server/imageStorage.test.ts`
- Modify: `server/imageReferencePolicy.ts`
- Modify: `server/imageReferencePolicy.test.ts`
- Modify: `server/imageRoutes.ts`
- Modify: `server/imageRoutes.test.ts`
- Modify: `server/index.ts`

**Interfaces:**
- Produces: `imageStorage.saveFile`, `protected-ticket-photo:<filename>` references, and protected serving through `/api/images/tickets/:id/photo` only.
- Consumes: existing image validation, authorization proofs, and `/app/data/images` volume.

- [ ] **Step 1: Write failing storage and authorization tests**

Verify `saveFile` writes content-addressed safe filenames, protected references accept no traversal, the generic image route cannot resolve the protected subdirectory, authorized ticket-photo reads serve the stored file with `private, no-store`, and legacy `data:` photos still render.

- [ ] **Step 2: Verify RED**

Run: `npm test -- server/imageStorage.test.ts server/imageReferencePolicy.test.ts server/imageRoutes.test.ts`

Expected: FAIL on missing protected-reference behavior.

- [ ] **Step 3: Extend storage without changing public setting images**

Add:

```ts
async saveFile(key: string, data: string): Promise<string>;
```

Keep `save()` returning `/api/images/<filename>`. Create a second storage rooted at `/app/data/images/tickets`; its files are not addressable by the generic root storage route.

- [ ] **Step 4: Store and serve protected references**

Save new public ticket photo uploads with the protected storage and persist `protected-ticket-photo:<filename>`. Extend the ticket photo policy to accept only that exact safe form plus legacy raster data URLs. Serve the protected file only after the existing identity, guest-session, or authorized-role proof.

- [ ] **Step 5: Verify GREEN**

Run the command from Step 2 and expect PASS.

### Task 4: One-Way Business Passwords

**Files:**
- Create: `server/businessPasswordPolicy.ts`
- Create: `server/businessPasswordPolicy.test.ts`
- Modify: `server/index.ts`
- Modify: `server/stateReadPolicy.test.ts`

**Interfaces:**
- Produces: bcrypt verification/hash detection, fixed mask detection, and incoming-password normalization.
- Consumes: the existing AES decrypt callback only for one-time migration.

- [ ] **Step 1: Write failing password tests**

Cover bcrypt verification, plaintext legacy verification, AES legacy migration via injected decrypt callback, fixed mask preservation, new plaintext hashing, and rejection of any response transformation that returns plaintext.

- [ ] **Step 2: Verify RED**

Run: `npm test -- server/businessPasswordPolicy.test.ts server/stateReadPolicy.test.ts`

Expected: FAIL because the policy module does not exist.

- [ ] **Step 3: Implement the password policy**

Use bcrypt cost `10`, support `$2a$` and `$2b$`, and use the fixed display value `(已设置，不可查看，请重置)`. Preserve existing hashes when the incoming value is that mask; hash every new nonempty plaintext value.

- [ ] **Step 4: Integrate migration, reads, saves, and public validation**

During database initialization convert plaintext and decryptable AES event/exhibitor passwords to bcrypt. Mask passwords for every authenticated state reader, including full administrators. Hash new values on `/api/state` save. Keep legacy AES comparison temporarily so a failed migration never locks out an exhibitor.

- [ ] **Step 5: Verify GREEN**

Run the command from Step 2 and expect PASS.

### Task 5: Real-Only Telemetry

**Files:**
- Create: `server/requestMetricsPolicy.ts`
- Create: `server/requestMetricsPolicy.test.ts`
- Modify: `server/index.ts`
- Modify: `src/api.ts`
- Modify: `src/pages/ApiStatus.tsx`
- Create: `src/apiStatusPresentation.test.ts`
- Modify: `src/pages/ApiMonitor.tsx`

**Interfaces:**
- Produces: retained-window summary with `retainedCount`, `retentionLimit`, and endpoint `{ count, avgLatency, errorRate }` metrics.
- Consumes: the existing bounded `apiLogs` array only.

- [ ] **Step 1: Write failing aggregation and source tests**

Verify exact counts/averages/error rates from known logs and source-level absence of `Math.random`, hard-coded endpoint speed values, fake healthy fallback, and the misleading `接口总请求` label.

- [ ] **Step 2: Verify RED**

Run: `npm test -- server/requestMetricsPolicy.test.ts src/apiStatusPresentation.test.ts`

Expected: FAIL on the current fake presentation.

- [ ] **Step 3: Implement one retained-window contract**

Aggregate the most recent 100 entries for latency/error/endpoints while reporting both the 100-entry analysis count and 500-entry retained-log count. Do not call either value an all-time total.

- [ ] **Step 4: Render only observed data**

Remove `ALL_ENDPOINTS`, generated history, random variation, and healthy fallbacks. Render endpoint cards from real summary entries, label counts `最近 <analysisCount> 条请求`, and show unavailable/no-data states. Rename the monitor total card to `当前保留请求`.

- [ ] **Step 5: Verify GREEN**

Run the command from Step 2 and expect PASS.

### Task 6: Full Verification And Deployment

**Files:**
- Modify only if verification exposes a confirmed defect.

- [ ] **Step 1: Run the full local gate**

```bash
npm test
npm run lint
npm run build:all
npm audit --omit=dev --audit-level=moderate
```

All commands must exit `0`; report exact test counts and any warnings.

- [ ] **Step 2: Review the complete changed-file diff**

Check that no secret, `.env`, private key, generated build output, or unrelated user file is included. Re-read the design constraints against each changed path.

- [ ] **Step 3: Back up and deploy through the existing script**

Use the existing production backup and deployment path. Do not replace production `.env`, certificates, database volume, or OpenResty configuration.

- [ ] **Step 4: Verify production evidence**

Check container status, health, restart count, loopback `/api/health`, public state, login page, public guest portal, and authenticated telemetry. Confirm the public virtual host still returns `404` for direct `/api/health` while loopback health remains `200`.

