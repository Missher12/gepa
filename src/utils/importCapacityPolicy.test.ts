import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { planAttendeeImport } from './importCapacityPolicy.js';

describe('attendee import capacity policy', () => {
  it('keeps overflow separate until an administrator explicitly confirms the partial import', () => {
    const plan = planAttendeeImport(['A', 'B', 'C'], 1);

    assert.deepEqual(plan.accepted, ['A']);
    assert.deepEqual(plan.overflow, ['B', 'C']);
    assert.equal(plan.requiresConfirmation, true);
  });

  it('accepts the whole file when all rows fit', () => {
    const plan = planAttendeeImport(['A', 'B'], 2);

    assert.deepEqual(plan.accepted, ['A', 'B']);
    assert.deepEqual(plan.overflow, []);
    assert.equal(plan.requiresConfirmation, false);
  });
});
