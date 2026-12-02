import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  createDisabledIdentityVerificationProvider,
  mapTencentIdentityResult,
} from './identityVerificationProvider.js';

describe('identity verification provider policy', () => {
  it('maps every documented Tencent business result to a safe internal outcome', () => {
    assert.deepEqual(mapTencentIdentityResult('0', 'request-0'), {
      outcome: 'verified',
      requestId: 'request-0',
    });
    assert.equal(mapTencentIdentityResult('-1').outcome, 'mismatched');
    assert.equal(mapTencentIdentityResult('-2').outcome, 'invalid_id');
    assert.equal(mapTencentIdentityResult('-3').outcome, 'invalid_name');
    assert.equal(mapTencentIdentityResult('-5').outcome, 'not_found');
    for (const result of ['-4', '-6', '-7', 'unexpected']) {
      assert.equal(mapTencentIdentityResult(result).outcome, 'unavailable');
    }
  });

  it('keeps the disabled provider explicit and network-free', async () => {
    const provider = createDisabledIdentityVerificationProvider();
    assert.equal(provider.name, 'disabled');
    assert.equal(provider.configured, false);
    const result = await provider.verify(
      { name: '张三', idNumber: '11010519491231002X' },
      new AbortController().signal,
    );
    assert.deepEqual(result, { outcome: 'unavailable' });
    assert.equal(JSON.stringify(result).includes('张三'), false);
    assert.equal(JSON.stringify(result).includes('11010519491231002X'), false);
  });
});
