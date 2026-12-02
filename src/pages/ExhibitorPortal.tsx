import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useParams, useSearchParams } from 'react-router';
import { AnimatePresence, motion } from 'motion/react';
import {
  AlertCircle,
  Camera,
  CheckCircle2,
  Clock,
  Download,
  Edit2,
  FileSpreadsheet,
  Info,
  Loader2,
  Lock,
  LogOut,
  Plus,
  QrCode,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  Upload,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import toast from 'react-hot-toast';
import {
  eventsData,
  generateHashId,
  ID_LABELS,
  ID_REGEX,
  signeesData,
  systemSettings,
  type Event,
  type Exhibitor,
  type IDType,
  type Signee,
} from '../store';
import { loadPublicState, recordDelete, scheduleSave } from '../api';
import { CountryCodeSelect } from '../components/CountryCodeSelect';
import { parseCsv, mapCsvRows } from '../utils/csv';
import { prepareImageUpload } from '../utils/imageUploadPolicy';
import { downloadXlsx } from '../utils/xlsx';
import {
  allocateNextBadgeNumber,
  ATTENDEE_TEMPLATE_ROWS,
  formatDeadlineDisplay,
  parseIdTypeLabel,
  resolveRegistrationStage,
  validateAttendeeBatchRows,
  validatePhoneWithCode,
  verifyExhibitorSevenFields,
  verifySessionValidity,
  type AttendeeBatchValidationResult,
  type AttendeeDraftRow,
  type ExhibitorPortalSession,
} from '../utils/exhibitorRegistration';
import { cn } from '../utils/cn';

const IOS_SPRING = { type: 'spring' as const, stiffness: 460, damping: 32, mass: 0.85 };
const CAPTCHA_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function createCaptcha(): string {
  const arr = new Uint32Array(4);
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    crypto.getRandomValues(arr);
  } else {
    for (let i = 0; i < 4; i++) arr[i] = Math.floor(Math.random() * 10000);
  }
  return Array.from(arr, (n) => CAPTCHA_CHARS[n % CAPTCHA_CHARS.length]).join('');
}

export default function ExhibitorPortal() {
  const { eventId } = useParams();
  const [searchParams] = useSearchParams();
  const linkModeParam = searchParams.get('mode') === 'independent' ? 'independent' : 'unified';
  const boundExhibitorParam = searchParams.get('exh') || searchParams.get('exhibitor') || null;

  const [loading, setLoading] = useState(true);
  const [, setVersion] = useState(0);
  const [storageMode, setStorageMode] = useState<'local_preview' | 'server_synced'>('local_preview');

  // Step 1: 7-field authentication form
  const [authForm, setAuthForm] = useState({
    boothNumber: '',
    name: '',
    contactName: '',
    idType: 'idcard' as IDType,
    idNumber: '',
    phoneCode: '+86',
    phone: '',
    businessPassword: '',
  });
  const [captcha, setCaptcha] = useState(() => createCaptcha());
  const [captchaInput, setCaptchaInput] = useState('');
  const [captchaCountdown, setCaptchaCountdown] = useState(45);
  const [authError, setAuthError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // Active verified session
  const [session, setSession] = useState<ExhibitorPortalSession | null>(null);
  const [sessionNotice, setSessionNotice] = useState('');

  // Attendee editor modal (Add / Edit non-primary)
  const [showAttendeeModal, setShowAttendeeModal] = useState(false);
  const [editingSigneeId, setEditingSigneeId] = useState<string | null>(null);
  const [attForm, setAttForm] = useState({
    name: '',
    idType: 'idcard' as IDType,
    idNumber: '',
    phoneCode: '+86',
    phone: '',
    role: '展位工作人员',
  });
  const [attError, setAttError] = useState('');

  // Batch import preview state
  const [batchResult, setBatchResult] = useState<AttendeeBatchValidationResult | null>(null);
  const [batchFileName, setBatchFileName] = useState('');
  const batchFileInputRef = useRef<HTMLInputElement>(null);

  // Dynamic QR rotation tick for Stage badge_pickup
  const [qrTick, setQrTick] = useState(() => Math.floor(Date.now() / 10000));

  const sessionKey = `ffacg_exh_portal_session_${eventId || 'invalid'}_${boundExhibitorParam || 'unified'}`;

  // Hydrate event strictly bound to `:eventId` (NEVER fall back to events[0])
  useEffect(() => {
    let active = true;
    const hydrate = async () => {
      try {
        if (!eventsData.some((ev) => ev.id === eventId)) {
          const publicState = await loadPublicState();
          if (publicState?.events?.length) {
            for (const ev of publicState.events) {
              if (!eventsData.some((existing) => existing.id === ev.id)) {
                eventsData.push(ev);
              }
            }
            setStorageMode('server_synced');
          }
        }
      } catch {
        // Local preview mode already hydrated by main.tsx / api.ts
      } finally {
        if (active) {
          setLoading(false);
          setVersion((v) => v + 1);
        }
      }
    };
    void hydrate();

    const onSync = () => setVersion((v) => v + 1);
    window.addEventListener('data-synced', onSync);
    window.addEventListener('storage', onSync);
    return () => {
      active = false;
      window.removeEventListener('data-synced', onSync);
      window.removeEventListener('storage', onSync);
    };
  }, [eventId]);

  const event: Event | undefined = useMemo(
    () => (eventId ? eventsData.find((ev) => ev.id === eventId) : undefined),
    [eventId, eventsData.length, loading],
  );

  // Independent mode bound exhibitor check (strict isolation)
  const boundExhibitor: Exhibitor | undefined = useMemo(() => {
    if (!event || !boundExhibitorParam) return undefined;
    return event.exhibitors.find((exh) => exh.id === boundExhibitorParam);
  }, [event, boundExhibitorParam]);

  const isInvalidIndependentBinding = Boolean(
    event && linkModeParam === 'independent' && (!boundExhibitorParam || !boundExhibitor),
  );

  // Restore & continuously validate session against passwordVersion & disabled status
  useEffect(() => {
    if (loading || !event) return;
    try {
      const raw = sessionStorage.getItem(sessionKey);
      if (!raw) return;
      const parsed = JSON.parse(raw) as ExhibitorPortalSession;
      const check = verifySessionValidity(parsed, event, linkModeParam === 'independent' ? boundExhibitorParam : null);
      if (check.valid) {
        setSession(parsed);
      } else {
        sessionStorage.removeItem(sessionKey);
        setSession(null);
        if (check.reason) setSessionNotice(check.reason);
      }
    } catch {
      sessionStorage.removeItem(sessionKey);
    }
  }, [loading, event, sessionKey, linkModeParam, boundExhibitorParam]);

  // Re-validate active session whenever data changes (admin password reset or disable kicks out immediately)
  const activeExhibitor: Exhibitor | null = useMemo(() => {
    if (!session || !event) return null;
    const check = verifySessionValidity(session, event, linkModeParam === 'independent' ? boundExhibitorParam : null);
    if (!check.valid) return null;
    return check.exhibitor || null;
  }, [session, event, linkModeParam, boundExhibitorParam]);

  useEffect(() => {
    if (session && event && !activeExhibitor) {
      const check = verifySessionValidity(session, event, linkModeParam === 'independent' ? boundExhibitorParam : null);
      sessionStorage.removeItem(sessionKey);
      setSession(null);
      setSessionNotice(check.reason || '当前登录会话已失效，请重新验证');
    }
  }, [session, event, activeExhibitor, sessionKey, linkModeParam, boundExhibitorParam]);

  // Captcha countdown timer
  useEffect(() => {
    if (activeExhibitor) return;
    const timer = window.setInterval(() => {
      setCaptchaCountdown((prev) => {
        if (prev <= 1) {
          setCaptcha(createCaptcha());
          return 45;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(timer);
  }, [activeExhibitor]);

  // Dynamic QR rotation timer for electronic badges
  useEffect(() => {
    if (!activeExhibitor) return;
    const intervalMs = Math.max(5, systemSettings.qrCodeRefreshInterval || 10) * 1000;
    const timer = window.setInterval(() => {
      setQrTick(Math.floor(Date.now() / intervalMs));
    }, intervalMs);
    return () => window.clearInterval(timer);
  }, [activeExhibitor]);

  const stageInfo = useMemo(
    () => (event ? resolveRegistrationStage(event) : null),
    [event, event?.registrationOpenAt, event?.registrationDeadline, event?.avatarOpenAt, event?.badgeOpenAt],
  );

  const roster: Signee[] = useMemo(() => {
    if (!event || !activeExhibitor) return [];
    const list = signeesData.filter(
      (s) => s.eventId === event.id && s.exhibitorId === activeExhibitor.id,
    );
    return list.sort((a, b) => {
      if (a.isPrimaryContact && !b.isPrimaryContact) return -1;
      if (!a.isPrimaryContact && b.isPrimaryContact) return 1;
      return (a.badgeNumber || '').localeCompare(b.badgeNumber || '');
    });
  }, [event, activeExhibitor, signeesData.length]);

  const quota = Math.max(1, activeExhibitor?.maxAttendees || 1);
  const registeredCount = roster.length;
  const remainingQuota = Math.max(0, quota - registeredCount);
  const avatarDoneCount = roster.filter((r) => Boolean(r.photo)).length;

  const handleLogout = () => {
    sessionStorage.removeItem(sessionKey);
    setSession(null);
    setBatchResult(null);
    setBatchFileName('');
    setCaptcha(createCaptcha());
    setCaptchaInput('');
    setCaptchaCountdown(45);
    setAuthError('');
  };

  const handleAuthSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!event) return;
    setAuthError('');
    setSessionNotice('');

    if (captchaInput.trim().toUpperCase() !== captcha.toUpperCase()) {
      setAuthError('安全验证码不正确，请重新输入');
      setCaptcha(createCaptcha());
      setCaptchaInput('');
      setCaptchaCountdown(45);
      return;
    }

    setSubmitting(true);
    try {
      const verification = verifyExhibitorSevenFields(
        authForm,
        event,
        linkModeParam === 'independent' ? boundExhibitorParam : null,
      );
      if (!verification.ok || !verification.exhibitor) {
        setAuthError(verification.error || '资料不匹配，请核对后重试');
        setCaptcha(createCaptcha());
        setCaptchaInput('');
        setCaptchaCountdown(45);
        return;
      }

      const nextSession: ExhibitorPortalSession = {
        eventId: event.id,
        exhibitorId: verification.exhibitor.id,
        passwordVersion: verification.exhibitor.passwordVersion || 1,
        issuedAt: Date.now(),
        storageMode,
      };
      sessionStorage.setItem(sessionKey, JSON.stringify(nextSession));
      setSession(nextSession);
      setAuthForm((prev) => ({ ...prev, businessPassword: '' }));
      toast.success(`身份验证通过，欢迎进入「${verification.exhibitor.boothNumber} ${verification.exhibitor.name}」登记空间`);
    } finally {
      setSubmitting(false);
    }
  };

  const openAddAttendee = () => {
    if (!stageInfo?.canEditRoster) {
      toast.error('当前阶段已锁定名单，无法新增人员');
      return;
    }
    if (remainingQuota <= 0) {
      toast.error(`登记人数已达上限（${quota} 人），禁止继续新增`);
      return;
    }
    setEditingSigneeId(null);
    setAttForm({
      name: '',
      idType: 'idcard',
      idNumber: '',
      phoneCode: '+86',
      phone: '',
      role: '展位工作人员',
    });
    setAttError('');
    setShowAttendeeModal(true);
  };

  const openEditAttendee = (person: Signee) => {
    if (!stageInfo?.canEditRoster) {
      toast.error('当前阶段已锁定名单，不可修改人员资料');
      return;
    }
    if (person.isPrimaryContact) {
      toast.error('主要联系人的验证资料不可由展商自行修改');
      return;
    }
    setEditingSigneeId(person.id);
    setAttForm({
      name: person.name,
      idType: person.idType || 'idcard',
      idNumber: person.idNumber || '',
      phoneCode: person.phoneCode || '+86',
      phone: person.phone || '',
      role: person.role || '展位工作人员',
    });
    setAttError('');
    setShowAttendeeModal(true);
  };

  const handleSaveAttendee = (e: React.FormEvent) => {
    e.preventDefault();
    if (!event || !activeExhibitor || !stageInfo?.canEditRoster) {
      toast.error('当前阶段不允许修改人员资料');
      return;
    }
    const name = attForm.name.trim();
    const idNumber = attForm.idNumber.trim().toUpperCase();
    const phone = attForm.phone.replace(/\s+/g, '').trim();
    const phoneCode = attForm.phoneCode || '+86';

    if (!name || !idNumber || !phone) {
      setAttError('请完整填写姓名、证件号码与个人联系电话');
      return;
    }
    if (!ID_REGEX[attForm.idType].test(idNumber)) {
      setAttError(`${ID_LABELS[attForm.idType]}格式不正确`);
      return;
    }
    if (!validatePhoneWithCode(phoneCode, phone)) {
      setAttError('联系电话格式与所选国际区号不匹配');
      return;
    }

    const otherRoster = roster.filter((r) => r.id !== editingSigneeId);
    if (otherRoster.some((r) => (r.idNumber || '').toUpperCase() === idNumber)) {
      setAttError('该证件号码已在本展位名单中登记，请勿重复添加');
      return;
    }
    if (otherRoster.some((r) => (r.phoneCode || '+86') === phoneCode && r.phone === phone)) {
      setAttError('该联系电话已在本展位名单中登记，每人需填写个人手机号');
      return;
    }

    if (editingSigneeId) {
      const target = signeesData.find((s) => s.id === editingSigneeId && s.exhibitorId === activeExhibitor.id);
      if (!target || target.isPrimaryContact) {
        setAttError('无法修改该人员记录');
        return;
      }
      target.name = name;
      target.idType = attForm.idType;
      target.idNumber = idNumber;
      target.phoneCode = phoneCode;
      target.phone = phone;
      target.role = attForm.role.trim() || '展位工作人员';
      scheduleSave();
      toast.success(`已更新「${name}」的登记资料`);
    } else {
      if (remainingQuota <= 0) {
        setAttError(`登记人数已达名额上限（${quota} 人）`);
        return;
      }
      const nextBadge = allocateNextBadgeNumber(
        activeExhibitor.boothNumber || 'A01',
        roster.map((r) => r.badgeNumber),
        activeExhibitor.revokedBadgeNumbers || [],
      );
      const created: Signee = {
        id: generateHashId('sig'),
        eventId: event.id,
        exhibitorId: activeExhibitor.id,
        badgeNumber: nextBadge,
        isPrimaryContact: false,
        name,
        idType: attForm.idType,
        idNumber,
        phoneCode,
        phone,
        role: attForm.role.trim() || '展位工作人员',
        status: 'pending',
      };
      signeesData.push(created);
      activeExhibitor.hasSubmitted = true;
      scheduleSave();
      toast.success(`已新增人员「${name}」，自动分配证件编号 ${nextBadge}`);
    }

    setShowAttendeeModal(false);
    setVersion((v) => v + 1);
  };

  const handleDeleteAttendee = (person: Signee) => {
    if (!activeExhibitor || !stageInfo?.canEditRoster) {
      toast.error('当前阶段不可删除人员');
      return;
    }
    if (person.isPrimaryContact) {
      toast.error('主要联系人不可删除');
      return;
    }
    const idx = signeesData.findIndex((s) => s.id === person.id && s.exhibitorId === activeExhibitor.id);
    if (idx !== -1) {
      signeesData.splice(idx, 1);
      if (person.badgeNumber) {
        const revoked = new Set(activeExhibitor.revokedBadgeNumbers || []);
        revoked.add(person.badgeNumber);
        activeExhibitor.revokedBadgeNumbers = Array.from(revoked);
      }
      recordDelete('signees', person.id);
      scheduleSave();
      toast.success(`已删除「${person.name}」，编号 ${person.badgeNumber || ''} 已保留作废`);
      setVersion((v) => v + 1);
    }
  };

  const handleDownloadTemplate = async () => {
    try {
      await downloadXlsx('展商人员批量登记模板.xlsx', ATTENDEE_TEMPLATE_ROWS, '人员登记模板');
      toast.success('Excel 登记模板已下载');
    } catch {
      toast.error('模板下载失败，请稍后重试');
    }
  };

  const handleBatchUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !stageInfo?.canEditRoster) return;
    try {
      if (file.size > 5 * 1024 * 1024) {
        toast.error('文件大小不能超过 5 MB');
        return;
      }
      const lower = file.name.toLowerCase();
      let rawRows: string[][];
      if (lower.endsWith('.xlsx')) {
        const { default: readXlsxFile } = await import('read-excel-file');
        const parsed = await readXlsxFile(file);
        rawRows = parsed.map((r) => r.map((v) => (v instanceof Date ? v.toISOString().slice(0, 10) : String(v ?? ''))));
      } else if (lower.endsWith('.csv')) {
        rawRows = parseCsv(await file.text());
      } else {
        toast.error('仅支持上传 .xlsx 或 .csv 文件');
        return;
      }

      if (rawRows.length <= 1) {
        toast.error('文件内容为空，请使用标准模板填写后上传');
        return;
      }

      const { mapped, error: mapErr } = mapCsvRows(rawRows);
      if (mapErr) {
        toast.error(mapErr);
        return;
      }

      const draftRows: AttendeeDraftRow[] = mapped
        .filter((row) => row.name || row.phone || row.idNumber)
        .map((row, idx) => ({
          rowIndex: idx + 2,
          name: row.name || '',
          idType: parseIdTypeLabel(row.idType || '') || 'idcard',
          idNumber: row.idNumber || '',
          phoneCode: row.phoneCode || '+86',
          phone: row.phone || '',
          role: row.role || '展位工作人员',
        }));

      if (draftRows.length === 0) {
        toast.error('未检测到有效人员记录');
        return;
      }

      const validated = validateAttendeeBatchRows(draftRows, roster, remainingQuota);
      setBatchFileName(file.name);
      setBatchResult(validated);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : '文件解析失败');
    }
  };

  const handleConfirmBatchImport = () => {
    if (!event || !activeExhibitor || !stageInfo?.canEditRoster || !batchResult || batchResult.validRows.length === 0) {
      return;
    }
    const existingCodes = roster.map((r) => r.badgeNumber);
    const revokedCodes = activeExhibitor.revokedBadgeNumbers || [];

    for (const row of batchResult.validRows) {
      const nextCode = allocateNextBadgeNumber(
        activeExhibitor.boothNumber || 'A01',
        existingCodes,
        revokedCodes,
      );
      existingCodes.push(nextCode);
      signeesData.push({
        id: generateHashId('sig'),
        eventId: event.id,
        exhibitorId: activeExhibitor.id,
        badgeNumber: nextCode,
        isPrimaryContact: false,
        name: row.name,
        idType: row.idType,
        idNumber: row.idNumber,
        phoneCode: row.phoneCode,
        phone: row.phone,
        role: row.role || '展位工作人员',
        status: 'pending',
      });
    }
    activeExhibitor.hasSubmitted = true;
    scheduleSave();
    toast.success(`已成功批量登记 ${batchResult.validRows.length} 名人员`);
    setBatchResult(null);
    setBatchFileName('');
    setVersion((v) => v + 1);
  };

  const handleAvatarUpload = async (person: Signee, e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !stageInfo?.canUploadAvatar) {
      toast.error('当前阶段暂未开放自拍头像补充');
      return;
    }
    try {
      const dataUrl = await prepareImageUpload(file);
      person.photo = dataUrl;
      person.avatarUploadedAt = new Date().toISOString();
      scheduleSave();
      toast.success(`已为「${person.name}」上传自拍头像，电子证件已即时生成`);
      setVersion((v) => v + 1);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : '头像处理失败，请更换照片重试');
    }
  };

  // Invalid / Loading states (strict `:eventId` isolation, never fall back to events[0])
  if (loading) {
    return (
      <div className="min-h-screen bg-[#EEF1F5] flex items-center justify-center p-4">
        <div className="nixtio-card rounded-[28px] p-10 max-w-sm w-full text-center flex flex-col items-center gap-3">
          <Loader2 className="w-8 h-8 text-[#4B5568] animate-spin" />
          <h2 className="text-base font-bold text-[#11131D]">正在加载展商登记入口...</h2>
          <p className="text-xs text-[#7A8296]">正在校验活动与展商绑定关系</p>
        </div>
      </div>
    );
  }

  if (!event || isInvalidIndependentBinding) {
    return (
      <div className="min-h-screen bg-[#EEF1F5] flex items-center justify-center p-4">
        <div className="nixtio-card rounded-[28px] p-10 max-w-md w-full text-center flex flex-col items-center gap-3">
          <div className="w-12 h-12 rounded-2xl bg-[#FEF4E6] text-[#B45309] flex items-center justify-center">
            <ShieldAlert className="w-6 h-6" />
          </div>
          <h2 className="text-lg font-bold text-[#11131D]">登记链接无效或未绑定对应展商</h2>
          <p className="text-xs text-[#64748B] leading-relaxed">
            请向活动主办方核对完整的展商外部登记 URL。为保障展商数据隔离，系统不支持通过无效或跨活动链接访问。
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-[#F4F6FA] via-[#ECEFF5] to-[#E5E9F1] text-[#11131D] flex flex-col py-6 px-4 sm:px-6 lg:px-8">
      <div className="w-full max-w-5xl mx-auto flex flex-col gap-4 flex-1">
        {/* Top Portal Header */}
        <header className="nixtio-card rounded-[24px] px-5 py-3.5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-2xl nixtio-pill-dark text-white flex items-center justify-center font-bold text-sm shrink-0">
              {(systemSettings.systemName || 'F').slice(0, 1)}
            </div>
            <div className="min-w-0">
              <h1 className="text-sm sm:text-base font-bold text-[#11131D] truncate">
                {event.title} · {systemSettings.portalTitle || '展商人员登记系统'}
              </h1>
              <p className="text-[11.5px] text-[#7A8296] truncate date-number">
                {event.date}{event.dateEnd && event.dateEnd !== event.date ? ` ~ ${event.dateEnd}` : ''} · {event.location || '主办方场馆'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {stageInfo && (
              <span className="px-3 py-1 rounded-full bg-[#F1F3F7] border border-[#E2E6EE] text-xs font-semibold text-[#2C3242]">
                {stageInfo.label}
              </span>
            )}
            <span className="hidden sm:inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-white/80 border border-[#E2E6EE] text-[11px] text-[#7A8296]">
              <Info className="w-3 h-3" />
              {storageMode === 'server_synced' ? '多端实时同步' : '本地预览模式'}
            </span>
            {activeExhibitor && (
              <button
                type="button"
                onClick={handleLogout}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-white hover:bg-[#F1F3F7] border border-[#DCE2EE] text-xs font-semibold text-[#4E566E] cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>退出空间</span>
              </button>
            )}
          </div>
        </header>

        <AnimatePresence mode="wait">
          {/* STEP 1: 7-Field External Identity Verification (Section 六) */}
          {!activeExhibitor ? (
            <motion.section
              key="auth-step"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              transition={IOS_SPRING}
              className="nixtio-card rounded-[28px] p-6 sm:p-8 max-w-2xl w-full mx-auto my-auto flex flex-col gap-5"
            >
              <div className="flex flex-col gap-1.5 border-b border-[#EEF1F6] pb-4">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-xl font-bold text-[#11131D]">展商身份核验</h2>
                  <span className="px-2.5 py-0.5 rounded-full bg-[#F1F3F7] border border-[#E5E8F0] text-[11px] font-semibold text-[#4B5568]">
                    {linkModeParam === 'independent' ? '独立链接 · 展位专属' : '活动统一入口'}
                  </span>
                </div>
                <p className="text-xs text-[#64748B] leading-relaxed">
                  请完整核对并填写以下七项展商登记信息以进入专属登记空间。仅验证全部匹配后方可查看与管理本展位人员名单。
                </p>
              </div>

              {sessionNotice && (
                <div className="rounded-2xl bg-amber-50 border border-amber-200 px-4 py-3 text-xs font-medium text-amber-800 flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{sessionNotice}</span>
                </div>
              )}

              <form onSubmit={handleAuthSubmit} className="flex flex-col gap-4">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="flex flex-col gap-1.5">
                    <label className="text-xs font-semibold text-[#4E566E]">1. 展位号 *</label>
                    <input
                      type="text"
                      required
                      value={authForm.boothNumber}
                      onChange={(e) => setAuthForm({ ...authForm, boothNumber: e.target.value })}
                      placeholder="例如：A102"
                      className="h-10.5 px-3.5 rounded-xl bg-white border border-[#DCE2EE] text-sm stat-number outline-none focus:border-[#2C3242]/50"
                    />
                  </div>
                  <div className="sm:col-span-2 flex flex-col gap-1.5">
                    <label className="text-xs font-semibold text-[#4E566E]">2. 展位名称 *</label>
                    <input
                      type="text"
                      required
                      value={authForm.name}
                      onChange={(e) => setAuthForm({ ...authForm, name: e.target.value })}
                      placeholder="请输入主办方登记的展位名称"
                      className="h-10.5 px-3.5 rounded-xl bg-white border border-[#DCE2EE] text-sm outline-none focus:border-[#2C3242]/50"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="flex flex-col gap-1.5">
                    <label className="text-xs font-semibold text-[#4E566E]">3. 主要联系人姓名 *</label>
                    <input
                      type="text"
                      required
                      value={authForm.contactName}
                      onChange={(e) => setAuthForm({ ...authForm, contactName: e.target.value })}
                      placeholder="主要联系人真实姓名"
                      className="h-10.5 px-3.5 rounded-xl bg-white border border-[#DCE2EE] text-sm outline-none focus:border-[#2C3242]/50"
                    />
                  </div>
                  <div className="flex flex-col gap-1.5">
                    <label className="text-xs font-semibold text-[#4E566E]">4. 证件类型 *</label>
                    <select
                      value={authForm.idType}
                      onChange={(e) => setAuthForm({ ...authForm, idType: e.target.value as IDType })}
                      className="h-10.5 px-3 rounded-xl bg-white border border-[#DCE2EE] text-sm outline-none focus:border-[#2C3242]/50"
                    >
                      {Object.entries(ID_LABELS).map(([k, label]) => (
                        <option key={k} value={k}>{label}</option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="flex flex-col gap-1.5">
                    <label className="text-xs font-semibold text-[#4E566E]">5. 证件号码 *</label>
                    <input
                      type="text"
                      required
                      value={authForm.idNumber}
                      onChange={(e) => setAuthForm({ ...authForm, idNumber: e.target.value.toUpperCase() })}
                      placeholder="请输入主要联系人证件号码"
                      className="h-10.5 px-3.5 rounded-xl bg-white border border-[#DCE2EE] text-sm stat-number outline-none focus:border-[#2C3242]/50"
                    />
                  </div>
                  <div className="flex flex-col gap-1.5">
                    <label className="text-xs font-semibold text-[#4E566E]">6. 国际区号及联系电话 *</label>
                    <div className="flex gap-1.5">
                      <CountryCodeSelect
                        value={authForm.phoneCode}
                        onChange={(code) => setAuthForm({ ...authForm, phoneCode: code })}
                        className="w-[84px] h-10.5 rounded-xl border border-[#DCE2EE] bg-white text-xs"
                      />
                      <input
                        type="tel"
                        required
                        value={authForm.phone}
                        onChange={(e) => setAuthForm({ ...authForm, phone: e.target.value })}
                        placeholder="联系电话"
                        className="flex-1 min-w-0 h-10.5 px-3 rounded-xl bg-white border border-[#DCE2EE] text-sm stat-number outline-none focus:border-[#2C3242]/50"
                      />
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="flex flex-col gap-1.5">
                    <label className="text-xs font-semibold text-[#4E566E]">7. 商务密码 *</label>
                    <input
                      type="password"
                      required
                      value={authForm.businessPassword}
                      onChange={(e) => setAuthForm({ ...authForm, businessPassword: e.target.value })}
                      placeholder="主办方下发的唯一商务密码"
                      className="h-10.5 px-3.5 rounded-xl bg-white border border-[#DCE2EE] text-sm stat-number outline-none focus:border-[#2C3242]/50"
                    />
                  </div>

                  {/* Smart Risk Captcha */}
                  <div className="flex flex-col gap-1.5">
                    <label className="text-xs font-semibold text-[#4E566E]">安全验证码 *</label>
                    <div className="flex gap-2">
                      <input
                        type="text"
                        required
                        maxLength={4}
                        value={captchaInput}
                        onChange={(e) => setCaptchaInput(e.target.value.toUpperCase())}
                        placeholder="输入 4 位字符"
                        className="flex-1 min-w-0 h-10.5 px-3.5 rounded-xl bg-white border border-[#DCE2EE] text-sm stat-number uppercase outline-none focus:border-[#2C3242]/50"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          setCaptcha(createCaptcha());
                          setCaptchaCountdown(45);
                        }}
                        title="点击刷新验证码"
                        className="w-28 h-10.5 rounded-xl bg-[#F1F3F7] border border-[#DCE2EE] hover:bg-[#E5E8F0] flex items-center justify-center gap-1.5 cursor-pointer shrink-0"
                      >
                        <span className="text-base font-bold tracking-[0.2em] text-[#1A1F2C] stat-number">
                          {captcha}
                        </span>
                        <RefreshCw className="w-3 h-3 text-[#64748B]" />
                      </button>
                    </div>
                  </div>
                </div>

                {authError && (
                  <div className="rounded-2xl bg-rose-50 border border-rose-200 px-4 py-3 text-xs font-medium text-rose-700 flex items-center gap-2">
                    <ShieldAlert className="w-4 h-4 shrink-0" />
                    <span>{authError}</span>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={submitting}
                  className="mt-1 w-full h-11 rounded-full nixtio-pill-dark text-white text-sm font-semibold flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
                >
                  <ShieldCheck className="w-4 h-4" />
                  <span>{submitting ? '正在核验身份...' : '验证并进入展商登记空间'}</span>
                </button>
              </form>
            </motion.section>
          ) : (
            /* STEP 2: Exhibitor Self-Service Space (Sections 七–十) */
            <motion.div
              key="workspace-step"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              transition={IOS_SPRING}
              className="flex flex-col gap-4"
            >
              {/* Booth Summary & Quota Banner */}
              <section className="nixtio-card rounded-[26px] p-5 sm:p-6 flex flex-col gap-4">
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div className="flex flex-col gap-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="px-3 py-1 rounded-full nixtio-pill-dark text-white text-xs font-bold stat-number">
                        {activeExhibitor.boothNumber}
                      </span>
                      <h2 className="text-lg font-bold text-[#11131D]">{activeExhibitor.name}</h2>
                      <span className="px-2.5 py-0.5 rounded-full bg-[#F1F3F7] border border-[#E5E8F0] text-xs font-semibold text-[#4B5568]">
                        {activeExhibitor.badgeCategory || activeExhibitor.type || '展商证'}
                      </span>
                    </div>
                    <p className="text-xs text-[#64748B] date-number">
                      登记截止时间：{formatDeadlineDisplay(event)} · {stageInfo?.description}
                    </p>
                  </div>

                  {/* Quota Stats */}
                  <div className="flex flex-wrap items-center gap-2.5 stat-number">
                    {[
                      { label: '登记名额', value: `${quota} 人` },
                      { label: '已登记', value: `${registeredCount} 人` },
                      { label: '剩余名额', value: `${remainingQuota} 人` },
                      { label: '已完成头像', value: `${avatarDoneCount} 人` },
                    ].map((card) => (
                      <div key={card.label} className="px-3.5 py-2 rounded-2xl bg-[#F5F7FA] border border-[#E5E8F0] min-w-[84px]">
                        <div className="text-[11px] text-[#7A8296]">{card.label}</div>
                        <div className="text-sm font-bold text-[#11131D] mt-0.5">{card.value}</div>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Stage Action Bar */}
                {stageInfo?.key === 'registration' && (
                  <div className="pt-3 border-t border-[#EEF1F6] flex flex-wrap items-center justify-between gap-2.5">
                    <div className="text-xs text-[#59607A]">
                      第一阶段仅需填报完整人员资料与个人联系电话，无需上传自拍照片。
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => void handleDownloadTemplate()}
                        className="h-9 px-3.5 rounded-full bg-white hover:bg-[#F1F3F7] border border-[#DCE2EE] text-xs font-semibold text-[#2C3242] inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>下载 Excel 模板</span>
                      </button>
                      <label className="h-9 px-3.5 rounded-full bg-white hover:bg-[#F1F3F7] border border-[#DCE2EE] text-xs font-semibold text-[#2C3242] inline-flex items-center gap-1.5 cursor-pointer">
                        <Upload className="w-3.5 h-3.5" />
                        <span>批量导入 (.xlsx / .csv)</span>
                        <input
                          ref={batchFileInputRef}
                          type="file"
                          accept=".xlsx,.csv"
                          onChange={(ev) => void handleBatchUpload(ev)}
                          className="sr-only"
                        />
                      </label>
                      <button
                        type="button"
                        onClick={openAddAttendee}
                        disabled={remainingQuota <= 0}
                        className="h-9 px-4 rounded-full nixtio-pill-dark text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>新增人员</span>
                      </button>
                    </div>
                  </div>
                )}
              </section>

              {/* Stage: before_open */}
              {stageInfo?.key === 'before_open' && (
                <section className="nixtio-card rounded-[26px] p-10 text-center flex flex-col items-center gap-3">
                  <div className="w-12 h-12 rounded-2xl bg-[#F1F3F7] text-[#4B5568] flex items-center justify-center">
                    <Clock className="w-6 h-6" />
                  </div>
                  <h3 className="text-base font-bold text-[#11131D]">展商登记尚未开放</h3>
                  <p className="text-xs text-[#64748B] date-number">{stageInfo.description}</p>
                </section>
              )}

              {/* Batch Import Validation Preview Panel (Section 九) */}
              {stageInfo?.key === 'registration' && batchResult && (
                <section className="nixtio-card rounded-[26px] p-5 flex flex-col gap-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h3 className="text-sm font-bold text-[#11131D] flex items-center gap-2">
                        <FileSpreadsheet className="w-4 h-4 text-[#4B5568]" />
                        <span>批量导入校验预览 · {batchFileName}</span>
                      </h3>
                      <p className="text-xs text-[#64748B] mt-0.5 stat-number">
                        共 {batchResult.items.length} 行 · 可导入 {batchResult.validRows.length} 人 · 异常 {batchResult.invalidCount} 行
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => { setBatchResult(null); setBatchFileName(''); }}
                        className="px-3.5 py-1.5 rounded-full bg-[#F1F3F7] text-xs font-semibold text-[#4E566E] cursor-pointer"
                      >
                        取消导入
                      </button>
                      <button
                        type="button"
                        disabled={batchResult.validRows.length === 0}
                        onClick={handleConfirmBatchImport}
                        className="px-4 py-1.5 rounded-full nixtio-pill-dark text-white text-xs font-semibold cursor-pointer disabled:opacity-45"
                      >
                        确认导入 {batchResult.validRows.length} 名有效人员
                      </button>
                    </div>
                  </div>

                  <div className="overflow-auto rounded-2xl border border-[#E5E8F0] max-h-72">
                    <table className="w-full text-left text-xs border-collapse min-w-[600px]">
                      <thead className="bg-[#F5F7FA] text-[#64748B] border-b border-[#E5E8F0]">
                        <tr>
                          <th className="px-3 py-2.5">行号</th>
                          <th className="px-3 py-2.5">姓名</th>
                          <th className="px-3 py-2.5">证件</th>
                          <th className="px-3 py-2.5">联系电话</th>
                          <th className="px-3 py-2.5">校验结果</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#EEF1F6] bg-white">
                        {batchResult.items.map((item) => (
                          <tr key={item.row.rowIndex} className={item.valid ? '' : 'bg-rose-50/70'}>
                            <td className="px-3 py-2.5 stat-number text-[#7A8296]">{item.row.rowIndex}</td>
                            <td className="px-3 py-2.5 font-semibold text-[#11131D]">{item.row.name || '—'}</td>
                            <td className="px-3 py-2.5 stat-number text-[#4E566E]">
                              {ID_LABELS[item.row.idType]} · {item.row.idNumber || '—'}
                            </td>
                            <td className="px-3 py-2.5 stat-number text-[#4E566E]">
                              {item.row.phoneCode} {item.row.phone || '—'}
                            </td>
                            <td className="px-3 py-2.5">
                              {item.valid ? (
                                <span className="text-[#1A1F2C] font-semibold">校验通过</span>
                              ) : (
                                <span className="text-rose-600 font-medium">{item.errors.join('；')}</span>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </section>
              )}

              {/* Roster List / Avatar Upload / Electronic Badges */}
              {stageInfo?.key !== 'before_open' && (
                <section className="nixtio-card rounded-[26px] overflow-hidden flex flex-col">
                  <div className="px-5 py-3.5 border-b border-[#EEF1F6] flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <Users className="w-4 h-4 text-[#4B5568]" />
                      <h3 className="text-sm font-bold text-[#11131D]">
                        {stageInfo?.key === 'badge_pickup'
                          ? '本展位电子证件与领证状态'
                          : stageInfo?.key === 'avatar_upload'
                            ? '自拍头像补充（上传后即时生成电子证件）'
                            : '展位人员登记名单'}
                      </h3>
                    </div>
                    <span className="text-xs text-[#7A8296] stat-number">共 {roster.length} 人</span>
                  </div>

                  {/* Stage badge_pickup: Electronic Badge Cards */}
                  {stageInfo?.key === 'badge_pickup' ? (
                    <div className="p-5 grid grid-cols-1 md:grid-cols-2 gap-4">
                      {roster.map((person) => {
                        const dynamicQr = `FFACG:${event.id}:${activeExhibitor.id}:${person.badgeNumber || person.id}:${qrTick}`;
                        return (
                          <div
                            key={person.id}
                            className="rounded-[24px] bg-white/90 border border-[#E2E6EE] p-5 flex flex-col gap-4 shadow-xs"
                          >
                            <div className="flex items-center justify-between gap-3">
                              <div className="flex items-center gap-3 min-w-0">
                                {person.photo ? (
                                  <img
                                    src={person.photo}
                                    alt={person.name}
                                    className="w-12 h-12 rounded-2xl object-cover border border-[#E5E8F0] shrink-0"
                                  />
                                ) : (
                                  <div className="w-12 h-12 rounded-2xl bg-[#F1F3F7] text-[#7A8296] flex items-center justify-center text-xs font-semibold shrink-0">
                                    待拍
                                  </div>
                                )}
                                <div className="min-w-0">
                                  <div className="flex items-center gap-1.5">
                                    <span className="text-sm font-bold text-[#11131D] truncate">{person.name}</span>
                                    {person.isPrimaryContact && (
                                      <span className="px-1.5 py-0.5 rounded-full bg-[#ECEFF5] text-[10px] font-semibold text-[#3F485C]">
                                        主联系人
                                      </span>
                                    )}
                                  </div>
                                  <div className="text-xs font-semibold text-[#4B5568] stat-number mt-0.5">
                                    {person.badgeNumber} · {activeExhibitor.badgeCategory || '展商证'}
                                  </div>
                                </div>
                              </div>
                              <span
                                className={cn(
                                  'px-2.5 py-1 rounded-full text-[11px] font-semibold shrink-0',
                                  person.status === 'signed_in'
                                    ? 'nixtio-pill-dark text-white'
                                    : 'bg-[#F1F3F7] text-[#59607A]',
                                )}
                              >
                                {person.status === 'signed_in' ? '实体证已领取' : '待现场领证'}
                              </span>
                            </div>

                            {person.photo ? (
                              <div className="flex items-center justify-between gap-4 rounded-2xl bg-[#F5F7FA] border border-[#E6E9F2] p-3.5">
                                <div className="flex flex-col gap-1 text-xs text-[#59607A] stat-number">
                                  <span className="font-semibold text-[#11131D] flex items-center gap-1">
                                    <QrCode className="w-3.5 h-3.5" /> 动态电子凭证有效
                                  </span>
                                  <span>{activeExhibitor.boothNumber} · {activeExhibitor.name}</span>
                                  <span>{person.phoneCode || '+86'} {person.phone}</span>
                                </div>
                                <div className="p-2 rounded-xl bg-white border border-[#E5E8F0] shrink-0">
                                  <QRCodeSVG value={dynamicQr} size={76} level="M" fgColor="#11131D" />
                                </div>
                              </div>
                            ) : (
                              <div className="flex items-center justify-between gap-3 rounded-2xl bg-[#F5F7FA] border border-[#E6E9F2] p-3.5">
                                <span className="text-xs text-[#64748B]">尚未上传自拍头像，补充后立即生成电子证件</span>
                                <label className="px-3 py-1.5 rounded-full nixtio-pill-dark text-white text-xs font-semibold inline-flex items-center gap-1 cursor-pointer shrink-0">
                                  <Camera className="w-3.5 h-3.5" />
                                  <span>上传自拍</span>
                                  <input
                                    type="file"
                                    accept="image/*"
                                    capture="user"
                                    onChange={(ev) => void handleAvatarUpload(person, ev)}
                                    className="sr-only"
                                  />
                                </label>
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  ) : (
                    /* Stages: registration / registration_closed / avatar_upload */
                    <div className="divide-y divide-[#EEF1F6]">
                      {roster.map((person) => (
                        <div
                          key={person.id}
                          className="px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-[#F7F8FB] transition-colors"
                        >
                          <div className="flex items-center gap-3.5 min-w-0">
                            {person.photo ? (
                              <img
                                src={person.photo}
                                alt={person.name}
                                className="w-11 h-11 rounded-full object-cover border border-[#E5E8F0] shrink-0"
                              />
                            ) : (
                              <div className="w-11 h-11 rounded-full bg-[#ECEFF5] text-[#4B5568] flex items-center justify-center text-xs font-bold shrink-0">
                                {person.name.slice(0, 1)}
                              </div>
                            )}
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="text-sm font-bold text-[#11131D]">{person.name}</span>
                                <span className="px-2 py-0.5 rounded-full bg-[#F1F3F7] text-[#3F485C] text-[11px] font-semibold stat-number">
                                  {person.badgeNumber}
                                </span>
                                {person.isPrimaryContact && (
                                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#ECEFF5] text-[#2C3242] text-[10.5px] font-semibold">
                                    <Lock className="w-2.5 h-2.5" />
                                    主要联系人（验证资料锁定）
                                  </span>
                                )}
                              </div>
                              <div className="text-xs text-[#64748B] stat-number mt-1 flex flex-wrap gap-x-3 gap-y-0.5">
                                <span>{ID_LABELS[person.idType || 'idcard']}：{person.idNumber}</span>
                                <span>电话：{person.phoneCode || '+86'} {person.phone}</span>
                                <span>角色：{person.role}</span>
                              </div>
                            </div>
                          </div>

                          <div className="flex items-center gap-2 self-end sm:self-center shrink-0">
                            {stageInfo?.key === 'registration' && !person.isPrimaryContact && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => openEditAttendee(person)}
                                  className="px-3 py-1.5 rounded-full bg-white hover:bg-[#F1F3F7] border border-[#DCE2EE] text-xs font-semibold text-[#2C3242] inline-flex items-center gap-1 cursor-pointer"
                                >
                                  <Edit2 className="w-3 h-3" />
                                  <span>编辑</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleDeleteAttendee(person)}
                                  className="px-3 py-1.5 rounded-full bg-white hover:bg-rose-50 border border-[#DCE2EE] hover:border-rose-200 text-xs font-semibold text-rose-600 inline-flex items-center gap-1 cursor-pointer"
                                >
                                  <Trash2 className="w-3 h-3" />
                                  <span>删除</span>
                                </button>
                              </>
                            )}

                            {stageInfo?.key === 'registration_closed' && (
                              <span className="px-3 py-1 rounded-full bg-[#F1F3F7] text-[#64748B] text-xs font-semibold">
                                名单已锁定
                              </span>
                            )}

                            {stageInfo?.key === 'avatar_upload' && (
                              <div className="flex items-center gap-2">
                                {person.photo ? (
                                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#ECEFF5] text-[#1A1F2C] text-xs font-semibold">
                                    <CheckCircle2 className="w-3.5 h-3.5" />
                                    电子证已生成
                                  </span>
                                ) : (
                                  <span className="text-xs text-[#7A8296]">待上传头像</span>
                                )}
                                <label className="px-3.5 py-1.5 rounded-full nixtio-pill-dark text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer">
                                  <Camera className="w-3.5 h-3.5" />
                                  <span>{person.photo ? '更换自拍' : '上传自拍'}</span>
                                  <input
                                    type="file"
                                    accept="image/*"
                                    capture="user"
                                    onChange={(ev) => void handleAvatarUpload(person, ev)}
                                    className="sr-only"
                                  />
                                </label>
                              </div>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </section>
              )}
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* Add / Edit Attendee Modal (Phase 1 — no selfie required) */}
      <AnimatePresence>
        {showAttendeeModal && (
          <div className="fixed inset-0 z-[140] flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="fixed inset-0 bg-[#11131D]/25 backdrop-blur-[4px]"
              onClick={() => setShowAttendeeModal(false)}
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
                  {editingSigneeId ? '修改人员资料' : '新增参会人员'}
                </h3>
                <button
                  type="button"
                  onClick={() => setShowAttendeeModal(false)}
                  className="w-8 h-8 rounded-full bg-[#F1F3F7] text-[#59607A] flex items-center justify-center cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <form onSubmit={handleSaveAttendee} className="p-6 flex flex-col gap-3.5">
                <div className="flex flex-col gap-1.5">
                  <label className="text-xs font-semibold text-[#4E566E]">姓名 *</label>
                  <input
                    type="text"
                    required
                    value={attForm.name}
                    onChange={(e) => setAttForm({ ...attForm, name: e.target.value })}
                    placeholder="请输入人员真实姓名"
                    className="h-10 px-3.5 rounded-xl bg-white border border-[#DCE2EE] text-sm outline-none focus:border-[#2C3242]/50"
                  />
                </div>
                <div className="grid grid-cols-3 gap-2">
                  <div className="flex flex-col gap-1.5">
                    <label className="text-xs font-semibold text-[#4E566E]">证件类型 *</label>
                    <select
                      value={attForm.idType}
                      onChange={(e) => setAttForm({ ...attForm, idType: e.target.value as IDType })}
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
                      value={attForm.idNumber}
                      onChange={(e) => setAttForm({ ...attForm, idNumber: e.target.value.toUpperCase() })}
                      placeholder="请输入有效证件号码"
                      className="h-10 px-3.5 rounded-xl bg-white border border-[#DCE2EE] text-sm stat-number outline-none focus:border-[#2C3242]/50"
                    />
                  </div>
                </div>
                <div className="flex flex-col gap-1.5">
                  <label className="text-xs font-semibold text-[#4E566E]">国际区号及个人联系电话 *</label>
                  <div className="flex gap-1.5">
                    <CountryCodeSelect
                      value={attForm.phoneCode}
                      onChange={(code) => setAttForm({ ...attForm, phoneCode: code })}
                      className="w-[84px] h-10 rounded-xl border border-[#DCE2EE] bg-white text-xs"
                    />
                    <input
                      type="tel"
                      required
                      value={attForm.phone}
                      onChange={(e) => setAttForm({ ...attForm, phone: e.target.value })}
                      placeholder="每人须填写本人联系电话"
                      className="flex-1 min-w-0 h-10 px-3 rounded-xl bg-white border border-[#DCE2EE] text-sm stat-number outline-none focus:border-[#2C3242]/50"
                    />
                  </div>
                </div>
                <div className="flex flex-col gap-1.5">
                  <label className="text-xs font-semibold text-[#4E566E]">岗位 / 角色</label>
                  <input
                    type="text"
                    value={attForm.role}
                    onChange={(e) => setAttForm({ ...attForm, role: e.target.value })}
                    placeholder="例如：展位接待 / 现场执行"
                    className="h-10 px-3.5 rounded-xl bg-white border border-[#DCE2EE] text-sm outline-none focus:border-[#2C3242]/50"
                  />
                </div>

                {attError && (
                  <div className="rounded-xl bg-rose-50 border border-rose-200 px-3 py-2 text-xs text-rose-700 font-medium">
                    {attError}
                  </div>
                )}

                <div className="pt-2 flex justify-end gap-2.5">
                  <button
                    type="button"
                    onClick={() => setShowAttendeeModal(false)}
                    className="px-5 py-2 rounded-full bg-[#F1F3F7] text-[#4E566E] text-xs font-semibold cursor-pointer"
                  >
                    取消
                  </button>
                  <button
                    type="submit"
                    className="px-6 py-2 rounded-full nixtio-pill-dark text-white text-xs font-semibold cursor-pointer"
                  >
                    {editingSigneeId ? '保存修改' : '确认登记'}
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
