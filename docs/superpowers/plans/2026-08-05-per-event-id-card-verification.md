# Per-Event ID Card Verification Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add disabled-by-default, per-event Tencent Cloud ID-card/name verification that checks each completed form row asynchronously and enforces server-signed results at every identity write boundary.

**Architecture:** A server-only provider and verification service issue 15-minute HMAC receipts bound to the event, subject, and actor. Shared client state triggers debounced row checks and keeps opaque receipts only in memory; final server writes compare the latest event policy and accept only unchanged historical identities or valid receipts. Tencent calls always occur before database transactions, and an event with verification disabled keeps the existing local-format-only behavior.

**Tech Stack:** React 19, TypeScript 5.8, Express 4, MySQL JSON state, Node crypto, `tencentcloud-sdk-nodejs-faceid`, Node test runner, Vite 6, Tailwind CSS.

---

## Repository and execution note

The Verify tree is currently untracked inside the parent Git repository and has no meaningful project commit history. Do not initialize a new repository or create misleading partial commits. Treat each passing focused test group as the checkpoint that normally follows a commit, and preserve every unrelated workspace file.

## File structure

### New server units

- `server/identityVerificationProvider.ts`: provider-neutral types, disabled provider, Tencent result mapping.
- `server/tencentIdentityVerificationProvider.ts`: server-only FaceID SDK adapter and timeout handling.
- `server/identityVerificationReceipt.ts`: normalized-subject digest, signed receipt issue/verify, actor binding.
- `server/identityVerificationService.ts`: event-aware batching, concurrency, cache, and safe outcomes.
- `server/identityVerificationWritePolicy.ts`: event-toggle authorization and final new/changed identity enforcement.
- `server/identityVerificationRoutes.ts`: authenticated and exhibitor-session verification handlers.
- Matching `*.test.ts` files for every unit.

### New client units

- `src/identityVerificationTypes.ts`: client status/result types.
- `src/identityVerificationReceipts.ts`: expiring in-memory receipt registry for authenticated saves.
- `src/identityVerificationClientPolicy.ts`: pure trigger, generation, and stale-response rules.
- `src/hooks/useIdentityVerification.ts`: debounce, abort, and async request lifecycle.
- `src/components/IdentityVerificationStatus.tsx`: shared accessible row feedback.
- Matching policy and source-contract tests.

### Existing integration files

- `server/index.ts`, `server/exhibitorSubmission.ts`, `server/exhibitorImportPolicy.ts`.
- `src/store.ts`, `src/api.ts`, `src/publicApi.ts`.
- `src/pages/Events.tsx`, `src/pages/SignInManagement.tsx`, `src/pages/Tickets.tsx`, `src/pages/ExhibitorPortal.tsx`.
- `src/components/ExhibitorImportModal.tsx`.
- `.env.example`, `docker-compose.yml`, `package.json`, `package-lock.json`, `PROJECT_CONTEXT.md`.

### Task 1: Provider-neutral domain and signed receipts

**Files:**
- Create: `server/identityVerificationProvider.ts`
- Create: `server/identityVerificationProvider.test.ts`
- Create: `server/identityVerificationReceipt.ts`
- Create: `server/identityVerificationReceipt.test.ts`

- [ ] **Step 1: Write failing provider-result tests**

Test `mapTencentIdentityResult()` with `0`, `-1`, `-2`, `-3`, `-5`, `-4`, `-6`, and `-7`, and assert the disabled provider reports `configured === false` and throws no raw credential or subject data.

```ts
assert.equal(mapTencentIdentityResult('0').outcome, 'verified');
assert.equal(mapTencentIdentityResult('-1').outcome, 'mismatched');
assert.equal(mapTencentIdentityResult('-7').outcome, 'unavailable');
assert.equal(createDisabledIdentityVerificationProvider().configured, false);
```

- [ ] **Step 2: Write failing receipt tests**

Cover exact subject normalization, no plaintext in tokens, valid same-actor verification, and rejection of tampered, expired, cross-event, cross-actor, and changed-subject tokens.

```ts
const token = issueIdentityVerificationReceipt({
  secret: 'r'.repeat(48), eventId: 'evt-1', actorBinding: 'user:u1',
  name: ' 张三 ', idNumber: '11010519491231002x', provider: 'tencent_faceid', nowMs: 1000,
});
assert.equal(token.includes('张三'), false);
assert.equal(verifyIdentityVerificationReceipt({
  token, secret: 'r'.repeat(48), eventId: 'evt-1', actorBinding: 'user:u1',
  name: '张三', idNumber: '11010519491231002X', nowMs: 2000,
}).valid, true);
```

- [ ] **Step 3: Run the tests and confirm RED**

Run:

```bash
node --import tsx --test server/identityVerificationProvider.test.ts server/identityVerificationReceipt.test.ts
```

Expected: module-not-found failures for the new production files.

- [ ] **Step 4: Implement provider types and receipt policy**

Define the fixed outcomes and provider interface from the design. Normalize names with `trim().normalize('NFC')`, normalize ID numbers with trim/uppercase, create an HMAC-SHA256 subject digest, and sign a versioned base64url JSON payload with `crypto.createHmac`. Use `crypto.timingSafeEqual` for signature comparison and a fixed 15-minute expiry.

```ts
export type IdentityVerificationOutcome = 'verified' | 'mismatched' | 'invalid_id' | 'invalid_name' | 'not_found' | 'unavailable';
export interface IdentityVerificationProvider {
  readonly name: 'disabled' | 'tencent_faceid';
  readonly configured: boolean;
  verify(input: { name: string; idNumber: string }, signal: AbortSignal): Promise<IdentityVerificationResult>;
}
```

- [ ] **Step 5: Run focused tests and confirm GREEN**

Run the Step 3 command. Expected: all provider and receipt tests pass with zero failures.

### Task 2: Verification service with cache and bounded concurrency

**Files:**
- Create: `server/identityVerificationService.ts`
- Create: `server/identityVerificationService.test.ts`

- [ ] **Step 1: Write failing service tests**

Cover disabled-event local-only results, passport local-only results, one provider call for duplicate subjects, independent row outcomes, maximum eight simultaneous calls, 15-minute verified cache reuse, safe timeout handling, and receipt actor/event binding.

```ts
const result = await service.verifySubjects({
  enabled: true, eventId: 'evt-1', actorBinding: 'user:u1',
  subjects: [{ clientRef: 'r1', name: '张三', idType: 'idcard', idNumber: '11010519491231002X' }],
});
assert.equal(result[0].status, 'verified');
assert.ok(result[0].receipt);
```

- [ ] **Step 2: Run the service test and confirm RED**

Run:

```bash
node --import tsx --test server/identityVerificationService.test.ts
```

Expected: module-not-found failure.

- [ ] **Step 3: Implement the service**

Validate a maximum of 50 subjects per call, deduplicate by normalized name/ID, use an in-memory HMAC-keyed success cache, map provider failures to safe per-row results, and run a small promise worker pool with concurrency eight. Return receipts only for `verified` outcomes.

- [ ] **Step 4: Run the service tests and confirm GREEN**

Run the Step 2 command. Expected: all service tests pass and observed maximum concurrency is eight.

### Task 3: Event toggle authorization and final write policy

**Files:**
- Create: `server/identityVerificationWritePolicy.ts`
- Create: `server/identityVerificationWritePolicy.test.ts`
- Modify: `src/store.ts`

- [ ] **Step 1: Write failing event-policy tests**

Assert missing flags mean false, new non-super-admin events are forced false, existing non-super-admin flags are preserved, super-admin enabling fails when the provider is unconfigured, and disabling always succeeds.

- [ ] **Step 2: Write failing identity-diff enforcement tests**

Use fixtures containing nested exhibitors, signees, and tickets. Assert:

- existing unchanged unverified identities remain writable;
- new/changed ID-card identities require a matching receipt when enabled;
- passports require only existing local normalization;
- one receipt may authorize a new exhibitor and duplicate main signee;
- incoming client-authored verification metadata is ignored;
- server-authored metadata is preserved for unchanged verified subjects;
- changed name, ID number, or document type invalidates metadata.

- [ ] **Step 3: Run the policy test and confirm RED**

Run:

```bash
node --import tsx --test server/identityVerificationWritePolicy.test.ts
```

Expected: module-not-found failure.

- [ ] **Step 4: Implement event and record policy**

Export `applyEventIdentityVerificationControl()` and `enforceIdentityVerificationForStateWrite()`. Compare identities by stable record ID and normalized subject. Throw safe status-bearing errors with status 409 for missing/expired receipts and 503 only for provider configuration attempts.

Add optional fields to client types:

```ts
type IdentityVerificationMetadata = { status: 'verified'; provider: 'tencent_faceid'; verifiedAt: string };
// Event
identityVerificationEnabled?: boolean;
// Exhibitor, Signee, TicketRecord
identityVerification?: IdentityVerificationMetadata;
```

- [ ] **Step 5: Run policy tests and confirm GREEN**

Run the Step 3 command. Expected: all tests pass.

### Task 4: Authenticated and exhibitor-session verification routes

**Files:**
- Create: `server/identityVerificationRoutes.ts`
- Create: `server/identityVerificationRoutes.test.ts`
- Modify: `server/index.ts`

- [ ] **Step 1: Write failing route tests**

Build injected Express handlers and assert:

- `events` permission allows exhibitor context;
- `events`, `sign_in`, or `data_cleaning` allows signee context;
- `tickets` allows ticket contexts;
- missing permissions return 403 before provider use;
- missing event returns 404;
- disabled event returns `local_only` without provider use;
- valid exhibitor session is bound to its own event/exhibitor;
- invalid/expired session returns 401;
- requests over 50 subjects return 400;
- response headers prevent sensitive caching.

- [ ] **Step 2: Run route tests and confirm RED**

Run:

```bash
node --import tsx --test server/identityVerificationRoutes.test.ts
```

Expected: module-not-found failure.

- [ ] **Step 3: Implement injected handlers**

Expose handler factories that receive `readState`, the verification service, permission helpers, exhibitor-session lookup, and the existing sensitive-response privacy helper. Register:

```ts
app.post('/api/events/:eventId/identity-verifications', requireAuth, rateLimitWrite, authenticatedIdentityVerificationHandler);
app.post('/api/public/events/:eventId/exhibitor-identity-verifications', rateLimitPublic, exhibitorIdentityVerificationHandler);
```

Use actor bindings `user:<stored id>` and an HMAC of the exhibitor session ID.

- [ ] **Step 4: Run route tests and confirm GREEN**

Run the Step 2 command. Expected: all route tests pass.

### Task 5: Enforce receipts in full-state saves and protect the event flag

**Files:**
- Modify: `server/index.ts`
- Modify: `server/workflowHardeningIntegration.test.ts`
- Create: `server/identityVerificationStateRoute.test.ts`

- [ ] **Step 1: Add failing source and integration tests**

Assert `/api/state` reads `_identityVerificationReceipts` only as transient input, applies event flag authorization before persistence, enforces identities after the merged next state is known, strips receipts and client-authored metadata, and performs no provider call inside `withTransaction`.

- [ ] **Step 2: Run the focused tests and confirm RED**

Run:

```bash
node --import tsx --test server/identityVerificationStateRoute.test.ts server/workflowHardeningIntegration.test.ts
```

Expected: assertions for the missing policy integration fail.

- [ ] **Step 3: Integrate the write policy**

Inside the state transaction:

1. Normalize event flags with `applyEventIdentityVerificationControl()` before ownership normalization.
2. Build the final merged state exactly once.
3. Call `enforceIdentityVerificationForStateWrite()` with the locked existing state, final next state, refreshed actor, and transient receipt list.
4. Persist the returned sanitized state.

Do not call the provider from this route. The verification endpoint already issued receipts outside the transaction.

- [ ] **Step 4: Run focused tests and confirm GREEN**

Run the Step 2 command. Expected: all tests pass.

### Task 6: Enforce public submission, guest-ticket, and exhibitor import boundaries

**Files:**
- Modify: `server/exhibitorSubmission.ts`
- Modify: `server/exhibitorSubmission.test.ts`
- Modify: `server/exhibitorImportPolicy.ts`
- Modify: `server/exhibitorImportPolicy.test.ts`
- Modify: `server/index.ts`
- Modify: `server/workflowHardeningIntegration.test.ts`

- [ ] **Step 1: Add failing boundary tests**

Cover enabled/disabled events for:

- exhibitor attendee submission with receipts bound to the current exhibitor session;
- atomic exhibitor import with authenticated receipts and source-row errors;
- public guest-ticket creation with a provider check before the transaction;
- switch-off during an in-flight check allowing latest local validation;
- switch-on after an unverified request returning 409;
- provider/network calls never occurring between locked read/write operations.

- [ ] **Step 2: Run focused tests and confirm RED**

Run:

```bash
node --import tsx --test server/exhibitorSubmission.test.ts server/exhibitorImportPolicy.test.ts server/workflowHardeningIntegration.test.ts
```

Expected: new verification assertions fail.

- [ ] **Step 3: Extend normalized policy inputs**

Allow the submission and import policies to accept a verified-subject matcher. Require a match only for new ID-card rows when the latest event flag is true. Author verification metadata only after a match.

- [ ] **Step 4: Split public provider calls from transactions**

For `/api/public/guest-ticket`, perform local validation and an unlocked event-policy read, call the provider if needed, then start the transaction and re-check the latest flag/duplicates before writing. For exhibitor submission/import, validate submitted receipts without a network call inside the lock.

- [ ] **Step 5: Run focused tests and confirm GREEN**

Run the Step 2 command. Expected: all boundary tests pass.

### Task 7: Client API, receipt registry, and pure row policy

**Files:**
- Create: `src/identityVerificationTypes.ts`
- Create: `src/identityVerificationReceipts.ts`
- Create: `src/identityVerificationClientPolicy.ts`
- Create: `src/identityVerificationClientPolicy.test.ts`
- Modify: `src/api.ts`
- Modify: `src/publicApi.ts`
- Modify: `src/cachePrivacyPolicy.test.ts`

- [ ] **Step 1: Write failing client-policy tests**

Test subject readiness, generation increments, stale-response rejection, local-only document types, receipt expiry pruning, and memory-only behavior.

- [ ] **Step 2: Run the policy test and confirm RED**

Run:

```bash
node --import tsx --test src/identityVerificationClientPolicy.test.ts src/cachePrivacyPolicy.test.ts
```

Expected: missing-module and missing-cache-redaction failures.

- [ ] **Step 3: Implement client primitives and API calls**

Add:

```ts
verifyEventIdentities(eventId, context, subjects)
verifyExhibitorIdentities(eventId, exhSessionToken, subjects)
registerIdentityVerificationReceipt(receipt, expiresAt)
identityVerificationReceiptsForSave()
```

`getCurrentState()` adds `_identityVerificationReceipts` from the memory registry, while local cache sanitization explicitly removes that field. `importExhibitors()` accepts a receipt array. `submitExhibitorPortal()` accepts receipt tokens separately from attendee records.

- [ ] **Step 4: Run focused tests and confirm GREEN**

Run the Step 2 command. Expected: all tests pass and cached state contains no receipts.

### Task 8: Shared debounce hook and status component

**Files:**
- Create: `src/hooks/useIdentityVerification.ts`
- Create: `src/components/IdentityVerificationStatus.tsx`
- Create: `src/identityVerificationPresentation.test.ts`

- [ ] **Step 1: Write failing source-contract tests**

Assert the hook uses a 600 ms timer, `AbortController`, stable `clientRef`, generation checking, IME composition input, and receipt callback. Assert the component exposes accessible checking, verified, definite failure, and unavailable messages without fixed widths.

- [ ] **Step 2: Run and confirm RED**

Run:

```bash
node --import tsx --test src/identityVerificationPresentation.test.ts
```

Expected: missing files fail.

- [ ] **Step 3: Implement the hook and presentation**

The hook receives event flag, event ID, context, subject, composing state, and a request function. It aborts on dependency changes, debounces 600 ms, immediately rechecks when passed an incrementing blur signal, rejects stale responses, registers receipts for authenticated saves, and returns status/message/pending count.

The status component uses `aria-live="polite"`, `LoaderCircle`, `CheckCircle2`, and `AlertCircle`; it never displays the full identity number.

- [ ] **Step 4: Run and confirm GREEN**

Run the Step 2 command. Expected: all presentation tests pass.

### Task 9: Activity switch, exhibitor editor, and exhibitor import UI

**Files:**
- Modify: `src/pages/Events.tsx`
- Modify: `src/components/ExhibitorImportModal.tsx`
- Modify: `src/adminMobileQuickOperations.test.ts`
- Modify: `src/eventsMutationFeedback.test.ts`
- Modify: `src/exhibitorImportUiContract.test.ts`

- [ ] **Step 1: Write failing UI contract tests**

Assert:

- event create/edit provides a super-admin-only per-event toggle with default false;
- the exhibitor contact fields mount the shared verifier when enabled;
- save waits for current verification and keeps the modal open on failure;
- one receipt covers exhibitor and main signee;
- import preview starts chunked checks only after local parsing succeeds;
- progress and row-specific failures are visible on mobile and desktop;
- disabled activities use only existing `ID_REGEX` validation.

- [ ] **Step 2: Run focused tests and confirm RED**

Run:

```bash
node --import tsx --test src/adminMobileQuickOperations.test.ts src/eventsMutationFeedback.test.ts src/exhibitorImportUiContract.test.ts
```

Expected: new identity-verification assertions fail.

- [ ] **Step 3: Implement activity and exhibitor integration**

Add the flag to new-event state and event editing. Track contact-name IME composition, blur generation, and current verifier status. Disable only the final save while the current contact is checking/failed; other inputs remain editable. Register the verified receipt before `saveNow()`.

In the import modal, chunk ID-card rows by 50, show `已核验 X/Y`, retain local row errors, attach returned receipt tokens to `importExhibitors()`, and keep the existing all-or-nothing final API.

- [ ] **Step 4: Run focused tests and confirm GREEN**

Run the Step 2 command. Expected: all tests pass.

### Task 10: Sign-in management integration

**Files:**
- Modify: `src/pages/SignInManagement.tsx`
- Create: `src/signInIdentityVerification.test.ts`

- [ ] **Step 1: Write failing contract tests**

Assert new/changed ID-card subjects verify immediately, other document types remain local-only, status/check-in/delete operations do not mount or call verification, and drafts survive failures.

- [ ] **Step 2: Run and confirm RED**

Run:

```bash
node --import tsx --test src/signInIdentityVerification.test.ts
```

Expected: identity-verifier assertions fail.

- [ ] **Step 3: Integrate the shared hook and status**

Select the current event flag, add composition/blur handling to name and ID inputs, register successful receipts, and block only the add/edit save when enabled and not verified.

- [ ] **Step 4: Run and confirm GREEN**

Run the Step 2 command. Expected: all tests pass.

### Task 11: Ticket add, edit, and import integration

**Files:**
- Modify: `src/pages/Tickets.tsx`
- Create: `src/ticketIdentityVerification.test.ts`
- Modify: `src/utils/ticketImport.test.ts`

- [ ] **Step 1: Write failing ticket tests**

Assert add/edit checks start while phone/date/photo remain editable, unchanged identities reuse metadata, import verifies in chunks with progress, failed rows prevent the atomic save, and lookup/check-in paths remain untouched.

- [ ] **Step 2: Run and confirm RED**

Run:

```bash
node --import tsx --test src/ticketIdentityVerification.test.ts src/utils/ticketImport.test.ts
```

Expected: new assertions fail.

- [ ] **Step 3: Integrate add/edit forms**

Use one verifier instance for add and one for the selected edit draft. Reset verification when event/name/type/number changes. On submit while checking, show `等待身份核验` and continue only after a verified result; on failure preserve the form.

- [ ] **Step 4: Integrate ticket import**

After existing mapping and duplicate checks, verify all `idcard` rows in 50-row chunks, display aggregate progress, register returned receipts, and call the existing state save only after every row passes.

- [ ] **Step 5: Run and confirm GREEN**

Run the Step 2 command. Expected: all ticket tests pass.

### Task 12: Exhibitor Portal row-by-row integration

**Files:**
- Modify: `src/pages/ExhibitorPortal.tsx`
- Modify: `src/publicApi.ts`
- Create: `src/exhibitorPortalIdentityVerification.test.ts`

- [ ] **Step 1: Write failing portal tests**

Assert every non-empty attendee row has an independent state, the next row remains editable during a check, stale responses are ignored, CSV/XLSX rows join the same queue, final submit waits for pending rows, receipts are sent separately, and closing the event switch restores local validation.

- [ ] **Step 2: Run and confirm RED**

Run:

```bash
node --import tsx --test src/exhibitorPortalIdentityVerification.test.ts
```

Expected: identity-verification assertions fail.

- [ ] **Step 3: Implement a row component/controller**

Extract the attendee identity inputs into a keyed child component so each row may safely own one hook. Pass receipt/status changes to a parent map keyed by a stable draft row ID. Do not key by array index after deletion.

- [ ] **Step 4: Enforce final portal submission**

When enabled, keep the draft editable, wait for pending rows, focus the first failure, and send all verified receipt tokens next to the attendee array. When disabled, omit receipts and keep the current submission behavior.

- [ ] **Step 5: Run and confirm GREEN**

Run the Step 2 command. Expected: all portal tests pass.

### Task 13: Tencent adapter and deployment configuration

**Files:**
- Modify: `package.json`
- Modify: `package-lock.json`
- Create: `server/tencentIdentityVerificationProvider.ts`
- Create: `server/tencentIdentityVerificationProvider.test.ts`
- Modify: `.env.example`
- Modify: `docker-compose.yml`
- Modify: `scripts/scriptSafety.test.ts`

- [ ] **Step 1: Write failing adapter/config tests**

Mock the SDK client constructor and assert exact `IdCardVerification({ IdCard, Name })`, no region requirement, eight-second timeout, safe error mapping, and no call when credentials/provider mode are absent. Assert Compose passes optional variables without embedding values and the browser build has no Tencent SDK import.

- [ ] **Step 2: Run and confirm RED**

Run:

```bash
node --import tsx --test server/tencentIdentityVerificationProvider.test.ts scripts/scriptSafety.test.ts
```

Expected: adapter/config assertions fail.

- [ ] **Step 3: Install the reviewed product SDK**

Run:

```bash
npm install tencentcloud-sdk-nodejs-faceid@4.1.283 --save
```

Expected: only package manifests and dependency tree change; no lifecycle scripts are needed in production because Docker continues using `--ignore-scripts`.

- [ ] **Step 4: Implement the Tencent adapter and config**

Import only `faceid.v20180301.Client`, read credentials on the server, set POST and request timeout, map `Result`, retain `RequestId`, and redact all other error details. Add optional Compose pass-through variables and safe example values.

- [ ] **Step 5: Run focused tests and confirm GREEN**

Run the Step 2 command. Expected: all tests pass.

### Task 14: Full regression, browser verification, and documentation

**Files:**
- Modify: `PROJECT_CONTEXT.md`
- Modify: focused contract tests if final browser evidence reveals a real regression

- [ ] **Step 1: Run every automated check**

Run:

```bash
npm test
npm run lint
npm run build:all
```

Expected: every test passes, TypeScript exits zero, Vite reports a successful build, and server TypeScript exits zero.

- [ ] **Step 2: Run read-only browser scenarios**

Use Playwright at 390×844 and 1440×900 with intercepted APIs for both event modes. Verify:

- disabled mode makes no verification request and keeps current save behavior;
- enabled mode shows independent row spinners and allows the next row to be edited;
- stale first response cannot mark changed data as verified;
- ticket add/edit and exhibitor rows show correct states;
- import progress and failures remain reachable;
- switch controls are super-admin-only;
- no horizontal overflow, console error, or console warning.

- [ ] **Step 3: Run secret and bundle scans**

Search source/dist for credential values and verify the Tencent package exists only in the server dependency graph. Search test logs for the fixture names/ID numbers to ensure production logging paths never print subjects.

- [ ] **Step 4: Update project context**

Record the provider architecture, per-event default-off rule, covered workflows, test totals, browser dimensions, and the fact that no credential is configured and no Tencent request is possible in production yet.

### Task 15: Safe production deployment and final evidence

**Files:**
- Remote reviewed files only under `/opt/Verify`

- [ ] **Step 1: Reconfirm production baseline read-only**

Using the existing ControlMaster, check exact directory `/opt/Verify`, container/image identity, ports, health, recent logs, public routes, current aggregate counts, event flag values, and full-state SHA-256 without printing secrets or PII.

- [ ] **Step 2: Create and validate rollback backup**

Run `/opt/Verify/scripts/backup.sh`, retain its exact output directory, and run `gzip -t` on every compressed archive.

- [ ] **Step 3: Sync only reviewed files**

Use an explicit file list and checksum dry-run. Never sync `.env`, local browser output, `node_modules`, `dist`, database data, images, or another project.

- [ ] **Step 4: Deploy through the project entrypoint**

Run `/opt/Verify/scripts/deploy.sh` and wait for its isolated tests, lint, build, container replacement, and health checks to finish.

- [ ] **Step 5: Verify behavior-preserving production state**

Confirm:

- container healthy, zero restarts/OOM, non-root, read-only, localhost-bound;
- loopback health 200, public `/` and `/api/public-state` 200, public health intentional 404;
- unauthorized verification and write probes return 401/403;
- all event verification flags false or absent;
- provider reports unconfigured/disabled without exposing credential presence details publicly;
- no Tencent outbound request or verification audit exists;
- aggregate data and normalized pre/post state hash are unchanged;
- new assets return 200 and contain expected UI markers;
- runtime error matches remain zero;
- both rollback backups validate;
- the SSH ControlMaster is still running.

- [ ] **Step 6: Apply verification-before-completion**

Read the `superpowers:verification-before-completion` skill and rerun fresh full tests plus the final production health/data/control-master checks before reporting completion.
