import { sanitizeLogPath } from './requestLogPolicy.js';

export const REQUEST_METRICS_ANALYSIS_LIMIT = 100;

export interface RequestMetricLog {
  method: unknown;
  path: unknown;
  status: unknown;
  duration: unknown;
}

export interface EndpointRequestMetrics {
  count: number;
  avgLatency: number;
  errorRate: string;
}

export interface RequestMetricsSummary {
  uptime: number;
  retainedCount: number;
  retentionLimit: number;
  analysisCount: number;
  avgLatency: number;
  errorRate: string;
  endpoints: Record<string, EndpointRequestMetrics>;
}

interface MutableEndpointMetrics {
  count: number;
  totalLatency: number;
  errorCount: number;
}

function nonNegativeNumber(value: unknown): number {
  const numeric = Number(value);
  return Number.isFinite(numeric) && numeric >= 0 ? numeric : 0;
}

function retentionCount(value: unknown): number {
  return Math.floor(nonNegativeNumber(value));
}

function endpointKey(log: RequestMetricLog): string {
  const method = String(log.method || 'UNKNOWN').trim().toUpperCase() || 'UNKNOWN';
  return `${method} ${sanitizeLogPath(String(log.path || '/'))}`;
}

function errorRate(errorCount: number, count: number): string {
  return count > 0 ? ((errorCount / count) * 100).toFixed(1) : '0.0';
}

export function summarizeRequestMetrics(
  logs: readonly RequestMetricLog[],
  retentionLimit: number,
  uptime: number,
): RequestMetricsSummary {
  const retained = logs.slice(0, retentionCount(retentionLimit));
  const analysis = retained.slice(0, REQUEST_METRICS_ANALYSIS_LIMIT);
  const endpointTotals: Record<string, MutableEndpointMetrics> = {};
  let totalLatency = 0;
  let errorCount = 0;

  for (const log of analysis) {
    const duration = nonNegativeNumber(log.duration);
    const isError = nonNegativeNumber(log.status) >= 400;
    const key = endpointKey(log);
    const endpoint = endpointTotals[key] ||= { count: 0, totalLatency: 0, errorCount: 0 };

    totalLatency += duration;
    errorCount += Number(isError);
    endpoint.count++;
    endpoint.totalLatency += duration;
    endpoint.errorCount += Number(isError);
  }

  const endpoints = Object.fromEntries(Object.entries(endpointTotals).map(([key, endpoint]) => [key, {
    count: endpoint.count,
    avgLatency: Math.round(endpoint.totalLatency / endpoint.count),
    errorRate: errorRate(endpoint.errorCount, endpoint.count),
  }]));

  return {
    uptime: nonNegativeNumber(uptime),
    retainedCount: retained.length,
    retentionLimit: retentionCount(retentionLimit),
    analysisCount: analysis.length,
    avgLatency: analysis.length > 0 ? Math.round(totalLatency / analysis.length) : 0,
    errorRate: errorRate(errorCount, analysis.length),
    endpoints,
  };
}
