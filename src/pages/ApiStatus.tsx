import React, { useCallback, useEffect, useState } from 'react';
import { motion } from 'motion/react';
import { Activity, AlertTriangle, Clock3, RefreshCw } from 'lucide-react';
import { fetchHealthSummary } from '../api';
import {
  apiStatusDataState,
  endpointCards,
  recentRequestScopeLabel,
  type EndpointStatusCard,
} from '../apiStatusPresentation';
import SettingsPageHeader, { settingsSecondaryButtonClass } from '../components/SettingsPageHeader';

function EndpointCard({ endpoint }: { endpoint: EndpointStatusCard; key?: string }) {
  const errorRate = Number(endpoint.errorRate);
  const state = errorRate > 0 ? '异常' : endpoint.avgLatency >= 300 ? '较慢' : '正常';
  const tone = errorRate > 0
    ? 'text-rose-700 bg-rose-50 border-rose-200'
    : endpoint.avgLatency >= 300
      ? 'text-[#5A6275] bg-[#F1F3F7] border-[#DCE0E9]'
      : 'text-[#2C3242] bg-[#F1F3F7] border-[#E2E6EE]';

  return (
    <div className="nixtio-card min-h-[148px] rounded-[24px] p-5 flex flex-col justify-between">
      <div className="flex items-start justify-between gap-3">
        <p className="min-w-0 break-all text-xs font-semibold leading-5 text-[#2C3242] stat-number">{endpoint.name}</p>
        <span className={`shrink-0 rounded-full border px-2.5 py-0.5 text-[10px] font-semibold ${tone}`}>{state}</span>
      </div>
      <div className="mt-6 flex items-end justify-between gap-4 stat-number">
        <div>
          <p className="text-3xl font-bold text-[#1A1F2C]">{endpoint.avgLatency}</p>
          <p className="mt-1 text-xs text-[#7A8296]">平均响应 ms</p>
        </div>
        <div className="text-right text-xs text-[#7A8296]">
          <p><span className="font-bold text-[#1A1F2C]">{endpoint.count}</span> 次调用</p>
          <p className="mt-1"><span className="font-bold text-[#1A1F2C]">{endpoint.errorRate}%</span> 错误率</p>
        </div>
      </div>
    </div>
  );
}

export default function ApiStatus() {
  const [summary, setSummary] = useState<unknown>();
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    setRefreshing(true);
    try {
      setSummary(await fetchHealthSummary());
    } catch {
      setSummary(null);
    } finally {
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void load();
    const interval = window.setInterval(load, 5000);
    return () => window.clearInterval(interval);
  }, [load]);

  const endpoints = endpointCards(summary);
  const dataState = apiStatusDataState(summary);

  return (
    <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} className="h-auto w-full space-y-5 overflow-visible pb-4 lg:h-full lg:overflow-y-auto no-scrollbar">
      <SettingsPageHeader
        icon={<Activity className="h-4.5 w-4.5" />}
        title="接口运行状态"
        description={`${recentRequestScopeLabel(summary)}的真实运行数据`}
        actions={(
          <button type="button" onClick={() => void load()} disabled={refreshing} title="刷新监控数据" aria-label="刷新监控数据" className={settingsSecondaryButtonClass}>
            <RefreshCw className={`h-4 w-4 ${refreshing ? 'animate-spin' : ''}`} /> 刷新状态
          </button>
        )}
      />

      {dataState ? (
        <div className="nixtio-card flex min-h-[240px] flex-col items-center justify-center rounded-[26px] px-6 text-center">
          {dataState.kind === 'unavailable'
            ? <AlertTriangle className="mb-3 h-8 w-8 text-[#7A8296]" />
            : <Clock3 className="mb-3 h-8 w-8 text-[#8A92A6]" />}
          <p className="text-sm font-bold text-[#1A1F2C]">{dataState.message}</p>
          <p className="mt-1 text-xs text-[#7A8296] stat-number">页面每 5 秒自动刷新</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {endpoints.map((endpoint) => <EndpointCard key={endpoint.name} endpoint={endpoint} />)}
        </div>
      )}
    </motion.div>
  );
}
