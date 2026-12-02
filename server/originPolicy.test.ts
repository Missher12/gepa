import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createOriginPolicy } from './originPolicy.js';

describe('origin policy', () => {
  it('allows explicitly configured origins with credentials', () => {
    const policy = createOriginPolicy('https://admin.example.com, https://ops.example.com');
    assert.equal(policy.isAllowed('https://admin.example.com', 'verify.example.com'), true);
    assert.deepEqual(policy.corsOptions('https://admin.example.com', 'verify.example.com'), {
      origin: 'https://admin.example.com',
      credentials: true,
    });
  });

  it('allows same-host browser origins when no explicit allowlist is set', () => {
    const policy = createOriginPolicy('');
    assert.equal(policy.isAllowed('https://verify.example.com', 'verify.example.com'), true);
    assert.deepEqual(policy.corsOptions('https://verify.example.com', 'verify.example.com'), {
      origin: 'https://verify.example.com',
      credentials: true,
    });
  });

  it('rejects cross-origin browser requests when no allowlist is set', () => {
    const policy = createOriginPolicy('');
    assert.equal(policy.isAllowed('https://evil.example.com', 'verify.example.com'), false);
    assert.deepEqual(policy.corsOptions('https://evil.example.com', 'verify.example.com'), { origin: false });
  });

  it('rejects malformed origins', () => {
    const policy = createOriginPolicy('');
    assert.equal(policy.isAllowed('not a url', 'verify.example.com'), false);
  });

  it('allows non-browser requests without an origin header', () => {
    const policy = createOriginPolicy('');
    assert.deepEqual(policy.corsOptions(undefined, 'verify.example.com'), { origin: true });
  });
});
