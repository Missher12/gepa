# Verify Full Business Audit Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:dispatching-parallel-agents for independent read-only tracks. Use superpowers:test-driven-development for every accepted code fix.

**Goal:** Produce an evidence-backed audit of every Verify business flow, prove that exhibitor registration reaches backend state, fix confirmed release blockers, and deploy the verified result.

**Architecture:** Run six non-overlapping read-only reviews against a local Git baseline. The coordinator independently validates findings, adds isolated regression tests, applies fixes sequentially, and performs one production deployment after a fresh backup.

**Tech Stack:** React 19, TypeScript, Vite, Express, Node test runner, Docker Compose, Nginx/reverse-proxy deployment.

## Global Constraints

- Do not read, copy, print, or modify production `.env` values or private certificates.
- Do not mutate production business data during audit or browser QA.
- Parallel agents may write only `.superpowers/audit/<assigned-report>.md`.
- Every product-code fix starts with a failing regression test and ends with focused plus full verification.
- Preserve all existing settings-driven portal text and all current API contracts unless a confirmed defect requires a compatible server-side correction.
- Back up `/opt/Verify` immediately before the final rsync and deployment.

---

### Task 1: Capture Baseline And Parallel Evidence

**Files:**
- Create: `.superpowers/audit/portal-data-flow.md`
- Create: `.superpowers/audit/auth-settings-header.md`
- Create: `.superpowers/audit/admin-business-flows.md`
- Create: `.superpowers/audit/security.md`
- Create: `.superpowers/audit/concurrency-operations.md`
- Create: `.superpowers/audit/frontend-ux.md`

- [ ] Run `npm ci --ignore-scripts` and record whether dependency hydration succeeds.
- [ ] Run `npm test`; expected result is all baseline tests passing.
- [ ] Run `npm run lint`; expected result is exit code 0.
- [ ] Run `npm run build:all`; expected result is exit code 0.
- [ ] Run `npm audit --omit=dev --audit-level=moderate`; expected result is zero moderate-or-higher production vulnerabilities.
- [ ] Dispatch all six report assignments in one parallel batch.
- [ ] Require every report to provide file:line evidence, impact, reproduction, and a `PASS` or finding verdict for each assigned workflow.

### Task 2: Verify Exhibitor Submission Reaches Backend State

**Files:**
- Inspect: `src/pages/ExhibitorPortal.tsx`
- Inspect: `src/publicApi.ts`
- Inspect: `server/index.ts`
- Inspect: `server/stateAccessPolicy.ts`
- Test: `scripts/scriptSafety.test.ts` or a focused server integration test selected from the existing test pattern

- [ ] Trace the exact client payload and fixed `/api/public/exhibitor-submit` endpoint.
- [ ] Trace password/session validation and attendee normalization in the server route.
- [ ] Trace `writeStateLocked`, version update, and `broadcastStateChange('exhibitor-submit')`.
- [ ] Trace authenticated `/api/state` projection and the administration page selector that renders the new attendee.
- [ ] Add an isolated regression test that submits a synthetic attendee against temporary state and asserts the same attendee is returned through the authenticated backend-state projection.
- [ ] Run the focused test and retain the command plus output in `.superpowers/audit/portal-data-flow.md`.

### Task 3: Refactor Portal Entrance Heading

**Files:**
- Modify: `src/pages/ExhibitorPortal.tsx`
- Test: `scripts/scriptSafety.test.ts`

- [ ] Add a failing source-structure test that locates `data-testid="portal-entry-heading"` and rejects `border`, `bg-`, `rounded`, and card-shadow classes on that heading container.
- [ ] Run `node --import tsx --test scripts/scriptSafety.test.ts`; expected result is failure because the test id is absent.
- [ ] Replace the current nested `div` heading wrapper with a semantic `header data-testid="portal-entry-heading"` that retains the settings-driven title/subtitle and uses only layout, typography, and responsive spacing classes.
- [ ] Run the focused test; expected result is all script safety tests passing.

### Task 4: Remediate Confirmed Findings

**Files:**
- Modify only files named in independently verified findings.
- Add focused tests beside the existing policy/module test that owns each behavior.

- [ ] Reject findings without a concrete path, motivating line, and reproducible impact.
- [ ] Group accepted findings by root cause and search the repository for variants before editing.
- [ ] For each root cause, add one focused failing test that demonstrates the user-visible or security impact.
- [ ] Implement the smallest compatible correction using existing policy modules and locked-state helpers.
- [ ] Run the focused test after each correction and record the passing output in the owning audit report.

### Task 5: Full Verification And Deployment

**Files:**
- Verify: `scripts/deploy.sh`
- Verify: `Dockerfile`
- Verify: `docker-compose.yml`

- [ ] Run `npm test`; expected result is all tests passing.
- [ ] Run `npm run lint`; expected result is exit code 0.
- [ ] Run `npm run build:all`; expected result is exit code 0.
- [ ] Run `npm audit --omit=dev --audit-level=moderate`; expected result is zero moderate-or-higher production vulnerabilities.
- [ ] Create a timestamped backup under `/opt/Verify-backups/`.
- [ ] Rsync source while excluding `.env`, `node_modules`, `dist`, `dist-server`, `.git`, and `certs`.
- [ ] Run `/opt/Verify/scripts/deploy.sh` and wait for completion.
- [ ] Assert both local health endpoints return `{ "ok": true }`.
- [ ] Assert the container is running, healthy, configured as user `node`, and has no unexpected restart.
- [ ] Inspect recent logs for errors, exceptions, fatal messages, unhandled rejections, and stack traces.

### Task 6: Browser Acceptance And Final Review

**Files:**
- Verify deployed pages only; no production-data mutation.

- [ ] Capture the portal entrance at 1280px and 390px widths and confirm the heading has no nested frame or oversized dead zone.
- [ ] Verify labels, controls, captcha layout, fixed attendee scroll region, and right-side event summary do not overlap or clip.
- [ ] Walk every reachable navigation/header action and confirm loading, empty, error, and permission states are coherent.
- [ ] Re-read the complete diff from the local baseline and perform a final security and code-quality review.
- [ ] Publish a final report that distinguishes fixed findings, verified passes, untested external dependencies, and residual risks.
