import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';

describe('API telemetry source integrity', () => {
  const statusSource = readFileSync(new URL('./pages/ApiStatus.tsx', import.meta.url), 'utf8');
  const monitorSource = readFileSync(new URL('./pages/ApiMonitor.tsx', import.meta.url), 'utf8');

  it('does not synthesize endpoint health, latency, or fallback success', () => {
    assert.doesNotMatch(statusSource, /Math\.random|ALL_ENDPOINTS|default speeds|fake/i);
    assert.match(statusSource, /endpointCards\(summary\)/);
    assert.match(statusSource, /apiStatusDataState\(summary\)/);
  });

  it('labels retained and analyzed windows without claiming all-time totals', () => {
    assert.doesNotMatch(monitorSource, /接口总请求/);
    assert.match(monitorSource, /当前保留请求/);
    assert.match(monitorSource, /analysisCount/);
    assert.match(monitorSource, /endpointMetrics/);
  });
});
