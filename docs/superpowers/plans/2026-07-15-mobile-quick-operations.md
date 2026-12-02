# Mobile Quick Operations Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make SignInManagement, Tickets, Scan, and Events efficient for on-site mobile operators without changing data, permissions, or desktop workflows.

**Architecture:** Keep every existing API call and desktop table intact. Add mobile-only toolbar hierarchy and card behavior within each page's existing `lg:hidden` branch, while hiding low-frequency actions behind a local icon menu below `lg`. Replace Events' fixed two-pane mobile shell with a single-column activity picker followed by the selected activity's exhibitor workspace.

**Tech Stack:** React 19, TypeScript, Tailwind CSS, lucide-react, Node test runner with `tsx`.

## Global Constraints

- Preserve all existing API calls, data models, permission checks, imports, exports, and check-in rules.
- Keep desktop table layouts and desktop toolbars unchanged at `lg` and above.
- On mobile, primary controls must have a minimum `44px` touch target; secondary actions must not displace the primary action.
- Do not add dependencies or create a separate mobile route.
- Test first with source-presentation tests, then run lint, full tests, and the production build.
- This workspace is not tracked as an independent Git project; do not create commits or alter unrelated files.

---

### Task 1: Add Mobile Presentation Coverage

**Files:**
- Create: `src/adminMobileQuickOperations.test.ts`

**Interfaces:**
- Consumes the JSX source for `SignInManagement.tsx`, `Tickets.tsx`, `Scan.tsx`, and `Events.tsx`.
- Produces source-level regression checks for the mobile-only interaction hierarchy.

- [ ] **Step 1: Write the failing test**

```ts
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { it } from 'node:test';

const page = (name: string) => readFileSync(new URL(`./pages/${name}.tsx`, import.meta.url), 'utf8');

it('keeps one primary mobile action and moves secondary toolbar actions behind mobile-only menus', () => {
  assert.match(page('SignInManagement'), /md:hidden[\s\S]*title="更多签到操作"/);
  assert.match(page('Tickets'), /md:hidden[\s\S]*title="更多赠票操作"/);
  assert.match(page('Events'), /md:hidden[\s\S]*title="更多活动操作"/);
});

it('uses mobile-first working areas instead of desktop split panes', () => {
  assert.match(page('Scan'), /min-h-\[.*\].*lg:min-h-0/);
  assert.match(page('Events'), /max-h-\[.*\].*md:max-h-none/);
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `node --import tsx --test src/adminMobileQuickOperations.test.ts`  
Expected: FAIL because mobile menus and mobile working-area classes do not exist yet.

- [ ] **Step 3: Keep the test file limited to observable mobile contract assertions**

The test must not assert implementation-specific state variable names or desktop-only markup. It must only lock the three mobile action menus and the two layout guarantees needed by later tasks.

- [ ] **Step 4: Re-run the test after each page task**

Run: `node --import tsx --test src/adminMobileQuickOperations.test.ts`  
Expected: It remains red until all three toolbar menus and both work-area layout changes are complete.

### Task 2: Make Sign-In and Gift Ticket Toolbars Card-First on Mobile

**Files:**
- Modify: `src/pages/SignInManagement.tsx:164-302`
- Modify: `src/pages/Tickets.tsx:373-534`
- Test: `src/adminMobileQuickOperations.test.ts`

**Interfaces:**
- Consumes the existing `selectedEventId`, `search`, `isAddingUser`, `isAddingMode`, `simulateImport`, and copy/export handlers.
- Produces mobile-only action menus while preserving the existing desktop toolbar controls.

- [ ] **Step 1: Write the failing toolbar assertions in Task 1**

Confirm the test requires `title="更多签到操作"` and `title="更多赠票操作"` inside mobile-only branches.

- [ ] **Step 2: Run the focused test**

Run: `node --import tsx --test src/adminMobileQuickOperations.test.ts`  
Expected: FAIL on both missing menu titles.

- [ ] **Step 3: Implement the mobile toolbar hierarchy**

For each page, add a local boolean menu state and render a `md:hidden` toolbar action row:

```tsx
<div className="md:hidden flex items-center gap-2">
  <button className="min-h-11 flex-1 rounded-xl bg-indigo-600 px-4 text-sm font-bold text-white">添加用户</button>
  <button type="button" title="更多签到操作" className="min-h-11 min-w-11 rounded-xl border border-slate-200 bg-white text-slate-600">
    <MoreHorizontal className="w-4 h-4" />
  </button>
</div>
```

Use the existing callbacks unchanged. In the menu, render each existing secondary action as a full-width `min-h-11` button. On SignInManagement the secondary action is counts and delete remains only in the card overflow; on Tickets it contains copy entrance, import, and export. Keep the original desktop action block behind `hidden md:flex`.

Update existing mobile cards so the check-in or entry action is `min-h-11 flex-1`, while destructive actions use an icon button with `title` text and remain separated from the primary action.

- [ ] **Step 4: Run focused tests and type check**

Run: `node --import tsx --test src/adminMobileQuickOperations.test.ts && npm run lint`  
Expected: PASS.

### Task 3: Prioritize the Scanner and Collapse Mobile History

**Files:**
- Modify: `src/pages/Scan.tsx:351-660`
- Test: `src/adminMobileQuickOperations.test.ts`

**Interfaces:**
- Consumes existing scanner start/stop handlers, event selector, manual search, scan result state, and verification record list.
- Produces a scanner-first mobile layout without changing scan commands or record data.

- [ ] **Step 1: Extend the failing presentation test**

Add an assertion that `Scan.tsx` has a mobile scanner section with a bounded viewport height, for example `min-h-[48svh] lg:min-h-0`, and an explicit mobile history toggle with `title="展开扫码记录"`.

- [ ] **Step 2: Run the focused test**

Run: `node --import tsx --test src/adminMobileQuickOperations.test.ts`  
Expected: FAIL because the bounded scanner and history toggle do not exist.

- [ ] **Step 3: Implement scanner-first mobile layout**

Keep the existing desktop columns under `lg`. Below `lg`, render the activity selector and manual search as a compact control row, place the scanner in a `min-h-[48svh]` working area, preserve the existing result content directly below it, and gate the record cards behind a local toggle:

```tsx
<button type="button" title="展开扫码记录" className="lg:hidden min-h-11 w-full rounded-xl border border-slate-200 bg-white text-sm font-semibold text-slate-700">
  {mobileHistoryOpen ? '收起扫码记录' : '查看扫码记录'}
</button>
```

Do not unmount or reset the camera merely because history is expanded. Keep scanner errors and cooldown messages visible in the result area.

- [ ] **Step 4: Run focused tests and type check**

Run: `node --import tsx --test src/adminMobileQuickOperations.test.ts && npm run lint`  
Expected: PASS.

### Task 4: Convert Activity Management to a Mobile Single-Column Workflow

**Files:**
- Modify: `src/pages/Events.tsx:525-865`
- Test: `src/adminMobileQuickOperations.test.ts`

**Interfaces:**
- Consumes existing activity selection, event search, exhibitor filters, exporter, link copier, and add-exhibitor callbacks.
- Produces a mobile activity picker and exhibitor workspace without changing the existing modal editors or exhibitor data.

- [ ] **Step 1: Extend the failing presentation test**

Add assertions for `title="更多活动操作"`, a bounded mobile activity chooser (`max-h-[14rem]`), and a mobile-only single-column layout before the desktop `md:flex-row` layout.

- [ ] **Step 2: Run the focused test**

Run: `node --import tsx --test src/adminMobileQuickOperations.test.ts`  
Expected: FAIL because the bounded chooser and actions menu do not exist.

- [ ] **Step 3: Implement the mobile workflow**

Below `md`, make the event list a bounded chooser instead of `h-1/2`, and let the details workspace use the remaining screen height. Keep event titles and dates readable. In the selected-event header, use a mobile row with “添加展商” as the full-width primary action and a `title="更多活动操作"` icon button that reveals the existing entrance-copy and export callbacks. Make exhibitor filters a horizontally scrollable row; retain their existing values and callbacks.

At `md` and above, preserve the present two-column UI and visible desktop action buttons. Do not alter the exhibitor edit modal.

- [ ] **Step 4: Run focused tests and type check**

Run: `node --import tsx --test src/adminMobileQuickOperations.test.ts && npm run lint`  
Expected: PASS.

### Task 5: Run Mobile Regression and Production Verification

**Files:**
- Verify: `src/adminMobileQuickOperations.test.ts`
- Verify: `src/pages/SignInManagement.tsx`
- Verify: `src/pages/Tickets.tsx`
- Verify: `src/pages/Scan.tsx`
- Verify: `src/pages/Events.tsx`

**Interfaces:**
- Consumes all completed mobile markup.
- Produces verified responsive builds ready for deployment.

- [ ] **Step 1: Run the focused mobile test**

Run: `node --import tsx --test src/adminMobileQuickOperations.test.ts`  
Expected: PASS with assertions for all four pages.

- [ ] **Step 2: Run full verification**

Run: `npm test && npm run lint && npm run build:all`  
Expected: all tests pass, TypeScript exits zero, and Vite plus server compilation complete.

- [ ] **Step 3: Inspect mobile layouts before release**

Use 375px and 430px viewport screenshots to confirm that no primary action is truncated, no page has horizontal overflow, scanner remains above history, and Events does not show two fixed half-height panes.

- [ ] **Step 4: Deploy with the existing verified deployment script**

Run on server: `cd /opt/Verify && /bin/sh scripts/deploy.sh`  
Expected: a fresh backup, isolated validation, a healthy `fitool-verify` container, and `200` from the public login page.
