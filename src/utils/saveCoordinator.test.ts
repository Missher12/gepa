import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createSaveCoordinator } from './saveCoordinator.ts';

function deferred() {
  let resolve!: () => void;
  let reject!: (error: Error) => void;
  const promise = new Promise<void>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

describe('shared save coordinator', () => {
  it('shares one persistence request between concurrent flushes', async () => {
    const pending = deferred();
    let calls = 0;
    const coordinator = createSaveCoordinator({
      persist: async () => {
        calls += 1;
        await pending.promise;
      },
      shouldSaveAgain: () => false,
    });

    const first = coordinator.flush();
    const second = coordinator.flush();
    assert.equal(first, second);
    assert.equal(calls, 1);

    pending.resolve();
    await first;
    assert.equal(coordinator.isSaving(), false);
  });

  it('runs exactly one follow-up save when data changes in flight', async () => {
    const first = deferred();
    let calls = 0;
    let dirty = false;
    const coordinator = createSaveCoordinator({
      persist: async () => {
        calls += 1;
        if (calls === 1) await first.promise;
        if (calls === 2) dirty = false;
      },
      shouldSaveAgain: () => dirty,
    });

    const saving = coordinator.flush();
    dirty = true;
    first.resolve();
    await saving;

    assert.equal(calls, 2);
  });

  it('clears the active request after a failure so retry can proceed', async () => {
    let calls = 0;
    const coordinator = createSaveCoordinator({
      persist: async () => {
        calls += 1;
        if (calls === 1) throw new Error('offline');
      },
      shouldSaveAgain: () => false,
    });

    await assert.rejects(coordinator.flush(), /offline/);
    await coordinator.flush();
    assert.equal(calls, 2);
  });
});
