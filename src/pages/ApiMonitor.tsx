import React, { useState, useEffect, useCallback } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Activity, Server, Clock, CheckCircle2, XCircle, ArrowRightLeft, Shield, BarChart3, Database } from 'lucide-react';
import { AreaChart, Area, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid } from 'recharts';
import { fetchApiLogs, fetchHealthSummary } from '../api';
import SettingsPageHeader, { settingsSecondaryButtonClass } from '../components/SettingsPageHeader';

interface ApiLog {
  id: string;
  method: string;
  path: string;
  status: number;
  duration: number;
  timestamp: string;
  reqSize: string;
  resSize: string;
}

export default function ApiMonitor() {
  const [logs, setLogs] = useState<ApiLog[]>([]);
  const [isLive, setIsLive] = useState(true);
  const [filter, setFilter] = useState<'all' | 'success' | 'error'>('all');
  const [chartData, setChartData] = useState<{ time: string; latency: number; requests: number }[]>([]);
  const [avgLatency, setAvgLatency] = useState(0);
  const [successRate, setSuccessRate] = useState(100);
  const [retainedCount, setRetainedCount] = useState(0);
  const [retentionLimit, setRetentionLimit] = useState(0);
  const [analysisCount, setAnalysisCount] = useState(0);
  const [endpointMetrics, setEndpointMetrics] = useState<Record<string, { count: number; avgLatency: number; errorRate: string }>>({});
  const [uptime, setUptime] = useState(0);
  const [telemetryAvailable, setTelemetryAvailable] = useState(true);

  const loadData = useCallback(async () => {
    try {
      const [freshLogs, summary] = await Promise.all([
        fetchApiLogs(),
        fetchHealthSummary(),
      ]);
      setLogs(freshLogs);
      setAvgLatency(summary.avgLatency);
      setSuccessRate(100 - Number(summary.errorRate));
      setRetainedCount(summary.retainedCount);
      setRetentionLimit(summary.retentionLimit);
      setAnalysisCount(summary.analysisCount);
      setEndpointMetrics(summary.endpoints);
      setUptime(summary.uptime);
      setTelemetryAvailable(true);

      const now = new Date();
      const timeLabel = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
      setChartData(prev => {
        const next = [...prev.slice(-29), { time: timeLabel, latency: summary.avgLatency, requests: freshLogs.filter(l => l.timestamp > new Date(Date.now() - 60000).toISOString()).length }];
        return next;
      });
    } catch {
      setTelemetryAvailable(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  useEffect(() => {
    if (!isLive) return;
    const interval = setInterval(loadData, 5000);
    return () => clearInterval(interval);
  }, [isLive, loadData]);

  const filteredLogs = logs.filter(log => {
    if (filter === 'success') return log.status < 400;
    if (filter === 'error') return log.status >= 400;
    return true;
  });

  const uptimeStr = (() => {
    const h = Math.floor(uptime / 3600);
    const m = Math.floor((uptime % 3600) / 60);
    return `${h}h ${m}m`;
  })();

  return (
    <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="flex h-auto w-full flex-col gap-5 overflow-visible pb-4 lg:h-full lg:overflow-y-auto no-scrollbar">
      <SettingsPageHeader
        icon={<Server className="h-4.5 w-4.5" />}
        title="API 监控大盘"
        description="实时监控请求状态、调用延迟与系统吞吐量"
        className="shrink-0"
        actions={(
          <>
            <div className="flex items-center gap-2 px-3.5 py-2 rounded-full text-xs font-semibold border border-[#E2E6EE] bg-[#F4F6FA] text-[#3F485C]">
              <span className={`w-2 h-2 rounded-full ${!telemetryAvailable ? 'bg-[#94A3B8]' : isLive ? 'bg-[#2C3242] animate-pulse' : 'bg-[#CBD5E1]'}`} />
              {!telemetryAvailable ? '监控连接中断' : isLive ? '自动刷新中' : '已暂停刷新'}
            </div>
            <button
              type="button"
              onClick={() => setIsLive(!isLive)}
              className={settingsSecondaryButtonClass}
            >
              {isLive ? '暂停刷新' : '恢复刷新'}
            </button>
          </>
        )}
      />

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 shrink-0">
        <div className="nixtio-card min-h-[112px] p-4 sm:p-5 rounded-[24px] flex flex-col justify-between">
          <div className="flex items-center gap-2 text-[#5A6275] font-semibold text-xs">
            <span className="w-7 h-7 rounded-xl bg-[#F1F3F7] border border-[#E5E8F0] text-[#4B5568] flex items-center justify-center">
              <Activity className="w-3.5 h-3.5" />
            </span>
            当前保留请求
          </div>
          <div className="text-2xl sm:text-3xl font-bold text-[#1A1F2C] flex items-baseline gap-1.5 stat-number mt-3">
            {retainedCount.toLocaleString()} <span className="text-xs font-medium text-[#8A92A6]">/ {retentionLimit}</span>
          </div>
        </div>

        <div className="nixtio-card min-h-[112px] p-4 sm:p-5 rounded-[24px] flex flex-col justify-between">
          <div className="flex items-center gap-2 text-[#5A6275] font-semibold text-xs">
            <span className="w-7 h-7 rounded-xl bg-[#F1F3F7] border border-[#E5E8F0] text-[#4B5568] flex items-center justify-center">
              <Clock className="w-3.5 h-3.5" />
            </span>
            最近 {analysisCount} 条均耗
          </div>
          <div className="text-2xl sm:text-3xl font-bold text-[#1A1F2C] flex items-baseline gap-1.5 stat-number mt-3">
            {avgLatency} <span className="text-xs font-medium text-[#8A92A6]">ms</span>
          </div>
        </div>

        <div className="nixtio-card min-h-[112px] p-4 sm:p-5 rounded-[24px] flex flex-col justify-between">
          <div className="flex items-center gap-2 text-[#5A6275] font-semibold text-xs">
            <span className="w-7 h-7 rounded-xl bg-[#F1F3F7] border border-[#E5E8F0] text-[#4B5568] flex items-center justify-center">
              <Shield className="w-3.5 h-3.5" />
            </span>
            最近 {analysisCount} 条成功率
          </div>
          <div className="text-2xl sm:text-3xl font-bold text-[#1A1F2C] flex items-baseline gap-1.5 stat-number mt-3">
            {successRate.toFixed(1)} <span className="text-xs font-medium text-[#8A92A6]">%</span>
          </div>
        </div>

        <div className="nixtio-card min-h-[112px] p-4 sm:p-5 rounded-[24px] flex flex-col justify-between">
          <div className="flex items-center gap-2 text-[#5A6275] font-semibold text-xs">
            <span className="w-7 h-7 rounded-xl bg-[#F1F3F7] border border-[#E5E8F0] text-[#4B5568] flex items-center justify-center">
              <Clock className="w-3.5 h-3.5" />
            </span>
            持续运行时长
          </div>
          <div className="text-2xl sm:text-3xl font-bold text-[#1A1F2C] flex items-baseline gap-1.5 stat-number mt-3">
            {uptimeStr}
          </div>
        </div>
      </div>

      {/* Chart + Endpoint Summary */}
      <div className="flex h-auto min-h-0 shrink-0 flex-col gap-4 lg:h-[280px] lg:flex-row">
        <div className="nixtio-card h-[260px] min-h-[260px] rounded-[26px] flex-1 flex flex-col overflow-hidden lg:h-full lg:min-h-0">
          <div className="px-5 py-3.5 border-b border-[#EFF1F6] flex items-center justify-between shrink-0">
            <h3 className="text-xs font-bold text-[#1A1F2C] flex items-center gap-2">
              <BarChart3 className="w-4 h-4 text-[#4B5568]" /> 当前页面采样趋势 (ms)
            </h3>
          </div>
          <div className="flex-1 w-full p-4 pb-1 pl-0 relative min-h-0">
            <ResponsiveContainer width="100%" height={200} minWidth={0} minHeight={0}>
              <AreaChart data={chartData} margin={{ top: 5, right: 20, left: -20, bottom: 0 }}>
                <defs>
                  <linearGradient id="colorLatency" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#334155" stopOpacity={0.22} />
                    <stop offset="95%" stopColor="#334155" stopOpacity={0} />
                  </linearGradient>
                  <linearGradient id="colorRequests" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#94A3B8" stopOpacity={0.22} />
                    <stop offset="95%" stopColor="#94A3B8" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 4" vertical={false} stroke="rgba(100,116,139,0.14)" />
                <XAxis dataKey="time" axisLine={false} tickLine={false} tick={{ fontSize: 10, fill: '#7A8296' }} dy={8} />
                <YAxis yAxisId="left" axisLine={false} tickLine={false} tick={{ fontSize: 10, fill: '#7A8296' }} />
                <YAxis yAxisId="right" orientation="right" axisLine={false} tickLine={false} tick={{ fontSize: 10, fill: '#7A8296' }} />
                <Tooltip
                  contentStyle={{ borderRadius: '14px', border: '1px solid #E2E6EE', boxShadow: '0 8px 24px rgba(17,19,29,0.08)' }}
                  labelStyle={{ fontWeight: 'bold', color: '#1A1F2C', marginBottom: '4px' }}
                  itemStyle={{ fontSize: '12px', fontWeight: 600 }}
                />
                <Area yAxisId="left" type="monotone" dataKey="latency" name="延迟 (ms)" stroke="#2C3242" strokeWidth={2.2} fillOpacity={1} fill="url(#colorLatency)" isAnimationActive={false} />
                <Area yAxisId="right" type="monotone" dataKey="requests" name="请求数/分钟" stroke="#7A869A" strokeWidth={2} fillOpacity={1} fill="url(#colorRequests)" isAnimationActive={false} />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="nixtio-card rounded-[26px] w-[320px] flex-col overflow-hidden hidden lg:flex h-full shrink-0">
          <div className="px-5 py-3.5 border-b border-[#EFF1F6] shrink-0">
            <h3 className="text-xs font-bold text-[#1A1F2C] flex items-center gap-2">
              <Database className="w-4 h-4 text-[#4B5568]" /> 接口调用统计
            </h3>
          </div>
          <div className="flex-1 p-5 flex flex-col gap-3 overflow-y-auto min-h-0">
            {(() => {
              const sorted = (Object.entries(endpointMetrics) as Array<[string, { count: number; avgLatency: number; errorRate: string }]>)
                .sort((a, b) => b[1].count - a[1].count)
                .slice(0, 8);
              if (sorted.length === 0) {
                return <p className="text-xs text-[#8A92A6] text-center py-8">暂无调用记录</p>;
              }
              return sorted.map(([path, metrics]) => (
                <div key={path} className="flex items-center justify-between text-xs gap-2">
                  <span className="text-[#3F485C] font-medium truncate max-w-[170px] stat-number" title={path}>{path}</span>
                  <div className="flex items-center gap-2.5 shrink-0 stat-number">
                    <span className="text-[#8A92A6]">{metrics.count}次</span>
                    <span className="font-bold text-[#1A1F2C]">{metrics.avgLatency}ms</span>
                  </div>
                </div>
              ));
            })()}
          </div>
        </div>
      </div>

      {/* Logs Table */}
      <div className="nixtio-card flex-1 rounded-[26px] overflow-hidden flex flex-col min-h-[300px] shrink-0">
        <div className="px-5 py-3.5 border-b border-[#EFF1F6] flex flex-col sm:flex-row sm:items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3.5">
            <h3 className="text-xs font-bold text-[#1A1F2C] flex items-center gap-2">
              <ArrowRightLeft className="w-4 h-4 text-[#4B5568]" /> 实时调用日志
            </h3>
            <div className="inline-flex p-0.5 bg-[#F1F3F7] border border-[#E4E7EE] rounded-full">
              {([
                { id: 'all', label: '全部' },
                { id: 'success', label: '成功' },
                { id: 'error', label: '异常' },
              ] as const).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setFilter(tab.id)}
                  className={`px-3 py-1 text-[11px] font-semibold rounded-full transition-all cursor-pointer ${filter === tab.id ? 'nixtio-pill-dark text-white' : 'text-[#5A6275] hover:text-[#1A1F2C]'}`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>
          <button type="button" onClick={() => setLogs([])} className="text-xs text-[#5A6275] font-semibold hover:text-[#1A1F2C] transition-colors bg-white border border-[#E2E6EE] px-3.5 py-1.5 rounded-full w-max cursor-pointer">
            清空日志
          </button>
        </div>

        <div className="flex-1 overflow-auto relative">
          <table className="w-full text-left border-collapse table-fixed min-w-[700px]">
            <colgroup>
              <col className="w-24 sm:w-32 lg:w-36" />
              <col className="w-auto" />
              <col className="w-28 sm:w-32" />
              <col className="w-24 sm:w-28" />
              <col className="w-20 sm:w-28" />
            </colgroup>
            <thead className="sticky top-0 bg-white/95 z-10">
              <tr className="text-[11px] font-semibold text-[#7A8296] border-b border-[#EFF1F6]">
                <th className="px-4 py-3 truncate">时间</th>
                <th className="px-4 py-3 truncate">接口路径</th>
                <th className="px-4 py-3 truncate">状态</th>
                <th className="px-4 py-3 truncate">耗时</th>
                <th className="px-4 py-3 text-right truncate">尺寸</th>
              </tr>
            </thead>
            <tbody>
              <AnimatePresence initial={false}>
                {filteredLogs.slice(0, 100).map((log) => (
                  <motion.tr
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    transition={{ duration: 0.18 }}
                    key={log.id}
                    className="hover:bg-[#F7F8FB] transition-colors border-b border-[#F1F3F7] last:border-0"
                  >
                    <td className="px-4 py-3 text-xs font-medium text-[#5A6275] whitespace-nowrap truncate date-number">
                      {new Date(log.timestamp).toLocaleTimeString('zh-CN', { hour12: false, hour: '2-digit', minute: '2-digit', second: '2-digit' })}
                    </td>
                    <td className="px-4 py-3 truncate pr-4">
                      <div className="flex items-center gap-2.5">
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-[#F1F3F7] border border-[#E4E7EE] text-[#3F485C] w-14 text-center shrink-0">
                          {log.method}
                        </span>
                        <span className="text-xs font-medium text-[#1A1F2C] truncate stat-number">{log.path}</span>
                      </div>
                    </td>
                    <td className="px-4 py-3 truncate">
                      {log.status < 400 ? (
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 bg-[#F1F3F7] text-[#2C3242] text-xs font-semibold rounded-full stat-number">
                          <CheckCircle2 className="w-3.5 h-3.5 text-[#4B5568]" /> {log.status}
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 bg-rose-50 text-rose-700 text-xs font-semibold rounded-full stat-number">
                          <XCircle className="w-3.5 h-3.5" /> {log.status}
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3 truncate">
                      <span className="text-xs font-bold text-[#1A1F2C] stat-number">
                        {log.duration} ms
                      </span>
                    </td>
                    <td className="px-4 py-3 text-[11px] font-medium text-[#7A8296] text-right truncate stat-number">
                      <div className="flex flex-col items-end gap-0.5">
                        <span>↑ {log.reqSize}</span>
                        <span>↓ {log.resSize}</span>
                      </div>
                    </td>
                  </motion.tr>
                ))}
              </AnimatePresence>
            </tbody>
          </table>

          {filteredLogs.length === 0 && (
            <div className="py-16 text-center text-[#8A92A6] text-xs font-medium">
              暂无活动日志 — API 请求将实时显示在此处
            </div>
          )}
        </div>
      </div>
    </motion.div>
  );
}
