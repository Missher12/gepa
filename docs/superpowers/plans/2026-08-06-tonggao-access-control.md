# Tonggao Access-Control Delivery Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add secure, delayed, durable Tonggao access-control delivery for all eligible event-registration people and optionally tickets, with automatic synchronization, manual supplement, cancellation, and operational logs.

**Architecture:** Dedicated encrypted Tonggao configuration tables feed a MySQL outbox. Relevant Verify writes reconcile durable jobs inside the business transaction, while a bounded server worker performs signed vendor HTTPS requests outside the `app_state` lock. A super-admin-only Settings module manages credentials, per-event `ProjectId` mappings, release switches, counters, retries, and logs.

**Tech Stack:** TypeScript, Express, React 19, MySQL 8, Node `crypto`/`fetch`, Tailwind CSS, Node test runner with `tsx`.

---

## File Structure

- `server/tonggaoPolicy.ts`: pure identity eligibility, canonical-person projection, stable provider codes, revision hashes, payload mapping, result classification, and retry rules.
- `server/tonggaoManagedSecrets.ts`: field-bound AES-256-GCM encryption and the one-row credential store.
- `server/tonggaoStore.ts`: additive schema, event configuration, job/attempt persistence, claim recovery, paginated logs, and aggregate counters.
- `server/tonggaoProvider.ts`: fixed-host signature creation and bounded HTTPS adapter for badge, face, and cancellation calls.
- `server/tonggaoService.ts`: event reconciliation, manual supplement, current-revision validation, job execution, and worker lifecycle.
- `server/tonggaoRoutes.ts`: super-admin-only configuration, event, delivery, retry, and supplement handlers.
- `server/tonggaoFaceRoutes.ts`: short-lived provider-audience photo tokens and read-only photo delivery.
- `server/index.ts`: dependency construction, route registration, worker start, and hooks at relevant state-write boundaries.
- `src/api.ts`: typed Tonggao Settings API client.
- `src/components/TonggaoAccessSettings.tsx`: responsive Settings UI.
- `src/pages/Settings.tsx`: access-control module navigation and rendering.
- `PROJECT_CONTEXT.md`, `README.md`, `VERSION`, `VERSION_HISTORY.md`, `package.json`: operational and release documentation.

Every new server module receives a sibling `*.test.ts`. UI behavior receives contract/presentation tests under `src/`.

---

### Task 1: Pure Eligibility, Canonicalization, and Delivery Policy

**Files:**
- Create: `server/tonggaoPolicy.ts`
- Create: `server/tonggaoPolicy.test.ts`

- [ ] **Step 1: Write failing eligibility and canonicalization tests**

Cover mainland-ID metadata enforcement, direct passport/HK-Macau-Taiwan eligibility, imported main-contact deduplication, ticket opt-in, stable non-PII codes, and relevant-field revision changes:

```ts
assert.equal(isTonggaoEligible({ idType: 'idcard' }), false);
assert.equal(isTonggaoEligible({ idType: 'idcard', identityVerification: verified }), true);
assert.equal(isTonggaoEligible({ idType: 'passport', idNumber: 'E12345678' }), true);
assert.equal(isTonggaoEligible({ idType: 'hk_macau_taiwan', idNumber: 'H1234567890' }), true);
assert.deepEqual(projectTonggaoPeople(state, config).map(item => item.canonicalKey), [
  'exhibitor:exh-1:main',
  'signee:usr-2',
]);
assert.doesNotMatch(stableTonggaoCode('event-1', 'signee:usr-2', key), /usr-2|event-1/);
assert.equal(tonggaoRevision(person, destination), tonggaoRevision({ ...person, status: 'signed_in' }, destination));
assert.notEqual(tonggaoRevision(person, destination), tonggaoRevision({ ...person, name: 'Changed' }, destination));
```

- [ ] **Step 2: Run the focused test and verify failure**

Run: `node --import tsx --test server/tonggaoPolicy.test.ts`  
Expected: FAIL because `tonggaoPolicy.ts` does not exist.

- [ ] **Step 3: Implement the pure policy API**

Export exact types and functions:

```ts
export type TonggaoAction = 'upsert' | 'face_update' | 'cancel';
export type TonggaoPopulation = 'event_person' | 'ticket';
export type TonggaoProjectedPerson = {
  canonicalKey: string;
  population: TonggaoPopulation;
  sourceId: string;
  eventId: string;
  code: string;
  revision: string;
  payload: Record<string, unknown>;
  photoReference?: string;
};

export type TonggaoDestination = {
  projectId: string;
  permissionCodes: string[];
  ticketDeliveryEnabled: boolean;
};
export type TonggaoProjectionConfig = TonggaoDestination & {
  eventId: string;
  codeHmacKey: string;
};
export type TonggaoPayloadSource = TonggaoProjectedPerson['payload'];
export type TonggaoHttpResult = {
  httpStatus: number;
  body: unknown;
  transportError?: 'timeout' | 'connection' | 'response_too_large';
};
export type TonggaoClassifiedResult = {
  ok: boolean;
  retryable: boolean;
  safeCode: string;
  safeMessage: string;
  requestId?: string;
};

export function isTonggaoEligible(record: unknown): boolean;
export function projectTonggaoPeople(state: unknown, config: TonggaoProjectionConfig): TonggaoProjectedPerson[];
export function stableTonggaoCode(eventId: string, canonicalKey: string, hmacKey: string): string;
export function tonggaoRevision(person: TonggaoPayloadSource, destination: TonggaoDestination): string;
export function classifyTonggaoResult(input: TonggaoHttpResult): TonggaoClassifiedResult;
export function tonggaoRetryDelayMs(attempt: number, jitterUnit?: number): number | null;
```

Normalize fields with explicit maximum lengths, omit undocumented optional fields, cap each badge payload array at ten, use attendee badge/ticket number for `UserCode`, and never place raw PII in `Code` or `Data`.

- [ ] **Step 4: Run policy tests**

Run: `node --import tsx --test server/tonggaoPolicy.test.ts`  
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add server/tonggaoPolicy.ts server/tonggaoPolicy.test.ts
git commit -m "feat: add Tonggao delivery policy"
```

---

### Task 2: Encrypted Credential Store

**Files:**
- Create: `server/tonggaoManagedSecrets.ts`
- Create: `server/tonggaoManagedSecrets.test.ts`

- [ ] **Step 1: Write failing encryption/store tests**

Use fake secrets only. Assert round trip, random IVs, field/context separation, invalid-root rejection, no returned ciphertext in status, clear behavior, and control-character/length validation.

```ts
const cipher = createTonggaoSecretCipher(fakeRootKey);
const encrypted = cipher.encrypt('appSecret', 'fixture-secret');
assert.equal(cipher.decrypt('appSecret', encrypted), 'fixture-secret');
assert.equal(cipher.decrypt('appId', encrypted), null);
assert.deepEqual(normalizeTonggaoSecretUpdate({ appId: ' app ', appSecret: ' secret ' }), {
  ok: true, appId: 'app', appSecret: 'secret',
});
```

- [ ] **Step 2: Verify failure**

Run: `node --import tsx --test server/tonggaoManagedSecrets.test.ts`  
Expected: FAIL because the module does not exist.

- [ ] **Step 3: Implement encryption and persistence**

Use HKDF domain `tonggao-managed-secrets:v1`, AAD `fitool:tonggao:<field>:v1`, AES-256-GCM, and table:

```sql
CREATE TABLE IF NOT EXISTS tonggao_secret_config (
  id TINYINT PRIMARY KEY,
  appid_ciphertext TEXT NOT NULL,
  appsecret_ciphertext TEXT NOT NULL,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
)
```

Expose `initialize`, `load`, `save`, and `clear`. Never log an input, ciphertext, SQL parameter, or driver message.

- [ ] **Step 4: Run tests**

Run: `node --import tsx --test server/tonggaoManagedSecrets.test.ts`  
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add server/tonggaoManagedSecrets.ts server/tonggaoManagedSecrets.test.ts
git commit -m "feat: encrypt Tonggao credentials"
```

---

### Task 3: Durable Event Configuration, Jobs, Attempts, and Counters

**Files:**
- Create: `server/tonggaoStore.ts`
- Create: `server/tonggaoStore.test.ts`

- [ ] **Step 1: Write failing store tests**

Build a recording fake `Queryable` and assert additive DDL, default-disabled configuration, bounded `ProjectId`, idempotent enqueue, destination-project snapshots, retry claims, stale-claim recovery, cancel claims while delivery is closed, pagination, masked log DTOs, and attempt retention.

```ts
await store.saveEventConfig({
  eventId: 'event-1', projectId: 'A001', deliveryEnabled: false,
  ticketDeliveryEnabled: false, permissionCodes: [], actorId: 'admin-1',
});
await store.enqueue(conn, job);
await store.enqueue(conn, job);
assert.equal(fake.uniqueJobs.size, 1);
assert.equal((await store.claimBatch({ limit: 10 }))[0].projectId, 'A001');
```

- [ ] **Step 2: Verify failure**

Run: `node --import tsx --test server/tonggaoStore.test.ts`  
Expected: FAIL because the module does not exist.

- [ ] **Step 3: Implement schema and store**

Create `tonggao_event_config`, `tonggao_delivery_job`, and `tonggao_delivery_attempt` exactly as the approved design requires. Use indexed status/next-attempt queries, a unique event/canonical/action/revision key, project snapshots, transactions for claims, and a 90-day bounded attempt cleanup.

The public store API is:

```ts
initialize(): Promise<void>;
getConfigurationStatus(): Promise<TonggaoConfigurationStatus>;
listEventConfigs(eventIds: string[]): Promise<TonggaoEventConfig[]>;
saveEventConfig(input: SaveTonggaoEventConfig): Promise<TonggaoEventConfig>;
requestReconcile(eventId: string): Promise<void>;
enqueue(conn: Queryable, jobs: TonggaoJobInput[]): Promise<number>;
claimBatch(input: { owner: string; limit: number; now: Date }): Promise<TonggaoClaimedJob[]>;
completeAttempt(input: TonggaoAttemptCompletion): Promise<void>;
listDeliveries(input: TonggaoDeliveryQuery): Promise<TonggaoDeliveryPage>;
eventCounters(eventIds: string[]): Promise<Record<string, TonggaoEventCounters>>;
retryJobs(ids: string[], actorId: string): Promise<number>;
cleanupAttempts(before: Date, limit: number): Promise<number>;
```

- [ ] **Step 4: Run tests**

Run: `node --import tsx --test server/tonggaoStore.test.ts`  
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add server/tonggaoStore.ts server/tonggaoStore.test.ts
git commit -m "feat: persist Tonggao delivery jobs"
```

---

### Task 4: Fixed-Host Tonggao Provider Adapter

**Files:**
- Create: `server/tonggaoProvider.ts`
- Create: `server/tonggaoProvider.test.ts`

- [ ] **Step 1: Write failing adapter tests**

Inject a fake fetch function and clock. Assert signature input ordering, random nonce contract, fixed HTTPS origin/path, no redirect following, JSON content type, maximum ten records, eight-second abort, response-size limit, business-success parsing, safe provider errors, and total secret redaction.

```ts
const signed = tonggaoSignature({ appId: 'fixture-app', appSecret: 'fixture-key', timestamp: '1', nonce: 'n' });
assert.equal(signed, createHash('md5').update('fixture-appfixture-key1n').digest('hex'));
const result = await provider.pushBadges([fixturePerson]);
assert.deepEqual(result, { ok: true, requestId: 'fixture-request' });
```

- [ ] **Step 2: Verify failure**

Run: `node --import tsx --test server/tonggaoProvider.test.ts`  
Expected: FAIL because the module does not exist.

- [ ] **Step 3: Implement adapter**

Expose:

```ts
export interface TonggaoAccessProvider {
  pushBadges(records: Record<string, unknown>[]): Promise<TonggaoProviderResult>;
  updateFace(input: { code: string; face: string }): Promise<TonggaoProviderResult>;
  cancelBadges(records: Record<string, unknown>[]): Promise<TonggaoProviderResult>;
  testConnection(): Promise<TonggaoProviderResult>;
}
```

Use `https://data.tonggao.info`, `/api/badge/push`, `/api/badge/face/update`, `redirect: 'error'`, an abort controller, and safe parsed fields only. `testConnection` may call a vendor endpoint only when the documented mock option is supported; otherwise return local readiness without transmitting a person.

- [ ] **Step 4: Run tests**

Run: `node --import tsx --test server/tonggaoProvider.test.ts`  
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add server/tonggaoProvider.ts server/tonggaoProvider.test.ts
git commit -m "feat: add Tonggao provider adapter"
```

---

### Task 5: Reconciliation and Background Worker

**Files:**
- Create: `server/tonggaoService.ts`
- Create: `server/tonggaoService.test.ts`

- [ ] **Step 1: Write failing service tests**

Assert bounded event backfill, automatic current-revision enqueue, ticket exclusion by default, manual supplement idempotency, stale-revision supersession, deleted-person cancellation, old-project cancellation, cancellation claims while normal delivery is closed, batch size ten, retries, crash recovery, and no provider call from reconciliation.

```ts
await service.reconcileEvent('event-1');
assert.equal(store.enqueued.filter(job => job.population === 'event_person').length, 2);
assert.equal(store.enqueued.filter(job => job.population === 'ticket').length, 0);
await worker.runOnce();
assert.equal(provider.badgeBatches[0].length <= 10, true);
```

- [ ] **Step 2: Verify failure**

Run: `node --import tsx --test server/tonggaoService.test.ts`  
Expected: FAIL because the module does not exist.

- [ ] **Step 3: Implement service and worker**

Expose:

```ts
reconcileEvent(eventId: string, selection?: TonggaoSelection): Promise<TonggaoReconcileResult>;
reconcileStateChange(conn: Queryable, before: unknown, after: unknown): Promise<void>;
retry(ids: string[], actorId: string): Promise<number>;
runOnce(): Promise<void>;
start(): () => void;
```

`reconcileStateChange` performs projection/diff/enqueue only and never calls the provider. `runOnce` loads the latest state before sending, recomputes the revision, supersedes stale work, groups compatible upserts/cancels into arrays of at most ten, records every attempt, and schedules only classified retryable failures.

- [ ] **Step 4: Run tests**

Run: `node --import tsx --test server/tonggaoService.test.ts`  
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add server/tonggaoService.ts server/tonggaoService.test.ts
git commit -m "feat: reconcile and deliver Tonggao jobs"
```

---

### Task 6: Provider-Scoped Face Image Route

**Files:**
- Create: `server/tonggaoFaceRoutes.ts`
- Create: `server/tonggaoFaceRoutes.test.ts`

- [ ] **Step 1: Write failing token and route tests**

Assert exact image/job binding, expiry, audience, method restrictions, anti-enumeration, safe headers, no directory traversal, no token logging, and inability to reuse the token for another image.

```ts
const token = createTonggaoFaceToken({ jobId: 'job-1', image: 'ticket-1.webp', expiresAt: now + 60_000 }, secret);
assert.equal(verifyTonggaoFaceToken(token, { jobId: 'job-1', image: 'ticket-1.webp', now }, secret)?.image, 'ticket-1.webp');
assert.equal(verifyTonggaoFaceToken(token, { jobId: 'job-2', image: 'ticket-1.webp', now }, secret), null);
```

- [ ] **Step 2: Verify failure**

Run: `node --import tsx --test server/tonggaoFaceRoutes.test.ts`  
Expected: FAIL because the module does not exist.

- [ ] **Step 3: Implement token and route registration**

Register `GET|HEAD /api/provider-assets/tonggao/:jobId/:filename` with HMAC-SHA256 tokens, five-minute expiry, `Cache-Control: private, no-store`, `X-Content-Type-Options: nosniff`, exact protected-image lookup, and no credentials/auth cookie requirement beyond the provider token.

- [ ] **Step 4: Run tests**

Run: `node --import tsx --test server/tonggaoFaceRoutes.test.ts`  
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add server/tonggaoFaceRoutes.ts server/tonggaoFaceRoutes.test.ts
git commit -m "feat: protect Tonggao face assets"
```

---

### Task 7: Super-Admin API Routes

**Files:**
- Create: `server/tonggaoRoutes.ts`
- Create: `server/tonggaoRoutes.test.ts`
- Modify: `server/index.ts`

- [ ] **Step 1: Write failing route tests**

Test unauthenticated 401, ordinary admin 403, super-admin success, credential responses with booleans only, invalid/missing project rejection, master/ticket defaults, bounded delivery pagination, bounded retry selection, audited manual actions, and safe failures.

```ts
assert.equal((await get(app, '/api/tonggao/configuration')).status, 401);
assert.equal((await getAs(eventAdmin, '/api/tonggao/configuration')).status, 403);
const body = await putAs(superAdmin, '/api/tonggao/configuration', fakeSecrets);
assert.equal(body.appSecret, undefined);
assert.equal(body.credentialsConfigured, true);
```

- [ ] **Step 2: Verify failure**

Run: `node --import tsx --test server/tonggaoRoutes.test.ts`  
Expected: FAIL because routes are not registered.

- [ ] **Step 3: Implement and register routes**

Register the approved endpoint surface with `requireAuth`, current-user refresh, strict `super_admin`, existing write rate limits, bounded strings/arrays/page sizes, and `applyAuthenticatedResponsePrivacy`. Inject stores/services/audit instead of importing globals.

Initialize tables after `app_state`, start the worker only after database initialization, and return the worker stop function for test/process shutdown.

- [ ] **Step 4: Run tests**

Run: `node --import tsx --test server/tonggaoRoutes.test.ts server/permissionEnforcementRoute.test.ts`  
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add server/tonggaoRoutes.ts server/tonggaoRoutes.test.ts server/index.ts
git commit -m "feat: expose Tonggao administration API"
```

---

### Task 8: Wire Every Relevant Business Write to the Outbox

**Files:**
- Modify: `server/index.ts`
- Create: `server/tonggaoWriteBoundary.test.ts`

- [ ] **Step 1: Write failing boundary tests**

Statically and behaviorally cover public exhibitor submission, guest ticket creation, exhibitor import, full-state save, exhibitor bulk delete, event delete, and relevant photo changes. Assert the reconciliation call occurs after final validation, before `writeStateLocked`, inside the same `withTransaction`, and no provider method appears between `readStateLocked` and `writeStateLocked`.

```ts
assert.match(publicExhibitorRoute, /reconcileStateChange\(conn, beforeState, state\)[\s\S]*writeStateLocked/);
assert.doesNotMatch(transactionBodies, /pushBadges|updateFace|fetch\(/);
```

- [ ] **Step 2: Verify failure**

Run: `node --import tsx --test server/tonggaoWriteBoundary.test.ts`  
Expected: FAIL because write boundaries do not call the service.

- [ ] **Step 3: Add transaction-safe hooks**

Clone only the required pre-mutation event/person collections before mutation. Call `reconcileStateChange(conn, before, after)` for relevant paths. Keep unrelated user, audit, check-in, QR, and settings-image writes unchanged. Ensure a failed enqueue rolls back the business write, while no outbound network call can delay it.

- [ ] **Step 4: Run boundary and workflow tests**

Run: `node --import tsx --test server/tonggaoWriteBoundary.test.ts server/workflowHardeningIntegration.test.ts server/publicWriteContention.test.ts`  
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add server/index.ts server/tonggaoWriteBoundary.test.ts
git commit -m "feat: enqueue Tonggao work atomically"
```

---

### Task 9: Typed Client and Responsive Settings Module

**Files:**
- Modify: `src/api.ts`
- Create: `src/components/TonggaoAccessSettings.tsx`
- Create: `src/tonggaoAccessPresentation.test.ts`
- Modify: `src/pages/Settings.tsx`
- Modify: `src/settingsLayoutContract.test.ts`

- [ ] **Step 1: Write failing UI contract tests**

Assert super-admin-only module option/sidebar entry, credential fields with 44px mobile minimum, master and ticket controls, ticket default-off copy, ProjectId requirement, counters, log filters, manual supplement/retry controls, mobile cards, desktop table, no fixed heights/inner scroll traps, and no secret persistence calls.

```ts
assert.match(settings, /value="tonggao_access"/);
assert.match(component, /门禁管理/);
assert.match(component, /赠票推送默认关闭/);
assert.doesNotMatch(component, /localStorage|sessionStorage/);
assert.match(component, /min-h-11/);
```

- [ ] **Step 2: Verify failure**

Run: `node --import tsx --test src/tonggaoAccessPresentation.test.ts src/settingsLayoutContract.test.ts`  
Expected: FAIL because the module does not exist.

- [ ] **Step 3: Add exact API types and functions**

Add `TonggaoConfigurationStatus`, `TonggaoEventStatus`, `TonggaoDeliveryRow`, `TonggaoDeliveryPage`, plus:

```ts
fetchTonggaoConfiguration();
saveTonggaoConfiguration(input);
clearTonggaoConfiguration();
testTonggaoConfiguration();
fetchTonggaoEvents();
saveTonggaoEvent(eventId, input);
reconcileTonggaoEvent(eventId, selection);
fetchTonggaoDeliveries(query);
retryTonggaoDeliveries(ids);
supplementTonggaoDeliveries(input);
```

- [ ] **Step 4: Implement responsive component and Settings navigation**

Use the existing single outer scroll surface. Render credential status, masked empty-on-load inputs, event cards with explicit confirmations, live counter refresh, desktop delivery table, mobile delivery cards, bounded selections, and safe toast errors. Only `super_admin` can see or mount it.

- [ ] **Step 5: Run UI tests**

Run: `node --import tsx --test src/tonggaoAccessPresentation.test.ts src/settingsLayoutContract.test.ts src/mobileFormSizing.test.ts`  
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add src/api.ts src/components/TonggaoAccessSettings.tsx src/tonggaoAccessPresentation.test.ts src/pages/Settings.tsx src/settingsLayoutContract.test.ts
git commit -m "feat: add access-control settings UI"
```

---

### Task 10: Security, Error, and Operational Integration Tests

**Files:**
- Create: `server/tonggaoSecurityIntegration.test.ts`
- Modify: `server/requestLogPolicy.test.ts`
- Modify: `server/errorResponsePolicy.test.ts`
- Modify: `server/workflowHardeningIntegration.test.ts`

- [ ] **Step 1: Add integration tests**

Prove fixed-host enforcement, no redirects, response caps, secret redaction, no PII in attempt/audit data, no network under `app_state` lock, HTTP-200/business-failure classification, cancellation when delivery is closed, stale revision supersession, restart recovery, and denial for every unauthorized Tonggao route.

- [ ] **Step 2: Run focused integration suite**

Run: `node --import tsx --test server/tonggaoSecurityIntegration.test.ts server/requestLogPolicy.test.ts server/errorResponsePolicy.test.ts server/workflowHardeningIntegration.test.ts`  
Expected: PASS.

- [ ] **Step 3: Run complete test/lint/build/audit**

```bash
npm test
npm run lint
npm run build:all
npm audit --omit=dev --audit-level=low
```

Expected: every test passes, TypeScript emits no error, frontend/server builds pass, and audit reports zero production vulnerabilities.

- [ ] **Step 4: Commit**

```bash
git add server/tonggaoSecurityIntegration.test.ts server/requestLogPolicy.test.ts server/errorResponsePolicy.test.ts server/workflowHardeningIntegration.test.ts
git commit -m "test: harden Tonggao delivery integration"
```

---

### Task 11: Release Documentation and Version

**Files:**
- Modify: `PROJECT_CONTEXT.md`
- Modify: `README.md`
- Modify: `VERSION`
- Modify: `VERSION_HISTORY.md`
- Modify: `package.json`

- [ ] **Step 1: Update release authority**

Because this adds a new external access-control subsystem, increment the product major release from `V14.1` to `V15.0` and package version from `14.1.0` to `15.0.0`.

- [ ] **Step 2: Document operations without secrets**

Describe Settings location, default-off behavior, manual `ProjectId`, encrypted credential storage, worker/log states, retry/supplement controls, backup/deploy procedure, and rollback. Explicitly forbid credential values in docs or commands.

- [ ] **Step 3: Run release contract checks**

Run:

```bash
test "$(cat VERSION)" = "V15.0"
node -e "const p=require('./package.json'); if(p.version!=='15.0.0') process.exit(1)"
git diff --check
```

Expected: exit 0 with no whitespace errors.

- [ ] **Step 4: Commit**

```bash
git add PROJECT_CONTEXT.md README.md VERSION VERSION_HISTORY.md package.json
git commit -m "docs: release Verify V15.0"
```

---

### Task 12: Production Backup, Deployment, Encrypted Configuration, and QA

**Files:**
- Local repository and exact production target `/opt/Verify` only.

- [ ] **Step 1: Recheck exact target and capture preflight evidence**

Use the existing SSH ControlMaster. Record current Git commit, container image/health/restarts, localhost bindings, public TLS/security headers, aggregate business counts, normalized `app_state` hash, and zero current Tonggao tables. Do not inspect or print unrelated projects or environment values.

- [ ] **Step 2: Create verified rollback backup**

Run `/opt/Verify/scripts/backup.sh`, verify database gzip and source/image tar archives, and retain the explicit backup path.

- [ ] **Step 3: Deploy reviewed files only**

Sync no `.git`, `.env`, `data`, local browser artifacts, credentials, or unrelated files. Run `/opt/Verify/scripts/deploy.sh`, which must repeat test/lint/build before rebuilding only `fitool-verify`.

- [ ] **Step 4: Verify default-off production behavior**

Confirm healthy container, no restarts/OOM, non-root/read-only/cap-drop hardening, localhost ports, public headers, unauthorized 401/403 on Tonggao routes, unchanged business counts/hash, all event delivery switches false, all ticket switches false, and zero outbound Tonggao attempts.

- [ ] **Step 5: Save the supplied demo credential safely**

Submit it once through the encrypted server configuration path without echoing it in commands, tool output, browser storage, source, or logs. Confirm only boolean readiness and an encrypted database row count. Keep every event switch off.

- [ ] **Step 6: Perform safe vendor and browser QA**

Use documented mock behavior only, with no real person data. Verify desktop and 390 x 844 Settings layouts, credential field clearing, project validation, default-off toggles, log empty state, manual controls, no overflow, and no console/page errors. Intercept any mutating event-switch request unless a synthetic sandbox event exists.

- [ ] **Step 7: Final invariant and secret scan**

Recheck business counts/hash, container/runtime evidence, public behavior, logs, audit rows, browser storage, source tree, and image layers for secret absence. Keep the SSH ControlMaster open.

- [ ] **Step 8: Commit any evidence-only documentation correction and push private main**

Run full local validation again if source changed, push `main` to the existing private repository, and report exact commit, version, tests, production image, backup, and invariant evidence.
