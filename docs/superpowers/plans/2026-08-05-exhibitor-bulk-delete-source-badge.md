# Exhibitor Bulk Delete And Source Badge Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add atomic, creator-scoped exhibitor bulk deletion and deterministic, prominent source-account colors without changing existing business behavior.

**Architecture:** A pure server service validates target IDs, reuses the existing ownership policy, and returns a copied state with exhibitor, signee, and linked verification-record cascades. A dedicated locked command route writes once and returns authoritative counts. The React page uses pure selection helpers, then flushes pending edits, sends one command, and refreshes authoritative state; a deterministic static palette renders creator provenance without using color for authorization.

**Tech Stack:** TypeScript, React 19, Express 4, MySQL JSON state, Tailwind CSS 4, Node test runner, Vite.

**Repository exception:** This workspace has no Git `HEAD` and all project files are currently untracked from the parent repository. Do not create an artificial first commit. Replace commit steps with explicit status, diff, and test checkpoints.

---

## File Structure

- Create `server/exhibitorBulkDeletePolicy.ts`: pure input validation, ownership enforcement, and state cascade.
- Create `server/exhibitorBulkDeletePolicy.test.ts`: behavioral tests for atomic deletion boundaries and errors.
- Create `server/exhibitorBulkDeleteRoute.test.ts`: static route contract for lock/write/broadcast/audit ordering.
- Modify `server/index.ts`: register the dedicated bulk-delete route.
- Modify `src/api.ts`: add the typed bulk-delete command helper.
- Create `src/exhibitorBulkSelection.ts`: pure UI selection and visibility synchronization helpers.
- Create `src/exhibitorBulkSelection.test.ts`: creator-scoped selection and 500-item limit tests.
- Modify `src/exhibitorOwnershipUi.ts`: deterministic source-account palette helper.
- Modify `src/exhibitorOwnershipUi.test.ts`: stable color, legacy color, and placement tests.
- Create `src/exhibitorBulkDeleteUiContract.test.ts`: desktop/mobile entry, command ordering, confirmation, and interaction contract.
- Modify `src/pages/Events.tsx`: selection mode, action bar, command flow, and colored source badge.
- Modify `PROJECT_CONTEXT.md`: record the completed feature and current verification evidence after deployment.

### Task 1: Pure Server Bulk-Delete Service

**Files:**
- Create: `server/exhibitorBulkDeletePolicy.test.ts`
- Create: `server/exhibitorBulkDeletePolicy.ts`

- [x] **Step 1: Write failing tests for exact cascade and preserved data**

Create tests that construct two events, owned and foreign exhibitors, linked signees, linked verification records, unrelated records, and tickets. The central success assertion is:

```ts
const result = deleteExhibitorsFromState({
  state,
  eventId: 'event-a',
  exhibitorIds: ['exh-own-1', 'exh-own-2'],
  actor: { userId: 'user-a', username: '招商甲', role: 'event_admin' },
});

assert.deepEqual(result.deletedExhibitorIds, ['exh-own-1', 'exh-own-2']);
assert.equal(result.deletedExhibitorCount, 2);
assert.equal(result.deletedSigneeCount, 2);
assert.equal(result.deletedVerifyRecordCount, 2);
assert.deepEqual(result.nextState.tickets, state.tickets);
assert.equal(result.nextState.events[1], state.events[1]);
assert.equal(state.events[0].exhibitors.length, 3, 'input state must remain unchanged');
```

Add separate tests for duplicate IDs, mixed-owner rejection, `super_admin`, legacy ownerless exhibitors, missing event/target, empty/invalid IDs, and more than 500 IDs.

- [x] **Step 2: Run the focused test and verify it fails**

Run:

```bash
node --import tsx --test server/exhibitorBulkDeletePolicy.test.ts
```

Expected: FAIL because `server/exhibitorBulkDeletePolicy.ts` does not exist.

- [x] **Step 3: Implement the service with a copied state**

Create the public surface:

```ts
import {
  assertExhibitorDeletesAllowed,
  type ExhibitorOwnershipActor,
} from './exhibitorOwnershipPolicy.js';

export const MAX_EXHIBITOR_BULK_DELETE = 500;

export class ExhibitorBulkDeleteError extends Error {
  constructor(public readonly status: number, message: string) {
    super(message);
    this.name = 'ExhibitorBulkDeleteError';
  }
}

type DeleteExhibitorsInput = {
  state: any;
  eventId: string;
  exhibitorIds: unknown;
  actor: ExhibitorOwnershipActor;
};

export function deleteExhibitorsFromState(input: DeleteExhibitorsInput) {
  if (!Array.isArray(input.exhibitorIds) || input.exhibitorIds.length === 0) {
    throw new ExhibitorBulkDeleteError(400, '请选择要删除的展商');
  }
  const normalized = input.exhibitorIds.map((value) => {
    if (typeof value !== 'string' || !value.trim()) {
      throw new ExhibitorBulkDeleteError(400, '展商 ID 格式不正确');
    }
    return value.trim();
  });
  const exhibitorIds = [...new Set(normalized)];
  if (exhibitorIds.length > MAX_EXHIBITOR_BULK_DELETE) {
    throw new ExhibitorBulkDeleteError(400, `单次最多删除 ${MAX_EXHIBITOR_BULK_DELETE} 个展商`);
  }

  const events = Array.isArray(input.state?.events) ? input.state.events : [];
  const event = events.find((item: any) => String(item?.id || '') === String(input.eventId || ''));
  if (!event) throw new ExhibitorBulkDeleteError(404, '活动不存在');
  const exhibitors = Array.isArray(event.exhibitors) ? event.exhibitors : [];
  const presentIds = new Set(exhibitors.map((item: any) => String(item?.id || '')).filter(Boolean));
  if (exhibitorIds.some((id) => !presentIds.has(id))) {
    throw new ExhibitorBulkDeleteError(404, '部分展商已不存在，请刷新后重试');
  }

  assertExhibitorDeletesAllowed([event], exhibitorIds, [], input.actor);
  const deleteSet = new Set(exhibitorIds);
  const signees = Array.isArray(input.state?.signees) ? input.state.signees : [];
  const deletedSignees = signees.filter((item: any) => deleteSet.has(String(item?.exhibitorId || '')));
  const signeeSet = new Set(deletedSignees.map((item: any) => String(item?.id || '')).filter(Boolean));
  const verifyRecords = Array.isArray(input.state?.verifyRecords) ? input.state.verifyRecords : [];
  const deletedVerifyRecords = verifyRecords.filter((item: any) => signeeSet.has(String(item?.signeeId || '')));
  const remainingExhibitors = exhibitors.filter((item: any) => !deleteSet.has(String(item?.id || '')));

  const nextState = {
    ...input.state,
    events: events.map((item: any) => item === event ? { ...item, exhibitors: remainingExhibitors } : item),
    signees: signees.filter((item: any) => !deleteSet.has(String(item?.exhibitorId || ''))),
    verifyRecords: verifyRecords.filter((item: any) => !signeeSet.has(String(item?.signeeId || ''))),
  };

  return {
    nextState,
    deletedExhibitorIds: exhibitorIds,
    deletedExhibitorCount: exhibitors.length - remainingExhibitors.length,
    deletedSigneeCount: deletedSignees.length,
    deletedVerifyRecordCount: deletedVerifyRecords.length,
  };
}
```

- [x] **Step 4: Run focused server tests**

Run:

```bash
node --import tsx --test server/exhibitorBulkDeletePolicy.test.ts server/exhibitorOwnershipPolicy.test.ts
```

Expected: all tests PASS; the new service never mutates its input and mixed ownership fails before a state is returned.

- [x] **Step 5: Record a no-commit checkpoint**

Run:

```bash
git status --short --branch
```

Expected: `## No commits yet on main`; only Verify workspace changes are in scope.

### Task 2: Locked Command Route And Frontend API

**Files:**
- Create: `server/exhibitorBulkDeleteRoute.test.ts`
- Modify: `server/index.ts`
- Modify: `src/api.ts`

- [x] **Step 1: Write a failing route contract test**

Extract the route source between the bulk-delete route and the next `app.` declaration, then assert:

```ts
assert.match(route, /requireAuth,\s*requireEventManagement,\s*rateLimitWrite/);
const lock = route.indexOf('await readStateLocked(conn)');
const remove = route.indexOf('deleteExhibitorsFromState({');
const write = route.indexOf('await writeStateLocked(conn, outcome.nextState)');
assert.ok(lock >= 0 && remove > lock && write > remove);
assert.equal(route.match(/writeStateLocked\(/g)?.length, 1);
assert.ok(route.indexOf("broadcastStateChange('exhibitor-bulk-delete')") > route.indexOf('});'));
assert.match(route, /addAudit\('批量删除展商'/);
```

Also assert that `src/api.ts` exports `deleteExhibitors` and does not call `PUT /state`.

- [x] **Step 2: Run the route test and verify it fails**

Run:

```bash
node --import tsx --test server/exhibitorBulkDeleteRoute.test.ts
```

Expected: FAIL because the route and API helper are absent.

- [x] **Step 3: Add imports and the route**

Import the service and its error next to the import policy, then add this route immediately after bulk import:

```ts
app.post('/api/events/:eventId/exhibitors/bulk-delete', requireAuth, requireEventManagement, rateLimitWrite, async (req, res, next) => {
  try {
    let outcome!: ReturnType<typeof deleteExhibitorsFromState>;
    let eventTitle = '';
    await withTransaction(async (conn) => {
      const state = await readStateLocked(conn);
      outcome = deleteExhibitorsFromState({
        state,
        eventId: req.params.eventId,
        exhibitorIds: req.body?.exhibitorIds,
        actor: (req as any).user,
      });
      eventTitle = String(outcome.nextState.events?.find((event: any) => String(event.id) === String(req.params.eventId))?.title || req.params.eventId);
      await writeStateLocked(conn, outcome.nextState);
    });
    broadcastStateChange('exhibitor-bulk-delete');
    addAudit(
      '批量删除展商',
      `${eventTitle} 删除 ${outcome.deletedExhibitorCount} 个展商、${outcome.deletedSigneeCount} 名登记人员、${outcome.deletedVerifyRecordCount} 条核验记录`,
      (req as any).user?.username,
    );
    res.json({
      ok: true,
      deletedExhibitorCount: outcome.deletedExhibitorCount,
      deletedSigneeCount: outcome.deletedSigneeCount,
      deletedVerifyRecordCount: outcome.deletedVerifyRecordCount,
      _version: Number(outcome.nextState._version || 0),
    });
  } catch (err) {
    if (err instanceof ExhibitorBulkDeleteError || err instanceof ExhibitorOwnershipError) {
      res.status(err.status).json({ error: err.message });
      return;
    }
    next(err);
  }
});
```

Import `ExhibitorOwnershipError` from the existing ownership module so the route maps a mixed-owner batch to `403` without relying on generic middleware behavior.

- [x] **Step 4: Add the typed frontend helper**

Add after `importExhibitors`:

```ts
export type DeleteExhibitorsResult = {
  ok: true;
  deletedExhibitorCount: number;
  deletedSigneeCount: number;
  deletedVerifyRecordCount: number;
  _version: number;
};

export async function deleteExhibitors(eventId: string, exhibitorIds: string[]) {
  return request<DeleteExhibitorsResult>(
    `/events/${encodeURIComponent(eventId)}/exhibitors/bulk-delete`,
    {
      method: 'POST',
      body: JSON.stringify({ exhibitorIds }),
    },
  );
}
```

- [x] **Step 5: Run route, ownership, API contract, lint, and server build checks**

Run:

```bash
node --import tsx --test server/exhibitorBulkDeleteRoute.test.ts server/exhibitorBulkDeletePolicy.test.ts server/exhibitorOwnershipPolicy.test.ts
npm run lint
npm run build:server
```

Expected: all tests PASS; TypeScript and server build exit 0.

### Task 3: Deterministic Source-Account Palette

**Files:**
- Modify: `src/exhibitorOwnershipUi.test.ts`
- Modify: `src/exhibitorOwnershipUi.ts`
- Modify: `src/pages/Events.tsx`

- [x] **Step 1: Add failing palette tests**

Extend the creator type to include both provenance fields and assert:

```ts
const sameA = exhibitorCreatorTone({ createdByUserId: 'user-a', createdByName: '招商甲' });
const sameB = exhibitorCreatorTone({ createdByUserId: 'user-a', createdByName: '改名后的招商甲' });
const legacy = exhibitorCreatorTone({});

assert.deepEqual(sameA, sameB, 'stable ID must control the color');
assert.equal(legacy.key, 'legacy');
assert.match(legacy.containerClassName, /amber/);
assert.ok(new Set(['user-a', 'user-b', 'user-c', 'user-d'].map(id => exhibitorCreatorTone({ createdByUserId: id }).key)).size >= 2);
```

Update the placement contract to require the source badge after password and its colored class object to be applied.

- [x] **Step 2: Run the focused test and verify it fails**

Run:

```bash
node --import tsx --test src/exhibitorOwnershipUi.test.ts
```

Expected: FAIL because `exhibitorCreatorTone` is not exported.

- [x] **Step 3: Implement a static accessible palette**

Add the provenance ID and tone type, a static Tailwind-visible palette, and a deterministic hash:

```ts
type ExhibitorCreator = {
  createdByUserId?: unknown;
  createdByName?: unknown;
};

export type ExhibitorCreatorTone = {
  key: string;
  containerClassName: string;
  iconClassName: string;
  labelClassName: string;
  valueClassName: string;
};

const CREATOR_TONES: ExhibitorCreatorTone[] = [
  { key: 'indigo', containerClassName: 'border-indigo-200 bg-indigo-50', iconClassName: 'text-indigo-600', labelClassName: 'text-indigo-700', valueClassName: 'text-indigo-900' },
  { key: 'sky', containerClassName: 'border-sky-200 bg-sky-50', iconClassName: 'text-sky-600', labelClassName: 'text-sky-700', valueClassName: 'text-sky-900' },
  { key: 'teal', containerClassName: 'border-teal-200 bg-teal-50', iconClassName: 'text-teal-600', labelClassName: 'text-teal-700', valueClassName: 'text-teal-900' },
  { key: 'emerald', containerClassName: 'border-emerald-200 bg-emerald-50', iconClassName: 'text-emerald-600', labelClassName: 'text-emerald-700', valueClassName: 'text-emerald-900' },
  { key: 'orange', containerClassName: 'border-orange-200 bg-orange-50', iconClassName: 'text-orange-600', labelClassName: 'text-orange-700', valueClassName: 'text-orange-900' },
  { key: 'rose', containerClassName: 'border-rose-200 bg-rose-50', iconClassName: 'text-rose-600', labelClassName: 'text-rose-700', valueClassName: 'text-rose-900' },
  { key: 'violet', containerClassName: 'border-violet-200 bg-violet-50', iconClassName: 'text-violet-600', labelClassName: 'text-violet-700', valueClassName: 'text-violet-900' },
];

const LEGACY_TONE: ExhibitorCreatorTone = {
  key: 'legacy',
  containerClassName: 'border-amber-300 bg-amber-50',
  iconClassName: 'text-amber-600',
  labelClassName: 'text-amber-700',
  valueClassName: 'text-amber-900',
};

export function exhibitorCreatorTone(exhibitor: ExhibitorCreator): ExhibitorCreatorTone {
  const userId = typeof exhibitor.createdByUserId === 'string' || typeof exhibitor.createdByUserId === 'number'
    ? String(exhibitor.createdByUserId).trim()
    : '';
  const name = typeof exhibitor.createdByName === 'string' ? exhibitor.createdByName.trim().toLocaleLowerCase() : '';
  const stableKey = userId || name;
  if (!stableKey) return LEGACY_TONE;
  let hash = 2166136261;
  for (let index = 0; index < stableKey.length; index += 1) {
    hash ^= stableKey.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return CREATOR_TONES[(hash >>> 0) % CREATOR_TONES.length];
}
```

- [x] **Step 4: Apply the tone after password in the card**

Compute `const creatorTone = exhibitorCreatorTone(exh);` inside the card mapping and replace the neutral source badge with:

```tsx
<div
  className={cn('flex min-w-0 max-w-full items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] shadow-sm', creatorTone.containerClassName)}
  title={`来源账号：${exhibitorCreatorLabel(exh)}`}
>
  <UserRound className={cn('h-3.5 w-3.5 shrink-0', creatorTone.iconClassName)} />
  <span className={cn('shrink-0 font-extrabold', creatorTone.labelClassName)}>来源帐号:</span>
  <span className={cn('min-w-0 truncate text-[11px] font-bold', creatorTone.valueClassName)}>
    {exhibitorCreatorLabel(exh)}
  </span>
</div>
```

- [x] **Step 5: Run palette tests and frontend build**

Run:

```bash
node --import tsx --test src/exhibitorOwnershipUi.test.ts
npm run lint
npm run build
```

Expected: tests PASS, TypeScript exits 0, and Vite production build succeeds with all palette classes retained.

### Task 4: Pure Frontend Selection Rules

**Files:**
- Create: `src/exhibitorBulkSelection.test.ts`
- Create: `src/exhibitorBulkSelection.ts`

- [x] **Step 1: Write failing selection tests**

Test creator and admin behavior, visibility pruning, missing IDs, duplicate IDs, and the limit:

```ts
const own = { id: 'own', createdByUserId: 'user-a' };
const foreign = { id: 'foreign', createdByUserId: 'user-b' };
assert.deepEqual(selectVisibleDeletableExhibitors([own, foreign], creator, 500), {
  ids: ['own'],
  truncated: false,
});
assert.deepEqual(retainVisibleSelectedExhibitors(new Set(['own', 'foreign']), [own], creator), ['own']);
assert.deepEqual(selectVisibleDeletableExhibitors([own, foreign], superAdmin, 500).ids, ['own', 'foreign']);
```

For 501 eligible items, assert exactly 500 IDs and `truncated: true`.

- [x] **Step 2: Run the focused test and verify it fails**

Run:

```bash
node --import tsx --test src/exhibitorBulkSelection.test.ts
```

Expected: FAIL because `src/exhibitorBulkSelection.ts` does not exist.

- [x] **Step 3: Implement pure selection helpers**

```ts
import { canDeleteExhibitorInUi } from './exhibitorOwnershipUi.js';

type SelectionActor = Parameters<typeof canDeleteExhibitorInUi>[0];
type SelectableExhibitor = Parameters<typeof canDeleteExhibitorInUi>[1] & { id?: unknown };

function eligibleIds(exhibitors: SelectableExhibitor[], actor: SelectionActor): string[] {
  const seen = new Set<string>();
  const ids: string[] = [];
  for (const exhibitor of Array.isArray(exhibitors) ? exhibitors : []) {
    const id = typeof exhibitor.id === 'string' ? exhibitor.id.trim() : '';
    if (!id || seen.has(id) || !canDeleteExhibitorInUi(actor, exhibitor)) continue;
    seen.add(id);
    ids.push(id);
  }
  return ids;
}

export function selectVisibleDeletableExhibitors(exhibitors: SelectableExhibitor[], actor: SelectionActor, limit = 500) {
  const ids = eligibleIds(exhibitors, actor);
  return { ids: ids.slice(0, limit), truncated: ids.length > limit };
}

export function retainVisibleSelectedExhibitors(selected: Iterable<string>, exhibitors: SelectableExhibitor[], actor: SelectionActor) {
  const visible = new Set(eligibleIds(exhibitors, actor));
  return [...new Set(selected)].filter((id) => visible.has(id));
}
```

- [x] **Step 4: Run selection and ownership tests**

Run:

```bash
node --import tsx --test src/exhibitorBulkSelection.test.ts src/exhibitorOwnershipUi.test.ts
```

Expected: all tests PASS.

### Task 5: Events Page Selection Mode And Command Flow

**Files:**
- Create: `src/exhibitorBulkDeleteUiContract.test.ts`
- Modify: `src/pages/Events.tsx`
- Modify: `src/api.ts` only if type imports require adjustment

- [x] **Step 1: Write a failing UI contract test**

Assert both desktop and mobile entries, selection controls, confirmation terms, and ordering:

```ts
assert.ok((eventsSource.match(/批量删除/g) || []).length >= 2);
assert.match(eventsSource, /全选当前筛选结果/);
assert.match(eventsSource, /取消全选/);
assert.match(eventsSource, /已选 \{selectedExhibitorIds\.size\} 个/);
assert.match(eventsSource, /赠票记录不会受到影响/);

const flush = eventsSource.indexOf('await flushPendingSave()');
const command = eventsSource.indexOf('await deleteExhibitors(');
const refresh = eventsSource.indexOf('await refreshAppState()');
assert.ok(flush >= 0 && command > flush && refresh > command);
```

Also assert that card clicks branch on `bulkDeleteMode`, disabled cards expose “仅创建人可删除”, and the selection control uses `min-h-11 min-w-11`.

- [x] **Step 2: Run the UI contract and verify it fails**

Run:

```bash
node --import tsx --test src/exhibitorBulkDeleteUiContract.test.ts
```

Expected: FAIL because the selection mode is absent.

- [x] **Step 3: Add state, derived visible exhibitors, and lifecycle resets**

Import `deleteExhibitors`, `flushPendingSave`, and `refreshAppState`; import both selection helpers and `exhibitorCreatorTone`. Add:

```ts
const [bulkDeleteMode, setBulkDeleteMode] = useState(false);
const [selectedExhibitorIds, setSelectedExhibitorIds] = useState<Set<string>>(() => new Set());

const visibleExhibitors = selectedEvent?.exhibitors.filter((exh) => {
  if (exhSearch && !exh.name.toLowerCase().includes(exhSearch.toLowerCase())) return false;
  if (exhTypeFilter && exh.type !== exhTypeFilter) return false;
  const filled = signeesData.filter((signee) => signee.exhibitorId === exh.id).length;
  if (exhStatusFilter === 'completed' && (!exh.hasSubmitted || filled < (exh.maxAttendees || 0))) return false;
  if (exhStatusFilter === 'incomplete' && exh.hasSubmitted && filled >= (exh.maxAttendees || 0)) return false;
  return true;
}) || [];
```

When event/search/type/status changes in selection mode, call `retainVisibleSelectedExhibitors` and replace the set. `selectEvent`, successful event deletion, and exiting bulk mode clear the set.

- [x] **Step 4: Add selection handlers and atomic delete flow**

Implement:

```ts
const enterBulkDeleteMode = () => {
  const selectable = selectVisibleDeletableExhibitors(visibleExhibitors, ownershipActor, 500);
  if (selectable.ids.length === 0) {
    toast.error('当前筛选结果中没有可删除的展商');
    return;
  }
  setBulkDeleteMode(true);
  setSelectedExhibitorIds(new Set());
  setMobileEventActionsOpen(false);
};

const selectAllVisibleExhibitors = () => {
  const result = selectVisibleDeletableExhibitors(visibleExhibitors, ownershipActor, 500);
  setSelectedExhibitorIds(new Set(result.ids));
  if (result.truncated) toast('单次最多选择 500 个展商');
};

const handleBulkDeleteExhibitors = async () => {
  if (!selectedEvent || submitting || selectedExhibitorIds.size === 0) return;
  const ids = [...selectedExhibitorIds];
  const signeeCount = signeesData.filter((signee) => signee.exhibitorId && selectedExhibitorIds.has(signee.exhibitorId)).length;
  const confirmed = await confirmAction(`将删除 ${ids.length} 个展商及 ${signeeCount} 名关联登记人员，并同步删除相关核验记录；赠票记录不会受到影响。此操作不可恢复。`);
  if (!confirmed) return;
  setSubmitting(true);
  try {
    await flushPendingSave();
    const result = await deleteExhibitors(selectedEvent.id, ids);
    setBulkDeleteMode(false);
    setSelectedExhibitorIds(new Set());
    try {
      await refreshAppState();
      setEvents([...eventsData]);
      const fresh = eventsData.find((event) => event.id === selectedEvent.id);
      setSelectedEvent(fresh ? { ...fresh } : null);
      setSigneesUpdateKey((key) => key + 1);
      toast.success(`已删除 ${result.deletedExhibitorCount} 个展商、${result.deletedSigneeCount} 名人员`);
    } catch {
      toast.error('删除已完成，请刷新页面获取最新数据');
    }
  } catch (error: any) {
    toast.error(error?.message || '批量删除失败，请稍后重试');
  } finally {
    setSubmitting(false);
  }
};
```

Card toggling must create a new `Set`, enforce `canDeleteExhibitorInUi` again, and never open the edit modal while selection mode is active.

- [x] **Step 5: Add desktop/mobile entry and the selection action bar**

Desktop and mobile buttons call `enterBulkDeleteMode`. Add a responsive action bar above the card list with:

```tsx
{bulkDeleteMode && (
  <div className="sticky top-2 z-20 mb-3 flex flex-wrap items-center gap-2 rounded-xl border border-rose-200 bg-rose-50/95 p-3 shadow-sm backdrop-blur">
    <span className="mr-auto text-sm font-bold text-rose-800">已选 {selectedExhibitorIds.size} 个</span>
    <button type="button" onClick={selectAllVisibleExhibitors} className="min-h-11 rounded-lg border border-rose-200 bg-white px-3 text-xs font-bold text-rose-700">全选当前筛选结果</button>
    <button type="button" onClick={() => setSelectedExhibitorIds(new Set())} className="min-h-11 rounded-lg border border-slate-200 bg-white px-3 text-xs font-bold text-slate-600">取消全选</button>
    <button type="button" disabled={submitting || selectedExhibitorIds.size === 0} onClick={() => void handleBulkDeleteExhibitors()} className="min-h-11 rounded-lg bg-rose-600 px-4 text-xs font-bold text-white disabled:cursor-not-allowed disabled:opacity-50">删除所选</button>
    <button type="button" onClick={exitBulkDeleteMode} aria-label="退出批量删除" className="min-h-11 min-w-11 rounded-lg border border-slate-200 bg-white text-slate-500"><X className="mx-auto h-4 w-4" /></button>
  </div>
)}
```

Each card exposes a 44 px checkbox button in selection mode. Foreign-owned cards use a disabled state with `title="仅创建人可删除"`; selected cards use a rose border/ring and `aria-pressed="true"`.

- [x] **Step 6: Run focused and full frontend checks**

Run:

```bash
node --import tsx --test src/exhibitorBulkDeleteUiContract.test.ts src/exhibitorBulkSelection.test.ts src/exhibitorOwnershipUi.test.ts src/exhibitorImportUiContract.test.ts
npm run lint
npm run build
```

Expected: all focused tests PASS, TypeScript exits 0, and the Vite build succeeds.

### Task 6: Full Regression, Documentation, And Production Delivery

**Files:**
- Modify: `PROJECT_CONTEXT.md`
- Verify: all files listed above

- [x] **Step 1: Run the complete local validation suite**

Run:

```bash
npm test
npm run lint
npm run build:all
```

Expected: all tests PASS with the new total, lint exits 0, and frontend/server production builds complete.

- [x] **Step 2: Inspect the exact local change scope**

Run targeted searches and status checks:

```bash
git status --short --branch
rg -n "bulk-delete|exhibitorCreatorTone|bulkDeleteMode|全选当前筛选结果" server src PROJECT_CONTEXT.md docs/superpowers
```

Expected: no unrelated project files are modified; no credentials or environment files are present in the change set.

- [x] **Step 3: Reconfirm production read-only baseline over the existing ControlMaster**

Use exactly:

```bash
ssh -S /Users/missher/.ssh/controlmasters/verify-root@159.75.179.158-22 root@159.75.179.158 'cd /opt/Verify && pwd && docker compose ps && docker inspect --format="{{.State.Health.Status}}" fitool-verify'
```

Then query redacted aggregate state counts and version using the existing project/database tooling. Expected: exact `/opt/Verify`, healthy `fitool-verify`, current counts captured before any write, and ControlMaster still running.

- [x] **Step 4: Create a rollback backup and sync only reviewed files**

Run the production backup script first. Transfer only the service, tests, API, Events page, ownership/selection helpers, project context, and approved docs. Do not transfer `.env`, `data`, `node_modules`, local browser artifacts, or any other project.

Expected: a timestamped path under `/opt/Verify-backups` is printed and retained.

- [x] **Step 5: Deploy through the project entrypoint**

Run:

```bash
ssh -S /Users/missher/.ssh/controlmasters/verify-root@159.75.179.158-22 root@159.75.179.158 'cd /opt/Verify && ./scripts/deploy.sh'
```

Expected: remote full tests, lint, frontend build, server build, Docker rebuild, and internal health checks all pass; `fitool-verify` returns healthy.

- [x] **Step 6: Perform non-destructive production verification**

Verify:

- Public `/`, `/api/public-state`, and referenced static assets return 200.
- Public `/api/health` remains intentionally restricted while internal health returns 200.
- Unauthenticated POST to the bulk-delete route returns 401 and writes nothing.
- Container logs contain no new runtime errors.
- Aggregate events, exhibitors, signees, tickets, verification records, users, and state version remain unchanged by smoke testing.
- Desktop and 390 px mobile authenticated activity pages display both the batch-delete entry and colored source label without overflow; do not confirm a real deletion in production.
- The SSH ControlMaster socket remains active.

- [x] **Step 7: Update project context with actual evidence**

Record the exact date, test total, build results, backup path, container health, production aggregate counts, and non-destructive browser/HTTP verification in `PROJECT_CONTEXT.md`. Do not copy secrets, cookie values, passwords, private keys, or raw database credentials.

- [x] **Step 8: Final no-commit checkpoint**

Run:

```bash
git status --short --branch
```

Expected: `## No commits yet on main`; report the exact changed files and explain that no first commit was created.
