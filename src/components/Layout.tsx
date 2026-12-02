import React, { useEffect, useMemo, useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router';
import {
  Bell,
  CalendarDays,
  Check,
  ChevronDown,
  ClipboardList,
  Compass,
  IdCard,
  LayoutDashboard,
  LogIn,
  LogOut,
  Menu,
  Plus,
  ScanLine,
  Search,
  Settings,
  Sparkles,
  Ticket,
  UserCircle2,
  Users,
  X,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import toast from 'react-hot-toast';
import { eventsData, signeesData, systemSettings, ticketsData } from '../store';
import { loadSettingImage, invalidateSettingCache } from '../imageLoader';
import { displaySettingsImageSource, shouldFetchSettingsImage } from '../settingsImagePolicy';
import { getUserRole, getUserPerms, logout } from '../api';
import { buildGlobalSearchResults } from '../utils/globalSearch';
import { getPageSectionTitle, resolveCommandAction } from '../utils/commandDock';
import { useActiveEventId } from '../utils/activeEvent';
import { deriveEventDirectoryMeta } from '../utils/eventDirectory';
import { triggerHaptic } from '../utils/haptics';
import ProfileModal from './ProfileModal';
import { GlobalConfirm } from './GlobalConfirm';
import { cn } from '../utils/cn';

const primaryNavItems = [
  { icon: LayoutDashboard, label: '数据面板', path: '/', perm: 'dashboard' as const },
  { icon: CalendarDays, label: '活动管理', path: '/events', perm: 'events' as const },
  { icon: IdCard, label: '登记管理', path: '/registrations', perm: 'events' as const },
  { icon: Users, label: '签到管理', path: '/sign-in', perm: 'sign_in' as const },
  { icon: Ticket, label: '赠票管理', path: '/tickets', perm: 'tickets' as const },
  { icon: ScanLine, label: '扫码核销', path: '/scan', perm: 'scan' as const },
];

const IOS_SPRING = { type: 'spring' as const, stiffness: 460, damping: 32, mass: 0.8 };
const HAPTIC_TAP = { scale: 0.94, transition: { type: 'spring' as const, stiffness: 560, damping: 28, mass: 0.65 } };

function OrbitMark({ className = 'w-4 h-4' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none" aria-hidden="true">
      <circle cx="12" cy="4.2" r="1.5" fill="currentColor" />
      <circle cx="17.5" cy="6.5" r="1.4" fill="currentColor" opacity="0.85" />
      <circle cx="19.8" cy="12" r="1.5" fill="currentColor" />
      <circle cx="17.5" cy="17.5" r="1.4" fill="currentColor" opacity="0.85" />
      <circle cx="12" cy="19.8" r="1.5" fill="currentColor" />
      <circle cx="6.5" cy="17.5" r="1.4" fill="currentColor" opacity="0.85" />
      <circle cx="4.2" cy="12" r="1.5" fill="currentColor" />
      <circle cx="6.5" cy="6.5" r="1.4" fill="currentColor" opacity="0.85" />
      <circle cx="12" cy="12" r="2.2" fill="currentColor" opacity="0.35" />
    </svg>
  );
}

function roleDisplayLabel(role: string) {
  return role === 'super_admin' ? '超级管理员' : role === 'event_admin' ? '招商/项目' : role === 'ticket_admin' ? '票务管理' : '核销员';
}

function readStoredProfile() {
  const role = getUserRole();
  return {
    name: localStorage.getItem('userName') || systemSettings.adminName,
    avatar: localStorage.getItem('userAvatar') || (role === 'super_admin' ? systemSettings.adminAvatar : ''),
    email: localStorage.getItem('userEmail') || (role === 'super_admin' ? systemSettings.adminEmail : roleDisplayLabel(role)),
    roleLabel: roleDisplayLabel(role),
  };
}

export default function Layout() {
  const navigate = useNavigate();
  const location = useLocation();
  const [systemName, setSystemName] = useState(systemSettings.systemName);
  const [systemLogo, setSystemLogo] = useState(() => displaySettingsImageSource(systemSettings.systemLogo, ''));
  const [, setSyncTick] = useState(0);

  const [activeEventId, setActiveEventId] = useActiveEventId();

  useEffect(() => {
    const logo = systemSettings.systemLogo;
    if (shouldFetchSettingsImage(logo)) {
      loadSettingImage('systemLogo').then(url => setSystemLogo(displaySettingsImageSource(logo, url)));
    }
  }, []);

  // Global iOS Haptic-Feedback click delegation (cards, buttons, links, tabs)
  useEffect(() => {
    const handleGlobalInteractiveClick = (event: MouseEvent) => {
      const target = event.target as HTMLElement | null;
      if (!target) return;
      const interactive = target.closest(
        'button, a, [role="button"], [role="tab"], [role="switch"], .stat-glass-card, .bento-tile, .nixtio-card-interactive',
      );
      if (interactive && !(interactive as HTMLButtonElement).disabled) {
        triggerHaptic('light');
      }
    };
    document.addEventListener('click', handleGlobalInteractiveClick, { passive: true });
    return () => document.removeEventListener('click', handleGlobalInteractiveClick);
  }, []);

  useEffect(() => {
    const onDataSync = () => setSyncTick(t => t + 1);
    window.addEventListener('data-synced', onDataSync);
    return () => window.removeEventListener('data-synced', onDataSync);
  }, []);

  const storedProfile = readStoredProfile();
  const [adminName, setAdminName] = useState(storedProfile.name);
  const [adminAvatar, setAdminAvatar] = useState(storedProfile.avatar);
  const [avatarErr, setAvatarErr] = useState(false);
  const [adminEmail, setAdminEmail] = useState(storedProfile.email);
  const [adminRoleLabel, setAdminRoleLabel] = useState(storedProfile.roleLabel);

  const [searchQuery, setSearchQuery] = useState('');
  const [showSearchPalette, setShowSearchPalette] = useState(false);
  const [showQuickCreate, setShowQuickCreate] = useState(false);
  const [showProfilePopover, setShowProfilePopover] = useState(false);
  const [showWorkspaceMenu, setShowWorkspaceMenu] = useState(false);
  const [showEventSwitcher, setShowEventSwitcher] = useState(false);
  const [showNotifications, setShowNotifications] = useState(false);
  const [showMobileMenu, setShowMobileMenu] = useState(false);
  const [showProfileModal, setShowProfileModal] = useState(false);

  const userPerms = getUserPerms();
  const hasAll = userPerms.includes('all');
  const canOpenSettings = hasAll || ['settings', 'users', 'api_monitor'].some(permission => userPerms.includes(permission));
  const navItems = useMemo(() => {
    return [...primaryNavItems, { icon: Settings, label: '系统设置', path: '/settings', perm: 'settings' as const }];
  }, []);

  useEffect(() => {
    const handleSettingsChange = async () => {
      setSystemName(systemSettings.systemName);
      const logo = systemSettings.systemLogo;
      if (shouldFetchSettingsImage(logo)) {
        invalidateSettingCache('systemLogo');
        const url = await loadSettingImage('systemLogo');
        setSystemLogo(displaySettingsImageSource(logo, url));
      } else {
        setSystemLogo(logo);
      }
      const profile = readStoredProfile();
      setAdminName(profile.name);
      setAdminAvatar(profile.avatar);
      setAvatarErr(false);
      setAdminEmail(profile.email);
      setAdminRoleLabel(profile.roleLabel);
    };
    window.addEventListener('system-settings-changed', handleSettingsChange);
    return () => window.removeEventListener('system-settings-changed', handleSettingsChange);
  }, []);

  useEffect(() => {
    setShowMobileMenu(false);
    setShowSearchPalette(false);
    setShowQuickCreate(false);
    setShowProfilePopover(false);
    setShowWorkspaceMenu(false);
    setShowEventSwitcher(false);
    setShowNotifications(false);
  }, [location.pathname]);

  const activeEvent = useMemo(
    () => eventsData.find(ev => ev.id === activeEventId) || eventsData[0] || null,
    [activeEventId, eventsData.length],
  );

  const pendingSigneesForActive = useMemo(() => {
    if (!activeEvent) return 0;
    return signeesData.filter(s => s.eventId === activeEvent.id && s.status !== 'signed_in').length;
  }, [activeEvent, signeesData.length]);

  const searchResults = useMemo(() => buildGlobalSearchResults({
    query: searchQuery,
    permissions: userPerms,
    navItems,
    events: eventsData,
    signees: signeesData,
    tickets: ticketsData,
  }), [searchQuery, userPerms, navItems]);

  const handleSearchResultClick = (path: string) => {
    setSearchQuery('');
    setShowSearchPalette(false);
    navigate(path);
  };

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (searchResults.length > 0) {
      handleSearchResultClick(searchResults[0].path);
      return;
    }
    const matched = resolveCommandAction(searchQuery);
    if (matched) {
      handleSearchResultClick(matched.path);
    }
  };

  const handleSelectActiveEvent = (eventId: string, title: string) => {
    setActiveEventId(eventId);
    triggerHaptic('selection');
    setShowEventSwitcher(false);
    toast.success(`已切换当前活动：${title}`);
  };

  const handleSignOut = async () => {
    setShowProfilePopover(false);
    triggerHaptic('medium');
    try {
      await logout();
    } catch {
      // Local preview fallback still clears session
    }
    toast.success('已安全退出登录');
    navigate('/login');
  };

  const sectionTitle = getPageSectionTitle(location.pathname);
  const isOnScanPage = location.pathname.startsWith('/scan');
  const avatarInitial = (adminName || '管').trim().charAt(0).toUpperCase();

  return (
    <div className="h-screen w-screen nixtio-backdrop text-[#11131D] font-sans overflow-hidden relative flex items-center justify-center p-1.5 sm:p-3.5 lg:p-5">
      {/* Subtle Curved Vector Orbital Lines matching Nixtio Ethereal Backdrop */}
      <svg
        className="pointer-events-none fixed inset-0 w-full h-full opacity-45 z-0"
        viewBox="0 0 1440 900"
        preserveAspectRatio="none"
        aria-hidden="true"
      >
        <path
          d="M-120 620 C 260 440, 480 860, 740 940"
          fill="none"
          stroke="rgba(124, 140, 237, 0.32)"
          strokeWidth="1.2"
        />
        <path
          d="M-60 720 C 310 560, 520 880, 660 940"
          fill="none"
          stroke="rgba(148, 163, 240, 0.26)"
          strokeWidth="1.2"
        />
        <path
          d="M660 -40 C 760 280, 1180 420, 1520 260"
          fill="none"
          stroke="rgba(124, 140, 237, 0.28)"
          strokeWidth="1.2"
        />
      </svg>

      {/* Outer Floating Frosted Glass Window Frame */}
      <div className="nixtio-window-frame relative z-10 w-full max-w-[1440px] h-full rounded-[24px] sm:rounded-[34px] flex overflow-hidden">
        {/* Left Slim Vertical Frosted Icon Rail (Desktop) — elevated z-[70] so '+' and profile popovers never clip behind inner stage */}
        <aside
          aria-label="左侧主导航栏"
          className="nixtio-icon-rail hidden lg:flex flex-col items-center justify-between w-[72px] py-5 px-2 shrink-0 select-none relative z-[70]"
        >
          {/* Top Action Stack: Dark '+' Quick Create + Search + Circular Module Icons */}
          <div className="flex flex-col items-center gap-2.5">
            {/* Primary Dark Circular '+' Quick Create Button */}
            <div className="relative">
              <motion.button
                type="button"
                whileTap={HAPTIC_TAP}
                aria-label="快捷新建菜单"
                aria-expanded={showQuickCreate}
                title="快捷操作"
                onClick={() => {
                  setShowSearchPalette(false);
                  setShowProfilePopover(false);
                  setShowWorkspaceMenu(false);
                  setShowEventSwitcher(false);
                  setShowNotifications(false);
                  setShowQuickCreate(!showQuickCreate);
                }}
                className="w-10 h-10 rounded-full nixtio-pill-dark text-white flex items-center justify-center cursor-pointer transition-transform hover:scale-105"
              >
                <Plus className={cn('w-4 h-4 transition-transform duration-200', showQuickCreate && 'rotate-45')} />
              </motion.button>

              <AnimatePresence>
                {showQuickCreate && (
                  <>
                    <div className="fixed inset-0 z-[120]" onClick={() => setShowQuickCreate(false)} />
                    <motion.div
                      initial={{ opacity: 0, x: -8, scale: 0.96 }}
                      animate={{ opacity: 1, x: 0, scale: 1 }}
                      exit={{ opacity: 0, x: -8, scale: 0.96 }}
                      transition={IOS_SPRING}
                      className="absolute left-full top-0 ml-3.5 w-52 liquid-glass-popover rounded-[22px] p-2 z-[140] flex flex-col gap-1"
                    >
                      <div className="px-3 py-1.5 text-[11px] font-semibold text-[#737B94]">快捷直达</div>
                      {[
                        { label: '新建活动', icon: CalendarDays, path: '/events' },
                        { label: '展商登记发证', icon: IdCard, path: '/registrations' },
                        { label: '签到与证件', icon: Users, path: '/sign-in' },
                        { label: 'VIP 赠票核发', icon: Ticket, path: '/tickets' },
                        { label: '实时扫码核销', icon: ScanLine, path: '/scan' },
                      ].map((action) => (
                        <button
                          key={action.path}
                          type="button"
                          onClick={() => {
                            setShowQuickCreate(false);
                            navigate(action.path);
                          }}
                          className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-semibold text-[#373D54] hover:bg-[#F2F4FB] hover:text-[#11131D] transition-colors cursor-pointer text-left"
                        >
                          <action.icon className="w-3.5 h-3.5 text-[#525B70] shrink-0" />
                          <span>{action.label}</span>
                        </button>
                      ))}
                    </motion.div>
                  </>
                )}
              </AnimatePresence>
            </div>

            {/* Global Search Palette Trigger */}
            <motion.button
              type="button"
              whileTap={HAPTIC_TAP}
              aria-label="打开全局搜索"
              title="全局搜索"
              onClick={() => {
                setShowQuickCreate(false);
                setShowWorkspaceMenu(false);
                setShowEventSwitcher(false);
                setShowNotifications(false);
                setShowSearchPalette(true);
              }}
              className={cn(
                'w-10 h-10 rounded-full flex items-center justify-center transition-all cursor-pointer border',
                showSearchPalette
                  ? 'nixtio-pill-dark text-white border-transparent'
                  : 'bg-white/92 hover:bg-white text-[#59607A] hover:text-[#11131D] border-white shadow-[0_6px_14px_-8px_rgba(72,84,146,0.28)]',
              )}
            >
              <Search className="w-4 h-4" />
            </motion.button>

            <div className="w-6 h-px bg-[#11131D]/[0.07] my-0.5" />

            {/* Circular Icon Navigation Rail */}
            <nav aria-label="主导航" className="flex flex-col items-center gap-2.5">
              {navItems.map((item) => {
                const isActive = item.path === '/'
                  ? location.pathname === '/'
                  : location.pathname.startsWith(item.path);
                return (
                  <NavLink
                    key={item.path}
                    to={item.path}
                    aria-label={item.label}
                    title={item.label}
                    className={cn(
                      'group relative w-10 h-10 rounded-full flex items-center justify-center transition-all border',
                      isActive
                        ? 'nixtio-pill-dark text-white border-transparent scale-[1.03]'
                        : 'bg-white/92 hover:bg-white text-[#59607A] hover:text-[#11131D] border-white shadow-[0_6px_14px_-8px_rgba(72,84,146,0.28)]',
                    )}
                  >
                    <item.icon className="w-4 h-4" />
                    <span className="pointer-events-none opacity-0 group-hover:opacity-100 translate-x-1 group-hover:translate-x-0 transition-all duration-150 absolute left-full ml-3 px-2.5 py-1 rounded-full bg-[#11131D] text-white text-[11px] font-semibold whitespace-nowrap shadow-lg z-[120]">
                      {item.label}
                    </span>
                  </NavLink>
                );
              })}
            </nav>
          </div>

          {/* Bottom-Left User Avatar Trigger (opens centered Liquid Glass Profile Modal) */}
          <div className="relative flex flex-col items-center">
            <motion.button
              type="button"
              whileTap={HAPTIC_TAP}
              aria-label={`打开 ${adminName || '管理员'} 个人资料面板`}
              aria-expanded={showProfilePopover}
              onClick={() => {
                setShowQuickCreate(false);
                setShowSearchPalette(false);
                setShowWorkspaceMenu(false);
                setShowEventSwitcher(false);
                setShowNotifications(false);
                setShowProfilePopover(true);
              }}
              className="group flex flex-col items-center gap-1 cursor-pointer focus:outline-none"
            >
              <div className="relative w-10 h-10 rounded-full p-[2px] bg-gradient-to-br from-white via-[#E6E9F2] to-[#CFD5E3] shadow-[0_8px_18px_-6px_rgba(30,36,52,0.28)] group-hover:scale-105 transition-transform">
                <div className="w-full h-full rounded-full overflow-hidden bg-gradient-to-br from-[#2C3140] to-[#11131D] text-white flex items-center justify-center font-bold text-xs">
                  {adminAvatar && !avatarErr ? (
                    <img
                      src={adminAvatar}
                      alt={adminName || '管理员头像'}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                      onError={() => setAvatarErr(true)}
                    />
                  ) : (
                    <span>{avatarInitial}</span>
                  )}
                </div>
                <span
                  aria-hidden="true"
                  className="absolute -bottom-0.5 -right-0.5 w-3 h-3 rounded-full bg-[#3F485C] border-2 border-white shadow-xs"
                />
              </div>
              <span className="text-[10px] font-semibold text-[#555E73] group-hover:text-[#11131D] max-w-[60px] truncate leading-tight transition-colors">
                {adminName || '管理员'}
              </span>
            </motion.button>
          </div>
        </aside>

        {/* Right Pure-White Luminous Rounded Inner Stage */}
        <div className="nixtio-inner-stage flex-1 min-w-0 h-full rounded-[22px] sm:rounded-[28px] lg:rounded-l-[28px] lg:rounded-r-[32px] flex flex-col overflow-hidden relative z-10">
          {/* Minimal 3-Part Top Header Bar inside Pure-White Stage */}
          <header className="h-[60px] sm:h-[64px] px-4 sm:px-7 flex items-center justify-between gap-3 shrink-0 relative z-30 select-none">
            {/* Left: Mobile Menu + System/Workspace Selector Pill */}
            <div className="flex items-center gap-2 min-w-0">
              <motion.button
                type="button"
                whileTap={HAPTIC_TAP}
                aria-label="打开菜单"
                className={cn(
                  'lg:hidden w-9 h-9 rounded-full flex items-center justify-center transition-colors shrink-0 cursor-pointer border',
                  showMobileMenu ? 'nixtio-pill-dark text-white border-transparent' : 'bg-white border-[#E6E9F5] text-[#11131D] shadow-xs',
                )}
                onClick={() => {
                  setShowSearchPalette(false);
                  setShowEventSwitcher(false);
                  setShowNotifications(false);
                  setShowMobileMenu(!showMobileMenu);
                }}
              >
                {showMobileMenu ? <X className="w-4 h-4" /> : <Menu className="w-4 h-4" />}
              </motion.button>

              <div className="relative">
                <button
                  type="button"
                  onClick={() => {
                    setShowEventSwitcher(false);
                    setShowNotifications(false);
                    setShowWorkspaceMenu(!showWorkspaceMenu);
                  }}
                  className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full hover:bg-[#F2F4FB]/90 transition-colors cursor-pointer"
                >
                  {systemLogo ? (
                    <img src={systemLogo} alt="Logo" referrerPolicy="no-referrer" className="w-4 h-4 rounded-full object-contain shrink-0" />
                  ) : (
                    <OrbitMark className="w-4 h-4 text-[#11131D] shrink-0" />
                  )}
                  <span className="text-[13px] font-semibold text-[#11131D] whitespace-nowrap">
                    {systemName} <span className="text-[#737B94] font-medium stat-number">v2.6</span>
                  </span>
                  <ChevronDown className={cn('w-3.5 h-3.5 text-[#737B94] transition-transform', showWorkspaceMenu && 'rotate-180')} />
                </button>

                <AnimatePresence>
                  {showWorkspaceMenu && (
                    <>
                      <div className="fixed inset-0 z-[90]" onClick={() => setShowWorkspaceMenu(false)} />
                      <motion.div
                        initial={{ opacity: 0, y: -6, scale: 0.97 }}
                        animate={{ opacity: 1, y: 0, scale: 1 }}
                        exit={{ opacity: 0, y: -6, scale: 0.97 }}
                        transition={IOS_SPRING}
                        className="absolute left-0 top-full mt-2 w-52 liquid-glass-popover rounded-[22px] p-2 z-[110] flex flex-col gap-1"
                      >
                        <button
                          type="button"
                          onClick={() => {
                            setShowWorkspaceMenu(false);
                            setShowProfileModal(true);
                          }}
                          className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-semibold text-[#373D54] hover:bg-[#F2F4FB] hover:text-[#11131D] transition-colors cursor-pointer text-left"
                        >
                          <UserCircle2 className="w-3.5 h-3.5 text-[#525B70]" />
                          <span>账号资料（{adminName}）</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setShowWorkspaceMenu(false);
                            setShowSearchPalette(true);
                          }}
                          className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-semibold text-[#373D54] hover:bg-[#F2F4FB] hover:text-[#11131D] transition-colors cursor-pointer text-left"
                        >
                          <Compass className="w-3.5 h-3.5 text-[#525B70]" />
                          <span>全局检索面板</span>
                        </button>
                        <div className="h-px bg-[#E6E9F5] my-0.5" />
                        <button
                          type="button"
                          onClick={() => {
                            setShowWorkspaceMenu(false);
                            navigate('/login');
                          }}
                          className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-semibold text-[#59607A] hover:bg-[#F2F4FB] hover:text-[#11131D] transition-colors cursor-pointer text-left"
                        >
                          <LogIn className="w-3.5 h-3.5 text-[#737B94]" />
                          <span>切换登录视图</span>
                        </button>
                      </motion.div>
                    </>
                  )}
                </AnimatePresence>
              </div>
            </div>

            {/* Center: Clean Section Title */}
            <div className="hidden xl:flex items-center justify-center pointer-events-none">
              <span className="text-[13.5px] font-semibold tracking-tight text-[#11131D]">
                {sectionTitle}
              </span>
            </div>

            {/* Right: Global Active Event Switcher + Notification Bell + Primary Action Pill */}
            <div className="flex items-center gap-2 shrink-0">
              {/* Active Event Switcher Pill right beside Notifications — smooth Liquid Glass dropdown */}
              {eventsData.length > 0 && (
                <div className="relative">
                  <motion.button
                    type="button"
                    whileTap={HAPTIC_TAP}
                    aria-label="切换当前活动"
                    aria-expanded={showEventSwitcher}
                    onClick={() => {
                      setShowSearchPalette(false);
                      setShowWorkspaceMenu(false);
                      setShowNotifications(false);
                      setShowEventSwitcher(!showEventSwitcher);
                    }}
                    className={cn(
                      'inline-flex items-center gap-2 h-8.5 px-3.5 rounded-full border text-xs font-semibold transition-all cursor-pointer max-w-[180px] sm:max-w-[235px] backdrop-blur-xl',
                      showEventSwitcher
                        ? 'bg-[#EEF1F7]/95 border-[#CBD2E1] text-[#11131D] shadow-[0_8px_18px_-10px_rgba(17,19,29,0.28)]'
                        : 'bg-white/82 hover:bg-white border-[#E4E8F2] text-[#2A3042] shadow-[0_4px_12px_-8px_rgba(17,19,29,0.16)]',
                    )}
                  >
                    <span className="w-2 h-2 rounded-full bg-[#4B5568] shrink-0 shadow-[0_0_0_3px_rgba(75,85,104,0.14)]" />
                    <span className="truncate">{activeEvent?.title || '选择活动'}</span>
                    <ChevronDown className={cn('w-3.5 h-3.5 text-[#737B94] shrink-0 transition-transform duration-200', showEventSwitcher && 'rotate-180 text-[#11131D]')} />
                  </motion.button>

                  <AnimatePresence>
                    {showEventSwitcher && (
                      <>
                        <motion.div
                          initial={{ opacity: 0 }}
                          animate={{ opacity: 1 }}
                          exit={{ opacity: 0 }}
                          transition={{ duration: 0.16 }}
                          className="fixed inset-0 z-[90]"
                          onClick={() => setShowEventSwitcher(false)}
                        />
                        <motion.div
                          initial={{ opacity: 0, y: -10, scale: 0.96 }}
                          animate={{ opacity: 1, y: 0, scale: 1 }}
                          exit={{ opacity: 0, y: -8, scale: 0.96 }}
                          transition={{ type: 'spring', stiffness: 420, damping: 30, mass: 0.78 }}
                          className="absolute top-full right-0 mt-2.5 w-[310px] sm:w-[348px] liquid-glass-popover rounded-[24px] overflow-hidden flex flex-col z-[120] border border-white/85"
                        >
                          <div className="px-4 py-3 border-b border-[#E6E9F2]/80 bg-white/55 backdrop-blur-md flex items-center justify-between">
                            <div className="flex items-center gap-2">
                              <CalendarDays className="w-3.5 h-3.5 text-[#4B5568]" />
                              <span className="text-xs font-bold text-[#11131D]">切换当前活动</span>
                            </div>
                            <span className="text-[11px] font-semibold text-[#737B94] stat-number">
                              共 {eventsData.length} 场
                            </span>
                          </div>

                          <div className="max-h-[280px] overflow-y-auto p-2 flex flex-col gap-1">
                            {eventsData.map((ev, idx) => {
                              const isCurrent = ev.id === activeEvent?.id;
                              const meta = deriveEventDirectoryMeta(ev, idx);
                              return (
                                <motion.button
                                  key={ev.id}
                                  type="button"
                                  initial={{ opacity: 0, y: 4 }}
                                  animate={{ opacity: 1, y: 0 }}
                                  transition={{ delay: Math.min(idx * 0.03, 0.15), duration: 0.18 }}
                                  onClick={() => handleSelectActiveEvent(ev.id, ev.title)}
                                  className={cn(
                                    'w-full text-left px-3 py-2.5 rounded-[16px] transition-all flex items-start justify-between gap-2.5 cursor-pointer border',
                                    isCurrent
                                      ? 'bg-[#EEF1F7]/90 border-[#D5DCE8]'
                                      : 'bg-transparent border-transparent hover:bg-white/75 hover:border-[#E6E9F2]',
                                  )}
                                >
                                  <div className="min-w-0 flex-1">
                                    <div className="flex items-center gap-1.5">
                                      <span className={cn('text-xs font-semibold truncate', isCurrent ? 'text-[#11131D]' : 'text-[#373D54]')}>
                                        {ev.title}
                                      </span>
                                    </div>
                                    <div className="mt-1 flex items-center gap-2 text-[11px] text-[#737B94] stat-number">
                                      <span>{meta.dateRange}</span>
                                      <span>·</span>
                                      <span className="truncate">{ev.exhibitors.length} 家展商</span>
                                    </div>
                                  </div>
                                  {isCurrent ? (
                                    <span className="shrink-0 mt-0.5 inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full nixtio-pill-dark text-white text-[10px] font-semibold">
                                      <Check className="w-3 h-3" />
                                      当前
                                    </span>
                                  ) : (
                                    <span className="shrink-0 mt-0.5 px-2.5 py-0.5 rounded-full bg-white/90 border border-[#E2E6F0] text-[10px] font-semibold text-[#59607A]">
                                      切换
                                    </span>
                                  )}
                                </motion.button>
                              );
                            })}
                          </div>

                          <div className="px-3 py-2.5 border-t border-[#E6E9F2]/80 bg-white/55 backdrop-blur-md flex items-center justify-between gap-2">
                            <button
                              type="button"
                              onClick={() => {
                                setShowEventSwitcher(false);
                                navigate('/events');
                              }}
                              className="flex-1 py-1.5 rounded-full bg-white/90 hover:bg-[#F2F4F8] border border-[#E2E6F0] text-[11px] font-semibold text-[#373D54] transition-colors cursor-pointer"
                            >
                              活动管理
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setShowEventSwitcher(false);
                                navigate('/registrations');
                              }}
                              className="flex-1 py-1.5 rounded-full nixtio-pill-dark text-white text-[11px] font-semibold transition-colors cursor-pointer"
                            >
                              登记发证
                            </button>
                          </div>
                        </motion.div>
                      </>
                    )}
                  </AnimatePresence>
                </div>
              )}

              {/* Notification Bell */}
              <div className="relative">
                <motion.button
                  type="button"
                  whileTap={HAPTIC_TAP}
                  aria-label="系统通知"
                  className={cn(
                    'relative w-8.5 h-8.5 rounded-full flex items-center justify-center transition-colors cursor-pointer border',
                    showNotifications
                      ? 'nixtio-pill-dark text-white border-transparent'
                      : 'bg-white/85 hover:bg-white border-[#E4E8F2] text-[#59607A] hover:text-[#11131D]',
                  )}
                  onClick={() => {
                    setShowSearchPalette(false);
                    setShowWorkspaceMenu(false);
                    setShowEventSwitcher(false);
                    setShowNotifications(!showNotifications);
                  }}
                >
                  <Bell className="w-3.5 h-3.5" />
                  {pendingSigneesForActive > 0 && (
                    <span className="absolute top-1.5 right-1.5 w-1.5 h-1.5 rounded-full bg-[#4B5568]" />
                  )}
                </motion.button>

                <AnimatePresence>
                  {showNotifications && (
                    <>
                      <div className="fixed inset-0 z-[90]" onClick={() => setShowNotifications(false)} />
                      <motion.div
                        initial={{ opacity: 0, y: -8, scale: 0.97 }}
                        animate={{ opacity: 1, y: 0, scale: 1 }}
                        exit={{ opacity: 0, y: -8, scale: 0.97 }}
                        transition={IOS_SPRING}
                        className="absolute top-full right-0 mt-2.5 w-76 liquid-glass-popover rounded-[22px] flex flex-col z-[120] overflow-hidden"
                      >
                        <div className="px-4 py-3 border-b border-[#E6E9F2] bg-white/60 flex items-center justify-between">
                          <span className="font-semibold text-[#11131D] text-xs">系统通知</span>
                          {activeEvent && (
                            <span className="text-[11px] text-[#737B94] truncate max-w-[160px]">{activeEvent.title}</span>
                          )}
                        </div>
                        <div className="p-3 flex flex-col gap-2">
                          {pendingSigneesForActive > 0 ? (
                            <button
                              type="button"
                              onClick={() => {
                                setShowNotifications(false);
                                navigate('/registrations');
                              }}
                              className="w-full text-left p-3 rounded-[16px] bg-[#F4F6FA] hover:bg-[#ECEFF5] border border-[#E2E6F0] transition-colors cursor-pointer"
                            >
                              <p className="text-xs font-semibold text-[#11131D]">待领取展商证件提醒</p>
                              <p className="text-[11px] text-[#59607A] mt-0.5 stat-number">
                                当前活动还有 {pendingSigneesForActive} 名已登记人员待领证，点击前往处理。
                              </p>
                            </button>
                          ) : (
                            <div className="py-5 text-center">
                              <p className="text-xs font-medium text-[#737B94]">当前活动证件已全部发放完毕</p>
                            </div>
                          )}
                        </div>
                      </motion.div>
                    </>
                  )}
                </AnimatePresence>
              </div>

              {/* Primary Deep-Obsidian Action Pill */}
              <motion.button
                type="button"
                whileHover={{ y: -1 }}
                whileTap={HAPTIC_TAP}
                onClick={() => navigate(isOnScanPage ? '/' : '/scan')}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full nixtio-pill-dark text-white text-xs font-semibold cursor-pointer whitespace-nowrap"
              >
                <Sparkles className="w-3.5 h-3.5 text-[#D8DDE8]" />
                <span>{isOnScanPage ? '数据总览' : '扫码核销'}</span>
              </motion.button>
            </div>
          </header>

          {/* Main Inner Stage Scrollable Viewport */}
          <main className="flex-1 flex flex-col min-h-0 overflow-hidden relative z-10 px-4 sm:px-7 pb-4 sm:pb-5">
            <div className="flex-1 flex flex-col min-h-0 overflow-auto bg-transparent relative">
              <Outlet />
            </div>
          </main>
        </div>
      </div>

      {/* Global Search Palette Overlay */}
      <AnimatePresence>
        {showSearchPalette && (
          <div className="fixed inset-0 z-[140] flex items-start justify-center pt-[12vh] px-4">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="fixed inset-0 bg-[#11131D]/20 backdrop-blur-[3px]"
              onClick={() => setShowSearchPalette(false)}
            />
            <motion.div
              initial={{ opacity: 0, y: -12, scale: 0.97 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -12, scale: 0.97 }}
              transition={IOS_SPRING}
              className="relative z-10 w-full max-w-lg liquid-glass-popover rounded-[26px] overflow-hidden flex flex-col"
            >
              <form onSubmit={handleSearchSubmit} className="flex items-center gap-2.5 px-4 py-3.5 border-b border-[#E6E9F5]">
                <Search className="w-4 h-4 text-[#737B94] shrink-0" />
                <input
                  type="text"
                  autoFocus
                  aria-label="全局检索输入框"
                  placeholder="搜索活动、展商、人员、票号或输入模块名称..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="flex-1 bg-transparent text-sm text-[#11131D] outline-none placeholder:text-[#9BA3BC]"
                />
                <button
                  type="button"
                  onClick={() => setShowSearchPalette(false)}
                  className="w-7 h-7 rounded-full bg-[#F2F4FB] hover:bg-[#E6E9F5] text-[#59607A] flex items-center justify-center cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </form>
              <div className="max-h-[320px] overflow-y-auto divide-y divide-[#F2F4FB]">
                {searchQuery.trim() ? (
                  searchResults.length > 0 ? searchResults.map((item) => (
                    <button
                      key={item.path}
                      type="button"
                      onClick={() => handleSearchResultClick(item.path)}
                      className="w-full text-left px-4 py-3 hover:bg-[#F8F9FE] transition-colors flex items-center gap-3 cursor-pointer"
                    >
                      <div className="w-8 h-8 rounded-full bg-[#EFF1FE] text-[#5E6FE0] flex items-center justify-center shrink-0">
                        {item.kind === 'event' ? <CalendarDays className="w-4 h-4" /> : item.kind === 'signee' ? <ClipboardList className="w-4 h-4" /> : item.kind === 'ticket' ? <Ticket className="w-4 h-4" /> : <Search className="w-4 h-4" />}
                      </div>
                      <div className="min-w-0">
                        <p className="text-[13px] font-semibold text-[#11131D] truncate">{item.label}</p>
                        <p className="text-[11px] text-[#737B94] truncate">{item.detail}</p>
                      </div>
                    </button>
                  )) : (
                    <div className="px-4 py-8 text-center text-xs text-[#737B94]">暂无匹配结果</div>
                  )
                ) : (
                  <div className="p-3 flex flex-wrap gap-2">
                    {navItems.map((item) => (
                      <button
                        key={item.path}
                        type="button"
                        onClick={() => handleSearchResultClick(item.path)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[#F2F4FB] hover:bg-[#11131D] text-[#373D54] hover:text-white text-xs font-semibold transition-colors cursor-pointer"
                      >
                        <item.icon className="w-3.5 h-3.5" />
                        <span>{item.label}</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Floating Centered Liquid Glass User Profile Overview & Logout Modal */}
      <AnimatePresence>
        {showProfilePopover && (
          <div className="fixed inset-0 z-[150] flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.18 }}
              className="fixed inset-0 bg-[#11131D]/20 backdrop-blur-[5px]"
              onClick={() => setShowProfilePopover(false)}
            />
            <motion.div
              role="dialog"
              aria-modal="true"
              aria-label="个人资料与账号操作"
              initial={{ opacity: 0, y: 12, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 10, scale: 0.96 }}
              transition={IOS_SPRING}
              className="relative z-10 w-full max-w-[368px] liquid-glass-popover rounded-[28px] p-5 flex flex-col gap-4 border border-white/90"
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold tracking-wide text-[#59607A]">个人资料</span>
                <button
                  type="button"
                  aria-label="关闭个人资料弹窗"
                  onClick={() => setShowProfilePopover(false)}
                  className="w-7.5 h-7.5 rounded-full bg-[#F2F4F8] hover:bg-[#E6E9F0] text-[#59607A] hover:text-[#11131D] flex items-center justify-center transition-colors cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>

              <div className="flex items-center gap-3.5 p-3.5 rounded-[22px] bg-[#F5F7FB]/90 border border-[#E6E9F2]">
                <div className="relative w-14 h-14 rounded-full overflow-hidden bg-[#1E2230] text-white flex items-center justify-center font-bold text-base shrink-0 border-2 border-white shadow-sm">
                  {adminAvatar && !avatarErr ? (
                    <img
                      src={adminAvatar}
                      alt={adminName}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                      onError={() => setAvatarErr(true)}
                    />
                  ) : (
                    <span>{avatarInitial}</span>
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <p className="text-[15px] font-bold text-[#11131D] truncate">{adminName}</p>
                    <span className="px-2 py-0.5 rounded-full bg-[#E9EDF4] text-[#373D54] text-[10px] font-semibold shrink-0">
                      在线
                    </span>
                  </div>
                  <p className="text-xs font-semibold text-[#525B70] truncate mt-0.5">{adminRoleLabel}</p>
                  <p className="text-[11px] text-[#7B849E] truncate mt-0.5">{adminEmail}</p>
                </div>
              </div>

              <div className="flex flex-col gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setShowProfilePopover(false);
                    setShowProfileModal(true);
                  }}
                  className="w-full flex items-center justify-between px-3.5 py-2.5 rounded-2xl bg-white/85 hover:bg-[#F2F4F8] border border-[#E6E9F2] text-xs font-semibold text-[#11131D] transition-colors cursor-pointer"
                >
                  <span className="inline-flex items-center gap-2.5">
                    <UserCircle2 className="w-4 h-4 text-[#4B5568]" />
                    <span>编辑个人资料与头像</span>
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setShowProfilePopover(false);
                    navigate('/settings');
                  }}
                  className="w-full flex items-center justify-between px-3.5 py-2.5 rounded-2xl bg-white/85 hover:bg-[#F2F4F8] border border-[#E6E9F2] text-xs font-semibold text-[#373D54] hover:text-[#11131D] transition-colors cursor-pointer"
                >
                  <span className="inline-flex items-center gap-2.5">
                    <Settings className="w-4 h-4 text-[#4B5568]" />
                    <span>系统与权限设置</span>
                  </span>
                </button>
              </div>

              <div className="pt-2 border-t border-[#E6E9F2] flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => void handleSignOut()}
                  className="w-full h-10 rounded-full nixtio-pill-dark text-white text-xs font-semibold inline-flex items-center justify-center gap-2 cursor-pointer transition-transform active:scale-[0.98]"
                >
                  <LogOut className="w-3.5 h-3.5 text-[#D8DDE8]" />
                  <span>退出登录</span>
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Profile Modal */}
      <AnimatePresence>
        {showProfileModal && (
          <ProfileModal
            onClose={() => setShowProfileModal(false)}
            onSave={() => {
              const profile = readStoredProfile();
              setAdminName(profile.name);
              setAdminAvatar(profile.avatar);
              setAvatarErr(false);
              setAdminEmail(profile.email);
              setAdminRoleLabel(profile.roleLabel);
            }}
          />
        )}
      </AnimatePresence>

      {/* Pure-Flex Mobile Navigation Sheet */}
      <AnimatePresence>
        {showMobileMenu && (
          <>
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="fixed inset-0 z-[100] bg-[#11131D]/20 backdrop-blur-[2px] lg:hidden"
              onClick={() => setShowMobileMenu(false)}
            />
            <motion.div
              initial={{ opacity: 0, y: -12, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -12, scale: 0.98 }}
              transition={IOS_SPRING}
              className="fixed top-[74px] left-4 right-4 liquid-glass-popover rounded-[26px] p-4 z-[110] lg:hidden flex flex-col gap-3"
            >
              <button
                type="button"
                onClick={() => {
                  setShowMobileMenu(false);
                  setShowSearchPalette(true);
                }}
                className="w-full flex items-center gap-2.5 px-4 py-2.5 rounded-full bg-[#F8F9FE] border border-[#E6E9F5] text-sm text-[#737B94]"
              >
                <Search className="w-4 h-4 shrink-0" />
                <span>搜索活动、展商、人员、票号...</span>
              </button>

              <div className="flex flex-wrap gap-2">
                {navItems.map((item) => (
                  <NavLink
                    key={item.path}
                    to={item.path}
                    className={({ isActive }) => cn(
                      'flex-[1_1_calc(50%-4px)] flex items-center gap-2.5 px-4 py-2.5 rounded-[18px] text-sm transition-colors',
                      isActive
                        ? 'nixtio-pill-dark text-white font-semibold'
                        : 'bg-[#F8F9FE] border border-[#E6E9F5] text-[#373D54] hover:text-[#11131D] font-medium',
                    )}
                  >
                    <item.icon className="w-4 h-4 shrink-0" />
                    <span className="truncate">{item.label}</span>
                  </NavLink>
                ))}
              </div>

              <button
                type="button"
                onClick={() => {
                  setShowMobileMenu(false);
                  setShowProfileModal(true);
                }}
                className="w-full flex items-center gap-3 px-3.5 py-2.5 rounded-[18px] bg-[#F8F9FE] border border-[#E6E9F5] text-left cursor-pointer"
              >
                <div className="w-8 h-8 rounded-full overflow-hidden bg-[#11131D] text-white flex items-center justify-center text-xs font-bold shrink-0">
                  {adminAvatar && !avatarErr ? (
                    <img src={adminAvatar} alt={adminName} referrerPolicy="no-referrer" className="w-full h-full object-cover" onError={() => setAvatarErr(true)} />
                  ) : (
                    <span>{avatarInitial}</span>
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-semibold text-[#11131D] truncate">{adminName}</p>
                  <p className="text-[11px] text-[#737B94] truncate">{adminRoleLabel} · 编辑个人资料</p>
                </div>
              </button>
            </motion.div>
          </>
        )}
      </AnimatePresence>

      <GlobalConfirm />
    </div>
  );
}
