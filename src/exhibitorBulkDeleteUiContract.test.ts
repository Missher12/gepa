import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const eventsSource = fs.readFileSync(path.join(root, 'src/pages/Events.tsx'), 'utf8');

describe('exhibitor bulk delete interface', () => {
  it('keeps batch deletion reachable on desktop and mobile', () => {
    assert.ok((eventsSource.match(/批量删除/g) || []).length >= 2);
    assert.match(eventsSource, /enterBulkDeleteMode/);
    assert.match(eventsSource, /批量删除展商/);
  });

  it('keeps the expanded desktop toolbar stacked until wide screens and locks import while selecting', () => {
    assert.match(eventsSource, /flex flex-col gap-2 2xl:flex-row 2xl:items-center 2xl:gap-3/);
    assert.match(eventsSource, /hidden md:flex flex-wrap items-center gap-2/);
    assert.match(eventsSource, /disabled=\{bulkDeleteMode \|\| submitting\} onClick=\{\(\) => \{ setImportModalOpen\(true\); setMobileEventActionsOpen\(false\); \}\}/);
  });

  it('offers visible-only selection controls and touch-safe checkboxes', () => {
    assert.match(eventsSource, /全选当前筛选结果/);
    assert.match(eventsSource, /取消全选/);
    assert.match(eventsSource, /已选 \{selectedExhibitorIds\.size\} 个/);
    assert.match(eventsSource, /retainVisibleSelectedExhibitors/);
    assert.match(eventsSource, /min-h-11 min-w-11/);
    assert.match(eventsSource, /aria-pressed=\{selectedExhibitorIds\.has\(exh\.id\)\}/);
  });

  it('prevents selection mode from opening edit controls or bypassing ownership', () => {
    assert.match(eventsSource, /bulkDeleteMode\s*\?\s*toggleBulkDeleteSelection\(exh\)\s*:\s*openEditExhibitor\(exh\)/);
    assert.match(eventsSource, /canDeleteExhibitorInUi\(ownershipActor, exh\)/);
    assert.match(eventsSource, /仅创建人可删除/);
    assert.match(eventsSource, /disabled=\{!canDeleteExhibitorInUi\(ownershipActor, exh\)\}/);
  });

  it('flushes pending edits before one command and then refreshes authoritative state', () => {
    const flush = eventsSource.indexOf('await flushPendingSave()');
    const command = eventsSource.indexOf('await deleteExhibitors(');
    const refresh = eventsSource.indexOf('await refreshAppState()');

    assert.ok(flush >= 0, 'pending edits must be persisted before the command');
    assert.ok(command > flush, 'the dedicated command must follow the flush');
    assert.ok(refresh > command, 'authoritative refresh must follow command success');
    assert.match(eventsSource, /赠票记录不会受到影响/);
    assert.match(eventsSource, /删除已完成，请刷新页面获取最新数据/);
  });
});
