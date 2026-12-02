import React, { useEffect, useMemo, useState } from 'react';
import {
  Ban,
  CheckCircle2,
  ChevronRight,
  Clock,
  Copy,
  Edit2,
  ExternalLink,
  Eye,
  EyeOff,
  FileSpreadsheet,
  KeyRound,
  Link2,
  Lock,
  MoreHorizontal,
  Plus,
  QrCode,
  RefreshCw,
  Search,
  ShieldCheck,
  SlidersHorizontal,
  Trash2,
  UserPlus,
  X,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { QRCodeSVG } from 'qrcode.react';
import toast from 'react-hot-toast';
import {
  COUNTRY_CODES,
  eventsData,
  generateHashId,
  ID_LABELS,
  ID_REGEX,
  signeesData,
  systemSettings,
  type Exhibitor,
  type ExhibitorLinkMode,
  type IDType,
  type Signee,
} from '../store';
import { recordDelete, scheduleSave, sendAudit } from '../api';
import { CountryCodeSelect } from '../components/CountryCodeSelect';
import DigitScroll from '../components/DigitScroll';
import ExhibitorImportModal from '../components/ExhibitorImportModal';
import { confirmAction } from '../components/GlobalConfirm';
import LiquidProgressBar from '../components/LiquidProgressBar';
import { useActiveEventId } from '../utils/activeEvent';
import {
  buildBoothDirectory,
  getAttendeeBadgeStage,
} from '../utils/eventDirectory';
import {
  allocateNextBadgeNumber,
  BADGE_CATEGORY_OPTIONS,
  buildExhibitorInviteMessage,
  buildExhibitorRegistrationUrl,
  canUpdateExhibitorQuota,
  formatDeadlineDisplay,
  generateUniqueBusinessPassword,
  getExhibitorPassword,
  maskSensitiveValue,
  resolveEffectiveLinkMode,
  resolveRegistrationStage,
  validatePhoneWithCode,
} from '../utils/exhibitorRegistration';
import { triggerHaptic } from '../utils/haptics';
import { cn } from '../utils/cn';

type StatusFilter = 'all' | 'unclaimed' | 'claimed';

const IOS_SPRING = { type: 'spring' as const, stiffness: 460, damping: 32, mass: 0.85 };

function formatClaimRecord(signee: Signee) {
  if (signee.status !== 'signed_in') return '未领取';
  if (signee.badgeClaimedAt) {
    const dt = new Date(signee.badgeClaimedAt);
    if (!Number.isNaN(dt.getTime())) {
      const mm = String(dt.getMonth() + 1).padStart(2, '0');
      const dd = String(dt.getDate()).padStart(2, '0');
      const hh = String(dt.getHours()).padStart(2, '0');
      const mi = String(dt.getMinutes()).padStart(2, '0');
      const op = signee.badgeClaimedBy || systemSettings.adminName || '管理员';
      return `${mm}-${dd} ${hh}:${mi} · ${op.slice(0, 4)}`;
    }
  }
  const op = systemSettings.adminName || '管理员';
  return `已领证 · ${op.slice(0, 4)}`;
}

export default function RegistrationManagement() {
  const [activeEventId] = useActiveEventId();
  const [, setVersion] = useState(0);

  // Left booth directory state
  const [boothSearch, setBoothSearch] = useState('');
  const [onlyUnfinished, setOnlyUnfinished] = useState(false);
  const [selectedExhibitorId, setSelectedExhibitorId] = useState<string>('');

  // Right attendee table state
  const [statusTab, setStatusTab] = useState<StatusFilter>('all');
  const [selectedSigneeIds, setSelectedSigneeIds] = useState<string[]>([]);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [openRowMenuId, setOpenRowMenuId] = useState<string | null>(null);
  const [openExhibitorMenu, setOpenExhibitorMenu] = useState(false);

  // Sensitive data reveal (per exhibitor, defaults masked)
  const [revealedExhibitorIds, setRevealedExhibitorIds] = useState<Record<string, boolean>>({});

  // Modals
  const [credentialModalSignee, setCredentialModalSignee] = useState<Signee | null>(null);
  const [qrModalExhibitor, setQrModalExhibitor] = useState<Exhibitor | null>(null);
  const [showExhibitorModal, setShowExhibitorModal] = useState(false);
  const [editingExhibitorId, setEditingExhibitorId] = useState<string | null>(null);
  const [showImportModal, setShowImportModal] = useState(false);
  const [showAddAttendeeModal, setShowAddAttendeeModal] = useState(false);
  const [quotaModalExhibitor, setQuotaModalExhibitor] = useState<Exhibitor | null>(null);
  const [quotaInput, setQuotaInput] = useState('10');

  // 9-field New/Edit exhibitor form
  const [exhBooth, setExhBooth] = useState('');
  const [exhName, setExhName] = useState('');
  const [exhContact, setExhContact] = useState('');
  const [exhIdType, setExhIdType] = useState<IDType>('idcard');
  const [exhIdNumber, setExhIdNumber] = useState('');
  const [exhPhoneCode, setExhPhoneCode] = useState('+86');
  const [exhPhone, setExhPhone] = useState('');
  const [exhMaxAttendees, setExhMaxAttendees] = useState('10');
  const [exhBadgeCategory, setExhBadgeCategory] = useState('展商证');
  const [exhLinkMode, setExhLinkMode] = useState<ExhibitorLinkMode | 'inherit'>('inherit');

  // New attendee form
  const [attName, setAttName] = useState('');
  const [attIdType, setAttIdType] = useState<IDType>('idcard');
  const [attIdNumber, setAttIdNumber] = useState('');
  const [attPhoneCode, setAttPhoneCode] = useState('+86');
  const [attPhone, setAttPhone] = useState('');
  const [attRole, setAttRole] = useState('展位工作人员');

  useEffect(() => {
    const sync = () => setVersion(v => v + 1);
    window.addEventListener('data-synced', sync);
    window.addEventListener('storage', sync);
    return () => {
      window.removeEventListener('data-synced', sync);
      window.removeEventListener('storage', sync);
    };
  }, []);

  const activeEvent = useMemo(
    () => eventsData.find(ev => ev.id === activeEventId) || eventsData[0] || null,
    [activeEventId, eventsData.length],
  );

  const stageInfo = useMemo(
    () => (activeEvent ? resolveRegistrationStage(activeEvent) : null),
    [activeEvent, activeEvent?.registrationOpenAt, activeEvent?.registrationDeadline, activeEvent?.avatarOpenAt, activeEvent?.badgeOpenAt],
  );

  const boothDirectory = useMemo(() => {
    if (!activeEvent) return [];
    return buildBoothDirectory(activeEvent.exhibitors, signeesData, activeEvent.id);
  }, [activeEvent, activeEvent?.exhibitors.length, signeesData.length]);

  const filteredBooths = useMemo(() => {
    const q = boothSearch.trim().toLowerCase();
    return boothDirectory.filter((item) => {
      if (onlyUnfinished && item.unclaimedCount === 0 && item.registeredCount > 0) {
        return false;
      }
      if (!q) return true;
      return (
        item.boothLabel.toLowerCase().includes(q)
        || item.exhibitor.name.toLowerCase().includes(q)
        || (item.exhibitor.contactName || '').toLowerCase().includes(q)
      );
    });
  }, [boothDirectory, boothSearch, onlyUnfinished]);

  useEffect(() => {
    if (!filteredBooths.length) {
      setSelectedExhibitorId('');
      return;
    }
    if (!filteredBooths.some(b => b.exhibitor.id === selectedExhibitorId)) {
      setSelectedExhibitorId(filteredBooths[0].exhibitor.id);
    }
    setSelectedSigneeIds([]);
    setPage(1);
    setOpenExhibitorMenu(false);
  }, [activeEvent?.id, filteredBooths.length]);

  const selectedBooth = useMemo(
    () => filteredBooths.find(b => b.exhibitor.id === selectedExhibitorId) || filteredBooths[0] || null,
    [filteredBooths, selectedExhibitorId],
  );

  const visibleAttendees = useMemo(() => {
    if (!selectedBooth) return [];
    return selectedBooth.attendees.filter((person) => {
      if (statusTab === 'claimed') return person.status === 'signed_in';
      if (statusTab === 'unclaimed') return person.status !== 'signed_in';
      return true;
    });
  }, [selectedBooth, statusTab]);

  const totalPages = Math.max(1, Math.ceil(visibleAttendees.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const paginatedAttendees = useMemo(() => {
    const start = (safePage - 1) * pageSize;
    return visibleAttendees.slice(start, start + pageSize);
  }, [visibleAttendees, safePage, pageSize]);

  const allOnPageSelected = paginatedAttendees.length > 0
    && paginatedAttendees.every(p => selectedSigneeIds.includes(p.id));

  const getOrigin = () => {
    if (systemSettings.customDomain) {
      return systemSettings.customDomain.startsWith('http')
        ? systemSettings.customDomain
        : `https://${systemSettings.customDomain}`;
    }
    return window.location.origin;
  };

  const getExhibitorUrl = (exh: Exhibitor) => {
    if (!activeEvent) return '';
    return buildExhibitorRegistrationUrl(getOrigin(), systemSettings.portalPath || '/portal', activeEvent, exh);
  };

  const copyText = async (text: string, successMsg: string) => {
    try {
      await navigator.clipboard.writeText(text);
      triggerHaptic('selection');
      toast.success(successMsg);
    } catch {
      toast.success(successMsg);
    }
  };

  const toggleRevealSensitive = (exh: Exhibitor) => {
    const next = !revealedExhibitorIds[exh.id];
    setRevealedExhibitorIds((prev) => ({ ...prev, [exh.id]: next }));
    if (next) {
      sendAudit('查看敏感信息', `查看了展商「${exh.boothNumber || ''} ${exh.name}」的联系人证件与商务密码`);
    }
  };

  const toggleSelectAllOnPage = () => {
    if (allOnPageSelected) {
      setSelectedSigneeIds(prev => prev.filter(id => !paginatedAttendees.some(p => p.id === id)));
    } else {
      const merged = new Set([...selectedSigneeIds, ...paginatedAttendees.map(p => p.id)]);
      setSelectedSigneeIds(Array.from(merged));
    }
  };

  const toggleSelectOne = (id: string) => {
    setSelectedSigneeIds(prev => (prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]));
  };

  const handleToggleClaim = (person: Signee) => {
    const nextStatus = person.status === 'signed_in' ? 'pending' : 'signed_in';
    person.status = nextStatus;
    if (nextStatus === 'signed_in') {
      person.badgeClaimedAt = new Date().toISOString();
      person.badgeClaimedBy = systemSettings.adminName || '管理员';
    } else {
      person.badgeClaimedAt = undefined;
      person.badgeClaimedBy = undefined;
    }
    scheduleSave();
    sendAudit(
      nextStatus === 'signed_in' ? '确认发证' : '撤销发证',
      `${person.name} (${person.badgeNumber || person.id})`,
    );
    triggerHaptic('success');
    toast.success(nextStatus === 'signed_in' ? `已为 ${person.name} 确认发放实体证件` : `已撤销 ${person.name} 的领证状态`);
    setOpenRowMenuId(null);
    setVersion(v => v + 1);
  };

  const handleBatchClaim = () => {
    if (!selectedSigneeIds.length) return;
    let changed = 0;
    const nowIso = new Date().toISOString();
    const operator = systemSettings.adminName || '管理员';
    for (const id of selectedSigneeIds) {
      const target = signeesData.find(s => s.id === id);
      if (target && target.status !== 'signed_in') {
        target.status = 'signed_in';
        target.badgeClaimedAt = nowIso;
        target.badgeClaimedBy = operator;
        changed++;
      }
    }
    if (changed > 0) {
      scheduleSave();
      sendAudit('批量发证', `为 ${changed} 名展商人员标记已领证`);
      triggerHaptic('success');
      toast.success(`已为 ${changed} 名人员确认发放实体证件`);
    } else {
      toast('所选人员均已领证');
    }
    setSelectedSigneeIds([]);
    setVersion(v => v + 1);
  };

  const handleDeleteAttendee = async (person: Signee) => {
    setOpenRowMenuId(null);
    if (person.isPrimaryContact) {
      toast.error('主要联系人记录不可直接删除，请在「编辑展商档案」中维护');
      return;
    }
    const ok = await confirmAction(`确定要作废并移除人员「${person.name} (${person.badgeNumber || ''})」吗？作废编号将永久保留，不会重复分配。`);
    if (!ok) return;
    const idx = signeesData.findIndex(s => s.id === person.id);
    if (idx !== -1) {
      signeesData.splice(idx, 1);
      if (selectedBooth && person.badgeNumber) {
        const revoked = new Set(selectedBooth.exhibitor.revokedBadgeNumbers || []);
        revoked.add(person.badgeNumber);
        selectedBooth.exhibitor.revokedBadgeNumbers = Array.from(revoked);
      }
      recordDelete('signees', person.id);
      scheduleSave();
      sendAudit('作废登记人员', `移除了 ${person.name}，保留作废编号 ${person.badgeNumber || '—'}`);
      toast.success('人员已作废，原证件编号已永久保留');
      setVersion(v => v + 1);
    }
  };

  const openNewExhibitorModal = () => {
    setEditingExhibitorId(null);
    const nextBooth = `A${String((activeEvent?.exhibitors.length || 0) + 1).padStart(2, '0')}`;
    setExhBooth(nextBooth);
    setExhName('');
    setExhContact('');
    setExhIdType('idcard');
    setExhIdNumber('');
    setExhPhoneCode('+86');
    setExhPhone('');
    setExhMaxAttendees('10');
    setExhBadgeCategory('展商证');
    setExhLinkMode('inherit');
    setShowExhibitorModal(true);
  };

  const openEditExhibitorModal = (exh: Exhibitor) => {
    setEditingExhibitorId(exh.id);
    setExhBooth(exh.boothNumber || '');
    setExhName(exh.name || '');
    setExhContact(exh.contactName || '');
    setExhIdType(exh.idType || 'idcard');
    setExhIdNumber(exh.idNumber || '');
    setExhPhoneCode(exh.phoneCode || '+86');
    setExhPhone(exh.phone || '');
    setExhMaxAttendees(String(exh.maxAttendees || 10));
    setExhBadgeCategory(exh.badgeCategory || '展商证');
    setExhLinkMode(exh.linkMode || 'inherit');
    setOpenExhibitorMenu(false);
    setShowExhibitorModal(true);
  };

  const handleSaveExhibitor = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeEvent) return;
    const boothNumber = exhBooth.trim().toUpperCase();
    const name = exhName.trim();
    const contactName = exhContact.trim();
    const idNumber = exhIdNumber.trim().toUpperCase();
    const phone = exhPhone.replace(/\s+/g, '').trim();
    const quota = Math.floor(Number(exhMaxAttendees));

    if (!boothNumber || !name || !contactName || !idNumber || !phone) {
      toast.error('请完整填写展位、展商与主要联系人资料');
      return;
    }
    if (!ID_REGEX[exhIdType].test(idNumber)) {
      toast.error(`主要联系人${ID_LABELS[exhIdType]}格式不正确`);
      return;
    }
    if (!validatePhoneWithCode(exhPhoneCode, phone)) {
      toast.error('主要联系人联系电话格式与区号不匹配');
      return;
    }

    if (editingExhibitorId) {
      const target = activeEvent.exhibitors.find((item) => item.id === editingExhibitorId);
      if (!target) return;
      const activeCount = signeesData.filter(s => s.eventId === activeEvent.id && s.exhibitorId === target.id).length;
      const quotaCheck = canUpdateExhibitorQuota(quota, activeCount);
      if (!quotaCheck.ok) {
        toast.error(quotaCheck.reason || '登记名额无效');
        return;
      }
      target.boothNumber = boothNumber;
      target.name = name;
      target.contactName = contactName;
      target.idType = exhIdType;
      target.idNumber = idNumber;
      target.phoneCode = exhPhoneCode;
      target.phone = phone;
      target.maxAttendees = quota;
      target.badgeCategory = exhBadgeCategory;
      target.linkMode = exhLinkMode;

      // Sync primary contact signee record
      const primarySignee = signeesData.find(s => s.eventId === activeEvent.id && s.exhibitorId === target.id && s.isPrimaryContact);
      if (primarySignee) {
        primarySignee.name = contactName;
        primarySignee.idType = exhIdType;
        primarySignee.idNumber = idNumber;
        primarySignee.phoneCode = exhPhoneCode;
        primarySignee.phone = phone;
      }

      scheduleSave();
      sendAudit('编辑展商档案', `更新了展商 ${boothNumber} · ${name}`);
      triggerHaptic('success');
      toast.success('展商档案已更新');
      setShowExhibitorModal(false);
      setVersion(v => v + 1);
      return;
    }

    // Create new exhibitor with unique businessPassword and auto primary contact (-01)
    if (!Number.isInteger(quota) || quota < 1) {
      toast.error('证件登记名额必须至少为 1 人（含主要联系人）');
      return;
    }
    const existingPasswords = eventsData.flatMap((ev) => ev.exhibitors.map((item) => getExhibitorPassword(item)));
    const uniquePassword = generateUniqueBusinessPassword(existingPasswords);

    const created: Exhibitor = {
      id: generateHashId('exh'),
      createdAt: new Date().toISOString(),
      boothNumber,
      name,
      type: exhBadgeCategory,
      badgeCategory: exhBadgeCategory,
      linkMode: exhLinkMode,
      contactName,
      idType: exhIdType,
      idNumber,
      phoneCode: exhPhoneCode,
      phone,
      businessPassword: uniquePassword,
      passwordVersion: 1,
      disabled: false,
      revokedBadgeNumbers: [],
      hasSubmitted: true,
      maxAttendees: quota,
    };

    const primaryBadgeCode = allocateNextBadgeNumber(boothNumber, [], [], { isPrimaryContact: true });
    const primarySignee: Signee = {
      id: generateHashId('sig'),
      eventId: activeEvent.id,
      exhibitorId: created.id,
      badgeNumber: primaryBadgeCode,
      isPrimaryContact: true,
      name: contactName,
      phoneCode: exhPhoneCode,
      phone,
      idType: exhIdType,
      idNumber,
      role: '主要联系人',
      status: 'pending',
    };

    activeEvent.exhibitors.push(created);
    signeesData.push(primarySignee);
    scheduleSave();
    sendAudit('新建展商档案', `${boothNumber} · ${name}，名额 ${quota} 人，主联系人编号 ${primaryBadgeCode}`);

    setSelectedExhibitorId(created.id);
    setShowExhibitorModal(false);
    setQrModalExhibitor(created);
    triggerHaptic('success');
    toast.success(`展商「${name}」已创建，主要联系人已自动编入 ${primaryBadgeCode}`);
    setVersion(v => v + 1);
  };

  const handleResetPassword = async (exh: Exhibitor) => {
    setOpenExhibitorMenu(false);
    const ok = await confirmAction(`确定要重置「${exh.boothNumber} ${exh.name}」的商务密码吗？重置后旧密码及展商已登录会话将立即失效。`);
    if (!ok) return;
    const existingPasswords = eventsData.flatMap((ev) => ev.exhibitors.map((item) => getExhibitorPassword(item)));
    const nextPassword = generateUniqueBusinessPassword(existingPasswords);
    exh.businessPassword = nextPassword;
    exh.password = undefined;
    exh.passwordVersion = (exh.passwordVersion || 1) + 1;
    scheduleSave();
    sendAudit('重置商务密码', `重置了 ${exh.boothNumber} ${exh.name} 的商务密码（会话版本 v${exh.passwordVersion}）`);
    triggerHaptic('success');
    toast.success(`商务密码已重置为 ${nextPassword}，旧会话已失效`);
    setVersion(v => v + 1);
  };

  const handleToggleDisableExhibitor = async (exh: Exhibitor) => {
    setOpenExhibitorMenu(false);
    const nextDisabled = !exh.disabled;
    const ok = await confirmAction(
      nextDisabled
        ? `确定要停用「${exh.boothNumber} ${exh.name}」的登记入口吗？停用后该展商无法登录，已登录会话也将立即失效。`
        : `确定要重新启用「${exh.boothNumber} ${exh.name}」的登记入口吗？`,
    );
    if (!ok) return;
    exh.disabled = nextDisabled;
    scheduleSave();
    sendAudit(nextDisabled ? '停用展商入口' : '启用展商入口', `${exh.boothNumber} · ${exh.name}`);
    triggerHaptic('medium');
    toast.success(nextDisabled ? '已停用该展商登记入口' : '已恢复该展商登记入口');
    setVersion(v => v + 1);
  };

  const handleSaveQuota = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeEvent || !quotaModalExhibitor) return;
    const nextQuota = Math.floor(Number(quotaInput));
    const activeCount = signeesData.filter(s => s.eventId === activeEvent.id && s.exhibitorId === quotaModalExhibitor.id).length;
    const check = canUpdateExhibitorQuota(nextQuota, activeCount);
    if (!check.ok) {
      toast.error(check.reason || '名额设置无效');
      return;
    }
    quotaModalExhibitor.maxAttendees = nextQuota;
    scheduleSave();
    sendAudit('调整登记名额', `将 ${quotaModalExhibitor.boothNumber} ${quotaModalExhibitor.name} 名额调整为 ${nextQuota} 人`);
    triggerHaptic('success');
    toast.success(`登记名额已调整为 ${nextQuota} 人`);
    setQuotaModalExhibitor(null);
    setVersion(v => v + 1);
  };

  const handleCreateAttendee = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeEvent || !selectedBooth) return;
    const remaining = Math.max(0, selectedBooth.quota - selectedBooth.registeredCount);
    if (remaining <= 0) {
      toast.error(`已达到 ${selectedBooth.quota} 人名额上限，请先调高名额`);
      return;
    }
    const name = attName.trim();
    const idNumber = attIdNumber.trim().toUpperCase();
    const phone = attPhone.replace(/\s+/g, '').trim();

    if (!name || !idNumber || !phone) {
      toast.error('请完整填写姓名、证件号码与联系电话');
      return;
    }
    if (!ID_REGEX[attIdType].test(idNumber)) {
      toast.error(`${ID_LABELS[attIdType]}格式不正确`);
      return;
    }
    if (!validatePhoneWithCode(attPhoneCode, phone)) {
      toast.error('联系电话格式与区号不匹配');
      return;
    }

    const badgeCode = allocateNextBadgeNumber(
      selectedBooth.boothLabel,
      selectedBooth.attendees.map((s) => s.badgeNumber),
      selectedBooth.exhibitor.revokedBadgeNumbers || [],
    );

    const created: Signee = {
      id: generateHashId('sig'),
      eventId: activeEvent.id,
      exhibitorId: selectedBooth.exhibitor.id,
      badgeNumber: badgeCode,
      isPrimaryContact: false,
      name,
      phoneCode: attPhoneCode,
      phone,
      idType: attIdType,
      idNumber,
      role: attRole.trim() || '展位工作人员',
      status: 'pending',
    };
    signeesData.push(created);
    selectedBooth.exhibitor.hasSubmitted = true;
    scheduleSave();
    sendAudit('登记人员', `${selectedBooth.exhibitor.name} · ${name} (${badgeCode})`);
    setShowAddAttendeeModal(false);
    setAttName('');
    setAttIdType('idcard');
    setAttIdNumber('');
    setAttPhoneCode('+86');
    setAttPhone('');
    setAttRole('展位工作人员');
    triggerHaptic('success');
    toast.success(`已为 ${selectedBooth.exhibitor.name} 登记人员「${name} (${badgeCode})」`);
    setVersion(v => v + 1);
  };

  const rangeStart = visibleAttendees.length === 0 ? 0 : (safePage - 1) * pageSize + 1;
  const rangeEnd = Math.min(safePage * pageSize, visibleAttendees.length);

  const selectedAvatarDoneCount = selectedBooth
    ? selectedBooth.attendees.filter((a) => Boolean(a.photo)).length
    : 0;
  const selectedRemaining = selectedBooth
    ? Math.max(0, selectedBooth.quota - selectedBooth.registeredCount)
    : 0;
  const selectedSensitiveRevealed = selectedBooth ? Boolean(revealedExhibitorIds[selectedBooth.exhibitor.id]) : false;
  const selectedUrl = selectedBooth ? getExhibitorUrl(selectedBooth.exhibitor) : '';
  const selectedLinkMode = activeEvent && selectedBooth
    ? resolveEffectiveLinkMode(activeEvent, selectedBooth.exhibitor)
    : 'independent';

  return (
    <div className="flex flex-col lg:flex-row gap-4 flex-1 min-h-0 pb-4">
      {/* Left Panel: 展位登记目录 */}
      <aside className="w-full lg:w-[340px] xl:w-[360px] shrink-0 nixtio-card rounded-[26px] flex flex-col overflow-hidden min-h-[380px] lg:min-h-0">
        <div className="px-5 pt-4 pb-3 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <h2 className="text-[15.5px] font-bold text-[#11131D] tracking-tight truncate">展位登记目录</h2>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <span className="text-xs font-medium text-[#737B94] stat-number mr-1">
              {filteredBooths.length} / {boothDirectory.length} 家
            </span>
            <button
              type="button"
              title="批量导入展商"
              aria-label="批量导入展商"
              onClick={() => setShowImportModal(true)}
              className="w-8 h-8 rounded-full liquid-glass-chip text-[#4B5568] hover:text-[#11131D] flex items-center justify-center cursor-pointer"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              title="新建展商档案"
              aria-label="新建展商档案"
              onClick={openNewExhibitorModal}
              className="w-8 h-8 rounded-full nixtio-pill-dark text-white flex items-center justify-center transition-colors cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Search Input + '仅未领完' Toggle Pill */}
        <div className="px-4 pb-3.5 flex items-center gap-2 border-b border-white/70">
          <div className="relative flex-1 min-w-0">
            <Search className="w-3.5 h-3.5 text-[#8D95AD] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none z-10" />
            <input
              type="text"
              value={boothSearch}
              onChange={(e) => setBoothSearch(e.target.value)}
              placeholder="搜索摊位、展商或联系人..."
              className="w-full h-9 pl-8.5 pr-3 rounded-full liquid-glass-field text-xs text-[#11131D] placeholder:text-[#9AA3BC] outline-none"
            />
          </div>
          <button
            type="button"
            onClick={() => setOnlyUnfinished(!onlyUnfinished)}
            className={cn(
              'h-9 px-3 rounded-full text-xs font-semibold transition-all cursor-pointer shrink-0',
              onlyUnfinished
                ? 'nixtio-pill-dark text-white'
                : 'liquid-glass-chip text-[#525B72] hover:text-[#11131D]',
            )}
          >
            仅未领完
          </button>
        </div>

        {/* Scrollable Booth List with Dual Liquid Glass Progress Bars */}
        <div className="flex-1 overflow-y-auto p-3 flex flex-col gap-2.5">
          {filteredBooths.length === 0 ? (
            <div className="py-14 px-5 text-center flex flex-col items-center gap-2">
              <p className="text-xs font-semibold text-[#4E566E]">当前活动暂无匹配展商</p>
              <button
                type="button"
                onClick={openNewExhibitorModal}
                className="mt-1 px-4 py-1.5 rounded-full nixtio-pill-dark text-white text-xs font-semibold cursor-pointer"
              >
                + 新建展商档案
              </button>
            </div>
          ) : (
            filteredBooths.map((item) => {
              const isSelected = selectedBooth?.exhibitor.id === item.exhibitor.id;
              const avatarCount = item.attendees.filter((a) => Boolean(a.photo)).length;

              return (
                <button
                  key={item.exhibitor.id}
                  type="button"
                  onClick={() => {
                    setSelectedExhibitorId(item.exhibitor.id);
                    setSelectedSigneeIds([]);
                    setPage(1);
                    setOpenExhibitorMenu(false);
                    triggerHaptic('selection');
                  }}
                  className={cn(
                    'w-full px-3.5 py-3 text-left transition-all cursor-pointer flex flex-col gap-2.5 liquid-subcard',
                    isSelected
                      ? 'ring-1 ring-[#1F2430]/20 shadow-[0_14px_30px_-14px_rgba(48,62,126,0.28)]'
                      : 'opacity-92 hover:opacity-100',
                  )}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className={cn(
                          'px-2.5 py-0.5 rounded-full text-xs font-bold stat-number shrink-0',
                          isSelected
                            ? 'nixtio-pill-dark text-white'
                            : 'liquid-glass-chip text-[#373D54]',
                        )}
                      >
                        {item.boothLabel}
                      </span>
                      <span className="text-[13.5px] font-semibold text-[#11131D] truncate">
                        {item.exhibitor.name}
                      </span>
                      {item.exhibitor.disabled && (
                        <span className="px-1.5 py-0.5 rounded-full bg-rose-500/10 border border-rose-400/30 text-rose-600 text-[10px] font-semibold shrink-0">
                          已停用
                        </span>
                      )}
                    </div>
                    <ChevronRight
                      className={cn(
                        'w-4 h-4 shrink-0 transition-transform',
                        isSelected ? 'text-[#1A1F2C] translate-x-0.5' : 'text-[#A0A8BE]',
                      )}
                    />
                  </div>

                  {/* Dual Liquid Glass Gradient Progress Bars with Smooth Digit Scroll */}
                  <div className="flex flex-col gap-2">
                    <LiquidProgressBar
                      label="登记进度"
                      current={item.registeredCount}
                      total={item.quota}
                      kind="registration"
                      compact
                    />
                    <LiquidProgressBar
                      label="头像进度"
                      current={avatarCount}
                      total={item.registeredCount}
                      kind="avatar"
                      compact
                    />
                  </div>

                  <div className="flex items-center justify-between text-[11px] pt-1 border-t border-white/65 stat-number">
                    <span className="text-[#6E7790] inline-flex items-center gap-1">
                      名额 <DigitScroll value={item.quota} className="font-semibold text-[#2C3242]" />
                    </span>
                    <span className="font-semibold text-[#4E566E] inline-flex items-center gap-1">
                      已领 <DigitScroll value={item.claimedCount} className="text-[#1A1F2C]" />
                      <span className="text-[#A0A8BE]">/</span>
                      未领 <DigitScroll value={item.unclaimedCount} />
                    </span>
                  </div>
                </button>
              );
            })
          )}
        </div>
      </aside>

      {/* Right Panel: Selected Exhibitor Progress, Link Distribution & Roster Table */}
      <section className="flex-1 min-w-0 nixtio-card rounded-[26px] flex flex-col overflow-hidden min-h-[460px] lg:min-h-0">
        {selectedBooth && activeEvent ? (
          <>
            {/* Exhibitor Header + Distribution Toolbar */}
            <div className="px-5 py-4 border-b border-white/70 flex flex-col gap-3 bg-white/25">
              {/* Row 1: Identity & Actions */}
              <div className="flex flex-wrap items-center justify-between gap-2.5">
                <div className="flex flex-wrap items-center gap-2 min-w-0">
                  <span className="px-3 py-1 rounded-full nixtio-pill-dark text-white text-xs font-bold stat-number shrink-0">
                    {selectedBooth.boothLabel}
                  </span>
                  <h2 className="text-[16px] font-bold text-[#11131D] truncate">
                    {selectedBooth.exhibitor.name}
                  </h2>
                  <span className="px-2.5 py-0.5 rounded-full liquid-glass-chip text-[11px] font-semibold text-[#4B5568]">
                    {selectedBooth.exhibitor.badgeCategory || selectedBooth.exhibitor.type || '展商证'}
                  </span>
                  <span className="px-2.5 py-0.5 rounded-full liquid-glass-chip text-[11px] font-semibold text-[#4B5568]">
                    {selectedLinkMode === 'independent' ? '独立链接' : '统一链接'}
                  </span>
                  {stageInfo && (
                    <span className="px-2.5 py-0.5 rounded-full liquid-glass-chip text-[11px] font-semibold text-[#2C3242]">
                      {stageInfo.label}
                    </span>
                  )}
                  {selectedBooth.exhibitor.disabled && (
                    <span className="px-2.5 py-0.5 rounded-full bg-rose-500/10 border border-rose-400/30 text-[11px] font-semibold text-rose-600">
                      入口已停用
                    </span>
                  )}
                </div>

                {/* Primary & Distribution Buttons */}
                <div className="flex items-center gap-1.5 flex-wrap">
                  <button
                    type="button"
                    onClick={() => copyText(selectedUrl, '已复制完整展商登记链接')}
                    className="h-8.5 px-3 rounded-full liquid-glass-chip text-xs font-semibold text-[#2C3242] inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Link2 className="w-3.5 h-3.5 text-[#4B5568]" />
                    <span>复制链接</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => copyText(buildExhibitorInviteMessage(activeEvent, selectedBooth.exhibitor, selectedUrl), '已复制完整登记邀请信息')}
                    className="h-8.5 px-3 rounded-full liquid-glass-chip text-xs font-semibold text-[#2C3242] inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Copy className="w-3.5 h-3.5 text-[#4B5568]" />
                    <span>邀请信息</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setQrModalExhibitor(selectedBooth.exhibitor)}
                    className="h-8.5 px-3 rounded-full liquid-glass-chip text-xs font-semibold text-[#2C3242] inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <QrCode className="w-3.5 h-3.5 text-[#4B5568]" />
                    <span>二维码</span>
                  </button>
                  <a
                    href={selectedUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="h-8.5 px-3 rounded-full liquid-glass-chip text-xs font-semibold text-[#2C3242] inline-flex items-center gap-1.5"
                  >
                    <ExternalLink className="w-3.5 h-3.5 text-[#4B5568]" />
                    <span className="hidden xl:inline">登记页</span>
                  </a>
                  <button
                    type="button"
                    onClick={() => setShowAddAttendeeModal(true)}
                    disabled={selectedRemaining <= 0}
                    className="h-8.5 px-3.5 rounded-full nixtio-pill-dark text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
                  >
                    <UserPlus className="w-3.5 h-3.5" />
                    <span>登记人员</span>
                  </button>

                  {/* Overflow '...' Exhibitor Actions */}
                  <div className="relative">
                    <button
                      type="button"
                      aria-label="更多展商操作"
                      onClick={() => setOpenExhibitorMenu((v) => !v)}
                      className="w-8.5 h-8.5 rounded-full liquid-glass-chip text-[#4B5568] hover:text-[#11131D] flex items-center justify-center cursor-pointer"
                    >
                      <MoreHorizontal className="w-4 h-4" />
                    </button>
                    <AnimatePresence>
                      {openExhibitorMenu && (
                        <>
                          <div className="fixed inset-0 z-[80]" onClick={() => setOpenExhibitorMenu(false)} />
                          <motion.div
                            initial={{ opacity: 0, y: -6, scale: 0.96 }}
                            animate={{ opacity: 1, y: 0, scale: 1 }}
                            exit={{ opacity: 0, y: -6, scale: 0.96 }}
                            transition={IOS_SPRING}
                            className="absolute right-0 top-full mt-1.5 w-48 liquid-glass-popover rounded-[20px] p-1.5 z-[110] flex flex-col gap-0.5 text-left"
                          >
                            <button
                              type="button"
                              onClick={() => {
                                setOpenExhibitorMenu(false);
                                copyText(getExhibitorPassword(selectedBooth.exhibitor), '已复制商务密码');
                              }}
                              className="w-full flex items-center gap-2 px-3 py-2 rounded-xl text-xs font-semibold text-[#11131D] hover:bg-white/70 cursor-pointer"
                            >
                              <KeyRound className="w-3.5 h-3.5 text-[#4B5568]" />
                              <span>复制商务密码</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setOpenExhibitorMenu(false);
                                setQuotaInput(String(selectedBooth.quota));
                                setQuotaModalExhibitor(selectedBooth.exhibitor);
                              }}
                              className="w-full flex items-center gap-2 px-3 py-2 rounded-xl text-xs font-semibold text-[#11131D] hover:bg-white/70 cursor-pointer"
                            >
                              <SlidersHorizontal className="w-3.5 h-3.5 text-[#4B5568]" />
                              <span>调整登记名额</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => openEditExhibitorModal(selectedBooth.exhibitor)}
                              className="w-full flex items-center gap-2 px-3 py-2 rounded-xl text-xs font-semibold text-[#11131D] hover:bg-white/70 cursor-pointer"
                            >
                              <Edit2 className="w-3.5 h-3.5 text-[#4B5568]" />
                              <span>编辑展商档案</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleResetPassword(selectedBooth.exhibitor)}
                              className="w-full flex items-center gap-2 px-3 py-2 rounded-xl text-xs font-semibold text-[#11131D] hover:bg-white/70 cursor-pointer"
                            >
                              <RefreshCw className="w-3.5 h-3.5 text-[#4B5568]" />
                              <span>重置商务密码</span>
                            </button>
                            <div className="h-px bg-white/70 my-0.5" />
                            <button
                              type="button"
                              onClick={() => void handleToggleDisableExhibitor(selectedBooth.exhibitor)}
                              className="w-full flex items-center gap-2 px-3 py-2 rounded-xl text-xs font-semibold text-rose-600 hover:bg-rose-50/70 cursor-pointer"
                            >
                              <Ban className="w-3.5 h-3.5" />
                              <span>{selectedBooth.exhibitor.disabled ? '恢复登记入口' : '停用登记入口'}</span>
                            </button>
                          </motion.div>
                        </>
                      )}
                    </AnimatePresence>
                  </div>
                </div>
              </div>

              {/* Row 2: Masked Credentials & Dual Liquid Glass Progress Summary */}
              <div className="flex flex-wrap items-center justify-between gap-3 pt-2.5 border-t border-white/65 text-xs">
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[#4E566E]">
                  <span>
                    主联系人：<strong className="text-[#11131D]">{selectedBooth.exhibitor.contactName || '未填'}</strong>
                  </span>
                  <span className="stat-number">
                    电话：{selectedBooth.exhibitor.phoneCode || '+86'}{' '}
                    {selectedSensitiveRevealed
                      ? (selectedBooth.exhibitor.phone || '—')
                      : maskSensitiveValue(selectedBooth.exhibitor.phone, 'phone')}
                  </span>
                  <span className="stat-number">
                    商务密码：<strong className="text-[#11131D]">
                      {selectedSensitiveRevealed
                        ? (getExhibitorPassword(selectedBooth.exhibitor) || '未生成')
                        : maskSensitiveValue(getExhibitorPassword(selectedBooth.exhibitor), 'password')}
                    </strong>
                  </span>
                  <button
                    type="button"
                    onClick={() => toggleRevealSensitive(selectedBooth.exhibitor)}
                    className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full liquid-glass-chip text-[#3F485C] font-semibold cursor-pointer"
                  >
                    {selectedSensitiveRevealed ? <EyeOff className="w-3 h-3" /> : <Eye className="w-3 h-3" />}
                    <span>{selectedSensitiveRevealed ? '隐藏明文' : '查看明文'}</span>
                  </button>
                </div>

                {/* Status Filter Segmented Control */}
                <div role="tablist" aria-label="领证状态筛选" className="p-0.5 rounded-full liquid-glass-track flex items-center gap-0.5">
                  {[
                    { key: 'all' as const, label: '全部' },
                    { key: 'unclaimed' as const, label: '未领取' },
                    { key: 'claimed' as const, label: '已领取' },
                  ].map((tab) => {
                    const active = statusTab === tab.key;
                    return (
                      <button
                        key={tab.key}
                        type="button"
                        role="tab"
                        aria-selected={active}
                        onClick={() => {
                          setStatusTab(tab.key);
                          setPage(1);
                        }}
                        className={cn(
                          'px-3 py-1 rounded-full text-[11.5px] transition-all cursor-pointer',
                          active
                            ? 'bg-white/95 text-[#11131D] font-semibold shadow-xs'
                            : 'text-[#64748B] hover:text-[#11131D] font-medium',
                        )}
                      >
                        {tab.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Row 3: Compact Dual Progress Bars inside Transparent Liquid Subcards */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div className="liquid-subcard px-3.5 py-2.5">
                  <LiquidProgressBar
                    label="登记进度"
                    current={selectedBooth.registeredCount}
                    total={selectedBooth.quota}
                    kind="registration"
                  />
                </div>
                <div className="liquid-subcard px-3.5 py-2.5">
                  <LiquidProgressBar
                    label="头像进度"
                    current={selectedAvatarDoneCount}
                    total={selectedBooth.registeredCount}
                    kind="avatar"
                  />
                </div>
              </div>
            </div>

            {/* Optional Batch Selection Strip */}
            {selectedSigneeIds.length > 0 && (
              <div className="px-5 py-2.5 bg-white/45 backdrop-blur-md border-b border-white/75 flex items-center justify-between gap-2 text-xs">
                <span className="font-semibold text-[#1A1F2C] stat-number">
                  已勾选 <DigitScroll value={selectedSigneeIds.length} /> 名登记人员
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleBatchClaim}
                    className="px-3.5 py-1 rounded-full nixtio-pill-dark text-white font-semibold cursor-pointer"
                  >
                    批量确认发证
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedSigneeIds([])}
                    className="px-3 py-1 rounded-full liquid-glass-chip text-[#59607A] font-semibold cursor-pointer"
                  >
                    取消
                  </button>
                </div>
              </div>
            )}

            {/* Attendee & Credential Table */}
            <div className="flex-1 overflow-auto">
              <table className="w-full text-left border-collapse min-w-[640px]">
                <thead className="sticky top-0 z-10 bg-white/95 backdrop-blur-md border-b border-[#EEF1F8]">
                  <tr className="text-[12.5px] font-semibold text-[#64748B]">
                    <th className="w-12 pl-5 py-3">
                      <input
                        type="checkbox"
                        aria-label="全选本页人员"
                        checked={allOnPageSelected}
                        onChange={toggleSelectAllOnPage}
                        className="w-4 h-4 rounded border-[#CBD5E1] accent-[#1F2430] cursor-pointer"
                      />
                    </th>
                    <th className="py-3 pr-4">人员与证件编号</th>
                    <th className="py-3 pr-4">联系方式</th>
                    <th className="py-3 pr-4">状态</th>
                    <th className="py-3 pr-4">领取记录</th>
                    <th className="py-3 pr-6 text-right">操作</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EEF1F8]">
                  {paginatedAttendees.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-16 px-6 text-center">
                        <p className="text-sm font-semibold text-[#4E566E]">当前筛选下暂无登记人员</p>
                      </td>
                    </tr>
                  ) : (
                    paginatedAttendees.map((person, idx) => {
                      const stage = getAttendeeBadgeStage(person);
                      const subCode = person.badgeNumber || `${selectedBooth.boothLabel}-${String((safePage - 1) * pageSize + idx + 1).padStart(2, '0')}`;
                      const checked = selectedSigneeIds.includes(person.id);

                      return (
                        <tr
                          key={person.id}
                          className={cn(
                            'transition-colors',
                            checked ? 'bg-white/60' : 'hover:bg-white/45',
                          )}
                        >
                          <td className="pl-5 py-3.5 align-middle">
                            <input
                              type="checkbox"
                              aria-label={`选择 ${person.name}`}
                              checked={checked}
                              onChange={() => toggleSelectOne(person.id)}
                              className="w-4 h-4 rounded border-[#CBD5E1] accent-[#1F2430] cursor-pointer"
                            />
                          </td>

                          <td className="py-3.5 pr-4 align-middle">
                            <div className="flex items-center gap-3">
                              {person.photo ? (
                                <img
                                  src={person.photo}
                                  alt={person.name}
                                  referrerPolicy="no-referrer"
                                  className="w-10 h-10 rounded-full object-cover border border-white shadow-xs shrink-0"
                                />
                              ) : (
                                <div className="w-10 h-10 rounded-full liquid-icon-tile text-[#64748B] flex items-center justify-center text-[11px] font-semibold shrink-0">
                                  待拍
                                </div>
                              )}
                              <div className="min-w-0">
                                <div className="flex items-center gap-1.5">
                                  <p className="text-[14px] font-semibold text-[#11131D] leading-snug truncate">
                                    {person.name}
                                  </p>
                                  {person.isPrimaryContact && (
                                    <span className="px-1.5 py-0.5 rounded-full liquid-glass-chip text-[#3F485C] text-[10px] font-semibold shrink-0">
                                      主联系人
                                    </span>
                                  )}
                                </div>
                                <p className="text-xs font-semibold text-[#4B5568] stat-number mt-0.5">
                                  {subCode} · {person.role}
                                </p>
                              </div>
                            </div>
                          </td>

                          <td className="py-3.5 pr-4 align-middle text-xs text-[#59607A] stat-number">
                            <div>
                              {person.phoneCode || '+86'}{' '}
                              {selectedSensitiveRevealed ? person.phone : maskSensitiveValue(person.phone, 'phone')}
                            </div>
                            <div className="text-[11px] text-[#8D95AD] mt-0.5">
                              {ID_LABELS[person.idType || 'idcard']} ·{' '}
                              {selectedSensitiveRevealed ? (person.idNumber || '—') : maskSensitiveValue(person.idNumber, 'id')}
                            </div>
                          </td>

                          <td className="py-3.5 pr-4 align-middle">
                            {stage === 'claimed' && (
                              <span className="inline-flex items-center gap-1.5 text-[12.5px] font-semibold text-[#1A1F2C]">
                                <CheckCircle2 className="w-4 h-4 shrink-0 text-[#2C3242]" />
                                <span>实体证件已领取</span>
                              </span>
                            )}
                            {stage === 'electronic_ready' && (
                              <span className="inline-flex items-center gap-1.5 text-[12.5px] font-medium text-[#4B5568]">
                                <ShieldCheck className="w-4 h-4 shrink-0 text-[#525E75]" />
                                <span>电子凭证已生成</span>
                              </span>
                            )}
                            {stage === 'awaiting_photo' && (
                              <span className="inline-flex items-center gap-1.5 text-[12.5px] font-medium text-[#7A8296]">
                                <Clock className="w-4 h-4 shrink-0 text-[#8D95AD]" />
                                <span>等待头像补充</span>
                              </span>
                            )}
                          </td>

                          <td className="py-3.5 pr-4 align-middle">
                            <span
                              className={cn(
                                'text-[12.5px] date-number',
                                person.status === 'signed_in' ? 'text-[#4E566E]' : 'text-[#9AA3BC]',
                              )}
                            >
                              {formatClaimRecord(person)}
                            </span>
                          </td>

                          <td className="py-3.5 pr-5 align-middle text-right">
                            <div className="inline-flex items-center justify-end gap-2">
                              <button
                                type="button"
                                onClick={() => setCredentialModalSignee(person)}
                                className="px-3.5 py-1.5 rounded-full bg-white hover:bg-[#F1F3F7] border border-[#DCE2EE] text-xs font-semibold text-[#11131D] shadow-xs transition-all cursor-pointer"
                              >
                                凭证
                              </button>

                              <div className="relative">
                                <button
                                  type="button"
                                  aria-label={`更多操作：${person.name}`}
                                  onClick={() => setOpenRowMenuId(openRowMenuId === person.id ? null : person.id)}
                                  className="w-8 h-8 rounded-full flex items-center justify-center text-[#64748B] hover:text-[#11131D] hover:bg-[#EEF1F6] transition-colors cursor-pointer"
                                >
                                  <MoreHorizontal className="w-4 h-4" />
                                </button>

                                <AnimatePresence>
                                  {openRowMenuId === person.id && (
                                    <>
                                      <div className="fixed inset-0 z-[80]" onClick={() => setOpenRowMenuId(null)} />
                                      <motion.div
                                        initial={{ opacity: 0, y: -6, scale: 0.96 }}
                                        animate={{ opacity: 1, y: 0, scale: 1 }}
                                        exit={{ opacity: 0, y: -6, scale: 0.96 }}
                                        transition={IOS_SPRING}
                                        className="absolute right-0 top-full mt-1 w-44 liquid-glass-popover rounded-[18px] p-1.5 z-[110] flex flex-col gap-0.5 text-left"
                                      >
                                        <button
                                          type="button"
                                          onClick={() => handleToggleClaim(person)}
                                          className="w-full flex items-center gap-2 px-3 py-2 rounded-xl text-xs font-semibold text-[#11131D] hover:bg-[#F1F3F7] transition-colors cursor-pointer"
                                        >
                                          <CheckCircle2 className="w-3.5 h-3.5 text-[#4B5568] shrink-0" />
                                          <span>{person.status === 'signed_in' ? '撤销已领状态' : '确认领取实体证'}</span>
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() => {
                                            setOpenRowMenuId(null);
                                            setCredentialModalSignee(person);
                                          }}
                                          className="w-full flex items-center gap-2 px-3 py-2 rounded-xl text-xs font-semibold text-[#373D54] hover:bg-[#F1F3F7] transition-colors cursor-pointer"
                                        >
                                          <QrCode className="w-3.5 h-3.5 text-[#4B5568] shrink-0" />
                                          <span>查看电子凭证</span>
                                        </button>
                                        {!person.isPrimaryContact && (
                                          <>
                                            <div className="h-px bg-[#EEF1F6] my-0.5" />
                                            <button
                                              type="button"
                                              onClick={() => void handleDeleteAttendee(person)}
                                              className="w-full flex items-center gap-2 px-3 py-2 rounded-xl text-xs font-semibold text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer"
                                            >
                                              <Trash2 className="w-3.5 h-3.5 shrink-0" />
                                              <span>作废人员</span>
                                            </button>
                                          </>
                                        )}
                                      </motion.div>
                                    </>
                                  )}
                                </AnimatePresence>
                              </div>
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>

            {/* Bottom Pagination Footer */}
            <div className="px-5 py-3 border-t border-[#EEF1F8] bg-white/75 flex flex-wrap items-center justify-between gap-3 text-xs text-[#64748B]">
              <div className="flex items-center gap-3 flex-wrap stat-number">
                <span>
                  显示 {rangeStart}–{rangeEnd} / 共 {visibleAttendees.length} 条 · 第 {safePage} / {totalPages} 页
                </span>
                {(selectedBooth.exhibitor.revokedBadgeNumbers?.length || 0) > 0 && (
                  <span className="text-[#8D95AD]">
                    （已保留作废编号 {selectedBooth.exhibitor.revokedBadgeNumbers?.length} 个）
                  </span>
                )}
                <label className="inline-flex items-center gap-1.5">
                  <span>每页</span>
                  <select
                    value={pageSize}
                    onChange={(e) => {
                      setPageSize(Number(e.target.value));
                      setPage(1);
                    }}
                    className="h-8 px-2.5 rounded-full bg-white border border-[#DCE2EE] text-xs font-semibold text-[#11131D] outline-none cursor-pointer"
                  >
                    <option value={10}>10 条</option>
                    <option value={20}>20 条</option>
                    <option value={50}>50 条</option>
                  </select>
                </label>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={safePage <= 1}
                  onClick={() => setPage(p => Math.max(1, p - 1))}
                  className="px-3.5 py-1.5 rounded-full bg-white border border-[#DCE2EE] text-xs font-semibold text-[#4E566E] disabled:opacity-45 hover:bg-[#F1F3F7] transition-colors cursor-pointer disabled:cursor-not-allowed"
                >
                  上一页
                </button>
                <button
                  type="button"
                  disabled={safePage >= totalPages}
                  onClick={() => setPage(p => Math.min(totalPages, p + 1))}
                  className="px-3.5 py-1.5 rounded-full bg-white border border-[#DCE2EE] text-xs font-semibold text-[#4E566E] disabled:opacity-45 hover:bg-[#F1F3F7] transition-colors cursor-pointer disabled:cursor-not-allowed"
                >
                  下一页
                </button>
              </div>
            </div>
          </>
        ) : (
          <div className="flex-1 flex flex-col items-center justify-center p-10 text-center gap-3">
            <div className="w-12 h-12 rounded-2xl bg-[#F1F3F7] border border-[#E2E6EE] flex items-center justify-center text-[#4B5568]">
              <UserPlus className="w-5 h-5" />
            </div>
            <p className="text-sm font-semibold text-[#11131D]">请选择左侧展位或新建展商档案</p>
            <button
              type="button"
              onClick={openNewExhibitorModal}
              className="px-5 py-2 rounded-full nixtio-pill-dark text-white text-xs font-semibold cursor-pointer"
            >
              + 新建展商档案
            </button>
          </div>
        )}
      </section>

      {/* Registration Link & QR Distribution Modal (Section 五) */}
      <AnimatePresence>
        {qrModalExhibitor && activeEvent && (() => {
          const url = getExhibitorUrl(qrModalExhibitor);
          const pwd = getExhibitorPassword(qrModalExhibitor);
          const inviteText = buildExhibitorInviteMessage(activeEvent, qrModalExhibitor, url);
          return (
            <div className="fixed inset-0 z-[130] flex items-center justify-center p-4">
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                className="fixed inset-0 bg-[#11131D]/25 backdrop-blur-[4px]"
                onClick={() => setQrModalExhibitor(null)}
              />
              <motion.div
                initial={{ opacity: 0, y: 12, scale: 0.96 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: 12, scale: 0.96 }}
                transition={IOS_SPRING}
                className="relative z-10 w-full max-w-md liquid-glass-popover rounded-[28px] overflow-hidden flex flex-col"
              >
                <div className="px-6 py-4 border-b border-[#E6E9F2] flex items-center justify-between">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="px-2.5 py-0.5 rounded-full nixtio-pill-dark text-white text-xs font-bold stat-number shrink-0">
                      {qrModalExhibitor.boothNumber}
                    </span>
                    <span className="text-sm font-bold text-[#11131D] truncate">展商登记入口与邀请分发</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setQrModalExhibitor(null)}
                    className="w-8 h-8 rounded-full bg-[#F1F3F7] text-[#59607A] flex items-center justify-center cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                <div className="p-6 flex flex-col items-center gap-4">
                  <div className="p-4 liquid-subcard">
                    <QRCodeSVG value={url} size={168} level="M" fgColor="#11131D" />
                  </div>

                  <div className="w-full liquid-subcard p-3.5 text-xs text-[#3F485C] space-y-1.5 stat-number">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[#7A8296]">展位名称</span>
                      <span className="font-semibold text-[#11131D]">{qrModalExhibitor.name}</span>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[#7A8296]">证件登记名额</span>
                      <span className="font-semibold text-[#11131D]">{qrModalExhibitor.maxAttendees || 1} 人（含主要联系人）</span>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[#7A8296]">登记截止时间</span>
                      <span className="font-semibold text-[#11131D] date-number">{formatDeadlineDisplay(activeEvent)}</span>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[#7A8296]">唯一商务密码</span>
                      <span className="font-bold text-[#11131D] tracking-wide">{pwd}</span>
                    </div>
                    <div className="pt-1.5 border-t border-white/65">
                      <span className="text-[#7A8296] block mb-1">外部登记 URL</span>
                      <p className="text-[11px] text-[#2C3242] break-all liquid-glass-field rounded-xl px-2.5 py-1.5">
                        {url}
                      </p>
                    </div>
                  </div>

                  <div className="w-full grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => copyText(url, '已复制完整登记链接')}
                      className="py-2.5 rounded-full liquid-glass-chip text-[#11131D] text-xs font-semibold cursor-pointer"
                    >
                      复制登记链接
                    </button>
                    <button
                      type="button"
                      onClick={() => copyText(pwd, '已复制商务密码')}
                      className="py-2.5 rounded-full liquid-glass-chip text-[#11131D] text-xs font-semibold cursor-pointer"
                    >
                      复制商务密码
                    </button>
                    <button
                      type="button"
                      onClick={() => copyText(inviteText, '已复制完整登记邀请信息')}
                      className="py-2.5 rounded-full nixtio-pill-dark text-white text-xs font-semibold cursor-pointer"
                    >
                      复制完整邀请信息
                    </button>
                    <a
                      href={url}
                      target="_blank"
                      rel="noreferrer"
                      className="py-2.5 rounded-full liquid-glass-chip text-[#11131D] text-xs font-semibold text-center"
                    >
                      查看登记页面
                    </a>
                  </div>
                </div>
              </motion.div>
            </div>
          );
        })()}
      </AnimatePresence>

      {/* Electronic Credential Preview Modal */}
      <AnimatePresence>
        {credentialModalSignee && selectedBooth && (
          <div className="fixed inset-0 z-[130] flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="fixed inset-0 bg-[#11131D]/25 backdrop-blur-[4px]"
              onClick={() => setCredentialModalSignee(null)}
            />
            <motion.div
              initial={{ opacity: 0, y: 12, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 12, scale: 0.96 }}
              transition={IOS_SPRING}
              className="relative z-10 w-full max-w-sm liquid-glass-popover rounded-[28px] overflow-hidden flex flex-col"
            >
              <div className="px-5 py-4 border-b border-[#E6E9F2] flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <span className="px-2.5 py-0.5 rounded-full nixtio-pill-dark text-white text-xs font-bold stat-number">
                    {selectedBooth.boothLabel}
                  </span>
                  <span className="text-sm font-bold text-[#11131D]">展商入场电子凭证</span>
                </div>
                <button
                  type="button"
                  onClick={() => setCredentialModalSignee(null)}
                  className="w-7.5 h-7.5 rounded-full bg-[#F1F3F7] text-[#59607A] flex items-center justify-center cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="p-6 flex flex-col items-center text-center gap-4">
                <div className="p-4 rounded-[22px] bg-white border border-[#E5E8F0] shadow-xs">
                  <QRCodeSVG
                    value={`FFACG:${activeEvent?.id || 'evt'}:${credentialModalSignee.badgeNumber || credentialModalSignee.id}`}
                    size={156}
                    level="M"
                    fgColor="#11131D"
                  />
                </div>

                <div>
                  <h3 className="text-lg font-bold text-[#11131D]">{credentialModalSignee.name}</h3>
                  <p className="text-xs text-[#64748B] mt-0.5">
                    {selectedBooth.exhibitor.name} · {credentialModalSignee.role}
                  </p>
                  <p className="text-xs font-semibold text-[#2C3242] stat-number mt-1">
                    证件编号：{credentialModalSignee.badgeNumber || credentialModalSignee.id}
                  </p>
                </div>

                <div className="w-full pt-2 flex items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => setCredentialModalSignee(null)}
                    className="flex-1 py-2.5 rounded-full bg-[#F1F3F7] text-[#4E566E] text-xs font-semibold cursor-pointer"
                  >
                    关闭
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      handleToggleClaim(credentialModalSignee);
                      setCredentialModalSignee(null);
                    }}
                    className="flex-1 py-2.5 rounded-full nixtio-pill-dark text-white text-xs font-semibold cursor-pointer"
                  >
                    {credentialModalSignee.status === 'signed_in' ? '撤销领证状态' : '确认领取实体证'}
                  </button>
                </div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Adjust Quota Modal (Section 三) */}
      <AnimatePresence>
        {quotaModalExhibitor && activeEvent && (
          <div className="fixed inset-0 z-[130] flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="fixed inset-0 bg-[#11131D]/25 backdrop-blur-[4px]"
              onClick={() => setQuotaModalExhibitor(null)}
            />
            <motion.div
              initial={{ opacity: 0, y: 12, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 12, scale: 0.96 }}
              transition={IOS_SPRING}
              className="relative z-10 w-full max-w-sm liquid-glass-popover rounded-[28px] overflow-hidden"
            >
              <div className="px-6 py-4 border-b border-[#E6E9F2] flex items-center justify-between">
                <h3 className="text-base font-bold text-[#11131D]">调整证件登记名额</h3>
                <button
                  type="button"
                  onClick={() => setQuotaModalExhibitor(null)}
                  className="w-8 h-8 rounded-full bg-[#F1F3F7] text-[#59607A] flex items-center justify-center cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <form onSubmit={handleSaveQuota} className="p-6 flex flex-col gap-4">
                <div className="text-xs text-[#59607A] stat-number">
                  展位 <strong>{quotaModalExhibitor.boothNumber} · {quotaModalExhibitor.name}</strong>，当前有效登记人数：
                  <strong className="text-[#11131D] ml-1">
                    {signeesData.filter(s => s.eventId === activeEvent.id && s.exhibitorId === quotaModalExhibitor.id).length} 人
                  </strong>
                  （新名额不得低于当前有效登记人数）
                </div>
                <input
                  type="number"
                  min={1}
                  required
                  value={quotaInput}
                  onChange={(e) => setQuotaInput(e.target.value)}
                  className="h-10 px-4 rounded-xl bg-white border border-[#DCE2EE] text-sm stat-number outline-none focus:border-[#2C3242]/50"
                />
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setQuotaModalExhibitor(null)}
                    className="px-5 py-2 rounded-full bg-[#F1F3F7] text-[#4E566E] text-xs font-semibold cursor-pointer"
                  >
                    取消
                  </button>
                  <button
                    type="submit"
                    className="px-6 py-2 rounded-full nixtio-pill-dark text-white text-xs font-semibold cursor-pointer"
                  >
                    保存名额
                  </button>
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Full 9-Field New / Edit Exhibitor Modal (Section 二) */}
      <AnimatePresence>
        {showExhibitorModal && (
          <div className="fixed inset-0 z-[130] flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="fixed inset-0 bg-[#11131D]/25 backdrop-blur-[4px]"
              onClick={() => setShowExhibitorModal(false)}
            />
            <motion.div
              initial={{ opacity: 0, y: 12, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 12, scale: 0.96 }}
              transition={IOS_SPRING}
              className="relative z-10 w-full max-w-xl max-h-[92dvh] liquid-glass-popover rounded-[28px] overflow-hidden flex flex-col"
            >
              <div className="px-6 py-4 border-b border-[#E6E9F2] flex items-center justify-between shrink-0">
                <div>
                  <h3 className="text-base font-bold text-[#11131D]">
                    {editingExhibitorId ? '编辑展商档案' : '新建展商登记档案'}
                  </h3>
                  <p className="text-[11px] text-[#7A8296] mt-0.5">
                    保存后将自动生成唯一商务密码，并将主要联系人编入 {exhBooth || '展位'}-01
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowExhibitorModal(false)}
                  className="w-8 h-8 rounded-full bg-[#F1F3F7] text-[#59607A] flex items-center justify-center cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <form onSubmit={handleSaveExhibitor} className="p-6 flex flex-col gap-3.5 overflow-y-auto">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="flex flex-col gap-1.5">
                    <label className="text-xs font-semibold text-[#4E566E]">展位号 *</label>
                    <input
                      type="text"
                      required
                      value={exhBooth}
                      onChange={(e) => setExhBooth(e.target.value)}
                      placeholder="例如：A01"
                      className="h-10 px-3.5 rounded-xl bg-white border border-[#DCE2EE] text-sm stat-number outline-none focus:border-[#2C3242]/50"
                    />
                  </div>
                  <div className="sm:col-span-2 flex flex-col gap-1.5">
                    <label className="text-xs font-semibold text-[#4E566E]">展位名称 *</label>
                    <input
                      type="text"
                      required
                      value={exhName}
                      onChange={(e) => setExhName(e.target.value)}
                      placeholder="例如：星火动漫工作室"
                      className="h-10 px-3.5 rounded-xl bg-white border border-[#DCE2EE] text-sm outline-none focus:border-[#2C3242]/50"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="flex flex-col gap-1.5">
                    <label className="text-xs font-semibold text-[#4E566E]">主要联系人姓名 *</label>
                    <input
                      type="text"
                      required
                      value={exhContact}
                      onChange={(e) => setExhContact(e.target.value)}
                      placeholder="例如：张三"
                      className="h-10 px-3.5 rounded-xl bg-white border border-[#DCE2EE] text-sm outline-none focus:border-[#2C3242]/50"
                    />
                  </div>
                  <div className="flex flex-col gap-1.5">
                    <label className="text-xs font-semibold text-[#4E566E]">国际区号及联系电话 *</label>
                    <div className="flex gap-1.5">
                      <CountryCodeSelect
                        value={exhPhoneCode}
                        onChange={setExhPhoneCode}
                        className="w-[82px] h-10 rounded-xl border border-[#DCE2EE] bg-white text-xs"
                      />
                      <input
                        type="tel"
                        required
                        value={exhPhone}
                        onChange={(e) => setExhPhone(e.target.value)}
                        placeholder="13800138000"
                        className="flex-1 min-w-0 h-10 px-3 rounded-xl bg-white border border-[#DCE2EE] text-sm stat-number outline-none focus:border-[#2C3242]/50"
                      />
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="flex flex-col gap-1.5">
                    <label className="text-xs font-semibold text-[#4E566E]">主要联系人证件类型 *</label>
                    <select
                      value={exhIdType}
                      onChange={(e) => setExhIdType(e.target.value as IDType)}
                      className="h-10 px-3 rounded-xl bg-white border border-[#DCE2EE] text-sm outline-none focus:border-[#2C3242]/50"
                    >
                      {Object.entries(ID_LABELS).map(([k, label]) => (
                        <option key={k} value={k}>{label}</option>
                      ))}
                    </select>
                  </div>
                  <div className="sm:col-span-2 flex flex-col gap-1.5">
                    <label className="text-xs font-semibold text-[#4E566E]">主要联系人证件号码 *</label>
                    <input
                      type="text"
                      required
                      value={exhIdNumber}
                      onChange={(e) => setExhIdNumber(e.target.value.toUpperCase())}
                      placeholder="请输入有效证件号码"
                      className="h-10 px-3.5 rounded-xl bg-white border border-[#DCE2EE] text-sm stat-number outline-none focus:border-[#2C3242]/50"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="flex flex-col gap-1.5">
                    <label className="text-xs font-semibold text-[#4E566E]">证件登记名额（含主联系人）*</label>
                    <input
                      type="number"
                      min={1}
                      required
                      value={exhMaxAttendees}
                      onChange={(e) => setExhMaxAttendees(e.target.value)}
                      className="h-10 px-3.5 rounded-xl bg-white border border-[#DCE2EE] text-sm stat-number outline-none focus:border-[#2C3242]/50"
                    />
                  </div>
                  <div className="flex flex-col gap-1.5">
                    <label className="text-xs font-semibold text-[#4E566E]">证件类别</label>
                    <select
                      value={exhBadgeCategory}
                      onChange={(e) => setExhBadgeCategory(e.target.value)}
                      className="h-10 px-3 rounded-xl bg-white border border-[#DCE2EE] text-sm outline-none focus:border-[#2C3242]/50"
                    >
                      {BADGE_CATEGORY_OPTIONS.map((cat) => (
                        <option key={cat} value={cat}>{cat}</option>
                      ))}
                    </select>
                  </div>
                  <div className="flex flex-col gap-1.5">
                    <label className="text-xs font-semibold text-[#4E566E]">登记链接模式</label>
                    <select
                      value={exhLinkMode}
                      onChange={(e) => setExhLinkMode(e.target.value as ExhibitorLinkMode | 'inherit')}
                      className="h-10 px-3 rounded-xl bg-white border border-[#DCE2EE] text-sm outline-none focus:border-[#2C3242]/50"
                    >
                      <option value="inherit">跟随活动默认</option>
                      <option value="independent">独立登记链接</option>
                      <option value="unified">活动统一链接</option>
                    </select>
                  </div>
                </div>

                <div className="pt-2 flex justify-end gap-2.5">
                  <button
                    type="button"
                    onClick={() => setShowExhibitorModal(false)}
                    className="px-5 py-2 rounded-full bg-[#F1F3F7] text-[#4E566E] text-xs font-semibold cursor-pointer"
                  >
                    取消
                  </button>
                  <button
                    type="submit"
                    className="px-6 py-2 rounded-full nixtio-pill-dark text-white text-xs font-semibold cursor-pointer"
                  >
                    {editingExhibitorId ? '保存档案' : '创建并生成登记入口'}
                  </button>
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Add Attendee Modal */}
      <AnimatePresence>
        {showAddAttendeeModal && selectedBooth && (
          <div className="fixed inset-0 z-[130] flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="fixed inset-0 bg-[#11131D]/25 backdrop-blur-[4px]"
              onClick={() => setShowAddAttendeeModal(false)}
            />
            <motion.div
              initial={{ opacity: 0, y: 12, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 12, scale: 0.96 }}
              transition={IOS_SPRING}
              className="relative z-10 w-full max-w-md liquid-glass-popover rounded-[28px] overflow-hidden"
            >
              <div className="px-6 py-4 border-b border-[#E6E9F2] flex items-center justify-between">
                <h3 className="text-base font-bold text-[#11131D]">
                  为 {selectedBooth.boothLabel} 登记人员
                </h3>
                <button
                  type="button"
                  onClick={() => setShowAddAttendeeModal(false)}
                  className="w-8 h-8 rounded-full bg-[#F1F3F7] text-[#59607A] flex items-center justify-center cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <form onSubmit={handleCreateAttendee} className="p-6 flex flex-col gap-3.5">
                <div className="flex flex-col gap-1.5">
                  <label className="text-xs font-semibold text-[#4E566E]">人员姓名 *</label>
                  <input
                    type="text"
                    required
                    value={attName}
                    onChange={(e) => setAttName(e.target.value)}
                    placeholder="请输入真实姓名"
                    className="h-10 px-3.5 rounded-xl bg-white border border-[#DCE2EE] text-sm outline-none focus:border-[#2C3242]/50"
                  />
                </div>
                <div className="flex flex-col gap-1.5">
                  <label className="text-xs font-semibold text-[#4E566E]">国际区号及联系电话 *</label>
                  <div className="flex gap-1.5">
                    <CountryCodeSelect
                      value={attPhoneCode}
                      onChange={setAttPhoneCode}
                      className="w-[82px] h-10 rounded-xl border border-[#DCE2EE] bg-white text-xs"
                    />
                    <input
                      type="tel"
                      required
                      value={attPhone}
                      onChange={(e) => setAttPhone(e.target.value)}
                      placeholder="13800138000"
                      className="flex-1 min-w-0 h-10 px-3 rounded-xl bg-white border border-[#DCE2EE] text-sm stat-number outline-none focus:border-[#2C3242]/50"
                    />
                  </div>
                </div>
                <div className="grid grid-cols-3 gap-2">
                  <div className="flex flex-col gap-1.5">
                    <label className="text-xs font-semibold text-[#4E566E]">证件类型</label>
                    <select
                      value={attIdType}
                      onChange={(e) => setAttIdType(e.target.value as IDType)}
                      className="h-10 px-2.5 rounded-xl bg-white border border-[#DCE2EE] text-xs outline-none"
                    >
                      {Object.entries(ID_LABELS).map(([k, label]) => (
                        <option key={k} value={k}>{label}</option>
                      ))}
                    </select>
                  </div>
                  <div className="col-span-2 flex flex-col gap-1.5">
                    <label className="text-xs font-semibold text-[#4E566E]">证件号码 *</label>
                    <input
                      type="text"
                      required
                      value={attIdNumber}
                      onChange={(e) => setAttIdNumber(e.target.value.toUpperCase())}
                      placeholder="请输入证件号码"
                      className="h-10 px-3.5 rounded-xl bg-white border border-[#DCE2EE] text-sm stat-number outline-none focus:border-[#2C3242]/50"
                    />
                  </div>
                </div>
                <div className="flex flex-col gap-1.5">
                  <label className="text-xs font-semibold text-[#4E566E]">岗位 / 角色</label>
                  <input
                    type="text"
                    value={attRole}
                    onChange={(e) => setAttRole(e.target.value)}
                    placeholder="例如：展位接待 / 现场执行"
                    className="h-10 px-3.5 rounded-xl bg-white border border-[#DCE2EE] text-sm outline-none focus:border-[#2C3242]/50"
                  />
                </div>
                <div className="pt-2 flex justify-end gap-2.5">
                  <button
                    type="button"
                    onClick={() => setShowAddAttendeeModal(false)}
                    className="px-5 py-2 rounded-full bg-[#F1F3F7] text-[#4E566E] text-xs font-semibold cursor-pointer"
                  >
                    取消
                  </button>
                  <button
                    type="submit"
                    className="px-6 py-2 rounded-full nixtio-pill-dark text-white text-xs font-semibold cursor-pointer"
                  >
                    确认登记
                  </button>
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Bulk Exhibitor Import Modal */}
      {showImportModal && activeEvent && (
        <ExhibitorImportModal
          event={activeEvent}
          onClose={() => setShowImportModal(false)}
          onImported={() => {
            setVersion(v => v + 1);
          }}
        />
      )}
    </div>
  );
}
