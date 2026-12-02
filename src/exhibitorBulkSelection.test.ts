import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  retainVisibleSelectedExhibitors,
  selectVisibleDeletableExhibitors,
} from './exhibitorBulkSelection.js';

const creator = { userId: 'user-a', role: 'event_admin', permissions: ['events'] };
const superAdmin = { userId: 'admin-1', role: 'super_admin', permissions: ['events'] };

describe('exhibitor bulk selection', () => {
  const own = { id: 'own', createdByUserId: 'user-a' };
  const foreign = { id: 'foreign', createdByUserId: 'user-b' };
  const legacy = { id: 'legacy' };

  it('selects only visible creator-owned exhibitors for an event account', () => {
    assert.deepEqual(
      selectVisibleDeletableExhibitors([own, foreign, legacy], creator, 500),
      { ids: ['own'], truncated: false },
    );
  });

  it('lets a super administrator select every visible exhibitor with a valid id', () => {
    assert.deepEqual(
      selectVisibleDeletableExhibitors([own, foreign, legacy, { createdByUserId: 'user-a' }], superAdmin, 500),
      { ids: ['own', 'foreign', 'legacy'], truncated: false },
    );
  });

  it('removes hidden, duplicate, missing, and newly unauthorized selections', () => {
    assert.deepEqual(
      retainVisibleSelectedExhibitors(
        new Set(['own', 'foreign', 'hidden', 'own']),
        [own, foreign, { id: '', createdByUserId: 'user-a' }],
        creator,
      ),
      ['own'],
    );
  });

  it('caps selection at the requested limit and reports truncation', () => {
    const exhibitors = Array.from({ length: 501 }, (_, index) => ({
      id: `exh-${index}`,
      createdByUserId: 'user-a',
    }));
    const result = selectVisibleDeletableExhibitors(exhibitors, creator, 500);

    assert.equal(result.ids.length, 500);
    assert.equal(result.ids[0], 'exh-0');
    assert.equal(result.ids[499], 'exh-499');
    assert.equal(result.truncated, true);
  });

  it('deduplicates ids without reordering the visible list', () => {
    assert.deepEqual(
      selectVisibleDeletableExhibitors([own, { ...own }, { id: 'second', createdByUserId: 'user-a' }], creator, 500),
      { ids: ['own', 'second'], truncated: false },
    );
  });
});
