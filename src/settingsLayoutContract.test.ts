import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const settings = fs.readFileSync(path.join(root, 'src/pages/Settings.tsx'), 'utf8');
const monitor = fs.readFileSync(path.join(root, 'src/pages/ApiMonitor.tsx'), 'utf8');
const audit = fs.readFileSync(path.join(root, 'src/pages/AuditLog.tsx'), 'utf8');
const status = fs.readFileSync(path.join(root, 'src/pages/ApiStatus.tsx'), 'utf8');
const pageHeader = fs.readFileSync(path.join(root, 'src/components/SettingsPageHeader.tsx'), 'utf8');

describe('settings responsive layout contract', () => {
  it('uses one natural-height scroll surface without overlaying page content', () => {
    assert.doesNotMatch(settings, /min-h-\[600px\]/);
    assert.match(settings, /w-full min-h-full h-auto lg:h-full flex flex-col/);
    assert.match(settings, /h-auto flex-none overflow-visible lg:h-full lg:flex-1 lg:min-h-0 lg:overflow-hidden/);
    assert.match(settings, /lg:hidden[^"\n]*relative[^"\n]*z-10/);
    assert.doesNotMatch(settings, /lg:hidden[^"\n]*sticky top-0/);
    assert.doesNotMatch(pageHeader, /\bsticky\b|backdrop-blur|bg-white\/\d+/);
    assert.match(pageHeader, /border border-slate-200 bg-white/);
    assert.ok((settings.match(/<SettingsPageHeader/g) || []).length >= 3);
  });

  it('lets the mobile content card grow with its panels instead of spilling out of a shrunken flex item', () => {
    assert.match(settings, /flex-none lg:flex-1 w-full flex flex-col[^"\n]*overflow-hidden h-auto lg:h-full/);
    assert.match(settings, /min-h-0 relative overflow-hidden lg:overflow-y-auto/);
  });

  it('stacks narrow form pairs and portal path controls before the small breakpoint', () => {
    assert.ok((settings.match(/grid grid-cols-1 sm:grid-cols-2 gap-4/g) || []).length >= 1);
    assert.ok((settings.match(/flex flex-col gap-2 sm:flex-row sm:gap-0/g) || []).length >= 2);
    assert.ok((settings.match(/min-w-0 flex-1/g) || []).length >= 2);
  });

  it('renders only a sandboxed marked same-origin preview at an adaptive desktop height', () => {
    assert.match(settings, /_settingsPreview=1/);
    assert.match(settings, /sandbox="allow-scripts allow-same-origin allow-forms"/);
    assert.match(settings, /min-h-\[560px\]/);
    assert.match(settings, /max-h-\[720px\]/);
  });

  it('prevents mobile API metric cards and charts from collapsing or clipping', () => {
    assert.ok((monitor.match(/min-h-\[112px\]/g) || []).length >= 4);
    assert.match(monitor, /h-\[260px\] min-h-\[260px\]/);
    assert.match(monitor, /h-auto[^"\n]*lg:h-full/);
  });

  it('keeps audit and API status pages natural-height on mobile', () => {
    assert.match(audit, /h-auto[^"\n]*overflow-visible[^"\n]*lg:h-full[^"\n]*lg:overflow-y-auto/);
    assert.match(status, /h-auto[^"\n]*overflow-visible[^"\n]*lg:h-full[^"\n]*lg:overflow-y-auto/);
  });
});
