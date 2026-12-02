import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';

const scan = readFileSync(new URL('./pages/Scan.tsx', import.meta.url), 'utf8');
const api = readFileSync(new URL('./api.ts', import.meta.url), 'utf8');

describe('scan record cleanup presentation', () => {
  it('connects the scan page to dedicated deletion commands and confirmations', () => {
    assert.match(scan, /confirmAction\(/);
    assert.match(scan, /deleteVerifyRecord\(record\.id\)/);
    assert.match(scan, /cleanupExpiredVerifyRecords\(selectedEventId \|\| undefined\)/);
    assert.match(scan, /selectExpiredVerifyRecordIds/);
    assert.match(scan, /evaluateVerifyRecordDeletion/);
    assert.match(scan, /getUserPerms\(\)/);
  });

  it('renders clear responsive cleanup controls', () => {
    assert.match(scan, /title="删除核销记录"/);
    assert.match(scan, /title="清理过期记录"/);
    assert.match(scan, /清理过期记录 \(\{expiredCleanupIds\.length\}\)/);
    assert.match(scan, /min-h-11 min-w-11/);
    assert.match(scan, /<th[^>]*>操作<\/th>/);
    assert.match(scan, /colSpan=\{7\}/);
  });

  it('keeps the desktop cleanup toolbar clickable when the records panel is narrow', () => {
    assert.match(scan, /flex-col 2xl:flex-row 2xl:items-center/);
    assert.match(scan, /relative w-full min-w-0 sm:flex-1/);
    assert.match(scan, /justify-end w-full 2xl:w-auto 2xl:shrink-0/);
    assert.doesNotMatch(scan, /<div className="relative w-full shrink-0">\s*<Search/);
  });

  it('keeps the mobile records panel from collapsing inside the scan workspace', () => {
    assert.match(
      scan,
      /ref=\{recordsPanelRef\} className="[^"]*w-full[^"]*shrink-0[^"]*lg:flex-1[^"]*"/,
    );
  });

  it('keeps the compact recent preview read-only', () => {
    const recentStart = scan.indexOf('最近核销');
    const fullHistoryStart = scan.indexOf('{/* Right: Records */}');
    assert.notEqual(recentStart, -1);
    assert.notEqual(fullHistoryStart, -1);
    const recentPreview = scan.slice(recentStart, fullHistoryStart);
    assert.doesNotMatch(recentPreview, /title="删除核销记录"/);
  });

  it('updates local verification records only through dedicated API helpers', () => {
    assert.match(api, /export async function deleteVerifyRecord\(/);
    assert.match(api, /export async function cleanupExpiredVerifyRecords\(/);
    assert.match(api, /verifyRecordsData\.splice/);
    assert.match(api, /source: 'verify-record-cleanup'/);
    assert.match(api, /_lastReadVersion = Math\.max\(_lastReadVersion, result\.version\)/);

    const helperStart = api.indexOf('export async function deleteVerifyRecord(');
    const helperEnd = api.indexOf('export async function fetchMe', helperStart);
    assert.notEqual(helperStart, -1);
    assert.notEqual(helperEnd, -1);
    const helpers = api.slice(helperStart, helperEnd);
    assert.doesNotMatch(helpers, /recordDelete\(|scheduleSave\(|request<[^>]+>\('\/state'/);
  });

  it('locks cleanup controls before opening a confirmation dialog', () => {
    const deleteLock = scan.indexOf('setDeletingRecordId(record.id)');
    const deleteConfirm = scan.indexOf("await confirmAction('确定删除这条核销记录吗");
    const cleanupLock = scan.indexOf('setIsCleaningExpired(true)');
    const cleanupConfirm = scan.indexOf('await confirmAction(', deleteConfirm + 1);

    assert.equal(deleteLock < deleteConfirm, true);
    assert.equal(cleanupLock < cleanupConfirm, true);
  });
});
