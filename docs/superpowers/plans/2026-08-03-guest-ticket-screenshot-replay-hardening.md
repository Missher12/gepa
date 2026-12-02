# Guest Ticket Screenshot Replay Hardening Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make copied guest-ticket screenshots expire in approximately 12 seconds, keep detectable screenshot-adjacent events blacked out, and recover only by fetching a newly signed QR token.

**Architecture:** Keep the existing HMAC time-slot token format and add a two-second boundary grace instead of accepting an entire previous slot. Drive client refresh from the server `expiresAt` value, clear expiry when shielded, and add a recovery action plus live watermark time. Persist only the three approved QR settings after a backup-first deployment.

**Tech Stack:** TypeScript, Node.js test runner, Express 4, React 19, Vite 6, MySQL 8 JSON state, Docker Compose, Playwright CLI.

---

### Task 1: Enforce a narrow server boundary grace

**Files:**
- Modify: `server/ticketQrPolicy.test.ts`
- Modify: `server/ticketQrPolicy.ts`

- [ ] **Step 1: Write failing boundary tests**

Use a ten-second interval. Create a previous-slot token at `9_000`; assert it is accepted at `10_500` and rejected at `12_001`. Keep the current-slot, cross-ticket, and static-token assertions.

```ts
it('accepts the previous slot only during the two-second boundary grace', () => {
  const previous = createTicketQrToken(secret, ticketId, 9_000, 10);
  assert.equal(isCurrentTicketQrToken(secret, ticketId, previous, 10_500, 10), true);
  assert.equal(isCurrentTicketQrToken(secret, ticketId, previous, 12_001, 10), false);
});
```

- [ ] **Step 2: Verify RED**

Run: `node --import tsx --test server/ticketQrPolicy.test.ts`

Expected: the `12_001` assertion fails because the old implementation accepts the entire previous slot.

- [ ] **Step 3: Implement minimal grace validation**

Define `QR_BOUNDARY_GRACE_MS = 2_000`. Validate the current slot first. Validate the previous slot only when `now % intervalMs <= QR_BOUNDARY_GRACE_MS`. When automatic refresh is disabled, validate only slot zero exactly as before.

```ts
const QR_BOUNDARY_GRACE_MS = 2_000;
const intervalMs = Math.max(refreshSeconds, 5) * 1_000;
const slots = !autoRefresh
  ? [0]
  : now % intervalMs <= QR_BOUNDARY_GRACE_MS
    ? [current, current - 1]
    : [current];
```

- [ ] **Step 4: Verify GREEN**

Run: `node --import tsx --test server/ticketQrPolicy.test.ts`

Expected: all QR policy tests pass.

### Task 2: Refresh from the server expiration boundary

**Files:**
- Modify: `src/guestTicketPresentation.test.ts`
- Modify: `src/publicApi.ts`
- Modify: `src/pages/GuestPortal.tsx`

- [ ] **Step 1: Write failing presentation assertions**

Assert the page stores `qrExpiresAt`, assigns `result.expiresAt || 0`, schedules a timeout from `qrExpiresAt - Date.now() - 1_500`, and no longer uses `setInterval` for QR refresh.

```ts
assert.match(page, /const \[qrExpiresAt, setQrExpiresAt\] = useState\(0\);/);
assert.match(page, /setQrExpiresAt\(result\.expiresAt \|\| 0\);/);
assert.match(page, /qrExpiresAt - Date\.now\(\) - 1_500/);
```

- [ ] **Step 2: Verify RED**

Run: `node --import tsx --test src/guestTicketPresentation.test.ts`

Expected: missing `qrExpiresAt` and expiration scheduling assertions fail.

- [ ] **Step 3: Implement expiration-driven refresh**

Change `fetchTicketQr` response typing to `expiresAt: number | null`. Store the returned expiration. Use one effect to request the initial token and a second effect to schedule `refreshTicketQr` 1.5 seconds before expiration, with a minimum delay of 500 milliseconds. Clear the expiration on errors, exit, invalidation, and screenshot shielding.

```ts
const delay = Math.max(qrExpiresAt - Date.now() - 1_500, 500);
const timer = window.setTimeout(() => { void refreshTicketQr(); }, delay);
return () => window.clearTimeout(timer);
```

- [ ] **Step 4: Verify GREEN**

Run: `node --import tsx --test src/guestTicketPresentation.test.ts server/ticketQrPolicy.test.ts`

Expected: all focused tests pass.

### Task 3: Add safe shield recovery and live watermark time

**Files:**
- Modify: `src/guestTicketPresentation.test.ts`
- Modify: `src/pages/GuestPortal.tsx`
- Modify: `src/store.ts`
- Modify: `server/index.ts`

- [ ] **Step 1: Write failing recovery and watermark assertions**

Assert that shield activation clears both QR token and expiry, the overlay contains a `重新获取动态二维码` action, the action calls `restoreShieldedCredential`, and the watermark label contains `watermarkClock`.

```ts
assert.match(page, /setQrExpiresAt\(0\);/);
assert.match(page, /restoreShieldedCredential/);
assert.match(page, /重新获取动态二维码/);
assert.match(page, /ticketWatermarkLabel = .*watermarkClock/);
```

- [ ] **Step 2: Verify RED**

Run: `node --import tsx --test src/guestTicketPresentation.test.ts`

Expected: recovery action and live watermark assertions fail.

- [ ] **Step 3: Implement recovery and watermark**

Move the shield listener effect after `refreshTicketQr` so it can share that function. Add `shieldRestoring` and a recovery callback that keeps the black overlay active, fetches a fresh token, and removes the overlay only when a token was returned. Add a one-second `watermarkClock` timer while the success card is visible. Change code defaults for `qrCodeRefreshInterval` from 30 to 10 while leaving automatic refresh enabled.

```ts
const restoreShieldedCredential = async () => {
  setShieldRestoring(true);
  const restored = await refreshTicketQr();
  if (restored) setScreenshotShielded(false);
  setShieldRestoring(false);
};
```

- [ ] **Step 4: Verify GREEN**

Run: `node --import tsx --test src/guestTicketPresentation.test.ts server/ticketQrPolicy.test.ts src/guestTicketSessionSettings.test.ts`

Expected: all focused tests pass.

### Task 4: Run complete local quality gates

**Files:**
- Verify all modified code and tests.

- [ ] **Step 1: Run the full suite**

Run: `npm test`

Expected: all prior 396 tests plus the new boundary/presentation assertions pass with zero failures.

- [ ] **Step 2: Run lint and production builds**

Run: `npm run lint && npm run build:all`

Expected: both commands exit zero.

- [ ] **Step 3: Inspect the exact source diff**

Confirm only the QR policy, guest presentation, API typing, defaults, tests, and design/plan files changed. The repository has no Git HEAD, so use explicit checksum and file comparison instead of creating a misleading commit.

### Task 5: Backup and deploy the application

**Files:**
- Update: `/opt/Verify`
- Use: `scripts/backup.sh`
- Use: `scripts/deploy.sh`

- [ ] **Step 1: Record pre-deploy invariants**

Record an irreversible digest of sorted account ID/status/password-hash tuples and counts for users, events, signees, tickets, and verify records. Record the current three QR settings without printing any credential.

- [ ] **Step 2: Create and validate a fresh rollback backup**

Create an explicitly named source/database/image backup with retention cleanup disabled. Validate all gzip archives, confirm `.env` is absent, and tag the current healthy image.

- [ ] **Step 3: Preview and sync only planned files**

Use checksum-mode rsync without `--delete`. Review the dry-run list before performing the transfer.

- [ ] **Step 4: Run the production deployment script**

Run `BACKUP_RETENTION_DAYS=36500 scripts/deploy.sh`. Stop on backup, test, lint, build, compose, or health failure.

### Task 6: Enable settings and verify production

**Files:**
- Update only `app_state.data.settings.ticketWatermark`
- Update only `app_state.data.settings.autoRefreshQrCode`
- Update only `app_state.data.settings.qrCodeRefreshInterval`

- [ ] **Step 1: Update settings under a database row lock**

Inside one transaction, select `app_state` row 1 `FOR UPDATE`, parse the state, set watermark `true`, automatic refresh `true`, and interval `10`, then replace the same JSON row. Insert one audit entry without credentials or personal data.

- [ ] **Step 2: Verify deployed policy behavior**

Inside the running application image, use a dummy secret and ticket ID to prove current-slot acceptance, previous-slot acceptance at 1.5 seconds, and rejection at 2.001 seconds. Do not create or scan a real ticket.

- [ ] **Step 3: Run public and browser smoke tests**

Verify public state exposes the new settings, guest portal HTTP and browser rendering succeed, the new overlay/recovery text exists in the deployed bundle, console errors are zero, hidden-file protection remains active, and sensitive API responses remain `private, no-store`.

- [ ] **Step 4: Prove invariants and runtime health**

Recompute account and business-count digests, verify both local health ports, container hardening, zero restarts/OOM, recent application/proxy errors, source checksums, and the unchanged SSH ControlMaster.

- [ ] **Step 5: Report residual limitation**

State clearly that browser black-screen detection is best effort, while replay resistance is server-enforced. Provide backup paths, rollback image, modified files, test totals, and remaining account-password exception.

