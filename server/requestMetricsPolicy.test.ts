import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

let summarizeRequestMetrics: undefined | ((logs: any[], retentionLimit: number, uptime: number) => any);

try {
  ({ summarizeRequestMetrics } = await import('./requestMetricsPolicy.js'));
} catch {
  // The first RED run exercises the missing policy through the assertion below.
}

describe('request metrics policy', () => {
  it('summarizes the retained analysis window by method and sanitized path', () => {
    assert.ok(summarizeRequestMetrics, 'summarizeRequestMetrics must be exported');

    const summary = summarizeRequestMetrics!([
      { method: 'get', path: '/api/tickets?ticket=private', status: 200, duration: 10 },
      { method: 'POST', path: '/api/tickets?ticket=another', status: 500, duration: 30 },
      { method: 'GET', path: 'https://verify.example.com/api/health?token=secret', status: 404, duration: 50 },
    ], 500, 12.5);

    assert.deepEqual(summary, {
      uptime: 12.5,
      retainedCount: 3,
      retentionLimit: 500,
      analysisCount: 3,
      avgLatency: 30,
      errorRate: '66.7',
      endpoints: {
        'GET /api/tickets': { count: 1, avgLatency: 10, errorRate: '0.0' },
        'POST /api/tickets': { count: 1, avgLatency: 30, errorRate: '100.0' },
        'GET /api/health': { count: 1, avgLatency: 50, errorRate: '100.0' },
      },
    });
  });

  it('uses only the newest 100 retained requests for calculations', () => {
    assert.ok(summarizeRequestMetrics, 'summarizeRequestMetrics must be exported');

    const logs = Array.from({ length: 150 }, (_, index) => ({
      method: 'GET',
      path: index < 100 ? '/api/recent' : '/api/older',
      status: index === 99 ? 500 : 200,
      duration: index < 100 ? 10 : 999,
    }));
    const summary = summarizeRequestMetrics!(logs, 500, 0);

    assert.equal(summary.retainedCount, 150);
    assert.equal(summary.analysisCount, 100);
    assert.equal(summary.avgLatency, 10);
    assert.equal(summary.errorRate, '1.0');
    assert.deepEqual(summary.endpoints, {
      'GET /api/recent': { count: 100, avgLatency: 10, errorRate: '1.0' },
    });
  });
});
