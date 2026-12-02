import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { sanitizeLogPath } from './requestLogPolicy.js';

describe('request log policy', () => {
  it('keeps path metrics while dropping all query string data', () => {
    assert.equal(
      sanitizeLogPath('/api/sse?token=secret-token&phone=13800138000&idNumber=abc'),
      '/api/sse',
    );
  });

  it('normalizes absolute URLs to their pathname only', () => {
    assert.equal(
      sanitizeLogPath('https://verify.example.com/api/public/ticket-status?vc=code#frag'),
      '/api/public/ticket-status',
    );
  });

  it('falls back to a safe slash-prefixed path for malformed input', () => {
    assert.equal(sanitizeLogPath('api/state?password=x'), '/api/state');
  });
});
