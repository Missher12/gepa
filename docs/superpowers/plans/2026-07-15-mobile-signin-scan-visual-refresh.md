# Mobile Sign-in and Scan Visual Refresh Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Refresh the Sign-in Management and Scan Verification mobile interfaces into compact, clear operational screens without changing their workflows.

**Architecture:** Keep all data mutations and scanner state in their current page components. Apply mobile-only structure below `lg`, leaving the existing desktop control layout and API calls intact. Use source-level page checks to protect the visible mobile composition and run the existing project suite for behavioral regressions.

**Tech Stack:** React 19, TypeScript, Tailwind CSS, Lucide React, Motion, Node test runner.

## Global Constraints

- Desktop remains structurally unchanged at `lg` and above.
- Mobile targets are at least 44px and must not require horizontal page scrolling at 375px or 430px widths.
- Existing check-in mutations, camera lifecycle, confirmation mode, photo display, and record filtering remain unchanged.

---

### Task 1: Add mobile visual structure regression checks

**Files:**
- Modify: `src/adminMobileQuickOperations.test.ts`
- Test: `src/adminMobileQuickOperations.test.ts`

**Interfaces:**
- Consumes: page source files through the existing `page(name)` helper.
- Produces: checks that prevent removal of the always-visible sign-in totals, scan event selector, and compact scan shell.

- [ ] **Step 1: Write the failing test**

```ts
it('keeps the refreshed mobile operating surfaces visible', () => {
  assert.match(page('SignInManagement'), /grid grid-cols-2 gap-2/);
  assert.match(page('SignInManagement'), /签到管理/);
  assert.match(page('Scan'), /扫码核销/);
  assert.match(page('Scan'), /lg:hidden/);
});
```

- [ ] **Step 2: Run the focused test to verify it fails**

Run: `npm test -- src/adminMobileQuickOperations.test.ts`

Expected: FAIL because the mobile heading, static totals, and scan heading are absent.

- [ ] **Step 3: Run it after each implementation task**

Run: `npm test -- src/adminMobileQuickOperations.test.ts`

Expected: PASS.

### Task 2: Restructure Sign-in Management on mobile

**Files:**
- Modify: `src/pages/SignInManagement.tsx:1-270`
- Test: `src/adminMobileQuickOperations.test.ts`

**Interfaces:**
- Consumes: existing `selectedEventId`, `search`, `eventSignees`, `isAddingUser`, and `handleToggleSignIn` state/actions.
- Produces: a mobile toolbar with title, event selection, search, always-visible totals, and the existing `添加用户` action.

- [ ] **Step 1: Replace the mobile action overflow with an always-visible operations summary**

Use a `md:hidden` header containing the text `签到管理`, the existing event selector and search input, a two-column `grid grid-cols-2 gap-2` for total and checked-in counts, and the existing `添加用户` click handler. Remove only the now-unused `mobileActionsOpen` state and `MoreHorizontal` import.

- [ ] **Step 2: Tighten mobile person cards without changing actions**

Use a `rounded-2xl` card with a compact identity header, a dedicated document information row, and a footer where `核销入场` or `取消核销` remains the full-width primary control next to the existing delete button. Keep booth view and all existing handlers unchanged.

- [ ] **Step 3: Verify the focused test passes**

Run: `npm test -- src/adminMobileQuickOperations.test.ts`

Expected: PASS.

### Task 3: Simplify Scan Verification on mobile

**Files:**
- Modify: `src/pages/Scan.tsx:1-610`
- Test: `src/adminMobileQuickOperations.test.ts`

**Interfaces:**
- Consumes: existing `selectedEventId`, `scanMode`, `mobileHistoryOpen`, `scannerRef`, and record filtering.
- Produces: a focused mobile scanner shell with a title, event selector, mode selector, scan preview, and collapsed record panel.

- [ ] **Step 1: Remove decorative device chrome from the mobile scanner header**

Remove `Signal`, `Wifi`, and `Battery` imports and their rendered status icons. Retain the scan mode controls and replace the header content with a concise `扫码核销` title plus a small state label.

- [ ] **Step 2: Add a mobile-only event selector to the scanner controls**

Render the existing `selectedEventId` select below the scan title under `lg`. Keep the records panel’s event selector desktop-only and add a mobile search field to the record panel so filters remain available when history is expanded.

- [ ] **Step 3: Refine the mobile scanner and records surfaces**

Use `rounded-2xl` mobile surfaces, reduce scanner padding, constrain the reader to a centered square preview, use two equal 44px mode controls, and render the history trigger as a low-emphasis light panel. Keep the camera component mounted independently of `mobileHistoryOpen`.

- [ ] **Step 4: Verify the focused test passes**

Run: `npm test -- src/adminMobileQuickOperations.test.ts`

Expected: PASS.

### Task 4: Full verification and deployment

**Files:**
- Modify: deployment output only.

**Interfaces:**
- Consumes: the project build scripts and the existing `/opt/Verify/scripts/deploy.sh` server deployment workflow.
- Produces: a healthy production container serving new page assets.

- [ ] **Step 1: Run all automated checks**

Run: `npm test && npm run lint && npm run build:all`

Expected: all tests pass, TypeScript has no errors, and Vite/server builds complete.

- [ ] **Step 2: Deploy through the existing validation script**

Sync only modified page and test files to `/opt/Verify`, then run `scripts/deploy.sh`. The script creates its own timestamped backup before rebuilding the container.

- [ ] **Step 3: Verify production**

Run the container health endpoints on ports `60020` and `60021`, request `https://ffacg.missher.cn/login`, and verify the served page references the refreshed route bundles.
