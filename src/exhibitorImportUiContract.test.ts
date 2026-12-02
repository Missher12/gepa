import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const eventsSource = fs.readFileSync(path.join(root, 'src/pages/Events.tsx'), 'utf8');
const modalPath = path.join(root, 'src/components/ExhibitorImportModal.tsx');
const modalSource = fs.existsSync(modalPath) ? fs.readFileSync(modalPath, 'utf8') : '';

describe('exhibitor bulk import interface', () => {
  it('keeps the import action reachable on both desktop and mobile event toolbars', () => {
    assert.ok((eventsSource.match(/批量导入/g) || []).length >= 2);
    assert.match(eventsSource, /<ExhibitorImportModal/);
  });

  it('loads spreadsheet parsing only after file selection and supports CSV', () => {
    assert.match(modalSource, /import\('read-excel-file'\)/);
    assert.match(modalSource, /parseCsv/);
    assert.match(modalSource, /accept="\.xlsx,\.csv"/);
  });

  it('offers a real template, row preview, row errors, and an explicit credential download', () => {
    assert.match(modalSource, /展商批量导入模板\.xlsx/);
    assert.match(modalSource, /downloadXlsx/);
    assert.match(modalSource, /数据预览/);
    assert.match(modalSource, /错误/);
    assert.match(modalSource, /下载初始账号表/);
  });

  it('flushes pending edits, uses the atomic API, and refreshes authoritative state', () => {
    const flush = modalSource.indexOf('await flushPendingSave()');
    const submit = modalSource.indexOf('await importExhibitors(');
    const refresh = modalSource.indexOf('await refreshAppState()');
    assert.ok(flush >= 0);
    assert.ok(submit > flush);
    assert.ok(refresh > submit);
  });
});
