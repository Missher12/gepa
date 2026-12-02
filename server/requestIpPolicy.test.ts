import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { requestIp } from './requestIpPolicy.js';

describe('request IP policy', () => {
  it('uses Express trusted-proxy resolution and ignores arbitrary X-Real-IP input', () => {
    assert.equal(requestIp({ ip: '203.0.113.9', headers: { 'x-real-ip': '198.51.100.77' } }), '203.0.113.9');
  });

  it('normalizes IPv4-mapped socket addresses only as a fallback', () => {
    assert.equal(requestIp({ socket: { remoteAddress: '::ffff:127.0.0.1' } }), '127.0.0.1');
  });
});
