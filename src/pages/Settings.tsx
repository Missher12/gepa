import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router';
import { motion, AnimatePresence } from 'motion/react';
import toast from 'react-hot-toast';
import { confirmAction } from '../components/GlobalConfirm';
import {
  Settings as SettingsIcon,
  Save,
  Shield,
  Monitor,
  Users,
  ShieldCheck,
  Plus,
  Edit2,
  Trash2,
  Layout,
  Lock,
  Server,
  Activity,
  CalendarDays,
  ScanLine,
  Ticket,
  Gauge,
  DoorOpen,
  ExternalLink,
  Upload,
} from 'lucide-react';
import { systemSettings, eventsData } from '../store';
import ApiMonitor from './ApiMonitor';
import ApiStatus from './ApiStatus';
import AuditLog from './AuditLog';
import IdentityVerificationSettings from '../components/IdentityVerificationSettings';
import TonggaoAccessSettings from '../components/TonggaoAccessSettings';
import SettingsPageHeader, { settingsPrimaryButtonClass } from '../components/SettingsPageHeader';
import PermissionDeniedCard from '../components/PermissionDeniedCard';
import { saveNow, fetchUsers, saveUsers, getUserPerms, getUserRole, storeUserProfile } from '../api';
import { loadSettingImage, invalidateSettingCache } from '../imageLoader';
import { validateSettingsImageFields } from '../imageUrlPolicy';
import { reconcileSettingsDraft } from '../settingsDraftPolicy';
import { displaySettingsImageSource, shouldFetchSettingsImage } from '../settingsImagePolicy';
import { prepareImageUpload } from '../utils/imageUploadPolicy';
import { useActiveEventId } from '../utils/activeEvent';
import { triggerHaptic } from '../utils/haptics';
import {
  defaultPermissionsForUser,
  hasPagePermission,
  permissionsForRoleSelection,
  ROLE_PERMISSION_PRESETS,
  roleSelectionForUser,
} from '../userPermissionFormPolicy';

function resolveRoleFromPermissions(role: string, perms: string[]) {
  if (role !== '__custom__') return role;

  const needsFullAccess = perms.some(p => ['settings', 'users', 'api_monitor'].includes(p));
  if (needsFullAccess) return 'super_admin';

  const needsEventAccess = perms.some(p => ['events', 'sign_in', 'data_cleaning'].includes(p));
  const needsTicketAccess = perms.includes('tickets');
  if (needsEventAccess && needsTicketAccess) return 'super_admin';
  if (needsTicketAccess) return 'ticket_admin';
  if (needsEventAccess) return 'event_admin';
  return 'scanner';
}

function roleLabelFor(role: string, selectedRole: string) {
  if (selectedRole === '__custom__') return '自定义权限';
  return role === 'super_admin' ? '超级管理员' : role === 'event_admin' ? '招商/项目' : role === 'ticket_admin' ? '票务管理' : '核销员';
}

const IOS_INPUT_CLASS =
  'w-full h-10.5 bg-white/90 border border-[#E2E6EE] text-[#1A1F2C] px-4 rounded-2xl focus:bg-white focus:border-[#4B5568]/50 focus:ring-4 focus:ring-[#4B5568]/10 outline-none transition-all text-[13px] font-medium placeholder:text-[#98A0B3]';

const IOS_NUM_INPUT_CLASS =
  'w-full h-10.5 bg-white/90 border border-[#E2E6EE] text-[#1A1F2C] px-4 rounded-2xl focus:bg-white focus:border-[#4B5568]/50 focus:ring-4 focus:ring-[#4B5568]/10 outline-none transition-all text-[13px] font-semibold stat-number placeholder:text-[#98A0B3]';

function GlassSwitch({
  checked,
  onChange,
  label,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  label: string;
}) {
  return (
    <label className="relative inline-flex items-center cursor-pointer shrink-0">
      <input
        type="checkbox"
        aria-label={label}
        className="sr-only peer"
        checked={checked}
        onChange={(e) => {
          triggerHaptic('selection');
          onChange(e.target.checked);
        }}
      />
      <div className="w-[46px] h-[26px] bg-[#DCE0E9] peer-focus:outline-none rounded-full peer transition-colors duration-200 peer-checked:bg-[#2C3242] after:content-[''] after:absolute after:top-[3px] after:left-[3px] after:bg-white after:rounded-full after:h-[20px] after:w-[20px] after:shadow-[0_2px_6px_rgba(17,19,29,0.2)] after:transition-transform after:duration-200 peer-checked:after:translate-x-[20px]" />
    </label>
  );
}

export default function Settings() {
  const navigate = useNavigate();
  const [activeEventId] = useActiveEventId();
  const userPerms = getUserPerms();
  const currentUserRole = getUserRole();
  const hasAll = userPerms.includes('all');
  const canConfigureSystem = hasAll || userPerms.includes('settings');
  const canManageUsers = hasAll || userPerms.includes('users');
  const canMonitor = hasAll || userPerms.includes('api_monitor');
  const canControlIdentityVerification = currentUserRole === 'super_admin';
  const canControlTonggaoAccess = currentUserRole === 'super_admin';
  const canOpenSettings = canConfigureSystem || canManageUsers || canMonitor;
  const [activeTab, setActiveTab] = useState(() => (
    canConfigureSystem ? 'system' : canControlIdentityVerification ? 'identity_verification' : canManageUsers ? 'users' : 'api_monitor'
  ));

  const [settings, setSettings] = useState({ ...systemSettings });
  const settingsBaselineRef = React.useRef({ ...systemSettings });
  const [imgUrls, setImgUrls] = useState<Record<string, string>>({});

  // Keep settings state in sync when systemSettings changes (SSE/poll refresh)
  React.useEffect(() => {
    const sync = () => {
      const incoming = { ...systemSettings };
      const baseline = settingsBaselineRef.current;
      setSettings(current => reconcileSettingsDraft(current, baseline, incoming));
      settingsBaselineRef.current = incoming;
    };
    window.addEventListener('system-settings-changed', sync);
    return () => window.removeEventListener('system-settings-changed', sync);
  }, []);

  // Lazy-load stripped images via /api/images/settings/:key
  React.useEffect(() => {
    const imgKeys = ['systemLogo', 'systemFavicon', 'loginBackground', 'portalBackground', 'scanBackground', 'portalLogo', 'guestPortalBackground'];
    for (const k of imgKeys) {
      if (shouldFetchSettingsImage((settings as any)[k])) {
        loadSettingImage(k).then(url => { if (url) setImgUrls(prev => ({ ...prev, [k]: url })); });
      }
    }
  }, []);

  const [saved, setSaved] = useState(false);
  const [users, setUsers] = useState<any[]>([]);
  const [usersLoaded, setUsersLoaded] = useState(false);
  const [showUserModal, setShowUserModal] = useState(false);
  const [editingUser, setEditingUser] = useState<any>(null);
  const [userAvatarDraft, setUserAvatarDraft] = useState('');
  const savedTimeoutRef = React.useRef<number>(0);

  React.useEffect(() => {
    if (canManageUsers && activeTab === 'users' && !usersLoaded) {
      fetchUsers()
        .then(data => { setUsers(data); setUsersLoaded(true); })
        .catch(() => toast.error('加载成员列表失败'));
    }
  }, [activeTab, canManageUsers, usersLoaded]);

  const persistUsers = async (newUsers: any[]) => {
    const previousUsers = users;
    setUsers(newUsers);
    try {
      await saveUsers(newUsers);
      return true;
    } catch {
      setUsers(previousUsers);
      toast.error('保存用户失败');
      return false;
    }
  };

  const syncCurrentUserProfile = (user: any) => {
    if (!user) return;
    const isCurrentUser = String(user.id) === localStorage.getItem('userId');
    if (!isCurrentUser) return;
    storeUserProfile(user);
    window.dispatchEvent(new Event('system-settings-changed'));
  };

  const openUserModal = (user: any = null) => {
    setEditingUser(user);
    setUserAvatarDraft(user?.avatar || '');
    setShowUserModal(true);
  };

  const closeUserModal = () => {
    setShowUserModal(false);
    setEditingUser(null);
    setUserAvatarDraft('');
  };

  const deleteUser = async (user: any) => {
    if (await confirmAction('确定要删除该系统用户吗？')) {
      const filtered = users.filter(u => u.id !== user.id);
      if (await persistUsers(filtered)) {
        toast.success('删除成功');
      }
    }
  };

  const [previewEventId, setPreviewEventId] = useState(() => activeEventId || (eventsData.length > 0 ? eventsData[0].id : '__no_event__'));
  React.useEffect(() => {
    if (activeEventId) {
      setPreviewEventId(activeEventId);
    } else {
      setPreviewEventId(eventsData.length > 0 ? eventsData[0].id : '__no_event__');
    }
  }, [activeEventId]);

  React.useEffect(() => {
    const handler = () => setPreviewEventId(activeEventId || (eventsData.length > 0 ? eventsData[0].id : '__no_event__'));
    window.addEventListener('system-settings-changed', handler);
    return () => window.removeEventListener('system-settings-changed', handler);
  }, [activeEventId]);

  useEffect(() => () => clearTimeout(savedTimeoutRef.current), []);
  if (!canOpenSettings) return <PermissionDeniedCard moduleLabel="系统设置" />;

  const handleSave = async () => {
    const imageValidation = validateSettingsImageFields(settings);
    if (imageValidation.ok === false) {
      toast.error(`${imageValidation.label} 图片地址无效，请使用 HTTPS 图片或重新上传 PNG/JPG/GIF/WEBP`);
      return;
    }
    const previousSettings = { ...systemSettings };
    Object.assign(systemSettings, settings);

    if (settings.theme === 'light') {
      document.body.classList.add('theme-light');
    } else {
      document.body.classList.remove('theme-light');
    }

    try {
      await saveNow();
    } catch {
      Object.assign(systemSettings, previousSettings);
      if (previousSettings.theme === 'light') {
        document.body.classList.add('theme-light');
      } else {
        document.body.classList.remove('theme-light');
      }
      window.dispatchEvent(new Event('system-settings-changed'));
      toast.error('后端保存失败，请检查 API 服务');
      return;
    }

    invalidateSettingCache();
    window.dispatchEvent(new Event('system-settings-changed'));
    triggerHaptic('success');

    toast.success('系统配置已保存');
    setSaved(true);
    clearTimeout(savedTimeoutRef.current);
    savedTimeoutRef.current = window.setTimeout(() => {
      setSaved(false);
    }, 1800);
  };

  const handleSettingsImageUpload = async (
    event: React.ChangeEvent<HTMLInputElement>,
    key: keyof typeof systemSettings,
  ) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    try {
      const image = await prepareImageUpload(file, { preserveTransparency: true });
      setSettings(current => ({ ...current, [key]: image }));
    } catch (error) {
      toast.error(error instanceof Error ? error.message : '图片处理失败，请更换图片后重试');
    }
  };

  const systemLogoPreview = displaySettingsImageSource(settings.systemLogo, imgUrls.systemLogo || '');
  const systemFaviconPreview = displaySettingsImageSource(settings.systemFavicon, imgUrls.systemFavicon || '');
  const previewPath = activeTab === 'exhibitor_portal'
    ? `${settings.portalPath}/${previewEventId}`
    : `${settings.guestPortalPath}/${previewEventId}`;
  const previewSrc = `${previewPath}${previewPath.includes('?') ? '&' : '?'}_settingsPreview=1`;

  return (
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="w-full min-h-full h-auto lg:h-full flex flex-col px-0.5 pb-6 pt-1">
      <div className="flex flex-col gap-4 h-auto flex-none overflow-visible lg:h-full lg:flex-1 lg:min-h-0 lg:overflow-hidden">
        {/* Mobile Tab Selector */}
        <div className="lg:hidden w-full nixtio-card rounded-[22px] p-3 flex items-center justify-between relative z-10 mb-1 shrink-0">
          <span className="text-sm font-semibold text-[#1A1F2C] flex items-center gap-2">
            <SettingsIcon className="w-4 h-4 text-[#4B5568]" />
            设置模块
          </span>
          <select
            value={activeTab}
            onChange={(e) => setActiveTab(e.target.value)}
            className="min-w-0 max-w-[65%] flex-1 rounded-full border border-[#DCE0E9] bg-white px-3.5 py-2 text-[13px] font-semibold text-[#1A1F2C] outline-none focus:border-[#4B5568] sm:w-[180px] sm:flex-none"
          >
            <optgroup label="偏好与基础">
              <option value="system">偏好与基础</option>
            </optgroup>
            <optgroup label="入口与页面定制">
              <option value="exhibitor_portal">展商通行证</option>
              <option value="guest_portal">活动赠票通</option>
            </optgroup>
            <optgroup label="安全与核验">
              <option value="identity_verification">身份核验</option>
              <option value="tonggao_access">门禁管理</option>
            </optgroup>
            <optgroup label="成员管理">
              <option value="users">成员与角色</option>
            </optgroup>
            <optgroup label="运行与审计">
              <option value="audit_log">操作日志</option>
              <option value="api_monitor">API 监控大盘</option>
              <option value="api_status">接口运行状态</option>
            </optgroup>
          </select>
        </div>

        {/* Desktop Floating Glass Segmented Tab Bar */}
        <div role="tablist" aria-label="系统设置模块" className="hidden lg:flex w-full shrink-0 nixtio-card rounded-[22px] p-1.5 items-center gap-1 overflow-x-auto no-scrollbar">
          {[
            { id: 'system', label: '偏好与基础', icon: Monitor },
            { id: 'exhibitor_portal', label: '展商通行证', icon: Layout },
            { id: 'guest_portal', label: '活动赠票通', icon: Ticket },
            { id: 'identity_verification', label: '身份核验', icon: ShieldCheck, dividerBefore: true },
            { id: 'tonggao_access', label: '门禁管理', icon: DoorOpen },
            { id: 'users', label: '成员与角色', icon: Users, dividerBefore: true },
            { id: 'audit_log', label: '操作日志', icon: Activity },
            { id: 'api_monitor', label: 'API 监控', icon: Server },
            { id: 'api_status', label: '运行状态', icon: Gauge },
          ].map((tab) => (
            <React.Fragment key={tab.id}>
              {tab.dividerBefore && <div className="w-px h-5 bg-[#E2E6EE] mx-1 shrink-0" />}
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === tab.id}
                onClick={() => setActiveTab(tab.id)}
                className={`flex items-center gap-2 px-4 py-2 rounded-full text-[13px] transition-all focus:outline-none whitespace-nowrap shrink-0 cursor-pointer ${activeTab === tab.id ? 'nixtio-pill-dark text-white font-semibold' : 'text-[#5A6275] hover:text-[#1A1F2C] hover:bg-[#F1F3F7] font-medium'}`}
              >
                <tab.icon className="w-4 h-4 shrink-0" />
                {tab.label}
              </button>
            </React.Fragment>
          ))}
        </div>

        {/* Main Content Surface (clean flat scroll host — avoids double-nested tiny cards) */}
        <div className="flex-none lg:flex-1 w-full flex flex-col bg-transparent rounded-[26px] overflow-hidden h-auto lg:h-full min-h-0 mb-8 lg:mb-0">
          <div className="flex-none lg:flex-1 min-h-0 relative overflow-hidden lg:overflow-y-auto no-scrollbar">
            <AnimatePresence mode="wait">
              {canConfigureSystem && activeTab === 'system' && (
                <motion.div
                  key="system"
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -8 }}
                  className="w-full flex flex-col gap-5 pb-4"
                >
                  <SettingsPageHeader
                    icon={<Monitor className="h-4.5 w-4.5" />}
                    title="系统偏好与基础配置"
                    description="品牌外观、对外域名、核销规则与接口限流统一管理，修改后点击保存立即同步"
                    actions={(
                      <>
                        {saved && (
                          <span className="text-emerald-600 font-semibold text-xs flex items-center gap-1.5 bg-emerald-50 border border-emerald-200/80 px-3.5 py-2 rounded-full">
                            <ShieldCheck className="w-3.5 h-3.5" />
                            更改已同步
                          </span>
                        )}
                        <button type="button" onClick={handleSave} className={settingsPrimaryButtonClass}>
                          <Save className="w-4 h-4" />
                          保存系统配置
                        </button>
                      </>
                    )}
                  />

                  {/* Spacious Full-Width 2-Column Desktop Settings Grid */}
                  <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
                    {/* Left Column (7/12): Brand & Domain + Rate Limits */}
                    <div className="xl:col-span-7 flex flex-col gap-5">
                      <section className="nixtio-card rounded-[26px] p-5 sm:p-6 flex flex-col gap-5">
                        <div className="flex items-center gap-3 pb-3.5 border-b border-[#EFF1F6]">
                          <div className="w-9 h-9 rounded-2xl bg-[#F1F3F7] border border-[#E5E8F0] text-[#4B5568] flex items-center justify-center shrink-0">
                            <Monitor className="w-4 h-4" />
                          </div>
                          <div>
                            <h3 className="text-[15px] font-bold text-[#1A1F2C]">品牌与基础信息</h3>
                            <p className="text-xs text-[#7A8296] mt-0.5">系统名称、图标资源、主域名与编号前缀</p>
                          </div>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                          <div>
                            <label className="block text-xs font-semibold text-[#4E566E] mb-1.5">系统名称</label>
                            <input
                              type="text"
                              value={settings.systemName}
                              onChange={e => setSettings({ ...settings, systemName: e.target.value })}
                              className={IOS_INPUT_CLASS}
                            />
                          </div>
                          <div>
                            <label className="block text-xs font-semibold text-[#4E566E] mb-1.5">网页标题 (Title)</label>
                            <input
                              type="text"
                              value={settings.systemTitle || ''}
                              onChange={e => setSettings({ ...settings, systemTitle: e.target.value })}
                              placeholder="浏览器标签栏显示的标题"
                              className={IOS_INPUT_CLASS}
                            />
                          </div>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                          <div className="flex items-center justify-between gap-3 py-2 border-y border-[#F1F4FA]">
                            <div className="flex items-center gap-3 min-w-0">
                              <div className="w-10 h-10 rounded-xl bg-[#F5F7FD] border border-[#E2E7F4] flex items-center justify-center overflow-hidden shrink-0">
                                {systemLogoPreview ? (
                                  <img src={systemLogoPreview} alt="Logo" className="w-full h-full object-contain p-1" />
                                ) : (
                                  <span className="text-[#9AA3BC] font-semibold text-xs">Logo</span>
                                )}
                              </div>
                              <div className="min-w-0">
                                <p className="text-xs font-bold text-[#11131D]">系统主 Logo</p>
                                <p className="text-[11px] text-[#737B94] truncate">PNG / WEBP 透明底</p>
                              </div>
                            </div>
                            <label className="cursor-pointer px-3.5 py-1.5 rounded-full bg-[#F1F3F7] hover:bg-[#E5E8F0] text-[#2C3242] text-xs font-semibold inline-flex items-center gap-1.5 transition-colors shrink-0">
                              <Upload className="w-3.5 h-3.5" />
                              上传
                              <input
                                type="file"
                                accept="image/*"
                                className="hidden"
                                onChange={(event) => void handleSettingsImageUpload(event, 'systemLogo')}
                              />
                            </label>
                          </div>

                          <div className="flex items-center justify-between gap-3 py-2 border-y border-[#EFF1F6]">
                            <div className="flex items-center gap-3 min-w-0">
                              <div className="w-10 h-10 rounded-xl bg-[#F5F7FA] border border-[#E2E6EE] flex items-center justify-center overflow-hidden shrink-0">
                                {systemFaviconPreview ? (
                                  <img src={systemFaviconPreview} alt="Favicon" className="w-full h-full object-contain p-1" />
                                ) : (
                                  <span className="text-[#98A0B3] font-semibold text-xs">Icon</span>
                                )}
                              </div>
                              <div className="min-w-0">
                                <p className="text-xs font-bold text-[#1A1F2C]">网页图标 (Favicon)</p>
                                <p className="text-[11px] text-[#7A8296] truncate stat-number">建议 64 × 64</p>
                              </div>
                            </div>
                            <label className="cursor-pointer px-3.5 py-1.5 rounded-full bg-[#F1F3F7] hover:bg-[#E5E8F0] text-[#2C3242] text-xs font-semibold inline-flex items-center gap-1.5 transition-colors shrink-0">
                              <Upload className="w-3.5 h-3.5" />
                              上传
                              <input
                                type="file"
                                accept="image/*"
                                className="hidden"
                                onChange={(event) => void handleSettingsImageUpload(event, 'systemFavicon')}
                              />
                            </label>
                          </div>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                          <div className="sm:col-span-2">
                            <label className="block text-xs font-semibold text-[#4E566E] mb-1.5">对外展示主域名</label>
                            <div className="flex items-center rounded-2xl bg-white/90 border border-[#E2E7F4] focus-within:border-[#2563EB]/55 focus-within:ring-4 focus-within:ring-[#2563EB]/10 overflow-hidden transition-all">
                              <span className="px-3.5 h-10.5 bg-[#F4F6FB] border-r border-[#E2E7F4] text-xs font-semibold text-[#59607A] flex items-center shrink-0">
                                https://
                              </span>
                              <input
                                type="text"
                                value={settings.customDomain || ''}
                                onChange={e => setSettings({ ...settings, customDomain: e.target.value })}
                                placeholder="www.example.com（留空使用当前域名）"
                                className="flex-1 h-10.5 px-3.5 bg-transparent text-[13px] text-[#11131D] outline-none placeholder:text-[#9BA3BC]"
                              />
                            </div>
                          </div>

                          <div>
                            <label className="block text-xs font-semibold text-[#4E566E] mb-1.5">底部版权声明</label>
                            <input
                              type="text"
                              value={settings.portalCopyright || ''}
                              onChange={e => setSettings({ ...settings, portalCopyright: e.target.value })}
                              className={IOS_INPUT_CLASS}
                            />
                          </div>

                          <div>
                            <label className="block text-xs font-semibold text-[#4E566E] mb-1.5">扫码界面背景图 URL</label>
                            <input
                              type="url"
                              value={settings.scanBackground || ''}
                              onChange={e => setSettings({ ...settings, scanBackground: e.target.value })}
                              placeholder="https://example.com/bg.jpg"
                              className={IOS_INPUT_CLASS}
                            />
                          </div>

                          <div>
                            <label className="block text-xs font-semibold text-[#4E566E] mb-1.5">签到序号前缀</label>
                            <input
                              type="text"
                              value={settings.signInPrefix || ''}
                              onChange={e => setSettings({ ...settings, signInPrefix: e.target.value })}
                              placeholder="如：S"
                              className={IOS_NUM_INPUT_CLASS}
                            />
                            <p className="text-[11px] text-[#737B94] mt-1 stat-number">示例：{settings.signInPrefix || 'S'}0001</p>
                          </div>

                          <div>
                            <label className="block text-xs font-semibold text-[#4E566E] mb-1.5">赠票序号前缀</label>
                            <input
                              type="text"
                              value={settings.ticketPrefix || ''}
                              onChange={e => setSettings({ ...settings, ticketPrefix: e.target.value })}
                              placeholder="如：Z"
                              className={IOS_NUM_INPUT_CLASS}
                            />
                            <p className="text-[11px] text-[#737B94] mt-1 stat-number">示例：{settings.ticketPrefix || 'Z'}0001</p>
                          </div>
                        </div>
                      </section>

                      {/* Rate Limits */}
                      <section className="nixtio-card rounded-[26px] p-5 sm:p-6 flex flex-col gap-4">
                        <div className="flex items-center justify-between pb-3.5 border-b border-[#EFF1F6]">
                          <div className="flex items-center gap-3">
                            <div className="w-9 h-9 rounded-2xl bg-[#F1F3F7] border border-[#E5E8F0] text-[#4B5568] flex items-center justify-center shrink-0">
                              <Gauge className="w-4 h-4" />
                            </div>
                            <div>
                              <h3 className="text-[15px] font-bold text-[#1A1F2C]">接口频率保护</h3>
                              <p className="text-xs text-[#7A8296] mt-0.5 stat-number">单位：次 / 分钟，保存后约 30 秒生效</p>
                            </div>
                          </div>
                        </div>

                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3.5">
                          {[
                            { label: '登录接口', key: 'rateLimitLogin' as const, min: 5, max: 100, fallback: 60 },
                            { label: '公开接口', key: 'rateLimitPublic' as const, min: 10, max: 500, fallback: 120 },
                            { label: '管理写入', key: 'rateLimitWrite' as const, min: 10, max: 200, fallback: 60 },
                            { label: '查询接口', key: 'rateLimitLookup' as const, min: 10, max: 200, fallback: 40 },
                          ].map((item) => (
                            <div key={item.key} className="flex flex-col gap-1.5">
                              <div className="flex items-center justify-between">
                                <label className="text-xs font-semibold text-[#4E566E]">{item.label}</label>
                                <span className="text-[11px] font-semibold text-[#4B5568] stat-number">
                                  {settings[item.key] || item.fallback}/分
                                </span>
                              </div>
                              <input
                                type="number"
                                min={item.min}
                                max={item.max}
                                value={settings[item.key] || item.fallback}
                                onChange={e => setSettings({ ...settings, [item.key]: parseInt(e.target.value) || item.fallback })}
                                className={IOS_NUM_INPUT_CLASS}
                              />
                            </div>
                          ))}
                        </div>
                      </section>
                    </div>

                    {/* Right Column (5/12): Security Switches + Timing & Export Controls */}
                    <section className="xl:col-span-5 nixtio-card rounded-[26px] p-5 sm:p-6 flex flex-col gap-5">
                      <div className="flex items-center gap-3 pb-3.5 border-b border-[#EFF1F6]">
                        <div className="w-9 h-9 rounded-2xl bg-[#F1F3F7] border border-[#E5E8F0] text-[#4B5568] flex items-center justify-center shrink-0">
                          <Shield className="w-4 h-4" />
                        </div>
                        <div>
                          <h3 className="text-[15px] font-bold text-[#1A1F2C]">安全与核销策略</h3>
                          <p className="text-xs text-[#7A8296] mt-0.5">动态二维码、防伪水印与入场核验规则</p>
                        </div>
                      </div>

                      <div className="divide-y divide-[#EEF1F8]">
                        <div className="py-3 first:pt-0 flex items-center justify-between gap-4">
                          <div className="min-w-0">
                            <h4 className="font-semibold text-[#11131D] text-sm">启用自定义 UID</h4>
                            <p className="text-xs text-[#737B94] mt-0.5">展商支持自定义业务识别码</p>
                          </div>
                          <GlassSwitch
                            label="启用自定义 UID"
                            checked={settings.enableCustomUid}
                            onChange={(checked) => setSettings({ ...settings, enableCustomUid: checked })}
                          />
                        </div>

                        <div className="py-3 flex items-center justify-between gap-4">
                          <div className="min-w-0">
                            <h4 className="font-semibold text-[#11131D] text-sm">赠票凭证防伪水印</h4>
                            <p className="text-xs text-[#737B94] mt-0.5">二维码卡片叠加防伪纹路辅助识别截屏</p>
                          </div>
                          <GlassSwitch
                            label="赠票凭证防伪水印"
                            checked={settings.ticketWatermark}
                            onChange={(checked) => setSettings({ ...settings, ticketWatermark: checked })}
                          />
                        </div>

                        <div className="py-3 flex items-center justify-between gap-4">
                          <div className="min-w-0">
                            <h4 className="font-semibold text-[#11131D] text-sm">允许重复签到 / 核销</h4>
                            <p className="text-xs text-[#737B94] mt-0.5">开启后同一人员可多次核销并记录时间</p>
                          </div>
                          <GlassSwitch
                            label="允许重复签到"
                            checked={settings.allowDuplicateCheckIn}
                            onChange={(checked) => setSettings({ ...settings, allowDuplicateCheckIn: checked })}
                          />
                        </div>

                        <div className="py-3 flex items-center justify-between gap-4">
                          <div className="min-w-0">
                            <h4 className="font-semibold text-[#11131D] text-sm">动态安全二维码轮换</h4>
                            <p className="text-xs text-[#737B94] mt-0.5">按设定间隔自动刷新加密凭证码</p>
                          </div>
                          <GlassSwitch
                            label="动态安全二维码轮换"
                            checked={settings.autoRefreshQrCode}
                            onChange={(checked) => setSettings({ ...settings, autoRefreshQrCode: checked })}
                          />
                        </div>

                        <div className="py-3 last:pb-0 flex items-center justify-between gap-4">
                          <div className="min-w-0">
                            <h4 className="font-semibold text-[#11131D] text-sm">开放公共自助报名接口</h4>
                            <p className="text-xs text-[#737B94] mt-0.5">允许外部报名页提交并即时出票</p>
                          </div>
                          <GlassSwitch
                            label="开放公共自助报名接口"
                            checked={settings.allowSelfRegistration}
                            onChange={(checked) => setSettings({ ...settings, allowSelfRegistration: checked })}
                          />
                        </div>
                      </div>

                      <div className="pt-4 border-t border-[#EEF1F8] grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div>
                          <label className="block text-xs font-semibold text-[#4E566E] mb-1.5">多次入场冷却 (分钟)</label>
                          <input
                            type="number"
                            min="1"
                            max="60"
                            value={settings.reentryCooldown || 5}
                            onChange={e => setSettings({ ...settings, reentryCooldown: parseInt(e.target.value) || 5 })}
                            className={IOS_NUM_INPUT_CLASS}
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-semibold text-[#4E566E] mb-1.5">二维码刷新间隔 (秒)</label>
                          <input
                            type="number"
                            min="10"
                            value={settings.qrCodeRefreshInterval}
                            onChange={e => setSettings({ ...settings, qrCodeRefreshInterval: parseInt(e.target.value) || 10 })}
                            className={IOS_NUM_INPUT_CLASS}
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-semibold text-[#4E566E] mb-1.5">赠票二维码页缓存时长 (分钟)</label>
                          <input
                            type="number"
                            min="5"
                            max="1440"
                            value={settings.guestTicketSessionMinutes || 60}
                            onChange={e => setSettings({ ...settings, guestTicketSessionMinutes: parseInt(e.target.value) || 60 })}
                            className={IOS_NUM_INPUT_CLASS}
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-semibold text-[#4E566E] mb-1.5">数据报表导出格式</label>
                          <div className="h-10.5 px-4 rounded-2xl bg-[#F4F6FB] border border-[#E2E7F4] text-[#4E566E] text-[13px] font-semibold flex items-center">
                            Standard CSV (.csv)
                          </div>
                          <p className="text-[11px] text-[#737B94] mt-1">导出数据固定为 CSV</p>
                        </div>
                      </div>
                    </section>
                  </div>
                </motion.div>
              )}

              {canConfigureSystem && (activeTab === 'exhibitor_portal' || activeTab === 'guest_portal') && (
                <motion.div
                  key={activeTab}
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -8 }}
                  className="relative flex flex-col gap-5 pb-4 lg:h-full"
                >
                  <SettingsPageHeader
                    icon={<Layout className="h-4.5 w-4.5" />}
                    title="外部入口页定制与实时预览"
                    description="左侧修改文案、视觉背景与访问路径，右侧实时同步预览落地效果"
                    actions={(
                      <>
                        {saved && (
                          <span className="text-emerald-600 font-semibold text-xs flex items-center gap-1.5 bg-emerald-50 border border-emerald-200/80 px-3.5 py-2 rounded-full">
                            <ShieldCheck className="w-3.5 h-3.5" />
                            更改已同步
                          </span>
                        )}
                        <button type="button" onClick={handleSave} className={settingsPrimaryButtonClass}>
                          <Save className="w-4 h-4" />
                          保存页面配置
                        </button>
                      </>
                    )}
                  />

                  <div className="flex flex-col lg:flex-row gap-6 items-start lg:h-full">
                    <div className="w-full lg:w-[440px] xl:w-[480px] shrink-0">
                      {activeTab === 'exhibitor_portal' && (
                        <section className="nixtio-card rounded-[26px] p-5 sm:p-6 flex flex-col gap-4">
                          <div className="flex items-center gap-3 pb-3.5 border-b border-[#EEF1F8]">
                            <div className="w-9 h-9 rounded-2xl bg-[#EEF4FF] text-[#2563EB] flex items-center justify-center shrink-0">
                              <Layout className="w-4 h-4" />
                            </div>
                            <div>
                              <h3 className="text-[15px] font-bold text-[#11131D]">展商通行证入口</h3>
                              <p className="text-xs text-[#737B94] mt-0.5">面向外部展商负责人与参会人员的自助登记页面</p>
                            </div>
                          </div>

                          <div>
                            <label className="block text-xs font-semibold text-[#4E566E] mb-1.5">主标题</label>
                            <input
                              type="text"
                              value={settings.portalCardTitle || ''}
                              onChange={e => setSettings({ ...settings, portalCardTitle: e.target.value })}
                              className={IOS_INPUT_CLASS}
                            />
                          </div>

                          <div>
                            <label className="block text-xs font-semibold text-[#4E566E] mb-1.5">副标题</label>
                            <input
                              type="text"
                              value={settings.portalCardSubtitle || ''}
                              onChange={e => setSettings({ ...settings, portalCardSubtitle: e.target.value })}
                              className={IOS_INPUT_CLASS}
                            />
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                            <div>
                              <label className="block text-xs font-semibold text-[#4E566E] mb-1.5">系统接入标识</label>
                              <input
                                type="text"
                                value={settings.portalSystemAccess || ''}
                                onChange={e => setSettings({ ...settings, portalSystemAccess: e.target.value })}
                                className={IOS_INPUT_CLASS}
                              />
                            </div>
                            <div>
                              <label className="block text-xs font-semibold text-[#4E566E] mb-1.5">PC 端页头标题</label>
                              <input
                                type="text"
                                value={settings.portalTitle || ''}
                                onChange={e => setSettings({ ...settings, portalTitle: e.target.value })}
                                className={IOS_INPUT_CLASS}
                              />
                            </div>
                          </div>

                          <div>
                            <label className="block text-xs font-semibold text-[#4E566E] mb-1.5">登记引导文案</label>
                            <input
                              type="text"
                              value={settings.portalSubtitle || ''}
                              onChange={e => setSettings({ ...settings, portalSubtitle: e.target.value })}
                              placeholder="请填写准确的参会人员信息，以便制证入场"
                              className={IOS_INPUT_CLASS}
                            />
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                            <div>
                              <div className="flex items-center justify-between mb-1.5">
                                <label className="text-xs font-semibold text-[#4E566E]">入口 Logo</label>
                                <label className="text-xs text-[#2563EB] font-semibold cursor-pointer hover:underline">
                                  上传图片
                                  <input type="file" accept="image/*" className="hidden" onChange={(event) => void handleSettingsImageUpload(event, 'portalLogo')} />
                                </label>
                              </div>
                              <input
                                type="text"
                                value={settings.portalLogo || ''}
                                onChange={e => setSettings({ ...settings, portalLogo: e.target.value })}
                                placeholder="留空则沿用系统 Logo"
                                className={IOS_INPUT_CLASS}
                              />
                            </div>
                            <div>
                              <div className="flex items-center justify-between mb-1.5">
                                <label className="text-xs font-semibold text-[#4E566E]">背景图片 URL</label>
                                <label className="text-xs text-[#2C3242] font-semibold cursor-pointer hover:underline">
                                  上传图片
                                  <input type="file" accept="image/*" className="hidden" onChange={(event) => void handleSettingsImageUpload(event, 'portalBackground')} />
                                </label>
                              </div>
                              <input
                                type="text"
                                value={settings.portalBackground || ''}
                                onChange={e => setSettings({ ...settings, portalBackground: e.target.value })}
                                placeholder="留空使用默认浅灰渐变"
                                className={IOS_INPUT_CLASS}
                              />
                            </div>
                          </div>

                          <div className="pt-3 border-t border-[#EEF1F8]">
                            <label className="block text-xs font-semibold text-[#4E566E] mb-2">访问路径 (URL Path)</label>
                            <div className="flex flex-col gap-2 sm:flex-row sm:gap-0">
                              <div
                                className="flex min-h-11 w-full items-center rounded-xl border border-[#DCE2F0] bg-[#F4F6FB] px-3 text-[11px] text-[#64748B] sm:w-auto sm:max-w-[180px] sm:shrink-0 sm:rounded-r-none sm:border-r-0"
                                title={settings.customDomain ? (settings.customDomain.startsWith('http') ? settings.customDomain : 'https://' + settings.customDomain) : window.location.origin}
                              >
                                <span className="truncate w-full block">
                                  {settings.customDomain ? (settings.customDomain.startsWith('http') ? settings.customDomain : 'https://' + settings.customDomain) : window.location.origin}
                                </span>
                              </div>
                              <input
                                type="text"
                                value={settings.portalPath || ''}
                                onChange={e => setSettings({ ...settings, portalPath: e.target.value.startsWith('/') ? e.target.value : `/${e.target.value}` })}
                                className="min-w-0 flex-1 min-h-11 bg-white border border-[#DCE2F0] text-[#11131D] px-3.5 py-2.5 rounded-xl sm:rounded-none focus:border-[#2C3242]/50 outline-none text-[13px] font-semibold"
                              />
                              <span className="flex min-h-11 shrink-0 items-center justify-center whitespace-nowrap rounded-xl border border-[#DCE2F0] bg-[#F4F6FB] px-3 text-xs font-semibold text-[#4E566E] sm:rounded-l-none sm:border-l-0">
                                /:id
                              </span>
                            </div>
                            <div className="mt-3">
                              <a
                                href={eventsData.length > 0 ? `${settings.portalPath}/${previewEventId}` : '#'}
                                target="_blank"
                                rel="noreferrer"
                                onClick={e => { if (!eventsData.length) { e.preventDefault(); toast.error('请先在活动管理中创建一个活动'); } }}
                                className="w-full inline-flex items-center justify-center gap-1.5 bg-[#F1F3F7] hover:bg-[#E5E8F0] text-[#1A1F2C] border border-[#E2E6EE] text-xs font-semibold py-2.5 rounded-full transition-colors"
                              >
                                <ExternalLink className="w-3.5 h-3.5 text-[#4B5568]" />
                                {eventsData.length > 0 ? '在新标签页中预览展商入口' : '暂无活动，请先创建活动'}
                              </a>
                            </div>
                          </div>
                        </section>
                      )}

                      {activeTab === 'guest_portal' && (
                        <section className="nixtio-card rounded-[26px] p-5 sm:p-6 flex flex-col gap-4">
                          <div className="flex items-center gap-3 pb-3.5 border-b border-[#EEF1F8]">
                            <div className="w-9 h-9 rounded-2xl bg-[#F1F3F7] border border-[#E5E8F0] text-[#4B5568] flex items-center justify-center shrink-0">
                              <Ticket className="w-4 h-4" />
                            </div>
                            <div>
                              <h3 className="text-[15px] font-bold text-[#11131D]">VIP 赠票邀请入口</h3>
                              <p className="text-xs text-[#737B94] mt-0.5">面向特邀嘉宾与 VIP 观众的专属票证查询入口</p>
                            </div>
                          </div>

                          <div>
                            <label className="block text-xs font-semibold text-[#4E566E] mb-1.5">主标题</label>
                            <input
                              type="text"
                              value={settings.guestPortalTitle || ''}
                              onChange={e => setSettings({ ...settings, guestPortalTitle: e.target.value })}
                              className={IOS_INPUT_CLASS}
                            />
                          </div>

                          <div>
                            <label className="block text-xs font-semibold text-[#4E566E] mb-1.5">副标题</label>
                            <input
                              type="text"
                              value={settings.guestPortalSubtitle || ''}
                              onChange={e => setSettings({ ...settings, guestPortalSubtitle: e.target.value })}
                              className={IOS_INPUT_CLASS}
                            />
                          </div>

                          <div>
                            <label className="block text-xs font-semibold text-[#4E566E] mb-1.5">系统接入标识</label>
                            <input
                              type="text"
                              value={settings.guestPortalSystemAccess || ''}
                              onChange={e => setSettings({ ...settings, guestPortalSystemAccess: e.target.value })}
                              className={IOS_INPUT_CLASS}
                            />
                          </div>

                          <div>
                            <div className="flex items-center justify-between mb-1.5">
                              <label className="text-xs font-semibold text-[#4E566E]">专属邀请背景图片</label>
                              <label className="text-xs text-[#2C3242] font-semibold cursor-pointer hover:underline">
                                上传图片
                                <input type="file" accept="image/*" className="hidden" onChange={(event) => void handleSettingsImageUpload(event, 'guestPortalBackground')} />
                              </label>
                            </div>
                            <input
                              type="text"
                              value={settings.guestPortalBackground || ''}
                              onChange={e => setSettings({ ...settings, guestPortalBackground: e.target.value })}
                              placeholder="图片 URL（留空使用默认质感底图）"
                              className={IOS_INPUT_CLASS}
                            />
                          </div>

                          <div className="pt-3 border-t border-[#EEF1F8]">
                            <label className="block text-xs font-semibold text-[#4E566E] mb-2">访问路径 (URL Path)</label>
                            <div className="flex flex-col gap-2 sm:flex-row sm:gap-0">
                              <div
                                className="flex min-h-11 w-full items-center rounded-xl border border-[#DCE2F0] bg-[#F4F6FB] px-3 text-[11px] text-[#64748B] sm:w-auto sm:max-w-[180px] sm:shrink-0 sm:rounded-r-none sm:border-r-0"
                                title={settings.customDomain ? (settings.customDomain.startsWith('http') ? settings.customDomain : 'https://' + settings.customDomain) : window.location.origin}
                              >
                                <span className="truncate w-full block">
                                  {settings.customDomain ? (settings.customDomain.startsWith('http') ? settings.customDomain : 'https://' + settings.customDomain) : window.location.origin}
                                </span>
                              </div>
                              <input
                                type="text"
                                value={settings.guestPortalPath || ''}
                                onChange={e => setSettings({ ...settings, guestPortalPath: e.target.value.startsWith('/') ? e.target.value : `/${e.target.value}` })}
                                className="min-w-0 flex-1 min-h-11 bg-white border border-[#DCE2F0] text-[#11131D] px-3.5 py-2.5 rounded-xl sm:rounded-none focus:border-[#2C3242]/50 outline-none text-[13px] font-semibold"
                              />
                              <span className="flex min-h-11 shrink-0 items-center justify-center whitespace-nowrap rounded-xl border border-[#DCE2F0] bg-[#F4F6FB] px-3 text-xs font-semibold text-[#4E566E] sm:rounded-l-none sm:border-l-0">
                                /:id
                              </span>
                            </div>
                            <div className="mt-3">
                              <a
                                href={eventsData.length > 0 ? `${settings.guestPortalPath}/${previewEventId}` : '#'}
                                target="_blank"
                                rel="noreferrer"
                                onClick={e => { if (!eventsData.length) { e.preventDefault(); toast.error('请先在活动管理中创建一个活动'); } }}
                                className="w-full inline-flex items-center justify-center gap-1.5 bg-[#F1F3F7] hover:bg-[#E5E8F0] text-[#1A1F2C] border border-[#E2E6EE] text-xs font-semibold py-2.5 rounded-full transition-colors"
                              >
                                <ExternalLink className="w-3.5 h-3.5 text-[#4B5568]" />
                                {eventsData.length > 0 ? '在新标签页中预览赠票入口' : '暂无活动，请先创建活动'}
                              </a>
                            </div>
                          </div>
                        </section>
                      )}
                    </div>

                    {/* Sandboxed Live Preview Frame */}
                    <div className="relative hidden h-[calc(100dvh-12rem)] min-h-[560px] max-h-[720px] min-w-0 flex-1 flex-col overflow-hidden rounded-[28px] border border-[#DCE2F0] bg-[#F5F7FD] shadow-[0_18px_40px_-24px_rgba(17,19,29,0.22)] lg:sticky lg:top-6 lg:flex">
                      <div className="h-12 shrink-0 bg-white/90 flex items-center px-4 gap-3 border-b border-[#E6E9F5] relative z-10">
                        <div className="flex gap-1.5 shrink-0">
                          <div className="w-2.5 h-2.5 rounded-full bg-rose-400/90" />
                          <div className="w-2.5 h-2.5 rounded-full bg-amber-400/90" />
                          <div className="w-2.5 h-2.5 rounded-full bg-emerald-400/90" />
                        </div>
                        <div className="bg-[#F4F6FB] rounded-full px-3.5 py-1 text-[11px] text-[#4E566E] flex-1 flex items-center border border-[#E6E9F5] max-w-[420px]">
                          <span className="select-none mr-0.5 text-[#9AA3BC]">https://</span>
                          <span className="line-clamp-1 break-all font-semibold">
                            {settings.customDomain || window.location.host}{activeTab === 'exhibitor_portal' ? `${settings.portalPath}/${previewEventId}` : `${settings.guestPortalPath}/${previewEventId}`}
                          </span>
                        </div>
                      </div>
                      <div className="flex-1 w-full relative overflow-hidden bg-white">
                        <iframe
                          src={previewSrc}
                          className="absolute top-0 left-0 w-[125%] h-[125%] border-0 bg-white scale-[0.8] origin-top-left"
                          title="页面同源预览"
                          sandbox="allow-scripts allow-same-origin allow-forms"
                        />
                      </div>
                    </div>
                  </div>
                </motion.div>
              )}

              {activeTab === 'system' && !canConfigureSystem && (
                <motion.div key="deny_system" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }}>
                  <PermissionDeniedCard moduleLabel="系统基础配置" />
                </motion.div>
              )}

              {(activeTab === 'exhibitor_portal' || activeTab === 'guest_portal') && !canConfigureSystem && (
                <motion.div key="deny_portal" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }}>
                  <PermissionDeniedCard moduleLabel={activeTab === 'exhibitor_portal' ? '展商通行证配置' : '活动赠票通配置'} />
                </motion.div>
              )}

              {activeTab === 'identity_verification' && (
                <motion.div key="identity_verification" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }}>
                  {canControlIdentityVerification ? <IdentityVerificationSettings /> : <PermissionDeniedCard moduleLabel="身份核验" />}
                </motion.div>
              )}

              {activeTab === 'tonggao_access' && (
                <motion.div key="tonggao_access" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }}>
                  {canControlTonggaoAccess ? <TonggaoAccessSettings /> : <PermissionDeniedCard moduleLabel="门禁管理" />}
                </motion.div>
              )}

              {activeTab === 'users' && (
                canManageUsers ? (
                <motion.div key="users" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} className="w-full flex flex-col gap-5 pb-4">
                  <SettingsPageHeader
                    icon={<Users className="h-4.5 w-4.5" />}
                    title="成员与角色 (RBAC)"
                    description="精细化分配后台管理员与现场核销员权限，保障活动与人员数据边界"
                    actions={(
                      <button type="button" onClick={() => openUserModal()} className={settingsPrimaryButtonClass}>
                        <Plus className="w-4 h-4" />
                        添加组织成员
                      </button>
                    )}
                  />

                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
                    {[
                      { title: '超级管理员', desc: '全部页面、全局配置、成员管理与接口审计', icon: Lock },
                      { title: '招商 / 项目', desc: '数据面板、活动管理、登记管理与签到管理', icon: CalendarDays },
                      { title: '票务管理', desc: '数据面板与 VIP 赠票核发、链接分发管理', icon: Ticket },
                      { title: '现场核销员', desc: '专注扫码核销入场与现场通道状态统计', icon: ScanLine },
                    ].map((roleCard) => (
                      <div key={roleCard.title} className="nixtio-card rounded-[24px] p-4 flex flex-col gap-2">
                        <div className="flex items-center gap-2.5">
                          <div className="w-8 h-8 rounded-xl bg-[#F1F3F7] border border-[#E5E8F0] text-[#4B5568] flex items-center justify-center">
                            <roleCard.icon className="w-4 h-4" />
                          </div>
                          <span className="font-bold text-[#1A1F2C] text-sm">{roleCard.title}</span>
                        </div>
                        <p className="text-xs text-[#7A8296] leading-relaxed">{roleCard.desc}</p>
                      </div>
                    ))}
                  </div>

                  <div className="nixtio-card rounded-[26px] overflow-hidden">
                    <div className="bg-[#F7F8FB] px-6 py-3.5 border-b border-[#EFF1F6] hidden lg:grid lg:grid-cols-12 gap-4 items-center text-xs font-semibold text-[#64748B]">
                      <div className="lg:col-span-4">成员信息</div>
                      <div className="lg:col-span-3">联系方式</div>
                      <div className="lg:col-span-2 text-center">状态</div>
                      <div className="lg:col-span-2 text-center">权限角色</div>
                      <div className="lg:col-span-1 text-right">操作</div>
                    </div>
                    <div className="divide-y divide-[#EFF1F6]">
                      {users.map(user => (
                        <div key={user.id} className="p-4 lg:px-6 lg:py-4 flex flex-col gap-3 lg:grid lg:grid-cols-12 lg:gap-4 lg:items-center hover:bg-[#F7F8FB] transition-colors">
                          <div className="lg:col-span-4 flex items-center justify-between lg:justify-start gap-3">
                            <div className="flex items-center gap-3">
                              <div className="w-10 h-10 rounded-full bg-[#EFF1F6] border border-[#E2E6EE] flex items-center justify-center text-[#3F485C] font-bold text-sm overflow-hidden shrink-0">
                                {user.avatar ? (
                                  <img src={user.avatar} alt="" className="w-full h-full object-cover" />
                                ) : (
                                  (user.name || '?').charAt(0)
                                )}
                              </div>
                              <div className="flex flex-col">
                                <span className="font-bold text-[#1A1F2C] text-sm">{user.name}</span>
                                <span className="text-[#7A8296] text-xs stat-number lg:hidden">{user.phone}</span>
                              </div>
                            </div>
                            <div className="flex items-center gap-1.5 lg:hidden">
                              <span className={`w-2 h-2 rounded-full ${user.status === 'active' ? 'bg-[#2C3242]' : 'bg-slate-300'}`} />
                              <span className="text-xs font-semibold text-[#4E566E]">{user.status === 'active' ? '活跃' : '停用'}</span>
                            </div>
                          </div>

                          <div className="lg:col-span-3 hidden lg:flex flex-col">
                            <span className="text-[#3F485C] text-xs font-semibold stat-number">{user.phone}</span>
                            <span className="text-[#8A92A6] text-[11px] mt-0.5 truncate">{user.email}</span>
                          </div>

                          <div className="lg:col-span-2 hidden lg:flex items-center justify-center gap-2">
                            <span className={`w-2 h-2 rounded-full ${user.status === 'active' ? 'bg-[#2C3242]' : 'bg-slate-300'}`} />
                            <span className="text-xs font-semibold text-[#4E566E]">{user.status === 'active' ? '活跃' : '停用'}</span>
                          </div>

                          <div className="lg:col-span-2 flex justify-between items-center lg:justify-center">
                            <span className="text-[11px] font-semibold px-3 py-1 rounded-full border bg-[#F1F3F7] text-[#3F485C] border-[#E2E6EE]">
                              {user.roleLabel}
                            </span>

                            <div className="flex lg:hidden items-center gap-2">
                              <button type="button" aria-label={`编辑${user.name}`} onClick={() => openUserModal(user)} className="px-3 py-1.5 rounded-full border border-[#DCE0E9] bg-white text-xs font-semibold text-[#2C3242] cursor-pointer"><span>编辑</span></button>
                              {user.role !== 'super_admin' && (
                                <button type="button" aria-label={`删除${user.name}`} onClick={() => deleteUser(user)} className="px-3 py-1.5 rounded-full border border-rose-200 bg-rose-50 text-xs font-semibold text-rose-600 cursor-pointer"><span>删除</span></button>
                              )}
                            </div>
                          </div>

                          <div className="lg:col-span-1 hidden lg:flex items-center justify-end gap-1">
                            <button type="button" aria-label={`编辑${user.name}`} title={`编辑${user.name}`} onClick={() => openUserModal(user)} className="w-8.5 h-8.5 rounded-full flex items-center justify-center text-[#64748B] hover:bg-[#EFF1F6] hover:text-[#1A1F2C] transition-colors cursor-pointer">
                              <Edit2 className="w-3.5 h-3.5" />
                            </button>
                            {user.role !== 'super_admin' ? (
                              <button type="button" aria-label={`删除${user.name}`} title={`删除${user.name}`} onClick={() => deleteUser(user)} className="w-8.5 h-8.5 rounded-full flex items-center justify-center text-[#64748B] hover:bg-rose-50 hover:text-rose-600 transition-colors cursor-pointer">
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            ) : (
                              <div className="w-8.5 h-8.5" />
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                </motion.div>
                ) : (
                  <motion.div key="deny_users" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }}>
                    <PermissionDeniedCard moduleLabel="成员与角色" />
                  </motion.div>
                )
              )}

              {activeTab === 'api_monitor' && (
                <motion.div key="api_monitor" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} className="lg:h-full">
                  {canMonitor ? <ApiMonitor /> : <PermissionDeniedCard moduleLabel="API 监控" />}
                </motion.div>
              )}

              {activeTab === 'audit_log' && (
                <motion.div key="audit_log" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} className="lg:h-full">
                  {canMonitor ? <AuditLog /> : <PermissionDeniedCard moduleLabel="操作日志" />}
                </motion.div>
              )}

              {activeTab === 'api_status' && (
                <motion.div key="api_status" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} className="lg:h-full">
                  {canMonitor ? <ApiStatus /> : <PermissionDeniedCard moduleLabel="接口运行状态" />}
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </div>
      </div>

      {/* Frosted iOS 18 User Modal */}
      {canManageUsers && showUserModal && (
        <div className="fixed inset-0 z-[130] flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-[#11131D]/25 backdrop-blur-[4px]" onClick={closeUserModal} />
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 10 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            className="relative liquid-glass-popover rounded-[28px] w-full max-w-lg overflow-hidden flex flex-col"
          >
            <div className="px-6 py-4 border-b border-[#E6E9F5] flex items-center justify-between">
              <h3 className="font-bold text-[#11131D] text-base">{editingUser ? '编辑成员' : '新增组织成员'}</h3>
              <button type="button" onClick={closeUserModal} className="w-8 h-8 rounded-full bg-[#F2F4FB] text-[#59607A] flex items-center justify-center cursor-pointer">✕</button>
            </div>

            <div className="p-6 space-y-4 overflow-y-auto max-h-[65vh]">
              <div>
                <label className="block text-xs font-semibold text-[#4E566E] mb-1.5">姓名</label>
                <input type="text" defaultValue={editingUser?.name || ''} className={IOS_INPUT_CLASS} id="user_name" placeholder="真实姓名" />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#4E566E] mb-1.5">头像照片 (可选)</label>
                <div className="flex items-center gap-3.5">
                  <div className="w-12 h-12 rounded-full bg-[#F4F6FB] border border-[#DCE2F0] flex items-center justify-center overflow-hidden shrink-0">
                    {userAvatarDraft ? (
                      <img src={userAvatarDraft} alt="avatar" className="w-full h-full object-cover" />
                    ) : (
                      <Users className="w-5 h-5 text-[#9AA3BC]" />
                    )}
                  </div>
                  <label className="cursor-pointer px-4 py-2 bg-white border border-[#DCE2F0] text-[#11131D] text-xs font-semibold rounded-full hover:bg-[#F5F8FF] transition-colors">
                    上传头像
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      id="user_avatar_input"
                      onChange={async (event) => {
                        const file = event.target.files?.[0];
                        event.target.value = '';
                        if (!file) return;
                        try {
                          setUserAvatarDraft(await prepareImageUpload(file));
                        } catch (error) {
                          toast.error(error instanceof Error ? error.message : '头像处理失败，请更换图片后重试');
                        }
                      }}
                    />
                  </label>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-[#4E566E] mb-1.5">手机号码</label>
                  <input type="tel" defaultValue={editingUser?.phone || ''} className={IOS_NUM_INPUT_CLASS} id="user_phone" placeholder="11 位手机号" />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#4E566E] mb-1.5">登录密码</label>
                  <input type="password" defaultValue={editingUser?.password || ''} className={IOS_INPUT_CLASS} id="user_password" placeholder={editingUser ? '留空不修改' : '初始密码'} />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#4E566E] mb-1.5">工作邮箱</label>
                <input type="email" defaultValue={editingUser?.email || ''} className={IOS_INPUT_CLASS} id="user_email" placeholder="example@company.com" />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#4E566E] mb-1.5">系统角色</label>
                <select
                  defaultValue={roleSelectionForUser(editingUser)}
                  className={IOS_INPUT_CLASS}
                  id="user_role"
                  onChange={(e) => {
                    const perms = ROLE_PERMISSION_PRESETS[e.target.value];
                    if (perms) {
                      document.querySelectorAll<HTMLInputElement>('[id^="perm_"]').forEach(cb => {
                        cb.checked = perms.includes(cb.value);
                      });
                    }
                  }}
                >
                  <option value="super_admin">超级管理员 (全部权限)</option>
                  <option value="event_admin">招商/项目 (活动+登记+签到)</option>
                  <option value="ticket_admin">票务管理 (赠票管理)</option>
                  <option value="scanner">核销员 (仅扫码)</option>
                  <option value="__custom__">自定义权限...</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#4E566E] mb-2">
                  权限配置 <span className="font-normal text-[#8D95AD]">（选择角色自动填充，可细粒度调整）</span>
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {[
                    { val: 'dashboard', label: '数据面板', desc: '首页实时总览' },
                    { val: 'events', label: '活动与登记', desc: '管理活动与展商发证' },
                    { val: 'sign_in', label: '签到管理', desc: '查看和管理签到记录' },
                    { val: 'tickets', label: '赠票管理', desc: '添加/删除/核销赠票' },
                    { val: 'scan', label: '扫码核销', desc: '摄像头扫码验证入场' },
                    { val: 'export', label: '数据导出', desc: '导出参会人员报表' },
                    { val: 'settings', label: '系统设置', desc: '全局参数与门户定制' },
                    { val: 'users', label: '成员管理', desc: '管理系统账号与角色' },
                    { val: 'api_monitor', label: '运行监控', desc: '日志与 API 状态监控' },
                  ].map(p => (
                    <label key={p.val} className="flex items-center gap-2.5 bg-[#F7F9FE] p-3 rounded-2xl border border-[#E8EDF7] cursor-pointer hover:bg-white transition-colors">
                      <input
                        type="checkbox"
                        id={`perm_${p.val}`}
                        defaultChecked={defaultPermissionsForUser(editingUser).includes(p.val)}
                        className="accent-[#2563EB] w-4 h-4 rounded cursor-pointer"
                        value={p.val}
                        onChange={() => {
                          const roleSelect = document.getElementById('user_role') as HTMLSelectElement;
                          if (roleSelect) roleSelect.value = '__custom__';
                        }}
                      />
                      <div>
                        <span className="text-xs font-semibold text-[#11131D] block">{p.label}</span>
                        <span className="text-[11px] text-[#737B94] block">{p.desc}</span>
                      </div>
                    </label>
                  ))}
                </div>
              </div>
            </div>

            <div className="px-6 py-4 border-t border-[#E6E9F5] flex justify-end gap-2.5">
              <button type="button" onClick={closeUserModal} className="px-5 py-2 rounded-full bg-[#F2F4FB] text-[#4E566E] text-xs font-semibold cursor-pointer">取消</button>
              <button
                type="button"
                onClick={async () => {
                  const newUsers = [...users];
                  const nameStr = (document.getElementById('user_name') as HTMLInputElement).value;
                  const phoneStr = (document.getElementById('user_phone') as HTMLInputElement).value;
                  const emailStr = (document.getElementById('user_email') as HTMLInputElement).value;
                  const pwdStr = (document.getElementById('user_password') as HTMLInputElement).value;
                  const roleStr = (document.getElementById('user_role') as HTMLInputElement).value;
                  const checkedPermissions: string[] = [];
                  let updatedCurrentUser: any = null;
                  document.querySelectorAll<HTMLInputElement>('[id^="perm_"]:checked').forEach(cb => checkedPermissions.push(cb.value));
                  const perms = permissionsForRoleSelection(roleStr, checkedPermissions);
                  if (!hasPagePermission(perms)) {
                    toast.error('请至少选择一个可进入的功能页面权限');
                    return;
                  }
                  const actualRole = resolveRoleFromPermissions(roleStr, perms);
                  const roleLabel = roleLabelFor(actualRole, roleStr);
                  if (editingUser) {
                    const index = newUsers.findIndex(u => u.id === editingUser.id);
                    if (index >= 0) {
                      const updatedUser = { ...newUsers[index], name: nameStr, phone: phoneStr, email: emailStr, role: actualRole, roleLabel, password: pwdStr || undefined, permissions: perms, avatar: userAvatarDraft || newUsers[index].avatar || '' };
                      newUsers[index] = updatedUser;
                      if (String(updatedUser.id) === localStorage.getItem('userId')) updatedCurrentUser = updatedUser;
                    }
                  } else {
                    if (!pwdStr) { toast.error('请设置登录密码'); return; }
                    newUsers.push({
                      id: Date.now(), name: nameStr, phone: phoneStr, email: emailStr, role: actualRole, status: 'active', roleLabel, password: pwdStr, permissions: perms, avatar: userAvatarDraft,
                    });
                  }
                  const persisted = await persistUsers(newUsers);
                  if (!persisted) return;
                  if (updatedCurrentUser) syncCurrentUserProfile(updatedCurrentUser);
                  closeUserModal();
                  toast.success('成员已保存');
                }}
                className="px-6 py-2 rounded-full bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-semibold shadow-[0_8px_18px_-8px_rgba(37,99,235,0.55)] cursor-pointer"
              >
                确认保存
              </button>
            </div>
          </motion.div>
        </div>
      )}
    </motion.div>
  );
}
