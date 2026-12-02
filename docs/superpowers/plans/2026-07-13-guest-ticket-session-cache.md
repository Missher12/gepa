# Guest Ticket Session Cache Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Restore a verified guest ticket QR page and protected selfie photo for a configurable time without persisting PII or a reusable QR code.

**Architecture:** Successful lookup returns an HMAC-signed, ticket-and-event scoped access token. The browser keeps only that token, expiry, ticket id, event id, and non-sensitive display fields. On restoration it requests a new QR, status, and selfie photo from the server.

**Tech Stack:** TypeScript, Express, React 19, Node test runner, MySQL-backed app state.

## Global Constraints

- Default is 60 minutes; server clamp is 5 through 1440 minutes.
- Browser storage cannot contain guest name, phone, identity number, verify code, photo, blob URL, or QR token.
- Exit, bad token, deleted ticket, wrong event, and expiry clear the browser cache.
- Existing raw identity-proof requests remain supported.

---

### Task 1: Implement guest ticket token policy

**Files:**
- Create: `server/guestTicketSessionPolicy.ts`
- Create: `server/guestTicketSessionPolicy.test.ts`

**Interfaces:**
- `guestTicketSessionMinutes(value: unknown): number`
- `createGuestTicketAccessToken(secret: string, claims: { ticketId: string; eventId: string; expiresAt: number }): string`
- `verifyGuestTicketAccessToken(secret: string, token: unknown, now?: number): { ticketId: string; eventId: string; expiresAt: number } | null`

- [ ] **Step 1: Write the failing test**

```ts
assert.equal(guestTicketSessionMinutes(undefined), 60);
assert.equal(guestTicketSessionMinutes(1), 5);
assert.equal(guestTicketSessionMinutes(2000), 1440);
const token = createGuestTicketAccessToken('secret', { ticketId: 't1', eventId: 'e1', expiresAt: 10_000 });
assert.deepEqual(verifyGuestTicketAccessToken('secret', token, 9_999), { ticketId: 't1', eventId: 'e1', expiresAt: 10_000 });
assert.equal(verifyGuestTicketAccessToken('secret', token, 10_000), null);
```

- [ ] **Step 2: Run the failing test**

Run: `npm test -- server/guestTicketSessionPolicy.test.ts`

Expected: FAIL because the module is missing.

- [ ] **Step 3: Add minimal signed-token implementation**

Use base64url JSON claims `{ purpose: 'guest-ticket-session', ticketId, eventId, expiresAt }` plus a SHA-256 HMAC signature. Reject malformed, altered, expired, or unexpected claim structures and compare signatures with `timingSafeEqual`.

- [ ] **Step 4: Verify green**

Run: `npm test -- server/guestTicketSessionPolicy.test.ts`

Expected: PASS.

### Task 2: Authorize public guest routes with the token

**Files:**
- Modify: `server/index.ts:532-580,1300-1463`
- Modify: protected ticket-photo route module
- Test: `server/ticketQrPolicy.test.ts`, `server/ticketStatusPolicy.test.ts`, `server/imageRoutes.test.ts`

**Interfaces:**
- Lookup returns `ticketAccessToken: string` and `ticketAccessExpiresAt: number`.
- QR, status, photo upload, and photo retrieval accept `ticketAccessToken` as an alternative proof.

- [ ] **Step 1: Write failing route tests**

```ts
assert.match(server, /ticketAccessToken: createGuestTicketAccessToken/);
assert.match(server, /verifyGuestTicketAccessToken\(sessionSecret, ticketAccessToken/);
assert.match(server, /guestTicketSessionMinutes: guestTicketSessionMinutes/);
```

Cover valid access, expiration, signature tampering, and ticket/event mismatch with `403` responses.

- [ ] **Step 2: Run the route tests**

Run: `npm test -- server/ticketQrPolicy.test.ts server/ticketStatusPolicy.test.ts server/imageRoutes.test.ts`

Expected: FAIL because no token is issued or checked.

- [ ] **Step 3: Implement token issuance and checks**

Add `guestTicketSessionMinutes: 60` to client/server defaults and publish its bounded value in public state. Issue a token after lookup's current identity validation. Resolve tokens only when claims match request ticket id and the ticket's event id; otherwise retain the existing raw-proof path.

- [ ] **Step 4: Verify green**

Run: `npm test -- server/ticketQrPolicy.test.ts server/ticketStatusPolicy.test.ts server/imageRoutes.test.ts`

Expected: PASS.

### Task 3: Add privacy-safe browser cache helper

**Files:**
- Create: `src/utils/guestTicketSession.ts`
- Create: `src/utils/guestTicketSession.test.ts`

**Interfaces:**
- `readGuestTicketSession(eventId: string, now?: number): GuestTicketSession | null`
- `storeGuestTicketSession(session: GuestTicketSession): void`
- `clearGuestTicketSession(eventId?: string): void`

- [ ] **Step 1: Write failing cache tests**

```ts
storeGuestTicketSession({ ticketId: 't1', eventId: 'e1', accessToken: 'signed', expiresAt: 10_000, entryMode: 'single', entryDate: '2026-07-13' });
assert.equal(readGuestTicketSession('e1', 9_999)?.ticketId, 't1');
assert.equal(readGuestTicketSession('e2', 9_999), null);
assert.equal(readGuestTicketSession('e1', 10_000), null);
assert.equal(localStorage.getItem('guest-ticket-session')?.includes('idNumber'), false);
assert.equal(localStorage.getItem('guest-ticket-session')?.includes('qrToken'), false);
```

- [ ] **Step 2: Run the cache test**

Run: `npm test -- src/utils/guestTicketSession.test.ts`

Expected: FAIL because the helper is missing.

- [ ] **Step 3: Implement strict schema storage**

Persist a single namespaced record containing only the declared session fields. Remove malformed, expired, or wrong-event values before returning.

- [ ] **Step 4: Verify green**

Run: `npm test -- src/utils/guestTicketSession.test.ts`

Expected: PASS.

### Task 4: Restore QR page and selfie photo

**Files:**
- Modify: `src/publicApi.ts:53-75`
- Modify: `src/imageLoader.ts:48-63`
- Modify: `src/pages/GuestPortal.tsx:34-307,312-335,684-703`
- Modify: `scripts/scriptSafety.test.ts`

**Interfaces:**
- Public API and image loader accept optional `{ ticketAccessToken: string }` proof.
- Guest Portal consumes the cache helper.

- [ ] **Step 1: Write failing portal safety tests**

```ts
assert.match(guestPortal, /readGuestTicketSession\(eventId/);
assert.match(guestPortal, /storeGuestTicketSession/);
assert.match(guestPortal, /clearGuestTicketSession/);
assert.match(guestPortal, /loadTicketPhoto\(ticketId, \{ ticketAccessToken/);
assert.doesNotMatch(guestPortal, /localStorage\.setItem\([^\n]*(idNumber|verifyCode|qrToken|photo)/);
```

- [ ] **Step 2: Run the portal tests**

Run: `npm test -- src/utils/guestTicketSession.test.ts scripts/scriptSafety.test.ts src/cachePrivacyPolicy.test.ts`

Expected: FAIL because the guest portal has no restore path.

- [ ] **Step 3: Implement lookup persistence and restoration**

Store the signed token after lookup or successful selfie upload. On mount, restore only the current event's valid cache, fetch current status/photo with the token, then let the existing QR effect obtain a fresh token. Clear cache, in-memory photo, and ticket state on Exit or any token authorization failure.

- [ ] **Step 4: Verify green**

Run: `npm test -- src/utils/guestTicketSession.test.ts scripts/scriptSafety.test.ts src/cachePrivacyPolicy.test.ts`

Expected: PASS.

### Task 5: Add the settings control and release

**Files:**
- Modify: `src/store.ts:120-168`
- Modify: `src/pages/Settings.tsx:563-618`
- Create: `src/guestTicketSessionSettings.test.ts`

- [ ] **Step 1: Write failing settings test**

```ts
assert.match(settingsPage, /赠票二维码页缓存时长/);
assert.match(settingsPage, /min="5"/);
assert.match(settingsPage, /max="1440"/);
assert.match(store, /guestTicketSessionMinutes: 60/);
```

- [ ] **Step 2: Run the settings test**

Run: `npm test -- src/guestTicketSessionSettings.test.ts`

Expected: FAIL because the field does not exist.

- [ ] **Step 3: Add numeric control and default**

Render `赠票二维码页缓存时长 (分钟)` in Business and Event Features, use range `5..1440`, default `60`, and retain the existing explicit Settings save behavior.

- [ ] **Step 4: Verify all release gates**

Run: `npm test && npm run lint && npm run build:all && npm audit --omit=dev --audit-level=moderate`

Expected: all tests pass, build succeeds, and audit reports no moderate-or-higher production dependency vulnerability.

- [ ] **Step 5: Backup, deploy, and probe**

Create a server backup, synchronize code without `.env`, image data, or database data, rebuild `fitool-verify`, and verify health plus guest portal routes.
