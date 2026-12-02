import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (relativePath: string) => fs.readFileSync(path.join(root, relativePath), 'utf8');

const settings = read('src/pages/Settings.tsx');
const identity = read('src/components/IdentityVerificationSettings.tsx');
const tonggao = read('src/components/TonggaoAccessSettings.tsx');
const audit = read('src/pages/AuditLog.tsx');
const monitor = read('src/pages/ApiMonitor.tsx');
const status = read('src/pages/ApiStatus.tsx');

describe('settings visual consistency contract', () => {
  it('uses the preference-page header for every settings module', () => {
    for (const source of [settings, identity, tonggao, audit, monitor, status]) {
      assert.match(source, /SettingsPageHeader/);
    }
    assert.ok((settings.match(/<SettingsPageHeader/g) || []).length >= 3);
  });

  it('keeps header actions inside a wrapping mobile-safe action region', () => {
    const shared = read('src/components/SettingsPageHeader.tsx');
    assert.match(shared, /data-settings-actions/);
    assert.match(shared, /flex w-full[^"']*flex-wrap/);
    assert.match(shared, /sm:w-auto/);
    assert.match(shared, /min-w-0/);
  });

  it('uses a flexible mobile module selector instead of a fixed-width control', () => {
    assert.match(settings, /min-w-0 max-w-\[65%\] flex-1/);
    assert.match(settings, /sm:w-\[180px\] sm:flex-none/);
    assert.doesNotMatch(settings, /outline-none w-\[180px\]/);
  });

  it('does not introduce separate dark hero styles for identity or access settings', () => {
    assert.doesNotMatch(identity, /bg-gradient-to-br from-slate-900/);
    assert.doesNotMatch(tonggao, /bg-gradient-to-br from-slate-950/);
  });

  it('keeps member actions visible and names every icon action', () => {
    assert.doesNotMatch(settings, /lg:opacity-0 lg:group-hover:opacity-100/);
    assert.match(settings, /aria-label={`编辑\$\{user\.name\}`}/);
    assert.match(settings, /aria-label={`删除\$\{user\.name\}`}/);
    assert.match(settings, />编辑<\/span>/);
    assert.match(settings, />删除<\/span>/);
  });
});
