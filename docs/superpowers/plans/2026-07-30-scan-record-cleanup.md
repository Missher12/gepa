# Scan Record Cleanup Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add permission-scoped single-record deletion and expired-record cleanup to the scan verification page without changing ticket or attendee entry state.

**Architecture:** A shared pure policy decides record ownership, business-date expiry, and client-visible eligibility. A server service applies that policy to locked state, while dedicated authenticated endpoints perform transactional writes, audit logging, and state broadcasts. The React page calls those endpoints and updates its in-memory records only after success.

**Tech Stack:** TypeScript, Node test runner, Express, MySQL JSON state, React 19, Tailwind CSS, lucide-react.

## Global Constraints

- Failed records may be deleted individually at any time.
- Bulk cleanup removes only records whose linked ticket or event has expired.
- Successful active records and successful orphan records must remain undeletable.
- Deletion must not change ticket `status`, attendee `status`, or any other state collection.
- `all` may delete both record types; `tickets` only ticket records; `events`, `sign_in`, or `data_cleaning` only attendee records; `scan` alone cannot delete.
- The server is authoritative for permission and expiry checks.
- Every successful mutation must create an audit entry and broadcast a state change.
- The current checkout has no baseline Git commit, so do not stage or commit unrelated existing files.

---

### Task 1: Shared Eligibility Policy

**Files:**
- Create: `shared/verifyRecordCleanupPolicy.ts`
- Create: `server/verifyRecordCleanupPolicy.test.ts`

**Interfaces:**
- Produces: `evaluateVerifyRecordDeletion(state, permissions, record, now)` returning `{ allowed, expired, eventId, reason }`.
- Produces: `selectExpiredVerifyRecordIds(state, permissions, eventId, now)` returning `string[]`.
- Produces: `hasVerifyRecordCleanupPermission(permissions)` returning `boolean`.

- [ ] **Step 1: Write failing policy tests**

Cover these exact cases with fixed dates:

```ts
assert.deepEqual(
  evaluateVerifyRecordDeletion(activeState, ['tickets'], failedTicketRecord, now),
  { allowed: true, expired: false, eventId: 'event-active', reason: 'failed' },
);
assert.equal(evaluateVerifyRecordDeletion(activeState, ['tickets'], activeSuccess, now).allowed, false);
assert.equal(evaluateVerifyRecordDeletion(expiredTicketState, ['tickets'], expiredSuccess, now).reason, 'expired');
assert.equal(evaluateVerifyRecordDeletion(expiredAttendeeState, ['events'], attendeeSuccess, now).allowed, true);
assert.equal(evaluateVerifyRecordDeletion(orphanState, ['all'], orphanSuccess, now).reason, 'missing-association');
assert.deepEqual(selectExpiredVerifyRecordIds(mixedState, ['scan'], undefined, now), []);
```

Also assert that Shanghai business date rollover is used and that the optional event filter limits the selected IDs.

- [ ] **Step 2: Run the new tests and verify RED**

Run:

```bash
npm test -- server/verifyRecordCleanupPolicy.test.ts
```

Expected: FAIL because `shared/verifyRecordCleanupPolicy.ts` does not exist.

- [ ] **Step 3: Implement the pure shared policy**

Implement:

```ts
export type VerifyRecordDeletionDecision = {
  allowed: boolean;
  expired: boolean;
  eventId?: string;
  reason: 'failed' | 'expired' | 'active' | 'missing-association' | 'forbidden';
};

export function evaluateVerifyRecordDeletion(
  state: VerifyRecordCleanupState,
  permissions: readonly string[],
  record: VerifyRecordLike,
  now?: Date,
): VerifyRecordDeletionDecision;

export function selectExpiredVerifyRecordIds(
  state: VerifyRecordCleanupState,
  permissions: readonly string[],
  eventId?: string,
  now?: Date,
): string[];
```

Resolve ticket expiry from `entryDateEnd || entryDate`, attendee expiry from `dateEnd || date`, and business date from the linked event's timezone with `Asia/Shanghai` fallback. A failed record is individually allowed after permission checks, but `selectExpiredVerifyRecordIds` includes it only when its linked business period is expired.

- [ ] **Step 4: Run the policy tests and verify GREEN**

Run:

```bash
npm test -- server/verifyRecordCleanupPolicy.test.ts
```

Expected: all policy tests PASS with no warnings.

---

### Task 2: Transaction-Safe Server Mutations and Routes

**Files:**
- Create: `server/verifyRecordCleanupService.ts`
- Create: `server/verifyRecordCleanupService.test.ts`
- Modify: `server/index.ts`
- Create: `server/verifyRecordCleanupRoute.test.ts`

**Interfaces:**
- Consumes: shared policy functions from Task 1.
- Produces: `deleteVerifyRecordFromState(state, permissions, recordId, now)` returning the deleted record or throwing `VerifyRecordCleanupError`.
- Produces: `cleanupExpiredVerifyRecordsFromState(state, permissions, eventId, now)` returning `{ deletedIds, deletedRecords }`.
- Produces: `DELETE /api/check-ins/records/:recordId`.
- Produces: `POST /api/check-ins/records/cleanup`.

- [ ] **Step 1: Write failing service tests**

Test:

```ts
const beforeTicket = structuredClone(state.tickets[0]);
const result = deleteVerifyRecordFromState(state, ['tickets'], 'record-failed', now);
assert.equal(result.id, 'record-failed');
assert.deepEqual(state.tickets[0], beforeTicket);
assert.equal(state.verifyRecords.some(record => record.id === 'record-failed'), false);
```

Also test 403 for `['scan']`, 404 for a missing ID, 409 for an active successful record, batch event filtering, zero-match cleanup, and preservation of tickets, signees, events, and settings.

- [ ] **Step 2: Run service tests and verify RED**

Run:

```bash
npm test -- server/verifyRecordCleanupService.test.ts
```

Expected: FAIL because the service module does not exist.

- [ ] **Step 3: Implement minimal service mutations**

Use one typed error:

```ts
export class VerifyRecordCleanupError extends Error {
  constructor(message: string, public readonly status: 403 | 404 | 409) {
    super(message);
  }
}
```

Only replace `state.verifyRecords`; never mutate another collection. Single deletion uses `evaluateVerifyRecordDeletion`; bulk cleanup uses `selectExpiredVerifyRecordIds`.

- [ ] **Step 4: Run service tests and verify GREEN**

Run:

```bash
npm test -- server/verifyRecordCleanupService.test.ts
```

Expected: all service tests PASS.

- [ ] **Step 5: Write failing route wiring tests**

Statically assert that both dedicated routes:

```ts
app.delete('/api/check-ins/records/:recordId', requireAuth, rateLimitWrite, ...)
app.post('/api/check-ins/records/cleanup', requireAuth, rateLimitWrite, ...)
```

call the service inside `withTransaction`, call `writeStateLocked` only for real mutations, then call `addAudit` and `broadcastStateChange`. Assert the routes do not call generic state deletion.

- [ ] **Step 6: Run route tests and verify RED**

Run:

```bash
npm test -- server/verifyRecordCleanupRoute.test.ts
```

Expected: FAIL because the routes are absent.

- [ ] **Step 7: Add the two Express routes**

Validate `recordId` and optional `eventId` as trimmed strings of at most 128 characters. Pass `(req as any).user.permissions` to the service. Return:

```ts
{ ok: true, deletedIds: string[], deletedCount: number }
```

Use status 403, 404, or 409 from `VerifyRecordCleanupError`. Audit details may contain record ID, record type, event ID, and count, but must not contain `identityInfo`, phone, or ID number.

- [ ] **Step 8: Run policy, service, and route tests**

Run:

```bash
npm test -- server/verifyRecordCleanupPolicy.test.ts server/verifyRecordCleanupService.test.ts server/verifyRecordCleanupRoute.test.ts
```

Expected: all new server tests PASS.

---

### Task 3: Client API and Responsive Scan Controls

**Files:**
- Modify: `src/api.ts`
- Modify: `src/pages/Scan.tsx`
- Create: `src/scanRecordCleanupPresentation.test.ts`

**Interfaces:**
- Consumes: `selectExpiredVerifyRecordIds` and `evaluateVerifyRecordDeletion`.
- Produces: `deleteVerifyRecord(recordId)` and `cleanupExpiredVerifyRecords(eventId?)` in `src/api.ts`.
- Produces: desktop action column, mobile delete control, and responsive bulk cleanup button.

- [ ] **Step 1: Write failing presentation tests**

Assert that `Scan.tsx` contains:

```ts
title="删除核销记录"
title="清理过期记录"
confirmAction(
deleteVerifyRecord(
cleanupExpiredVerifyRecords(
```

Also assert that the desktop empty row `colSpan` matches the new seven-column table and that mobile delete controls use `min-h-11 min-w-11`.

- [ ] **Step 2: Run presentation tests and verify RED**

Run:

```bash
npm test -- src/scanRecordCleanupPresentation.test.ts
```

Expected: FAIL because delete controls and API calls are absent.

- [ ] **Step 3: Add dedicated client API helpers**

After a successful endpoint response, remove every returned ID from `verifyRecordsData`, refresh the private client cache, and dispatch:

```ts
window.dispatchEvent(new CustomEvent('system-settings-changed', {
  detail: { source: 'verify-record-cleanup' },
}));
window.dispatchEvent(new Event('ticket-scanned'));
```

Do not call `recordDelete`, `scheduleSave`, or generic `/state`.

- [ ] **Step 4: Add Scan page deletion behavior**

Compute user permissions from `getUserPerms()`. For each record, show delete only when `evaluateVerifyRecordDeletion(...).allowed` is true. Compute the bulk count with `selectExpiredVerifyRecordIds(...)`.

Single confirmation copy:

```text
确定删除这条核销记录吗？此操作不会修改票券或签到状态。
```

Bulk confirmation copy:

```text
确定清理当前范围内的 N 条过期核销记录吗？此操作不可撤销。
```

Disable controls while a deletion request is in flight, show a success toast, update local `records` from `verifyRecordsData`, clamp pagination to the remaining page count, and preserve records unchanged on failure.

- [ ] **Step 5: Add responsive controls**

Use `Trash2` for per-record deletion and `Eraser` for bulk cleanup. Add a seventh desktop table column. Put the mobile delete icon in the card footer with a 44px target; add the bulk button under the mobile search input. Do not add delete controls to the compact “最近核销” preview.

- [ ] **Step 6: Run presentation and existing mobile tests**

Run:

```bash
npm test -- src/scanRecordCleanupPresentation.test.ts src/adminMobileQuickOperations.test.ts
```

Expected: both test files PASS.

---

### Task 4: Full Verification and Production Deployment

**Files:**
- Verify all changed files.
- Deploy to `/opt/Verify` only after creating a timestamped backup.

**Interfaces:**
- Consumes: all tasks above.
- Produces: tested production container and live API/UI evidence.

- [ ] **Step 1: Run local static checks in the repository's Node environment**

Run:

```bash
npm test
npm run lint
npm run build:all
```

Expected: all tests pass, TypeScript reports no errors, and both client and server builds complete.

- [ ] **Step 2: Review the final diff**

Confirm:

- No credential, private key, phone, or ID value appears in changed files.
- No generic state write was added to the scan page.
- Active successful records cannot be removed.
- Bulk cleanup never includes active failed records.
- Ticket and attendee state remain untouched.

- [ ] **Step 3: Verify the persistent SSH master and back up production**

Check the existing master socket, then create `/opt/Verify-backups/verify-YYYYMMDD-HHMMSS` before copying changed source files.

- [ ] **Step 4: Build and test on the server**

Because host `npm` is unavailable, use the project's Docker build/runtime workflow. Require a green full test run and successful production image build before replacing the healthy container.

- [ ] **Step 5: Deploy and verify online**

Verify:

- container is healthy with zero restarts;
- authenticated no-op cleanup for a nonexistent event returns HTTP 200 with `deletedCount: 0`;
- scanner-only access receives HTTP 403;
- `/scan` renders the cleanup controls for an authorized administrator;
- login, portal, events, tickets, sign-in, and scan routes still render;
- recent container logs contain no new errors.

