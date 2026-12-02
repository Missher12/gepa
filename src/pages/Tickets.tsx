import React, { useState } from 'react';
import { useLocation } from 'react-router';
import { shouldRefreshTicketPhotos, useLiveRefresh } from '../utils/liveRefresh';
import { motion, AnimatePresence } from 'motion/react';
import toast from 'react-hot-toast';
import { confirmAction } from '../components/GlobalConfirm';
import { Search, Plus, Trash2, Upload, X, Ticket as TicketIcon, CheckCircle2, Link as LinkIcon, Eye, EyeOff, Users, User, Pencil, MoreHorizontal, Loader2 } from 'lucide-react';
import { ticketsData, verifyRecordsData, type TicketRecord, ID_LABELS, type IDType, systemSettings, ID_REGEX, eventsData, generateHashId } from '../store';
import { cn } from '../utils/cn';
import { invalidateTicketPhotoCache, loadTicketPhoto } from '../imageLoader';
import { applyTicketCheckInResult, scheduleSave, saveNow, recordDelete, request, snapshotDeletedIds, restoreDeletedIds, verifyEventIdentities } from '../api';
import { CountryCodeSelect } from '../components/CountryCodeSelect';
import readXlsxFile from 'read-excel-file';
import { parseCsv } from '../utils/csv';
import { mapTicketImportRows } from '../utils/ticketImport';
import { businessDate, spreadsheetDate } from '../utils/businessDate';
import { prepareImageUpload } from '../utils/imageUploadPolicy';
import { useIdentityVerification } from '../hooks/useIdentityVerification';
import { IdentityVerificationStatus } from '../components/IdentityVerificationStatus';
import { useActiveEventId } from '../utils/activeEvent';

export default function Tickets() {
  const location = useLocation();
  const [globalActiveEventId] = useActiveEventId();
  const [selectedEventId, setSelectedEventId] = useState(() => new URLSearchParams(location.search).get('event') || globalActiveEventId || eventsData[0]?.id || '');

  React.useEffect(() => {
    if (globalActiveEventId && globalActiveEventId !== selectedEventId) {
      setSelectedEventId(globalActiveEventId);
      setNewTicket(prev => ({ ...prev, eventId: globalActiveEventId }));
    }
  }, [globalActiveEventId]);

  React.useEffect(() => {
    if (eventsData.length > 0 && !eventsData.find(e => e.id === selectedEventId)) {
      setSelectedEventId(eventsData[0].id);
      setNewTicket(prev => ({ ...prev, eventId: eventsData[0].id }));
    }
  }, [eventsData.length]);
  const [tickets, setTickets] = useState<TicketRecord[]>(() => {
    return ticketsData.map((t, index) => {
      if (!t.ticketNumber) {
        const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
        let id = systemSettings.ticketPrefix || 'Z';
        const arr = new Uint32Array(6);
        crypto.getRandomValues(arr);
        for (let i = 0; i < 6; i++) id += chars.charAt(arr[i] % chars.length);
        t.ticketNumber = id; // write back to store
      }
      return { ...t };
    });
  });
  const [search, setSearch] = useState(() => new URLSearchParams(location.search).get('search') || '');
  const [photoPreview, setPhotoPreview] = useState<string | undefined>(undefined);
  const [photoUrls, setPhotoUrls] = useState<Record<string, string>>({});
  const [mobileActionsOpen, setMobileActionsOpen] = useState(false);

  // Lazy-load ticket photos on mount/change
  React.useEffect(() => {
    let cancelled = false;
    (async () => {
      for (const t of tickets) {
        if (t.id && !photoUrls[t.id] && t.photo) {
          const url = await loadTicketPhoto(t.id);
          if (url && !cancelled) setPhotoUrls(prev => ({ ...prev, [t.id!]: url }));
        }
      }
    })();
    return () => { cancelled = true; };
  }, [tickets]);
  const [currentPage, setCurrentPage] = useState(1);
  const pageSize = 8;

  useLiveRefresh((event) => {
    if (shouldRefreshTicketPhotos(event)) {
      invalidateTicketPhotoCache();
      setPhotoUrls({});
    }
    setTickets([...ticketsData]);
  });

  
  const [isAddingMode, setIsAddingMode] = useState(false);
  const [formErrors, setFormErrors] = useState<Record<string, string>>({});
  const [pendingAddSubmit, setPendingAddSubmit] = useState(false);
  const [savingAddTicket, setSavingAddTicket] = useState(false);
  const [addTicketClientRef, setAddTicketClientRef] = useState(() => generateHashId('ticket-check'));
  const [identityImportProgress, setIdentityImportProgress] = useState<{ done: number; total: number } | null>(null);
  const [newTicket, setNewTicket] = useState<Partial<TicketRecord>>({
    eventId: selectedEventId,
    name: '',
    phone: '',
    phoneCode: '+86',
    idType: 'idcard',
    idNumber: '',
    entryMode: 'single',
    entryDate: '',
    entryDateEnd: '',
    entryDateMode: 'event' as any,
  });
  const newTicketEventId = newTicket.eventId || selectedEventId;
  const newTicketEvent = eventsData.find(event => event.id === newTicketEventId);
  const addIdentityVerification = useIdentityVerification({
    enabled: newTicketEvent?.identityVerificationEnabled === true,
    eventId: newTicketEventId,
    clientRef: addTicketClientRef,
    name: newTicket.name || '',
    idType: (newTicket.idType || 'idcard') as IDType,
    idNumber: newTicket.idNumber || '',
    resetKey: addTicketClientRef,
    verify: (subjects, signal) => verifyEventIdentities(newTicketEventId, 'ticket', subjects, signal),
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
    window.setTimeout(() => document.querySelector<HTMLFormElement>('#add-ticket-form')?.requestSubmit(), 0);
  }, [pendingAddSubmit, addIdentityVerification.status]);

  React.useEffect(() => {
    const params = new URLSearchParams(location.search);
    const eventId = params.get('event');
    if (eventId && eventsData.some((event) => event.id === eventId)) {
      setSelectedEventId(eventId);
      setNewTicket((current) => ({ ...current, eventId }));
    }
    setSearch(params.get('search') || '');
  }, [location.search]);

  const handleAddSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const errors: Record<string, string> = {};
    if (!newTicket.name?.trim()) errors.name = '姓名不能为空';
    if (!newTicket.phone?.trim() || !/^\d{5,15}$/.test(newTicket.phone)) errors.phone = '请输入有效的手机号';
    if (!newTicket.idNumber?.trim()) {
      errors.idNumber = '证件编号不能为空';
    } else if (newTicket.idType && !ID_REGEX[newTicket.idType].test(newTicket.idNumber)) {
      errors.idNumber = '证件编号格式不正确';
    }

    if (Object.keys(errors).length > 0) {
      setFormErrors(errors);
      return;
    }
    setFormErrors({});

    const evt = eventsData.find(e => e.id === (newTicket.eventId || selectedEventId));
    if (evt?.identityVerificationEnabled === true && (newTicket.idType || 'idcard') === 'idcard') {
      const ready = addIdentityVerification.status === 'verified'
        && Boolean(addIdentityVerification.receipt)
        && Number(addIdentityVerification.expiresAt) > Date.now();
      if (!ready) {
        setPendingAddSubmit(true);
        addIdentityVerification.verifyNow();
        return;
      }
    }
    const finalEntryDate = (newTicket as any).entryDateMode === 'event'
      ? (evt?.date || businessDate(evt?.timeZone))
      : (newTicket.entryDate || '');
    const finalEntryDateEnd = (newTicket as any).entryDateMode === 'event'
      ? (evt?.dateEnd || evt?.date || businessDate(evt?.timeZone))
      : ((newTicket as any).entryDateEnd || newTicket.entryDate || '');

    const formatted: TicketRecord = {
      id: generateHashId('tkt'),
      ticketNumber: (() => { const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; let id = systemSettings.ticketPrefix || 'Z'; const arr = new Uint32Array(6); crypto.getRandomValues(arr); for (let i = 0; i < 6; i++) id += chars.charAt(arr[i] % chars.length); return id; })(),
      eventId: newTicket.eventId || selectedEventId,
      name: newTicket.name?.trim() || '',
      phone: newTicket.phone?.trim() || '',
      phoneCode: newTicket.phoneCode || '+86',
      idNumber: newTicket.idNumber?.trim().toUpperCase() || '',
      idType: newTicket.idType as IDType,
      entryMode: newTicket.entryMode as any,
      entryDate: finalEntryDate,
      entryDateEnd: finalEntryDateEnd || finalEntryDate,
      addedAt: new Date().toISOString(),
      ...(newTicket.photo ? { photo: newTicket.photo } : {}),
    };
    const prevTickets = [...ticketsData];
    const deletedSnapshot = snapshotDeletedIds();
    setSavingAddTicket(true);
    try {
      ticketsData.unshift(formatted);
      setTickets([...ticketsData]);
      await saveNow();
      toast.success("赠票创建成功");
      setIsAddingMode(false);
      setNewTicket({ ...newTicket, name: "", phone: "", idNumber: "", entryDate: "", entryDateEnd: "", entryDateMode: "event" as any, photo: "" });
      setAddTicketClientRef(generateHashId('ticket-check'));
    } catch {
      ticketsData.splice(0, ticketsData.length, ...prevTickets);
      restoreDeletedIds(deletedSnapshot);
      setTickets([...prevTickets]);
      toast.error('保存失败，请检查网络');
    } finally {
      setSavingAddTicket(false);
    }

  };
  const handleDelete = async (id: string) => {
    if (await confirmAction('确定要删除该赠票记录吗？')) {
      const idx = ticketsData.findIndex(t => t.id === id);
      if (idx > -1) {
        const prevTickets = [...ticketsData];
        const prevVerifyRecords = [...verifyRecordsData];
        const prevPhotoUrl = photoUrls[id];
        const deletedSnapshot = snapshotDeletedIds();
        try {
          // Cascade: remove associated verify records
          for (let i = verifyRecordsData.length - 1; i >= 0; i--) {
            if (verifyRecordsData[i].ticketId === id) {
              recordDelete('verifyRecords', verifyRecordsData[i].id);
              verifyRecordsData.splice(i, 1);
            }
          }
          recordDelete('tickets', id);
          ticketsData.splice(idx, 1);
          if (photoUrls[id]) setPhotoUrls(prev => { const n = { ...prev }; delete n[id]; return n; });
          setTickets([...ticketsData]);
          await saveNow();
          toast.success('删除成功');
        } catch {
          ticketsData.splice(0, ticketsData.length, ...prevTickets);
          verifyRecordsData.splice(0, verifyRecordsData.length, ...prevVerifyRecords);
          restoreDeletedIds(deletedSnapshot);
          setTickets([...prevTickets]);
          if (prevPhotoUrl) setPhotoUrls(prev => ({ ...prev, [id]: prevPhotoUrl }));
          toast.error('保存失败，请检查网络');
        }
      }
    }
  };

  const handleToggleStatus = async (id: string, currentStatus: string | undefined) => {
    try {
      const result = await request<{ record: any; ticket: { id: string; status?: 'pending' | 'entered' } }>(`/tickets/${encodeURIComponent(id)}/entry-state`, {
        method: 'POST',
        body: JSON.stringify({ command: currentStatus === 'entered' ? 'revoke' : 'enter' }),
      });
      applyTicketCheckInResult(result.record, result.ticket);
      setTickets([...ticketsData]);
      toast.success(result.record.status === 'success' ? '入场状态已更新' : result.record.type);
    } catch (error: any) {
      toast.error(error?.message || '操作失败，请检查网络');
    }
  };

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editForm, setEditForm] = useState<Partial<TicketRecord>>({});
  const [editPhotoMode, setEditPhotoMode] = useState<'keep' | 'replace' | 'delete'>('keep');
  const [editErrors, setEditErrors] = useState<Record<string, string>>({});
  const [pendingEditSubmit, setPendingEditSubmit] = useState(false);
  const [savingEditTicket, setSavingEditTicket] = useState(false);
  const editedTicket = editingId ? ticketsData.find(ticket => ticket.id === editingId) : undefined;
  const editEventId = editedTicket?.eventId || selectedEventId;
  const editEvent = eventsData.find(event => event.id === editEventId);
  const editIdentityUnchanged = Boolean(editedTicket)
    && (editedTicket?.name || '').trim() === (editForm.name || '').trim()
    && (editedTicket?.idType || 'idcard') === (editForm.idType || 'idcard')
    && (editedTicket?.idNumber || '').trim().toUpperCase() === (editForm.idNumber || '').trim().toUpperCase();
  const editIdentityVerification = useIdentityVerification({
    enabled: editEvent?.identityVerificationEnabled === true,
    eventId: editEventId,
    clientRef: editingId || 'ticket-edit-idle',
    name: editForm.name || '',
    idType: (editForm.idType || 'idcard') as IDType,
    idNumber: editForm.idNumber || '',
    initiallyVerified: Boolean(editingId),
    resetKey: editingId || 'ticket-edit-idle',
    verify: (subjects, signal) => verifyEventIdentities(editEventId, 'ticket', subjects, signal),
  });

  React.useEffect(() => {
    if (!pendingEditSubmit) return;
    if (editIdentityVerification.status === 'failed' || editIdentityVerification.status === 'unavailable') {
      setPendingEditSubmit(false);
      setEditErrors(current => ({ ...current, idNumber: '身份信息未通过核验，请按提示修改后重试' }));
      return;
    }
    if (editIdentityVerification.status !== 'verified' && editIdentityVerification.status !== 'local_only') return;
    setPendingEditSubmit(false);
    window.setTimeout(() => document.querySelector<HTMLFormElement>('#edit-ticket-form')?.requestSubmit(), 0);
  }, [pendingEditSubmit, editIdentityVerification.status]);

  const startEdit = (t: TicketRecord) => {
    setPendingEditSubmit(false);
    setEditingId(t.id);
    setEditForm({
      name: t.name,
      phone: t.phone,
      phoneCode: t.phoneCode || '+86',
      idType: t.idType || 'idcard',
      idNumber: t.idNumber,
      entryMode: t.entryMode,
      entryDate: t.entryDate,
      entryDateEnd: (t as any).entryDateEnd || t.entryDate,
      entryDateMode: ((): 'event' | 'custom' => {
        const ev = eventsData.find((e: any) => e.id === t.eventId);
        return (ev && t.entryDate === ev.date && ((t as any).entryDateEnd || t.entryDate) === (ev.dateEnd || ev.date)) ? 'event' : 'custom';
      })() as any,
      photo: '',
    });
    setEditPhotoMode('keep');
    setEditErrors({});
  };

  const handleEditSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const errors: Record<string, string> = {};
    if (!editForm.name?.trim()) errors.name = '姓名不能为空';
    if (!editForm.phone?.trim() || !/^\d{5,15}$/.test(editForm.phone)) errors.phone = '请输入有效的手机号';
    if (!editForm.idNumber?.trim()) {
      errors.idNumber = '证件编号不能为空';
    } else if (editForm.idType && !ID_REGEX[editForm.idType].test(editForm.idNumber)) {
      errors.idNumber = '证件编号格式不正确';
    }
    if (Object.keys(errors).length > 0) {
      setEditErrors(errors);
      return;
    }
    setEditErrors({});
    if (
      editEvent?.identityVerificationEnabled === true
      && (editForm.idType || 'idcard') === 'idcard'
      && !editIdentityUnchanged
    ) {
      const ready = editIdentityVerification.status === 'verified'
        && Boolean(editIdentityVerification.receipt)
        && Number(editIdentityVerification.expiresAt) > Date.now();
      if (!ready) {
        setPendingEditSubmit(true);
        editIdentityVerification.verifyNow();
        return;
      }
    }
    const idx = ticketsData.findIndex(t => t.id === editingId);
    if (idx > -1) {
      const prevTickets = ticketsData.map(t => ({ ...t }));
      const previousPhotoUrls = photoUrls;
      const deletedSnapshot = snapshotDeletedIds();
      setSavingEditTicket(true);
      try {
        ticketsData[idx].name = editForm.name?.trim() || ticketsData[idx].name;
        ticketsData[idx].phone = editForm.phone?.trim() || ticketsData[idx].phone;
        ticketsData[idx].phoneCode = editForm.phoneCode || '+86';
        ticketsData[idx].idType = editForm.idType as IDType;
        ticketsData[idx].idNumber = editForm.idNumber?.trim().toUpperCase() || ticketsData[idx].idNumber;
        ticketsData[idx].entryMode = editForm.entryMode as any;
        if ((editForm as any).entryDateMode === 'event') {
          const ev = eventsData.find((e: any) => e.id === (editForm.eventId || selectedEventId));
          ticketsData[idx].entryDate = ev?.date || ticketsData[idx].entryDate;
          (ticketsData[idx] as any).entryDateEnd = ev?.dateEnd || ev?.date || ticketsData[idx].entryDate;
        } else {
          ticketsData[idx].entryDate = editForm.entryDate || ticketsData[idx].entryDate;
          (ticketsData[idx] as any).entryDateEnd = editForm.entryDateEnd || editForm.entryDate || ticketsData[idx].entryDate;
        }
        (ticketsData[idx] as any).photo = editPhotoMode === 'delete' ? null : editPhotoMode === 'replace' ? ((editForm as any).photo || '') : ticketsData[idx].photo;
        if (editPhotoMode !== 'keep' && photoUrls[ticketsData[idx].id!]) setPhotoUrls(prev => { const n = { ...prev }; delete n[ticketsData[idx].id!]; return n; });
        await saveNow();
        if (editPhotoMode !== 'keep') invalidateTicketPhotoCache(ticketsData[idx].id);
        setTickets([...ticketsData]);
        toast.success('更新成功');
        setEditingId(null);
      } catch {
        ticketsData.splice(0, ticketsData.length, ...prevTickets);
        restoreDeletedIds(deletedSnapshot);
        setTickets([...prevTickets]);
        setPhotoUrls(previousPhotoUrls);
        toast.error('保存失败，请检查网络');
        return;
      } finally {
        setSavingEditTicket(false);
      }
    }
  };

  const simulateImport = () => {
    if (identityImportProgress) return;
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.csv,.xlsx';
    input.onchange = async () => {
      const file = input.files?.[0];
      if (!file || !selectedEventId) return;
      try {
        if (file.size > 5 * 1024 * 1024) throw new Error('导入文件不能超过 5MB');
        let rows: unknown[][];
        if (file.name.toLowerCase().endsWith('.csv')) {
          rows = parseCsv(await file.text());
        } else {
          rows = (await readXlsxFile(file)).map((row) => row.map((value) => {
            if (value instanceof Date) return spreadsheetDate(value);
            return String(value || '');
          }));
        }
        if (rows.length > 1001 || rows.some((row) => row.length > 20)) throw new Error('表格行列超出导入限制');
        const mapped = mapTicketImportRows(rows as unknown[][]);
        if (mapped.error) { toast.error(mapped.error); return; }
        if (mapped.rows.length === 0) { toast.error('未找到可导入的数据行'); return; }
        if (mapped.rows.length > 1000) { toast.error('单次最多导入 1000 张赠票'); return; }
        const event = eventsData.find(item => item.id === selectedEventId);
        const seen = new Set(ticketsData.filter(ticket => ticket.eventId === selectedEventId)
          .map(ticket => `${ticket.idType || 'idcard'}:${ticket.idNumber.trim().toUpperCase()}`));
        const invalid = mapped.rows.find((row) => {
          const identity = `${row.idType}:${row.idNumber}`;
          if (!row.name || !/^\d{5,15}$/.test(row.phone) || !ID_REGEX[row.idType].test(row.idNumber) || seen.has(identity)) return true;
          seen.add(identity);
          return false;
        });
        if (invalid) {
          toast.error('导入数据包含无效手机号、证件号码或活动内重复证件');
          return;
        }
        const confirmed = await confirmAction(
          `已解析 ${mapped.rows.length} 张赠票，将导入「${event?.title || '当前活动'}」。确认后才会进行身份核验并保存，是否继续？`,
        );
        if (!confirmed) return;
        const imported = mapped.rows.map((row) => {
          const entryDate = row.entryDate || event?.date || businessDate(event?.timeZone);
          const entryDateEnd = row.entryDateEnd || (row.entryMode === 'multiple' ? (event?.dateEnd || event?.date || entryDate) : entryDate);
          return {
            id: generateHashId('tkt'),
            ticketNumber: (() => { const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; const values = new Uint32Array(6); crypto.getRandomValues(values); return `${systemSettings.ticketPrefix || 'Z'}${Array.from(values, value => chars.charAt(value % chars.length)).join('')}`; })(),
            eventId: selectedEventId,
            name: row.name,
            phone: row.phone,
            phoneCode: row.phoneCode,
            idType: row.idType,
            idNumber: row.idNumber,
            entryMode: row.entryMode,
            entryDate,
            entryDateEnd,
            status: 'pending' as const,
            addedAt: new Date().toISOString(),
          } satisfies TicketRecord;
        });
        const identityRows = imported.filter(ticket => (ticket.idType || 'idcard') === 'idcard');
        if (event?.identityVerificationEnabled === true && identityRows.length > 0) {
          setIdentityImportProgress({ done: 0, total: identityRows.length });
          for (let offset = 0; offset < identityRows.length; offset += 50) {
            const chunk = identityRows.slice(offset, offset + 50);
            const results = await verifyEventIdentities(
              selectedEventId,
              'ticket_import',
              chunk.map(ticket => ({
                clientRef: ticket.id,
                name: ticket.name,
                idType: 'idcard',
                idNumber: ticket.idNumber,
              })),
            );
            const rejected = results.filter(result => result.status !== 'verified');
            if (rejected.length > 0) {
              throw new Error(`身份核验未通过：本批 ${rejected.length} 行需要修改，未写入任何赠票`);
            }
            setIdentityImportProgress({
              done: Math.min(offset + chunk.length, identityRows.length),
              total: identityRows.length,
            });
          }
        }
        const previous = [...ticketsData];
        const deletedSnapshot = snapshotDeletedIds();
        ticketsData.unshift(...imported);
        setTickets([...ticketsData]);
        try {
          await saveNow();
          toast.success(`已导入 ${imported.length} 张赠票`);
        } catch {
          ticketsData.splice(0, ticketsData.length, ...previous);
          restoreDeletedIds(deletedSnapshot);
          setTickets([...previous]);
          throw new Error('保存失败，已撤销本次导入');
        }
      } catch (error: any) {
        toast.error(error?.message || '导入失败，请检查文件格式');
      } finally {
        setIdentityImportProgress(null);
      }
    };
    input.click();
  };

  const filtered = tickets.filter(t => 
    t.eventId === selectedEventId && 
    (t.name.includes(search) || t.phone.includes(search) || t.idNumber.includes(search) || (t.ticketNumber && t.ticketNumber.includes(search.toUpperCase())))
  );

  React.useEffect(() => {
    setCurrentPage(1);
  }, [search, selectedEventId]);

  const totalPages = Math.ceil(filtered.length / pageSize) || 1;
  const paginatedData = filtered.slice((currentPage - 1) * pageSize, currentPage * pageSize);

  const CIRCLED = ['①','②','③','④','⑤','⑥','⑦','⑧','⑨','⑩','⑪','⑫','⑬','⑭','⑮','⑯','⑰','⑱','⑲','⑳'];

  const getScanCount = (ticketId: string) => {
    return verifyRecordsData.filter(r => r.ticketId === ticketId && r.status === 'success').length;
  };

  return (
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="min-h-full lg:h-full flex flex-col w-full px-0.5 pb-4 pt-1">
      <div className="nixtio-card rounded-[24px] flex-1 flex flex-col overflow-hidden">
        {/* Toolbar */}
        <div className="p-3.5 md:p-4 border-b border-[#E6E9F5] flex flex-col xl:flex-row xl:items-center justify-between gap-3 xl:gap-0 bg-white/85 text-[#11131D]">
          <div className="md:hidden flex items-start justify-between gap-3">
            <div>
              <h1 className="text-base font-bold text-slate-900">赠票管理</h1>
              <p className="mt-0.5 text-xs text-slate-500">管理赠票与现场入场状态</p>
            </div>
            <span className="inline-flex shrink-0 items-center rounded-full bg-indigo-50 px-2.5 py-1 text-[11px] font-semibold text-indigo-600">票务管理</span>
          </div>
          <div className="flex flex-col md:flex-row md:items-center gap-3">
            <select 
              value={selectedEventId}
              onChange={(e) => {
                setSelectedEventId(e.target.value);
                setNewTicket(prev => ({ ...prev, eventId: e.target.value }));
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
                placeholder="搜索姓名 / 联系方式 / 证件号 / 赠票编号..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="min-h-11 w-full pl-10 pr-4 py-2 bg-[#F8F9FE] border border-[#E6E9F5] text-slate-800 focus:border-indigo-500 focus:bg-white rounded-full text-sm outline-none transition-all font-medium"
              />
            </div>
          </div>
          <div className="hidden md:flex flex-wrap gap-2 items-center">
            <button
              onClick={async () => {
                if (!selectedEventId) { toast.error('请先选择一个活动'); return; }
                const event = eventsData.find(e => e.id === selectedEventId);
                const domain = systemSettings.customDomain ? (systemSettings.customDomain.startsWith('http') ? systemSettings.customDomain : 'https://' + systemSettings.customDomain) : window.location.origin;
                const url = `${domain}${systemSettings.guestPortalPath}/${selectedEventId}`;
                try {
                  await navigator.clipboard.writeText(url);
                } catch {
                  // Fallback for HTTP
                  const ta = document.createElement('textarea');
                  ta.value = url;
                  ta.style.position = 'fixed';
                  ta.style.opacity = '0';
                  document.body.appendChild(ta);
                  ta.select();
                  document.execCommand('copy');
                  document.body.removeChild(ta);
                }
                toast.success(event ? `已复制「${event.title}」的贵宾报名入口链接` : '已复制贵宾报名通道链接');
              }}
              className="px-3 py-1.5 bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-semibold rounded-lg transition-colors flex items-center gap-1.5 border border-rose-200 shadow-sm"
              title={selectedEventId ? `复制 ${systemSettings.guestPortalPath}/${selectedEventId}` : '请先选择活动'}
            >
              <LinkIcon className="w-3.5 h-3.5" />
              提取专属入口
            </button>
            <button 
              onClick={simulateImport}
              disabled={Boolean(identityImportProgress)}
              className="px-3 py-1.5 bg-slate-50 hover:bg-slate-100 text-slate-700 text-xs font-semibold rounded-lg transition-colors flex items-center gap-1.5 border border-slate-200 shadow-sm disabled:opacity-60"
            >
              {identityImportProgress ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
              {identityImportProgress ? `核验 ${identityImportProgress.done}/${identityImportProgress.total}` : '批量导入'}
            </button>
            <button 
              onClick={() => setIsAddingMode(true)}
              className="px-4 py-2 nixtio-pill-dark text-white text-xs font-semibold rounded-full transition-transform active:scale-95 flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              新增赠票
            </button>
            <div className="w-[1px] h-4 bg-slate-200 mx-1"></div>
            <div className="px-3 py-1.5 bg-slate-50 text-slate-600 text-xs font-mono font-medium rounded-lg border border-slate-200 min-w-[80px] text-center tabular-nums">
              总计: {filtered.length}
            </div>
            <div className="px-3 py-1.5 bg-emerald-50 text-emerald-600 text-xs font-mono font-medium rounded-lg border border-emerald-100 min-w-[90px] text-center tabular-nums">
              已进场: {filtered.filter(s => s.status === 'entered').length}
            </div>
          </div>
          <div className="md:hidden space-y-2">
            <div className="grid grid-cols-2 gap-2">
              <div className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5">
                <p className="text-[11px] font-medium text-slate-500">赠票总数</p>
                <p className="mt-0.5 text-lg font-bold tabular-nums text-slate-800">{filtered.length}</p>
              </div>
              <div className="rounded-xl border border-emerald-100 bg-emerald-50 px-3 py-2.5">
                <p className="text-[11px] font-medium text-emerald-600">已进场</p>
                <p className="mt-0.5 text-lg font-bold tabular-nums text-emerald-700">{filtered.filter(s => s.status === 'entered').length}</p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <button
                onClick={() => setIsAddingMode(true)}
                className="min-h-11 flex-1 rounded-xl bg-indigo-600 px-4 text-sm font-bold text-white shadow-sm transition-colors hover:bg-indigo-700"
              >
                <Plus className="mr-1.5 inline-block w-4 h-4" /> 新增赠票
              </button>
              <button
                type="button"
                title="更多赠票操作"
                aria-expanded={mobileActionsOpen}
                onClick={() => setMobileActionsOpen(open => !open)}
                className="min-h-11 min-w-11 inline-flex items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600 shadow-sm transition-colors hover:bg-slate-50"
              >
                <MoreHorizontal className="w-5 h-5" />
              </button>
            </div>
            {mobileActionsOpen && (
              <div className="mt-2 grid gap-2 rounded-xl border border-slate-100 bg-slate-50 p-2">
                <button
                  onClick={async () => {
                    if (!selectedEventId) { toast.error('请先选择一个活动'); return; }
                    const event = eventsData.find(e => e.id === selectedEventId);
                    const domain = systemSettings.customDomain ? (systemSettings.customDomain.startsWith('http') ? systemSettings.customDomain : 'https://' + systemSettings.customDomain) : window.location.origin;
                    const url = `${domain}${systemSettings.guestPortalPath}/${selectedEventId}`;
                    try { await navigator.clipboard.writeText(url); } catch {
                      const ta = document.createElement('textarea');
                      ta.value = url; ta.style.position = 'fixed'; ta.style.opacity = '0';
                      document.body.appendChild(ta); ta.select(); document.execCommand('copy'); document.body.removeChild(ta);
                    }
                    toast.success(event ? `已复制「${event.title}」的贵宾报名入口链接` : '已复制贵宾报名通道链接');
                    setMobileActionsOpen(false);
                  }}
                  className="min-h-11 rounded-lg border border-rose-200 bg-white px-3 text-left text-sm font-semibold text-rose-700"
                >
                  <LinkIcon className="mr-2 inline-block w-4 h-4" /> 提取专属入口
                </button>
                <button disabled={Boolean(identityImportProgress)} onClick={() => { simulateImport(); setMobileActionsOpen(false); }} className="min-h-11 rounded-lg border border-slate-200 bg-white px-3 text-left text-sm font-semibold text-slate-700 disabled:opacity-60">
                  {identityImportProgress ? <Loader2 className="mr-2 inline-block w-4 h-4 animate-spin" /> : <Upload className="mr-2 inline-block w-4 h-4" />} {identityImportProgress ? `核验 ${identityImportProgress.done}/${identityImportProgress.total}` : '批量导入'}
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Data Grid */}
        <div className="flex-1 overflow-auto bg-slate-50/50">
          {filtered.length === 0 ? (
           <div className="flex flex-col items-center justify-center py-20 text-slate-400">
             <TicketIcon className="w-12 h-12 mb-4 opacity-50" />
             <p className="text-sm">暂无赠票记录，点击右上角新增</p>
           </div>
          ) : (
            <>
              {/* Mobile Cards View */}
              <div className="lg:hidden flex flex-col gap-3 p-3">
                {paginatedData.map((t, index) => (
                  <article key={`mobile-tkt-${t.id}`} className="flex flex-col gap-3.5 rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm">
                    <div className="flex items-start gap-3">
                      <div className="relative shrink-0">
                        {photoUrls[t.id] ? (
                          <img src={photoUrls[t.id]} alt={`${t.name}的头像`} className="h-11 w-11 cursor-pointer rounded-2xl border border-slate-100 object-cover" onClick={() => setPhotoPreview(photoUrls[t.id])} />
                        ) : (
                          <div className="flex h-11 w-11 items-center justify-center rounded-2xl border border-indigo-100 bg-indigo-50 text-base font-bold text-indigo-600">
                            {t.name.charAt(0)}
                          </div>
                        )}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <h2 className="truncate text-base font-bold text-slate-900">{t.name}</h2>
                            <p className="mt-0.5 truncate font-mono text-xs text-slate-500">{t.phone || '未填写联系方式'}</p>
                          </div>
                          <span className={`inline-flex shrink-0 items-center gap-1 rounded-full border px-2 py-1 text-[10px] font-bold tracking-wide ${
                            t.status === 'entered' ? 'border-emerald-100 bg-emerald-50 text-emerald-600' : 'border-slate-200 bg-slate-50 text-slate-500'
                          }`}>
                            {t.status === 'entered' ? <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" /> : <span className="h-1.5 w-1.5 rounded-full bg-slate-400" />}
                            {t.status === 'entered' ? (t.entryMode === 'multiple' ? `第${getScanCount(t.id)}次入场` : '已入场') : '待入场'}
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center justify-between gap-2 rounded-xl border border-indigo-100 bg-indigo-50/60 px-3 py-2">
                      <span className="truncate font-mono text-[11px] font-semibold text-indigo-700">{t.ticketNumber}</span>
                      <span className="shrink-0 rounded-md border border-slate-200 bg-white px-2 py-0.5 text-[10px] font-bold tracking-wider text-slate-600">
                        {systemSettings.ticketPrefix}{String((currentPage - 1) * pageSize + index + 1).padStart(4, '0')}
                      </span>
                    </div>

                    <div className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-x-3 gap-y-1 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5">
                      <span className="text-[11px] font-medium text-slate-500">证件信息</span>
                      <span className="truncate text-right font-mono text-xs font-semibold text-slate-700">{ID_LABELS[t.idType || 'idcard']} {t.idNumber || '-'}</span>
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      <div className="rounded-xl border border-slate-100 bg-slate-50 px-3 py-2.5">
                        <p className="text-[10px] font-medium text-slate-500">入场方式</p>
                        <p className={`mt-1 text-xs font-bold ${t.entryMode === 'single' ? 'text-blue-600' : 'text-purple-600'}`}>{t.entryMode === 'single' ? '单次入场' : '多次入场'}</p>
                      </div>
                      <div className="min-w-0 rounded-xl border border-slate-100 bg-slate-50 px-3 py-2.5">
                        <p className="text-[10px] font-medium text-slate-500">有效日期</p>
                        <p className="mt-1 truncate font-mono text-xs font-semibold text-slate-700" title={t.entryDate ? `${t.entryDate.slice(5)}${(t as any).entryDateEnd && (t as any).entryDateEnd !== t.entryDate ? ` → ${(t as any).entryDateEnd.slice(5)}` : ''}` : '-'}>{t.entryDate ? `${t.entryDate.slice(5)}${(t as any).entryDateEnd && (t as any).entryDateEnd !== t.entryDate ? ` → ${(t as any).entryDateEnd.slice(5)}` : ''}` : '-'}</p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 border-t border-slate-100 pt-3">
                      {t.status === 'entered' ? (
                        <button
                          onClick={() => handleToggleStatus(t.id, t.status)}
                          className="min-h-11 flex-1 rounded-xl border border-emerald-200 bg-emerald-50 px-3 text-xs font-bold text-emerald-700 transition-colors hover:bg-emerald-100"
                        >
                          {t.entryMode === 'multiple' ? (CIRCLED[Math.min(getScanCount(t.id), 20) - 1] || `${getScanCount(t.id)}`) : <CheckCircle2 className="mr-1.5 inline-block h-3.5 w-3.5" />} {t.entryMode === 'multiple' ? `已入场 ${getScanCount(t.id)} 次` : '取消入场'}
                        </button>
                      ) : (
                        <button
                          onClick={() => handleToggleStatus(t.id, t.status)}
                          className="min-h-11 flex-1 rounded-xl border border-transparent bg-indigo-600 px-3 text-xs font-bold text-white transition-colors hover:bg-indigo-700"
                        >
                          <TicketIcon className="mr-1.5 inline-block h-3.5 w-3.5" /> 标记入场
                        </button>
                      )}
                      <button onClick={() => startEdit(t)} className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-500 transition-colors hover:border-indigo-200 hover:bg-indigo-50 hover:text-indigo-600" title="编辑"><Pencil className="h-4 w-4" /></button>
                      <button onClick={() => handleDelete(t.id)} className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-500 transition-colors hover:border-rose-200 hover:bg-rose-50 hover:text-rose-600" title="删除赠票"><Trash2 className="h-4 w-4" /></button>
                    </div>
                  </article>
                ))}
              </div>

              {/* Desktop Table View */}
              <table className="hidden lg:table w-full min-w-[800px] text-xs text-left table-fixed">
                <thead className="text-[11px] text-slate-500 bg-white border-b border-slate-100 sticky top-0 z-10 font-semibold tracking-wider">
                <tr>
                  <th className="px-6 py-4 font-semibold w-24">序号</th>
                  <th className="px-6 py-4 font-semibold w-24">赠票编号</th>
                  <th className="px-6 py-4 font-semibold w-32">姓名</th>
                  <th className="px-6 py-4 font-semibold w-32">联系方式</th>
                  <th className="px-6 py-4 font-semibold w-72 min-w-[280px]">用户头像 & 证件类型 & 编号</th>
                  <th className="px-6 py-4 font-semibold text-center w-28">入场模式</th>
                  <th className="px-6 py-4 font-semibold text-center w-28">入场日期</th>
                  <th className="px-6 py-4 font-semibold text-right w-40">操作</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100/50 bg-white shadow-sm">
                {paginatedData.map((t, index) => (
                  <tr key={t.id} className="hover:bg-slate-50 transition-colors">
                    <td className="px-6 py-4">
                      <span className="px-2 py-0.5 rounded text-[11px] font-bold tracking-wider bg-slate-100 text-slate-600 border border-slate-200">
                        {systemSettings.ticketPrefix}{String((currentPage - 1) * pageSize + index + 1).padStart(4, '0')}
                      </span>
                    </td>
                    <td className="px-6 py-4">
                      <span className="text-[11px] font-mono font-bold tracking-wider text-indigo-600 bg-indigo-50 px-2 py-0.5 rounded border border-indigo-100 shrink-0">{t.ticketNumber}</span>
                    </td>
                    <td className="px-6 py-4 font-semibold text-slate-800 text-xs">{t.name}</td>
                    <td className="px-6 py-4 font-mono text-slate-500 text-xs">{t.phone}</td>
                    <td className="px-6 py-4">
                      <div className="flex items-center gap-3">
                        {photoUrls[t.id] ? (
                          <img src={photoUrls[t.id]} alt="avatar" className="w-8 h-8 rounded-full object-cover cursor-pointer hover:ring-2 hover:ring-indigo-500 transition-all shrink-0" onClick={() => setPhotoPreview(photoUrls[t.id])} />
                        ) : (
                          <div className="w-8 h-8 rounded-full bg-slate-100 flex items-center justify-center shrink-0 border border-slate-200">
                            <span className="text-[10px] text-slate-400 font-bold">无</span>
                          </div>
                        )}
                        <div className="flex flex-col gap-0.5">
                          <span className="text-[10px] text-slate-400 font-medium uppercase">{ID_LABELS[t.idType || 'idcard']}</span>
                          <span className="font-mono text-slate-600 text-[13px]">{t.idNumber}</span>
                        </div>
                      </div>
                    </td>
                    <td className="px-6 py-4 text-center">
                      <span className={`px-2 py-0.5 rounded-md text-[11px] font-semibold tracking-wide ${t.entryMode === 'single' ? 'bg-blue-50 text-blue-600 border border-blue-100' : 'bg-purple-50 text-purple-600 border border-purple-100'}`}>
                        {t.entryMode === 'single' ? '单次入场' : '多次入场'}
                      </span>
                    </td>
                    <td className="px-6 py-4 text-slate-500 font-mono text-[13px] text-center">{t.entryDate ? `${t.entryDate.slice(5)}${(t as any).entryDateEnd && (t as any).entryDateEnd !== t.entryDate ? ` → ${(t as any).entryDateEnd.slice(5)}` : ''}` : '-'}</td>
                    <td className="px-6 py-4 text-right">
                      <div className="flex items-center justify-end gap-2">
                        {t.status === 'entered' ? (
                          <button
                            onClick={() => handleToggleStatus(t.id, t.status)}
                            className="w-[84px] bg-emerald-50 text-emerald-600 hover:bg-emerald-100 border border-emerald-200 px-0 py-1.5 rounded-lg text-xs font-medium transition-colors flex items-center justify-center gap-1.5 shadow-sm shrink-0"
                          >
                            {t.entryMode === 'multiple' ? (CIRCLED[Math.min(getScanCount(t.id), 20) - 1] || `${getScanCount(t.id)}`) : <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />} {t.entryMode === 'multiple' ? `已入场${getScanCount(t.id)}次` : '已入场'}
                          </button>
                        ) : (
                          <button
                            onClick={() => handleToggleStatus(t.id, t.status)}
                            className="w-[84px] bg-indigo-600 text-white hover:bg-indigo-700 shadow-sm border border-transparent px-0 py-1.5 rounded-lg text-xs font-medium transition-colors flex items-center justify-center gap-1.5 shrink-0"
                          >
                            <TicketIcon className="w-3.5 h-3.5 shrink-0" /> 待入场
                          </button>
                        )}
                        <button onClick={() => startEdit(t)} className="text-slate-400 hover:text-indigo-600 hover:bg-indigo-50 p-1.5 rounded-lg transition-colors" title="编辑">
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        <button onClick={() => handleDelete(t.id)} className="text-slate-400 hover:text-rose-600 hover:bg-rose-50 p-1.5 rounded-lg transition-colors">
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            </>
          )}
        </div>
        
        {/* Pagination */}
        {totalPages > 1 && (
          <div className="p-4 border-t border-slate-100 bg-white flex justify-between items-center text-sm">
            <span className="text-slate-500 font-medium text-xs">
              共 {filtered.length} 条数据</span>
            <div className="flex gap-1.5">
              <button
                onClick={() => setCurrentPage(p => Math.max(1, p - 1))}
                disabled={currentPage === 1}
                className="px-3 py-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 disabled:opacity-50 disabled:cursor-not-allowed font-medium text-xs transition-colors"
              >
                上一页</button>
              <div className="flex items-center px-3 font-mono text-xs font-bold text-slate-700 bg-slate-50 rounded-lg">
                {currentPage} / {totalPages}
              </div>
              <button
                onClick={() => setCurrentPage(p => Math.min(totalPages, p + 1))}
                disabled={currentPage === totalPages}
                className="px-3 py-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 disabled:opacity-50 disabled:cursor-not-allowed font-medium text-xs transition-colors"
              >
                下一页</button>
            </div>
          </div>
        )}
      </div>

      {/* Add Modal */}
      <AnimatePresence>
        {isAddingMode && (
          <div className="fixed inset-0 z-[200] flex items-start justify-center pt-[12vh] p-4">
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="absolute inset-0 bg-slate-900/40 backdrop-blur-sm" onClick={() => setIsAddingMode(false)} />
            <motion.div initial={{ scale: 0.96, opacity: 0, y: 12 }} animate={{ scale: 1, opacity: 1, y: 0 }} exit={{ scale: 0.96, opacity: 0, y: 12 }} transition={{ type: "spring", duration: 0.35, bounce: 0.12 }} className="bg-white rounded-3xl shadow-2xl w-full max-w-lg relative z-[210] border border-slate-100 overflow-hidden flex flex-col max-h-[84vh]">
              {/* Header */}
              <div className="flex justify-between items-center px-6 pt-5 pb-4 border-b border-slate-100 shrink-0">
                <div className="flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-lg bg-indigo-50 flex items-center justify-center"><TicketIcon className="w-4 h-4 text-indigo-600" /></div>
                  <h3 className="text-base font-bold tracking-tight text-slate-900">新增赠票</h3>
                </div>
                <button onClick={() => setIsAddingMode(false)} className="text-slate-400 hover:text-slate-600 bg-slate-50 hover:bg-slate-100 p-1.5 rounded-lg transition-colors"><X className="w-4 h-4" /></button>
              </div>

              {/* Form */}
              <div className="overflow-y-auto px-6 py-5 flex-1">
              <form onSubmit={handleAddSubmit} id="add-ticket-form" className="space-y-4">
                <div>
                  <label className="block text-[11px] font-bold text-slate-500 uppercase tracking-wider mb-1.5">选择活动</label>
                  <select required value={newTicket.eventId} onChange={e => setNewTicket({...newTicket, eventId: e.target.value})} className="w-full bg-white border border-slate-200 px-3 py-2.5 rounded-xl focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 outline-none transition-all text-sm text-slate-800 appearance-none hover:border-slate-300">
                    {eventsData.map(evt => (<option key={evt.id} value={evt.id}>{evt.title}</option>))}
                  </select>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-bold text-slate-500 uppercase tracking-wider mb-1.5">姓名</label>
                    <input value={newTicket.name} onChange={e => { setNewTicket({...newTicket, name: e.target.value}); setFormErrors({...formErrors, name: ''}); }} onBlur={addIdentityVerification.onBlur} onCompositionStart={addIdentityVerification.onCompositionStart} onCompositionEnd={addIdentityVerification.onCompositionEnd} className={cn("w-full bg-white border text-slate-800 px-3 py-2.5 rounded-xl focus:ring-2 outline-none transition-all text-sm", formErrors.name ? "border-rose-300 focus:border-rose-500 focus:ring-rose-500/20 bg-rose-50/50" : "border-slate-200 focus:border-indigo-500 focus:ring-indigo-500/20 hover:border-slate-300")} placeholder="输入姓名" />
                    {formErrors.name && <p className="text-[10px] text-rose-500 mt-1 font-medium">{formErrors.name}</p>}
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-500 uppercase tracking-wider mb-1.5">手机号</label>
                    <div className="flex min-w-0 gap-1.5">
                      <CountryCodeSelect value={newTicket.phoneCode || "+86"} onChange={(c) => setNewTicket({...newTicket, phoneCode: c})} className="w-[72px] py-2.5 rounded-xl text-sm font-medium border-slate-200 bg-white focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 hover:border-slate-300" />
                      <input type="tel" value={newTicket.phone} onChange={e => { setNewTicket({...newTicket, phone: e.target.value}); setFormErrors({...formErrors, phone: ''}); }} className={cn("flex-1 min-w-0 bg-white border text-slate-800 px-3 py-2.5 rounded-xl focus:ring-2 outline-none transition-all text-sm font-mono", formErrors.phone ? "border-rose-300 focus:border-rose-500 focus:ring-rose-500/20 bg-rose-50/50" : "border-slate-200 focus:border-indigo-500 focus:ring-indigo-500/20 hover:border-slate-300")} placeholder="13800000000" />
                    </div>
                    {formErrors.phone && <p className="text-[10px] text-rose-500 mt-1 font-medium">{formErrors.phone}</p>}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-[110px_1fr] gap-3">
                  <div>
                    <label className="block text-[11px] font-bold text-slate-500 uppercase tracking-wider mb-1.5">证件类型</label>
                    <select value={newTicket.idType} onChange={e => setNewTicket({...newTicket, idType: e.target.value as IDType})} className="w-full bg-white border border-slate-200 px-3 py-2.5 rounded-xl focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 outline-none transition-all text-sm text-slate-800 appearance-none hover:border-slate-300">
                      {Object.entries(ID_LABELS).map(([key, label]) => (<option key={key} value={key}>{label}</option>))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-500 uppercase tracking-wider mb-1.5">证件编号</label>
                    <input type="text" value={newTicket.idNumber} onChange={e => { setNewTicket({...newTicket, idNumber: e.target.value.toUpperCase()}); setFormErrors({...formErrors, idNumber: ''}); }} onBlur={addIdentityVerification.onBlur} className={cn("w-full bg-white border text-slate-800 px-3 py-2.5 rounded-xl focus:ring-2 outline-none transition-all text-sm font-mono", formErrors.idNumber ? "border-rose-300 focus:border-rose-500 focus:ring-rose-500/20 bg-rose-50/50" : "border-slate-200 focus:border-indigo-500 focus:ring-indigo-500/20 hover:border-slate-300")} placeholder="证件编号" />
                    {formErrors.idNumber && <p className="text-[10px] text-rose-500 mt-1 font-medium">{formErrors.idNumber}</p>}
                  </div>
                </div>
                <IdentityVerificationStatus status={addIdentityVerification.status} outcome={addIdentityVerification.outcome} />

                {/* Entry mode - toggle buttons instead of dropdown */}
                <div>
                  <label className="block text-[11px] font-bold text-slate-500 uppercase tracking-wider mb-1.5">入场模式</label>
                  <div className="flex gap-2">
                    <button type="button" onClick={() => setNewTicket({...newTicket, entryMode: 'single'})} className={`flex-1 px-3 py-2.5 rounded-xl text-xs font-bold transition-all border ${newTicket.entryMode === 'single' ? 'bg-indigo-600 text-white border-indigo-600 shadow-sm' : 'bg-white text-slate-500 border-slate-200 hover:bg-slate-50 hover:border-slate-300'}`}>单次入场</button>
                    <button type="button" onClick={() => setNewTicket({...newTicket, entryMode: 'multiple'})} className={`flex-1 px-3 py-2.5 rounded-xl text-xs font-bold transition-all border ${newTicket.entryMode === 'multiple' ? 'bg-indigo-600 text-white border-indigo-600 shadow-sm' : 'bg-white text-slate-500 border-slate-200 hover:bg-slate-50 hover:border-slate-300'}`}>多次入场</button>
                  </div>
                </div>

                {/* Entry date - stable height layout to prevent jitter */}
                <div>
                  <label className="block text-[11px] font-bold text-slate-500 uppercase tracking-wider mb-1.5">入场日期</label>
                  <div className="flex flex-wrap gap-2 items-stretch">
                    <button type="button" onClick={() => setNewTicket({...newTicket, entryDateMode: 'event' as any, entryDate: '', entryDateEnd: ''})} className={`px-3.5 py-2.5 rounded-xl text-xs font-bold transition-all border shrink-0 ${(newTicket as any).entryDateMode !== 'custom' ? 'bg-indigo-600 text-white border-indigo-600 shadow-sm' : 'bg-white text-slate-500 border-slate-200 hover:bg-slate-50 hover:border-slate-300'}`}>跟活动</button>
                    <button type="button" onClick={() => { const event = eventsData.find(item => item.id === (newTicket.eventId || selectedEventId)); const today = businessDate(event?.timeZone); setNewTicket({...newTicket, entryDateMode: 'custom' as any, entryDate: newTicket.entryDate || today, entryDateEnd: (newTicket as any).entryDateEnd || newTicket.entryDate || today}); }} className={`px-3.5 py-2.5 rounded-xl text-xs font-bold transition-all border shrink-0 ${(newTicket as any).entryDateMode === 'custom' ? 'bg-indigo-600 text-white border-indigo-600 shadow-sm' : 'bg-white text-slate-500 border-slate-200 hover:bg-slate-50 hover:border-slate-300'}`}>自定义</button>
                    <div className="w-full sm:flex-1 min-w-0">
                      {(newTicket as any).entryDateMode === 'custom' ? (
                        <div className="flex gap-1.5 items-center">
                          <input type="date" value={newTicket.entryDate || businessDate(eventsData.find(item => item.id === (newTicket.eventId || selectedEventId))?.timeZone)} onChange={e => setNewTicket({...newTicket, entryDate: e.target.value})} className="flex-1 min-w-0 bg-white border border-slate-200 text-slate-800 px-2 py-2.5 rounded-xl focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 outline-none transition-all text-[13px] font-mono hover:border-slate-300" />
                          <span className="text-slate-300 text-xs shrink-0">~</span>
                          <input type="date" value={(newTicket as any).entryDateEnd || newTicket.entryDate || businessDate(eventsData.find(item => item.id === (newTicket.eventId || selectedEventId))?.timeZone)} onChange={e => setNewTicket({...newTicket, entryDateEnd: e.target.value} as any)} className="flex-1 min-w-0 bg-white border border-slate-200 text-slate-800 px-2 py-2.5 rounded-xl focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 outline-none transition-all text-[13px] font-mono hover:border-slate-300" />
                        </div>
                      ) : (
                        <div className="min-h-[44px] flex items-center px-3 rounded-xl bg-slate-50 border border-dashed border-slate-200 text-xs text-slate-500">
                          {(() => { const ev = eventsData.find(e => e.id === (newTicket.eventId || selectedEventId)); return ev ? `${ev.date || '?'}${ev.dateEnd && ev.dateEnd !== ev.date ? ` → ${ev.dateEnd}` : ''}` : '请先选择活动'; })()}
                        </div>
                      )}
                    </div>
                  </div>
                </div>

                {/* Photo */}
                <div>
                  <label className="block text-[11px] font-bold text-slate-500 uppercase tracking-wider mb-1.5">人像照片 <span className="text-slate-400 font-normal normal-case">(可选)</span></label>
                  <div className="flex items-center gap-3 bg-slate-50/80 p-3 rounded-xl border border-slate-100">
                    <div className="w-14 h-14 rounded-xl bg-white border border-slate-200 flex items-center justify-center overflow-hidden shrink-0 shadow-sm">
                      {newTicket.photo ? (<img src={newTicket.photo} alt="preview" className="w-full h-full object-cover" />) : (<Users className="w-5 h-5 text-slate-300" />)}
                    </div>
                    <div className="flex-1 min-w-0">
                      <input type="file" accept="image/*" capture="environment" id="ticket-photo-upload" className="hidden" onChange={async (e) => {
                        const file = e.target.files?.[0];
                        e.target.value = '';
                        if (!file) return;
                        try {
                          const photo = await prepareImageUpload(file);
                          setNewTicket(current => ({ ...current, photo }));
                        } catch (error) {
                          toast.error(error instanceof Error ? error.message : '照片处理失败，请更换图片后重试');
                        }
                      }} />
                      <label htmlFor="ticket-photo-upload" className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-white border border-slate-200 text-slate-600 text-[11px] font-bold rounded-lg cursor-pointer hover:bg-slate-50 transition-colors shadow-sm active:scale-[0.97]"><Eye className="w-3.5 h-3.5" />拍照或上传</label>
                      <p className="text-[10px] text-slate-400 mt-1">入场人脸比对参考</p>
                    </div>
                  </div>
                </div>
              </form>
              </div>

              {/* Footer */}
              <div className="px-6 py-4 border-t border-slate-100 shrink-0 bg-white">
                <button type="submit" form="add-ticket-form" disabled={pendingAddSubmit || savingAddTicket} className="w-full bg-indigo-600 text-white px-4 py-3 rounded-xl font-bold hover:bg-indigo-700 active:scale-[0.99] transition-all shadow-lg shadow-indigo-600/20 text-sm disabled:opacity-60 inline-flex items-center justify-center gap-2">
                  {(pendingAddSubmit || savingAddTicket) && <Loader2 className="w-4 h-4 animate-spin" />}
                  {savingAddTicket ? '保存中...' : pendingAddSubmit ? '身份核验中...' : '确认录入'}
                </button>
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

      {/* Edit Modal */}
      <AnimatePresence>
        {editingId && (
          <div className="fixed inset-0 z-[200] flex items-start justify-center pt-[12vh] p-4">
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="absolute inset-0 bg-slate-900/40 backdrop-blur-sm" onClick={() => setEditingId(null)} />
            <motion.div initial={{ scale: 0.96, opacity: 0, y: 12 }} animate={{ scale: 1, opacity: 1, y: 0 }} exit={{ scale: 0.96, opacity: 0, y: 12 }} transition={{ type: "spring", duration: 0.35, bounce: 0.12 }} className="bg-white rounded-3xl shadow-2xl w-full max-w-lg relative z-[210] border border-slate-100 overflow-hidden flex flex-col max-h-[84vh]">
              <div className="flex justify-between items-center px-6 pt-5 pb-4 border-b border-slate-100 shrink-0">
                <div className="flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-lg bg-indigo-50 flex items-center justify-center"><Pencil className="w-4 h-4 text-indigo-600" /></div>
                  <h3 className="text-base font-bold tracking-tight text-slate-900">编辑赠票</h3>
                </div>
                <button onClick={() => setEditingId(null)} className="text-slate-400 hover:text-slate-600 bg-slate-50 hover:bg-slate-100 p-1.5 rounded-lg transition-colors"><X className="w-4 h-4" /></button>
              </div>
              <div className="overflow-y-auto px-6 py-5 flex-1">
                <form onSubmit={handleEditSubmit} id="edit-ticket-form" className="space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[11px] font-bold text-slate-500 uppercase tracking-wider mb-1.5">姓名</label>
                      <input value={editForm.name} onChange={e => { setEditForm({...editForm, name: e.target.value}); setEditErrors({...editErrors, name: ''}); }} onBlur={editIdentityVerification.onBlur} onCompositionStart={editIdentityVerification.onCompositionStart} onCompositionEnd={editIdentityVerification.onCompositionEnd} className={cn("w-full bg-white border text-slate-800 px-3 py-2.5 rounded-xl focus:ring-2 outline-none transition-all text-sm", editErrors.name ? "border-rose-300 focus:border-rose-500 focus:ring-rose-500/20 bg-rose-50/50" : "border-slate-200 focus:border-indigo-500 focus:ring-indigo-500/20 hover:border-slate-300")} placeholder="输入姓名" />
                      {editErrors.name && <p className="text-[10px] text-rose-500 mt-1 font-medium">{editErrors.name}</p>}
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-slate-500 uppercase tracking-wider mb-1.5">手机号</label>
                      <div className="flex min-w-0 gap-1.5">
                        <CountryCodeSelect value={editForm.phoneCode || "+86"} onChange={(c) => setEditForm({...editForm, phoneCode: c})} className="w-[72px] py-2.5 rounded-xl text-sm font-medium border-slate-200 bg-white focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 hover:border-slate-300" />
                        <input type="tel" value={editForm.phone} onChange={e => { setEditForm({...editForm, phone: e.target.value}); setEditErrors({...editErrors, phone: ''}); }} className={cn("flex-1 min-w-0 bg-white border text-slate-800 px-3 py-2.5 rounded-xl focus:ring-2 outline-none transition-all text-sm font-mono", editErrors.phone ? "border-rose-300 focus:border-rose-500 focus:ring-rose-500/20 bg-rose-50/50" : "border-slate-200 focus:border-indigo-500 focus:ring-indigo-500/20 hover:border-slate-300")} placeholder="13800000000" />
                      </div>
                      {editErrors.phone && <p className="text-[10px] text-rose-500 mt-1 font-medium">{editErrors.phone}</p>}
                    </div>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-[110px_1fr] gap-3">
                    <div>
                      <label className="block text-[11px] font-bold text-slate-500 uppercase tracking-wider mb-1.5">证件类型</label>
                      <select value={editForm.idType} onChange={e => setEditForm({...editForm, idType: e.target.value as IDType})} className="w-full bg-white border border-slate-200 px-3 py-2.5 rounded-xl focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 outline-none transition-all text-sm text-slate-800 appearance-none hover:border-slate-300">
                        {Object.entries(ID_LABELS).map(([key, label]) => (<option key={key} value={key}>{label}</option>))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-slate-500 uppercase tracking-wider mb-1.5">证件编号</label>
                      <input type="text" value={editForm.idNumber} onChange={e => { setEditForm({...editForm, idNumber: e.target.value.toUpperCase()}); setEditErrors({...editErrors, idNumber: ''}); }} onBlur={editIdentityVerification.onBlur} className={cn("w-full bg-white border text-slate-800 px-3 py-2.5 rounded-xl focus:ring-2 outline-none transition-all text-sm font-mono", editErrors.idNumber ? "border-rose-300 focus:border-rose-500 focus:ring-rose-500/20 bg-rose-50/50" : "border-slate-200 focus:border-indigo-500 focus:ring-indigo-500/20 hover:border-slate-300")} placeholder="证件编号" />
                      {editErrors.idNumber && <p className="text-[10px] text-rose-500 mt-1 font-medium">{editErrors.idNumber}</p>}
                    </div>
                  </div>
                  <IdentityVerificationStatus status={editIdentityVerification.status} outcome={editIdentityVerification.outcome} />
                  <div>
                    <label className="block text-[11px] font-bold text-slate-500 uppercase tracking-wider mb-1.5">入场模式</label>
                    <div className="flex gap-2">
                      <button type="button" onClick={() => setEditForm({...editForm, entryMode: 'single'})} className={`flex-1 px-3 py-2.5 rounded-xl text-xs font-bold transition-all border ${editForm.entryMode === 'single' ? 'bg-indigo-600 text-white border-indigo-600 shadow-sm' : 'bg-white text-slate-500 border-slate-200 hover:bg-slate-50 hover:border-slate-300'}`}>单次入场</button>
                      <button type="button" onClick={() => setEditForm({...editForm, entryMode: 'multiple'})} className={`flex-1 px-3 py-2.5 rounded-xl text-xs font-bold transition-all border ${editForm.entryMode === 'multiple' ? 'bg-indigo-600 text-white border-indigo-600 shadow-sm' : 'bg-white text-slate-500 border-slate-200 hover:bg-slate-50 hover:border-slate-300'}`}>多次入场</button>
                    </div>
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-500 uppercase tracking-wider mb-1.5">入场日期</label>
                    <div className="flex flex-wrap gap-2 items-stretch mb-2">
                      <button type="button" onClick={() => {
                        const ev = eventsData.find((e: any) => e.id === (editForm.eventId || selectedEventId));
                        setEditForm({...editForm, entryDateMode: 'event' as any, entryDate: ev?.date || '', entryDateEnd: ev?.dateEnd || ev?.date || ''} as any);
                      }} className={`px-3.5 py-2.5 rounded-xl text-xs font-bold transition-all border shrink-0 ${(editForm as any).entryDateMode !== 'custom' ? 'bg-indigo-600 text-white border-indigo-600 shadow-sm' : 'bg-white text-slate-500 border-slate-200 hover:bg-slate-50 hover:border-slate-300'}`}>跟随活动</button>
                      <button type="button" onClick={() => setEditForm({...editForm, entryDateMode: 'custom' as any} as any)} className={`px-3.5 py-2.5 rounded-xl text-xs font-bold transition-all border shrink-0 ${(editForm as any).entryDateMode === 'custom' ? 'bg-indigo-600 text-white border-indigo-600 shadow-sm' : 'bg-white text-slate-500 border-slate-200 hover:bg-slate-50 hover:border-slate-300'}`}>自定义</button>
                      {(editForm as any).entryDateMode !== 'custom' ? (
                        <div className="min-h-[44px] flex items-center px-3 rounded-xl bg-slate-50 border border-dashed border-slate-200 text-xs text-slate-500 w-full sm:flex-1 min-w-0">
                          {(() => { const ev = eventsData.find((e: any) => e.id === (editForm.eventId || selectedEventId)); return ev ? `${ev.date || '?'}${ev.dateEnd && ev.dateEnd !== ev.date ? ` → ${ev.dateEnd}` : ''}` : '请先选择活动'; })()}
                        </div>
                      ) : (
                        <div className="flex gap-1.5 items-center w-full sm:flex-1 min-w-0">
                          <input type="date" value={editForm.entryDate || businessDate(eventsData.find(item => item.id === (editForm.eventId || selectedEventId))?.timeZone)} onChange={e => setEditForm({...editForm, entryDate: e.target.value})} className="flex-1 min-w-0 bg-white border border-slate-200 text-slate-800 px-2 py-2.5 rounded-xl focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 outline-none transition-all text-[13px] font-mono hover:border-slate-300" />
                          <span className="text-slate-300 text-xs shrink-0">~</span>
                          <input type="date" value={editForm.entryDateEnd || editForm.entryDate || businessDate(eventsData.find(item => item.id === (editForm.eventId || selectedEventId))?.timeZone)} onChange={e => setEditForm({...editForm, entryDateEnd: e.target.value} as any)} className="flex-1 min-w-0 bg-white border border-slate-200 text-slate-800 px-2 py-2.5 rounded-xl focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 outline-none transition-all text-[13px] font-mono hover:border-slate-300" />
                        </div>
                      )}
                    </div>
                  </div>
                  {/* Photo edit */}
                  <div>
                    <label className="block text-[11px] font-bold text-slate-500 uppercase tracking-wider mb-1.5">人像照片</label>
                    <div className="flex items-center gap-3 bg-slate-50/80 p-3 rounded-xl border border-slate-100">
                      <div className="w-14 h-14 rounded-xl bg-white border border-slate-200 flex items-center justify-center overflow-hidden shrink-0 shadow-sm">
                        {((editForm as any).photo || (editPhotoMode === 'keep' && editingId ? photoUrls[editingId] : '')) ? (<img src={(editForm as any).photo || (editingId ? photoUrls[editingId] : '')} alt="preview" className="w-full h-full object-cover" />) : (<Users className="w-5 h-5 text-slate-300" />)}
                      </div>
                      <div className="flex-1 min-w-0 flex flex-col gap-1.5">
                        <div className="flex gap-2">
                          <label htmlFor="edit-ticket-photo-upload" className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-white border border-slate-200 text-slate-600 text-[11px] font-bold rounded-lg cursor-pointer hover:bg-slate-50 transition-colors shadow-sm active:scale-[0.97]"><Eye className="w-3.5 h-3.5" />更换照片</label>
                          {((editForm as any).photo || (editPhotoMode === 'keep' && editingId && photoUrls[editingId])) && (
                            <button type="button" onClick={() => { setEditPhotoMode('delete'); setEditForm(current => ({ ...current, photo: '' } as any)); }} className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-white border border-slate-200 text-rose-500 text-[11px] font-bold rounded-lg hover:bg-rose-50 transition-colors shadow-sm active:scale-[0.97]"><X className="w-3 h-3" />删除</button>
                          )}
                        </div>
                        <input type="file" accept="image/*" capture="environment" id="edit-ticket-photo-upload" className="hidden" onChange={async (e) => {
                          const file = e.target.files?.[0];
                          e.target.value = '';
                          if (!file) return;
                          try {
                            const photo = await prepareImageUpload(file);
                            setEditPhotoMode('replace');
                            setEditForm(current => ({ ...current, photo } as any));
                          } catch (error) {
                            toast.error(error instanceof Error ? error.message : '照片处理失败，请更换图片后重试');
                          }
                        }} />
                        <p className="text-[10px] text-slate-400">入场人脸比对参考</p>
                      </div>
                    </div>
                  </div>
                </form>
              </div>
              <div className="px-6 py-4 border-t border-slate-100 shrink-0 bg-white">
                <button type="submit" form="edit-ticket-form" disabled={pendingEditSubmit || savingEditTicket} className="w-full bg-indigo-600 text-white px-4 py-3 rounded-xl font-bold hover:bg-indigo-700 active:scale-[0.99] transition-all shadow-lg shadow-indigo-600/20 text-sm disabled:opacity-60 inline-flex items-center justify-center gap-2">
                  {(pendingEditSubmit || savingEditTicket) && <Loader2 className="w-4 h-4 animate-spin" />}
                  {savingEditTicket ? '保存中...' : pendingEditSubmit ? '身份核验中...' : '保存修改'}
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </motion.div>
  );
}
