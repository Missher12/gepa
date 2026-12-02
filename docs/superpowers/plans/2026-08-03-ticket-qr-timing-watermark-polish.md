# Ticket QR Timing and Watermark Polish Implementation Plan

**Goal:** Repair continuous ten-second guest QR rotation and refine the live-time watermark without changing ticket or scanner behavior.

**Architecture:** Add a server-derived relative refresh delay beside the existing absolute expiry, schedule client refreshes from a local deadline, render a presentation-only countdown, retry transient failures, and reduce the watermark density. Preserve the HMAC token format and scanner grace policy.

**Tech stack:** TypeScript, Node.js test runner, Express, React, Vite, Docker Compose, MySQL, Playwright CLI.

### Task 1: Define the server timing contract

**Files:** `server/ticketQrPolicy.test.ts`, `server/ticketQrPolicy.ts`, `server/index.ts`

- [ ] Add failing tests for next boundary, relative post-boundary delay, minimum delay, and disabled refresh.
- [ ] Run the focused test and confirm it fails for the missing timing helper.
- [ ] Implement the timing helper and return `expiresAt` plus `refreshAfterMs` from `/api/public/ticket-qr`.
- [ ] Run the focused test and confirm all QR policy tests pass.

### Task 2: Make browser refresh continuous and observable

**Files:** `src/guestTicketPresentation.test.ts`, `src/publicApi.ts`, `src/pages/GuestPortal.tsx`

- [ ] Replace the old early-expiry test with failing assertions for `refreshAfterMs`, `qrRefreshAt`, local one-shot scheduling, countdown copy, and two-second transient retry.
- [ ] Run the focused presentation test and confirm the new assertions fail.
- [ ] Extend the response type and implement local-deadline scheduling, visible countdown state, and transient retry.
- [ ] Clear timing state on invalidation, shield activation, exit, and QR errors.
- [ ] Run focused client and server tests and confirm they pass.

### Task 3: Refine the live-time watermark

**Files:** `src/guestTicketPresentation.test.ts`, `src/pages/GuestPortal.tsx`

- [ ] Add failing assertions for six marks, two columns, low opacity, lighter type, and removal of the thirty-row bold treatment.
- [ ] Implement separate identity and time labels in the sparse watermark layout while retaining QR stacking priority.
- [ ] Run the focused presentation test and confirm it passes.

### Task 4: Verify locally

- [ ] Run the full test suite.
- [ ] Run lint and client/server production builds.
- [ ] Use a mocked browser flow to watch multiple countdown cycles, verify token changes, inspect the watermark, and confirm zero console errors.
- [ ] Review exact changed paths and ensure there are no unrelated edits.

### Task 5: Backup and deploy production

- [ ] Record pre-deploy account digests, business collection counts/digests, settings, container state, and current image.
- [ ] Create and validate a fresh rollback backup; tag the current healthy image.
- [ ] Dry-run and then sync only the planned source, tests, and documentation without deletion.
- [ ] Run the production deployment script with retention cleanup disabled.

### Task 6: Verify production and invariants

- [ ] Verify container health, non-root runtime, restart/OOM state, HTTP health, QR response timing contract, and deployed bundle markers.
- [ ] Run a browser smoke test and confirm normal rendering, the ten-second dynamic-code copy, refined watermark, and zero console errors.
- [ ] Recompute account and business-data invariants and confirm no change.
- [ ] Inspect recent application/proxy errors and confirm the SSH ControlMaster remains open.
- [ ] Record rollback artifacts and report the completed result.

