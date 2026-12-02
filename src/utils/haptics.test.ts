import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { getHapticPattern, triggerHaptic } from './haptics';

describe('haptic feedback helper', () => {
  it('calls navigator.vibrate with subtle iOS-inspired patterns', () => {
    const calls: Array<number | number[]> = [];
    const mockNav = {
      vibrate(pattern: number | number[]) {
        calls.push(pattern);
        return true;
      },
    };

    assert.equal(triggerHaptic('light', mockNav, false), true);
    assert.equal(triggerHaptic('selection', mockNav, false), true);
    assert.equal(triggerHaptic('success', mockNav, false), true);
    assert.deepEqual(calls, [
      getHapticPattern('light'),
      getHapticPattern('selection'),
      getHapticPattern('success'),
    ]);
  });

  it('skips vibration when reduced motion is enabled or vibrate is unavailable', () => {
    let called = false;
    const mockNav = {
      vibrate() {
        called = true;
        return true;
      },
    };

    assert.equal(triggerHaptic('light', mockNav, true), false);
    assert.equal(called, false);
    assert.equal(triggerHaptic('medium', {}, false), false);
    assert.equal(triggerHaptic('medium', undefined, false), false);
  });
});
