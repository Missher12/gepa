import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { tokenizeDigitScroll } from './digitScroll';

describe('digit scroll tokenizer', () => {
  it('splits integers into right-aligned place keys for smooth transitions', () => {
    const tokens = tokenizeDigitScroll(765);
    assert.deepEqual(tokens, [
      { kind: 'digit', value: 7, key: 'digit-pos-2' },
      { kind: 'digit', value: 6, key: 'digit-pos-1' },
      { kind: 'digit', value: 5, key: 'digit-pos-0' },
    ]);
  });

  it('preserves static formatting characters like decimals, commas, and percent signs', () => {
    const tokens = tokenizeDigitScroll('48.4%');
    assert.deepEqual(tokens, [
      { kind: 'digit', value: 4, key: 'digit-pos-2' },
      { kind: 'digit', value: 8, key: 'digit-pos-1' },
      { kind: 'static', value: '.', key: 'static-2-.' },
      { kind: 'digit', value: 4, key: 'digit-pos-0' },
      { kind: 'static', value: '%', key: 'static-4-%' },
    ]);
  });

  it('handles non-finite numbers safely as zero', () => {
    const tokens = tokenizeDigitScroll(Number.NaN);
    assert.deepEqual(tokens, [{ kind: 'digit', value: 0, key: 'digit-pos-0' }]);
  });
});
