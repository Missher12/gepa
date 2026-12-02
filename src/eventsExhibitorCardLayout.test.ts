import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { it } from 'node:test';

const eventsSource = readFileSync(new URL('./pages/Events.tsx', import.meta.url), 'utf8');

it('keeps exhibitor card summaries in stable metadata slots instead of content-dependent wrapping', () => {
  assert.match(eventsSource, /grid min-w-0 grid-cols-\[repeat\(auto-fit,minmax\(9rem,1fr\)\)\] gap-2/);
  assert.match(eventsSource, /lg:grid-cols-\[minmax\(0,1fr\)_auto\]/);
  assert.match(eventsSource, /justify-self-start lg:justify-self-end/);
  assert.doesNotMatch(eventsSource, /flex flex-wrap items-center gap-x-6 gap-y-2/);
});
