# Verify Production Hardening Excluding Credentials Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Harden Verify's rate limiting, response privacy, dependency set, and site-specific reverse proxy without changing account credentials or business workflows.

**Architecture:** Keep the existing Express and React architecture. Add small, independently tested policy helpers, apply them at the existing routes, patch only the affected router dependency, and change only the Verify root proxy location modifier. Deploy through the existing backup-first script and verify account hashes remain unchanged.

**Tech Stack:** TypeScript, Node.js test runner, Express 4, React 19, Vite 6, Docker Compose, OpenResty, MySQL 8.

---

### Task 1: Make rate limits persist for the full window

**Files:**
- Modify: `server/rateLimit.test.ts`
- Modify: `server/rateLimit.ts`

- [ ] **Step 1: Write the failing test**

Change the cooldown test so a key that exceeds a two-request, 60-second quota remains blocked at 14 seconds and is accepted only after 61 seconds. Add a pruning test showing a five-minute entry survives a prune at two minutes.

- [ ] **Step 2: Run the focused test and verify RED**

Run: `node --import tsx --test server/rateLimit.test.ts`

Expected: the old limiter incorrectly allows the request after the ten-second cooldown or prunes the long-window entry.

- [ ] **Step 3: Implement the fixed-window entry**

Store `expiresAt` on each entry. On a new window set it to `now + windowMs`; when the count exceeds the quota, block until `expiresAt`. Prune only when `expiresAt <= now`, then enforce `maxEntries` by oldest start time.

- [ ] **Step 4: Run the focused test and verify GREEN**

Run: `node --import tsx --test server/rateLimit.test.ts`

Expected: all rate limiter tests pass.

### Task 2: Add a privacy-preserving account login quota

**Files:**
- Modify: `server/rateLimit.test.ts`
- Modify: `server/rateLimit.ts`
- Modify: `server/index.ts`

- [ ] **Step 1: Write the failing key test**

Add assertions that `rateLimitSubjectKey('login-account', ' Admin ')` equals the key for `admin`, does not contain `admin`, and differs from a different account.

- [ ] **Step 2: Run the focused test and verify RED**

Run: `node --import tsx --test server/rateLimit.test.ts`

Expected: import or function failure because `rateLimitSubjectKey` does not exist.

- [ ] **Step 3: Implement and apply the key**

Implement the key as `group + ':' + sha256(subject.trim().toLowerCase())`. In `/api/auth/login`, evaluate both the existing IP key for the configured one-minute quota and the account key for 10 attempts per five minutes. Reset both keys only after a successful login.

- [ ] **Step 4: Run focused tests and verify GREEN**

Run: `node --import tsx --test server/rateLimit.test.ts server/authPolicy.test.ts`

Expected: all focused tests pass.

### Task 3: Prevent caching of sensitive public responses

**Files:**
- Create: `server/sensitivePublicResponsePolicy.ts`
- Create: `server/sensitivePublicResponsePolicy.test.ts`
- Modify: `server/index.ts`

- [ ] **Step 1: Write the failing policy test**

The test imports `applySensitivePublicResponsePrivacy`, calls it with a header writer, and expects `Cache-Control: private, no-store` and `Pragma: no-cache`.

- [ ] **Step 2: Run the test and verify RED**

Run: `node --import tsx --test server/sensitivePublicResponsePolicy.test.ts`

Expected: module-not-found failure.

- [ ] **Step 3: Implement the policy and route coverage**

Create the two-header helper. Call it at the start of `validate-password`, `exhibitor-submit`, `lookup-ticket`, `ticket-qr`, `ticket-photo`, `ticket-status`, and `guest-ticket`. Do not change their response bodies or status codes.

- [ ] **Step 4: Run the focused tests and verify GREEN**

Run: `node --import tsx --test server/sensitivePublicResponsePolicy.test.ts server/publicWriteContention.test.ts server/ticketQrPolicy.test.ts`

Expected: all focused tests pass.

### Task 4: Apply the nearest compatible router patch

**Files:**
- Modify: `package.json`
- Modify: `package-lock.json`

- [ ] **Step 1: Patch only React Router DOM**

Run: `npm install --save-exact --ignore-scripts react-router-dom@7.18.2`

Expected: only router-related dependency metadata changes; no install scripts execute.

- [ ] **Step 2: Verify the advisory and dependency tree**

Run: `npm audit --omit=dev` and `npm ls react-router-dom react-router`

Expected: both router packages resolve to 7.18.2. The only remaining production audit item is GHSA-qwww-vcr4-c8h2, scoped to unused React Server Components action processing; record the exception instead of taking a major 8.3.0 upgrade.

- [ ] **Step 3: Run all local gates**

Run: `npm test && npm run lint && npm run build:all`

Expected: zero test failures and both builds exit 0.

### Task 5: Prepare and validate the Verify-only proxy configuration

**Files:**
- Create: `ops/openresty/ffacg-root.conf`

- [ ] **Step 1: Record the intended site configuration**

Copy the current Verify root proxy configuration and change only `location ^~ /` to `location /`. Keep every upstream and forwarded header unchanged.

- [ ] **Step 2: Confirm the source diff is limited**

Run a diff against the live `/opt/1panel/www/sites/ffacg.missher.cn/proxy/root.conf`.

Expected: one changed line containing only the removed `^~` modifier.

### Task 6: Backup, deploy, and perform production verification

**Files:**
- Use: `scripts/deploy.sh`
- Update: `/opt/Verify`
- Update: `/opt/1panel/www/sites/ffacg.missher.cn/proxy/root.conf`

- [ ] **Step 1: Capture credential and data invariants without exposing values**

Record SHA-256 digests of the sorted account ID/status/password-hash tuples and application data counts. Do not print credentials or hashes in the user-facing output.

- [ ] **Step 2: Deploy the application through the backup-first script**

Run the existing deployment script against `/opt/Verify`. Stop if backup validation, tests, lint, build, compose rebuild, or either health endpoint fails.

- [ ] **Step 3: Install the Verify-only proxy change safely**

Copy the current root proxy file to a timestamped sibling backup, install the reviewed configuration, validate OpenResty configuration, then reload it. Restore the sibling backup if validation or reload fails.

- [ ] **Step 4: Run fresh production verification**

Verify container health and constraints, both loopback health endpoints, `/`, `/scan`, `/api/public-state`, foreign-origin rejection, unauthenticated state rejection, hidden-file denial, security headers, sensitive endpoint no-store headers, SSE response behavior, and recent application/proxy logs.

- [ ] **Step 5: Prove excluded credentials stayed unchanged**

Recompute the account invariant digest and compare it byte-for-byte with the pre-deploy digest. Verify account counts and statuses are unchanged.

- [ ] **Step 6: Preserve ControlMaster and hand off rollback evidence**

Confirm the SSH ControlMaster process is still running. Report the fresh application backup path, proxy backup path, changed files, verification commands, test counts, and remaining weak-account exception.
