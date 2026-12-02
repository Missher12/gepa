import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { computeProgressMetrics } from './progressMetrics';

describe('Liquid Glass progress metrics', () => {
  it('computes clamped registration progress and semantic tones accurately', () => {
    const empty = computeProgressMetrics(0, 10, 'registration');
    assert.equal(empty.percent, 0);
    assert.equal(empty.tone, 'empty');

    const medium = computeProgressMetrics(3, 10, 'registration');
    assert.equal(medium.percent, 30);
    assert.equal(medium.tone, 'medium');

    const high = computeProgressMetrics(6, 10, 'registration');
    assert.equal(high.percent, 60);
    assert.equal(high.tone, 'high');

    const complete = computeProgressMetrics(12, 10, 'registration');
    assert.equal(complete.percent, 100);
    assert.equal(complete.tone, 'complete');
  });

  it('computes avatar progress with distinct Liquid Glass palette and handles zero totals safely', () => {
    const zeroTotal = computeProgressMetrics(0, 0, 'avatar');
    assert.equal(zeroTotal.percent, 0);
    assert.equal(zeroTotal.tone, 'empty');

    const partial = computeProgressMetrics(2, 5, 'avatar');
    assert.equal(partial.percent, 40);
    assert.equal(partial.tone, 'medium');
    assert.match(partial.gradientClass, /#8B5CF6/);

    const done = computeProgressMetrics(5, 5, 'avatar');
    assert.equal(done.percent, 100);
    assert.equal(done.tone, 'complete');
    assert.match(done.gradientClass, /#14B8A6/);
  });
});
