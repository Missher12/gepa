export interface EndpointStatusCard {
  name: string;
  count: number;
  avgLatency: number;
  errorRate: string;
}

type EndpointMetrics = Omit<EndpointStatusCard, 'name'>;

export interface ApiStatusSummary {
  analysisCount: number;
  endpoints: Record<string, EndpointMetrics>;
}

export type ApiStatusDataState =
  | { kind: 'unavailable'; message: '监控数据暂不可用' }
  | { kind: 'no-data'; message: '暂无请求数据' }
  | null;

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown>
    : null;
}

function analysisCount(summary: unknown): number {
  const value = asRecord(summary)?.analysisCount;
  return typeof value === 'number' && Number.isFinite(value) && value > 0
    ? Math.floor(value)
    : 0;
}

function isValidSummary(summary: unknown): boolean {
  const record = asRecord(summary);
  if (!record || typeof record.analysisCount !== 'number' || !Number.isFinite(record.analysisCount) || record.analysisCount < 0) {
    return false;
  }
  const endpoints = asRecord(record.endpoints);
  if (!endpoints) return false;
  return Object.values(endpoints).every((metrics) => {
    const endpoint = asRecord(metrics);
    return !!endpoint
      && typeof endpoint.count === 'number' && Number.isFinite(endpoint.count) && endpoint.count >= 0
      && typeof endpoint.avgLatency === 'number' && Number.isFinite(endpoint.avgLatency) && endpoint.avgLatency >= 0
      && typeof endpoint.errorRate === 'string';
  });
}

export function endpointCards(summary: unknown): EndpointStatusCard[] {
  const endpoints = asRecord(asRecord(summary)?.endpoints);
  if (!endpoints) return [];

  return Object.entries(endpoints).flatMap(([name, metrics]) => {
    const endpoint = asRecord(metrics);
    if (!endpoint || typeof endpoint.count !== 'number' || typeof endpoint.avgLatency !== 'number' || typeof endpoint.errorRate !== 'string') {
      return [];
    }
    return [{ name, count: endpoint.count, avgLatency: endpoint.avgLatency, errorRate: endpoint.errorRate }];
  });
}

export function recentRequestScopeLabel(summary: unknown): string {
  return `最近 ${analysisCount(summary)} 条请求`;
}

export function apiStatusDataState(summary: unknown): ApiStatusDataState {
  if (!isValidSummary(summary)) {
    return { kind: 'unavailable', message: '监控数据暂不可用' };
  }
  if (analysisCount(summary) === 0 || endpointCards(summary).length === 0) {
    return { kind: 'no-data', message: '暂无请求数据' };
  }
  return null;
}
