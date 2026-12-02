# Exhibitor Ownership, Bulk Import, and Settings UI Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Enforce creator-scoped exhibitor deletion, add atomic XLSX/CSV exhibitor bulk import for event administrators and full administrators, and correct all audited Settings layouts without changing existing business flows.

**Architecture:** Keep the existing full-state save path for ordinary edits, but add pure ownership/import policy modules and a dedicated transactional bulk-import route. The server owns all provenance fields and authorization decisions. The frontend performs early spreadsheet validation, previews rows, calls the atomic endpoint, then refreshes authoritative state. Settings fixes are responsive layout changes plus a narrowly scoped same-origin preview header mode.

**Tech Stack:** React 19, TypeScript, Vite, Express, MySQL JSON state, Node test runner, Tailwind CSS, read-excel-file, write-excel-file, Playwright CLI, Docker Compose.

---

## Task 1: Lock the ownership policy with failing tests

**Files:**
- Create: `server/exhibitorOwnershipPolicy.test.ts`
- Create: `server/exhibitorOwnershipPolicy.ts`
- Modify: `src/store.ts`

1. Write tests covering creator deletion, foreign event-admin rejection, super-admin role bypass with both `all` and expanded production permission lists, legacy ownerless rejection, preservation of existing provenance, and server stamping of new exhibitors.
2. Run `node --import tsx --test server/exhibitorOwnershipPolicy.test.ts` and confirm the missing module/functions fail.
3. Implement the smallest pure policy API:
   - `isFullExhibitorAdmin(actor)`
   - `canDeleteExhibitor(actor, exhibitor)`
   - `assertExhibitorDeletesAllowed(events, exhibitorIds, deletedEventIds, actor)`
   - `applyExhibitorOwnership(events, existingEvents, actor, nowIso)`
4. Add optional `createdByUserId`, `createdByName`, and `createdAt` fields to the shared `Exhibitor` type.
5. Re-run the focused test and confirm green.

## Task 2: Enforce ownership in `/api/state`

**Files:**
- Modify: `server/index.ts`
- Create: `server/exhibitorOwnershipRoute.test.ts`

1. Write a route contract test that requires ownership assertion before delete application, server-side stamping before persistence, and preservation of server-only events unless explicitly deleted.
2. Run the focused test and confirm red.
3. Import the policy helpers into `server/index.ts`.
4. After reading the locked state and calculating deletion IDs, reject unauthorized exhibitor or containing-event deletes with status 403.
5. Make event merging preserve omitted server events; explicit `_deletedIds.events` remains the only deletion path.
6. Apply server ownership after merge and before password normalization/write.
7. Re-run ownership and route tests.

## Task 3: Define and test spreadsheet row mapping

**Files:**
- Create: `src/utils/exhibitorImport.ts`
- Create: `src/utils/exhibitorImport.test.ts`

1. Add parser cases covering Chinese/English header aliases, default phone code/type/capacity, identity normalization, blank-password generation marker, missing headers, invalid rows, duplicate booth/UID/identity, and 500-row limit.
2. Run `node --import tsx --test src/utils/exhibitorImport.test.ts` and confirm red.
3. Implement `mapExhibitorImportRows(rows)` as a pure parser returning normalized rows plus row-specific errors.
4. Re-run the focused test and confirm green.

## Task 4: Define and test atomic server import policy

**Files:**
- Create: `server/exhibitorImportPolicy.ts`
- Create: `server/exhibitorImportPolicy.test.ts`

1. Add service cases covering server-side validation, current-state duplicate checks, identity conflicts, ID allocation, creator stamping, main-signee creation, and no input-state mutation on any invalid row.
2. Run the focused test and confirm red.
3. Implement a pure `prepareExhibitorImport` function that validates all rows into cloned additions before mutating state.
4. Return canonical exhibitor/signee additions; keep plaintext passwords only in transient input and pass them to existing encryption at the route boundary.
5. Re-run the focused test and confirm green.

## Task 5: Add the transactional import API

**Files:**
- Modify: `server/index.ts`
- Create: `server/exhibitorImportRoute.test.ts`
- Modify: `src/api.ts`

1. Write a route contract test requiring `requireAuth`, event permission middleware, write rate limiting, `readStateLocked`, full validation before mutation, one `writeStateLocked`, broadcast, and audit.
2. Run the focused test and confirm red.
3. Add `requireEventManagement` using `hasPermission(user, 'events')`.
4. Add `POST /api/events/:eventId/exhibitors/import` inside one `withTransaction` call.
5. Encrypt each imported business password with `normalizeIncomingBusinessPassword(..., undefined, encryptBusinessPassword)` before the single write.
6. Return only canonical non-secret additions/count/version; never return persisted plaintext passwords.
7. Add `importExhibitors(eventId, rows)` and an exported authoritative refresh helper to `src/api.ts`.
8. Re-run focused tests.

## Task 6: Build the bulk-import interface

**Files:**
- Create: `src/components/ExhibitorImportModal.tsx`
- Modify: `src/pages/Events.tsx`
- Modify: `src/utils/xlsx.ts` only if a reusable template helper is required
- Create: `src/exhibitorImportUiContract.test.ts`

1. Write a static UI contract test for both desktop/mobile entry points, lazy `read-excel-file` import, CSV support, template download, preview/error table, and atomic API call.
2. Run the focused test and confirm red.
3. Add “批量导入” beside “添加展商” on desktop and inside mobile actions.
4. Implement an accessible modal with file picker, template download, row preview, error summary, submitting state, and cancellation.
5. Parse XLSX lazily with `import('read-excel-file')`; parse CSV with existing utilities.
6. Generate cryptographically random passwords for blank rows before submission.
7. On success refresh server state, update selected event, close modal, show imported count, and offer the initial-credentials XLSX download.
8. Re-run the UI contract, parser tests, typecheck, and build.

## Task 7: Reflect deletion ownership in the Events UI

**Files:**
- Create: `src/exhibitorOwnershipUi.ts`
- Create: `src/exhibitorOwnershipUi.test.ts`
- Modify: `src/pages/Events.tsx`

1. Add presentation cases for the frontend rule using user ID, role, and permissions.
2. Run the focused test and confirm red.
3. Stamp optimistic new exhibitors with the current local user metadata for immediate creator UX; the server remains authoritative.
4. Replace foreign delete actions with a disabled “仅创建人可删除” explanation; keep full administrators unrestricted.
5. Prevent the local delete mutation from starting when the presentation rule denies it.
6. Re-run focused tests.

## Task 8: Add narrowly scoped same-origin preview headers

**Files:**
- Modify: `server/httpSecurity.ts`
- Modify: `server/httpSecurity.test.ts`
- Modify: `server/index.ts`
- Modify: `src/pages/Settings.tsx`

1. Extend security-header tests: ordinary pages remain DENY/`frame-ancestors 'none'`; internal preview mode is SAMEORIGIN/`frame-ancestors 'self'`; no script policy is relaxed.
2. Run the focused test and confirm red.
3. Add a pure header builder taking `allowSameOriginFrame`, without changing the default exported headers.
4. In Express, enable the option only for GET, non-API requests with the exact internal preview query marker.
5. Append the marker to iframe URLs and add a restrictive `sandbox` attribute.
6. Re-run security tests and server build.

## Task 9: Fix all audited Settings responsive layouts

**Files:**
- Modify: `src/pages/Settings.tsx`
- Modify: `src/pages/ApiMonitor.tsx`
- Modify: `src/pages/AuditLog.tsx`
- Modify: `src/pages/ApiStatus.tsx`
- Create: `src/settingsLayoutContract.test.ts`

1. Write a static contract test for mobile natural-height containers, desktop-only sticky bars, responsive single/two-column forms, full-width portal path rows, sandboxed adaptive preview, minimum metric-card height, and explicit chart minimum height.
2. Run the focused test and confirm red.
3. Remove mobile nested-scroll/fixed-min-height classes while preserving desktop `lg:` scroll behavior.
4. Make save bars sticky only on desktop.
5. Stack login/member form pairs below `sm`.
6. Stack portal domain/path controls on mobile and prevent suffix wrapping from shrinking inputs.
7. Give API metric cards and chart explicit non-collapsing mobile dimensions.
8. Re-run layout contract, typecheck, and build.

## Task 10: Full local verification and visual audit

**Files:**
- Update screenshots under `output/playwright/` (artifacts only)

1. Run `npm test`.
2. Run `npm run lint`.
3. Run `npm run build:all`.
4. Start the built app in an isolated local Docker/test configuration without production data.
5. Use Playwright at 1440px and 390px to inspect all eight Settings modules and the Events import/delete states.
6. Assert no horizontal overflow, no nested mobile scroll container, no clipped API cards/chart, and a rendered same-origin portal preview.
7. Run read-only smoke checks for login/public portals and verify there are no new browser console errors.

## Task 11: Safe production deployment

**Files:**
- Remote scope only: `/opt/Verify`

1. Reconfirm ControlMaster connectivity, host identity, current container health, and current code hash.
2. Create a timestamped backup under `/opt/Verify/backups/` and record the current database state/version without exposing secrets.
3. Sync only changed Verify source files and docs; do not touch other projects.
4. Rebuild and restart only `fitool-verify` with the existing Docker Compose configuration; do not close the SSH ControlMaster.
5. Wait for the container health check and inspect startup logs for errors.
6. Verify HTTPS headers, asset loading, public portal responses, authenticated-route protection, preview headers, and API health endpoints.
7. Run a production-safe authorization regression. Use temporary isolated records only if they can be created and removed without touching real business data; otherwise rely on the deployed automated tests and read-only production smoke checks.
8. Compare post-deploy state counts/version to expected changes and report exact test/build/health outcomes.
