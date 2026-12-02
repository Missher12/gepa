import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { shouldRefreshTicketPhotos } from './liveRefresh.ts';

describe('live refresh policy', () => {
  it('refreshes ticket photos only for remote photo-capable changes', () => {
    for (const source of ['ticket-photo', 'admin-save', 'remote-refresh', 'cross-tab']) {
      assert.equal(shouldRefreshTicketPhotos({ detail: { source } }), true);
    }
    assert.equal(shouldRefreshTicketPhotos({ detail: { source: 'local-save' } }), false);
    assert.equal(shouldRefreshTicketPhotos({}), false);
  });
});
