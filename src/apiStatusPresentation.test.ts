import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

let endpointCards: undefined | ((summary: unknown) => any[]);
let recentRequestScopeLabel: undefined | ((summary: unknown) => string);
let apiStatusDataState: undefined | ((summary: unknown) => any);

try {
  ({ endpointCards, recentRequestScopeLabel, apiStatusDataState } = await import('./apiStatusPresentation.js'));
} catch {
  // The first RED run exercises the missing policy through the assertions below.
}

const observedSummary = {
  retainedCount: 12,
  retentionLimit: 500,
  analysisCount: 3,
  endpoints: {
    'POST /api/tickets': { count: 2, avgLatency: 40, errorRate: '50.0' },
    'GET /api/health': { count: 1, avgLatency: 5, errorRate: '0.0' },
  },
};

describe('API status presentation', () => {
  it('creates endpoint cards only from observed endpoint metrics', () => {
    assert.ok(endpointCards, 'endpointCards must be exported');
    assert.deepEqual(endpointCards!(observedSummary), [
      { name: 'POST /api/tickets', count: 2, avgLatency: 40, errorRate: '50.0' },
      { name: 'GET /api/health', count: 1, avgLatency: 5, errorRate: '0.0' },
    ]);
  });

  it('labels the analysis scope instead of implying an all-time request total', () => {
    assert.ok(recentRequestScopeLabel, 'recentRequestScopeLabel must be exported');
    assert.equal(recentRequestScopeLabel!(observedSummary), '最近 3 条请求');
  });

  it('distinguishes unavailable telemetry from an observed empty window', () => {
    assert.ok(apiStatusDataState, 'apiStatusDataState must be exported');
    assert.deepEqual(apiStatusDataState!(undefined), {
      kind: 'unavailable',
      message: '监控数据暂不可用',
    });
    assert.deepEqual(apiStatusDataState!({ error: 'timeout' }), {
      kind: 'unavailable',
      message: '监控数据暂不可用',
    });
    assert.deepEqual(apiStatusDataState!({ ...observedSummary, analysisCount: 0, endpoints: {} }), {
      kind: 'no-data',
      message: '暂无请求数据',
    });
    assert.equal(apiStatusDataState!(observedSummary), null);
  });
});
