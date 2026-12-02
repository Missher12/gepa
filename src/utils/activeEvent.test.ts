import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { resolveActiveEventId } from './activeEvent';

describe('global active event resolver', () => {
  it('returns stored event id when present in current events list', () => {
    assert.equal(resolveActiveEventId('evt-2', ['evt-1', 'evt-2', 'evt-3']), 'evt-2');
  });

  it('falls back to first event id when stored id is missing or stale', () => {
    assert.equal(resolveActiveEventId('stale-id', ['evt-1', 'evt-2']), 'evt-1');
    assert.equal(resolveActiveEventId(null, ['evt-1', 'evt-2']), 'evt-1');
    assert.equal(resolveActiveEventId(undefined, []), '');
  });
});
