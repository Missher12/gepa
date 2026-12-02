import { eventsData, signeesData, systemSettings, ticketsData, verifyRecordsData, type Event, type Signee, type TicketRecord, type VerifyRecord } from './store';
import { sanitizeStateForLocalCache } from './cachePrivacyPolicy';
import { stripUnsafeSettingsImages } from './imageUrlPolicy';
import { canApplyInitialState, canApplyRemoteState, confirmDeletedIds, type DeletedIds } from './stateSyncPolicy';
import { mergeAuthoritativeTicketCheckIn } from './utils/ticketCheckInState';
import { createSaveCoordinator } from './utils/saveCoordinator';
import { createDemoPreviewDataset } from './utils/demoSeed';
import type { ExhibitorImportRow } from './utils/exhibitorImport';
import type {
  IdentityVerificationContext,
  IdentityVerificationResult,
  IdentityVerificationSubject,
} from './identityVerificationTypes';
import {
  clearIdentityVerificationReceipts,
  identityVerificationReceiptsForSave,
  registerIdentityVerificationReceipt,
} from './identityVerificationReceipts';

type AppState = {
  settings: typeof systemSettings;
  events: Event[];
  signees: Signee[];
  tickets: TicketRecord[];
  verifyRecords: VerifyRecord[];
};

export type UserProfile = {
  id?: string | number;
  name: string;
  email?: string;
  avatar?: string;
  role?: string;
  roleLabel?: string;
  phone?: string;
  permissions?: string[];
};

export type IdentityVerificationConfigurationStatus = {
  provider: 'tencent_faceid';
  configured: boolean;
  credentialsConfigured: boolean;
  receiptSecretConfigured: boolean;
  credentialsManaged: boolean;
  receiptSecretManaged: boolean;
};

export type TonggaoConfigurationStatus = {
  provider: 'tonggao';
  configured: boolean;
  credentialsConfigured: boolean;
  credentialsManaged: boolean;
};

export type TonggaoEventStatus = {
  id: string;
  title: string;
  date: string;
  dateEnd: string;
  projectId: string;
  deliveryEnabled: boolean;
  ticketDeliveryEnabled: boolean;
  permissionCodes: string[];
  eligible: number;
  counters: Record<string, number>;
  updatedAt?: string;
};

export type TonggaoDeliveryRow = {
  id: string;
  eventId: string;
  population: 'event_person' | 'ticket';
  action: 'upsert' | 'face_update' | 'cancel';
  status: 'pending' | 'sending' | 'retry_wait' | 'succeeded' | 'failed' | 'cancelled';
  attemptCount: number;
  subjectLabel: string;
  userCode: string;
  safeCode: string;
  safeMessage: string;
  requestId: string;
  createdAt?: string;
  updatedAt?: string;
  completedAt?: string;
};

export type TonggaoDeliveryPage = {
  items: TonggaoDeliveryRow[];
  total: number;
  page: number;
  pageSize: number;
};

export function storeUserProfile(profile: Partial<UserProfile> & { perms?: string[] }) {
  if (profile.id !== undefined && profile.id !== null) localStorage.setItem('userId', String(profile.id));
  if (profile.name !== undefined) localStorage.setItem('userName', profile.name || '');
  if (profile.email !== undefined) localStorage.setItem('userEmail', profile.email || '');
  if (profile.avatar !== undefined) localStorage.setItem('userAvatar', profile.avatar || '');
  if (profile.role) localStorage.setItem('userRole', profile.role);
  const permissions = profile.permissions || profile.perms;
  if (permissions) localStorage.setItem('userPerms', JSON.stringify(permissions));
}

const API_BASE = import.meta.env.VITE_API_BASE || '/api';
let loaded = false;
let saving = false;
let saveDirty = false;
let pendingDeletedIds: DeletedIds = {};
let localRevision = 0;
let sessionEpoch = 0;
let refreshEpoch = 0;
let applyingRemote = false;

// Filter pendingDeletedIds from local arrays after server refresh
function filterPendingDeletes() {
  if (Object.keys(pendingDeletedIds).length === 0) return;
  if (pendingDeletedIds['events']?.length) {
    const ids = new Set(pendingDeletedIds['events']);
    eventsData.splice(0, eventsData.length, ...eventsData.filter(e => !e.id || !ids.has(e.id)));
  }
  if (pendingDeletedIds['signees']?.length) {
    const ids = new Set(pendingDeletedIds['signees']);
    signeesData.splice(0, signeesData.length, ...signeesData.filter(s => !s.id || !ids.has(s.id)));
  }
  if (pendingDeletedIds['tickets']?.length) {
    const ids = new Set(pendingDeletedIds['tickets']);
    ticketsData.splice(0, ticketsData.length, ...ticketsData.filter(t => !t.id || !ids.has(t.id)));
  }
  if (pendingDeletedIds['verifyRecords']?.length) {
    const ids = new Set(pendingDeletedIds['verifyRecords']);
    verifyRecordsData.splice(0, verifyRecordsData.length, ...verifyRecordsData.filter(r => !r.id || !ids.has(r.id)));
  }
  if (pendingDeletedIds['exhibitors']?.length) {
    const ids = new Set(pendingDeletedIds['exhibitors']);
    for (const event of eventsData as any[]) {
      if (Array.isArray(event.exhibitors)) {
        event.exhibitors = event.exhibitors.filter((exhibitor: any) => !exhibitor.id || !ids.has(exhibitor.id));
      }
    }
  }
}

// BroadcastChannel for instant cross-tab sync (same origin)
const bc = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel('fitool-sync') : null;
if (bc) {
  bc.onmessage = (event) => { void handleSyncMessage(event.data); };
}

function markLocalMutation() {
  localRevision++;
  refreshEpoch++;
  saveDirty = true;
}

export function recordDelete(collection: string, id: string) {
  if (!pendingDeletedIds[collection]) pendingDeletedIds[collection] = [];
  if (pendingDeletedIds[collection].includes(id)) return;
  pendingDeletedIds[collection].push(id);
  markLocalMutation();
}

export function snapshotDeletedIds() {
  return Object.fromEntries(Object.entries(pendingDeletedIds).map(([key, ids]) => [key, [...ids]]));
}

export function restoreDeletedIds(snapshot: Record<string, string[]>) {
  pendingDeletedIds = Object.fromEntries(Object.entries(snapshot).map(([key, ids]) => [key, [...ids]]));
}

export function clearDeletedIds() { pendingDeletedIds = {}; }
let initialized = false;
let loading = false;
let saveTimer: number | undefined;
let sseConnected = false;
let sseSource: EventSource | null = null;
let cacheTimer: number | undefined;
let pollTimer: number | undefined;
let sseReconnectTimer: number | undefined;
let sessionSyncStarted = false;
let focusListenerAdded = false;
let focusRefreshHandler: (() => void) | undefined;
let visibilityRefreshHandler: (() => void) | undefined;
let storageHandler: ((event: StorageEvent) => void) | undefined;

const cleanDefaultText: Partial<Record<keyof typeof systemSettings, string>> = {
  systemName: 'FFACG',
  adminName: '超级管理员',
  portalTitle: '展商人员登记系统',
  portalSubtitle: '请填写准确的参会人员信息，以便制证入场',
  portalCopyright: '© 2026 FFACG 版权所有',
  loginTitle: '系统入场凭证',
  loginSubtitle: '系统授权验证',
  loginSystemName: 'FFACG',
  loginOrgName: '主办方管理处',
  portalCardTitle: '展商通道',
  portalCardSubtitle: '登记提报入口',
  portalSystemAccess: '证件登记后台',
  guestPortalTitle: 'VIP 赠票通道',
  guestPortalSubtitle: '专属邀请凭证',
  guestPortalSystemAccess: '贵宾接待服务',
};

function looksMojibake(value: unknown) {
  return typeof value === 'string' && /[�]|鏄熷浘|绯荤粺|灞曞晢|璧犵エ|鍚庡彴|閫氶亾|楠岃瘉|鐧昏|鍑瘉|瓒呯骇|绠＄悊|涓诲姙|鎺ュ緟|鐗堟潈/.test(value);
}

function repairSettings(settings: Partial<typeof systemSettings> | undefined) {
  const repaired = stripUnsafeSettingsImages({ ...(settings || {}) });
  for (const [key, cleanText] of Object.entries(cleanDefaultText)) {
    if (looksMojibake((repaired as Record<string, unknown>)[key])) {
      (repaired as Record<string, unknown>)[key] = cleanText;
    }
  }
  // Server strips data: images from /api/state; preserve local values
  const imgKeys = ['systemLogo', 'systemFavicon', 'loginBackground', 'portalBackground', 'scanBackground', 'portalLogo', 'guestPortalBackground'];
  for (const k of imgKeys) {
    if (!(repaired as any)[k] && (systemSettings as any)[k] && !String((systemSettings as any)[k]).startsWith("blob:")) {
      (repaired as any)[k] = (systemSettings as any)[k];
    }
  }
  return repaired;
}

// Auth is now via httpOnly cookie (sent automatically with credentials:'include').
// authHeader() kept as no-op for backwards compatibility during migration.
function authHeader() {
  return {};
}

const etagCache = new Map<string, string>();

export async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  let res: Response;
  const method = (options.method || 'GET').toUpperCase();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...authHeader(),
    ...(options.headers as Record<string, string> || {}),
  };
  // Send ETag only for /state GET requests (not public-state or version)
  if (method === 'GET' && path === '/state' && etagCache.has(path)) {
    headers['If-None-Match'] = etagCache.get(path)!;
  }
  try {
    res = await fetch(`${API_BASE}${path}`, {
      ...options,
      credentials: 'include',
      headers,
    });
  } catch {
    throw new Error('API_CONNECT_FAILED');
  }
  if (res.status === 304) {
    return null as unknown as T; // Data unchanged
  }
  // Store ETag only from /state responses
  const etag = res.headers.get('ETag');
  if (etag && method === 'GET' && path === '/state') etagCache.set(path, etag);
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    const error = new Error(body.error || `API request failed: ${res.status}`);
    Object.assign(error, {
      status: res.status,
      sourceRow: body.sourceRow,
      field: body.field,
    });
    throw error;
  }
  return res.json();
}

export async function revealBusinessPassword(eventId: string, exhibitorId?: string) {
  return request<{ password: string }>(`/events/${encodeURIComponent(eventId)}/business-password/reveal`, {
    method: 'POST',
    body: JSON.stringify(exhibitorId ? { exhibitorId } : {}),
    cache: 'no-store',
  });
}

export async function verifyEventIdentities(
  eventId: string,
  context: IdentityVerificationContext,
  subjects: IdentityVerificationSubject[],
  signal?: AbortSignal,
) {
  const response = await request<{ results: IdentityVerificationResult[] }>(
    `/events/${encodeURIComponent(eventId)}/identity-verifications`,
    {
      method: 'POST',
      cache: 'no-store',
      signal,
      body: JSON.stringify({ context, subjects }),
    },
  );
  for (const result of response.results) {
    if (result.receipt && result.expiresAt) {
      registerIdentityVerificationReceipt(result.receipt, result.expiresAt);
    }
  }
  return response.results;
}

export async function importExhibitors(
  eventId: string,
  rows: ExhibitorImportRow[],
  identityVerificationReceipts = identityVerificationReceiptsForSave(),
) {
  return request<{ ok: true; addedCount: number; _version: number }>(
    `/events/${encodeURIComponent(eventId)}/exhibitors/import`,
    {
      method: 'POST',
      body: JSON.stringify({ rows, identityVerificationReceipts }),
    },
  );
}

export type DeleteExhibitorsResult = {
  ok: true;
  deletedExhibitorCount: number;
  deletedSigneeCount: number;
  deletedVerifyRecordCount: number;
  _version: number;
};

export async function deleteExhibitors(eventId: string, exhibitorIds: string[]) {
  return request<DeleteExhibitorsResult>(
    `/events/${encodeURIComponent(eventId)}/exhibitors/bulk-delete`,
    {
      method: 'POST',
      body: JSON.stringify({ exhibitorIds }),
    },
  );
}

let _lastReadVersion = 0;
let canPersistServerState = false;
let _pendingTicketIds = new Set<string>(); // IDs added locally but not yet confirmed on server
let _lastServerTicketIds = new Set<string>();
let _pendingSigneeIds = new Set<string>();
let _lastServerSigneeIds = new Set<string>();

export function getCurrentState(deletedIds: DeletedIds = pendingDeletedIds): AppState {
  const { adminAvatar: _legacyAdminAvatar, ...persistableSettings } = systemSettings;
  return {
    settings: persistableSettings,
    events: [...eventsData],
    signees: [...signeesData],
    tickets: [...ticketsData],
    verifyRecords: [...verifyRecordsData],
    _identityVerificationReceipts: identityVerificationReceiptsForSave(),
    _version: _lastReadVersion,
    _deletedIds: Object.keys(deletedIds).length > 0 ? deletedIds : undefined,
  } as any;
}

function cacheState() {
  try {
    const data = JSON.stringify({ ...sanitizeStateForLocalCache(getCurrentState()), _cachedAt: Date.now() });
    localStorage.setItem('fitool_cache', data);
    if (systemSettings.systemTitle) localStorage.setItem('systemTitle', systemSettings.systemTitle);
    if (systemSettings.systemFavicon) localStorage.setItem('systemFavicon', systemSettings.systemFavicon);
  } catch { /* storage full */ }
}

function restoreCache(): AppState | null {
  try {
    const raw = localStorage.getItem('fitool_cache');
    if (!raw) return null;
    const data = JSON.parse(raw);
    // 8 hour TTL
    if (data._cachedAt && Date.now() - data._cachedAt > 8 * 60 * 60 * 1000) {
      localStorage.removeItem('fitool_cache');
      return null;
    }
    delete data._cachedAt;
    return data as AppState;
  } catch { return null; }
}


export async function loadPublicState(): Promise<AppState | null> {
  try {
    const state = await request<AppState>('/public-state');
    if (!state) return null; // 304 Not Modified
    // Only update settings from public state — NEVER overwrite eventsData
    // with public-filtered data, as it strips sensitive exhibitor fields
    // (contactName, phone, password, idNumber) and would wipe them on save.
    Object.assign(systemSettings, repairSettings(state.settings));
    cacheState();
    window.dispatchEvent(new Event('system-settings-changed'));
    return state;
  } catch (err) {
    console.warn('Public state load failed, trying cache', err);
    const cached = restoreCache();
    if (cached) {
      Object.assign(systemSettings, repairSettings(cached.settings));
      window.dispatchEvent(new Event('system-settings-changed'));
    }
    return cached;
  }
}

// Load public events for portal pages without polluting shared eventsData
export async function loadPublicEvents(eventId: string): Promise<Event[]> {
  try {
    const state = await request<AppState>('/public-state');
    if (!state) return []; // 304 Not Modified
    return (state.events || []).filter(e => e.id === eventId);
  } catch {
    const cached = restoreCache();
    return (cached?.events || []).filter(e => e.id === eventId);
  }
}

let _saveRetries = 0;

export function scheduleSave() {
  if (!loaded) return;
  markLocalMutation();
  cacheState();
  if (!canPersistServerState) {
    saveDirty = false;
    window.dispatchEvent(new Event('system-settings-changed'));
    return;
  }
  window.clearTimeout(saveTimer);
  if (saving) return;
  saveTimer = window.setTimeout(() => {
    if (saving) return;
    doSave();
  }, 250);
}

async function persistCurrentState() {
  const savedRevision = localRevision;
  const deletedSnapshot = snapshotDeletedIds();
  cacheState();
  const result = await request<{ ok: true; _version?: number }>('/state', {
    method: 'PUT',
    headers: { 'X-Base-Version': String(_lastReadVersion) },
    body: JSON.stringify(getCurrentState(deletedSnapshot)),
  });
  _lastReadVersion = typeof result?._version === 'number' ? result._version : _lastReadVersion;
  pendingDeletedIds = confirmDeletedIds(pendingDeletedIds, deletedSnapshot);
  _saveRetries = 0;
  refreshEpoch++;
  saveDirty = localRevision !== savedRevision;
  window.dispatchEvent(new Event('system-settings-changed'));
  try { bc?.postMessage({ type: 'state-changed', ts: Date.now() }); } catch {}
}

const saveCoordinator = createSaveCoordinator({
  persist: persistCurrentState,
  shouldSaveAgain: () => saveDirty && _saveRetries === 0,
});

async function flushSharedSave() {
  const ownsSavingState = !saveCoordinator.isSaving();
  if (ownsSavingState) saving = true;
  try {
    await saveCoordinator.flush();
  } finally {
    if (ownsSavingState) saving = false;
  }
}

async function doSave() {
  etagCache.delete('/state'); // Invalidate ETag before save
  // Snapshot IDs before save — any that are not on server yet are "pending"
  const localTicketIds = new Set(ticketsData.map(t => t.id).filter(Boolean) as string[]);
  for (const id of localTicketIds) { if (!_lastServerTicketIds.has(id)) _pendingTicketIds.add(id); }
  const localSigneeIds = new Set(signeesData.map(s => s.id).filter(Boolean) as string[]);
  for (const id of localSigneeIds) { if (!_lastServerSigneeIds.has(id)) _pendingSigneeIds.add(id); }
  if (!canPersistServerState || !loaded || saving || !saveDirty) return;
  etagCache.delete('/state');
  try {
    await flushSharedSave();
  } catch (err: any) {
    console.error('保存数据失败', err);
    if (!loaded) return;
    window.dispatchEvent(new CustomEvent('save-failed', { detail: err.message || err }));
    if (err?.status === 409) {
      saveDirty = true;
      _saveRetries = 3;
      window.dispatchEvent(new CustomEvent('save-conflict', { detail: err.message || err }));
      return;
    }
    _saveRetries++;
    if (_saveRetries < 3) {
      saveDirty = true;
      saveTimer = window.setTimeout(doSave, Math.min(4000, 1000 * Math.pow(2, _saveRetries)));
    } else {
      _saveRetries = 0;
      window.dispatchEvent(new CustomEvent('save-failed', { detail: '重试多次失败，请刷新页面后重试' }));
    }
  } finally {
    if (saveDirty && _saveRetries === 0) scheduleSave();
  }
}

function patchArray<T>(arr: T[]) {
  const methods = ['push', 'unshift', 'splice', 'pop', 'shift', 'sort', 'reverse'] as const;
  methods.forEach((method) => {
    const original = arr[method] as any;
    Object.defineProperty(arr, method, {
      configurable: true,
      value: (...args: any[]) => {
        const result = original.apply(arr, args);
        if (!applyingRemote) {
          scheduleSave();
        }
        return result;
      },
    });
  });
}
function mergeWithPendingLocals<T extends { id?: string }>(incoming: T[], current: T[], pendingIds: Set<string>, serverIds: Set<string>): T[] {
    const incomingIds = new Set(incoming.map(i => i.id).filter(Boolean) as string[]);
    const preserved: T[] = [];
    for (const item of current) {
      const id = item.id;
      if (id && !incomingIds.has(id) && pendingIds.has(id)) {
        preserved.push(item);
      }
  }
    return [...preserved, ...incoming];
  }

function applyRemoteState(state: AppState, source: string) {
  applyingRemote = true;
  try {
    eventsData.splice(0, eventsData.length, ...(state.events || []));
    const signees = mergeWithPendingLocals(state.signees || [], [...signeesData], _pendingSigneeIds, _lastServerSigneeIds);
    signeesData.splice(0, signeesData.length, ...signees);
    _lastServerSigneeIds = new Set((state.signees || []).map((signee: any) => signee.id).filter(Boolean));
    for (const id of _lastServerSigneeIds) _pendingSigneeIds.delete(id);
    const tickets = mergeWithPendingLocals(state.tickets || [], [...ticketsData], _pendingTicketIds, _lastServerTicketIds);
    ticketsData.splice(0, ticketsData.length, ...tickets);
    _lastServerTicketIds = new Set((state.tickets || []).map((ticket: any) => ticket.id).filter(Boolean));
    for (const id of _lastServerTicketIds) _pendingTicketIds.delete(id);
    verifyRecordsData.splice(0, verifyRecordsData.length, ...(state.verifyRecords || []));
    _lastReadVersion = (state as any)._version || 0;
    Object.assign(systemSettings, repairSettings(state.settings));
    canPersistServerState = true;
    filterPendingDeletes();
    cacheState();
    window.dispatchEvent(new CustomEvent('system-settings-changed', { detail: { source } }));
  } finally {
    applyingRemote = false;
  }
}

export function applyTicketCheckInResult(record: VerifyRecord, ticket: Pick<TicketRecord, 'id' | 'status'>) {
  applyingRemote = true;
  try {
    const merged = mergeAuthoritativeTicketCheckIn([...ticketsData], [...verifyRecordsData], { ticket, record });
    ticketsData.splice(0, ticketsData.length, ...merged.tickets);
    verifyRecordsData.splice(0, verifyRecordsData.length, ...merged.records);
    cacheState();
  } finally {
    applyingRemote = false;
  }
  window.dispatchEvent(new CustomEvent('system-settings-changed', { detail: { source: 'ticket-check-in' } }));
}

async function refreshState(source: string) {
  if (!loaded || !canPersistServerState || saving || saveDirty) return;
  const fetchSessionEpoch = sessionEpoch;
  const fetchRevision = localRevision;
  const fetchEpoch = ++refreshEpoch;
  try {
    const state = await request<AppState>('/state');
    if (!state || !canApplyRemoteState({
      fetchSessionEpoch,
      currentSessionEpoch: sessionEpoch,
      fetchRevision,
      currentRevision: localRevision,
      fetchEpoch,
      currentFetchEpoch: refreshEpoch,
      saving,
      dirty: saveDirty,
    })) return;
    applyRemoteState(state, source);
  } catch {
    // A background refresh must never disturb the active local draft.
  }
}

export async function refreshAppState() {
  if (!loaded) {
    throw new Error('当前状态尚未初始化');
  }
  if (!canPersistServerState) {
    const cached = restoreCache();
    if (cached) applyRemoteState(cached, 'manual');
    return;
  }
  if (saving || saveDirty) {
    throw new Error('仍有数据正在保存，请稍后重试');
  }
  const refreshSessionEpoch = sessionEpoch;
  const refreshRevision = localRevision;
  etagCache.delete('/state');
  const state = await request<AppState>('/state');
  if (refreshSessionEpoch !== sessionEpoch || refreshRevision !== localRevision) {
    throw new Error('本地数据已变化，请重新刷新');
  }
  if (state) applyRemoteState(state, 'manual');
}

async function handleSyncMessage(data: any) {
  if (!data || typeof data !== 'object') return;
  if (data.type === 'logout') {
    endLocalSession({ broadcast: false, navigate: true });
    return;
  }
  if (data.type === 'state-changed') await refreshState('cross-tab');
}

export async function initializeAppState() {
  // Prevent concurrent loads
  if (loading) return;
  loading = true;
  let restartAfterLoad = false;
  const requestSessionEpoch = sessionEpoch;
  try {
    const state = await request<AppState>('/state');
    if (!state) { loaded = true; return; }
    if (!canApplyInitialState({
      requestAuthenticated: true,
      currentAuthenticated: true,
      requestSessionEpoch,
      currentSessionEpoch: sessionEpoch,
    })) {
      restartAfterLoad = true;
      return;
    }
    applyRemoteState(state, 'initial-load');
  } catch (err) {
    console.warn('后端状态加载失败，使用本地缓存模式', err);
    canPersistServerState = false;
    const cached = restoreCache();
    const isPrivacyStrippedDemo = Boolean(
      cached?.events?.some((evt) => evt.id === 'evt-ffacg-2026')
      && !(cached?.verifyRecords && cached.verifyRecords.length > 0),
    );
    if (cached && Array.isArray(cached.events) && cached.events.length > 0 && !isPrivacyStrippedDemo) {
      Object.assign(systemSettings, repairSettings(cached.settings));
      eventsData.splice(0, eventsData.length, ...(cached.events || []));
      signeesData.splice(0, signeesData.length, ...(cached.signees || []));
      ticketsData.splice(0, ticketsData.length, ...(cached.tickets || []));
      verifyRecordsData.splice(0, verifyRecordsData.length, ...(cached.verifyRecords || []));
      _lastReadVersion = (cached as any)._version || 0;
      filterPendingDeletes();
    } else {
      if (cached?.settings) {
        Object.assign(systemSettings, repairSettings(cached.settings));
      }
      const demo = createDemoPreviewDataset();
      eventsData.splice(0, eventsData.length, ...demo.events);
      signeesData.splice(0, signeesData.length, ...demo.signees);
      ticketsData.splice(0, ticketsData.length, ...demo.tickets);
      verifyRecordsData.splice(0, verifyRecordsData.length, ...demo.verifyRecords);
    }
  } finally {
    loading = false;
    if (restartAfterLoad) void initializeAppState();
  }

  // One-time setup: only register listeners/timers once
  if (!initialized) {
    initialized = true;
    [eventsData, signeesData, ticketsData, verifyRecordsData].forEach(patchArray);
    // system-settings-changed listener removed to prevent infinite save loop.
    // All mutations are covered by patchArray auto-save or explicit saveNow() calls.
    window.addEventListener('beforeunload', () => {
      cacheState();
      const state = getCurrentState();
      if (canPersistServerState && loaded && state.events.length > 0) {
        try { localStorage.setItem('fitool_emergency', String(Date.now())); } catch {}
        const payload = JSON.stringify(state);
        if (payload.length < 50000) {
          fetch(`${API_BASE}/state`, {
            method: 'PUT',
            credentials: 'include',
            headers: { 'Content-Type': 'application/json', 'X-Base-Version': String(_lastReadVersion) },
            body: payload,
            keepalive: true,
          }).catch(() => {});
        }
      }
    });
  }

  loaded = true;
  if (canPersistServerState) startSessionSync();
}

function stopSessionSync() {
  sessionEpoch++;
  refreshEpoch++;
  sessionSyncStarted = false;
  sseConnected = false;
  window.clearTimeout(saveTimer);
  window.clearTimeout(sseReconnectTimer);
  window.clearInterval(cacheTimer);
  window.clearInterval(pollTimer);
  if (sseSource) {
    sseSource.close();
    sseSource = null;
  }
  if (focusRefreshHandler) window.removeEventListener('focus', focusRefreshHandler);
  if (visibilityRefreshHandler) document.removeEventListener('visibilitychange', visibilityRefreshHandler);
  if (storageHandler) window.removeEventListener('storage', storageHandler);
  focusRefreshHandler = undefined;
  visibilityRefreshHandler = undefined;
  storageHandler = undefined;
  focusListenerAdded = false;
}

function clearAuthenticatedState() {
  applyingRemote = true;
  try {
    eventsData.splice(0, eventsData.length);
    signeesData.splice(0, signeesData.length);
    ticketsData.splice(0, ticketsData.length);
    verifyRecordsData.splice(0, verifyRecordsData.length);
  } finally {
    applyingRemote = false;
  }
  loaded = false;
  saving = false;
  saveDirty = false;
  _saveRetries = 0;
  pendingDeletedIds = {};
  _pendingTicketIds.clear();
  _pendingSigneeIds.clear();
  _lastServerTicketIds.clear();
  _lastServerSigneeIds.clear();
  _lastReadVersion = 0;
  canPersistServerState = false;
  etagCache.clear();
  clearIdentityVerificationReceipts();
  localRevision++;
  localStorage.removeItem('isAuthenticated');
  localStorage.removeItem('authToken');
  localStorage.removeItem('userRole');
  localStorage.removeItem('userName');
  localStorage.removeItem('userId');
  localStorage.removeItem('userEmail');
  localStorage.removeItem('userAvatar');
  localStorage.removeItem('userPerms');
  localStorage.removeItem('loginTime');
  localStorage.removeItem('fitool_cache');
}

function endLocalSession(options: { broadcast: boolean; navigate: boolean }) {
  stopSessionSync();
  clearAuthenticatedState();
  if (options.broadcast) {
    try { bc?.postMessage({ type: 'logout', ts: Date.now() }); } catch {}
    try { localStorage.setItem('fitool_logout_at', String(Date.now())); } catch {}
  }
}

function startSessionSync() {
  if (sessionSyncStarted || !canPersistServerState) return;
  sessionSyncStarted = true;
  const activeSessionEpoch = sessionEpoch;

  const connectSSE = async () => {
    if (!sessionSyncStarted || activeSessionEpoch !== sessionEpoch) return;
    if (sseSource) { sseSource.close(); sseSource = null; }
    try {
      const response = await fetch(`${API_BASE}/sse-token`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
      });
      if (!response.ok) return;
      const data = await response.json();
      if (!data.token || !sessionSyncStarted || activeSessionEpoch !== sessionEpoch) return;
      sseSource = new EventSource(`${API_BASE}/sse?token=${encodeURIComponent(data.token)}`, { withCredentials: true });
      sseConnected = true;
      sseSource.addEventListener('state-changed', () => { void refreshState('sse'); });
      sseSource.onerror = () => {
        sseSource?.close();
        sseSource = null;
        sseConnected = false;
        if (sessionSyncStarted && activeSessionEpoch === sessionEpoch) {
          sseReconnectTimer = window.setTimeout(() => { void connectSSE(); }, 5000);
        }
      };
    } catch {
      sseConnected = false;
    }
  };

  cacheTimer = window.setInterval(cacheState, 60000);
  pollTimer = window.setInterval(async () => {
    if (!sessionSyncStarted || activeSessionEpoch !== sessionEpoch) return;
    if (sseConnected || saving || saveDirty) return;
    try {
      const version = await request<{ _version: number }>('/state/version');
      if (version._version !== _lastReadVersion) await refreshState('poll');
    } catch {
      // Transient failures wait for the next interval.
    }
  }, 15000);
  focusRefreshHandler = () => { void refreshState('focus'); };
  visibilityRefreshHandler = () => { if (!document.hidden) void refreshState('visibility'); };
  focusListenerAdded = true;
  window.addEventListener('focus', focusRefreshHandler);
  document.addEventListener('visibilitychange', visibilityRefreshHandler);
  void connectSSE();
}

export function getUserRole(): string {
  return localStorage.getItem('userRole') || 'super_admin';
}

export function getUserPerms(): string[] {
  try {
    const parsed = JSON.parse(localStorage.getItem('userPerms') || '[]');
    if (Array.isArray(parsed) && parsed.length > 0) return parsed;
  } catch {}
  return ['all'];
}

type VerifyRecordCleanupResult = {
  ok: boolean;
  deletedIds: string[];
  deletedCount: number;
  version: number;
};

function applyVerifyRecordCleanupResult(result: VerifyRecordCleanupResult) {
  if (Number.isFinite(result.version)) {
    _lastReadVersion = Math.max(_lastReadVersion, result.version);
  }
  const deletedIds = new Set(result.deletedIds);
  if (deletedIds.size === 0) return;
  verifyRecordsData.splice(
    0,
    verifyRecordsData.length,
    ...verifyRecordsData.filter(record => !deletedIds.has(record.id)),
  );
  cacheState();
  window.dispatchEvent(new CustomEvent('system-settings-changed', {
    detail: { source: 'verify-record-cleanup' },
  }));
  window.dispatchEvent(new Event('ticket-scanned'));
}

export async function deleteVerifyRecord(recordId: string) {
  const result = await request<VerifyRecordCleanupResult>(
    `/check-ins/records/${encodeURIComponent(recordId)}`,
    { method: 'DELETE' },
  );
  applyVerifyRecordCleanupResult(result);
  return result;
}

export async function cleanupExpiredVerifyRecords(eventId?: string) {
  const result = await request<VerifyRecordCleanupResult>('/check-ins/records/cleanup', {
    method: 'POST',
    body: JSON.stringify(eventId ? { eventId } : {}),
  });
  applyVerifyRecordCleanupResult(result);
  return result;
}

export async function fetchMe() {
  return request<UserProfile>('/me');
}

export async function fetchIdentityVerificationConfigurationStatus() {
  return request<IdentityVerificationConfigurationStatus>('/identity-verification/configuration', {
    cache: 'no-store',
  });
}

export async function saveIdentityVerificationConfiguration(input: {
  secretId: string;
  secretKey: string;
}) {
  return request<IdentityVerificationConfigurationStatus>('/identity-verification/configuration', {
    method: 'PUT',
    cache: 'no-store',
    body: JSON.stringify(input),
  });
}

export async function rotateIdentityVerificationReceiptSecret() {
  return request<IdentityVerificationConfigurationStatus>('/identity-verification/configuration', {
    method: 'PUT',
    cache: 'no-store',
    body: JSON.stringify({ rotateReceiptSecret: true }),
  });
}

export async function clearIdentityVerificationConfiguration() {
  return request<IdentityVerificationConfigurationStatus>('/identity-verification/configuration', {
    method: 'DELETE',
    cache: 'no-store',
  });
}

export async function fetchTonggaoConfiguration() {
  return request<TonggaoConfigurationStatus>('/tonggao/configuration', { cache: 'no-store' });
}

export async function saveTonggaoConfiguration(input: { appId: string; appSecret: string }) {
  return request<TonggaoConfigurationStatus>('/tonggao/configuration', {
    method: 'PUT',
    cache: 'no-store',
    body: JSON.stringify(input),
  });
}

export async function clearTonggaoConfiguration() {
  return request<TonggaoConfigurationStatus>('/tonggao/configuration', {
    method: 'DELETE',
    cache: 'no-store',
  });
}

export async function testTonggaoConfiguration() {
  return request<{ ok: boolean; safeCode: string; safeMessage: string }>('/tonggao/configuration/test', {
    method: 'POST',
    cache: 'no-store',
    body: '{}',
  });
}

export async function fetchTonggaoEvents() {
  return request<{ events: TonggaoEventStatus[] }>('/tonggao/events', { cache: 'no-store' });
}

export async function saveTonggaoEvent(eventId: string, input: {
  projectId: string;
  deliveryEnabled: boolean;
  ticketDeliveryEnabled: boolean;
  permissionCodes: string[];
}) {
  return request<{ event: TonggaoEventStatus }>(`/tonggao/events/${encodeURIComponent(eventId)}`, {
    method: 'PUT',
    cache: 'no-store',
    body: JSON.stringify(input),
  });
}

export async function reconcileTonggaoEvent(eventId: string, selection: {
  populations?: Array<'event_person' | 'ticket'>;
  canonicalKeys?: string[];
  includeFailed?: boolean;
} = {}) {
  return request<{ ok: true; eligible: number; enqueued: number }>(
    `/tonggao/events/${encodeURIComponent(eventId)}/reconcile`,
    { method: 'POST', cache: 'no-store', body: JSON.stringify(selection) },
  );
}

export async function fetchTonggaoDeliveries(query: {
  eventId?: string;
  population?: 'event_person' | 'ticket' | '';
  action?: 'upsert' | 'face_update' | 'cancel' | '';
  status?: TonggaoDeliveryRow['status'] | '';
  page?: number;
  pageSize?: number;
} = {}) {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value !== undefined && value !== '') params.set(key, String(value));
  }
  const suffix = params.size ? `?${params.toString()}` : '';
  return request<TonggaoDeliveryPage>(`/tonggao/deliveries${suffix}`, { cache: 'no-store' });
}

export async function retryTonggaoDeliveries(ids: string[]) {
  return request<{ ok: true; retried: number }>('/tonggao/deliveries/retry', {
    method: 'POST',
    cache: 'no-store',
    body: JSON.stringify({ ids }),
  });
}

export async function supplementTonggaoDeliveries(input: {
  eventId: string;
  populations?: Array<'event_person' | 'ticket'>;
}) {
  return request<{ ok: true; eligible: number; enqueued: number }>('/tonggao/deliveries/supplement', {
    method: 'POST',
    cache: 'no-store',
    body: JSON.stringify(input),
  });
}

export async function saveMe(profile: Partial<UserProfile>) {
  try {
    const saved = await request<UserProfile>('/me', {
      method: 'PUT',
      body: JSON.stringify(profile),
    });
    storeUserProfile(saved);
    window.dispatchEvent(new Event('system-settings-changed'));
    return saved;
  } catch {
    storeUserProfile(profile);
    window.dispatchEvent(new Event('system-settings-changed'));
    return {
      name: profile.name || localStorage.getItem('userName') || systemSettings.adminName,
      email: profile.email ?? localStorage.getItem('userEmail') ?? systemSettings.adminEmail,
      avatar: profile.avatar ?? localStorage.getItem('userAvatar') ?? '',
      role: getUserRole(),
      permissions: getUserPerms(),
    };
  }
}

export async function saveNow() {
  if (!loaded) return;
  if (!canPersistServerState) {
    markLocalMutation();
    cacheState();
    saveDirty = false;
    window.dispatchEvent(new Event('system-settings-changed'));
    return;
  }
  if (!saveDirty) markLocalMutation();
  window.clearTimeout(saveTimer);
  try {
    await flushSharedSave();
  } catch (err: any) {
    console.error('保存数据失败', err);
    saveDirty = true;
    if (err?.status === 409) {
      _saveRetries = 3;
      window.dispatchEvent(new CustomEvent('save-conflict', { detail: err.message || err }));
    }
    throw err;
  } finally {
    if (saveDirty && _saveRetries === 0) scheduleSave();
  }
}

export async function flushPendingSave() {
  if (!loaded) return;
  if (!canPersistServerState) {
    if (saveDirty) {
      cacheState();
      saveDirty = false;
    }
    return;
  }
  if (saveCoordinator.isSaving()) await flushSharedSave();
  if (saveDirty) await saveNow();
}

export async function fetchApiLogs() {
  return request<{
    id: string;
    method: string;
    path: string;
    status: number;
    duration: number;
    timestamp: string;
    reqSize: string;
    resSize: string;
  }[]>('/logs');
}

export async function fetchUsers() {
  return request<any[]>('/users');
}

export async function saveUsers(users: any[]) {
  return request<{ ok: true }>('/users', {
    method: 'PUT',
    body: JSON.stringify({ users }),
  });
}

export async function sendAudit(action: string, detail: string) {
  return request<{ ok: true }>('/audit', {
    method: 'POST',
    body: JSON.stringify({ action, detail, user: localStorage.getItem('userName') || '' }),
  }).catch(() => {});
}

export async function fetchAuditLogs() {
  return request<{ id: string; time: string; action: string; detail: string; user: string }[]>('/audit');
}

export async function fetchHealthSummary() {
  return request<{
    ok: boolean;
    uptime: number;
    retainedCount: number;
    retentionLimit: number;
    analysisCount: number;
    avgLatency: number;
    errorRate: string;
    endpoints: Record<string, { count: number; avgLatency: number; errorRate: string }>;
  }>('/health-summary');
}

export async function logout() {
  try {
    await request<{ ok: true }>('/auth/logout', { method: 'POST' });
  } catch {
    // Server logout best-effort; clear local state regardless
  }
  endLocalSession({ broadcast: true, navigate: false });
}
