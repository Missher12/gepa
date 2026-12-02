# Verify Authentication and State Hardening Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Remove public ticket-status disclosure, revoke stale password sessions, preserve local edits during state synchronization, and reject unsafe persisted image references.

**Architecture:** Add focused pure policies for ticket status, session versions, client refresh/deletion acknowledgement, and persisted image references. Keep Express routes and the React store as adapters so the existing login, guest portal, and admin workflows remain intact.

**Tech Stack:** TypeScript, Node test runner, Express 4, React 19, Vite 6, Docker Compose.

## Global Constraints

- Preserve API ports `60020` and `60021`.
- Do not print `.env` values or production business data.
- Holder proof is `idNumber` plus `verifyCode`; staff roles permitted by `canReadTicketPhotoRole` continue to read ticket status.
- Legacy users without `sessionVersion` are version `0`.
- Remote state must not replace local state while a local change is dirty, saving, or newer than the fetch.
- Verify with focused tests, `npm test`, `npm run lint`, `npm run build:all`, deployment script, and live health checks.

---

### Task 1: Ticket Status Ownership Proof

**Files:**
- Modify: `server/ticketPhotoPolicy.ts`
- Modify: `server/ticketPhotoPolicy.test.ts`
- Modify: `server/index.ts`
- Modify: `src/publicApi.ts`
- Modify: `src/pages/GuestPortal.tsx`

**Interfaces:**
- Produce `canReadTicketStatus(ticket, proof, hasAdminRead)`.
- `checkTicketStatus(ticketId, proof)` submits `idNumber` and `verifyCode`.

- [ ] Write failing policy tests for a holder-less status rejection, valid holder proof, and staff-role bypass.
- [ ] Run `node --import tsx --test server/ticketPhotoPolicy.test.ts` and confirm the status policy is absent.
- [ ] Add the minimal policy and require it for both status branches in `/api/public/ticket-status`.
- [ ] Pass the already-held `lookupForm.idNumber` and `verifyCode` from guest status polling.
- [ ] Re-run the focused test and add source-level regression coverage for the route wiring.

### Task 2: Password Session Versioning

**Files:**
- Create: `server/sessionVersionPolicy.ts`
- Create: `server/sessionVersionPolicy.test.ts`
- Modify: `server/index.ts`
- Modify: `src/api.ts`

**Interfaces:**
- Produce `normalizeSessionVersion(value): number`, `nextSessionVersion(value): number`, and `isCurrentSessionVersion(tokenVersion, storedVersion): boolean`.
- Token payload contains `sv`; authenticated user resolution compares it with stored `sessionVersion`.

- [ ] Write failing session-version tests for legacy version `0`, incrementing after a password change, and rejecting a mismatched token version.
- [ ] Run `node --import tsx --test server/sessionVersionPolicy.test.ts` and confirm it fails because the module is absent.
- [ ] Add the policy and include `sv` in signed tokens and verified token data.
- [ ] Increment the version atomically in self-password update and administrator-managed password reset paths.
- [ ] Clear the current client session after a successful self-password update so it reauthenticates with a new token.
- [ ] Re-run the focused tests and add source-level route wiring assertions.

### Task 3: Safe Remote State Application and Cross-Tab Logout

**Files:**
- Create: `src/stateSyncPolicy.ts`
- Create: `src/stateSyncPolicy.test.ts`
- Modify: `src/api.ts`

**Interfaces:**
- Produce `canApplyRemoteState({ fetchGeneration, currentGeneration, saving, dirty }): boolean`.
- Produce `confirmDeletedIds(pending, acknowledged)` that removes only acknowledged IDs.

- [ ] Write failing tests for stale remote data after a local mutation, dirty/save guards, and a newer deletion retained after an earlier save acknowledgement.
- [ ] Run `node --import tsx --test src/stateSyncPolicy.test.ts` and confirm module-not-found.
- [ ] Route all SSE, poll, focus, visibility, and BroadcastChannel state replacement through one guarded apply function.
- [ ] Save a deletion snapshot, update the read version from the server acknowledgement, and confirm only that snapshot.
- [ ] Keep timer and listener references; make logout clear them, close SSE, empty shared arrays, broadcast logout, and navigate sibling tabs to login.
- [ ] Re-run focused policy and source-level tests.

### Task 4: Unified Persisted Image Reference Validation

**Files:**
- Create: `server/imageReferencePolicy.ts`
- Create: `server/imageReferencePolicy.test.ts`
- Modify: `server/index.ts`
- Modify: `server/ticketPhotoPolicy.ts`
- Modify: `server/ticketPhotoPolicy.test.ts`

**Interfaces:**
- Produce `isAllowedImageReference(value)` and `mergeImageReference(incoming, existing)`.

- [ ] Write failing tests for accepted empty/local/HTTPS/raster-data values and rejected HTTP, blob, script, relative, SVG, and oversized values.
- [ ] Run `node --import tsx --test server/imageReferencePolicy.test.ts` and confirm module-not-found.
- [ ] Replace duplicate avatar/stored-image/photo reference checks with the shared policy while preserving explicit image deletion semantics.
- [ ] Re-run focused tests and verify ticket/public photo behavior remains bounded to safe raster data.

### Task 5: Test Path Portability and Release Verification

**Files:**
- Modify: `scripts/scriptSafety.test.ts`

- [ ] Add a regression assertion for converting a script file URL to an executable filesystem path.
- [ ] Replace URL `.pathname` usage with Node's decoded file URL conversion.
- [ ] Run full `npm test`, `npm run lint`, and `npm run build:all` locally.
- [ ] Review all diffs and sync only source changes to `/opt/Verify` after a fresh backup.
- [ ] Run `scripts/deploy.sh`; verify container health, both local health ports, the public ticket-status denial without proof, and clean recent logs.
