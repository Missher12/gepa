import React, { useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowDownLeft,
  ArrowUpRight,
  CalendarDays,
  ChevronRight,
  ClipboardList,
  ScanLine,
  Search,
  ShieldAlert,
  Ticket,
  Users,
  X,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { eventsData, signeesData, ticketsData, verifyRecordsData } from '../store';
import { getUserPerms } from '../api';
import { useLiveRefresh } from '../utils/liveRefresh';
import {
  buildChannelDistribution,
  buildEventProgressItems,
  buildHourlyTrafficSeries,
  buildSevenDayTrafficSeries,
  computeDashboardSummary,
  filterDashboardScope,
  type TrafficPoint,
} from '../utils/dashboardMetrics';
import {
  buildCredentialPassPreview,
  buildTicketPassPreview,
} from '../utils/passPreview';
import { buildGlobalSearchResults } from '../utils/globalSearch';
import { resolveCommandAction } from '../utils/commandDock';
import PassDesignCard from '../components/PassDesignCard';
import DigitScroll from '../components/DigitScroll';
import SvgProgressRing from '../components/SvgProgressRing';
import { useActiveEventId } from '../utils/activeEvent';
import { cn } from '../utils/cn';

const IOS_SPRING = { type: 'spring' as const, stiffness: 440, damping: 32, mass: 0.82 };
const HAPTIC_SPRING = { type: 'spring' as const, stiffness: 540, damping: 28, mass: 0.65 };
const EASE = [0.16, 1, 0.3, 1] as const;

type ChartMode = '7d' | '24h' | 'failed';

function BentoChartTooltip({
  active,
  payload,
  label,
}: {
  active?: boolean;
  payload?: Array<{ payload?: TrafficPoint }>;
  label?: string;
}) {
  if (!active || !payload?.length) return null;
  const point = payload[0]?.payload;
  if (!point) return null;

  return (
    <div className="bg-[#1B1E28]/95 backdrop-blur-xl text-white border border-white/12 rounded-2xl px-3.5 py-2.5 shadow-xl min-w-[148px] flex flex-col gap-1">
      <p className="text-[11px] font-medium text-white/60 date-number pb-1.5 border-b border-white/10">
        {label}
      </p>
      <div className="flex items-center justify-between gap-4 text-xs">
        <span className="text-white/75">通过</span>
        <span className="font-semibold text-[#E2E6F0] stat-number">{point.verified}</span>
      </div>
      <div className="flex items-center justify-between gap-4 text-xs">
        <span className="text-white/75">总计</span>
        <span className="font-semibold text-white stat-number">{point.total}</span>
      </div>
      <div className="flex items-center justify-between gap-4 text-xs">
        <span className="text-white/75">拦截</span>
        <span className="font-semibold text-white/70 stat-number">{point.failed}</span>
      </div>
    </div>
  );
}

function formatRecordTimestamp(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '--:--';
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  const hh = String(date.getHours()).padStart(2, '0');
  const mm = String(date.getMinutes()).padStart(2, '0');
  return `${month}-${day} ${hh}:${mm}`;
}

export default function Dashboard() {
  const navigate = useNavigate();
  const [, setTick] = useState(0);
  const [globalActiveEventId, setGlobalActiveEventId] = useActiveEventId();
  const [scopeMode, setScopeMode] = useState<'active' | 'all'>('active');
  const [chartMode, setChartMode] = useState<ChartMode>('7d');
  const [commandInput, setCommandInput] = useState('');
  const [commandOpen, setCommandOpen] = useState(false);

  const prevGlobalRef = useRef(globalActiveEventId);
  React.useEffect(() => {
    if (globalActiveEventId && globalActiveEventId !== prevGlobalRef.current) {
      prevGlobalRef.current = globalActiveEventId;
      setScopeMode('active');
    }
  }, [globalActiveEventId]);

  const effectiveEventId = scopeMode === 'active' ? (globalActiveEventId || eventsData[0]?.id || '') : '';

  useLiveRefresh(() => setTick((t) => t + 1));

  const userPerms = getUserPerms();

  const scoped = useMemo(
    () => filterDashboardScope(eventsData, signeesData, ticketsData, verifyRecordsData, effectiveEventId),
    [effectiveEventId, eventsData.length, signeesData.length, ticketsData.length, verifyRecordsData.length],
  );

  const summary = useMemo(
    () => computeDashboardSummary(scoped.events, scoped.signees, scoped.tickets, scoped.verifyRecords),
    [scoped],
  );

  const totalQuota = useMemo(
    () => scoped.events.reduce((sum, ev) => sum + ev.exhibitors.reduce((s, ex) => s + (ex.maxAttendees || 0), 0), 0),
    [scoped.events],
  );
  const submittedExhibitors = useMemo(
    () => scoped.events.reduce((sum, ev) => sum + ev.exhibitors.filter(ex => ex.hasSubmitted).length, 0),
    [scoped.events],
  );
  const exhibitorSubmitRate = summary.totalExhibitors > 0
    ? Math.round((submittedExhibitors / summary.totalExhibitors) * 100)
    : 0;
  const ticketEnterRate = summary.totalTickets > 0
    ? Math.round((summary.enteredTickets / summary.totalTickets) * 100)
    : 0;
  const activeEventObj = useMemo(
    () => eventsData.find(e => e.id === (globalActiveEventId || eventsData[0]?.id)) || eventsData[0] || null,
    [globalActiveEventId, eventsData.length],
  );

  const trafficSeries = useMemo(() => {
    if (chartMode === '24h') {
      return buildHourlyTrafficSeries(scoped.verifyRecords, new Date(), 8);
    }
    return buildSevenDayTrafficSeries(scoped.events, scoped.verifyRecords, new Date());
  }, [scoped.events, scoped.verifyRecords, chartMode]);

  const activeDataKey: 'verified' | 'failed' = chartMode === 'failed' ? 'failed' : 'verified';

  const eventProgressItems = useMemo(
    () => buildEventProgressItems(eventsData, signeesData),
    [eventsData.length, signeesData.length],
  );

  const channelDistribution = useMemo(
    () => buildChannelDistribution(scoped.verifyRecords, scoped.signees, scoped.tickets),
    [scoped.verifyRecords, scoped.signees, scoped.tickets],
  );

  const ticketPreview = useMemo(
    () => buildTicketPassPreview(scoped.events, scoped.tickets),
    [scoped.events, scoped.tickets],
  );

  const credentialPreview = useMemo(
    () => buildCredentialPassPreview(scoped.events, scoped.signees),
    [scoped.events, scoped.signees],
  );

  const recentFeed = useMemo(() => {
    return [...scoped.verifyRecords]
      .sort((a, b) => new Date(b.time).getTime() - new Date(a.time).getTime())
      .slice(0, 5);
  }, [scoped.verifyRecords]);

  const dockResults = useMemo(() => buildGlobalSearchResults({
    query: commandInput,
    permissions: userPerms,
    navItems: [
      { label: '数据面板', path: '/', perm: 'dashboard' },
      { label: '活动管理', path: '/events', perm: 'events' },
      { label: '登记管理', path: '/registrations', perm: 'events' },
      { label: '签到管理', path: '/sign-in', perm: 'sign_in' },
      { label: '赠票管理', path: '/tickets', perm: 'tickets' },
      { label: '扫码核销', path: '/scan', perm: 'scan' },
      { label: '系统设置', path: '/settings', perm: 'settings' },
    ],
    events: eventsData,
    signees: signeesData,
    tickets: ticketsData,
  }), [commandInput, userPerms]);

  const handleCommandSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!commandInput.trim()) {
      navigate('/scan');
      return;
    }
    if (dockResults.length > 0) {
      setCommandOpen(false);
      setCommandInput('');
      navigate(dockResults[0].path);
      return;
    }
    const matched = resolveCommandAction(commandInput);
    if (matched) {
      setCommandOpen(false);
      setCommandInput('');
      navigate(matched.path);
    }
  };

  const kpiCards = [
    {
      id: 'sign-in',
      label: '实名签到',
      value: summary.signedInCount,
      suffix: `/ ${summary.totalSignees}`,
      percent: summary.signInRate,
      ringLabel: '签到完成率',
      icon: Users,
      metaLeftLabel: '待签到',
      metaLeftValue: `${Math.max(0, summary.totalSignees - summary.signedInCount)}`,
      metaRightLabel: '总名额',
      metaRightValue: `${totalQuota}`,
      onClick: () => navigate('/sign-in'),
    },
    {
      id: 'verify',
      label: '累计核销',
      value: summary.verifiedCount,
      suffix: '人次',
      percent: summary.verifyRate ?? 0,
      ringLabel: '核销通过率',
      icon: ScanLine,
      metaLeftLabel: '总流水',
      metaLeftValue: `${summary.totalVerifyRecords}`,
      metaRightLabel: '拦截',
      metaRightValue: `${summary.failedCount}`,
      onClick: () => navigate('/scan'),
    },
    {
      id: 'tickets',
      label: 'VIP 赠票',
      value: summary.enteredTickets,
      suffix: `/ ${summary.totalTickets}`,
      percent: ticketEnterRate,
      ringLabel: '赠票入场率',
      icon: Ticket,
      metaLeftLabel: '待入场',
      metaLeftValue: `${Math.max(0, summary.totalTickets - summary.enteredTickets)}`,
      metaRightLabel: '在办活动',
      metaRightValue: `${summary.totalEvents} 场`,
      onClick: () => navigate('/tickets'),
    },
    {
      id: 'exhibitors',
      label: '展商填报',
      value: submittedExhibitors,
      suffix: `/ ${summary.totalExhibitors}`,
      percent: exhibitorSubmitRate,
      ringLabel: '展商填报率',
      icon: ClipboardList,
      metaLeftLabel: '待填报',
      metaLeftValue: `${Math.max(0, summary.totalExhibitors - submittedExhibitors)}`,
      metaRightLabel: '覆盖展商',
      metaRightValue: `${summary.totalExhibitors} 家`,
      onClick: () => navigate('/registrations'),
    },
  ];

  return (
    <div className="w-full flex flex-col gap-4 pt-1 pb-6">
      {/* Compact Scope Bar (Synced with Top-Right Active Event Switcher) & Inline Quick Search */}
      <motion.section
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={IOS_SPRING}
        className="nixtio-card rounded-[22px] px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-3 relative z-30"
      >
        {/* Left: Scope Mode Toggle + Synced Scope Readout */}
        <div className="flex flex-wrap items-center gap-2.5 min-w-0">
          <div
            role="tablist"
            aria-label="数据口径切换"
            className="inline-flex items-center gap-0.5 liquid-glass-track p-0.5 rounded-full"
          >
            <button
              type="button"
              role="tab"
              aria-selected={scopeMode === 'active'}
              onClick={() => setScopeMode('active')}
              className={cn(
                'px-3 py-1 rounded-full text-xs font-semibold transition-all cursor-pointer whitespace-nowrap',
                scopeMode === 'active' ? 'nixtio-pill-dark text-white' : 'text-[#5A6275] hover:text-[#1A1F2C]',
              )}
            >
              当前活动
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={scopeMode === 'all'}
              onClick={() => setScopeMode('all')}
              className={cn(
                'px-3 py-1 rounded-full text-xs font-semibold transition-all cursor-pointer whitespace-nowrap',
                scopeMode === 'all' ? 'nixtio-pill-dark text-white' : 'text-[#5A6275] hover:text-[#1A1F2C]',
              )}
            >
              全部汇总
            </button>
          </div>

          <div className="hidden md:flex items-center gap-2 text-xs font-medium text-[#5A6275] stat-number min-w-0">
            <span className="px-2.5 py-1 rounded-full liquid-glass-chip truncate max-w-[220px]">
              {scopeMode === 'active' && activeEventObj ? activeEventObj.title : `共 ${eventsData.length} 场活动`}
            </span>
            <span className="px-2.5 py-1 rounded-full liquid-glass-chip">
              总名额 <strong className="text-[#1A1F2C] font-semibold">{totalQuota}</strong>
            </span>
          </div>
        </div>

        {/* Right: Compact Search Input + Neutral Graphite Scan CTA */}
        <div className="flex items-center gap-2 flex-1 sm:flex-initial justify-end min-w-[220px]">
          <form onSubmit={handleCommandSubmit} className="relative flex-1 sm:w-[270px] md:w-[310px]">
            <Search className="w-3.5 h-3.5 text-[#7A8296] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              aria-label="工作台快捷检索"
              value={commandInput}
              onChange={(e) => {
                setCommandInput(e.target.value);
                setCommandOpen(e.target.value.trim().length > 0);
              }}
              onFocus={() => {
                if (commandInput.trim()) setCommandOpen(true);
              }}
              placeholder="搜索活动、展商、人员、票号..."
              className="w-full h-9 pl-8.5 pr-8 rounded-full liquid-glass-field text-xs text-[#1A1F2C] placeholder:text-[#98A0B3] outline-none"
            />
            {commandInput && (
              <button
                type="button"
                aria-label="清空输入"
                onClick={() => {
                  setCommandInput('');
                  setCommandOpen(false);
                }}
                className="w-6 h-6 rounded-full hover:bg-white/75 text-[#7A8296] flex items-center justify-center absolute right-1.5 top-1/2 -translate-y-1/2 cursor-pointer"
              >
                <X className="w-3 h-3" />
              </button>
            )}

            <AnimatePresence>
              {commandOpen && commandInput.trim() && (
                <motion.div
                  initial={{ opacity: 0, y: 6, scale: 0.98 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: 6, scale: 0.98 }}
                  transition={IOS_SPRING}
                  className="absolute right-0 top-full mt-2 w-full sm:w-[340px] liquid-glass-popover rounded-[20px] p-1.5 z-50 max-h-[240px] overflow-y-auto"
                >
                  {dockResults.length > 0 ? dockResults.slice(0, 6).map((item) => (
                    <button
                      key={item.path}
                      type="button"
                      onClick={() => {
                        setCommandOpen(false);
                        setCommandInput('');
                        navigate(item.path);
                      }}
                      className="w-full flex items-center justify-between gap-2.5 px-2.5 py-2 rounded-xl hover:bg-white/65 text-left transition-colors cursor-pointer"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <div className="w-7 h-7 rounded-full liquid-icon-tile text-[#4B5568] flex items-center justify-center shrink-0">
                          {item.kind === 'event' ? <CalendarDays className="w-3.5 h-3.5" /> : item.kind === 'signee' ? <ClipboardList className="w-3.5 h-3.5" /> : item.kind === 'ticket' ? <Ticket className="w-3.5 h-3.5" /> : <Search className="w-3.5 h-3.5" />}
                        </div>
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-[#1A1F2C] truncate">{item.label}</p>
                          <p className="text-[11px] text-[#7A8296] truncate">{item.detail}</p>
                        </div>
                      </div>
                      <ArrowUpRight className="w-3.5 h-3.5 text-[#98A0B3] shrink-0" />
                    </button>
                  )) : (
                    <p className="text-xs text-[#7A8296] text-center py-3">未找到匹配项</p>
                  )}
                </motion.div>
              )}
            </AnimatePresence>
          </form>

          <motion.button
            type="button"
            whileTap={{ scale: 0.95, transition: HAPTIC_SPRING }}
            onClick={() => navigate('/scan')}
            className="h-9 px-3.5 rounded-full nixtio-pill-dark text-white text-xs font-semibold inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
          >
            <ScanLine className="w-3.5 h-3.5 text-[#D1D6E2]" />
            <span>扫码核销</span>
          </motion.button>
        </div>
      </motion.section>

      {/* Section 1: 4 High-Density Pure-Flex KPI Glass Cards */}
      <section className="flex flex-wrap xl:flex-nowrap gap-4 items-stretch relative z-10">
        {kpiCards.map((card, index) => (
          <motion.button
            key={card.id}
            type="button"
            onClick={card.onClick}
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ ...IOS_SPRING, delay: 0.03 * (index + 1) }}
            whileHover={{ y: -2, transition: HAPTIC_SPRING }}
            whileTap={{ scale: 0.975, transition: HAPTIC_SPRING }}
            className="flex-1 basis-[calc(50%-0.5rem)] xl:basis-0 min-w-[210px] stat-glass-card rounded-[24px] p-4 sm:p-5 text-left flex flex-col justify-between gap-3 cursor-pointer group select-none"
          >
            <div className="flex items-start justify-between gap-3 w-full">
              <div className="flex flex-col gap-2 min-w-0">
                <div className="flex items-center gap-2">
                  <span className="w-7 h-7 rounded-xl liquid-icon-tile text-[#4B5568] flex items-center justify-center shrink-0">
                    <card.icon className="w-3.5 h-3.5" />
                  </span>
                  <span className="text-xs font-semibold text-[#5A6275] truncate">{card.label}</span>
                </div>
                <div className="flex items-baseline gap-1.5">
                  <DigitScroll
                    value={card.value}
                    delay={0.08 + index * 0.04}
                    className="text-[28px] leading-none font-bold tracking-tight text-[#1A1F2C]"
                  />
                  <span className="text-xs font-semibold text-[#8A92A6] stat-number">
                    {card.suffix}
                  </span>
                </div>
              </div>

              <SvgProgressRing
                percent={card.percent}
                size={54}
                strokeWidth={5}
                delay={0.1 + index * 0.04}
                label={card.ringLabel}
              />
            </div>

            <div className="flex items-center justify-between gap-2 pt-2.5 border-t border-[#1A1F2C]/[0.06] text-[11.5px]">
              <div className="flex items-center gap-3 stat-number min-w-0">
                <span className="text-[#7A8296] truncate">
                  {card.metaLeftLabel} <strong className="text-[#1A1F2C] font-semibold">{card.metaLeftValue}</strong>
                </span>
                <span className="text-[#7A8296] truncate">
                  {card.metaRightLabel} <strong className="text-[#1A1F2C] font-semibold">{card.metaRightValue}</strong>
                </span>
              </div>
              <ArrowUpRight className="w-3.5 h-3.5 text-[#98A0B3] group-hover:text-[#1A1F2C] transition-colors shrink-0" />
            </div>
          </motion.button>
        ))}
      </section>

      {/* Section 2: Clean Smooth Area Trend Chart + Pass Showcase + Live Feed (Pure Flex) */}
      <div className="flex flex-col xl:flex-row gap-4 items-stretch">
        {/* Smooth Graphite Area Chart */}
        <motion.section
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ ...IOS_SPRING, delay: 0.16 }}
          className="flex-1 xl:flex-[5_1_0%] min-w-0 nixtio-card rounded-[26px] p-4 sm:p-5 flex flex-col min-h-[290px]"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3 shrink-0">
            <h2 className="text-[15px] font-bold text-[#1A1F2C]">
              {chartMode === '24h' ? '分时通行' : chartMode === 'failed' ? '异常拦截' : '通行趋势'}
            </h2>

            <div
              role="tablist"
              aria-label="图表视图切换"
              className="inline-flex items-center gap-0.5 liquid-glass-track p-0.5 rounded-full"
            >
              {([
                { id: '7d', label: '7 日' },
                { id: '24h', label: '分时' },
                { id: 'failed', label: '拦截' },
              ] as const).map((tab) => {
                const active = chartMode === tab.id;
                return (
                  <motion.button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    whileTap={{ scale: 0.95, transition: HAPTIC_SPRING }}
                    onClick={() => setChartMode(tab.id)}
                    className={cn(
                      'relative px-2.5 py-1 rounded-full text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer',
                      active ? 'text-white' : 'text-[#5A6275] hover:text-[#1A1F2C]',
                    )}
                  >
                    {active && (
                      <motion.span
                        layoutId="chartModeLens"
                        transition={IOS_SPRING}
                        className="absolute inset-0 rounded-full nixtio-pill-dark"
                      />
                    )}
                    <span className="relative z-10">{tab.label}</span>
                  </motion.button>
                );
              })}
            </div>
          </div>

          <div className="flex-1 w-full min-h-[220px]">
            <ResponsiveContainer width="100%" height="100%" minWidth={0} minHeight={220}>
              <AreaChart data={trafficSeries} margin={{ top: 14, right: 12, left: -20, bottom: 2 }}>
                <defs>
                  <linearGradient id="graphiteAreaGradient" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#334155" stopOpacity={0.22} />
                    <stop offset="72%" stopColor="#64748B" stopOpacity={0.05} />
                    <stop offset="100%" stopColor="#94A3B8" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 4" vertical={false} stroke="rgba(100, 116, 139, 0.14)" />
                <XAxis
                  dataKey="label"
                  axisLine={false}
                  tickLine={false}
                  tick={{ fontSize: 11, fill: '#64748B', fontWeight: 500 }}
                  dy={6}
                />
                <YAxis
                  axisLine={false}
                  tickLine={false}
                  tick={{ fontSize: 11, fill: '#7A8296' }}
                  allowDecimals={false}
                />
                <Tooltip
                  content={<BentoChartTooltip />}
                  cursor={{ stroke: 'rgba(51, 65, 85, 0.25)', strokeWidth: 1, strokeDasharray: '4 4' }}
                />
                <Area
                  type="monotone"
                  dataKey={activeDataKey}
                  stroke="#2C3242"
                  strokeWidth={2.25}
                  fill="url(#graphiteAreaGradient)"
                  dot={{ r: 3.5, fill: '#FFFFFF', stroke: '#2C3242', strokeWidth: 2 }}
                  activeDot={{ r: 5.5, fill: '#1F2430', stroke: '#FFFFFF', strokeWidth: 2 }}
                  isAnimationActive={true}
                  animationDuration={450}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </motion.section>

        {/* Pass Design Showcase (VIP Ticket & Exhibitor Credential) */}
        <motion.div
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ ...IOS_SPRING, delay: 0.2 }}
          className="flex-1 xl:flex-[4_1_0%] min-w-0 flex flex-col"
        >
          <PassDesignCard
            ticketPreview={ticketPreview}
            credentialPreview={credentialPreview}
            onOpenTickets={() => navigate('/tickets')}
            onOpenCredentials={() => navigate('/sign-in')}
            onOpenScan={() => navigate('/scan')}
          />
        </motion.div>

        {/* Recent Verification Live Feed (Obsidian Spotlight Panel) */}
        <motion.section
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ ...IOS_SPRING, delay: 0.24 }}
          className="flex-1 xl:flex-[3_1_0%] min-w-0 nestora-dark-card rounded-[26px] p-4 sm:p-5 flex flex-col justify-between min-h-[290px] text-white"
        >
          <div className="flex flex-col">
            <div className="flex items-center justify-between mb-3">
              <div className="flex items-center gap-2">
                <span className="w-2 h-2 rounded-full bg-[#CBD5E1]" />
                <h2 className="text-[15px] font-bold text-white">最近核销</h2>
              </div>
              <button
                type="button"
                onClick={() => navigate('/scan')}
                className="inline-flex items-center gap-0.5 text-xs font-medium text-white/60 hover:text-white transition-colors cursor-pointer"
              >
                全部
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="flex flex-col gap-2.5">
              {recentFeed.length > 0 ? (
                recentFeed.map((record) => {
                  const isOk = record.status === 'success';
                  return (
                    <div key={record.id} className="flex items-center justify-between gap-2.5">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div
                          className={cn(
                            'w-8 h-8 rounded-full flex items-center justify-center shrink-0 border',
                            isOk
                              ? 'bg-white/[0.08] border-white/12 text-[#E2E8F0]'
                              : 'bg-white/[0.06] border-white/15 text-[#CBD5E1]',
                          )}
                        >
                          {isOk ? <ArrowDownLeft className="w-4 h-4" /> : <ShieldAlert className="w-4 h-4" />}
                        </div>
                        <div className="min-w-0 flex flex-col">
                          <span className="text-[12.5px] font-semibold text-white/95 truncate">
                            {record.name} · {record.type}
                          </span>
                          <span className="text-[11px] text-white/50 date-number truncate">
                            {formatRecordTimestamp(record.time)}
                          </span>
                        </div>
                      </div>

                      <div className="text-right shrink-0 flex flex-col">
                        <span
                          className={cn(
                            'text-xs font-bold stat-number',
                            isOk ? 'text-white/95' : 'text-white/55',
                          )}
                        >
                          {isOk ? '通过' : '拦截'}
                        </span>
                        <span className="text-[10.5px] text-white/48 order-number">
                          {record.ticketNumber || '现场核验'}
                        </span>
                      </div>
                    </div>
                  );
                })
              ) : (
                <div className="py-10 text-center text-xs text-white/50">暂无核销记录</div>
              )}
            </div>
          </div>

          <motion.button
            type="button"
            whileTap={{ scale: 0.965, transition: HAPTIC_SPRING }}
            onClick={() => navigate('/scan')}
            className="mt-3 w-full py-2 rounded-full bg-white/10 hover:bg-white/16 border border-white/14 text-xs font-semibold text-white transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
          >
            实时核销台
            <ArrowUpRight className="w-3.5 h-3.5 text-white/75" />
          </motion.button>
        </motion.section>
      </div>

      {/* Section 3: Active Events Comparison + Channel Distribution (Pure Flex) */}
      <div className="flex flex-col lg:flex-row gap-4 items-stretch">
        {/* Active Events Table */}
        <motion.section
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ ...IOS_SPRING, delay: 0.26 }}
          className="flex-1 lg:flex-[7_1_0%] min-w-0 nixtio-card rounded-[26px] p-4 sm:p-5 flex flex-col"
        >
          <div className="flex items-center justify-between gap-2 mb-3">
            <h2 className="text-[15px] font-bold text-[#1A1F2C] shrink-0">活动签到对比</h2>

            <button
              type="button"
              onClick={() => navigate('/events')}
              className="inline-flex items-center gap-0.5 text-xs font-medium text-[#7A8296] hover:text-[#1A1F2C] transition-colors cursor-pointer shrink-0"
            >
              全部
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="overflow-x-auto no-scrollbar">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="text-[11.5px] text-[#7A8296] border-b border-[#EFF1F6]">
                  <th className="pb-2 font-medium">活动</th>
                  <th className="pb-2 font-medium">展商</th>
                  <th className="pb-2 font-medium">签到进度</th>
                  <th className="pb-2 font-medium hidden sm:table-cell">日期</th>
                  <th className="pb-2 font-medium text-right">状态</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EFF1F6] text-[12.5px]">
                {eventProgressItems.length > 0 ? (
                  eventProgressItems.slice(0, 4).map((evt) => {
                    const isSelected = effectiveEventId === evt.id;
                    const isActiveStage = evt.progressPercent >= 50;
                    return (
                      <tr
                        key={evt.id}
                        onClick={() => {
                          setGlobalActiveEventId(evt.id);
                          setScopeMode('active');
                        }}
                        className={cn(
                          'transition-colors cursor-pointer',
                          isSelected ? 'bg-white/60' : 'hover:bg-white/40',
                        )}
                      >
                        <td className="py-2.5 pr-2 font-semibold text-[#1A1F2C] max-w-[210px] truncate">
                          {evt.title}
                        </td>
                        <td className="py-2.5 pr-2 text-[#5A6275] stat-number whitespace-nowrap">
                          {evt.exhibitorCount} 家
                        </td>
                        <td className="py-2.5 pr-3 whitespace-nowrap">
                          <div className="flex items-center gap-2.5">
                            <div className="w-20 h-2 rounded-full liquid-glass-track overflow-hidden shrink-0">
                              <div
                                className="h-full rounded-full liquid-progress-fill bg-gradient-to-r from-[#5B8DEF] to-[#4E77E5]"
                                style={{ width: `${Math.max(6, evt.progressPercent)}%` }}
                              />
                            </div>
                            <span className="text-[#1A1F2C] font-semibold stat-number">
                              {evt.signedInCount}/{evt.signeeCount} · {evt.progressPercent}%
                            </span>
                          </div>
                        </td>
                        <td className="py-2.5 pr-2 text-[#7A8296] date-number whitespace-nowrap hidden sm:table-cell">
                          {evt.dateRange.split(' - ')[0]}
                        </td>
                        <td className="py-2.5 text-right whitespace-nowrap">
                          <span
                            className={cn(
                              'inline-block text-[11.5px] font-semibold',
                              isActiveStage ? 'text-[#2C3242]' : 'text-[#8A92A6]',
                            )}
                          >
                            {isActiveStage ? '进行中' : '筹备中'}
                          </span>
                        </td>
                      </tr>
                    );
                  })
                ) : (
                  <tr>
                    <td colSpan={5} className="py-6 text-center text-xs text-[#7A8296]">
                      暂无在办活动
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </motion.section>

        {/* Channel Distribution Horizontal Capsule Bars */}
        <motion.section
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ ...IOS_SPRING, delay: 0.3 }}
          className="flex-1 lg:flex-[5_1_0%] min-w-0 nixtio-card rounded-[26px] p-4 sm:p-5 flex flex-col justify-between"
        >
          <div className="flex flex-col">
            <div className="flex items-center justify-between mb-3">
              <div className="flex items-center gap-2">
                <h2 className="text-[15px] font-bold text-[#1A1F2C]">通道分布</h2>
                <span className="text-xs font-semibold text-[#7A8296] stat-number">
                  共 {summary.totalVerifyRecords} 次
                </span>
              </div>
              <button
                type="button"
                onClick={() => navigate('/scan')}
                className="inline-flex items-center gap-0.5 text-xs font-medium text-[#7A8296] hover:text-[#1A1F2C] transition-colors cursor-pointer"
              >
                明细
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="flex flex-col gap-3">
              {channelDistribution.length > 0 ? (
                channelDistribution.map((item, idx) => (
                  <div key={item.label} className="flex items-center gap-3">
                    <span className="text-xs font-semibold text-[#3F485C] w-16 shrink-0 truncate">
                      {item.label}
                    </span>
                    <div className="flex-1 h-2 rounded-full liquid-glass-track overflow-hidden">
                      <motion.div
                        initial={{ scaleX: 0 }}
                        animate={{ scaleX: Math.max(0.06, Math.min(1, item.percent / 100)) }}
                        transition={{ duration: 0.55, delay: 0.14 + idx * 0.05, ease: EASE }}
                        style={{ transformOrigin: 'left' }}
                        className={cn(
                          'h-full rounded-full liquid-progress-fill',
                          idx === 0
                            ? 'bg-gradient-to-r from-[#1F2430] to-[#3B4258]'
                            : idx === 1
                              ? 'bg-gradient-to-r from-[#5B8DEF] to-[#7C8CED]'
                              : idx === 2
                                ? 'bg-gradient-to-r from-[#64748B] to-[#94A3B8]'
                                : 'bg-gradient-to-r from-[#94A3B8] to-[#CBD5E1]',
                        )}
                      />
                    </div>
                    <span className="text-xs font-medium text-[#7A8296] stat-number w-10 text-right shrink-0">
                      {item.count}
                    </span>
                    <DigitScroll
                      value={`${item.percent}%`}
                      delay={0.2 + idx * 0.04}
                      className="text-xs font-bold text-[#1A1F2C] w-10 justify-end shrink-0"
                    />
                  </div>
                ))
              ) : (
                <div className="py-8 text-center text-xs text-[#7A8296]">暂无数据</div>
              )}
            </div>
          </div>
        </motion.section>
      </div>
    </div>
  );
}

