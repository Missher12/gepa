import React, { useState } from 'react';
import { useLocation } from 'react-router';
import { useLiveRefresh } from '../utils/liveRefresh';
import { motion, AnimatePresence } from 'motion/react';
import { Search, CheckCircle2, Ticket, Plus, X, Trash2, Users, Eye, Loader2 } from 'lucide-react';
import { signeesData, verifyRecordsData, type Signee, eventsData, ID_LABELS, ID_REGEX, type IDType, systemSettings, generateHashId } from '../store';
import { cn } from '../utils/cn';
import { scheduleSave, saveNow, recordDelete, snapshotDeletedIds, restoreDeletedIds, verifyEventIdentities } from '../api';
import { confirmAction } from '../components/GlobalConfirm';
import toast from 'react-hot-toast';
import { CountryCodeSelect } from '../components/CountryCodeSelect';
import { prepareImageUpload } from '../utils/imageUploadPolicy';
import { useIdentityVerification } from '../hooks/useIdentityVerification';
import { IdentityVerificationStatus } from '../components/IdentityVerificationStatus';
import { useActiveEventId } from '../utils/activeEvent';

export default function SignInManagement() {
  const location = useLocation();
  const [globalActiveEventId] = useActiveEventId();
  const [selectedEventId, setSelectedEventId] = useState(() => new URLSearchParams(location.search).get('event') || globalActiveEventId || eventsData[0]?.id || '');
  const [signees, setSignees] = useState<Signee[]>(signeesData);
  const [search, setSearch] = useState(() => new URLSearchParams(location.search).get('search') || '');
  const [isMasked, setIsMasked] = useState<boolean>(systemSettings.defaultMasking);
  const [photoPreview, setPhotoPreview] = useState<string | undefined>(undefined);
  const [currentPage, setCurrentPage] = useState(1);
  const pageSize = 8;

  React.useEffect(() => {
    if (globalActiveEventId && globalActiveEventId !== selectedEventId) {
      setSelectedEventId(globalActiveEventId);
    }
  }, [globalActiveEventId]);

  useLiveRefresh(() => setSignees([...signeesData]));


  // Add User State
  const [isAddingUser, setIsAddingUser] = useState(false);
  const [viewingBoothId, setViewingBoothId] = useState<string | null>(null);
  const [formErrors, setFormErrors] = useState<Record<string, string>>({});
  const [pendingAddSubmit, setPendingAddSubmit] = useState(false);
  const [savingUser, setSavingUser] = useState(false);
  const [newUserClientRef, setNewUserClientRef] = useState(() => generateHashId('signee-check'));
  const [newUser, setNewUser] = useState<Partial<Signee>>({
    eventId: selectedEventId,
    name: '',
    phone: '',
    idType: 'idcard',
    idNumber: '',
  });
  const newUserEventId = newUser.eventId || selectedEventId;
  const newUserEvent = eventsData.find(event => event.id === newUserEventId);
  const addIdentityVerification = useIdentityVerification({
    enabled: newUserEvent?.identityVerificationEnabled === true,
    eventId: newUserEventId,
    clientRef: newUserClientRef,
    name: newUser.name || '',
    idType: (newUser.idType || 'idcard') as IDType,
    idNumber: newUser.idNumber || '',
    resetKey: newUserClientRef,
    verify: (subjects, signal) => verifyEventIdentities(newUserEventId, 'signee', subjects, signal),
  });

  React.useEffect(() => {
    if (!pendingAddSubmit) return;
    if (addIdentityVerification.status === 'failed' || addIdentityVerification.status === 'unavailable') {
      setPendingAddSubmit(false);
      setFormErrors(current => ({ ...current, idNumber: '身份信息未通过核验，请按提示修改后重试' }));
      return;
    }
    if (addIdentityVerification.status !== 'verified' && addIdentityVerification.status !== 'local_only') return;
    setPendingAddSubmit(false);
    window.setTimeout(() => document.querySelector<HTMLFormElement>('#add-signee-form')?.requestSubmit(), 0);
  }, [pendingAddSubmit, addIdentityVerification.status]);

  React.useEffect(() => {
    const params = new URLSearchParams(location.search);
    const eventId = params.get('event');
    if (eventId && eventsData.some((event) => event.id === eventId)) {
      setSelectedEventId(eventId);
      setNewUser((current) => ({ ...current, eventId }));
    }
    setSearch(params.get('search') || '');
  }, [location.search]);

  const handleToggleSignIn = async (id: string, currentStatus: string) => {
    const idx = signeesData.findIndex(s => s.id === id);
    if (idx === -1) return;
    const prevSignees = signeesData.map(s => ({ ...s }));
    const deletedSnapshot = snapshotDeletedIds();
    try {
      signeesData[idx] = { ...signeesData[idx], status: currentStatus === 'pending' ? 'signed_in' : 'pending' };
      setSignees([...signeesData]);
      await saveNow();
    } catch {
      signeesData.splice(0, signeesData.length, ...prevSignees);
      restoreDeletedIds(deletedSnapshot);
      setSignees([...prevSignees]);
      toast.error('保存失败，请检查网络');
    }
  };

  const handleDelete = async (id: string) => {
    if (!await confirmAction('确定要删除该人员登记吗？')) return;
    const idx = signeesData.findIndex(s => s.id === id);
    if (idx > -1) {
      const prevSignees = [...signeesData];
      const prevVerifyRecords = [...verifyRecordsData];
      const deletedSnapshot = snapshotDeletedIds();
      try {
        recordDelete('signees', id);
        signeesData.splice(idx, 1);
        // Cascade: remove associated verify records
        for (let i = verifyRecordsData.length - 1; i >= 0; i--) {
          if (verifyRecordsData[i].signeeId === id) {
            recordDelete('verifyRecords', verifyRecordsData[i].id);
            verifyRecordsData.splice(i, 1);
          }
        }
        setSignees([...signeesData]);
        await saveNow();
        toast.success('删除成功');
      } catch {
        signeesData.splice(0, signeesData.length, ...prevSignees);
        verifyRecordsData.splice(0, verifyRecordsData.length, ...prevVerifyRecords);
        restoreDeletedIds(deletedSnapshot);
        setSignees([...prevSignees]);
        toast.error('保存失败，请检查网络');
      }
    }
  };

  const handleAddUser = async (e: React.FormEvent) => {
    e.preventDefault();
    const errors: Record<string, string> = {};
    if (!newUser.name?.trim()) errors.name = '姓名不能为空';
    if (!newUser.phone?.trim() || !/^\d{5,15}$/.test(newUser.phone)) errors.phone = '请输入有效的手机号';
    if (!newUser.idNumber?.trim()) {
      errors.idNumber = '证件号码不能为空';
    } else if (!ID_REGEX[(newUser.idType || 'idcard') as IDType].test(newUser.idNumber.trim())) {
      errors.idNumber = '证件号码格式不正确';
    }
    
    if (Object.keys(errors).length > 0) {
      setFormErrors(errors);
      return;
    }
    
    setFormErrors({});

    const eventId = newUser.eventId || selectedEventId;
    const event = eventsData.find(evt => evt.id === eventId);
    if (event?.identityVerificationEnabled === true && (newUser.idType || 'idcard') === 'idcard') {
      const ready = addIdentityVerification.status === 'verified'
        && Boolean(addIdentityVerification.receipt)
        && Number(addIdentityVerification.expiresAt) > Date.now();
      if (!ready) {
        setPendingAddSubmit(true);
        addIdentityVerification.verifyNow();
        return;
      }
    }
    const generatedBadge = `VIP-${Date.now().toString().slice(-4)}`;

    const s: Signee = {
      id: generateHashId('usr'),
      eventId: eventId,
      name: newUser.name || '',
      phone: newUser.phone || '',
      idType: newUser.idType as IDType,
      idNumber: newUser.idNumber,
      badgeNumber: generatedBadge,
      role: '来宾',
      status: 'pending',
      ...(newUser.photo ? { photo: newUser.photo } : {}),
    };
    const prevSignees = [...signeesData];
    const deletedSnapshot = snapshotDeletedIds();
    setSavingUser(true);
    try {
      signeesData.unshift(s);
      setSignees([...signeesData]);
      await saveNow();
      setIsAddingUser(false);
      toast.success('添加成功');
      setNewUser({
        eventId: selectedEventId,
        name: '',
        phone: '',
        idType: 'idcard',
        idNumber: '',
      });
      setNewUserClientRef(generateHashId('signee-check'));
    } catch {
      signeesData.splice(0, signeesData.length, ...prevSignees);
      restoreDeletedIds(deletedSnapshot);
      setSignees([...prevSignees]);
      toast.error('保存失败，请检查网络');
    } finally {
      setSavingUser(false);
    }
  };

  const eventSignees = signees.filter(s => s.eventId === selectedEventId);

  const filtered = eventSignees.filter(s => 
    s.name.includes(search) || 
    s.phone.includes(search) || 
    (s.idNumber && s.idNumber.includes(search))
  );

  React.useEffect(() => {
    setCurrentPage(1);
  }, [search, selectedEventId]);

  const totalPages = Math.ceil(filtered.length / pageSize) || 1;
  const paginatedData = filtered.slice((currentPage - 1) * pageSize, currentPage * pageSize);

  return (
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="min-h-full lg:h-full flex flex-col w-full px-0.5 pb-4 pt-1">
      <div className="nixtio-card rounded-[24px] flex-1 overflow-hidden flex flex-col">
        {/* Toolbar */}
        <div className="p-3.5 md:p-4 border-b border-[#E6E9F5] flex flex-col md:flex-row md:items-center justify-between gap-3 md:gap-0 text-[#11131D] bg-white/85">
          <div className="flex flex-col md:flex-row md:items-center gap-3">
            <div className="md:hidden flex items-center justify-between">
              <div>
                <h1 className="text-base font-bold text-slate-900">签到管理</h1>
                <p className="mt-0.5 text-xs text-slate-500">核对登记信息并完成入场</p>
              </div>
              <span className="inline-flex items-center rounded-full bg-indigo-50 px-2.5 py-1 text-[11px] font-semibold text-indigo-600">
                现场签到
              </span>
            </div>
            <select 
              value={selectedEventId}
              onChange={(e) => {
                setSelectedEventId(e.target.value);
                setNewUser(prev => ({ ...prev, eventId: e.target.value }));
              }}
              className="min-h-11 w-full md:w-64 shrink-0 bg-[#F8F9FE] border border-[#E6E9F5] text-slate-800 focus:border-indigo-500 focus:bg-white rounded-full text-sm font-medium px-4 py-2 outline-none transition-all appearance-none cursor-pointer truncate"
            >
              {eventsData.map(e => (
                <option key={e.id} value={e.id}>{e.title}</option>
              ))}
            </select>
            <div className="relative w-full md:w-80 lg:w-96 shrink-0">
              <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
              <input 
                type="text" 
                placeholder="搜索姓名 / 手机号..." 
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="min-h-11 w-full pl-10 pr-4 py-2 bg-[#F8F9FE] border border-[#E6E9F5] text-slate-800 focus:border-indigo-500 focus:bg-white rounded-full text-sm outline-none transition-all font-medium"
              />
            </div>
          </div>
          <div className="hidden md:flex flex-wrap gap-2 items-center">
            <button 
              onClick={() => setIsAddingUser(true)}
              className="px-4 py-2 nixtio-pill-dark text-white text-xs font-semibold rounded-full transition-transform active:scale-95 flex items-center gap-1.5 shrink-0 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              添加用户
            </button>
            <div className="w-[1px] h-4 bg-slate-200 mx-1"></div>
            <div className="px-3 py-1.5 bg-slate-50 text-slate-600 text-xs font-mono font-medium rounded-lg border border-slate-200 shrink-0 min-w-[80px] text-center tabular-nums">
              总计: {eventSignees.length}
            </div>
            <div className="px-3 py-1.5 bg-emerald-50 text-emerald-600 text-xs font-mono font-medium rounded-lg border border-emerald-100 shrink-0 min-w-[90px] text-center tabular-nums">
              已签到: {eventSignees.filter(s => s.status === 'signed_in').length}
            </div>
          </div>
          <div className="md:hidden space-y-2">
            <div className="grid grid-cols-2 gap-2">
              <div className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5">
                <p className="text-[11px] font-medium text-slate-500">登记人员</p>
                <p className="mt-0.5 text-lg font-bold tabular-nums text-slate-800">{eventSignees.length}</p>
              </div>
              <div className="rounded-xl border border-emerald-100 bg-emerald-50 px-3 py-2.5">
                <p className="text-[11px] font-medium text-emerald-600">已签到</p>
                <p className="mt-0.5 text-lg font-bold tabular-nums text-emerald-700">{eventSignees.filter(s => s.status === 'signed_in').length}</p>
              </div>
            </div>
            <button
              onClick={() => setIsAddingUser(true)}
              className="min-h-11 w-full inline-flex items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 text-sm font-bold text-white shadow-sm transition-colors hover:bg-slate-800"
            >
              <Plus className="w-4 h-4" /> 添加用户
            </button>
          </div>
        </div>

        {/* Data Grid using Technical Dashboard Recipe patterns */}
        <div className="flex-1 overflow-auto bg-slate-50/50">
          {filtered.length === 0 ? (
            <div className="text-center py-12 text-slate-400 text-xs">无可显示的数据</div>
          ) : (
            <>
              {/* Mobile Cards View */}
              <div className="lg:hidden flex flex-col p-3 gap-3">
                {paginatedData.map((s, index) => {
                  const event = eventsData.find(e => e.id === s.eventId);
                  const exhibitor = s.exhibitorId ? event?.exhibitors.find(e => e.id === s.exhibitorId) : null;
                  const exhibitorSignees = s.exhibitorId ? signees.filter(signee => signee.exhibitorId === s.exhibitorId) : [];
                  const signedInCount = exhibitorSignees.filter(signee => signee.status === 'signed_in').length;

                  return (
                    <div key={`mobile-${s.id}`} className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-sm flex flex-col gap-3.5 relative">
                      <div className="flex justify-between items-start">
                        <div className="flex items-center gap-3">
                          {s.photo ? (
                            <img src={s.photo} alt="avatar" className="w-11 h-11 rounded-2xl object-cover shrink-0 border border-slate-100" onClick={() => setPhotoPreview(s.photo)} />
                          ) : (
                            <div className="w-11 h-11 rounded-2xl bg-indigo-50 flex items-center justify-center shrink-0 border border-indigo-100 font-bold text-indigo-600 text-lg">
                              {s.name.charAt(0)}
                            </div>
                          )}
                          <div className="min-w-0 flex flex-col">
                            <div className="flex items-center gap-2">
                              <span className="truncate font-bold text-slate-800 text-base">{s.name}</span>
                              <span className="shrink-0 px-2 py-0.5 rounded-md text-[10px] font-bold tracking-wider bg-slate-100 text-slate-600 border border-slate-200">
                                {systemSettings.signInPrefix}{String((currentPage - 1) * pageSize + index + 1).padStart(4, '0')}
                              </span>
                              {exhibitor?.boothNumber && (
                                <span className="shrink-0 px-1.5 py-0.5 rounded-md text-[10px] font-bold tracking-wider border border-indigo-100 text-indigo-600 bg-indigo-50">
                                  {exhibitor.boothNumber}
                                </span>
                              )}
                            </div>
                            <span className="text-xs text-slate-500 font-mono mt-0.5">{s.phone}</span>
                          </div>
                        </div>
                        <div className="flex flex-col items-end gap-2">
                          <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold tracking-wide border ${
                            s.status === 'signed_in' ? 'bg-emerald-50 text-emerald-600 border-emerald-100' : 'bg-slate-50 text-slate-500 border-slate-200'
                          }`}>
                            <div className={`w-1.5 h-1.5 rounded-full ${s.status === 'signed_in' ? 'bg-emerald-500' : 'bg-slate-400'}`} />
                            {s.status === 'signed_in' ? '已签到' : '未签到'}
                          </span>
                        </div>
                      </div>
                      
                      <div className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-2 rounded-xl border border-slate-100 bg-slate-50 px-3 py-2.5">
                        <span className="font-medium text-[11px] text-slate-500">{s.idNumber ? ID_LABELS[s.idType || 'idcard'] : '证件信息'}</span>
                        <span className="truncate text-right font-mono text-xs text-slate-700 font-semibold">{s.idNumber || '-'}</span>
                      </div>

                      <div className="flex items-center justify-between pt-3 border-t border-slate-100 mt-0.5 gap-2">
                        {exhibitor ? (
                          <button
                            onClick={() => setViewingBoothId(s.exhibitorId || null)}
                            className="min-h-11 inline-flex shrink-0 items-center justify-center gap-1.5 px-2.5 rounded-xl text-[11px] font-bold bg-indigo-50 text-indigo-600 hover:bg-indigo-100 transition-colors"
                          >
                            <Users className="w-3.5 h-3.5" />
                            {signedInCount} / {exhibitor.maxAttendees || 0}
                          </button>
                        ) : (
                          <span />
                        )}
                        <div className="flex flex-1 justify-end gap-2">
                           {s.status === 'signed_in' ? (
                             <button
                               onClick={() => handleToggleSignIn(s.id, s.status)}
                               className="min-h-11 flex-1 px-3 bg-emerald-50 text-emerald-600 hover:bg-emerald-100 border border-emerald-200 rounded-lg text-xs font-bold transition-colors flex items-center justify-center gap-1.5"
                             >
                               <CheckCircle2 className="w-3.5 h-3.5" /> 取消核销
                             </button>
                           ) : (
                             <button
                               onClick={() => handleToggleSignIn(s.id, s.status)}
                               className="min-h-11 flex-1 px-3 bg-indigo-600 text-white hover:bg-indigo-700 border border-transparent rounded-lg text-xs font-bold transition-colors flex items-center justify-center gap-1.5"
                             >
                               <Ticket className="w-3.5 h-3.5" /> 核销入场
                             </button>
                           )}
                           <button title="删除人员" onClick={() => handleDelete(s.id)} className="min-h-11 min-w-11 text-slate-400 hover:text-rose-600 bg-slate-50 hover:bg-rose-50 rounded-lg transition-colors border border-slate-100 flex items-center justify-center"><Trash2 className="w-4 h-4" /></button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Desktop Table View */}
              <table className="hidden lg:table w-full min-w-[800px] text-xs text-left table-fixed">
                <thead className="bg-white border-b border-slate-100 text-[11px] text-slate-500 font-semibold sticky top-0 z-10 tracking-wider">
                <tr>
                  <th className="px-6 py-4 font-semibold w-24">序号</th>
                  <th className="px-6 py-4 font-semibold w-24">摊位号</th>
                  <th className="px-6 py-4 font-semibold w-32">姓名</th>
                  <th className="px-6 py-4 font-semibold w-32">联系方式</th>
                  <th className="px-6 py-4 font-semibold w-72 min-w-[280px]">用户头像 & 证件类型 & 编号</th>
                  <th className="px-6 py-4 font-semibold text-center w-28">摊位人数</th>
                  <th className="px-6 py-4 font-semibold text-center w-28">状态</th>
                  <th className="px-6 py-4 font-semibold text-right w-40">操作</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100/50 bg-white shadow-sm">
                {paginatedData.map((s, index) => {
                  const event = eventsData.find(e => e.id === s.eventId);
                  const exhibitor = s.exhibitorId ? event?.exhibitors.find(e => e.id === s.exhibitorId) : null;
                  
                  const exhibitorSignees = s.exhibitorId ? signees.filter(signee => signee.exhibitorId === s.exhibitorId) : [];
                  const signedInCount = exhibitorSignees.filter(signee => signee.status === 'signed_in').length;

                  return (
                    <tr key={s.id} className="hover:bg-slate-50 transition-colors">
                      <td className="px-6 py-4">
                        <span className="px-2 py-0.5 rounded text-[11px] font-bold tracking-wider bg-slate-100 text-slate-600 border border-slate-200">
                          {systemSettings.signInPrefix}{String((currentPage - 1) * pageSize + index + 1).padStart(4, '0')}
                        </span>
                      </td>
                      <td className="px-6 py-4">
                        {exhibitor?.boothNumber ? (
                          <span className="px-2 py-0.5 rounded text-[11px] font-bold tracking-wider text-indigo-600 bg-indigo-50 border border-indigo-100">
                            {exhibitor.boothNumber}
                          </span>
                        ) : (
                          <span className="text-slate-300">-</span>
                        )}
                      </td>
                      <td className="px-6 py-4 font-semibold text-slate-800 text-xs">{s.name}</td>
                      <td className="px-6 py-4 font-mono text-slate-500 text-xs">
                        {s.phone}
                      </td>
                      <td className="px-6 py-4">
                        <div className="flex items-center gap-3">
                          {s.photo ? (
                            <img src={s.photo} alt="avatar" className="w-8 h-8 rounded-full object-cover cursor-pointer hover:ring-2 hover:ring-indigo-500 transition-all shrink-0" onClick={() => setPhotoPreview(s.photo)} />
                          ) : (
                            <div className="w-8 h-8 rounded-full bg-slate-100 flex items-center justify-center shrink-0 border border-slate-200">
                              <span className="text-[10px] text-slate-400 font-bold">无</span>
                            </div>
                          )}
                          <div className="flex flex-col gap-0.5">
                            <span className="text-[10px] text-slate-400 font-medium uppercase">{s.idNumber ? ID_LABELS[s.idType || 'idcard'] : '-'}</span>
                            <span className="font-mono text-slate-600 text-[13px]">{s.idNumber || '-'}</span>
                          </div>
                        </div>
                      </td>
                      <td className="px-6 py-4 text-center">
                        {exhibitor ? (
                          <button
                            onClick={() => setViewingBoothId(s.exhibitorId || null)}
                            className="inline-flex items-center justify-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] font-semibold bg-indigo-50 text-indigo-600 border border-indigo-100 hover:bg-indigo-100 transition-colors min-w-[72px]"
                            title="点击查看所有人员状态"
                          >
                            <Users className="w-3 h-3" />
                            {signedInCount} / {exhibitor.maxAttendees || 0}
                          </button>
                        ) : (
                          <span className="text-slate-300">-</span>
                        )}
                      </td>
                      <td className="px-6 py-4 text-center">
                        <span className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md text-[11px] font-semibold tracking-wide border ${
                          s.status === 'signed_in' ? 'bg-emerald-50 text-emerald-600 border-emerald-100' : 'bg-slate-50 text-slate-500 border-slate-200'
                        }`}>
                           <div className={`w-1.5 h-1.5 rounded-full ${s.status === 'signed_in' ? 'bg-emerald-500' : 'bg-slate-400'}`} />
                           {s.status === 'signed_in' ? '已签到' : '未签到'}
                        </span>
                      </td>
                      <td className="px-6 py-4 text-right">
                        <div className="flex justify-end gap-2">
                           {s.status === 'signed_in' ? (
                             <button
                               onClick={() => handleToggleSignIn(s.id, s.status)}
                               className="w-[84px] bg-emerald-50 text-emerald-600 hover:bg-emerald-100 border border-emerald-200 px-0 py-1.5 rounded-lg text-xs font-medium transition-colors flex items-center justify-center gap-1.5 shadow-sm shrink-0"
                             >
                               <CheckCircle2 className="w-3.5 h-3.5 shrink-0" /> 已领取
                             </button>
                           ) : (
                             <button
                               onClick={() => handleToggleSignIn(s.id, s.status)}
                               className="w-[84px] bg-indigo-600 text-white hover:bg-indigo-700 shadow-sm border border-transparent px-0 py-1.5 rounded-lg text-xs font-medium transition-colors flex items-center justify-center gap-1.5 shrink-0"
                             >
                               <Ticket className="w-3.5 h-3.5 shrink-0" /> 未领取
                             </button>
                           )}
                           <button onClick={() => handleDelete(s.id)} className="text-slate-400 hover:text-rose-600 hover:bg-rose-50 p-1.5 rounded-lg transition-colors"><Trash2 className="w-4 h-4" /></button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            </>
          )}
        </div>

        {/* Pagination */}
        {totalPages > 1 && (
          <div className="p-4 border-t border-slate-100 bg-white flex justify-between items-center text-sm">
            <span className="text-slate-500 font-medium text-xs">
              共 {filtered.length} 条数据
            </span>
            <div className="flex gap-1.5">
              <button
                onClick={() => setCurrentPage(p => Math.max(1, p - 1))}
                disabled={currentPage === 1}
                className="px-3 py-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 disabled:opacity-50 disabled:cursor-not-allowed font-medium text-xs transition-colors"
              >
                上一页
              </button>
              <div className="flex items-center px-3 font-mono text-xs font-bold text-slate-700 bg-slate-50 rounded-lg">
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

      {/* Add User Modal */}
      <AnimatePresence>
        {isAddingUser && (
          <div className="fixed inset-0 z-[200] flex items-center justify-center p-4">
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="absolute inset-0 bg-slate-900/40 backdrop-blur-sm" onClick={() => setIsAddingUser(false)} />
            <motion.div initial={{ scale: 0.95, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0.95, opacity: 0 }} className="bg-white p-6 rounded-2xl shadow-2xl w-full max-w-md relative z-[210] border border-slate-100">
              <div className="flex justify-between items-center mb-6">
                <h3 className="text-lg font-bold tracking-tight text-slate-900">添加用户登记</h3>
                <button onClick={() => setIsAddingUser(false)} className="text-slate-400 hover:text-slate-600 bg-slate-50 hover:bg-slate-100 p-1.5 rounded-full transition-colors shadow-sm"><X className="w-5 h-5" /></button>
              </div>
              
              <form id="add-signee-form" onSubmit={handleAddUser} className="space-y-4">
                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1.5">选择活动</label>
                  <select 
                    required
                    value={newUser.eventId}
                    onChange={e => setNewUser({...newUser, eventId: e.target.value})}
                    className="w-full bg-slate-50 border border-slate-200 px-3 py-2 rounded-xl focus:ring-1 focus:ring-indigo-500 focus:border-indigo-500 outline-none transition-all text-sm text-slate-800 appearance-none"
                  >
                    {eventsData.map(evt => (
                      <option key={evt.id} value={evt.id} className="bg-white">{evt.title}</option>
                    ))}
                  </select>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-bold text-slate-600 mb-1.5">主联系人姓名</label>
                    <input value={newUser.name} onChange={e => { setNewUser({...newUser, name: e.target.value}); setFormErrors({...formErrors, name: ''}); }} onBlur={addIdentityVerification.onBlur} onCompositionStart={addIdentityVerification.onCompositionStart} onCompositionEnd={addIdentityVerification.onCompositionEnd} className={cn("w-full bg-slate-50 border text-slate-800 px-3 py-2 rounded-xl focus:ring-1 outline-none transition-all text-sm", formErrors.name ? "border-rose-300 focus:border-rose-500 focus:ring-rose-500 bg-rose-50/50" : "border-slate-200 focus:border-indigo-500 focus:ring-indigo-500")} placeholder="姓名" />
                    {formErrors.name && <p className="text-[10px] text-rose-500 mt-1">{formErrors.name}</p>}
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-600 mb-1.5">手机号</label>
                    <input type="tel" value={newUser.phone} onChange={e => { setNewUser({...newUser, phone: e.target.value}); setFormErrors({...formErrors, phone: ''}); }} className={cn("w-full bg-slate-50 border text-slate-800 px-3 py-2 rounded-xl focus:ring-1 outline-none transition-all text-sm font-mono", formErrors.phone ? "border-rose-300 focus:border-rose-500 focus:ring-rose-500 bg-rose-50/50" : "border-slate-200 focus:border-indigo-500 focus:ring-indigo-500")} placeholder="13800000000" />
                    {formErrors.phone && <p className="text-[10px] text-rose-500 mt-1">{formErrors.phone}</p>}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-bold text-slate-600 mb-1.5">证件类型</label>
                    <select 
                      value={newUser.idType}
                      onChange={e => setNewUser({...newUser, idType: e.target.value as IDType})}
                      className="w-full bg-slate-50 border border-slate-200 px-3 py-2 rounded-xl focus:ring-1 focus:ring-indigo-500 focus:border-indigo-500 outline-none transition-all text-sm text-slate-800 appearance-none"
                    >
                      {Object.entries(ID_LABELS).map(([key, label]) => (
                        <option key={key} value={key} className="bg-white">{label}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-600 mb-1.5">证件号码</label>
                    <input type="text" value={newUser.idNumber} onChange={e => { setNewUser({...newUser, idNumber: e.target.value.toUpperCase()}); setFormErrors({...formErrors, idNumber: ''}); }} onBlur={addIdentityVerification.onBlur} className={cn("w-full bg-slate-50 border text-slate-800 px-3 py-2 rounded-xl focus:ring-1 outline-none transition-all text-sm font-mono", formErrors.idNumber ? "border-rose-300 focus:border-rose-500 focus:ring-rose-500 bg-rose-50/50" : "border-slate-200 focus:border-indigo-500 focus:ring-indigo-500")} placeholder="证件号" />
                    {formErrors.idNumber && <p className="text-[10px] text-rose-500 mt-1">{formErrors.idNumber}</p>}
                  </div>
                </div>
                <IdentityVerificationStatus status={addIdentityVerification.status} outcome={addIdentityVerification.outcome} />
                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1.5">照片信息 (可选)</label>
                  <div className="flex items-center gap-4">
                    <div className="w-16 h-16 rounded-2xl bg-slate-50 border border-slate-200 flex items-center justify-center overflow-hidden shrink-0">
                      {newUser.photo ? (
                        <img src={newUser.photo} alt="preview" className="w-full h-full object-cover" />
                      ) : (
                        <Users className="w-6 h-6 text-slate-300" />
                      )}
                    </div>
                    <div className="flex-1">
                      <input type="file" accept="image/*" capture="environment" id="photo-upload" className="hidden"
                        onChange={async (e) => {
                          const file = e.target.files?.[0];
                          e.target.value = '';
                          if (!file) return;
                          try {
                            const photo = await prepareImageUpload(file);
                            setNewUser(current => ({ ...current, photo }));
                          } catch (error) {
                            toast.error(error instanceof Error ? error.message : '照片处理失败，请更换图片后重试');
                          }
                        }} />
                      <label htmlFor="photo-upload" className="inline-flex items-center gap-2 px-4 py-2 bg-white border border-slate-200 text-slate-700 text-xs font-bold rounded-xl cursor-pointer hover:bg-slate-50 transition-colors shadow-sm">
                        <Eye className="w-4 h-4" /> 拍照或上传
                      </label>
                      <p className="text-[10px] text-slate-400 mt-1.5">核销员可现场拍摄用户照片用于人脸比对</p>
                    </div>
                  </div>
                </div>

                <div className="pt-4">
                  <button type="submit" disabled={pendingAddSubmit || savingUser} className="w-full bg-indigo-600 text-white px-4 py-2.5 rounded-xl font-semibold hover:bg-indigo-700 transition-colors shadow-sm disabled:opacity-60 inline-flex items-center justify-center gap-2">
                    {(pendingAddSubmit || savingUser) && <Loader2 className="w-4 h-4 animate-spin" />}
                    {savingUser ? '保存中...' : pendingAddSubmit ? '身份核验中...' : '确认添加'}
                  </button>
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Booth Users Modal */}
      <AnimatePresence>
        {viewingBoothId && (
          <div className="fixed inset-0 z-[200] flex items-center justify-center p-4">
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="absolute inset-0 bg-slate-900/40 backdrop-blur-sm" onClick={() => setViewingBoothId(null)} />
            <motion.div initial={{ scale: 0.95, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0.95, opacity: 0 }} className="bg-white p-6 rounded-2xl shadow-2xl w-full max-w-2xl relative z-[210] border border-slate-100 flex flex-col max-h-[80vh]">
              <div className="flex justify-between items-center mb-6 shrink-0">
                <h3 className="text-lg font-bold tracking-tight text-slate-900 flex items-center gap-2">
                  <Users className="w-5 h-5 text-indigo-500" />
                  摊位人员状态
                </h3>
                <button onClick={() => setViewingBoothId(null)} className="text-slate-400 hover:text-slate-600 bg-slate-50 hover:bg-slate-100 p-1.5 rounded-full transition-colors shadow-sm"><X className="w-5 h-5" /></button>
              </div>
              
              <div className="flex-1 overflow-auto rounded-xl border border-slate-100">
                <table className="w-full min-w-[800px] text-xs text-left">
                  <thead className="bg-slate-50 border-b border-slate-100 text-[11px] text-slate-500 font-semibold sticky top-0 z-10 tracking-wider">
                    <tr>
                      <th className="px-4 py-3 font-semibold">姓名</th>
                      <th className="px-4 py-3 font-semibold">联系方式</th>
                      <th className="px-4 py-3 font-semibold text-center">状态</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100/50 bg-white">
                    {signees.filter(s => s.exhibitorId === viewingBoothId).map((s) => (
                      <tr key={s.id} className="hover:bg-slate-50/50 transition-colors">
                        <td className="px-4 py-3 font-semibold text-slate-800">{s.name}</td>
                        <td className="px-4 py-3 font-mono text-slate-500">{s.phone}</td>
                        <td className="px-4 py-3 text-center">
                          <span className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md text-[11px] font-semibold tracking-wide border ${
                            s.status === 'signed_in' ? 'bg-emerald-50 text-emerald-600 border-emerald-100' : 'bg-slate-50 text-slate-500 border-slate-200'
                          }`}>
                            {s.status === 'signed_in' && <CheckCircle2 className="w-3 h-3 shrink-0" />}
                            {s.status === 'signed_in' ? '已签到' : '未签到'}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Photo Preview Modal */}
      <AnimatePresence>
        {photoPreview && (
          <div className="fixed inset-0 z-[200] flex items-center justify-center p-4">
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="absolute inset-0 bg-slate-900/60 backdrop-blur-sm" onClick={() => setPhotoPreview(undefined)} />
            <motion.div initial={{ scale: 0.95, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0.95, opacity: 0 }} className="relative z-[210]">
              <img src={photoPreview} alt="photo preview" className="max-w-full max-h-[80vh] rounded-2xl shadow-2xl" />
              <button onClick={() => setPhotoPreview(undefined)} className="absolute -top-4 -right-4 w-8 h-8 bg-white text-slate-800 rounded-full flex items-center justify-center shadow-lg hover:bg-slate-50 transition-colors">
                <X className="w-5 h-5" />
              </button>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </motion.div>
  );
}
