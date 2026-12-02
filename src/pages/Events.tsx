import React, { useEffect, useMemo, useState } from 'react';
import { useLocation, useNavigate } from 'react-router';
import {
  AlertCircle,
  Calendar,
  CheckCircle2,
  Clock,
  Edit2,
  IdCard,
  MoreHorizontal,
  PauseCircle,
  Plus,
  Search,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import toast from 'react-hot-toast';
import {
  eventsData,
  generateHashId,
  signeesData,
  type Event,
  type ExhibitorLinkMode,
} from '../store';
import { recordDelete, scheduleSave, sendAudit } from '../api';
import { confirmAction } from '../components/GlobalConfirm';
import { useActiveEventId } from '../utils/activeEvent';
import {
  deriveEventDirectoryMeta,
  type EventLifecycleStatus,
} from '../utils/eventDirectory';
import { triggerHaptic } from '../utils/haptics';
import { cn } from '../utils/cn';

const STATUS_TABS: Array<{ key: 'all' | EventLifecycleStatus; label: string }> = [
  { key: 'all', label: '全部' },
  { key: 'ongoing', label: '进行中' },
  { key: 'upcoming', label: '即将开始' },
  { key: 'paused', label: '已暂停' },
  { key: 'archived', label: '已归档' },
];

const IOS_SPRING = { type: 'spring' as const, stiffness: 460, damping: 32, mass: 0.85 };

function VenueThumbnail({ venueIndex, code }: { venueIndex: number; code: string }) {
  return (
    <div className="relative w-full md:w-[232px] h-[132px] rounded-[16px] overflow-hidden shrink-0 shadow-[0_10px_24px_-12px_rgba(17,19,29,0.28)] border border-white/80 select-none bg-[#E6E9F0]">
      {venueIndex === 0 && (
        <svg viewBox="0 0 320 180" className="w-full h-full object-cover" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
          <defs>
            <linearGradient id="atriumSky" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#E4E9F2" />
              <stop offset="55%" stopColor="#F4F6FA" />
              <stop offset="100%" stopColor="#D3DBE8" />
            </linearGradient>
            <linearGradient id="atriumFloor" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#E6EBF3" />
              <stop offset="100%" stopColor="#BDC7D6" />
            </linearGradient>
          </defs>
          <rect width="320" height="180" fill="url(#atriumSky)" />
          <path d="M0 0 L320 0 L320 82 Q160 18 0 82 Z" fill="#CFD7E5" opacity="0.65" />
          <g stroke="#6D7A8E" strokeWidth="0.9" opacity="0.45">
            <line x1="0" y1="10" x2="160" y2="52" />
            <line x1="45" y1="0" x2="160" y2="52" />
            <line x1="95" y1="0" x2="160" y2="52" />
            <line x1="160" y1="0" x2="160" y2="52" />
            <line x1="225" y1="0" x2="160" y2="52" />
            <line x1="275" y1="0" x2="160" y2="52" />
            <line x1="320" y1="10" x2="160" y2="52" />
            <path d="M20 28 Q160 -2 300 28" fill="none" />
            <path d="M48 48 Q160 22 272 48" fill="none" />
            <path d="M84 65 Q160 44 236 65" fill="none" />
          </g>
          <polygon points="0,42 118,86 118,142 0,168" fill="#8D99AE" opacity="0.42" />
          <polygon points="0,56 108,92 108,128 0,145" fill="#F9FAFC" opacity="0.82" />
          <polygon points="320,42 202,86 202,142 320,168" fill="#7D8A9F" opacity="0.42" />
          <polygon points="320,56 212,92 212,128 320,145" fill="#F9FAFC" opacity="0.78" />
          <polygon points="118,118 202,118 320,180 0,180" fill="url(#atriumFloor)" />
          <rect x="130" y="106" width="60" height="16" rx="2" fill="#475569" opacity="0.22" />
          <g fill="#2C3545" opacity="0.56">
            <circle cx="110" cy="140" r="2.2" />
            <rect x="108.5" y="142.5" width="3" height="7" rx="1" />
            <circle cx="136" cy="134" r="2" />
            <rect x="134.8" y="136.2" width="2.4" height="6" rx="1" />
            <circle cx="158" cy="138" r="2.1" />
            <rect x="156.6" y="140.5" width="2.8" height="6.5" rx="1" />
            <circle cx="182" cy="144" r="2.3" />
            <rect x="180.5" y="146.5" width="3" height="7.5" rx="1" />
            <circle cx="206" cy="136" r="2" />
            <rect x="204.8" y="138.2" width="2.5" height="6" rx="1" />
            <circle cx="234" cy="148" r="2.5" />
            <rect x="232.3" y="150.8" width="3.4" height="8" rx="1" />
          </g>
        </svg>
      )}

      {venueIndex === 1 && (
        <svg viewBox="0 0 320 180" className="w-full h-full object-cover" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
          <defs>
            <linearGradient id="sunsetSky" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#F5EFE6" />
              <stop offset="48%" stopColor="#E4E9F2" />
              <stop offset="100%" stopColor="#C3CCD9" />
            </linearGradient>
            <linearGradient id="poolWater" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#CBD3E0" />
              <stop offset="100%" stopColor="#94A1B5" />
            </linearGradient>
          </defs>
          <rect width="320" height="180" fill="url(#sunsetSky)" />
          <circle cx="58" cy="48" r="34" fill="#FFF8E8" opacity="0.72" />
          <g fill="#8490A4" opacity="0.45">
            <rect x="16" y="64" width="12" height="52" />
            <rect x="32" y="48" width="14" height="68" />
            <rect x="52" y="72" width="16" height="44" />
            <rect x="262" y="66" width="18" height="50" />
            <rect x="285" y="54" width="15" height="62" />
          </g>
          <path d="M72 114 C 95 66, 152 60, 188 76 C 218 88, 250 72, 268 114 Z" fill="#F8FAFC" opacity="0.94" />
          <path d="M88 114 C 110 82, 152 78, 186 90 C 214 100, 240 88, 255 114 Z" fill="#475569" opacity="0.74" />
          <path d="M116 114 C 134 96, 166 96, 184 114 Z" fill="#E8DCC4" opacity="0.82" />
          <path d="M196 114 C 212 100, 232 100, 244 114 Z" fill="#E2D4B7" opacity="0.68" />
          <rect x="0" y="114" width="320" height="66" fill="url(#poolWater)" />
          <ellipse cx="164" cy="146" rx="112" ry="20" fill="#E4EAF3" opacity="0.42" />
          <path d="M98 122 C 138 134, 198 134, 246 122" fill="none" stroke="#F8F3E8" strokeWidth="2.5" opacity="0.6" />
        </svg>
      )}

      {venueIndex === 2 && (
        <svg viewBox="0 0 320 180" className="w-full h-full object-cover" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
          <defs>
            <linearGradient id="hallSky" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#E1E6F0" />
              <stop offset="60%" stopColor="#F2F4F8" />
              <stop offset="100%" stopColor="#CBD3E1" />
            </linearGradient>
          </defs>
          <rect width="320" height="180" fill="url(#hallSky)" />
          <polygon points="28,36 292,24 292,136 28,136" fill="#64748B" opacity="0.54" />
          <polygon points="44,44 276,34 276,128 44,128" fill="#CBD5E1" opacity="0.78" />
          <g stroke="#FFFFFF" strokeWidth="1" opacity="0.55">
            <line x1="88" y1="40" x2="88" y2="128" />
            <line x1="136" y1="38" x2="136" y2="128" />
            <line x1="184" y1="36" x2="184" y2="128" />
            <line x1="232" y1="34" x2="232" y2="128" />
            <line x1="44" y1="74" x2="276" y2="68" />
            <line x1="44" y1="102" x2="276" y2="98" />
          </g>
          <polygon points="10,118 310,112 296,128 24,132" fill="#FFFFFF" opacity="0.94" />
          <rect x="0" y="132" width="320" height="48" fill="#CBD3DF" />
          <polygon points="90,132 230,132 268,180 52,180" fill="#E6EBF3" opacity="0.8" />
        </svg>
      )}

      <div className="absolute inset-x-0 bottom-0 h-14 bg-gradient-to-t from-[#11131D]/82 via-[#11131D]/30 to-transparent pointer-events-none" />
      <span className="absolute left-3.5 bottom-2.5 text-[12px] font-semibold tracking-wide text-white/95 stat-number drop-shadow-xs">
        {code}
      </span>
    </div>
  );
}

export default function Events() {
  const location = useLocation();
  const navigate = useNavigate();
  const [activeEventId, setActiveEventId] = useActiveEventId();
  const [, setVersion] = useState(0);

  const [statusFilter, setStatusFilter] = useState<'all' | EventLifecycleStatus>('all');
  const [searchQuery, setSearchQuery] = useState(() => new URLSearchParams(location.search).get('search') || '');
  const [pausedEventIds, setPausedEventIds] = useState<string[]>([]);
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);

  // Create / Edit Event Modal state
  const [showEventModal, setShowEventModal] = useState(false);
  const [editingEventId, setEditingEventId] = useState<string | null>(null);
  const [formTitle, setFormTitle] = useState('');
  const [formDate, setFormDate] = useState('2026-12-02');
  const [formDateEnd, setFormDateEnd] = useState('2026-12-04');
  const [formLocation, setFormLocation] = useState('');
  const [formLinkMode, setFormLinkMode] = useState<ExhibitorLinkMode>('independent');
  const [formRegOpenAt, setFormRegOpenAt] = useState('');
  const [formRegDeadline, setFormRegDeadline] = useState('');
  const [formAvatarOpenAt, setFormAvatarOpenAt] = useState('');
  const [formBadgeOpenAt, setFormBadgeOpenAt] = useState('');
  const [formIdentityVerification, setFormIdentityVerification] = useState(false);

  useEffect(() => {
    const sync = () => setVersion(v => v + 1);
    window.addEventListener('data-synced', sync);
    return () => window.removeEventListener('data-synced', sync);
  }, []);

  const enrichedEvents = useMemo(() => {
    return eventsData.map((event, idx) => {
      const baseMeta = deriveEventDirectoryMeta(event, idx);
      const isPaused = pausedEventIds.includes(event.id);
      const status: EventLifecycleStatus = isPaused ? 'paused' : baseMeta.status;
      const statusLabel = status === 'paused' ? '已暂停' : baseMeta.statusLabel;
      return {
        event,
        meta: {
          ...baseMeta,
          status,
          statusLabel,
        },
        signeeCount: signeesData.filter(s => s.eventId === event.id).length,
      };
    });
  }, [eventsData.length, signeesData.length, pausedEventIds, activeEventId]);

  const filteredEvents = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return enrichedEvents.filter(({ event, meta }) => {
      if (statusFilter !== 'all' && meta.status !== statusFilter) return false;
      if (!q) return true;
      return (
        event.title.toLowerCase().includes(q)
        || (event.location || '').toLowerCase().includes(q)
        || meta.code.toLowerCase().includes(q)
      );
    });
  }, [enrichedEvents, statusFilter, searchQuery]);

  const openCreateModal = () => {
    setEditingEventId(null);
    setFormTitle('');
    const today = new Date().toISOString().slice(0, 10);
    setFormDate(today);
    setFormDateEnd(today);
    setFormLocation('');
    setFormLinkMode('independent');
    setFormRegOpenAt(`${today}T09:00`);
    setFormRegDeadline(`${today}T18:00`);
    setFormAvatarOpenAt('');
    setFormBadgeOpenAt('');
    setFormIdentityVerification(false);
    setShowEventModal(true);
  };

  const openEditModal = (ev: Event) => {
    setEditingEventId(ev.id);
    setFormTitle(ev.title);
    setFormDate(ev.date || '');
    setFormDateEnd(ev.dateEnd || ev.date || '');
    setFormLocation(ev.location || '');
    setFormLinkMode(ev.defaultLinkMode || (ev.businessPassword ? 'unified' : 'independent'));
    setFormRegOpenAt(ev.registrationOpenAt || '');
    setFormRegDeadline(ev.registrationDeadline || '');
    setFormAvatarOpenAt(ev.avatarOpenAt || '');
    setFormBadgeOpenAt(ev.badgeOpenAt || '');
    setFormIdentityVerification(Boolean(ev.identityVerificationEnabled));
    setOpenMenuId(null);
    setShowEventModal(true);
  };

  const handleSaveEvent = (e: React.FormEvent) => {
    e.preventDefault();
    const title = formTitle.trim();
    if (!title) {
      toast.error('请填写活动名称');
      return;
    }

    if (editingEventId) {
      const target = eventsData.find(ev => ev.id === editingEventId);
      if (target) {
        target.title = title;
        target.date = formDate;
        target.dateEnd = formDateEnd || formDate;
        target.location = formLocation.trim();
        target.defaultLinkMode = formLinkMode;
        target.registrationOpenAt = formRegOpenAt || undefined;
        target.registrationDeadline = formRegDeadline || undefined;
        target.avatarOpenAt = formAvatarOpenAt || undefined;
        target.badgeOpenAt = formBadgeOpenAt || undefined;
        target.identityVerificationEnabled = formIdentityVerification;
        scheduleSave();
        sendAudit('更新活动', `编辑了活动「${title}」`);
        toast.success('活动信息已更新');
      }
    } else {
      const created: Event = {
        id: generateHashId('evt'),
        title,
        date: formDate,
        dateEnd: formDateEnd || formDate,
        location: formLocation.trim() || '待定场馆',
        defaultLinkMode: formLinkMode,
        registrationOpenAt: formRegOpenAt || undefined,
        registrationDeadline: formRegDeadline || undefined,
        avatarOpenAt: formAvatarOpenAt || undefined,
        badgeOpenAt: formBadgeOpenAt || undefined,
        identityVerificationEnabled: formIdentityVerification,
        exhibitors: [],
      };
      eventsData.unshift(created);
      setActiveEventId(created.id);
      scheduleSave();
      sendAudit('新建活动', `创建了活动「${title}」`);
      toast.success('活动创建成功，已切换为当前活动');
    }

    triggerHaptic('success');
    setShowEventModal(false);
    setVersion(v => v + 1);
  };

  const handleSwitchEvent = (ev: Event) => {
    setActiveEventId(ev.id);
    triggerHaptic('selection');
    toast.success(`已切换当前活动：${ev.title}`);
  };

  const handleDeleteEvent = async (ev: Event) => {
    setOpenMenuId(null);
    const ok = await confirmAction(`确定要删除活动「${ev.title}」吗？该活动关联的展商与签到信息也会同步移除。`);
    if (!ok) return;
    const idx = eventsData.findIndex(item => item.id === ev.id);
    if (idx !== -1) {
      eventsData.splice(idx, 1);
      recordDelete('events', ev.id);
      scheduleSave();
      sendAudit('删除活动', `删除了活动「${ev.title}」`);
      if (activeEventId === ev.id && eventsData[0]) {
        setActiveEventId(eventsData[0].id);
      }
      triggerHaptic('medium');
      toast.success('活动已删除');
      setVersion(v => v + 1);
    }
  };

  const togglePauseEvent = (eventId: string, title: string) => {
    setPausedEventIds(prev => {
      const exists = prev.includes(eventId);
      toast.success(exists ? `已恢复活动：${title}` : `已暂停活动：${title}`);
      return exists ? prev.filter(id => id !== eventId) : [...prev, eventId];
    });
    setOpenMenuId(null);
  };

  return (
    <div className="flex flex-col gap-4 pb-6 min-h-full">
      {/* Top Floating Glass Toolbar */}
      <section className="nixtio-card rounded-[24px] px-4 py-3 flex flex-wrap items-center justify-between gap-3">
        {/* Left: Status Filter Pills */}
        <div role="tablist" aria-label="活动状态筛选" className="flex items-center gap-1.5 flex-wrap">
          {STATUS_TABS.map((tab) => {
            const active = statusFilter === tab.key;
            return (
              <button
                key={tab.key}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setStatusFilter(tab.key)}
                className={cn(
                  'px-4 py-1.5 rounded-full text-[13px] transition-all cursor-pointer border',
                  active
                    ? 'nixtio-pill-dark border-transparent text-white font-semibold'
                    : 'bg-transparent border-transparent text-[#59607A] hover:text-[#11131D] hover:bg-[#F1F3F7] font-medium',
                )}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        {/* Right: Search Field + Primary '+ 新建活动' Pill */}
        <div className="flex items-center gap-2.5 flex-1 sm:flex-initial justify-end min-w-[240px]">
          <div className="relative flex-1 sm:w-[270px] sm:flex-initial">
            <Search className="w-4 h-4 text-[#8D95AD] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="搜索活动名称、地点或编码..."
              className="w-full h-9.5 pl-9.5 pr-4 rounded-full bg-white/90 border border-[#E2E6EE] text-[13px] text-[#11131D] placeholder:text-[#9AA3BC] outline-none focus:border-[#2C3242]/45 focus:ring-3 focus:ring-[#2C3242]/8 transition-all"
            />
          </div>

          <motion.button
            type="button"
            whileHover={{ y: -1 }}
            whileTap={{ scale: 0.95 }}
            onClick={openCreateModal}
            className="inline-flex items-center gap-1.5 h-9.5 px-4.5 rounded-full nixtio-pill-dark text-white text-[13px] font-semibold transition-colors cursor-pointer shrink-0"
          >
            <Plus className="w-4 h-4" />
            <span>新建活动</span>
          </motion.button>
        </div>
      </section>

      {/* Stacked Event Directory Card List */}
      <section className="nixtio-card rounded-[26px] divide-y divide-[#EEF1F8] overflow-visible">
        {filteredEvents.length === 0 ? (
          <div className="py-16 px-6 flex flex-col items-center justify-center text-center gap-3">
            <div className="w-12 h-12 rounded-full bg-[#F1F3F7] border border-[#E2E6EE] text-[#4B5568] flex items-center justify-center">
              <Calendar className="w-5 h-5" />
            </div>
            <p className="text-sm font-semibold text-[#11131D]">暂无符合条件的活动</p>
            <p className="text-xs text-[#737B94]">可切换上方状态筛选，或点击右上角「新建活动」创建新场次。</p>
          </div>
        ) : (
          filteredEvents.map(({ event, meta, signeeCount }) => {
            const isCurrent = event.id === activeEventId;
            return (
              <div
                key={event.id}
                className={cn(
                  'px-5 sm:px-6 py-5 flex flex-col md:flex-row items-start md:items-center gap-5 transition-colors first:rounded-t-[26px] last:rounded-b-[26px]',
                  isCurrent ? 'bg-[#F5F7FA]/80' : 'hover:bg-[#F7F8FB]/75',
                )}
              >
                <VenueThumbnail venueIndex={meta.venueIndex} code={meta.code} />

                <div className="flex-1 min-w-0 flex flex-col gap-2.5">
                  <div className="flex flex-wrap items-center gap-2.5">
                    <h2 className="text-[17px] sm:text-[18px] font-bold text-[#11131D] tracking-tight leading-snug">
                      {event.title}
                    </h2>

                    <span
                      className={cn(
                        'inline-flex items-center gap-1 text-[12.5px] font-semibold',
                        meta.status === 'ongoing' && 'text-[#2C3242]',
                        meta.status === 'upcoming' && 'text-[#525E75]',
                        meta.status === 'paused' && 'text-amber-700',
                        meta.status === 'archived' && 'text-[#737B94]',
                      )}
                    >
                      {meta.status === 'ongoing' && <CheckCircle2 className="w-3.5 h-3.5" />}
                      {meta.status === 'upcoming' && <Clock className="w-3.5 h-3.5" />}
                      {meta.status === 'paused' && <PauseCircle className="w-3.5 h-3.5" />}
                      {meta.status === 'archived' && <AlertCircle className="w-3.5 h-3.5" />}
                      <span>{meta.statusLabel}</span>
                    </span>

                    <span className="px-2.5 py-0.5 rounded-full bg-[#F1F3F7] border border-[#E5E8F0] text-[11.5px] text-[#4E566E] font-medium">
                      {meta.linkModeLabel}
                    </span>

                    {event.identityVerificationEnabled && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#F1F3F7] border border-[#E5E8F0] text-[#3F485C] text-[11px] font-semibold">
                        <ShieldCheck className="w-3 h-3" />
                        实名核验
                      </span>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[13.5px] text-[#4E566E]">
                    <span className="inline-flex items-center gap-1.5 stat-number">
                      <Calendar className="w-3.5 h-3.5 text-[#8D95AD]" />
                      {meta.dateRange}
                    </span>
                    <span className="truncate">{event.location || '场馆待定'}</span>
                  </div>

                  <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-[12.5px] text-[#7A8296] stat-number">
                    <span>登记截止 {meta.registerDeadline}</span>
                    <span>头像开启 {meta.avatarOpenDate}</span>
                    <span>领证开启 {meta.badgeOpenDate}</span>
                    <span>展商 {event.exhibitors.length} 家 · 人员 {signeeCount} 人</span>
                  </div>
                </div>

                {/* Right Active Badge / Switch Button & Simplified Overflow Actions (no copy registration link) */}
                <div className="flex items-center gap-2.5 shrink-0 self-end md:self-center">
                  {isCurrent ? (
                    <button
                      type="button"
                      onClick={() => navigate('/registrations')}
                      title="前往当前活动的展商登记管理"
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full nixtio-pill-dark text-white text-[13px] font-semibold transition-colors cursor-pointer"
                    >
                      <span className="w-1.5 h-1.5 rounded-full bg-white" />
                      <span>当前活动</span>
                    </button>
                  ) : (
                    <motion.button
                      type="button"
                      whileTap={{ scale: 0.95 }}
                      onClick={() => handleSwitchEvent(event)}
                      className="px-5 py-2 rounded-full bg-white hover:bg-[#F1F3F7] border border-[#DCE2EE] text-[#11131D] text-[13px] font-semibold shadow-[0_4px_12px_-8px_rgba(17,19,29,0.2)] transition-all cursor-pointer"
                    >
                      切换
                    </motion.button>
                  )}

                  <div className="relative">
                    <button
                      type="button"
                      aria-label={`更多操作：${event.title}`}
                      onClick={() => setOpenMenuId(openMenuId === event.id ? null : event.id)}
                      className="w-9 h-9 rounded-full flex items-center justify-center text-[#64748B] hover:text-[#11131D] hover:bg-[#EEF1F6] transition-colors cursor-pointer"
                    >
                      <MoreHorizontal className="w-4.5 h-4.5" />
                    </button>

                    <AnimatePresence>
                      {openMenuId === event.id && (
                        <>
                          <div className="fixed inset-0 z-[80]" onClick={() => setOpenMenuId(null)} />
                          <motion.div
                            initial={{ opacity: 0, y: -6, scale: 0.96 }}
                            animate={{ opacity: 1, y: 0, scale: 1 }}
                            exit={{ opacity: 0, y: -6, scale: 0.96 }}
                            transition={IOS_SPRING}
                            className="absolute right-0 top-full mt-1.5 w-48 liquid-glass-popover rounded-[20px] p-1.5 z-[110] flex flex-col gap-0.5"
                          >
                            <button
                              type="button"
                              onClick={() => {
                                setActiveEventId(event.id);
                                setOpenMenuId(null);
                                navigate('/registrations');
                              }}
                              className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-semibold text-[#11131D] hover:bg-[#F1F3F7] transition-colors cursor-pointer text-left"
                            >
                              <IdCard className="w-3.5 h-3.5 text-[#4B5568] shrink-0" />
                              <span>管理展商登记</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => openEditModal(event)}
                              className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-semibold text-[#373D54] hover:bg-[#F1F3F7] transition-colors cursor-pointer text-left"
                            >
                              <Edit2 className="w-3.5 h-3.5 text-[#525E75] shrink-0" />
                              <span>编辑活动信息</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => togglePauseEvent(event.id, event.title)}
                              className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-semibold text-[#373D54] hover:bg-[#F1F3F7] transition-colors cursor-pointer text-left"
                            >
                              <PauseCircle className="w-3.5 h-3.5 text-[#64748B] shrink-0" />
                              <span>{meta.status === 'paused' ? '恢复进行' : '暂停活动'}</span>
                            </button>
                            <div className="h-px bg-[#EEF1F6] my-1" />
                            <button
                              type="button"
                              onClick={() => handleDeleteEvent(event)}
                              className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-semibold text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer text-left"
                            >
                              <Trash2 className="w-3.5 h-3.5 shrink-0" />
                              <span>删除活动</span>
                            </button>
                          </motion.div>
                        </>
                      )}
                    </AnimatePresence>
                  </div>
                </div>
              </div>
            );
          })
        )}
      </section>

      {/* Create / Edit Event Liquid Glass Modal */}
      <AnimatePresence>
        {showEventModal && (
          <div className="fixed inset-0 z-[130] flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="fixed inset-0 bg-[#11131D]/25 backdrop-blur-[4px]"
              onClick={() => setShowEventModal(false)}
            />
            <motion.div
              initial={{ opacity: 0, y: 12, scale: 0.97 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 12, scale: 0.97 }}
              transition={IOS_SPRING}
              className="relative z-10 w-full max-w-xl max-h-[90dvh] liquid-glass-popover rounded-[28px] overflow-hidden flex flex-col"
            >
              <div className="px-6 py-4 border-b border-[#E6E9F2] flex items-center justify-between shrink-0">
                <h3 className="text-base font-bold text-[#11131D]">
                  {editingEventId ? '编辑活动信息' : '新建活动'}
                </h3>
                <button
                  type="button"
                  onClick={() => setShowEventModal(false)}
                  className="w-8 h-8 rounded-full bg-[#F1F3F7] hover:bg-[#E5E8F0] text-[#59607A] flex items-center justify-center cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <form onSubmit={handleSaveEvent} className="p-6 flex flex-col gap-4 overflow-y-auto">
                <div className="flex flex-col gap-1.5">
                  <label className="text-xs font-semibold text-[#4E566E]">活动名称</label>
                  <input
                    type="text"
                    required
                    value={formTitle}
                    onChange={(e) => setFormTitle(e.target.value)}
                    placeholder="例如：2027 萤火虫广州站"
                    className="h-10 px-4 rounded-xl bg-white border border-[#DCE2EE] text-sm text-[#11131D] outline-none focus:border-[#2C3242]/50"
                  />
                </div>

                <div className="flex flex-col sm:flex-row gap-3">
                  <div className="flex-1 flex flex-col gap-1.5">
                    <label className="text-xs font-semibold text-[#4E566E]">开始日期</label>
                    <input
                      type="date"
                      required
                      value={formDate}
                      onChange={(e) => setFormDate(e.target.value)}
                      className="h-10 px-3.5 rounded-xl bg-white border border-[#DCE2EE] text-sm text-[#11131D] date-number outline-none focus:border-[#2C3242]/50"
                    />
                  </div>
                  <div className="flex-1 flex flex-col gap-1.5">
                    <label className="text-xs font-semibold text-[#4E566E]">结束日期</label>
                    <input
                      type="date"
                      required
                      value={formDateEnd}
                      onChange={(e) => setFormDateEnd(e.target.value)}
                      className="h-10 px-3.5 rounded-xl bg-white border border-[#DCE2EE] text-sm text-[#11131D] date-number outline-none focus:border-[#2C3242]/50"
                    />
                  </div>
                </div>

                <div className="flex flex-col gap-1.5">
                  <label className="text-xs font-semibold text-[#4E566E]">举办场馆</label>
                  <input
                    type="text"
                    value={formLocation}
                    onChange={(e) => setFormLocation(e.target.value)}
                    placeholder="例如：广州保利世贸博览馆 1-6 号馆"
                    className="h-10 px-4 rounded-xl bg-white border border-[#DCE2EE] text-sm text-[#11131D] outline-none focus:border-[#2C3242]/50"
                  />
                </div>

                {/* Default Link Mode */}
                <div className="flex flex-col gap-2">
                  <label className="text-xs font-semibold text-[#4E566E]">默认登记链接模式（单个展商可独立覆盖）</label>
                  <div className="flex items-center gap-2 p-1 rounded-full bg-[#F1F3F7] border border-[#E5E8F0]">
                    {[
                      { id: 'independent' as const, label: '独立登记链接（一摊一链）' },
                      { id: 'unified' as const, label: '活动统一链接（按密码匹配）' },
                    ].map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setFormLinkMode(opt.id)}
                        className={cn(
                          'flex-1 py-1.5 rounded-full text-xs font-semibold transition-all cursor-pointer',
                          formLinkMode === opt.id
                            ? 'bg-white text-[#11131D] shadow-xs'
                            : 'text-[#64748B] hover:text-[#11131D]',
                        )}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* 4 Stage Timestamps */}
                <div className="rounded-2xl bg-[#F5F7FA] border border-[#E6E9F2] p-4 flex flex-col gap-3">
                  <span className="text-xs font-bold text-[#1A1F2C]">展商登记阶段时间配置（同一链接自动切换阶段）</span>
                  <div className="flex flex-col sm:flex-row gap-3">
                    <div className="flex-1 flex flex-col gap-1">
                      <label className="text-[11px] font-semibold text-[#5E667A]">登记开放时间</label>
                      <input
                        type="datetime-local"
                        value={formRegOpenAt}
                        onChange={(e) => setFormRegOpenAt(e.target.value)}
                        className="h-9.5 px-3 rounded-xl bg-white border border-[#DCE2EE] text-xs text-[#11131D] date-number outline-none focus:border-[#2C3242]/50"
                      />
                    </div>
                    <div className="flex-1 flex flex-col gap-1">
                      <label className="text-[11px] font-semibold text-[#5E667A]">登记截止时间</label>
                      <input
                        type="datetime-local"
                        value={formRegDeadline}
                        onChange={(e) => setFormRegDeadline(e.target.value)}
                        className="h-9.5 px-3 rounded-xl bg-white border border-[#DCE2EE] text-xs text-[#11131D] date-number outline-none focus:border-[#2C3242]/50"
                      />
                    </div>
                  </div>
                  <div className="flex flex-col sm:flex-row gap-3">
                    <div className="flex-1 flex flex-col gap-1">
                      <label className="text-[11px] font-semibold text-[#5E667A]">头像补充开放时间</label>
                      <input
                        type="datetime-local"
                        value={formAvatarOpenAt}
                        onChange={(e) => setFormAvatarOpenAt(e.target.value)}
                        className="h-9.5 px-3 rounded-xl bg-white border border-[#DCE2EE] text-xs text-[#11131D] date-number outline-none focus:border-[#2C3242]/50"
                      />
                    </div>
                    <div className="flex-1 flex flex-col gap-1">
                      <label className="text-[11px] font-semibold text-[#5E667A]">领证开放时间</label>
                      <input
                        type="datetime-local"
                        value={formBadgeOpenAt}
                        onChange={(e) => setFormBadgeOpenAt(e.target.value)}
                        className="h-9.5 px-3 rounded-xl bg-white border border-[#DCE2EE] text-xs text-[#11131D] date-number outline-none focus:border-[#2C3242]/50"
                      />
                    </div>
                  </div>
                </div>

                <label className="flex items-center justify-between px-4 py-3 rounded-[18px] bg-[#F5F7FA] border border-[#E6E9F2] cursor-pointer">
                  <div className="flex flex-col">
                    <span className="text-xs font-semibold text-[#11131D]">开启实名核验（人脸实名）</span>
                    <span className="text-[11px] text-[#737B94]">开启后，展商登记与 VIP 赠票需完成实名核验</span>
                  </div>
                  <input
                    type="checkbox"
                    checked={formIdentityVerification}
                    onChange={(e) => setFormIdentityVerification(e.target.checked)}
                    className="w-4 h-4 accent-[#1F2430] cursor-pointer"
                  />
                </label>

                <div className="pt-2 flex items-center justify-end gap-2.5">
                  <button
                    type="button"
                    onClick={() => setShowEventModal(false)}
                    className="px-5 py-2 rounded-full bg-[#F1F3F7] hover:bg-[#E5E8F0] text-[#4E566E] text-xs font-semibold transition-colors cursor-pointer"
                  >
                    取消
                  </button>
                  <button
                    type="submit"
                    className="px-6 py-2 rounded-full nixtio-pill-dark text-white text-xs font-semibold transition-colors cursor-pointer"
                  >
                    {editingEventId ? '保存修改' : '创建活动'}
                  </button>
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}
