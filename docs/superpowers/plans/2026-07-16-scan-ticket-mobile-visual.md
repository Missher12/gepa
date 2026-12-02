# Scan And Ticket Mobile Visual Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make mobile scan records always visible and rebuild mobile ticket cards around the established administration visual language.

**Architecture:** Keep both changes inside their existing page components and continue using their current state, request, photo, and action handlers. New mobile-only presentation derives from already-loaded record and ticket arrays; desktop views remain untouched.

**Tech Stack:** React 19, TypeScript, Tailwind CSS, Lucide React, Motion, Node test runner.

## Global Constraints

- Preserve existing check-in actions, camera lifecycle, ticket mutations, image loading, filters, and role protections.
- Preserve desktop table layouts at `lg` and above.
- Mobile controls remain at least 44px high; colors match the existing slate, indigo, emerald, and rose administration theme.

---

### Task 1: Lock the new mobile presentation with tests

**Files:**
- Modify: `src/adminMobileQuickOperations.test.ts`
- Test: `src/adminMobileQuickOperations.test.ts`

**Interfaces:**
- Consumes: existing `page(name)` source reader.
- Produces: checks that keep recent scan records and the ticket work header visible on mobile.

- [ ] **Step 1: Write the failing checks**

```ts
assert.match(page('Scan'), /最近核销/);
assert.match(page('Scan'), /recentRecords\.slice\(0, 3\)/);
assert.match(page('Tickets'), /赠票管理/);
assert.match(page('Tickets'), /grid grid-cols-2 gap-2/);
```

- [ ] **Step 2: Verify the checks fail**

Run: `npm test -- src/adminMobileQuickOperations.test.ts`

Expected: FAIL because neither page has the newly required mobile presentation structure.

### Task 2: Show recent scan records in the mobile scan workspace

**Files:**
- Modify: `src/pages/Scan.tsx:25-620`
- Test: `src/adminMobileQuickOperations.test.ts`

**Interfaces:**
- Consumes: `records`, `selectedEventId`, `getRecordPhoto`, `revealMobileHistory`, and `recordsPanelRef`.
- Produces: `recentRecords`, a selected-event record preview limited to three entries.

- [ ] **Step 1: Derive the preview records**

Add a `recentRecords` value next to `filteredRecords` that filters only by the selected event, preserves the existing record ordering, and is rendered with `recentRecords.slice(0, 3)`.

- [ ] **Step 2: Render the always-visible mobile preview**

After the mobile scanner preview, render a light `最近核销` panel that shows the attendee photo or initial, name, identity information, time, and result status. The `查看完整记录` control calls the existing `revealMobileHistory` function.

- [ ] **Step 3: Verify the focused suite passes**

Run: `npm test -- src/adminMobileQuickOperations.test.ts`

Expected: PASS.

### Task 3: Rebuild the mobile ticket work header and cards

**Files:**
- Modify: `src/pages/Tickets.tsx:1-585`
- Test: `src/adminMobileQuickOperations.test.ts`

**Interfaces:**
- Consumes: `selectedEventId`, `search`, `filtered`, `tickets`, `getScanCount`, `handleToggleStatus`, `startEdit`, and `handleDelete`.
- Produces: a mobile work header and cards with clear attendee, identity, entry arrangement, and action areas.

- [ ] **Step 1: Add the mobile work header**

Add a `md:hidden` heading with `赠票管理`, the current event selector and search input, a `grid grid-cols-2 gap-2` total/entered summary, and the existing `新增赠票` and overflow actions.

- [ ] **Step 2: Rebuild only the mobile ticket card markup**

Keep every existing ticket action handler. Change the mobile card presentation to use a compact attendee header, a pale document information band, a two-column entry arrangement row, and a separated action footer with primary entry/revoke plus edit/delete icon targets.

- [ ] **Step 3: Verify the focused suite passes**

Run: `npm test -- src/adminMobileQuickOperations.test.ts`

Expected: PASS.

### Task 4: Full validation and production deployment

**Files:**
- Modify: deployment output only.

**Interfaces:**
- Consumes: existing test, lint, build, and `/opt/Verify/scripts/deploy.sh` deployment workflow.
- Produces: a healthy production container serving the new route bundles.

- [ ] **Step 1: Run complete validation**

Run: `npm test && npm run lint && npm run build:all`

Expected: all tests pass and both browser and server builds complete.

- [ ] **Step 2: Deploy using the persistent SSH control connection**

Sync only `src/pages/Scan.tsx`, `src/pages/Tickets.tsx`, and `src/adminMobileQuickOperations.test.ts` through `/tmp/verify-deploy.sock`, then start `scripts/deploy.sh` through the same control connection.

- [ ] **Step 3: Verify production**

Confirm both server health ports answer with `{"ok":true}`, then verify the public login page references the newly built Scan and Tickets bundles and that their source includes `最近核销` and `赠票管理`.
