# Events Workflow Repair Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use `superpowers:subagent-driven-development` (recommended) or `superpowers:executing-plans` to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make Events delete and save interactions respond immediately, use one business-password expiry, securely copy link plus password for authorized event roles, and export each exhibitor's submitted people as a real XLSX workbook.

**Architecture:** Keep the existing full-state API, but replace polling save coordination with one shared in-flight promise and a bounded follow-up flush. Apply optimistic UI updates with snapshots for rollback. Reuse the recoverable-password endpoint behind a dedicated event-credential role policy, and isolate workbook creation in a tested spreadsheet utility.

**Tech Stack:** TypeScript, React 19, Express, Node test runner, Vite, MySQL state persistence, Office Open XML workbook writer, Docker Compose.

## Global Constraints

- Preserve the current public registration workflow and `/portal/<event-id>` URL.
- `super_admin`, legacy `admin`, and `event_admin` may copy exhibitor entry credentials; `ticket_admin`, `scanner`, and unauthenticated callers may not.
- Never write plaintext business passwords to `/api/state`, browser storage, logs, audit details, or URLs.
- Ignore legacy `linkExpiry` during public validation, session restore, and submission; keep `passwordExpiry` enforcement unchanged.
- Export only the selected exhibitor's current signees, including main and companion records.
- Generate a real `.xlsx` file and keep long identity numbers as text.
- Preserve rollback behavior on every failed explicit save.
- Do not stage or commit the untracked Verify tree in its parent repository.

---

### Task 1: Shared Save Coordinator

**Files:**
- Modify: `src/api.ts`
- Create: `src/saveCoordinator.test.ts`

**Interfaces:**
- Produces `runSharedSave(start: () => Promise<void>): Promise<void>` behavior through the existing internal save functions.
- `saveNow(): Promise<void>` waits for the newest local revision without 50ms polling.
- `scheduleSave()` keeps 250ms debounce and retry notifications.

- [ ] **Step 1: Write failing source and behavior tests**

Add tests that assert the old `while (saving && waitCount < 200)` loop is absent and that two concurrent flush calls invoke the persistence callback once. Add a deferred persistence test where a mutation during the first request causes exactly one second request.

- [ ] **Step 2: Run the focused tests to verify RED**

Run: `npm test -- src/saveCoordinator.test.ts`  
Expected: FAIL because the shared coordinator does not exist and the polling loop remains.

- [ ] **Step 3: Implement one in-flight save promise**

Introduce `activeSave: Promise<void> | null`. Route debounced and explicit saves through the same starter. Capture `localRevision` in `persistCurrentState`; after a request, repeat only when the revision changed during that request. Preserve `_saveRetries`, `save-failed`, `save-conflict`, ETag invalidation, and deleted-ID confirmation.

- [ ] **Step 4: Run focused tests and lint**

Run: `npm test -- src/saveCoordinator.test.ts && npm run lint`  
Expected: focused tests PASS and TypeScript exits 0.

### Task 2: Optimistic Events Interactions

**Files:**
- Modify: `src/pages/Events.tsx`
- Create: `src/eventsMutationFeedback.test.ts`

**Interfaces:**
- Delete handlers update React state before awaiting `saveNow()`.
- `handleSaveExhibitor` closes after validation and before awaiting persistence.
- Every handler restores data snapshots and UI state on failure.

- [ ] **Step 1: Write failing page contract tests**

Assert that `handleDeleteEvent` calls `setEvents` before `await saveNow()`, exhibitor deletion closes its modal before the await, and exhibitor save captures the draft then closes before the await. Assert each catch branch restores its snapshot.

- [ ] **Step 2: Run the page tests to verify RED**

Run: `npm test -- src/eventsMutationFeedback.test.ts`  
Expected: FAIL because the current event delete and exhibitor save wait for persistence.

- [ ] **Step 3: Reorder UI feedback while retaining rollback**

Update local data and UI immediately after confirmation. For exhibitor save, retain `editingExhibitor` as `failedDraft`; on error restore arrays, restore selection, set the draft, and reopen the modal. Disable duplicate actions with `submitting` until persistence settles.

- [ ] **Step 4: Run focused Events tests**

Run: `npm test -- src/eventsMutationFeedback.test.ts src/eventsExhibitorCardLayout.test.ts`  
Expected: all focused tests PASS.

### Task 3: One Expiry Rule

**Files:**
- Modify: `src/pages/Events.tsx`
- Modify: `server/index.ts`
- Create: `server/exhibitorExpiryPolicy.test.ts`
- Modify: `src/businessPasswordRevealPresentation.test.ts`

**Interfaces:**
- New and edited exhibitors no longer set `linkExpiryDays` or `linkExpiry`.
- Public validation, session restore, and submission authorize solely by `passwordExpiry`.

- [ ] **Step 1: Write failing expiry tests**

Add source-contract and policy tests proving an expired legacy `linkExpiry` does not reject a valid password/session, while an expired `passwordExpiry` still does. Assert Events no longer renders `链接过期时间`.

- [ ] **Step 2: Run focused tests to verify RED**

Run: `npm test -- server/exhibitorExpiryPolicy.test.ts src/businessPasswordRevealPresentation.test.ts`  
Expected: FAIL because all three server paths still check `linkExpiry` and the UI still renders it.

- [ ] **Step 3: Remove duplicate enforcement and controls**

Delete the three `linkExpiry` checks from `server/index.ts`, remove `linkExpiryDays` from the editor draft type and form, and stop writing a new `linkExpiry` value. Leave the optional store field for backward-compatible reads.

- [ ] **Step 4: Run focused tests and lint**

Run: `npm test -- server/exhibitorExpiryPolicy.test.ts src/businessPasswordRevealPresentation.test.ts && npm run lint`  
Expected: focused tests PASS and TypeScript exits 0.

### Task 4: Role-Safe Entry Credential Copy

**Files:**
- Create: `server/eventCredentialAccessPolicy.ts`
- Create: `server/eventCredentialAccessPolicy.test.ts`
- Modify: `server/index.ts`
- Modify: `src/pages/Events.tsx`
- Modify: `src/businessPasswordRevealPresentation.test.ts`

**Interfaces:**
- Produces `canRevealEventCredential(role: string | undefined): boolean`.
- The reveal route uses `requireEventCredentialAccess`.
- Events produces `copyExhibitorAccess(event, exhibitor, link): Promise<void>`.

- [ ] **Step 1: Write failing role-policy tests**

Assert `super_admin`, `admin`, and `event_admin` return true; `ticket_admin`, `scanner`, empty, and unknown roles return false. Add route source coverage for the dedicated middleware and `private, no-store`.

- [ ] **Step 2: Run policy tests to verify RED**

Run: `npm test -- server/eventCredentialAccessPolicy.test.ts src/businessPasswordRevealPresentation.test.ts`  
Expected: FAIL because the policy and event-admin access do not exist.

- [ ] **Step 3: Implement server authorization and copy text**

Add the dedicated middleware to the reveal route. In Events, expose the action only to allowed event roles, request the selected exhibitor password, construct the four-line text from the spec, pass it to the existing clipboard helper, and discard the plaintext after the awaited call. Rename the button to `复制入口信息`.

- [ ] **Step 4: Run focused server and frontend tests**

Run: `npm test -- server/eventCredentialAccessPolicy.test.ts src/businessPasswordRevealPresentation.test.ts server/stateAccessPolicy.test.ts`  
Expected: all focused tests PASS.

### Task 5: Real XLSX Exhibitor Records

**Files:**
- Modify: `package.json`
- Modify: `package-lock.json`
- Create: `src/utils/xlsx.ts`
- Create: `src/utils/xlsx.test.ts`
- Modify: `src/pages/Events.tsx`
- Modify: `src/businessPasswordRevealPresentation.test.ts`

**Interfaces:**
- Produces `buildXlsx(rows: string[][], sheetName: string): Uint8Array`.
- Produces `downloadXlsx(filename: string, rows: string[][], sheetName?: string): void`.
- Events produces `exportExhibitorSignees(event, exhibitor): void`.

- [ ] **Step 1: Select and install a maintained browser XLSX writer**

Use the smallest writer compatible with Vite and Node tests. Run `npm audit --omit=dev` immediately after install; reject the dependency if it introduces a high or critical advisory.

- [ ] **Step 2: Write failing workbook tests**

Build a workbook containing Chinese headers, an 18-digit identity number, and a formula-prefixed name. Parse the generated bytes in the test and assert one worksheet, exact string values, and no active formula cell.

- [ ] **Step 3: Run workbook tests to verify RED**

Run: `npm test -- src/utils/xlsx.test.ts`  
Expected: FAIL because the true XLSX builder does not exist.

- [ ] **Step 4: Implement workbook creation and download**

Sanitize every cell with `sanitizeSpreadsheetCell`, write every field as text, use a safe worksheet name, and download using MIME type `application/vnd.openxmlformats-officedocument.spreadsheetml.sheet`.

- [ ] **Step 5: Replace the misleading Events export**

Filter `signeesData` by both selected event ID and exhibitor ID. Build the twelve columns defined in the spec, show `暂无填写记录` for zero rows, name the button `导出填写记录`, and require the existing `export` permission.

- [ ] **Step 6: Run focused tests and audit**

Run: `npm test -- src/utils/xlsx.test.ts src/businessPasswordRevealPresentation.test.ts && npm audit --omit=dev`  
Expected: focused tests PASS and audit reports 0 high/critical vulnerabilities.

### Task 6: Full Verification and Production Deployment

**Files:**
- Modify only if a verification failure exposes a regression.

**Interfaces:**
- Uses `/opt/Verify/scripts/deploy.sh` for backup, validation, build, restart, and health checks.

- [ ] **Step 1: Run all local quality gates**

Run: `npm test && npm run lint && npm run build:all && npm audit`  
Expected: all tests PASS, TypeScript exits 0, both builds exit 0, and audit reports no unresolved vulnerabilities.

- [ ] **Step 2: Review the final diff and requirement checklist**

Inspect every modified file, confirm no plaintext password logging/storage, no accidental ticket/scanner permission, no active `linkExpiry` enforcement, and no unrelated changes.

- [ ] **Step 3: Reconfirm the production host and create a fresh backup**

Connect to `159.75.179.158`, verify hostname and `/opt/Verify`, and use the deployment script's backup stage before replacing files.

- [ ] **Step 4: Deploy through the project script**

Run `/opt/Verify/scripts/deploy.sh` so validation occurs in the Node container before `docker compose up -d --build`.

- [ ] **Step 5: Verify production behavior**

Check local and proxied health endpoints, log in with an authorized test account, verify save/delete response, copy entry information, XLSX download, event-admin allow, ticket/scanner deny, password expiry, and a legacy `linkExpiry` record no longer blocks registration.
