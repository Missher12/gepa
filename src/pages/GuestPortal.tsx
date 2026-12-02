import React, { useState, useEffect, useCallback, useRef } from 'react';
import { useParams } from 'react-router';
import { motion, AnimatePresence } from 'motion/react';
import { ShieldAlert, ShieldCheck, CheckCircle2, Ticket as TicketIcon, User, Phone, IdCard, CalendarDays, Clock, MapPin, QrCode, RefreshCw, Loader2, LogOut } from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import { eventsData, ID_LABELS, ID_REGEX, type IDType, systemSettings, type Event } from '../store';
import { invalidateTicketPhotoCache, loadSettingImage, loadTicketPhoto } from '../imageLoader';
import { lookupTicket, checkTicketStatus, fetchTicketQr, isGuestAccessRejected, submitTicketPhoto } from '../publicApi';
import { loadPublicState, loadPublicEvents } from '../api';
import { CountryCodeSelect, getCountryInfo } from '../components/CountryCodeSelect';
import { businessDate } from '../utils/businessDate';
import { ImageUploadError, imageUploadRequestErrorMessage, prepareImageUpload } from '../utils/imageUploadPolicy';
import { cooldownRemainingSeconds } from '../utils/ticketCooldown';
import { clearGuestTicketSession, readGuestTicketSession, storeGuestTicketSession } from '../utils/guestTicketSession';

const CAPTCHA_TTL_SECONDS = 30;

export default function GuestPortal() {
  const { eventId } = useParams();
  const [events, setEvents] = useState<Event[]>(eventsData);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    const hydratePortal = async () => {
      try {
        const bootstrappedEvents = eventsData.filter((item) => item.id === eventId);
        const evts = bootstrappedEvents.length > 0
          ? bootstrappedEvents
          : ((await loadPublicState())?.events || []).filter((item) => item.id === eventId);
        if (active && evts.length > 0) setEvents(evts);
      } finally {
        if (active) setLoading(false);
      }
    };
    void hydratePortal();
    const handler = () => loadPublicEvents(eventId!).then(evts => { if (evts && evts.length > 0) setEvents(evts); }).catch(() => {});
    window.addEventListener('system-settings-changed', handler);
    return () => {
      active = false;
      window.removeEventListener('system-settings-changed', handler);
    };
  }, []);

  const event = events.find(e => e.id === eventId);
  const [step, setStep] = useState<'entrance' | 'success'>('entrance');
  const [showPhotoUpload, setShowPhotoUpload] = useState(false);
  const [error, setError] = useState('');
  const [captcha, setCaptcha] = useState('');
  const [captchaInput, setCaptchaInput] = useState('');
  const [countdown, setCountdown] = useState(CAPTCHA_TTL_SECONDS);
  const [submitting, setSubmitting] = useState(false);
  const [captchaOk, setCaptchaOk] = useState(false);

  const [lookupForm, setLookupForm] = useState({ name: '', phone: '', phoneCode: '+86', idType: 'idcard' as IDType, idNumber: '' });

  // Ticket state
  const [ticketId, setTicketId] = useState('');
  const [ticketNumber, setTicketLocal] = useState('');
  const [ticketStatus, setTicketStatus] = useState<'pending' | 'entered'>('pending');
  const [ticketEntryMode, setTicketEntryMode] = useState<'single' | 'multiple'>('single');
  const [qrTimestamp, setQrTimestamp] = useState(Date.now());
  const [qrToken, setQrToken] = useState('');
  const [qrExpiresAt, setQrExpiresAt] = useState(0);
  const [qrRefreshAt, setQrRefreshAt] = useState(0);
  const [qrSecondsRemaining, setQrSecondsRemaining] = useState(0);
  const [verifyCode, setVerifyCode] = useState('');
  const [ticketAccessToken, setTicketAccessToken] = useState('');
  const [ticketAccessExpiresAt, setTicketAccessExpiresAt] = useState(0);
  const [cooldownRemaining, setCooldownRemaining] = useState(0);
  const [statusChecking, setStatusChecking] = useState(false);
  const [photo, setPhoto] = useState('');
  const [screenshotShielded, setScreenshotShielded] = useState(false);
  const [shieldRestoring, setShieldRestoring] = useState(false);
  const [watermarkClock, setWatermarkClock] = useState(() => new Date().toLocaleTimeString('zh-CN', { hour12: false }));
  const [guestBgUrl, setGuestBgUrl] = useState(systemSettings.guestPortalBackground || '');
  useEffect(() => { if (!systemSettings.guestPortalBackground) loadSettingImage('guestPortalBackground').then(u => { if (u) setGuestBgUrl(u); }); }, [systemSettings.guestPortalBackground]);
  const [photoSubmitting, setPhotoSubmitting] = useState(false);
  const [restoringGuestTicket, setRestoringGuestTicket] = useState(false);
  const restoredSessionRef = useRef(false);
  const [blockedReason, setBlockedReason] = useState<'expired' | 'notYet' | null>(null);
  const [entryDate, setEntryDate] = useState('');
  const [entryDateEnd, setEntryDateEnd] = useState('');
  const today = businessDate(event?.timeZone);
  const endDate = entryDateEnd || entryDate;
  const notYet = entryDate && today < entryDate;
  const expired = endDate && today > endDate;

  const cdSeconds = Math.max(systemSettings.qrCodeRefreshInterval || 10, 5);
  const qrAutoRefreshEnabled = systemSettings.autoRefreshQrCode !== false;
  const cooldownSeconds = Math.max((systemSettings.reentryCooldown || 5) * 60, 30);
  const ticketWatermarkPrimary = `${systemSettings.systemName || '活动凭证'} · ${ticketNumber || lookupForm.name || '已验证凭证'}`;
  const ticketWatermarkSecondary = `LIVE · ${watermarkClock}`;

  useEffect(() => {
    if (step !== 'success') return;
    const updateWatermarkClock = () => setWatermarkClock(new Date().toLocaleTimeString('zh-CN', { hour12: false }));
    updateWatermarkClock();
    const timer = window.setInterval(updateWatermarkClock, 1_000);
    return () => window.clearInterval(timer);
  }, [step]);

  const handlePhotoSelection = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    try {
      setError('');
      setPhoto(await prepareImageUpload(file));
    } catch (err) {
      setPhoto('');
      setError(err instanceof ImageUploadError ? err.message : '照片处理失败，请更换一张清晰正面照后重试');
    }
  };

  const generateCaptcha = () => {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    const arr = new Uint32Array(4);
    crypto.getRandomValues(arr);
    const result = Array.from(arr, n => chars.charAt(n % chars.length)).join('');
    setCaptcha(result);
    setCountdown(CAPTCHA_TTL_SECONDS);
  };

  useEffect(() => { generateCaptcha(); }, []);

  const invalidateGuestAccess = useCallback(() => {
    if (eventId) clearGuestTicketSession(eventId);
    setQrToken('');
    setQrExpiresAt(0);
    setQrRefreshAt(0);
    setTicketAccessToken('');
    setTicketAccessExpiresAt(0);
    setTicketId('');
    setTicketLocal('');
    setPhoto('');
    setShowPhotoUpload(false);
    setScreenshotShielded(false);
    setCaptchaOk(false);
    setCaptchaInput('');
    setStep('entrance');
    setError('凭证信息已更新，请重新验证后查看二维码');
  }, [eventId]);

  // Browsers cannot observe every OS-level screenshot, so lock the credential for every
  // capture-adjacent event that the page can reliably receive.
  useEffect(() => {
    if (step !== 'success') {
      setScreenshotShielded(false);
      return;
    }
    const showShield = () => {
      setQrToken('');
      setQrExpiresAt(0);
      setQrRefreshAt(0);
      setScreenshotShielded(true);
    };
    const onKey = (e: KeyboardEvent) => {
      // PrintScreen, Win+Shift+S, Cmd+Shift+4/5, Ctrl+Shift+S
      const key = e.key.toLowerCase();
      if (e.key === 'PrintScreen' || (e.metaKey && e.shiftKey && (key === '4' || key === '5' || key === 's')) || (e.ctrlKey && e.shiftKey && key === 's')) {
        showShield();
      }
    };
    const onVisibility = () => { if (document.hidden) showShield(); };
    const onWindowBlur = () => showShield();
    window.addEventListener('keydown', onKey);
    window.addEventListener('blur', onWindowBlur);
    window.addEventListener('pagehide', showShield);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('blur', onWindowBlur);
      window.removeEventListener('pagehide', showShield);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [step]);

  useEffect(() => {
    if (captchaOk) return; // paused after verification
    if (countdown > 0) { const t = setTimeout(() => setCountdown(countdown - 1), 1000); return () => clearTimeout(t); }
    else generateCaptcha();
  }, [countdown, captchaOk]);

  const refreshTicketQr = useCallback(async (): Promise<boolean> => {
    if (!ticketId || (!ticketAccessToken && !verifyCode)) return false;
    try {
      const result = ticketAccessToken
        ? await fetchTicketQr({ ticketId, ticketAccessToken })
        : await fetchTicketQr({
          ticketId,
          name: lookupForm.name,
          phone: lookupForm.phone,
          idNumber: lookupForm.idNumber,
          verifyCode,
        });
      setQrToken(result.token);
      setQrExpiresAt(result.expiresAt || 0);
      const refreshAfterMs = result.refreshAfterMs === null ? 0 : Math.max(result.refreshAfterMs, 250);
      if (refreshAfterMs) setQrRefreshAt(Date.now() + refreshAfterMs);
      else setQrRefreshAt(0);
      if (result.verifyCode) setVerifyCode(result.verifyCode);
      setQrTimestamp(Date.now());
      setError('');
      return true;
    } catch (error) {
      setQrToken('');
      setQrExpiresAt(0);
      setQrRefreshAt(0);
      if (isGuestAccessRejected(error)) {
        invalidateGuestAccess();
      } else {
        setQrRefreshAt(Date.now() + 2_000);
        setError('二维码刷新失败，正在等待网络恢复');
      }
      return false;
    }
  }, [ticketId, ticketAccessToken, verifyCode, lookupForm.name, lookupForm.phone, lookupForm.idNumber, invalidateGuestAccess]);

  const restoreShieldedCredential = useCallback(async () => {
    setShieldRestoring(true);
    try {
      const restored = await refreshTicketQr();
      if (restored) setScreenshotShielded(false);
    } finally {
      setShieldRestoring(false);
    }
  }, [refreshTicketQr]);

  // QR refresh is server-issued and expires with the configured interval.
  useEffect(() => {
    if (step !== 'success' || notYet || restoringGuestTicket || screenshotShielded) return;
    void refreshTicketQr();
  }, [step, notYet, restoringGuestTicket, refreshTicketQr]);

  useEffect(() => {
    if (step !== 'success' || !qrAutoRefreshEnabled || !qrRefreshAt || notYet || restoringGuestTicket || screenshotShielded) return;
    const delay = Math.max(qrRefreshAt - Date.now(), 250);
    const timer = window.setTimeout(() => { void refreshTicketQr(); }, delay);
    return () => window.clearTimeout(timer);
  }, [step, qrAutoRefreshEnabled, qrRefreshAt, notYet, restoringGuestTicket, screenshotShielded, refreshTicketQr]);

  const cooldownActive = useRef(false);
  const cooldownIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const cooldownDeadlineRef = useRef<string | null>(null);

  useEffect(() => {
    if (step !== 'success' || !qrAutoRefreshEnabled || !qrRefreshAt || notYet || restoringGuestTicket || screenshotShielded) {
      setQrSecondsRemaining(0);
      return;
    }
    const updateQrCountdown = () => setQrSecondsRemaining(Math.max(Math.ceil((qrRefreshAt - Date.now()) / 1_000), 0));
    updateQrCountdown();
    const timer = window.setInterval(updateQrCountdown, 250);
    return () => window.clearInterval(timer);
  }, [step, qrAutoRefreshEnabled, qrRefreshAt, notYet, restoringGuestTicket, screenshotShielded]);

  const clearCooldownTimer = useCallback(() => {
    if (cooldownIntervalRef.current) {
      clearInterval(cooldownIntervalRef.current);
      cooldownIntervalRef.current = null;
    }
  }, []);

  const resumeMultiEntryQr = useCallback(() => {
    cooldownActive.current = false;
    cooldownDeadlineRef.current = null;
    clearCooldownTimer();
    setCooldownRemaining(0);
    setStatusChecking(false);
    setTicketStatus('pending');
    void refreshTicketQr();
  }, [clearCooldownTimer, refreshTicketQr]);

  const syncMultiEntryCooldown = useCallback((cooldownEndsAt?: string | null) => {
    const remaining = cooldownRemainingSeconds(cooldownEndsAt);
    if (!cooldownEndsAt || remaining <= 0) {
      resumeMultiEntryQr();
      return false;
    }

    cooldownActive.current = true;
    setStatusChecking(false);
    setTicketStatus('entered');
    setCooldownRemaining(remaining);
    if (cooldownDeadlineRef.current === cooldownEndsAt && cooldownIntervalRef.current) return true;

    clearCooldownTimer();
    cooldownDeadlineRef.current = cooldownEndsAt;
    const tick = () => {
      const seconds = cooldownRemainingSeconds(cooldownDeadlineRef.current);
      setCooldownRemaining(seconds);
      if (seconds <= 0) resumeMultiEntryQr();
    };
    cooldownIntervalRef.current = setInterval(tick, 1000);
    return true;
  }, [clearCooldownTimer, resumeMultiEntryQr]);

  const syncMultiEntryCooldownRef = useRef(syncMultiEntryCooldown);
  useEffect(() => {
    syncMultiEntryCooldownRef.current = syncMultiEntryCooldown;
  }, [syncMultiEntryCooldown]);

  const pollStatus = useCallback(async () => {
    if (!ticketId || cooldownActive.current) return;
    try {
      const res = ticketAccessToken
        ? await checkTicketStatus(ticketId, { ticketAccessToken })
        : await checkTicketStatus(ticketId, { idNumber: lookupForm.idNumber, verifyCode });
      if (res.status === 'pending') {
        setTicketStatus('pending');
        setStatusChecking(false);
        setCooldownRemaining(0);
        return;
      }
      if (res.status === 'entered') {
        if (ticketEntryMode === 'single') {
          setTicketStatus('entered');
          return;
        }
        syncMultiEntryCooldown(res.cooldownEndsAt);
      }
    } catch (error) {
      if (isGuestAccessRejected(error)) invalidateGuestAccess();
    }
  }, [ticketId, ticketAccessToken, ticketEntryMode, lookupForm.idNumber, verifyCode, syncMultiEntryCooldown, invalidateGuestAccess]);

  useEffect(() => {
    if (step !== 'success' || !ticketId || notYet) return;
    const iv = setInterval(pollStatus, 3000);
    return () => clearInterval(iv);
  }, [step, ticketId, pollStatus, notYet]);

  useEffect(() => {
    if (!eventId || restoredSessionRef.current) return;
    restoredSessionRef.current = true;
    const session = readGuestTicketSession(eventId);
    if (!session) return;
    let cancelled = false;

    setRestoringGuestTicket(true);
    setTicketId(session.ticketId);
    setTicketAccessToken(session.accessToken);
    setTicketAccessExpiresAt(session.expiresAt);
    setTicketLocal(session.ticketNumber || '');
    setTicketEntryMode(session.entryMode);
    setEntryDate(session.entryDate);
    setEntryDateEnd(session.entryDateEnd || '');
    setQrToken('');
    setQrExpiresAt(0);
    setQrRefreshAt(0);

    void (async () => {
      try {
        const status = await checkTicketStatus(session.ticketId, { ticketAccessToken: session.accessToken });
        const ticketPhoto = await loadTicketPhoto(session.ticketId, { ticketAccessToken: session.accessToken });
        if (cancelled) return;
        if (status.holder) setLookupForm(current => ({ ...current, ...status.holder }));
        setPhoto(ticketPhoto);
        setShowPhotoUpload(!ticketPhoto);
        if (status.status === 'entered' && session.entryMode === 'single') setTicketStatus('entered');
        else if (status.status === 'entered') syncMultiEntryCooldownRef.current(status.cooldownEndsAt);
        else setTicketStatus('pending');
        setScreenshotShielded(false);
        setStep('success');
      } catch {
        if (cancelled) return;
        clearGuestTicketSession(eventId);
        setTicketAccessToken('');
        setTicketAccessExpiresAt(0);
        setTicketId('');
        setPhoto('');
        setStep('entrance');
        setError('凭证缓存已失效，请重新验证信息');
      } finally {
        if (!cancelled) setRestoringGuestTicket(false);
      }
    })();

    return () => { cancelled = true; };
  }, [eventId]);

  useEffect(() => {
    if (!eventId || !ticketAccessExpiresAt) return;
    const delay = Math.max(ticketAccessExpiresAt - Date.now(), 0);
    const timeout = window.setTimeout(() => {
      clearGuestTicketSession(eventId);
      setStep('entrance');
      setTicketId('');
      setTicketAccessToken('');
      setTicketAccessExpiresAt(0);
      setTicketLocal('');
      setTicketStatus('pending');
      setTicketEntryMode('single');
      setEntryDate('');
      setEntryDateEnd('');
      setPhoto('');
      setQrToken('');
      setQrExpiresAt(0);
      setQrRefreshAt(0);
      setVerifyCode('');
      setCooldownRemaining(0);
      setShowPhotoUpload(false);
      cooldownActive.current = false;
      clearCooldownTimer();
      setCaptchaOk(false);
      generateCaptcha();
      setCaptchaInput('');
      setError('凭证缓存已过期，请重新验证信息');
    }, delay);
    return () => window.clearTimeout(timeout);
  }, [eventId, ticketAccessExpiresAt, clearCooldownTimer]);

  // Cleanup on unmount
  useEffect(() => {
    return clearCooldownTimer;
  }, [clearCooldownTimer]);

  if (!event) {
    return (
      <div className="min-h-screen bg-[#f5f5f7] flex items-center justify-center p-4 font-sans">
        <div className="bg-white p-8 rounded-[24px] max-w-sm w-full text-center shadow-sm border border-slate-100">
          {loading ? (
            <><Loader2 className="w-12 h-12 text-blue-500 mx-auto mb-4 animate-spin" /><h2 className="text-xl font-semibold mb-2 text-slate-900">加载中...</h2><p className="text-sm text-slate-500">正在获取活动信息</p></>
          ) : (
            <><ShieldAlert className="w-12 h-12 text-rose-500 mx-auto mb-4" /><h2 className="text-xl font-semibold mb-2 text-slate-900">链接无效</h2><p className="text-sm text-slate-500">无法找到对应的活动信息，请检查访问链接。</p></>
          )}
        </div>
      </div>
    );
  }

  const handleLookup = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    const cc = getCountryInfo(lookupForm.phoneCode || '+86');
    if (!cc.regex.test(lookupForm.phone)) { setError('请输入有效的手机号'); return; }
    if (captchaInput.toUpperCase() !== captcha) { setError('验证码错误，请重新输入'); generateCaptcha(); setCaptchaInput(''); return; }
    if (!ID_REGEX[lookupForm.idType].test(lookupForm.idNumber)) { setError('证件号码格式不正确，请检查。'); return; }

    setSubmitting(true);
    setCaptchaOk(true); // lock captcha on successful form validation
    try {
      const result = await lookupTicket({ eventId: event.id, name: lookupForm.name, phone: lookupForm.phone, phoneCode: lookupForm.phoneCode, idType: lookupForm.idType, idNumber: lookupForm.idNumber });
      setTicketId(result.ticket.id);
      setTicketAccessToken(result.ticketAccessToken);
      setTicketAccessExpiresAt(result.ticketAccessExpiresAt);
      setTicketLocal(result.ticket.ticketNumber || '');
      const mode = (result.ticket.entryMode as 'single' | 'multiple') || 'single';
      const status = (result.ticket.status as 'pending' | 'entered') || 'pending';
      // Single-entry: show actual status immediately
      if (mode === 'single') {
        setTicketStatus(status);
      } else {
        // Multi-entry: show checking state, let polling determine if new scan
        setTicketStatus('pending');
        if (status === 'entered') setStatusChecking(true);
      }
      setVerifyCode((result.ticket as any).verifyCode || '');
      setTicketEntryMode(mode);
      const ticketPhoto = result.ticket.hasPhoto
        ? await loadTicketPhoto(result.ticket.id, { ticketAccessToken: result.ticketAccessToken })
        : '';
      if (result.ticket.entryDate) setEntryDate(result.ticket.entryDate);
      if ((result.ticket as any).entryDateEnd) setEntryDateEnd((result.ticket as any).entryDateEnd);
      const entryDateEndVal = (result.ticket as any).entryDateEnd;
      const isExpired = entryDateEndVal ? today > entryDateEndVal : (result.ticket.entryMode === 'single' && result.ticket.entryDate && today > result.ticket.entryDate);
      if (isExpired) {
        setTicketEntryMode(mode);
        if (ticketPhoto) setPhoto(ticketPhoto);
        setBlockedReason('expired');
        return;
      }
      const ticketStartDate = result.ticket.entryDate || '';
      if (ticketStartDate && today < ticketStartDate) {
        if (ticketPhoto) setPhoto(ticketPhoto);
        setBlockedReason('notYet');
        return;
      }
      if (ticketPhoto) {
        setPhoto(ticketPhoto);
        storeGuestTicketSession({
          ticketId: result.ticket.id,
          eventId: event.id,
          accessToken: result.ticketAccessToken,
          expiresAt: result.ticketAccessExpiresAt,
          ticketNumber: result.ticket.ticketNumber || '',
          entryMode: mode,
          entryDate: result.ticket.entryDate || '',
          entryDateEnd: (result.ticket as any).entryDateEnd || '',
        });
        setScreenshotShielded(false);
        setStep('success');
      } else {
        setShowPhotoUpload(true);
        setError('');
      }
    } catch (err: any) {
      setError(err?.message || '未找到您的赠票信息，请确认信息是否与主办方提供的一致');
      setCaptchaOk(false);
      generateCaptcha();
      setCaptchaInput('');
    } finally {
      setSubmitting(false);
    }
  };

  const submitCurrentTicketPhoto = async () => {
    if (!ticketId || !photo) return;
    const proof = ticketAccessToken
      ? { ticketAccessToken }
      : { name: lookupForm.name, phone: lookupForm.phone, idNumber: lookupForm.idNumber, verifyCode };
    const uploadResult = await submitTicketPhoto(ticketId, photo, proof);
    setTicketAccessToken(uploadResult.ticketAccessToken);
    setTicketAccessExpiresAt(uploadResult.ticketAccessExpiresAt);
    invalidateTicketPhotoCache(ticketId);
    const storedPhoto = await loadTicketPhoto(ticketId, { ticketAccessToken: uploadResult.ticketAccessToken });
    setPhoto(storedPhoto || photo);
    setShowPhotoUpload(false);
    if (eventId) {
      storeGuestTicketSession({
        ticketId,
        eventId,
        accessToken: uploadResult.ticketAccessToken,
        expiresAt: uploadResult.ticketAccessExpiresAt,
        ticketNumber,
        entryMode: ticketEntryMode,
        entryDate,
        entryDateEnd,
      });
    }
  };

  const qrPayload = JSON.stringify({
    type: 'vip_ticket',
    id: ticketId,
    ts: qrTimestamp,
    vc: verifyCode,
    qrToken,
  });

  return (
    <div className="min-h-screen bg-[#f8fafc] text-slate-900 flex flex-col justify-center p-4 md:p-8 font-sans relative overflow-hidden selection:bg-blue-500/30">
      {/* Exit button: success page resets to form; entrance page goes to portal */}
      {step === 'success' ? (
        <button
          onClick={() => {
            if (eventId) clearGuestTicketSession(eventId);
            setStep('entrance');
            setTicketId('');
            setTicketAccessToken('');
            setTicketAccessExpiresAt(0);
            setTicketLocal('');
            setTicketStatus('pending');
            setTicketEntryMode('single');
            setEntryDate('');
            setEntryDateEnd('');
            setPhoto('');
            setBlockedReason(null);
            setQrTimestamp(Date.now());
            setQrToken('');
            setQrExpiresAt(0);
            setQrRefreshAt(0);
            setVerifyCode('');
            setCooldownRemaining(0);
            setShowPhotoUpload(false);
            cooldownActive.current = false;
            if (cooldownIntervalRef.current) { clearInterval(cooldownIntervalRef.current); cooldownIntervalRef.current = null; }
            setCaptchaOk(false);
            generateCaptcha();
            setCaptchaInput('');
          }}
          className="fixed top-4 right-4 z-50 flex items-center gap-1.5 px-4 py-2 bg-white/80 backdrop-blur rounded-full border border-slate-200 text-slate-500 hover:text-slate-700 hover:bg-white text-xs font-bold shadow-sm transition-all"
        >
          <LogOut className="w-3.5 h-3.5" /> 退出
        </button>
      ) : (
        <a href={`${systemSettings.guestPortalPath}/${eventId}`} className="fixed top-4 right-4 z-50 flex items-center gap-1.5 px-4 py-2 bg-white/80 backdrop-blur rounded-full border border-slate-200 text-slate-500 hover:text-slate-700 hover:bg-white text-xs font-bold shadow-sm transition-all">
          <LogOut className="w-3.5 h-3.5" /> 退出
        </a>
      )}
      {guestBgUrl ? (
        <>
          <div className="absolute inset-0 bg-cover bg-center opacity-[0.15]" style={{ backgroundImage: `url(${guestBgUrl})`, filter: 'blur(8px)' }}></div>
          <div className="absolute top-[-10%] left-[-10%] w-[50vw] h-[50vw] max-w-[600px] max-h-[600px] rounded-full bg-blue-400/20 mix-blend-multiply filter blur-[80px] opacity-70 animate-blob"></div>
          <div className="absolute top-[20%] right-[-10%] w-[40vw] h-[40vw] max-w-[500px] max-h-[500px] rounded-full bg-purple-400/20 mix-blend-multiply filter blur-[80px] opacity-70 animate-blob" style={{ animationDelay: '2s' }}></div>
          <div className="absolute bottom-[-20%] left-[20%] w-[60vw] h-[60vw] max-w-[700px] max-h-[700px] rounded-full bg-indigo-400/20 mix-blend-multiply filter blur-[80px] opacity-70 animate-blob" style={{ animationDelay: '4s' }}></div>
        </>
      ) : (
        <>
          <div className="absolute top-[-10%] left-[-10%] w-[50vw] h-[50vw] max-w-[600px] max-h-[600px] rounded-full bg-blue-400/20 mix-blend-multiply filter blur-[80px] opacity-70 animate-blob"></div>
          <div className="absolute top-[20%] right-[-10%] w-[40vw] h-[40vw] max-w-[500px] max-h-[500px] rounded-full bg-purple-400/20 mix-blend-multiply filter blur-[80px] opacity-70 animate-blob" style={{ animationDelay: '2s' }}></div>
          <div className="absolute bottom-[-20%] left-[20%] w-[60vw] h-[60vw] max-w-[700px] max-h-[700px] rounded-full bg-indigo-400/20 mix-blend-multiply filter blur-[80px] opacity-70 animate-blob" style={{ animationDelay: '4s' }}></div>
        </>
      )}

      <motion.div initial={{ opacity: 0, y: 30 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.6, ease: [0.16, 1, 0.3, 1] }} className="w-full relative z-10 max-w-5xl mx-auto">
        <AnimatePresence mode="wait">
          {step === 'entrance' && (
            <motion.div key="entrance" initial={{ opacity: 0, scale: 0.98 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.98, filter: 'blur(4px)' }} transition={{ duration: 0.4, ease: [0.16, 1, 0.3, 1] }} className="w-full relative flex flex-col-reverse lg:flex-row bg-white/80 backdrop-blur-2xl rounded-[32px] shadow-[0_8px_32px_rgba(0,0,0,0.04)] border border-white/60 overflow-hidden">
              <div className="flex-1 p-8 md:p-12 pb-24 lg:pb-12 relative z-10">
                <div className="mb-10 pb-6 border-b border-slate-200/50">
                  <h2 className="text-2xl sm:text-3xl font-semibold text-slate-900 tracking-tight mb-2">{systemSettings.guestPortalTitle || 'VIP 赠票通道'}</h2>
                  <p className="text-sm sm:text-base text-slate-500 font-medium">请输入主办方提供的个人信息以获取入场凭证。</p>
                </div>

                <form onSubmit={handleLookup} className="space-y-6">
                  <div className="grid grid-cols-1 md:grid-cols-[100px_1fr] items-center gap-2 md:gap-6">
                    <label className="text-[15px] font-semibold text-slate-700 md:text-right">姓名</label>
                    <input type="text" value={lookupForm.name} onChange={e => setLookupForm({...lookupForm, name: e.target.value})} className="w-full bg-slate-50/50 border border-slate-200/80 rounded-[14px] px-4 py-3.5 focus:bg-white focus:border-blue-500 focus:ring-4 focus:ring-blue-500/10 outline-none transition-all font-medium text-slate-900 placeholder:text-slate-400 text-[15px]" placeholder="主办方登记的姓名" required />
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-[100px_1fr] items-center gap-2 md:gap-6">
                    <label className="text-[15px] font-semibold text-slate-700 md:text-right">手机号码</label>
                    <div className="flex gap-2">
                      <CountryCodeSelect value={lookupForm.phoneCode || '+86'} onChange={c => setLookupForm({...lookupForm, phoneCode: c})} className="w-[82px] py-3.5 rounded-[14px] text-[15px] font-medium border-slate-200/80 bg-slate-50/50 focus:bg-white focus:border-blue-500 focus:ring-4 focus:ring-blue-500/10" />
                      <input type="tel" value={lookupForm.phone} onChange={e => setLookupForm({...lookupForm, phone: e.target.value})} className="flex-1 bg-slate-50/50 border border-slate-200/80 rounded-[14px] px-4 py-3.5 focus:bg-white focus:border-blue-500 focus:ring-4 focus:ring-blue-500/10 outline-none transition-all font-mono font-medium text-slate-900 placeholder:text-slate-400 placeholder:font-sans text-[15px]" placeholder="主办方登记的手机号" required />
                    </div>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-[100px_1fr] items-center gap-2 md:gap-6">
                    <label className="text-[15px] font-semibold text-slate-700 md:text-right">验证码</label>
                    <div className="flex gap-3">
                      <div className="flex-1 relative">
                        <input type="text" value={captchaInput} onChange={e => { if (!captchaOk) setCaptchaInput(e.target.value); }} className={`w-full bg-slate-50/50 border rounded-[14px] px-4 py-3.5 focus:bg-white focus:ring-4 outline-none transition-all font-mono font-medium text-slate-900 placeholder:text-slate-400 placeholder:font-sans text-[15px] uppercase ${captchaOk ? 'border-emerald-400 bg-emerald-50/30 text-emerald-700 pr-10' : 'border-slate-200/80 focus:border-blue-500 focus:ring-blue-500/10'}`} placeholder="输入验证码" maxLength={4} required readOnly={captchaOk} />
                        {captchaOk && <CheckCircle2 className="w-5 h-5 text-emerald-500 absolute right-3 top-1/2 -translate-y-1/2" />}
                      </div>
                      <div onClick={() => { if (!captchaOk) generateCaptcha(); }} className={`w-32 shrink-0 rounded-[14px] flex flex-col items-center justify-center relative overflow-hidden group select-none border shadow-inner transition-all ${captchaOk ? 'bg-emerald-50 border-emerald-200 cursor-default' : 'bg-blue-50 border-blue-100/50 cursor-pointer hover:bg-blue-100'}`}>
                        {captchaOk ? (
                          <CheckCircle2 className="w-7 h-7 text-emerald-500 relative z-10" />
                        ) : (
                          <span className="font-mono text-[22px] font-bold tracking-widest text-[#0071e3] relative z-10 drop-shadow-sm">{captcha}</span>
                        )}
                        <div className={`absolute bottom-0 left-0 h-1.5 w-full ${captchaOk ? 'bg-emerald-200' : 'bg-blue-200/50'}`}>
                          <div className={`h-full rounded-r-full ${captchaOk ? 'bg-emerald-500 w-full' : 'bg-[#0071e3] transition-[width] duration-1000 ease-linear'}`} style={captchaOk ? {} : { width: `${(countdown / cdSeconds) * 100}%` }}></div>
                        </div>
                        {!captchaOk && (
                          <>
                            <div className="absolute top-1.5 right-2 opacity-0 group-hover:opacity-100 transition-opacity text-[#0071e3]"><RefreshCw className="w-3.5 h-3.5" /></div>
                            <div className="absolute top-1.5 left-2 text-[10px] text-[#0071e3]/70 font-semibold font-mono">{countdown}s</div>
                          </>
                        )}
                      </div>
                    </div>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-[100px_1fr] items-center gap-2 md:gap-6">
                    <label className="text-[15px] font-semibold text-slate-700 md:text-right">证件类型</label>
                    <div className="relative">
                      <select value={lookupForm.idType} onChange={e => setLookupForm({...lookupForm, idType: e.target.value as IDType})} className="w-full bg-slate-50/50 border border-slate-200/80 rounded-[14px] px-4 py-3.5 focus:bg-white focus:border-blue-500 focus:ring-4 focus:ring-blue-500/10 outline-none transition-all font-medium text-slate-900 text-[15px] appearance-none">
                        {Object.entries(ID_LABELS).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
                      </select>
                      <div className="absolute right-4 top-1/2 -translate-y-1/2 pointer-events-none text-slate-400"><svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="m6 9 6 6 6-6"/></svg></div>
                    </div>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-[100px_1fr] items-center gap-2 md:gap-6">
                    <label className="text-[15px] font-semibold text-slate-700 md:text-right">证件号码</label>
                    <input type="text" value={lookupForm.idNumber} onChange={e => setLookupForm({...lookupForm, idNumber: e.target.value.toUpperCase()})} className="w-full bg-slate-50/50 border border-slate-200/80 rounded-[14px] px-4 py-3.5 focus:bg-white focus:border-blue-500 focus:ring-4 focus:ring-blue-500/10 outline-none transition-all font-mono font-medium text-slate-900 placeholder:text-slate-400 placeholder:font-sans text-[15px]" placeholder="主办方登记的证件号码" required />
                  </div>

                  <AnimatePresence>
                    {error && (
                      <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }} className="overflow-hidden">
                        <div className="grid grid-cols-1 md:grid-cols-[100px_1fr] items-start gap-2 md:gap-6 pt-2"><div className="hidden md:block"></div><div className="bg-rose-50/80 text-rose-600 px-4 py-3 rounded-[12px] text-[14px] font-medium flex items-center gap-2"><ShieldAlert className="w-4 h-4 shrink-0" />{error}</div></div>
                      </motion.div>
                    )}
                    {showPhotoUpload && (
                      <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} className="overflow-hidden">
                        <div className="grid grid-cols-1 md:grid-cols-[100px_1fr] items-start gap-2 md:gap-6 pt-4">
                          <label className="text-[15px] font-semibold text-slate-700 md:text-right mt-2">人像照片<br/><span className="text-[11px] font-medium text-amber-600 block mt-0.5">(必填)</span></label>
                          <div className="flex items-center gap-4 bg-slate-50/50 p-4 rounded-[16px] border border-slate-200/80">
                            <div className="w-20 h-20 rounded-xl bg-slate-100 border border-slate-200/80 flex items-center justify-center overflow-hidden shrink-0 shadow-inner">
                              {photo ? (
                                <img src={photo} alt="preview" className="w-full h-full object-cover" />
                              ) : (
                                <User className="w-8 h-8 text-slate-300" />
                              )}
                            </div>
                            <div className="flex-1">
                              <input type="file" accept="image/jpeg,image/png,image/webp,image/heic" capture="user" id="guest-photo" className="hidden" onChange={handlePhotoSelection} />
                              <label htmlFor="guest-photo" className="inline-flex items-center gap-2 px-5 py-2.5 bg-white border border-slate-200 text-slate-700 text-sm font-bold rounded-xl cursor-pointer hover:bg-slate-50 transition-colors shadow-sm active:scale-95">
                                拍照或上传正面照
                              </label>
                              <p className="text-[12px] text-slate-500 mt-2 font-medium">请拍摄清晰正面照，用于入场人脸比对</p>
                            </div>
                          </div>
                        </div>
                        {photo && (
                          <div className="grid grid-cols-1 md:grid-cols-[100px_1fr] items-start gap-2 md:gap-6 pt-3">
                            <div className="hidden md:block"></div>
                            <button
                              disabled={photoSubmitting}
                              onClick={async () => {
                                setPhotoSubmitting(true);
                                try { await submitCurrentTicketPhoto(); setStep("success"); }
                                catch (err) { setError(imageUploadRequestErrorMessage(err)); }
                                finally { setPhotoSubmitting(false); }
                              }}
                              className="px-6 py-3 bg-[#0071e3] text-white text-sm font-bold rounded-xl hover:bg-[#0077ED] transition-colors shadow-sm disabled:opacity-60"
                            >
                              {photoSubmitting ? '提交中...' : '确认并获取入场凭证'}
                            </button>
                          </div>
                        )}
                      </motion.div>
                    )}
                  </AnimatePresence>

                  {!showPhotoUpload && (
                    <div className="pt-8 flex justify-end gap-3 md:gap-4 absolute bottom-0 left-0 right-0 p-6 bg-white/80 backdrop-blur-md md:static md:bg-transparent md:p-0 md:border-none border-t border-slate-100">
                      <button type="submit" disabled={submitting} className="px-8 py-3.5 rounded-[14px] font-semibold bg-[#0071e3] text-white hover:bg-[#0077ED] active:bg-[#0061C3] active:scale-95 transition-all text-[15px] shadow-[0_4px_12px_rgba(0,113,227,0.2)] disabled:opacity-60">{submitting ? '查询中...' : '获取入场凭证'}</button>
                    </div>
                  )}
                </form>
              </div>

              <div className="w-full lg:w-[360px] shrink-0 bg-gradient-to-br from-blue-50/60 to-indigo-50/30 border-b lg:border-b-0 lg:border-l border-white/60 p-8 md:p-12 lg:p-8 flex flex-col justify-center relative overflow-hidden">
                <div className="absolute top-0 right-0 w-64 h-64 bg-blue-400/10 rounded-full blur-3xl -translate-y-1/2 translate-x-1/2 pointer-events-none"></div>
                <div className="relative z-10">
                  <div className="w-16 h-16 bg-white rounded-[20px] flex items-center justify-center text-[#0071e3] mb-6 shadow-sm border border-slate-100/50"><TicketIcon className="w-8 h-8" /></div>
                  <div className="inline-flex items-center gap-1.5 px-3 py-1 bg-white/60 border border-white/80 rounded-full mb-3 backdrop-blur-sm shadow-sm"><span className="w-2 h-2 rounded-full bg-blue-500"></span><span className="text-[12px] font-bold text-blue-800">{systemSettings.guestPortalSystemAccess || '贵宾接待服务'}</span></div>
                  <h3 className="text-xl font-semibold mb-2 text-slate-900 tracking-tight">{event.title}</h3>
                  <p className="text-[14px] text-slate-500 mb-8 leading-relaxed">请输入主办方为您登记的准确信息，验证通过后将生成专属入场二维码。</p>
                  <div className="space-y-4">
                    <div className="flex items-start gap-4"><div className="w-10 h-10 rounded-full bg-white/80 backdrop-blur shadow-sm border border-white/60 flex items-center justify-center shrink-0"><CalendarDays className="w-4 h-4 text-slate-600" /></div><div className="pt-0.5"><p className="text-[13px] text-slate-500 font-medium mb-0.5">活动日期</p><p className="text-[14px] font-semibold text-slate-800">{event.date}{event.dateEnd ? ` → ${event.dateEnd}` : ''}</p></div></div>
                    <div className="flex items-start gap-4"><div className="w-10 h-10 rounded-full bg-white/80 backdrop-blur shadow-sm border border-white/60 flex items-center justify-center shrink-0"><Clock className="w-4 h-4 text-slate-600" /></div><div className="pt-0.5"><p className="text-[13px] text-slate-500 font-medium mb-0.5">活动时间</p><p className="text-[14px] font-semibold text-slate-800">{event.time || '09:00 - 17:00'}</p></div></div>
                    <div className="flex items-start gap-4"><div className="w-10 h-10 rounded-full bg-white/80 backdrop-blur shadow-sm border border-white/60 flex items-center justify-center shrink-0"><MapPin className="w-4 h-4 text-slate-600" /></div><div className="pt-0.5"><p className="text-[13px] text-slate-500 font-medium mb-0.5">活动地点</p><p className="text-[14px] font-semibold text-slate-800">{event.location || '保利世贸博览馆'}</p></div></div>
                  </div>
                </div>
              </div>
              {restoringGuestTicket && (
                <div className="absolute inset-0 z-20 flex items-center justify-center bg-white/88 backdrop-blur-sm p-6 text-center">
                  <div>
                    <div className="w-14 h-14 rounded-full bg-blue-50 border border-blue-100 flex items-center justify-center mx-auto mb-4"><Loader2 className="w-7 h-7 text-[#0071e3] animate-spin" /></div>
                    <p className="text-base font-semibold text-slate-800">正在恢复入场凭证</p>
                    <p className="text-sm text-slate-500 mt-1.5">正在确认状态并加载照片，请稍候</p>
                  </div>
                </div>
              )}
            </motion.div>
          )}


          {step === 'success' && !blockedReason && (
            <motion.div key="success" initial={{ opacity: 0, scale: 0.96 }} animate={{ opacity: 1, scale: 1 }} transition={{ duration: 0.5, ease: [0.16, 1, 0.3, 1] }} className="mx-auto max-w-[430px] w-full">
              <div className="bg-white rounded-[24px] shadow-[0_20px_40px_rgba(0,0,0,0.08)] overflow-hidden border border-slate-100 relative">
                {/* Full-card watermark */}
                {systemSettings.ticketWatermark && (
                  <div className="absolute inset-0 pointer-events-none select-none overflow-hidden z-20" aria-hidden="true">
                    <div className="absolute -inset-12 flex -rotate-[8deg] flex-col justify-around gap-7 py-8" style={{ opacity: 0.075 }}>
                      {Array.from({ length: 5 }).map((_, i) => (
                        <div key={i} className={`flex ${i % 2 ? 'justify-end pr-1' : 'justify-start pl-3'}`}>
                          <div className="inline-flex max-w-[92%] items-center gap-2 rounded-full border border-[#0f6cbd]/30 bg-white/30 px-3 py-1.5 text-[#0f6cbd] shadow-sm backdrop-blur-[1px]">
                            <span className="max-w-[210px] truncate text-[10px] font-semibold tracking-[0.08em]">{ticketWatermarkPrimary}</span>
                            <span className="h-3 w-px shrink-0 bg-[#0f6cbd]/30" />
                            <span className="shrink-0 font-mono text-[9px] font-semibold tracking-[0.06em]">{ticketWatermarkSecondary}</span>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Header with the identity needed by the check-in operator. */}
                <div className={`px-5 py-5 relative overflow-hidden transition-colors duration-500 z-30 ${notYet ? 'bg-amber-500' : expired ? 'bg-slate-400' : ticketStatus === 'entered' && ticketEntryMode === 'single' ? 'bg-slate-400' : 'bg-[#0f6cbd]'}`}>
                  <div className="flex items-center gap-4 relative z-10">
                    <div className="w-14 h-14 rounded-full bg-white flex items-center justify-center shrink-0 shadow-lg ring-4 ring-white/20 overflow-hidden">
                      {photo ? (
                        <img src={photo} alt="avatar" className="w-full h-full object-cover" />
                      ) : (
                        <span className={`font-bold text-lg ${ticketStatus === 'entered' && ticketEntryMode === 'single' ? 'text-slate-400' : 'text-[#0f6cbd]'}`}>{lookupForm.name.charAt(0)}</span>
                      )}
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2">
                        <p className="text-white font-semibold text-lg truncate">{lookupForm.name || '已验证赠票'}</p>
                        {ticketNumber && <span className="shrink-0 px-2 py-0.5 rounded border border-white/25 text-white/75 text-[10px] font-mono">{ticketNumber}</span>}
                      </div>
                      <p className="text-white/65 text-xs mt-1">{entryDate ? entryDate.slice(5) : ''}{entryDateEnd && entryDateEnd !== entryDate ? ` - ${entryDateEnd.slice(5)}` : ''} · {ticketEntryMode === 'single' ? '单次入场' : '多次入场'}</p>
                    </div>
                    <CheckCircle2 className={`w-8 h-8 shrink-0 ${notYet ? 'text-white/50' : expired || (ticketStatus === 'entered' && ticketEntryMode === 'single') ? 'text-white/40' : 'text-white/75'}`} />
                  </div>
                  <div className="relative z-10 mt-4 pt-3.5 border-t border-white/20 space-y-2 text-xs">
                    {lookupForm.phone && <div className="flex items-center gap-2 text-white/85"><Phone className="w-3.5 h-3.5 text-white/60" /><span className="font-medium">{lookupForm.phone}</span></div>}
                    {lookupForm.idNumber && <div className="flex items-center gap-2 text-white/85"><IdCard className="w-3.5 h-3.5 text-white/60" /><span className="font-medium">{ID_LABELS[lookupForm.idType]} · {lookupForm.idNumber}</span></div>}
                    {notYet && <p className="text-white/80 font-medium">未到入场时间</p>}
                    {expired && <p className="text-white/75 font-medium">凭证已过期</p>}
                    {!notYet && !expired && ticketStatus === 'entered' && <p className="text-white/70 font-medium">{ticketEntryMode === 'multiple' ? `${cooldownRemaining}s 后刷新` : '已核销'}</p>}
                  </div>
                </div>

                {showPhotoUpload ? (
                  <div className="p-6 bg-white relative z-30">
                    <p className="text-[13px] font-semibold text-slate-400 uppercase tracking-widest mb-4">请上传人像照片</p>
                    <div className="flex items-center gap-4 bg-slate-50/50 p-4 rounded-[16px] border border-slate-200/80">
                      <div className="w-20 h-20 rounded-xl bg-slate-100 border border-slate-200/80 flex items-center justify-center overflow-hidden shrink-0 shadow-inner">
                        {photo ? (
                          <img src={photo} alt="preview" className="w-full h-full object-cover" />
                        ) : (
                          <User className="w-8 h-8 text-slate-300" />
                        )}
                      </div>
                      <div className="flex-1">
                        <input type="file" accept="image/jpeg,image/png,image/webp,image/heic" capture="user" id="guest-photo-success" className="hidden" onChange={handlePhotoSelection} />
                        <label htmlFor="guest-photo-success" className="inline-flex items-center gap-2 px-5 py-2.5 bg-white border border-slate-200 text-slate-700 text-sm font-bold rounded-xl cursor-pointer hover:bg-slate-50 transition-colors shadow-sm active:scale-95">
                          拍照或上传正面照
                        </label>
                        <p className="text-[12px] text-slate-500 mt-2 font-medium">请拍摄清晰正面照，用于入场人脸比对</p>
                      </div>
                    </div>
                    {photo && (
                      <button
                        disabled={photoSubmitting}
                        onClick={async () => {
                          setPhotoSubmitting(true);
                          try { await submitCurrentTicketPhoto(); }
                          catch (err) { setError(imageUploadRequestErrorMessage(err)); }
                          finally { setPhotoSubmitting(false); }
                        }}
                        className="mt-4 w-full px-6 py-3 bg-[#0071e3] text-white text-sm font-bold rounded-xl hover:bg-[#0077ED] transition-colors shadow-sm disabled:opacity-60"
                      >
                        {photoSubmitting ? '提交中...' : '确认并获取入场凭证'}
                      </button>
                    )}
                  </div>
                ) : (
                <>
                {/* QR Code area */}
                <div className="px-5 pt-6 pb-7 bg-white relative z-10">
                  <div className="absolute top-0 left-0 right-0 h-4 bg-[url('data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSIxMCIgaGVpZ2h0PSIxMCI+PHBhdGggZD0iTTAgMTBhNSA1IDAgMSAwIDEwIDBBNSA1IDAgMSAwIDAgMTB6IiBmaWxsPSIjZjVmNWY3Ii8+PC9zdmc+')] bg-repeat-x -mt-2"></div>
                  <div className="text-center mt-2 relative">
                    <p className="text-[13px] font-semibold text-slate-400 uppercase tracking-widest mb-1.5 mx-8">入场二维码</p>
                    {/* Entry mode — prominent */}
                    <div className="mb-4">
                      <span className={`inline-flex items-center gap-2 px-4 py-1.5 rounded-full text-sm font-black ${notYet ? 'bg-amber-100 text-amber-800 border-2 border-amber-300' : expired ? 'bg-slate-100 text-slate-500 border-2 border-slate-300' : ticketEntryMode === 'single' ? 'bg-amber-100 text-amber-800 border-2 border-amber-300' : 'bg-indigo-100 text-indigo-800 border-2 border-indigo-300'}`}>
                        <span className={`w-2.5 h-2.5 rounded-full ${notYet ? 'bg-amber-500' : expired ? 'bg-slate-400' : ticketEntryMode === 'single' ? 'bg-amber-500' : 'bg-indigo-500'}`}></span>
                        {`${entryDate ? entryDate.slice(5) : ''}${entryDateEnd && entryDateEnd !== entryDate ? '→' + entryDateEnd.slice(5) : ''} ${ticketEntryMode === 'single' ? '单次入场' : '多次入场'}`}
                      </span>
                    </div>
                    <div className="min-h-[272px] flex items-center justify-center">
                    <AnimatePresence mode="wait">
                      {notYet ? (
                        <motion.div key="notyet" initial={{ scale: 0.8, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} className="text-center">
                          <div className="w-24 h-24 bg-amber-50 rounded-full flex items-center justify-center mx-auto mb-4"><Clock className="w-12 h-12 text-amber-400" /></div>
                          <p className="text-lg font-bold text-amber-600 mb-1">未到入场时间</p>
                          <p className="text-sm text-amber-500 font-medium">入场日期: {entryDate}{entryDateEnd && entryDateEnd !== entryDate ? ` → ${entryDateEnd}` : ''}</p>
                          <p className="text-xs text-slate-400 mt-2">二维码将在入场日期当天显示</p>
                        </motion.div>
                      ) : expired ? (
                        <motion.div key="expired" initial={{ scale: 0.8, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} className="text-center">
                          <div className="w-24 h-24 bg-slate-100 rounded-full flex items-center justify-center mx-auto mb-4"><ShieldAlert className="w-12 h-12 text-slate-400" /></div>
                          <p className="text-lg font-bold text-slate-400 mb-1">已过期</p>
                          <p className="text-sm text-slate-400 font-medium">该入场日期已过，凭证已失效</p>
                        </motion.div>
                      ) : statusChecking ? (
                        <motion.div key="checking" initial={{ scale: 0.8, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} className="text-center">
                          <div className="w-24 h-24 bg-indigo-50 rounded-full flex items-center justify-center mx-auto mb-4"><Loader2 className="w-12 h-12 text-indigo-400 animate-spin" /></div>
                          <p className="text-lg font-bold text-slate-600 mb-1">待确定核销状态</p>
                          <p className="text-sm text-slate-400 font-medium">正在确认，请稍等...</p>
                        </motion.div>
                      ) : ticketStatus === 'entered' && ticketEntryMode === 'single' ? (
                        <motion.div key="scanned" initial={{ scale: 0.8, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} className="text-center">
                          <div className="w-24 h-24 bg-slate-100 rounded-full flex items-center justify-center mx-auto mb-4"><CheckCircle2 className="w-12 h-12 text-slate-400" /></div>
                          <p className="text-lg font-bold text-slate-400 mb-1">已核销</p>
                          <p className="text-sm text-slate-400 font-medium">单次入场，二维码已失效</p>
                        </motion.div>
                      ) : ticketStatus === 'entered' && ticketEntryMode === 'multiple' ? (
                        <motion.div key="cooldown" initial={{ scale: 0.8, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} className="text-center">
                          <div className="w-24 h-24 bg-slate-100 rounded-full flex items-center justify-center mx-auto mb-4"><ShieldCheck className="w-12 h-12 text-emerald-400" /></div>
                          <p className="text-lg font-bold text-slate-600 mb-1">已核销</p>
                          <p className="text-[15px] text-slate-400 font-medium mb-1">{cooldownRemaining}s 后可再次扫码</p>
                          <p className="text-[13px] text-amber-500 font-bold bg-amber-50 inline-block px-3 py-1 rounded-full border border-amber-100">多次入场 · 请稍候再试</p>
                        </motion.div>
                      ) : (
                        <motion.div key="qr" data-qr-expires-at={qrExpiresAt || undefined} initial={{ scale: 0.95, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0.8, opacity: 0, transition: { duration: 0.2 } }} className="relative z-30 text-center">
                          <div className="relative inline-flex mb-5 p-1 overflow-hidden rounded-[24px] shadow-lg group">
                            <div className="absolute inset-[-100%] animate-[spin_4s_linear_infinite] bg-[conic-gradient(from_0deg,theme(colors.indigo.400),theme(colors.emerald.400),theme(colors.amber.400),theme(colors.rose.400),theme(colors.indigo.400))] opacity-80" />
                            <div className="bg-white p-3 rounded-[20px] relative z-10 w-full h-full flex items-center justify-center m-[2px]">{qrToken ? <QRCodeSVG value={qrPayload} size={192} className="text-slate-900" /> : <div className="w-[192px] h-[192px] flex flex-col items-center justify-center gap-3 text-slate-500"><Loader2 className="w-8 h-8 animate-spin text-indigo-500" /><span className="text-sm font-medium">正在生成动态凭证</span></div>}</div>
                          </div>
                          <p className="text-[15px] text-slate-500 font-medium mb-1">请在检票口出示此二维码</p>
                          <p className="text-[13px] text-amber-600 font-semibold bg-amber-50 inline-block px-3 py-1 rounded-full border border-amber-100">{qrAutoRefreshEnabled ? (qrSecondsRemaining > 0 ? `动态码 ${qrSecondsRemaining}s · 过期截图无法核销` : '动态码刷新中 · 过期截图无法核销') : '已关闭自动刷新，请勿转发二维码'}</p>
                        </motion.div>
                      )}
                    </AnimatePresence>
                    </div>
                  </div>
                </div>
              </>
              )}
              </div>
            </motion.div>
          )}

          {screenshotShielded && (
            <div className="fixed inset-0 z-[9999] flex items-center justify-center bg-black p-8 text-center text-white">
              <div className="max-w-xs">
                <p className="text-xl font-semibold">入场凭证已锁定</p>
                <p className="mt-3 text-sm leading-6 text-white/65">为保护动态二维码，页面离开或检测到截图快捷操作后会立即隐藏凭证。</p>
                <button
                  type="button"
                  onClick={() => { void restoreShieldedCredential(); }}
                  disabled={shieldRestoring}
                  className="mt-6 inline-flex min-w-48 items-center justify-center gap-2 rounded-xl border border-white/25 bg-white/10 px-5 py-3 text-sm font-semibold text-white transition-colors hover:bg-white/15 disabled:cursor-wait disabled:opacity-60"
                >
                  {shieldRestoring ? <><Loader2 className="h-4 w-4 animate-spin" />正在获取最新二维码</> : <><RefreshCw className="h-4 w-4" />重新获取动态二维码</>}
                </button>
                <p className="mt-4 text-xs text-white/40">只有成功取得服务器签发的新二维码后，凭证才会重新显示。</p>
              </div>
            </div>
          )}

        {/* Blocked overlay - outside AnimatePresence for instant display */}
        {blockedReason && (
          <div key="blocked" className="fixed inset-0 z-[300] flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm">
              <div className="bg-white rounded-3xl shadow-2xl w-full max-w-sm overflow-hidden">
                <div className={`px-6 py-5 ${blockedReason === 'notYet' ? 'bg-amber-500' : 'bg-rose-600'}`}>
                  <div className="flex items-center gap-4">
                    <div className="w-14 h-14 rounded-full bg-white/20 flex items-center justify-center shrink-0 overflow-hidden">
                      {photo ? (
                        <img src={photo} alt="avatar" className="w-full h-full object-cover" />
                      ) : (
                        <span className="font-bold text-lg text-white/80">{lookupForm.name.charAt(0)}</span>
                      )}
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-white font-semibold text-base truncate">{lookupForm.name}</p>
                      <p className="text-white/60 text-xs mt-0.5 font-mono">{lookupForm.phone}</p>
                      <p className="text-white/50 text-[10px] font-mono mt-0.5">{ID_LABELS[lookupForm.idType]}: {lookupForm.idNumber}</p>
                    </div>
                  </div>
                </div>
                <div className="px-8 py-10 text-center">
                  <div className={`w-24 h-24 rounded-full flex items-center justify-center mx-auto mb-6 ${blockedReason === 'notYet' ? 'bg-amber-50' : 'bg-rose-50'}`}>
                    {blockedReason === 'notYet' ? (
                      <Clock className="w-12 h-12 text-amber-500" />
                    ) : (
                      <ShieldAlert className="w-12 h-12 text-rose-500" />
                    )}
                  </div>
                  <h3 className={`text-[26px] font-black mb-3 leading-tight ${blockedReason === 'notYet' ? 'text-amber-600' : 'text-slate-900'}`}>
                    {blockedReason === 'notYet' ? '未到入场时间' : '入场凭证已过期'}
                  </h3>
                  <p className="text-[15px] text-slate-500 leading-relaxed mb-2">
                    {blockedReason === 'notYet'
                      ? `入场日期为 ${entryDate}${entryDateEnd && entryDateEnd !== entryDate ? ' → ' + entryDateEnd : ''}`
                      : `入场日期 ${entryDate ? entryDate.slice(5) : ''}${entryDateEnd && entryDateEnd !== entryDate ? ' → ' + entryDateEnd.slice(5) : ''} 已过`}
                  </p>
                  <p className="text-sm text-slate-400">
                    {blockedReason === 'notYet' ? '请于入场日期当天再来' : '该凭证已失效'}
                  </p>
                  <button
                    onClick={() => {
                      setBlockedReason(null);
                      setTicketId('');
                      setTicketLocal('');
                      setTicketStatus('pending');
                      setTicketEntryMode('single');
                      setEntryDate('');
                      setEntryDateEnd('');
                      setPhoto('');
                      setCooldownRemaining(0);
                      setQrTimestamp(Date.now());
                      cooldownActive.current = false;
                      generateCaptcha();
                      setCaptchaInput('');
                      setCaptchaOk(false);
                    }}
                    className="mt-8 w-full py-3.5 rounded-xl font-bold text-sm transition-all active:scale-[0.98] bg-slate-900 text-white hover:bg-slate-800 shadow-lg shadow-slate-900/20"
                  >
                    返回重新查询
                  </button>
                </div>
              </div>
            </div>
          )}
        </AnimatePresence>
      </motion.div>

      <style>{`
        @keyframes blob {
          0% { transform: translate(0px, 0px) scale(1); }
          33% { transform: translate(30px, -50px) scale(1.1); }
          66% { transform: translate(-20px, 20px) scale(0.9); }
          100% { transform: translate(0px, 0px) scale(1); }
        }
        .animate-blob { animation: blob 7s infinite; }
      `}</style>
    </div>
  );
}
