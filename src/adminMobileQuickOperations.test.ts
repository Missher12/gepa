import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';

const page = (name: string) => readFileSync(new URL(`./pages/${name}.tsx`, import.meta.url), 'utf8');

describe('admin mobile quick operations', () => {
  it('keeps secondary toolbar actions behind mobile-only menus where they remain secondary', () => {
    assert.match(page('Tickets'), /title="更多赠票操作"/);
    assert.match(page('Events'), /title="更多活动操作"/);
  });

  it('uses mobile-first working areas instead of desktop split panes', () => {
    assert.match(page('Scan'), /min-h-\[30rem\]/);
    assert.match(page('Scan'), /title="展开扫码记录"/);
    assert.match(page('Events'), /max-h-\[14rem\]/);
    assert.match(page('Events'), /md:max-h-none/);
  });

  it('keeps the refreshed sign-in and scan mobile operating surfaces visible', () => {
    assert.match(page('SignInManagement'), /grid grid-cols-2 gap-2/);
    assert.match(page('SignInManagement'), /签到管理/);
    assert.match(page('Scan'), /扫码核销/);
    assert.match(page('Scan'), /lg:hidden/);
  });

  it('keeps scan records reachable from the first mobile screen', () => {
    assert.match(page('Scan'), /查看完整记录/);
    assert.match(page('Scan'), /recordsPanelRef\.current\?\.scrollIntoView/);
  });

  it('keeps recent scan results and ticket operations visible on mobile', () => {
    assert.match(page('Scan'), /最近核销/);
    assert.match(page('Scan'), /recentRecords\.slice\(0, 3\)/);
    assert.match(page('Tickets'), /赠票管理/);
    assert.match(page('Tickets'), /grid grid-cols-2 gap-2/);
  });

  it('stacks the exhibitor editor and registered-person panel on narrow screens', () => {
    const events = page('Events');
    const start = events.indexOf('{exhibitorModalOpen && (');
    const end = events.indexOf('{qrCodeLink && (', start);
    assert.notEqual(start, -1);
    assert.notEqual(end, -1);
    const editor = events.slice(start, end);
    assert.match(editor, /flex flex-col md:flex-row overflow-y-auto md:overflow-hidden/);
    assert.match(editor, /items-start md:items-center[^"\n]*px-4 pb-4 pt-20 md:p-4/);
    assert.match(editor, /h-\[calc\(100dvh-6rem\)\] md:h-\[80vh\]/);
    assert.match(editor, /w-full min-w-0 flex-none overflow-visible md:flex-1 md:overflow-y-auto/);
    assert.match(editor, /w-full shrink-0 flex flex-col[^"\n]*border-t[^"\n]*md:w-\[400px\][^"\n]*md:border-l[^"\n]*md:border-t-0/);
    assert.ok((editor.match(/grid grid-cols-1 sm:grid-cols-2 gap-4/g) || []).length >= 4);
    assert.match(editor, /aria-label="关闭展商编辑窗口"/);
    assert.match(editor, /hidden md:block/);
  });
});
