import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { canApplyInitialState, canApplyRemoteState, confirmDeletedIds } from './stateSyncPolicy.js';

describe('state synchronization policy', () => {
  it('rejects a public initialization response once the browser has logged in', () => {
    assert.equal(canApplyInitialState({ requestAuthenticated: false, currentAuthenticated: true, requestSessionEpoch: 3, currentSessionEpoch: 4 }), false);
    assert.equal(canApplyInitialState({ requestAuthenticated: true, currentAuthenticated: true, requestSessionEpoch: 4, currentSessionEpoch: 4 }), true);
  });

  it('rejects a remote response when a local mutation occurred after its fetch began', () => {
    assert.equal(canApplyRemoteState({
      fetchSessionEpoch: 4,
      currentSessionEpoch: 4,
      fetchRevision: 8,
      currentRevision: 9,
      fetchEpoch: 2,
      currentFetchEpoch: 3,
      saving: false,
      dirty: false,
    }), false);
  });

  it('applies only the newest clean response in the same session', () => {
    assert.equal(canApplyRemoteState({
      fetchSessionEpoch: 4,
      currentSessionEpoch: 4,
      fetchRevision: 8,
      currentRevision: 8,
      fetchEpoch: 3,
      currentFetchEpoch: 3,
      saving: false,
      dirty: false,
    }), true);
    assert.equal(canApplyRemoteState({
      fetchSessionEpoch: 4,
      currentSessionEpoch: 4,
      fetchRevision: 8,
      currentRevision: 8,
      fetchEpoch: 3,
      currentFetchEpoch: 3,
      saving: true,
      dirty: false,
    }), false);
  });

  it('keeps deletions recorded after an earlier save snapshot', () => {
    const pending = { tickets: ['t1', 't2'], verifyRecords: ['v1'] };
    assert.deepEqual(confirmDeletedIds(pending, { tickets: ['t1'] }), {
      tickets: ['t2'],
      verifyRecords: ['v1'],
    });
  });
});
