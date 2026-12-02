import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  createTencentIdentityVerificationProvider,
  createTencentIdentityVerificationProviderFromEnv,
} from './tencentIdentityVerificationProvider.js';

describe('Tencent FaceID identity verification provider', () => {
  it('stays disabled when either server credential is missing', () => {
    const provider = createTencentIdentityVerificationProviderFromEnv({
      TENCENTCLOUD_SECRET_ID: 'id-only',
    });
    assert.equal(provider.name, 'disabled');
    assert.equal(provider.configured, false);
  });

  it('sends only the required name and ID fields and maps the provider result', async () => {
    let request: unknown;
    const provider = createTencentIdentityVerificationProvider({
      secretId: 'test-id',
      secretKey: 'test-key',
      client: {
        async IdCardVerification(input) {
          request = input;
          return { Result: 0, RequestId: 'request-1' };
        },
      },
    });
    const result = await provider.verify(
      { name: '张三', idNumber: '11010519491231002X' },
      new AbortController().signal,
    );
    assert.deepEqual(request, { Name: '张三', IdCard: '11010519491231002X' });
    assert.deepEqual(result, { outcome: 'verified', requestId: 'request-1' });
  });

  it('does not return a late result after cancellation', async () => {
    let resolve!: (value: unknown) => void;
    const provider = createTencentIdentityVerificationProvider({
      secretId: 'test-id',
      secretKey: 'test-key',
      client: {
        IdCardVerification: () => new Promise(value => { resolve = value; }),
      },
    });
    const controller = new AbortController();
    const pending = provider.verify({ name: '李四', idNumber: '11010519491231002X' }, controller.signal);
    controller.abort();
    await assert.rejects(pending, (error: any) => error?.name === 'AbortError');
    resolve({ Result: '0' });
  });
});
