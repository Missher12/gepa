import React, { useEffect, useState, useCallback } from 'react';
import { motion } from 'motion/react';
import { Activity, Plus, Edit3, Trash2, CheckCircle2, ScanLine, Ticket, LogIn, User, RefreshCw, Search } from 'lucide-react';
import { fetchAuditLogs } from '../api';
import toast from 'react-hot-toast';
import SettingsPageHeader, { settingsSecondaryButtonClass } from '../components/SettingsPageHeader';

const ACTION_ICONS: Record<string, React.ReactNode> = {
  '创建活动': <Plus className="w-3.5 h-3.5" />,
  '删除活动': <Trash2 className="w-3.5 h-3.5" />,
  '创建展商': <Plus className="w-3.5 h-3.5" />,
  '编辑展商': <Edit3 className="w-3.5 h-3.5" />,
  '删除展商': <Trash2 className="w-3.5 h-3.5" />,
  '签到核销': <CheckCircle2 className="w-3.5 h-3.5" />,
  '扫码核销': <ScanLine className="w-3.5 h-3.5" />,
  '新增赠票': <Ticket className="w-3.5 h-3.5" />,
  '展商登记': <User className="w-3.5 h-3.5" />,
  '登录': <LogIn className="w-3.5 h-3.5" />,
};

export default function AuditLog() {
  const [logs, setLogs] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [search, setSearch] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try { setLogs(await fetchAuditLogs()); } catch { toast.error('加载审计日志失败'); }
    setLoading(false);
  }, []);

  useEffect(() => { load(); }, [load]);

  const filtered = logs.filter(log => {
    if (!search.trim()) return true;
    const kw = search.toLowerCase();
    return (log.action || '').toLowerCase().includes(kw) ||
      (log.detail || '').toLowerCase().includes(kw) ||
      (log.user || '').toLowerCase().includes(kw) ||
      (log.time || '').toLowerCase().includes(kw);
  });

  return (
    <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="h-auto w-full space-y-5 overflow-visible pb-4 lg:h-full lg:overflow-y-auto no-scrollbar">
      <SettingsPageHeader
        icon={<Activity className="h-4.5 w-4.5" />}
        title="操作日志"
        description="记录系统中所有关键操作与敏感字段查看记录，便于追溯"
        actions={(
          <button type="button" onClick={load} disabled={loading} className={settingsSecondaryButtonClass}>
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} /> 刷新日志
          </button>
        )}
      />

      <section className="nixtio-card rounded-[26px] p-5 sm:p-6 flex flex-col gap-4">
        <div className="relative">
          <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-[#7A8296]" />
          <input
            type="text"
            value={search}
            onChange={e => setSearch(e.target.value)}
            placeholder="搜索操作类型、详情、操作人或时间..."
            className="min-h-11 w-full rounded-2xl border border-[#E2E6EE] bg-[#F5F7FA] pl-10 pr-4 text-sm text-[#1A1F2C] outline-none transition-all placeholder:text-[#98A0B3] focus:border-[#4B5568]/45 focus:bg-white"
          />
        </div>

        <div className="rounded-[20px] border border-[#EAEDF4] bg-white/80 overflow-hidden">
          {filtered.length === 0 ? (
            <p className="text-center py-12 text-[#8A92A6] text-xs font-medium">
              {search ? '没有匹配的操作记录' : '暂无操作记录'}
            </p>
          ) : (
            <div className="divide-y divide-[#EFF1F6]">
              {filtered.slice(0, 200).map((log) => (
                <div key={log.id} className="px-4 sm:px-5 py-3.5 flex items-center gap-3.5 hover:bg-[#F7F8FB] transition-colors">
                  <div className="w-8.5 h-8.5 rounded-xl border border-[#E5E8F0] bg-[#F2F4F8] text-[#4B5568] flex items-center justify-center shrink-0">
                    {ACTION_ICONS[log.action] || <Activity className="w-3.5 h-3.5" />}
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-[13px] font-bold text-[#1A1F2C]">{log.action}</span>
                      <span className="text-[11px] text-[#7A8296] date-number">
                        {new Date(log.time).toLocaleString('zh-CN', { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' })}
                      </span>
                    </div>
                    <p className="text-xs text-[#5A6275] truncate mt-0.5">{log.detail}</p>
                  </div>
                  <span className="text-[11px] font-semibold text-[#5A6275] bg-[#F2F4F8] border border-[#E5E8F0] px-2.5 py-1 rounded-full shrink-0">
                    {log.user}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>
    </motion.div>
  );
}
