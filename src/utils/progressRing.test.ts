import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { computeProgressRingGeometry } from './progressRing';

describe('SVG progress ring geometry', () => {
  it('computes accurate radius, circumference, and dashoffset for valid percentages', () => {
    const half = computeProgressRingGeometry(60, 6, 50);
    assert.equal(half.radius, 27);
    assert.ok(Math.abs(half.circumference - 2 * Math.PI * 27) < 0.001);
    assert.ok(Math.abs(half.strokeDashoffset - half.circumference * 0.5) < 0.001);
    assert.equal(half.clampedPercent, 50);
  });

  it('clamps out-of-range and non-finite percentages cleanly to [0, 100]', () => {
    const over = computeProgressRingGeometry(56, 5, 145);
    assert.equal(over.clampedPercent, 100);
    assert.equal(over.strokeDashoffset, 0);

    const under = computeProgressRingGeometry(56, 5, -20);
    assert.equal(under.clampedPercent, 0);
    assert.ok(Math.abs(under.strokeDashoffset - under.circumference) < 0.001);

    const invalid = computeProgressRingGeometry(56, 5, Number.NaN);
    assert.equal(invalid.clampedPercent, 0);
  });
});
