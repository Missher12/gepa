import React, { useState, useEffect, useRef } from 'react';
import { shouldRefreshTicketPhotos, useLiveRefresh } from '../utils/liveRefresh';
import { motion, AnimatePresence } from 'motion/react';
import { Html5Qrcode } from 'html5-qrcode';
import toast from 'react-hot-toast';
import { invalidateTicketPhotoCache, loadSettingImage, loadTicketPhoto } from '../imageLoader';
import { verifyRecordsData, type VerifyRecord, signeesData, systemSettings, eventsData, ticketsData } from '../store';
import {
  applyTicketCheckInResult,
  cleanupExpiredVerifyRecords,
  deleteVerifyRecord,
  getUserPerms,
  request,
} from '../api';
import { canConfirmResolvedScan, type ScanLookupState } from '../scanConfirmationPolicy';
import {
  evaluateVerifyRecordDeletion,
  hasVerifyRecordCleanupPermission,
  selectExpiredVerifyRecordIds,
} from '../../shared/verifyRecordCleanupPolicy';
import { confirmAction } from '../components/GlobalConfirm';
import { Camera, CheckCircle2, XCircle, Zap, Settings2, Search, ChevronDown, Eraser, Trash2 } from 'lucide-react';
import { useActiveEventId } from '../utils/activeEvent';

export default function Scan() {
  const [globalActiveEventId] = useActiveEventId();
  const [scanMode, setScanMode] = useState<'rapid' | 'normal'>('normal');
  const [selectedEventId, setSelectedEventId] = useState('');
  const [search, setSearch] = useState('');

  useEffect(() => {
    if (globalActiveEventId) {
      setSelectedEventId(globalActiveEventId);
    }
  }, [globalActiveEventId]);
  const [isConfirming, setIsConfirming] = useState(false);
  const isConfirmingRef = useRef(false);
  const handleScanRef = useRef((_t: string) => {});
  const [records, setRecords] = useState<VerifyRecord[]>(verifyRecordsData);
  const [deletingRecordId, setDeletingRecordId] = useState<string | null>(null);
  const [isCleaningExpired, setIsCleaningExpired] = useState(false);
  const [pendingScan, setPendingScan] = useState<string | null>(null);
  const [resolvedInfo, setResolvedInfo] = useState<any>(null);
  const [lookupState, setLookupState] = useState<ScanLookupState>('idle');
  const [lookupAttempt, setLookupAttempt] = useState(0);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [cameraStarting, setCameraStarting] = useState(false);
  const [cameraReady, setCameraReady] = useState(false);
  const [overlayRecord, setOverlayRecord] = useState<VerifyRecord | null>(null);
  const [scanBgUrl, setScanBgUrl] = useState(systemSettings.scanBackground || '');
  useEffect(() => { if (!systemSettings.scanBackground) loadSettingImage('scanBackground').then(u => { if (u) setScanBgUrl(u); }); }, []);
  const overlayTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => { return () => { if (overlayTimerRef.current) clearTimeout(overlayTimerRef.current); }; }, []);
  const [currentPage, setCurrentPage] = useState(1);
  const [mobileHistoryOpen, setMobileHistoryOpen] = useState(false);
  const recordsPanelRef = useRef<HTMLDivElement>(null);
  const pageSize = 8;
  const cleanupPermissions = React.useMemo(() => getUserPerms(), []);
  
  const filteredRecords = records.filter(t => 
    (!selectedEventId || t.eventId === selectedEventId) && 
    (t.name.includes(search) || t.identityInfo.includes(search) || (t.ticketNumber && t.ticketNumber.includes(search.toUpperCase())))
  );
  const recentRecords = [...records]
    .filter(record => !selectedEventId || record.eventId === selectedEventId)
    .sort((left, right) => new Date(right.time).getTime() - new Date(left.time).getTime());
  const recordCleanupState = {
    events: eventsData,
    tickets: ticketsData,
    signees: signeesData,
    verifyRecords: records,
  };
  const canManageRecordCleanup = hasVerifyRecordCleanupPermission(cleanupPermissions);
  const expiredCleanupIds = selectExpiredVerifyRecordIds(
    recordCleanupState,
    cleanupPermissions,
    selectedEventId || undefined,
  );
  const canDeleteRecord = (record: VerifyRecord) => evaluateVerifyRecordDeletion(
    recordCleanupState,
    cleanupPermissions,
    record,
  ).allowed;

  const revealMobileHistory = () => {
    setMobileHistoryOpen(true);
    requestAnimationFrame(() => recordsPanelRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
  };

  const handleDeleteRecord = async (record: VerifyRecord) => {
    if (deletingRecordId || isCleaningExpired) return;
    setDeletingRecordId(record.id);
    const confirmed = await confirmAction('确定删除这条核销记录吗？此操作不会修改票券或签到状态。');
    if (!confirmed) {
      setDeletingRecordId(null);
      return;
    }

    try {
      await deleteVerifyRecord(record.id);
      setRecords([...verifyRecordsData]);
      toast.success('核销记录已删除');
    } catch (error: any) {
      toast.error(error?.message || '删除核销记录失败');
    } finally {
      setDeletingRecordId(null);
    }
  };

  const handleCleanupExpired = async () => {
    if (isCleaningExpired || deletingRecordId || expiredCleanupIds.length === 0) return;
    setIsCleaningExpired(true);
    const confirmed = await confirmAction(
      `确定清理当前范围内的 ${expiredCleanupIds.length} 条过期核销记录吗？此操作不可撤销。`,
    );
    if (!confirmed) {
      setIsCleaningExpired(false);
      return;
    }

    try {
      const result = await cleanupExpiredVerifyRecords(selectedEventId || undefined);
      setRecords([...verifyRecordsData]);
      toast.success(result.deletedCount > 0 ? `已清理 ${result.deletedCount} 条过期记录` : '当前没有可清理的过期记录');
    } catch (error: any) {
      toast.error(error?.message || '清理过期核销记录失败');
    } finally {
      setIsCleaningExpired(false);
    }
  };

  const [scanPhotoUrls, setScanPhotoUrls] = useState<Record<string, string>>({});
  const [photoRefreshKey, setPhotoRefreshKey] = useState(0);
  const photoLoadingRef = useRef<Set<string>>(new Set());

  const scanPhotoUrlsRef = useRef(scanPhotoUrls);
  scanPhotoUrlsRef.current = scanPhotoUrls;

  const loadRecordPhoto = async (record: VerifyRecord) => {
    if (record.ticketId && !scanPhotoUrlsRef.current[record.ticketId] && !photoLoadingRef.current.has(record.ticketId)) {
      photoLoadingRef.current.add(record.ticketId);
      try {
        const url = await loadTicketPhoto(record.ticketId);
        if (url) setScanPhotoUrls(prev => ({ ...prev, [record.ticketId!]: url }));
      } finally {
        photoLoadingRef.current.delete(record.ticketId);
      }
    }
  };

  const getRecordPhoto = (record: VerifyRecord): string | undefined => {
    if (record.ticketId && scanPhotoUrls[record.ticketId]) return scanPhotoUrls[record.ticketId];
    if (record.signeeId) {
      const s = signeesData.find(s => s.id === record.signeeId);
      if (s?.photo) return s.photo;
    }
    return undefined;
  };



  
  const totalPages = Math.ceil(filteredRecords.length / pageSize) || 1;
  const paginatedRecords = filteredRecords.slice((currentPage - 1) * pageSize, currentPage * pageSize);

  useEffect(() => {
    setCurrentPage(page => Math.min(page, totalPages));
  }, [totalPages]);

  // Lazy-load photos for visible records (stable dependencies only)
  useEffect(() => {
    for (const r of paginatedRecords) {
      if (r.ticketId && !scanPhotoUrlsRef.current[r.ticketId] && !photoLoadingRef.current.has(r.ticketId)) {
        loadRecordPhoto(r);
      }
    }
  }, [currentPage, filteredRecords.length, search, selectedEventId, photoRefreshKey]);

  useEffect(() => {
    setCurrentPage(1);
  }, [search, selectedEventId]);

  const scannerRef = useRef<Html5Qrcode | null>(null);

  useLiveRefresh((event) => {
    if (shouldRefreshTicketPhotos(event)) {
      invalidateTicketPhotoCache();
      photoLoadingRef.current.clear();
      scanPhotoUrlsRef.current = {};
      setScanPhotoUrls({});
      setPhotoRefreshKey(key => key + 1);
    }
    setRecords([...verifyRecordsData]);
  });

  const lastScanTime = useRef(0);
  const selectedEventIdRef = useRef(selectedEventId);
  const scanModeRef = useRef(scanMode);
  const pendingScanRef = useRef(pendingScan);
  useEffect(() => { pendingScanRef.current = pendingScan; }, [pendingScan]);
  selectedEventIdRef.current = selectedEventId;
  scanModeRef.current = scanMode;

  const isStarting = useRef(false);
  const scannerMountedRef = useRef(false);

  const startScanner = async () => {
    const html5Qrcode = scannerRef.current;
    if (!html5Qrcode || isStarting.current || cameraReady) return;

    isStarting.current = true;
    setCameraStarting(true);
    setCameraError(null);
    try {
      await html5Qrcode.start(
        { facingMode: 'environment' },
        { fps: 10, qrbox: { width: 250, height: 250 } },
        (decodedText: string) => handleScanRef.current(decodedText),
        undefined,
      );
      if (scannerMountedRef.current) setCameraReady(true);
    } catch (error: any) {
      if (!scannerMountedRef.current) return;
      const errorText = `${error?.name || ''} ${error?.message || ''} ${String(error || '')}`;
      if (/NotAllowedError|Permission denied/i.test(errorText)) {
        setCameraError('浏览器尚未允许摄像头访问。请在地址栏的网站权限中允许摄像头，然后重新授权。');
      } else if (/NotFoundError|DevicesNotFoundError/i.test(errorText)) {
        setCameraError('没有检测到可用摄像头，请确认设备已连接。');
      } else if (/NotReadableError|TrackStartError/i.test(errorText)) {
        setCameraError('摄像头正被其他应用占用，请关闭占用后重试。');
      } else {
        setCameraError(error?.message || '摄像头启动失败，请检查设备和浏览器权限。');
      }
    } finally {
      isStarting.current = false;
      if (scannerMountedRef.current) setCameraStarting(false);
    }
  };

  useEffect(() => {
    scannerMountedRef.current = true;
    const html5Qrcode = new Html5Qrcode("reader");
    scannerRef.current = html5Qrcode;

    const startWhenAlreadyGranted = async () => {
      try {
        if (!navigator.mediaDevices?.getUserMedia || !navigator.permissions?.query) return;
        const permission = await navigator.permissions.query({ name: 'camera' as PermissionName });
        if (permission.state === 'granted') await startScanner();
        if (permission.state === 'denied' && scannerMountedRef.current) {
          setCameraError('浏览器已禁止摄像头访问。请在地址栏的网站权限中改为允许，然后重新授权。');
        }
      } catch {
        // Some browsers do not expose camera state through the Permissions API.
      }
    };

    void startWhenAlreadyGranted();

    return () => {
      scannerMountedRef.current = false;
      lastScanTime.current = 0;
      const activeScanner = scannerRef.current;
      scannerRef.current = null;
      if (activeScanner) {
        const stopDevice = async () => {
           try {
             if (activeScanner.getState() === 2 || activeScanner.getState() === 3) {
               await activeScanner.stop();
             }
             activeScanner.clear();
             const reader = document.getElementById('reader');
             if (reader) reader.replaceChildren();
           } catch (e) {}
        };
        stopDevice();
      }
    };
  }, []);

  const processScan = async (text: string) => {
    let parsedPayload: any = null;
    try {
      parsedPayload = JSON.parse(text);
    } catch {}

    if (!parsedPayload || parsedPayload.type !== 'vip_ticket' || typeof parsedPayload.id !== 'string') {
      toast.error('仅支持系统签发的动态赠票二维码');
      setPendingScan(null); pendingScanRef.current = null;
      return;
    }

    try {
      const result = await request<{ record: VerifyRecord; ticket: { id: string; status?: 'pending' | 'entered' } }>('/check-ins/tickets', {
        method: 'POST',
        body: JSON.stringify({ payload: parsedPayload, eventId: selectedEventIdRef.current || undefined }),
      });
      applyTicketCheckInResult(result.record, result.ticket);
      setRecords([...verifyRecordsData]);
      window.dispatchEvent(new Event('ticket-scanned'));
      setOverlayRecord(result.record);
      if (overlayTimerRef.current) clearTimeout(overlayTimerRef.current);
      overlayTimerRef.current = setTimeout(() => {
        setOverlayRecord(previous => previous?.id === result.record.id ? null : previous);
        overlayTimerRef.current = null;
      }, 2500);
    } catch (error: any) {
      toast.error(error?.message || '核销失败，请刷新二维码后重试');
    }
    setPendingScan(null);
    setIsConfirming(false); isConfirmingRef.current = false; pendingScanRef.current = null;
  };

  const handleScan = async (text: string) => {
    const now = Date.now();
    if (now - lastScanTime.current < 2000) return; // Prevent duplicate rapid scans

    if (scanModeRef.current === 'rapid') {
      lastScanTime.current = now;
      processScan(text);
    } else {
      if (!pendingScanRef.current) {
        lastScanTime.current = now;
        setPendingScan(text);
      }
    }
  };

  handleScanRef.current = handleScan;

  const cancelScan = () => {
    setPendingScan(null);
    setResolvedInfo(null);
    setLookupState('idle');
    pendingScanRef.current = null;
  };

  const pendingInfo = React.useMemo(() => {
    if (!pendingScan) return null;
    let parsedPayload: any = null;
    try {
      parsedPayload = JSON.parse(pendingScan);
    } catch(e) {}

    if (!parsedPayload || parsedPayload.type !== 'vip_ticket' || !parsedPayload.id) return null;
    return {
      name: 'VIP赠票',
      phone: '-',
      idType: '-',
      idNumber: parsedPayload.id,
      ticketNumber: '',
      photo: '',
      _isUnresolved: true,
    };
  }, [pendingScan]);

  // Async server lookup for unresolved vip_ticket scans
  React.useEffect(() => {
    if (!pendingScan || !pendingInfo?._isUnresolved) {
      setResolvedInfo(null);
      setLookupState('idle');
      return;
    }
    let parsed: any = null;
    try { parsed = JSON.parse(pendingScan); } catch {}
    if (!parsed?.id) {
      setLookupState('error');
      return;
    }
    const tid = parsed.id;
    let cancelled = false;
    setResolvedInfo(null);
    setLookupState('loading');
    void request<any>('/public/ticket-status', {
      method: 'POST',
      body: JSON.stringify({ ticketId: tid, include: 'full', vc: parsed.vc || '', qrToken: parsed.qrToken || '' }),
    }).then(async data => {
      if (data.forged) return { name: '二维码验证失败', phone: '-', idType: '-', idNumber: '-', ticketNumber: '', photo: '', entryMode: 'single', entryDate: '', entryDateEnd: '', status: 'failed', _isForged: true };
      if (data.notYet) return { name: '未到入场时间', phone: '-', idType: '-', idNumber: '-', ticketNumber: '', photo: '', entryMode: 'single', entryDate: data.entryDate || '', entryDateEnd: '', status: 'failed', dateWarning: 'not_yet', _isNotYet: true };
      if (data.expired) return { name: '门票已过期', phone: '-', idType: '-', idNumber: '-', ticketNumber: '', photo: '', entryMode: 'single', entryDate: '', entryDateEnd: data.entryDateEnd || '', status: 'failed', dateWarning: 'expired', _isExpired: true };
      if (!data.name && !data.id) throw new Error('Ticket details unavailable');
      const photoUrl = data.photo ? await loadTicketPhoto(tid) : '';
      if (data.photo && !photoUrl) throw new Error('Ticket photo unavailable');
      const ID_LABELS_MAP: Record<string, string> = { idcard: '身份证', passport: '护照', hk_macau_taiwan: '港澳台通行证' };
      return {
        name: data.name || 'VIP赠票',
        phone: data.phone || '-',
        idType: ID_LABELS_MAP[data.idType || 'idcard'] || data.idType || '-',
        idNumber: data.idNumber || '-',
        ticketNumber: data.ticketNumber || '',
        photo: photoUrl,
        entryMode: data.entryMode,
        entryDate: data.entryDate,
        entryDateEnd: data.entryDateEnd,
        status: data.status,
      };
    }).then(info => {
      if (cancelled) return;
      setResolvedInfo(info);
      setLookupState('ready');
    }).catch(() => {
      if (!cancelled) setLookupState('error');
    });
    return () => { cancelled = true; };
  }, [pendingScan, pendingInfo?._isUnresolved, lookupAttempt]);

  const displayInfo = resolvedInfo || pendingInfo;
  const canConfirmPendingScan = canConfirmResolvedScan(lookupState, resolvedInfo);

  const confirmScan = async () => {
    if (!canConfirmPendingScan) {
      toast.error('请等待票据信息与自拍加载完成');
      return;
    }
    if (isConfirmingRef.current) return;
    isConfirmingRef.current = true;
    setIsConfirming(true);
    try {
      if (pendingScan) await processScan(pendingScan);
    } catch {
      setIsConfirming(false);
      isConfirmingRef.current = false;
    } finally {
      setIsConfirming(false);
      isConfirmingRef.current = false;
    }
  };

  const renderIdentityInfo = (info: string) => {
    if (!info || info === '-') return <span className="text-slate-300">-</span>;
    return <span className="stat-number text-slate-700">{info}</span>;
  };

  return (
    <motion.div 
      initial={{ opacity: 0 }} 
      animate={{ opacity: 1 }} 
      className="min-h-full lg:h-full flex flex-col w-full pb-4 relative rounded-[26px] overflow-hidden"
      style={scanBgUrl ? {
        backgroundImage: `url(${scanBgUrl})`,
        backgroundSize: 'cover',
        backgroundPosition: 'center',
      } : {}}
    >
      {scanBgUrl && <div className="absolute inset-0 bg-slate-100/50 backdrop-blur-md z-0"></div>}
      <div className="flex-1 flex flex-col lg:flex-row gap-4 overflow-y-auto lg:overflow-hidden relative z-10 min-h-0">
        {/* Left: Scanner Card */}
        <div className="glass-card rounded-[26px] w-full min-h-[30rem] lg:min-h-0 lg:w-[400px] xl:w-[420px] shrink-0 bg-slate-900 border border-slate-800 flex flex-col relative shadow-xl lg:shadow-2xl overflow-hidden z-20">
          <div className="p-4 lg:p-5 border-b border-white/10 flex flex-col bg-slate-900/90 backdrop-blur-md gap-3 lg:gap-4 z-40 relative">
            <div className="flex justify-between items-center">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-indigo-500/15 border border-indigo-400/20 flex items-center justify-center">
                  <Zap className="w-4 h-4 text-indigo-300" />
                </div>
                <div>
                  <h2 className="text-sm font-bold text-white">扫码核销</h2>
                  <p className="mt-0.5 text-[11px] text-slate-400">
                    {cameraReady ? '摄像头已就绪' : cameraStarting ? '正在连接摄像头' : '等待摄像头授权'}
                  </p>
                </div>
              </div>
              <span className={`rounded-full px-2.5 py-1 text-[10px] font-semibold ${scanMode === 'rapid' ? 'bg-indigo-400/15 text-indigo-200' : 'bg-amber-400/15 text-amber-200'}`}>
                {scanMode === 'rapid' ? '快速扫描' : '确认核销'}
              </span>
            </div>

            <select
              value={selectedEventId}
              onChange={(e) => setSelectedEventId(e.target.value)}
              className="lg:hidden min-h-11 w-full appearance-none rounded-xl border border-white/10 bg-white/5 px-3 text-sm font-medium text-white outline-none transition-colors focus:border-indigo-400"
            >
              <option value="">全部活动</option>
              {eventsData.map(e => (
                <option key={e.id} value={e.id}>{e.title}</option>
              ))}
            </select>
            
            <div className="flex bg-white/[0.06] p-1 rounded-full border border-white/10 w-full relative z-10">
              <button
                onClick={() => setScanMode('rapid')}
                className={`min-h-10 flex-1 flex justify-center items-center gap-1.5 px-3 rounded-full text-xs font-semibold transition-all cursor-pointer ${
                  scanMode === 'rapid' 
                    ? 'bg-white text-[#11131D] shadow-sm' 
                    : 'text-slate-300 hover:text-white hover:bg-white/5'
                }`}
              >
                <Zap className={`w-3.5 h-3.5 ${scanMode === 'rapid' ? 'text-[#5E6FE0]' : ''}`} /> 快速扫描
              </button>
              <button
                onClick={() => setScanMode('normal')}
                className={`min-h-10 flex-1 flex justify-center items-center gap-1.5 px-3 rounded-full text-xs font-semibold transition-all cursor-pointer ${
                  scanMode === 'normal' 
                    ? 'bg-white text-[#11131D] shadow-sm' 
                    : 'text-slate-300 hover:text-white hover:bg-white/5'
                }`}
              >
                <Settings2 className={`w-3.5 h-3.5 ${scanMode === 'normal' ? 'text-[#5E6FE0]' : ''}`} /> 普通核销
              </button>
            </div>
          </div>

          <div className="flex-1 flex flex-col items-center justify-start relative overflow-y-auto bg-slate-900 pt-4 lg:pt-6">
              <div className="relative w-full h-full flex flex-col items-center px-4 lg:px-6">
                <div id="reader" className="w-full max-w-[18rem] lg:max-w-[22rem] aspect-square rounded-2xl overflow-hidden relative z-0 flex items-center justify-center bg-black border-2 border-slate-700 shadow-inner"></div>

                {!cameraReady && (
                  <div className="absolute top-0 left-1/2 z-20 flex aspect-square w-full max-w-[18rem] -translate-x-1/2 flex-col items-center justify-center rounded-2xl bg-slate-900/95 px-6 text-center lg:max-w-[22rem]">
                    {cameraStarting ? (
                      <>
                        <div className="mb-4 h-10 w-10 animate-spin rounded-full border-3 border-white/30 border-t-white"></div>
                        <p className="text-base font-bold text-white">正在请求摄像头权限</p>
                        <p className="mt-1 text-xs text-slate-400">请在浏览器提示中选择允许</p>
                      </>
                    ) : cameraError ? (
                      <>
                        <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-full border border-rose-500/20 bg-rose-500/10">
                          <XCircle className="h-6 w-6 text-rose-400" />
                        </div>
                        <h3 className="text-sm font-bold text-white">摄像头访问受限</h3>
                        <p className="mt-2 text-xs leading-5 text-slate-400">{cameraError}</p>
                        <button
                          type="button"
                          onClick={startScanner}
                          className="mt-5 inline-flex min-h-11 items-center justify-center gap-2 rounded-full bg-white px-5 text-sm font-semibold text-[#11131D] transition-colors hover:bg-[#F2F4FB] cursor-pointer shadow-md"
                        >
                          <Camera className="h-4 w-4 text-[#5E6FE0]" />
                          重新授权
                        </button>
                      </>
                    ) : (
                      <>
                        <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-full border border-white/15 bg-white/[0.08]">
                          <Camera className="h-6 w-6 text-[#C7CEFB]" />
                        </div>
                        <h3 className="text-sm font-bold text-white">启用摄像头扫码</h3>
                        <p className="mt-2 text-xs leading-5 text-slate-400">首次使用需要浏览器摄像头权限</p>
                        <button
                          type="button"
                          onClick={startScanner}
                          className="mt-5 inline-flex min-h-11 items-center justify-center gap-2 rounded-full bg-white px-5 text-sm font-semibold text-[#11131D] transition-colors hover:bg-[#F2F4FB] cursor-pointer shadow-md"
                        >
                          <Camera className="h-4 w-4 text-[#5E6FE0]" />
                          授权并启用摄像头
                        </button>
                      </>
                    )}
                  </div>
                )}
                
                {/* Scanner Target Overlay */}
                {cameraReady && <div className="absolute top-0 left-1/2 w-full max-w-[18rem] lg:max-w-[22rem] -translate-x-1/2 px-4 lg:px-6 aspect-square pointer-events-none z-10 flex flex-col items-center justify-center">
                  <div className="w-full aspect-square border-[1.5px] border-indigo-400/60 rounded-2xl relative shadow-[inset_0_0_28px_rgba(99,102,241,0.12)] overflow-hidden">
                    {/* Darker overlay outside the center (simulated by having the container bg-black above, and here just the border) */}
                    
                    {/* Corner Indicators */}
                    <div className="absolute top-0 left-0 w-7 h-7 border-t-[3px] border-l-[3px] border-indigo-300 rounded-tl-2xl"></div>
                    <div className="absolute top-0 right-0 w-7 h-7 border-t-[3px] border-r-[3px] border-indigo-300 rounded-tr-2xl"></div>
                    <div className="absolute bottom-0 left-0 w-7 h-7 border-b-[3px] border-l-[3px] border-indigo-300 rounded-bl-2xl"></div>
                    <div className="absolute bottom-0 right-0 w-7 h-7 border-b-[3px] border-r-[3px] border-indigo-300 rounded-br-2xl"></div>

                    {/* Scanning Line Animation */}
                    <div className="absolute top-0 left-0 right-0 h-32 bg-gradient-to-b from-transparent via-indigo-500/20 to-indigo-400 border-b border-indigo-300 shadow-[0_8px_16px_rgba(129,140,248,0.4)] animate-[scan_3s_ease-in-out_infinite] opacity-80"></div>
                  </div>
                </div>}
                <p className="mt-4 text-center text-xs font-medium text-slate-300">
                  {cameraReady ? '将二维码置于取景框内，即可自动核销' : '授权后即可使用摄像头扫码'}
                </p>

                <AnimatePresence>
                  {overlayRecord && (
                    <motion.div 
                      initial={{ opacity: 0, scale: 0.8, y: 20 }} 
                      animate={{ opacity: 1, scale: 1, y: 0 }} 
                      exit={{ opacity: 0, scale: 0.8, y: -20 }}
                      className="absolute inset-0 z-10 flex flex-col items-center justify-center p-4 backdrop-blur-md bg-slate-900/60 rounded-3xl"
                    >
                      <div className={`w-full p-8 rounded-3xl flex flex-col items-center justify-center text-center shadow-2xl border ${overlayRecord.status === 'success' ? 'bg-emerald-500/10 border-emerald-500/30' : 'bg-rose-500/10 border-rose-500/30'} relative overflow-hidden`}>
                        <div className={`absolute top-0 left-0 w-full h-1 ${overlayRecord.status === 'success' ? 'bg-emerald-400 shadow-[0_0_15px_rgba(52,211,153,0.8)]' : 'bg-rose-400 shadow-[0_0_15px_rgba(251,113,133,0.8)]'}`}></div>
                        <div className="absolute top-1/2 left-1/2 w-32 h-32 -translate-x-1/2 -translate-y-1/2 bg-white/5 blur-2xl rounded-full"></div>
                        
                        {overlayRecord.status === 'success' ? (
                          <div className="w-20 h-20 rounded-full bg-emerald-500/20 border border-emerald-500/40 flex items-center justify-center mb-4 shadow-[0_0_30px_rgba(52,211,153,0.2)]">
                            <CheckCircle2 className="w-10 h-10 text-emerald-400" />
                          </div>
                        ) : (
                          <div className="w-20 h-20 rounded-full bg-rose-500/20 border border-rose-500/40 flex items-center justify-center mb-4 shadow-[0_0_30px_rgba(251,113,133,0.2)]">
                            <XCircle className="w-10 h-10 text-rose-400" />
                          </div>
                        )}
                        <h3 className={`text-2xl font-bold tracking-widest mb-1 ${overlayRecord.status === 'success' ? 'text-emerald-400' : 'text-rose-400'}`}>{overlayRecord.status === 'success' ? '核销成功' : '核销拦截'}</h3>
                        <p className="font-bold text-white text-base truncate w-full mt-2">{overlayRecord.name}</p>
                        <p className={`mt-2 uppercase text-[10px] tracking-widest font-bold px-3 py-1 rounded-full border ${overlayRecord.status === 'success' ? 'bg-emerald-500/10 border-emerald-500/20 text-emerald-300' : 'bg-rose-500/10 border-rose-500/20 text-rose-300'}`}>{overlayRecord.type}</p>
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            
            <AnimatePresence>
              {pendingScan && (
                <motion.div initial={{ opacity: 0, scale: 0.95 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.95 }} className="absolute inset-0 bg-slate-900/80 backdrop-blur-md flex items-center justify-center p-4 z-20">
                  <div className="bg-slate-800 p-6 rounded-3xl border border-slate-700 w-full max-w-sm text-center shadow-2xl flex flex-col items-center">
                    <div className="w-16 h-16 bg-indigo-500/20 border border-indigo-500/40 rounded-full flex items-center justify-center text-indigo-400 mb-4 shadow-[0_0_20px_rgba(129,140,248,0.2)]">
                      <Settings2 className="w-8 h-8" />
                    </div>
                    <h3 className="text-base font-bold text-white mb-2 tracking-wider">手动确认核销</h3>
                    <p className="text-xs text-slate-400 mb-5 px-2">请核对以下人员信息是否正确</p>
                    <div className="bg-slate-900/50 w-full p-4 rounded-2xl mb-6 border border-slate-700/50 shadow-inner">
                      {lookupState === 'loading' ? (
                        <div className="flex min-h-40 flex-col items-center justify-center gap-3 text-center">
                          <div className="h-7 w-7 animate-spin rounded-full border-2 border-indigo-300 border-t-transparent" />
                          <p className="text-xs font-semibold text-indigo-200">正在加载人员资料与自拍...</p>
                        </div>
                      ) : lookupState === 'error' ? (
                        <div className="flex min-h-40 flex-col items-center justify-center gap-3 text-center">
                          <XCircle className="h-9 w-9 text-rose-400" />
                          <p className="text-sm font-bold text-rose-300">票据信息加载失败</p>
                          <p className="text-xs text-slate-400">为避免误放行，资料恢复前不能核销</p>
                          <button type="button" onClick={() => setLookupAttempt(value => value + 1)} className="rounded-lg border border-slate-600 bg-slate-800 px-3 py-2 text-xs font-bold text-white transition-colors hover:bg-slate-700">
                            重新加载
                          </button>
                        </div>
                      ) : displayInfo ? (
                        <div className="flex flex-col gap-3 text-left">
                           {displayInfo.photo ? (
                             <div className="flex justify-center mb-3">
                               <div className="w-24 h-24 rounded-2xl overflow-hidden border-2 border-indigo-500/50 shadow-lg shadow-indigo-500/20">
                                 <img src={displayInfo.photo} alt="avatar" className="w-full h-full object-cover" />
                               </div>
                             </div>
                           ) : (
                             <div className="flex justify-center mb-3">
                               <div className="w-24 h-24 rounded-2xl bg-indigo-500/20 border border-indigo-500/30 flex items-center justify-center text-4xl font-bold text-indigo-300 shadow-inner">{displayInfo.name?.charAt(0) || '?'}</div>
                             </div>
                           )}
                           <div className="flex justify-between items-center"><span className="text-slate-400 text-xs font-medium">姓名</span><span className="font-bold text-white text-[15px] truncate max-w-[150px]">{displayInfo.name}</span></div>
                           <div className="h-px w-full bg-slate-700/50"></div>
                           <div className="flex justify-between items-center"><span className="text-slate-400 text-xs font-medium">手机号</span><span className="font-mono font-semibold text-indigo-300 text-sm truncate max-w-[150px]">{displayInfo.phone}</span></div>
                           <div className="h-px w-full bg-slate-700/50"></div>
                           <div className="flex justify-between items-center"><span className="text-slate-400 text-xs font-medium">证件类型</span><span className="text-white text-sm font-medium">{displayInfo.idType || '-'}</span></div>
                           <div className="h-px w-full bg-slate-700/50"></div>
                           <div className="flex justify-between items-center"><span className="text-slate-400 text-xs font-medium">证件号码</span><span className="font-mono font-semibold text-indigo-300 text-sm truncate max-w-[150px]">{displayInfo.idNumber || '-'}</span></div>
                           {displayInfo.role && <><div className="h-px w-full bg-slate-700/50"></div><div className="flex justify-between items-center"><span className="text-slate-400 text-xs font-medium">身份</span><span className="text-white text-sm font-medium">{displayInfo.role}</span></div></>}
                           {displayInfo.entryDate && <><div className="h-px w-full bg-slate-700/50"></div><div className="flex justify-between items-center"><span className="text-slate-400 text-xs font-medium">入场日期</span><span className="font-mono text-sm font-medium text-indigo-300">{displayInfo.entryDate}{(displayInfo as any).entryDateEnd && (displayInfo as any).entryDateEnd !== displayInfo.entryDate ? ` → ${(displayInfo as any).entryDateEnd}` : ''} </span></div></>}
                           {(displayInfo.dateWarning === 'not_yet' || (displayInfo as any)._isNotYet) && <div className="bg-amber-500/15 border border-amber-500/30 rounded-xl px-3 py-2 text-center text-xs font-bold text-amber-300">未到核销时间，入场日期未到</div>}
                           {(displayInfo.dateWarning === 'expired' || (displayInfo as any)._isExpired) && <div className="bg-rose-500/15 border border-rose-500/30 rounded-xl px-3 py-2 text-center text-xs font-bold text-rose-300">已过期，入场日期已过</div>}
                        </div>
                      ) : (
                        <div className="flex items-center justify-center py-4 font-mono text-xs text-amber-400 break-all bg-amber-500/10 rounded-xl px-2">未知数据: {pendingScan}</div>
                      )}
                    </div>
                    <div className="flex gap-3 w-full">
                      <button onClick={cancelScan} className="flex-1 py-2.5 bg-slate-700 hover:bg-slate-600 text-white rounded-xl transition-colors text-xs font-bold tracking-wider">取消</button>
                      <button
                        onClick={confirmScan}
                        disabled={!canConfirmPendingScan || isConfirming}
                        className="flex-1 py-2.5 bg-indigo-600 hover:bg-indigo-500 text-white rounded-xl transition-colors shadow-[0_0_15px_rgba(79,70,229,0.4)] text-xs font-bold tracking-wider disabled:cursor-not-allowed disabled:bg-slate-600 disabled:text-slate-300 disabled:shadow-none"
                      >
                        {isConfirming ? '核销中...' : canConfirmPendingScan ? '确认核销' : '等待资料'}
                      </button>
                    </div>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
          <section className="lg:hidden border-t border-white/10 bg-white px-3 py-3 text-slate-800">
            <div className="flex items-center justify-between gap-3 px-1 pb-2">
              <div>
                <h3 className="text-sm font-bold text-slate-900">最近核销</h3>
                <p className="mt-0.5 text-[11px] text-slate-500">当前活动的最新入场记录</p>
              </div>
              <button
                type="button"
                onClick={revealMobileHistory}
                className="min-h-11 shrink-0 rounded-lg px-2 text-xs font-semibold text-indigo-600 transition-colors hover:bg-indigo-50"
              >
                查看完整记录
              </button>
            </div>
            <div className="divide-y divide-slate-100 overflow-hidden rounded-xl border border-slate-200 bg-white">
              {recentRecords.length === 0 ? (
                <div className="px-4 py-6 text-center text-xs text-slate-500">暂时没有核销记录</div>
              ) : (
                recentRecords.slice(0, 3).map(record => (
                  <div key={`recent-${record.id}`} className="flex items-center gap-3 px-3 py-3">
                    {getRecordPhoto(record) ? (
                      <img src={getRecordPhoto(record)} alt="" className="h-9 w-9 shrink-0 rounded-full border border-slate-100 object-cover" />
                    ) : (
                      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-indigo-100 bg-indigo-50 text-sm font-bold text-indigo-600">
                        {record.name.charAt(0)}
                      </div>
                    )}
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold text-slate-800">{record.name}</p>
                      <p className="mt-0.5 truncate stat-number text-[11px] text-slate-500">{record.identityInfo || record.ticketNumber || '-'}</p>
                    </div>
                    <div className="shrink-0 text-right">
                      <p className="stat-number text-[11px] text-slate-500">{new Date(record.time).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' })}</p>
                      <span className={`mt-1 inline-flex rounded-md px-1.5 py-0.5 text-[10px] font-semibold ${record.status === 'success' ? 'bg-emerald-50 text-emerald-600' : 'bg-rose-50 text-rose-600'}`}>
                        {record.status === 'success' ? '核销成功' : '未通过'}
                      </span>
                    </div>
                  </div>
                ))
              )}
            </div>
          </section>
        </div>

        {/* Right: Records */}
        <div ref={recordsPanelRef} className="nixtio-card rounded-[26px] flex flex-col relative w-full shrink-0 overflow-hidden lg:min-h-0 lg:flex-1">
          <div className="hidden lg:flex p-4 border-b border-[#E6E9F5] flex-col 2xl:flex-row 2xl:items-center justify-between gap-3 bg-white/85 text-[#11131D]">
            <div className="flex flex-col sm:flex-row sm:items-center gap-3 w-full min-w-0 2xl:flex-1">
              <select 
                value={selectedEventId}
                onChange={(e) => setSelectedEventId(e.target.value)}
                className="w-full sm:w-48 xl:w-56 shrink-0 bg-[#F8F9FE] border border-[#E6E9F5] text-slate-800 focus:border-indigo-500 focus:bg-white rounded-full text-sm font-medium px-4 py-2 outline-none transition-all appearance-none cursor-pointer truncate"
              >
                <option value="">全部活动</option>
                {eventsData.map(e => (
                  <option key={e.id} value={e.id}>{e.title}</option>
                ))}
              </select>
              <div className="relative w-full min-w-0 sm:flex-1">
                <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
                <input 
                  type="text" 
                  placeholder="搜索核销记录..." 
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  className="w-full pl-10 pr-4 py-2 bg-[#F8F9FE] border border-[#E6E9F5] text-slate-800 focus:border-indigo-500 focus:bg-white rounded-full text-sm outline-none transition-all font-medium"
                />
              </div>
            </div>
            <div className="flex flex-wrap gap-2 items-center justify-end w-full 2xl:w-auto 2xl:shrink-0">
              {canManageRecordCleanup && (
                <button
                  type="button"
                  title="清理过期记录"
                  onClick={handleCleanupExpired}
                  disabled={isCleaningExpired || Boolean(deletingRecordId) || expiredCleanupIds.length === 0}
                  className="inline-flex min-h-9 items-center justify-center gap-1.5 rounded-full border border-rose-200 bg-rose-50 px-3.5 text-xs font-semibold text-rose-600 transition-colors hover:bg-rose-100 disabled:cursor-not-allowed disabled:border-slate-200 disabled:bg-slate-50 disabled:text-slate-400"
                >
                  <Eraser className="h-3.5 w-3.5" />
                  清理过期记录 ({expiredCleanupIds.length})
                </button>
              )}
              <div className="px-3.5 py-1.5 bg-[#EEF4FF] text-[#1D4ED8] text-xs stat-number font-semibold rounded-full border border-[#CFE0FF] shrink-0 min-w-[84px] text-center">
                多次入场: {filteredRecords.filter(r => r.status === 'success' && r.mode === '多次入场').length}
              </div>
            </div>
          </div>
          <div className="lg:hidden border-b border-slate-100 bg-white p-3">
            <div className="relative">
              <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                placeholder="搜索核销记录"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="min-h-11 w-full rounded-xl border border-slate-200 bg-slate-50 pl-9 pr-4 text-sm font-medium text-slate-800 outline-none transition-all focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500"
              />
            </div>
            {canManageRecordCleanup && (
              <button
                type="button"
                title="清理过期记录"
                onClick={handleCleanupExpired}
                disabled={isCleaningExpired || Boolean(deletingRecordId) || expiredCleanupIds.length === 0}
                className="mt-2 inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 text-xs font-semibold text-rose-600 transition-colors hover:bg-rose-100 disabled:cursor-not-allowed disabled:border-slate-200 disabled:bg-slate-50 disabled:text-slate-400"
              >
                <Eraser className="h-4 w-4" />
                清理过期记录 ({expiredCleanupIds.length})
              </button>
            )}
          </div>
          <button
            type="button"
            title="展开扫码记录"
            aria-expanded={mobileHistoryOpen}
            onClick={() => setMobileHistoryOpen(open => !open)}
            className="lg:hidden min-h-11 flex items-center justify-between border-b border-slate-100 bg-slate-50 px-4 text-sm font-semibold text-slate-700 transition-colors hover:bg-slate-100"
          >
            <span>{mobileHistoryOpen ? '收起扫码记录' : `查看扫码记录 (${filteredRecords.length})`}</span>
            <ChevronDown className={`w-4 h-4 transition-transform ${mobileHistoryOpen ? 'rotate-180' : ''}`} />
          </button>
          <div className={`${mobileHistoryOpen ? 'block' : 'hidden'} lg:block flex-1 overflow-auto bg-white/50 relative`}>
            {/* Mobile Cards View */}
            <div className="lg:hidden flex flex-col p-3 gap-2.5 bg-slate-50/70">
              {paginatedRecords.length === 0 ? (
                <div className="text-center py-10 text-slate-500 text-xs bg-slate-50/50 rounded-xl">暂无扫描记录</div>
              ) : (
                paginatedRecords.map(record => (
                  <div key={record.id} className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-sm flex flex-col gap-3 relative">
                    <div className="flex justify-between items-start">
                      <div className="flex items-center gap-3">
                        {getRecordPhoto(record) ? (
                        <img src={getRecordPhoto(record)} alt="" className="w-10 h-10 rounded-full object-cover shrink-0 border border-slate-100" />
                      ) : (
                        <div className="w-10 h-10 rounded-full bg-indigo-50 border border-indigo-100 flex items-center justify-center text-indigo-600 font-bold text-sm shrink-0">
                          {record.name.charAt(0)}
                        </div>
                      )}
                        <div className="flex flex-col">
                          <div className="flex items-center gap-2">
                            <span className="font-bold text-slate-800 text-sm">{record.name}</span>
                          </div>
                          {record.ticketNumber && <span className="text-[10px] text-indigo-500 order-number font-bold mt-0.5">{record.ticketNumber}</span>}
                          
                        </div>
                      </div>
                      <div className="flex flex-col items-end gap-1.5">
                        {record.status === 'success' ? (
                          <span className="text-emerald-600 text-[10px] font-bold bg-emerald-50 px-2 py-0.5 rounded-md border border-emerald-100">成功</span>
                        ) : (
                          <span className="text-rose-600 text-[10px] font-bold bg-rose-50 px-2 py-0.5 rounded-md border border-rose-100">失败</span>
                        )}
                        <span className="text-[10px] text-slate-400 date-number">{new Date(record.time).toLocaleTimeString('zh-CN', {hour: '2-digit', minute:'2-digit', second:'2-digit'})}</span>
                      </div>
                    </div>
                    <div className="flex items-center justify-between gap-3 pt-2 border-t border-slate-50">
                      <div className="flex min-w-0 items-center gap-2">
                        <span className="truncate text-[10px] text-slate-500 font-bold bg-slate-50 px-2 py-0.5 rounded border border-slate-100">{record.operator || '系统'}</span>
                        <span className={`shrink-0 text-[10px] font-bold px-2 py-0.5 rounded border ${record.mode === '多次入场' ? 'bg-indigo-50 text-indigo-600 border-indigo-100' : 'bg-orange-50 text-orange-600 border-orange-100'}`}>
                          {record.mode === '多次入场' ? '多次' : '单次'}
                        </span>
                      </div>
                      {canDeleteRecord(record) && (
                        <button
                          type="button"
                          title="删除核销记录"
                          onClick={() => handleDeleteRecord(record)}
                          disabled={Boolean(deletingRecordId) || isCleaningExpired}
                          className="inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-xl border border-rose-200 bg-rose-50 text-rose-600 transition-colors hover:bg-rose-100 disabled:cursor-not-allowed disabled:opacity-50"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      )}
                    </div>
                  </div>
                ))
              )}
            </div>

            {/* Desktop Table View */}
            <table className="hidden lg:table w-full text-xs text-left">
              <thead className="bg-white border-b border-slate-100 text-[11px] text-slate-500 font-semibold sticky top-0 z-10 tracking-wider">
                <tr>
                  <th className="px-4 py-3.5 font-semibold whitespace-nowrap">核销信息</th>
                  <th className="px-3.5 py-3.5 font-semibold whitespace-nowrap">证件号码</th>
                  <th className="px-3 py-3.5 font-semibold text-center whitespace-nowrap">核销时间</th>
                  <th className="px-3 py-3.5 font-semibold text-center whitespace-nowrap">入场限制</th>
                  <th className="px-3 py-3.5 font-semibold text-center whitespace-nowrap">状态</th>
                  <th className="px-3 py-3.5 font-semibold text-right whitespace-nowrap">操作人</th>
                  <th className="px-3.5 py-3.5 font-semibold text-center whitespace-nowrap">操作</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100/50 bg-white">
                {paginatedRecords.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="text-center py-10 text-slate-500 text-xs bg-slate-50/50">
                      暂无扫描记录
                    </td>
                  </tr>
                ) : (
                  paginatedRecords.map(record => (
                    <tr key={record.id} className="hover:bg-slate-50 transition-colors">
                      <td className="px-4 py-3.5 whitespace-nowrap">
                        <div className="flex items-center">
                          {getRecordPhoto(record) ? (
                            <img src={getRecordPhoto(record)} alt="" className="w-8 h-8 rounded-full object-cover shrink-0 mr-2.5 border border-slate-100" />
                          ) : (
                            <div className="w-8 h-8 rounded-full bg-indigo-50 border border-indigo-100 flex items-center justify-center text-indigo-600 font-bold text-xs shrink-0 mr-2.5">
                              {record.name.charAt(0)}
                            </div>
                          )}
                          <span className="font-semibold text-slate-800 text-xs truncate max-w-[110px]">{record.name}</span>
                        </div>
                      </td>
                      <td className="px-3.5 py-3.5 whitespace-nowrap">
                        <span className="order-number text-xs text-slate-600">{record.identityInfo}</span>
                      </td>

                      <td className="px-3 py-3.5 text-xs text-slate-500 text-center date-number whitespace-nowrap">
                        {new Date(record.time).toLocaleTimeString('zh-CN', {hour: '2-digit', minute:'2-digit', second:'2-digit'})}
                      </td>
                      <td className="px-3 py-3.5 text-xs text-slate-600 text-center whitespace-nowrap">
                        <span className={`inline-flex px-2 py-0.5 rounded-md text-[11px] font-semibold tracking-wide border ${record.mode === '多次入场' ? 'bg-indigo-50 text-indigo-600 border-indigo-100' : 'bg-orange-50 text-orange-600 border-orange-100'}`}>
                           {record.mode === '多次入场' ? '多次入场' : '单次入场'}
                        </span>
                      </td>
                      <td className="px-3 py-3.5 text-center whitespace-nowrap">
                        {record.status === 'success' ? (
                          <span className="inline-flex items-center justify-center gap-1 text-emerald-600 text-[11px] font-semibold bg-emerald-50 px-2 py-0.5 rounded-md border border-emerald-100">
                            成功
                          </span>
                        ) : (
                           <span className="inline-flex items-center justify-center gap-1 text-rose-600 text-[11px] font-semibold bg-rose-50 px-2 py-0.5 rounded-md border border-rose-100">
                            失败
                          </span>
                        )}
                      </td>
                      <td className="px-3 py-3.5 text-right whitespace-nowrap">
                        <span className="text-slate-500 font-medium">
                           {record.operator || '系统'}
                        </span>
                      </td>
                      <td className="px-3.5 py-3.5 text-center whitespace-nowrap">
                        {canDeleteRecord(record) ? (
                          <button
                            type="button"
                            title="删除核销记录"
                            onClick={() => handleDeleteRecord(record)}
                            disabled={Boolean(deletingRecordId) || isCleaningExpired}
                            className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-rose-200 bg-rose-50 text-rose-600 transition-colors hover:bg-rose-100 disabled:cursor-not-allowed disabled:opacity-50"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        ) : (
                          <span className="text-slate-300">-</span>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
          
          {/* Pagination */}
          {totalPages > 1 && (
            <div className="p-4 border-t border-slate-100 bg-white flex justify-between items-center text-sm sticky bottom-0">
              <span className="text-slate-500 font-medium text-xs stat-number">
                共 {filteredRecords.length} 条记录
              </span>
              <div className="flex gap-1.5">
                <button
                  onClick={() => setCurrentPage(p => Math.max(1, p - 1))}
                  disabled={currentPage === 1}
                  className="px-3 py-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 disabled:opacity-50 disabled:cursor-not-allowed font-medium text-xs transition-colors"
                >
                  上一页
                </button>
                <div className="flex items-center px-3 stat-number text-xs font-bold text-slate-700 bg-slate-50 rounded-lg">
                  {currentPage} / {totalPages}
                </div>
                <button
                  onClick={() => setCurrentPage(p => Math.min(totalPages, p + 1))}
                  disabled={currentPage === totalPages}
                  className="px-3 py-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 disabled:opacity-50 disabled:cursor-not-allowed font-medium text-xs transition-colors"
                >
                  下一页
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </motion.div>
  );
}
