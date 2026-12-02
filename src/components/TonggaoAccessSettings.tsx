import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CalendarDays,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  DoorOpen,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  RefreshCw,
  RotateCw,
  Save,
  Send,
  Trash2,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { confirmAction } from './GlobalConfirm';
import {
  clearTonggaoConfiguration,
  fetchTonggaoConfiguration,
  fetchTonggaoDeliveries,
  fetchTonggaoEvents,
  retryTonggaoDeliveries,
  saveTonggaoConfiguration,
  saveTonggaoEvent,
  supplementTonggaoDeliveries,
  testTonggaoConfiguration,
  type TonggaoConfigurationStatus,
  type TonggaoDeliveryRow,
  type TonggaoEventStatus,
} from '../api';
import { cn } from '../utils/cn';
import SettingsPageHeader, {
  settingsDangerButtonClass,
  settingsPrimaryButtonClass,
  settingsSecondaryButtonClass,
} from './SettingsPageHeader';

type EventDraft = {
  projectId: string;
  permissionCodes: string;
  deliveryEnabled: boolean;
  ticketDeliveryEnabled: boolean;
};

const STATUS_LABELS: Record<TonggaoDeliveryRow['status'], string> = {
  pending: '等待发送',
  sending: '发送中',
  retry_wait: '等待重试',
  succeeded: '已通过',
  failed: '失败',
  cancelled: '已撤销',
};

function draftFromEvent(event: TonggaoEventStatus): EventDraft {
  return {
    projectId: event.projectId,
    permissionCodes: event.permissionCodes.join(', '),
    deliveryEnabled: event.deliveryEnabled,
    ticketDeliveryEnabled: event.ticketDeliveryEnabled,
  };
}

function parsePermissionCodes(value: string) {
  return [...new Set(value.split(/[,，\n]/).map(item => item.trim()).filter(Boolean))].slice(0, 50);
}

function formatTime(value?: string) {
  if (!value) return '—';
  const date = new Date(value);
  return Number.isFinite(date.getTime()) ? date.toLocaleString('zh-CN', { hour12: false }) : '—';
}

function statusTone(status: TonggaoDeliveryRow['status']) {
  if (status === 'succeeded') return 'bg-[#1F2430] text-white';
  if (status === 'failed') return 'bg-rose-50 text-rose-700 border border-rose-200';
  return 'bg-[#F1F3F7] text-[#4B5568] border border-[#E2E6EE]';
}

function Counter({ label, value, tone }: { label: string; value: number; tone: string }) {
  return (
    <div className="rounded-2xl border border-[#E5E8F0] bg-[#F7F8FB] px-3 py-2.5">
      <p className="text-[11px] font-medium text-[#7A8296]">{label}</p>
      <p className={cn('mt-1 text-lg font-bold stat-number', tone)}>{value}</p>
    </div>
  );
}

export default function TonggaoAccessSettings() {
  const [configuration, setConfiguration] = useState<TonggaoConfigurationStatus | null>(null);
  const [events, setEvents] = useState<TonggaoEventStatus[]>([]);
  const [drafts, setDrafts] = useState<Record<string, EventDraft>>({});
  const [deliveries, setDeliveries] = useState<TonggaoDeliveryRow[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [eventFilter, setEventFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState<TonggaoDeliveryRow['status'] | ''>('');
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const [loading, setLoading] = useState(true);
  const [configurationError, setConfigurationError] = useState('');
  const [savingCredential, setSavingCredential] = useState(false);
  const [savingEventId, setSavingEventId] = useState('');
  const [busyAction, setBusyAction] = useState('');
  const [appId, setAppId] = useState('');
  const [appSecret, setAppSecret] = useState('');
  const [showSecrets, setShowSecrets] = useState(false);
  const pageSize = 30;

  const loadConfiguration = useCallback(async () => {
    try {
      const result = await fetchTonggaoConfiguration();
      setConfiguration(result);
      setConfigurationError('');
    } catch (error: any) {
      setConfigurationError(error?.message || '无法读取同高门禁配置');
    }
  }, []);

  const loadEvents = useCallback(async () => {
    const result = await fetchTonggaoEvents();
    setEvents(result.events);
    setDrafts(current => {
      const next: Record<string, EventDraft> = {};
      for (const event of result.events) next[event.id] = current[event.id] || draftFromEvent(event);
      return next;
    });
  }, []);

  const loadDeliveries = useCallback(async () => {
    const result = await fetchTonggaoDeliveries({
      eventId: eventFilter,
      status: statusFilter,
      page,
      pageSize,
    });
    setDeliveries(result.items);
    setTotal(result.total);
    setSelectedIds(current => new Set([...current].filter(id => result.items.some(item => item.id === id))));
  }, [eventFilter, page, statusFilter]);

  const refreshOperational = useCallback(async (showError = false) => {
    try {
      await Promise.all([loadEvents(), loadDeliveries()]);
    } catch (error: any) {
      if (showError) toast.error(error?.message || '门禁状态刷新失败');
    }
  }, [loadDeliveries, loadEvents]);

  useEffect(() => {
    let active = true;
    void Promise.all([loadConfiguration(), refreshOperational(true)]).finally(() => {
      if (active) setLoading(false);
    });
    return () => { active = false; };
  }, [loadConfiguration, refreshOperational]);

  useEffect(() => {
    const timer = window.setInterval(() => { void refreshOperational(false); }, 5_000);
    return () => window.clearInterval(timer);
  }, [refreshOperational]);

  const saveCredentials = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!appId.trim() || !appSecret.trim()) {
      toast.error('请同时填写 AppId 与 AppSecret');
      return;
    }
    setSavingCredential(true);
    try {
      setConfiguration(await saveTonggaoConfiguration({ appId: appId.trim(), appSecret: appSecret.trim() }));
      setAppId('');
      setAppSecret('');
      setShowSecrets(false);
      setConfigurationError('');
      toast.success('同高凭证已在服务器加密保存');
    } catch (error: any) {
      toast.error(error?.message || '同高凭证保存失败');
    } finally {
      setSavingCredential(false);
    }
  };

  const testConfiguration = async () => {
    setBusyAction('test');
    try {
      const result = await testTonggaoConfiguration();
      toast.success(result.safeMessage || '本地配置检查通过');
    } catch (error: any) {
      toast.error(error?.message || '本地配置检查失败');
    } finally {
      setBusyAction('');
    }
  };

  const clearConfiguration = async () => {
    if (!await confirmAction('确认清除设置中心保存的同高凭证吗？已开启活动会停止新推送，撤销任务会等待重新配置凭证。')) return;
    setBusyAction('clear');
    try {
      setConfiguration(await clearTonggaoConfiguration());
      setAppId('');
      setAppSecret('');
      toast.success('同高凭证已清除');
    } catch (error: any) {
      toast.error(error?.message || '同高凭证清除失败');
    } finally {
      setBusyAction('');
    }
  };

  const changeDraft = (eventId: string, patch: Partial<EventDraft>) => {
    setDrafts(current => ({
      ...current,
      [eventId]: { ...current[eventId], ...patch },
    }));
  };

  const persistEvent = async (event: TonggaoEventStatus) => {
    const draft = drafts[event.id] || draftFromEvent(event);
    if (draft.deliveryEnabled && !draft.projectId.trim()) {
      toast.error('开启门禁前必须填写同高 ProjectId');
      return;
    }
    const projectChanged = Boolean(event.projectId && event.projectId !== draft.projectId.trim());
    const ticketClosing = event.ticketDeliveryEnabled && !draft.ticketDeliveryEnabled;
    const opening = !event.deliveryEnabled && draft.deliveryEnabled;
    if (projectChanged && !await confirmAction('ProjectId 变更会撤销旧项目中的已推送人员，并在新项目重新补推。确认继续吗？')) return;
    if (ticketClosing && !await confirmAction('关闭赠票推送会撤销已经推送到同高的赠票人员。确认继续吗？')) return;
    if (opening && !await confirmAction(`确认开启“${event.title}”的门禁推送吗？符合条件的登记人员会立即进入后台队列。`)) return;

    setSavingEventId(event.id);
    try {
      await saveTonggaoEvent(event.id, {
        projectId: draft.projectId.trim(),
        deliveryEnabled: draft.deliveryEnabled,
        ticketDeliveryEnabled: draft.ticketDeliveryEnabled,
        permissionCodes: parsePermissionCodes(draft.permissionCodes),
      });
      setDrafts(current => {
        const next = { ...current };
        delete next[event.id];
        return next;
      });
      await refreshOperational(true);
      toast.success(draft.deliveryEnabled ? '活动门禁设置已保存，后台开始同步' : '活动门禁设置已保存');
    } catch (error: any) {
      toast.error(error?.message || '活动门禁设置保存失败');
    } finally {
      setSavingEventId('');
    }
  };

  const supplement = async (event: TonggaoEventStatus) => {
    if (!event.deliveryEnabled) {
      toast.error('请先开启该活动的门禁推送');
      return;
    }
    setBusyAction(`supplement:${event.id}`);
    try {
      const result = await supplementTonggaoDeliveries({
        eventId: event.id,
        populations: event.ticketDeliveryEnabled ? ['event_person', 'ticket'] : ['event_person'],
      });
      await refreshOperational(false);
      toast.success(result.enqueued ? `已补充排队 ${result.enqueued} 项` : '当前没有遗漏或待补推人员');
    } catch (error: any) {
      toast.error(error?.message || '手动补推失败');
    } finally {
      setBusyAction('');
    }
  };

  const retrySelected = async () => {
    const ids = [...selectedIds].slice(0, 100);
    if (!ids.length) return;
    setBusyAction('retry');
    try {
      const result = await retryTonggaoDeliveries(ids);
      setSelectedIds(new Set());
      await refreshOperational(false);
      toast.success(`已重新排队 ${result.retried} 项`);
    } catch (error: any) {
      toast.error(error?.message || '任务重试失败');
    } finally {
      setBusyAction('');
    }
  };

  const retryableIds = useMemo(() => deliveries
    .filter(item => item.status === 'failed')
    .map(item => item.id), [deliveries]);
  const pageCount = Math.max(1, Math.ceil(total / pageSize));

  return (
    <div className="w-full space-y-5 pb-4">
      <SettingsPageHeader
        icon={<DoorOpen className="h-4.5 w-4.5" />}
        title="门禁管理"
        description="先收集并核验，再按活动开启自动推送；保留手动补推与完整结果日志。"
        actions={(
          <span className={cn(
            'inline-flex min-h-9 shrink-0 items-center gap-2 rounded-full border px-3.5 text-xs font-semibold',
            configuration?.configured
              ? 'border-[#1F2430] bg-[#1F2430] text-white'
              : 'border-[#DCE0E9] bg-[#F4F6FA] text-[#5A6275]',
          )}>
            {loading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : configuration?.configured ? <CheckCircle2 className="h-3.5 w-3.5" /> : <AlertTriangle className="h-3.5 w-3.5" />}
            {loading ? '正在检查' : configuration?.configured ? '凭证已配置' : '凭证待配置'}
          </span>
        )}
      />

      <section className="nixtio-card overflow-hidden rounded-[26px]">
        <div className="space-y-5 p-5 sm:p-6">
          {configurationError && (
            <div className="flex flex-col gap-3 rounded-2xl border border-rose-200 bg-rose-50 p-4 sm:flex-row sm:items-center sm:justify-between">
              <p className="text-xs font-medium text-rose-700">{configurationError}</p>
              <button type="button" onClick={() => void loadConfiguration()} className="inline-flex min-h-10 items-center justify-center gap-2 rounded-full border border-rose-200 bg-white px-4 text-xs font-semibold text-rose-700 cursor-pointer">
                <RefreshCw className="h-3.5 w-3.5" /> 重新检查
              </button>
            </div>
          )}

          <div className="rounded-[22px] border border-[#E5E8F0] bg-[#F7F8FB] p-4 sm:p-5">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
              <div>
                <div className="flex items-center gap-2"><KeyRound className="h-4 w-4 text-[#4B5568]" /><h3 className="text-sm font-bold text-[#1A1F2C]">同高开放接口凭证</h3></div>
                <p className="mt-1 text-xs leading-relaxed text-[#7A8296]">AppId 与 AppSecret 只提交到服务器加密存储，旧值永不回显，也不会保存在浏览器。</p>
              </div>
              <button type="button" onClick={() => setShowSecrets(value => !value)} className={settingsSecondaryButtonClass}>
                {showSecrets ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}{showSecrets ? '隐藏本次输入' : '显示本次输入'}
              </button>
            </div>
            <form onSubmit={saveCredentials} className="mt-4 space-y-4">
              <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                <label className="block min-w-0">
                  <span className="mb-1.5 block text-xs font-semibold text-[#4E566E]">AppId</span>
                  <input type={showSecrets ? 'text' : 'password'} autoComplete="new-password" spellCheck={false} value={appId} onChange={event => setAppId(event.target.value)} maxLength={256} placeholder={configuration?.configured ? '填写新的 AppId 以轮换' : '输入同高 AppId'} className="min-h-11 w-full rounded-2xl border border-[#E2E6EE] bg-white px-4 text-sm font-medium text-[#1A1F2C] outline-none focus:border-[#4B5568]/50 focus:ring-4 focus:ring-[#4B5568]/10" />
                </label>
                <label className="block min-w-0">
                  <span className="mb-1.5 block text-xs font-semibold text-[#4E566E]">AppSecret</span>
                  <input type={showSecrets ? 'text' : 'password'} autoComplete="new-password" spellCheck={false} value={appSecret} onChange={event => setAppSecret(event.target.value)} maxLength={512} placeholder={configuration?.configured ? '填写新的 AppSecret 以轮换' : '输入同高 AppSecret'} className="min-h-11 w-full rounded-2xl border border-[#E2E6EE] bg-white px-4 text-sm font-medium text-[#1A1F2C] outline-none focus:border-[#4B5568]/50 focus:ring-4 focus:ring-[#4B5568]/10" />
                </label>
              </div>
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <p className="text-xs leading-relaxed text-[#7A8296]">“检查配置”只检查服务器是否已安全保存凭证，不会向同高发送任何人员数据。</p>
                <div className="flex flex-col gap-2 sm:flex-row">
                  <button type="button" disabled={!configuration?.configured || Boolean(busyAction)} onClick={() => void testConfiguration()} className={settingsSecondaryButtonClass}><RefreshCw className={cn('h-3.5 w-3.5', busyAction === 'test' && 'animate-spin')} />检查配置</button>
                  {configuration?.credentialsManaged && <button type="button" disabled={Boolean(busyAction)} onClick={() => void clearConfiguration()} className={settingsDangerButtonClass}><Trash2 className="h-3.5 w-3.5" />清除凭证</button>}
                  <button type="submit" disabled={savingCredential || !appId.trim() || !appSecret.trim()} className={settingsPrimaryButtonClass}>{savingCredential ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}{savingCredential ? '正在加密保存' : configuration?.configured ? '保存并轮换' : '保存凭证'}</button>
                </div>
              </div>
            </form>
          </div>
        </div>
      </section>

      <section className="nixtio-card rounded-[26px] p-5 sm:p-6 space-y-4">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between pb-3.5 border-b border-[#EFF1F6]">
          <div><h3 className="text-[15px] font-bold text-[#1A1F2C]">活动推送控制</h3><p className="mt-1 text-xs text-[#7A8296]">每场活动手动填写同高 ProjectId 后再开启；赠票推送默认关闭。</p></div>
          <button type="button" onClick={() => void refreshOperational(true)} className={settingsSecondaryButtonClass}><RefreshCw className="h-3.5 w-3.5" />刷新状态</button>
        </div>

        {events.length === 0 ? (
          <div className="rounded-[22px] border border-dashed border-[#DCE0E9] bg-[#F7F8FB] p-10 text-center"><CalendarDays className="mx-auto h-8 w-8 text-[#98A0B3]" /><p className="mt-3 text-sm font-bold text-[#3F485C]">暂无活动</p></div>
        ) : (
          <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
            {events.map(event => {
              const draft = drafts[event.id] || draftFromEvent(event);
              const saving = savingEventId === event.id;
              return (
                <article key={event.id} className="rounded-[22px] border border-[#E5E8F0] bg-white/80 p-4 sm:p-5">
                  <div className="flex items-start gap-3">
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-[#F1F3F7] border border-[#E5E8F0] text-[#4B5568]"><CalendarDays className="h-4.5 w-4.5" /></div>
                    <div className="min-w-0 flex-1"><h4 className="truncate text-sm font-bold text-[#1A1F2C]">{event.title || '未命名活动'}</h4><p className="mt-0.5 text-xs text-[#7A8296] date-number">{event.date || '日期待定'}{event.dateEnd ? ` → ${event.dateEnd}` : ''}</p></div>
                    <span className={cn('rounded-full px-2.5 py-1 text-[11px] font-semibold', event.deliveryEnabled ? 'bg-[#1F2430] text-white' : 'bg-[#F1F3F7] text-[#5A6275]')}>{event.deliveryEnabled ? '自动推送中' : '当前关闭'}</span>
                  </div>

                  <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
                    <Counter label="符合条件" value={event.eligible || 0} tone="text-[#1A1F2C]" />
                    <Counter label="已通过" value={event.counters.succeeded || 0} tone="text-[#2C3242]" />
                    <Counter label="等待中" value={(event.counters.pending || 0) + (event.counters.sending || 0) + (event.counters.retry_wait || 0)} tone="text-[#5A6275]" />
                    <Counter label="失败" value={event.counters.failed || 0} tone="text-rose-600" />
                  </div>

                  <div data-tonggao-delivery-options className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-1">
                    <label className="block min-w-0"><span className="mb-1.5 block text-xs font-semibold text-[#4E566E]">同高 ProjectId</span><input value={draft.projectId} onChange={e => changeDraft(event.id, { projectId: e.target.value })} maxLength={120} placeholder="开启前必须填写" className="min-h-11 w-full rounded-2xl border border-[#E2E6EE] bg-[#F7F8FB] px-3.5 text-sm font-medium text-[#1A1F2C] outline-none focus:bg-white focus:border-[#4B5568]/50" /></label>
                    <label className="block min-w-0"><span className="mb-1.5 block text-xs font-semibold text-[#4E566E]">权限编码（逗号分隔，可选）</span><input value={draft.permissionCodes} onChange={e => changeDraft(event.id, { permissionCodes: e.target.value })} maxLength={1000} placeholder="例如 A, VIP" className="min-h-11 w-full rounded-2xl border border-[#E2E6EE] bg-[#F7F8FB] px-3.5 text-sm font-medium text-[#1A1F2C] outline-none focus:bg-white focus:border-[#4B5568]/50" /></label>
                  </div>

                  <div data-tonggao-delivery-switches className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-1">
                    <div data-tonggao-delivery-option className="flex min-h-[76px] items-center justify-between gap-4 rounded-2xl border border-[#E5E8F0] bg-[#F7F8FB] px-4 py-3">
                      <div className="min-w-0 flex-1">
                        <span className="block text-xs font-bold text-[#1A1F2C]">活动人员自动推送</span>
                        <span className="mt-0.5 block text-[11px] leading-relaxed text-[#7A8296]">开启后后台自动补推及同步变更</span>
                      </div>
                      <button
                        data-tonggao-delivery-switch
                        type="button"
                        role="switch"
                        aria-checked={draft.deliveryEnabled}
                        aria-label={`活动人员自动推送${draft.deliveryEnabled ? '已开启' : '已关闭'}`}
                        title={draft.deliveryEnabled ? '关闭活动人员自动推送' : '开启活动人员自动推送'}
                        onClick={() => changeDraft(event.id, { deliveryEnabled: !draft.deliveryEnabled })}
                        className={cn(
                          'inline-flex h-7 w-12 shrink-0 items-center overflow-hidden rounded-full border p-0.5 transition-colors focus:outline-none cursor-pointer',
                          draft.deliveryEnabled
                            ? 'justify-end border-[#2C3242] bg-[#2C3242]'
                            : 'justify-start border-[#D5DAE5] bg-[#DCE0E9]',
                        )}
                      >
                        <span data-tonggao-switch-knob className="h-5.5 w-5.5 shrink-0 rounded-full bg-white shadow-sm" />
                      </button>
                    </div>
                    <div data-tonggao-delivery-option className="flex min-h-[76px] items-center justify-between gap-4 rounded-2xl border border-[#E5E8F0] bg-[#F7F8FB] px-4 py-3">
                      <div className="min-w-0 flex-1">
                        <span className="block text-xs font-bold text-[#1A1F2C]">赠票人员推送</span>
                        <span className="mt-0.5 block text-[11px] leading-relaxed text-[#7A8296]">默认关闭；关闭会撤销已推送赠票</span>
                      </div>
                      <button
                        data-tonggao-ticket-switch
                        type="button"
                        role="switch"
                        aria-checked={draft.ticketDeliveryEnabled}
                        aria-label={`赠票人员推送${draft.ticketDeliveryEnabled ? '已开启' : '已关闭'}`}
                        title={draft.ticketDeliveryEnabled ? '关闭赠票人员推送' : '开启赠票人员推送'}
                        onClick={() => changeDraft(event.id, { ticketDeliveryEnabled: !draft.ticketDeliveryEnabled })}
                        className={cn(
                          'inline-flex h-7 w-12 shrink-0 items-center overflow-hidden rounded-full border p-0.5 transition-colors focus:outline-none cursor-pointer',
                          draft.ticketDeliveryEnabled
                            ? 'justify-end border-[#2C3242] bg-[#2C3242]'
                            : 'justify-start border-[#D5DAE5] bg-[#DCE0E9]',
                        )}
                      >
                        <span data-tonggao-switch-knob className="h-5.5 w-5.5 shrink-0 rounded-full bg-white shadow-sm" />
                      </button>
                    </div>
                  </div>

                  <div data-tonggao-event-actions className="mt-4 grid w-full grid-cols-1 gap-2 border-t border-[#EFF1F6] pt-4 sm:ml-auto sm:max-w-sm sm:grid-cols-2">
                    <button data-tonggao-supplement-action className={cn(settingsSecondaryButtonClass, 'w-full px-5 text-sm')} type="button" disabled={!event.deliveryEnabled || Boolean(busyAction)} onClick={() => void supplement(event)}>{busyAction === `supplement:${event.id}` ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />}手动补推</button>
                    <button data-tonggao-save-action className={cn(settingsPrimaryButtonClass, 'w-full px-5 text-sm')} type="button" disabled={Boolean(savingEventId)} onClick={() => void persistEvent(event)}>{saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}保存活动门禁</button>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      <section className="nixtio-card rounded-[26px] p-5 sm:p-6">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
          <div><h3 className="text-[15px] font-bold text-[#1A1F2C]">推送日志</h3><p className="mt-1 text-xs text-[#7A8296]">这里只显示遮罩姓名、工牌号和安全错误摘要，不展示证件号或密钥。</p></div>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
            <select value={eventFilter} onChange={e => { setEventFilter(e.target.value); setPage(1); }} className="min-h-11 rounded-full border border-[#E2E6EE] bg-[#F7F8FB] px-3.5 text-xs font-semibold text-[#3F485C] outline-none"><option value="">全部活动</option>{events.map(event => <option key={event.id} value={event.id}>{event.title}</option>)}</select>
            <select value={statusFilter} onChange={e => { setStatusFilter(e.target.value as TonggaoDeliveryRow['status'] | ''); setPage(1); }} className="min-h-11 rounded-full border border-[#E2E6EE] bg-[#F7F8FB] px-3.5 text-xs font-semibold text-[#3F485C] outline-none"><option value="">全部状态</option>{Object.entries(STATUS_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select>
            <button type="button" disabled={!selectedIds.size || busyAction === 'retry'} onClick={() => void retrySelected()} className={settingsPrimaryButtonClass}>{busyAction === 'retry' ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RotateCw className="h-3.5 w-3.5" />}重试选中 ({selectedIds.size})</button>
          </div>
        </div>

        <div className="mt-5 space-y-3 md:hidden">
          {deliveries.map(item => (
            <article key={item.id} className="rounded-2xl border border-[#E5E8F0] bg-[#F7F8FB] p-4">
              <div className="flex items-start justify-between gap-3"><div className="min-w-0"><p className="truncate text-sm font-bold text-[#1A1F2C]">{item.subjectLabel} <span className="stat-number text-xs text-[#7A8296]">{item.userCode}</span></p><p className="mt-1 text-xs text-[#7A8296]">{events.find(event => event.id === item.eventId)?.title || '已删除活动'} · {item.population === 'ticket' ? '赠票' : '活动人员'}</p></div><span className={cn('shrink-0 rounded-full px-2.5 py-1 text-[10px] font-semibold', statusTone(item.status))}>{STATUS_LABELS[item.status]}</span></div>
              {(item.safeMessage || item.safeCode) && <p className="mt-3 break-words text-xs leading-relaxed text-[#5A6275]">{item.safeMessage || item.safeCode}</p>}
              <div className="mt-3 flex items-center justify-between border-t border-[#E5E8F0] pt-3"><span className="text-[11px] text-[#7A8296] date-number">{formatTime(item.updatedAt || item.createdAt)}</span>{item.status === 'failed' && <label className="flex min-h-11 items-center gap-2 text-xs font-semibold text-rose-700"><input type="checkbox" checked={selectedIds.has(item.id)} onChange={() => setSelectedIds(current => { const next = new Set(current); if (next.has(item.id)) next.delete(item.id); else next.add(item.id); return next; })} className="h-4 w-4 rounded border-slate-300" />选择重试</label>}</div>
            </article>
          ))}
        </div>

        <div className="mt-5 hidden md:block overflow-x-auto">
          <table className="w-full min-w-[900px] table-fixed border-separate border-spacing-0 text-left">
            <thead><tr className="text-[11px] font-semibold text-[#7A8296]"><th className="w-10 border-b border-[#EFF1F6] py-3"></th><th className="border-b border-[#EFF1F6] py-3 pr-3">人员</th><th className="w-28 border-b border-[#EFF1F6] py-3 pr-3">类型</th><th className="w-28 border-b border-[#EFF1F6] py-3 pr-3">状态</th><th className="w-64 border-b border-[#EFF1F6] py-3 pr-3">结果</th><th className="w-40 border-b border-[#EFF1F6] py-3">更新时间</th></tr></thead>
            <tbody>{deliveries.map(item => <tr key={item.id} className="text-xs text-[#3F485C]"><td className="border-b border-[#F1F3F7] py-3"><input type="checkbox" disabled={item.status !== 'failed'} checked={selectedIds.has(item.id)} onChange={() => setSelectedIds(current => { const next = new Set(current); if (next.has(item.id)) next.delete(item.id); else next.add(item.id); return next; })} className="h-4 w-4 rounded border-slate-300 disabled:opacity-30" /></td><td className="border-b border-[#F1F3F7] py-3 pr-3"><p className="truncate font-bold text-[#1A1F2C]">{item.subjectLabel}</p><p className="mt-1 truncate stat-number text-[11px] text-[#7A8296]">{item.userCode || '—'}</p></td><td className="border-b border-[#F1F3F7] py-3 pr-3">{item.population === 'ticket' ? '赠票' : '活动人员'}</td><td className="border-b border-[#F1F3F7] py-3 pr-3"><span className={cn('rounded-full px-2.5 py-1 text-[10px] font-semibold', statusTone(item.status))}>{STATUS_LABELS[item.status]}</span></td><td className="border-b border-[#F1F3F7] py-3 pr-3"><p className="truncate">{item.safeMessage || '—'}</p><p className="mt-1 truncate stat-number text-[10px] text-[#8A92A6]">{item.safeCode || item.requestId || ''}</p></td><td className="border-b border-[#F1F3F7] py-3 text-[11px] text-[#7A8296] date-number">{formatTime(item.updatedAt || item.createdAt)}</td></tr>)}</tbody>
          </table>
        </div>

        {!deliveries.length && <div className="py-12 text-center text-xs font-medium text-[#8A92A6]">当前筛选下暂无推送记录</div>}
        <div className="mt-4 flex flex-col gap-3 border-t border-[#EFF1F6] pt-4 sm:flex-row sm:items-center sm:justify-between"><label className="flex min-h-11 items-center gap-2 text-xs font-medium text-[#5A6275]"><input type="checkbox" disabled={!retryableIds.length} checked={retryableIds.length > 0 && retryableIds.every(id => selectedIds.has(id))} onChange={event => setSelectedIds(event.target.checked ? new Set(retryableIds) : new Set())} className="h-4 w-4 rounded border-slate-300" />选择本页全部失败任务</label><div className="flex items-center justify-end gap-2"><span className="text-xs text-[#7A8296] stat-number">共 {total} 项 · 第 {page}/{pageCount} 页</span><button type="button" disabled={page <= 1} onClick={() => setPage(value => Math.max(1, value - 1))} className="inline-flex min-h-10 min-w-10 items-center justify-center rounded-full border border-[#E2E6EE] text-[#4B5568] disabled:opacity-30 cursor-pointer"><ChevronLeft className="h-4 w-4" /></button><button type="button" disabled={page >= pageCount} onClick={() => setPage(value => Math.min(pageCount, value + 1))} className="inline-flex min-h-10 min-w-10 items-center justify-center rounded-full border border-[#E2E6EE] text-[#4B5568] disabled:opacity-30 cursor-pointer"><ChevronRight className="h-4 w-4" /></button></div></div>
      </section>
    </div>
  );
}
