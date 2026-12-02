import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { readFileSync } from 'node:fs';

const source = readFileSync(new URL('./pages/Events.tsx', import.meta.url), 'utf8');

function handler(name: string, nextName: string) {
  const start = source.indexOf(`const ${name}`);
  const end = source.indexOf(`const ${nextName}`, start + 1);
  assert.notEqual(start, -1, `${name} must exist`);
  assert.notEqual(end, -1, `${nextName} must exist after ${name}`);
  return source.slice(start, end);
}

function assertBefore(block: string, before: string, after: string) {
  const beforeIndex = block.indexOf(before);
  const afterIndex = block.indexOf(after);
  assert.notEqual(beforeIndex, -1, `missing ${before}`);
  assert.notEqual(afterIndex, -1, `missing ${after}`);
  assert.ok(beforeIndex < afterIndex, `${before} must run before ${after}`);
}

describe('Events mutation feedback', () => {
  it('removes an event from the visible list before waiting for persistence', () => {
    const block = handler('handleDeleteEvent', 'handleDeleteExhibitor');
    assertBefore(block, 'setEvents([...eventsData])', 'await saveNow()');
  });

  it('closes exhibitor deletion UI before waiting for persistence', () => {
    const block = handler('handleDeleteExhibitor', 'handleCreateEvent');
    assertBefore(block, 'closeExhibitorModal()', 'await saveNow()');
  });

  it('closes a valid exhibitor form before waiting for persistence', () => {
    const block = handler('handleSaveExhibitor', 'domain =');
    assertBefore(block, 'closeExhibitorModal()', 'await saveNow()');
    assertBefore(block, 'const prevSignees = [...signeesData]', 'signeesData[mainIdx] = mainSignee');
    assert.match(block, /setEditingExhibitor\(failedDraft\)/);
    assert.match(block, /setExhibitorModalOpen\(true\)/);
  });
});
