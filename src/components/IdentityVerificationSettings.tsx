import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  CalendarDays,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  ReceiptText,
  RefreshCw,
  RotateCw,
  Save,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import toast from 'react-hot-toast';
import {
  clearIdentityVerificationConfiguration,
  fetchIdentityVerificationConfigurationStatus,
  rotateIdentityVerificationReceiptSecret,
  saveIdentityVerificationConfiguration,
  saveNow,
  type IdentityVerificationConfigurationStatus,
} from '../api';
import { eventsData, type Event } from '../store';
import { cn } from '../utils/cn';
import SettingsPageHeader, {
  settingsDangerButtonClass,
  settingsPrimaryButtonClass,
  settingsSecondaryButtonClass,
} from './SettingsPageHeader';

function ConfigurationItem({
  configured,
  icon,
  title,
  description,
}: {
  configured: boolean;
  icon: React.ReactNode;
  title: string;
  description: string;
}) {
  return (
    <div className="rounded-[22px] border border-[#E5E8F0] bg-[#F7F8FB] p-4 transition-colors">
      <div className="flex items-start gap-3">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-white border border-[#E5E8F0] text-[#4B5568]">
          {icon}
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <p className="text-sm font-bold text-[#1A1F2C]">{title}</p>
            <span className={cn(
              'inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[10px] font-semibold border',
              configured ? 'bg-[#1F2430] text-white border-[#1F2430]' : 'bg-white text-[#5A6275] border-[#DCE0E9]',
            )}>
              {configured ? <CheckCircle2 className="h-3 w-3" /> : <AlertTriangle className="h-3 w-3" />}
              {configured ? '已配置' : '待配置'}
            </span>
          </div>
          <p className="mt-1 break-words [overflow-wrap:anywhere] text-xs leading-relaxed text-[#7A8296]">{description}</p>
        </div>
      </div>
    </div>
  );
}

export default function IdentityVerificationSettings() {
  const [configuration, setConfiguration] = useState<IdentityVerificationConfigurationStatus | null>(null);
  const [configurationLoading, setConfigurationLoading] = useState(true);
  const [configurationError, setConfigurationError] = useState('');
  const [events, setEvents] = useState<Event[]>(() => [...eventsData]);
  const [savingEventId, setSavingEventId] = useState('');
  const [secretId, setSecretId] = useState('');
  const [secretKey, setSecretKey] = useState('');
  const [secretsVisible, setSecretsVisible] = useState(false);
  const [savingConfiguration, setSavingConfiguration] = useState(false);
  const [rotatingReceipt, setRotatingReceipt] = useState(false);
  const [clearingConfiguration, setClearingConfiguration] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);

  const loadConfiguration = useCallback(async () => {
    setConfigurationLoading(true);
    setConfigurationError('');
    try {
      setConfiguration(await fetchIdentityVerificationConfigurationStatus());
    } catch (error: any) {
      setConfiguration(null);
      setConfigurationError(error?.message || '无法读取身份核验服务状态');
    } finally {
      setConfigurationLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadConfiguration();
  }, [loadConfiguration]);

  useEffect(() => {
    const syncEvents = () => setEvents([...eventsData]);
    window.addEventListener('system-settings-changed', syncEvents);
    return () => window.removeEventListener('system-settings-changed', syncEvents);
  }, []);

  const handleSaveConfiguration = async (event: React.FormEvent) => {
    event.preventDefault();
    if (savingConfiguration || rotatingReceipt || clearingConfiguration) return;
    if (!secretId.trim() || !secretKey.trim()) {
      toast.error('请同时填写 SecretId 与 SecretKey');
      return;
    }
    setSavingConfiguration(true);
    try {
      const next = await saveIdentityVerificationConfiguration({
        secretId: secretId.trim(),
        secretKey: secretKey.trim(),
      });
      setConfiguration(next);
      setSecretId('');
      setSecretKey('');
      setSecretsVisible(false);
      setConfigurationError('');
      toast.success('腾讯云密钥已加密保存并立即生效');
    } catch (error: any) {
      toast.error(error?.message || '腾讯云密钥保存失败');
    } finally {
      setSavingConfiguration(false);
    }
  };

  const handleRotateReceiptSecret = async () => {
    if (savingConfiguration || rotatingReceipt || clearingConfiguration) return;
    if (events.some(event => event.identityVerificationEnabled === true)) {
      toast.error('请先关闭所有活动的身份核验，再轮换回执密钥');
      return;
    }
    setRotatingReceipt(true);
    try {
      const next = await rotateIdentityVerificationReceiptSecret();
      setConfiguration(next);
      setConfigurationError('');
      toast.success('独立回执密钥已由服务器重新生成');
    } catch (error: any) {
      toast.error(error?.message || '回执密钥轮换失败');
    } finally {
      setRotatingReceipt(false);
    }
  };

  const handleClearConfiguration = async () => {
    if (savingConfiguration || rotatingReceipt || clearingConfiguration) return;
    if (events.some(event => event.identityVerificationEnabled === true)) {
      toast.error('请先关闭所有活动的身份核验，再清除密钥');
      return;
    }
    setClearingConfiguration(true);
    try {
      const next = await clearIdentityVerificationConfiguration();
      setConfiguration(next);
      setSecretId('');
      setSecretKey('');
      setSecretsVisible(false);
      setConfirmClear(false);
      setConfigurationError('');
      toast.success(next.configured ? '设置中心密钥已清除，当前使用服务器环境配置' : '身份核验密钥已清除');
    } catch (error: any) {
      toast.error(error?.message || '身份核验密钥清除失败');
    } finally {
      setClearingConfiguration(false);
    }
  };

  const toggleEventVerification = async (eventId: string) => {
    if (savingEventId) return;
    const selectedEvent = eventsData.find(event => event.id === eventId);
    if (!selectedEvent) return;

    const nextEnabled = selectedEvent.identityVerificationEnabled !== true;
    if (nextEnabled && configuration?.configured !== true) {
      toast.error('请先完成腾讯云密钥和独立回执密钥配置');
      return;
    }

    const previousEvents = eventsData.map(event => ({ ...event }));
    const updatedEvents = eventsData.map(event => event.id === eventId
      ? { ...event, identityVerificationEnabled: nextEnabled }
      : event);
    setSavingEventId(eventId);
    eventsData.splice(0, eventsData.length, ...updatedEvents);
    setEvents([...updatedEvents]);

    try {
      await saveNow();
      toast.success(nextEnabled ? '已开启该活动的身份证姓名核验' : '已关闭远程核验，继续使用本地格式校验');
      window.dispatchEvent(new CustomEvent('system-settings-changed', {
        detail: { source: 'identity-verification-settings' },
      }));
    } catch (error: any) {
      eventsData.splice(0, eventsData.length, ...previousEvents);
      setEvents([...previousEvents]);
      toast.error(error?.message || '身份核验设置保存失败');
    } finally {
      setSavingEventId('');
    }
  };

  const providerReady = configuration?.configured === true;

  return (
    <div className="w-full space-y-5 pb-4">
      <SettingsPageHeader
        icon={<ShieldCheck className="h-4.5 w-4.5" />}
        title="身份证姓名二要素核验"
        description="服务配置与活动开关集中管理；关闭后只执行本地证件格式校验。"
        actions={(
          <div className={cn(
            'inline-flex min-h-9 shrink-0 items-center gap-2 rounded-full border px-3.5 text-xs font-semibold',
            configurationLoading
              ? 'border-[#E2E6EE] bg-[#F4F6FA] text-[#5A6275]'
              : providerReady
                ? 'border-[#1F2430] bg-[#1F2430] text-white'
                : 'border-[#DCE0E9] bg-[#F4F6FA] text-[#5A6275]',
          )}>
            {configurationLoading
              ? <Loader2 className="h-3.5 w-3.5 animate-spin" />
              : providerReady
                ? <CheckCircle2 className="h-3.5 w-3.5" />
                : <AlertTriangle className="h-3.5 w-3.5" />}
            {configurationLoading ? '正在检查' : providerReady ? '服务已就绪' : '服务待配置'}
          </div>
        )}
      />

      <section className="nixtio-card overflow-hidden rounded-[26px]">
        <div className="space-y-5 p-5 sm:p-6">
          {configurationError ? (
            <div className="flex flex-col gap-3 rounded-2xl border border-rose-200 bg-rose-50 p-4 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <p className="text-sm font-bold text-rose-700">服务状态读取失败</p>
                <p className="mt-1 text-xs text-rose-600">{configurationError}</p>
              </div>
              <button type="button" onClick={() => void loadConfiguration()} className="inline-flex min-h-10 items-center justify-center gap-2 rounded-full border border-rose-200 bg-white px-4 text-xs font-semibold text-rose-700 transition-colors hover:bg-rose-100 cursor-pointer">
                <RefreshCw className="h-3.5 w-3.5" /> 重新检查
              </button>
            </div>
          ) : !configurationLoading && (
            <>
              <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2">
                <ConfigurationItem
                  configured={configuration?.credentialsConfigured === true}
                  icon={<KeyRound className="h-4.5 w-4.5" />}
                  title="腾讯云密钥"
                  description={configuration?.credentialsManaged
                    ? '由设置中心加密托管；旧值永不回显，可在下方填写新密钥完成轮换。'
                    : configuration?.credentialsConfigured
                      ? '当前由服务器环境变量提供；下方保存后将切换为设置中心加密托管。'
                      : '在下方填写腾讯云 SecretId 与 SecretKey。'}
                />
                <ConfigurationItem
                  configured={configuration?.receiptSecretConfigured === true}
                  icon={<ReceiptText className="h-4.5 w-4.5" />}
                  title="独立回执密钥"
                  description={configuration?.receiptSecretManaged
                    ? '由服务器生成并加密托管，仅用于防伪回执签名，不会返回浏览器。'
                    : configuration?.receiptSecretConfigured
                      ? '当前由服务器环境变量提供；不会返回浏览器。'
                      : '首次保存腾讯云密钥时由服务器自动生成，无需手工创建或保管。'}
                />
              </div>

              <div className="rounded-[22px] border border-[#E5E8F0] bg-[#F7F8FB] p-4 sm:p-5">
                <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                  <div>
                    <h3 className="text-sm font-bold text-[#1A1F2C]">填写腾讯云 API 密钥</h3>
                    <p className="mt-1 text-xs leading-relaxed text-[#7A8296]">通过 HTTPS 直接提交到服务端加密存储。保存成功后输入框会清空；留空不会读取或回显旧密钥。</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSecretsVisible(value => !value)}
                    className={settingsSecondaryButtonClass}
                  >
                    {secretsVisible ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    {secretsVisible ? '隐藏本次输入' : '显示本次输入'}
                  </button>
                </div>

                <form onSubmit={handleSaveConfiguration} className="mt-4 space-y-4">
                  <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                    <label className="block min-w-0">
                      <span className="mb-1.5 block text-xs font-semibold text-[#4E566E]">SecretId</span>
                      <input
                        type={secretsVisible ? 'text' : 'password'}
                        name="tencent-secret-id"
                        autoComplete="new-password"
                        spellCheck={false}
                        value={secretId}
                        onChange={event => setSecretId(event.target.value)}
                        placeholder={configuration?.credentialsConfigured ? '填写新的 SecretId 以轮换' : '例如 AKIDxxxxxxxx'}
                        maxLength={256}
                        className="min-h-11 w-full rounded-2xl border border-[#E2E6EE] bg-white px-4 text-sm font-medium text-[#1A1F2C] outline-none transition focus:border-[#4B5568]/50 focus:ring-4 focus:ring-[#4B5568]/10"
                      />
                    </label>
                    <label className="block min-w-0">
                      <span className="mb-1.5 block text-xs font-semibold text-[#4E566E]">SecretKey</span>
                      <input
                        type={secretsVisible ? 'text' : 'password'}
                        name="tencent-secret-key"
                        autoComplete="new-password"
                        spellCheck={false}
                        value={secretKey}
                        onChange={event => setSecretKey(event.target.value)}
                        placeholder={configuration?.credentialsConfigured ? '填写新的 SecretKey 以轮换' : '输入腾讯云 SecretKey'}
                        maxLength={512}
                        className="min-h-11 w-full rounded-2xl border border-[#E2E6EE] bg-white px-4 text-sm font-medium text-[#1A1F2C] outline-none transition focus:border-[#4B5568]/50 focus:ring-4 focus:ring-[#4B5568]/10"
                      />
                    </label>
                  </div>
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <p className="text-xs leading-relaxed text-[#7A8296]">两项必须同时填写；浏览器不会保存到本地缓存，服务端也不会在日志中记录密钥正文。</p>
                    <button
                      type="submit"
                      disabled={savingConfiguration || rotatingReceipt || clearingConfiguration || !secretId.trim() || !secretKey.trim()}
                      className={settingsPrimaryButtonClass}
                    >
                      {savingConfiguration ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
                      {savingConfiguration ? '正在加密保存' : configuration?.credentialsConfigured ? '保存并轮换密钥' : '保存并启用服务'}
                    </button>
                  </div>
                </form>
              </div>

              <div className="rounded-[22px] border border-[#E5E8F0] bg-white/80 px-4 py-3.5">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <p className="text-xs font-bold text-[#1A1F2C]">密钥维护</p>
                    <p className="mt-1 text-xs leading-relaxed text-[#7A8296]">回执密钥只需在疑似泄露时轮换；轮换或清除前必须关闭所有活动核验。</p>
                  </div>
                  <div className="flex flex-col gap-2 sm:flex-row">
                    <button
                      type="button"
                      disabled={savingConfiguration || rotatingReceipt || clearingConfiguration || events.some(event => event.identityVerificationEnabled === true)}
                      onClick={() => void handleRotateReceiptSecret()}
                      className={settingsSecondaryButtonClass}
                    >
                      {rotatingReceipt ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RotateCw className="h-3.5 w-3.5" />}
                      重新生成回执密钥
                    </button>
                    {(configuration?.credentialsManaged || configuration?.receiptSecretManaged) && (
                      <button
                        type="button"
                        disabled={savingConfiguration || rotatingReceipt || clearingConfiguration || events.some(event => event.identityVerificationEnabled === true)}
                        onClick={() => setConfirmClear(true)}
                        className={settingsDangerButtonClass}
                      >
                        <Trash2 className="h-3.5 w-3.5" /> 清除设置中心密钥
                      </button>
                    )}
                  </div>
                </div>
                {confirmClear && (
                  <div className="mt-3 flex flex-col gap-3 rounded-2xl border border-rose-200 bg-rose-50 p-3.5 sm:flex-row sm:items-center sm:justify-between">
                    <p className="text-xs font-medium leading-relaxed text-rose-700">确认清除设置中心托管的腾讯密钥和回执密钥？服务器环境变量如存在仍会作为后备。</p>
                    <div className="flex shrink-0 gap-2">
                      <button type="button" onClick={() => setConfirmClear(false)} className="min-h-9 rounded-full border border-rose-200 bg-white px-3.5 text-xs font-semibold text-rose-600 cursor-pointer">取消</button>
                      <button type="button" disabled={clearingConfiguration} onClick={() => void handleClearConfiguration()} className="inline-flex min-h-9 items-center gap-2 rounded-full bg-rose-600 px-3.5 text-xs font-semibold text-white disabled:opacity-60 cursor-pointer">
                        {clearingConfiguration && <Loader2 className="h-3.5 w-3.5 animate-spin" />}确认清除
                      </button>
                    </div>
                  </div>
                )}
              </div>

              {!providerReady && (
                <div className="rounded-[20px] border border-[#E5E8F0] bg-[#F5F6FA] px-4 py-3 text-xs leading-relaxed text-[#5A6275]">
                  当前所有登记、赠票流程继续使用本地格式校验，不会调用腾讯云或产生核验费用。保存完整密钥后会立即显示“服务已就绪”，无需重启。
                </div>
              )}
            </>
          )}
        </div>
      </section>

      <section className="nixtio-card rounded-[26px] p-5 sm:p-6">
        <div className="mb-4 flex flex-col gap-1 sm:flex-row sm:items-end sm:justify-between pb-3.5 border-b border-[#EFF1F6]">
          <div>
            <h3 className="text-[15px] font-bold text-[#1A1F2C]">活动核验开关</h3>
            <p className="mt-1 text-xs text-[#7A8296]">开启后，该活动中所有身份证姓名填写点都会接入异步远程核验。</p>
          </div>
          <span className="text-xs font-semibold text-[#7A8296] stat-number">共 {events.length} 个活动</span>
        </div>

        {events.length === 0 ? (
          <div className="rounded-[22px] border border-dashed border-[#DCE0E9] bg-[#F7F8FB] p-10 text-center">
            <CalendarDays className="mx-auto h-8 w-8 text-[#98A0B3]" />
            <p className="mt-3 text-sm font-bold text-[#3F485C]">暂无活动</p>
            <p className="mt-1 text-xs text-[#8A92A6]">创建活动后即可在这里配置身份核验。</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3.5 xl:grid-cols-2">
            {events.map(event => {
              const enabled = event.identityVerificationEnabled === true;
              const saving = savingEventId === event.id;
              const enablingUnavailable = !enabled && !providerReady;
              return (
                <div key={event.id} className="rounded-[22px] border border-[#E5E8F0] bg-[#F8F9FC] p-4 transition-colors sm:p-5">
                  <div className="flex items-center gap-3.5">
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-white border border-[#E5E8F0] text-[#4B5568]">
                      <CalendarDays className="h-4.5 w-4.5" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-bold text-[#1A1F2C]">{event.title || '未命名活动'}</p>
                      <p className="mt-0.5 truncate text-xs text-[#7A8296] date-number">{event.date || '日期待定'}{event.dateEnd ? ` → ${event.dateEnd}` : ''}</p>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={enabled}
                      aria-label={`${event.title || '当前活动'}身份核验${enabled ? '已开启' : '已关闭'}`}
                      disabled={Boolean(savingEventId) || enablingUnavailable}
                      onClick={() => void toggleEventVerification(event.id)}
                      title={enablingUnavailable ? '配置两类服务器密钥后可开启' : enabled ? '关闭远程核验' : '开启远程核验'}
                      className={cn(
                        'relative h-7 w-12 shrink-0 rounded-full border transition-all focus:outline-none disabled:cursor-not-allowed cursor-pointer',
                        enabled
                          ? 'border-[#2C3242] bg-[#2C3242]'
                          : 'border-[#D5DAE5] bg-[#DCE0E9]',
                        enablingUnavailable && 'opacity-55',
                      )}
                    >
                      <span className={cn(
                        'absolute top-0.5 flex h-5.5 w-5.5 items-center justify-center rounded-full bg-white shadow-sm transition-transform',
                        enabled ? 'translate-x-[22px]' : 'translate-x-0.5',
                      )}>
                        {saving && <Loader2 className="h-3 w-3 animate-spin text-[#7A8296]" />}
                      </span>
                    </button>
                  </div>
                  <div className="mt-3.5 flex items-center justify-between border-t border-[#E9ECF3] pt-3">
                    <span className={cn(
                      'inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-semibold',
                      enabled ? 'bg-[#1F2430] text-white' : 'bg-white border border-[#E2E6EE] text-[#5A6275]',
                    )}>
                      <span className={cn('h-1.5 w-1.5 rounded-full', enabled ? 'bg-white' : 'bg-[#94A3B8]')} />
                      {enabled ? '远程核验已开启' : '仅本地格式校验'}
                    </span>
                    {enablingUnavailable && <span className="text-[11px] font-medium text-[#7A8296]">配置密钥后可开启</span>}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
