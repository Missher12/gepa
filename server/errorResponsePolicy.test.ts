import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { clientErrorResponse } from './errorResponsePolicy.js';

describe('client error responses', () => {
  it('maps malformed JSON to a safe client error', () => {
    assert.deepEqual(clientErrorResponse({ type: 'entity.parse.failed' }), { status: 400, error: '请求格式错误' });
  });

  it('maps an oversized request body to a safe client error', () => {
    assert.deepEqual(clientErrorResponse({ type: 'entity.too.large' }), { status: 413, error: '请求体过大' });
  });

  it('keeps unexpected failures as generic server errors', () => {
    assert.deepEqual(clientErrorResponse(new Error('database failure')), { status: 500, error: '服务器内部错误' });
  });
});
