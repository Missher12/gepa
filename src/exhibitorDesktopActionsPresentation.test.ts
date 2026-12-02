import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const eventsSource = fs.readFileSync(path.join(root, 'src/pages/Events.tsx'), 'utf8');

function sourceSection(startMarker: string, endMarker: string) {
  const start = eventsSource.indexOf(startMarker);
  const end = eventsSource.indexOf(endMarker, start + startMarker.length);
  assert.ok(start >= 0, `missing section start: ${startMarker}`);
  assert.ok(end > start, `missing section end: ${endMarker}`);
  return eventsSource.slice(start, end);
}

describe('desktop event action presentation', () => {
  it('uses one calm secondary action language and one primary add action', () => {
    const actions = sourceSection(
      'data-testid="event-desktop-actions"',
      'data-testid="event-mobile-actions"',
    );

    assert.match(actions, /border-slate-200 bg-white text-slate-600/);
    assert.match(actions, /bg-indigo-600[^"\n]*text-white/);
    assert.match(actions, /text-rose-600/);
    assert.doesNotMatch(actions, /border-violet-200|text-violet-700|border-emerald-200|text-emerald-700/);
  });

  it('groups selection state, neutral selection controls, and the destructive action separately', () => {
    const toolbar = sourceSection(
      'data-testid="exhibitor-bulk-delete-toolbar"',
      'data-testid="exhibitor-list"',
    );

    assert.match(toolbar, /border-slate-200\/80 bg-white\/95/);
    assert.match(toolbar, /bg-slate-900[^\n]+tabular-nums/);
    assert.match(toolbar, /bg-slate-100 p-1/);
    assert.match(toolbar, /<Trash2 className="h-4 w-4"/);
    assert.doesNotMatch(toolbar, /bg-rose-50\/95|border-rose-200 bg-white/);
  });
});
