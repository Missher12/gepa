import crypto from 'node:crypto';
import { normalizeIdentity } from './identityPolicy.js';

export type TonggaoAction = 'upsert' | 'face_update' | 'cancel';
export type TonggaoPopulation = 'event_person' | 'ticket';

export type TonggaoDestination = {
  projectId: string;
  permissionCodes: string[];
  ticketDeliveryEnabled: boolean;
};

export type TonggaoProjectionConfig = TonggaoDestination & {
  eventId: string;
  codeHmacKey: string;
};

export type TonggaoProjectedPerson = {
  canonicalKey: string;
  population: TonggaoPopulation;
  sourceId: string;
  eventId: string;
  code: string;
  revision: string;
  payload: Record<string, unknown>;
  photoReference?: string;
};

export type TonggaoHttpResult = {
  httpStatus: number;
  body: unknown;
  transportError?: 'timeout' | 'connection' | 'response_too_large' | 'invalid_response';
};

export type TonggaoClassifiedResult = {
  ok: boolean;
  retryable: boolean;
  safeCode: string;
  safeMessage: string;
  requestId?: string;
};

const ID_TYPE_LABELS = {
  idcard: '身份证',
  passport: '护照',
  hk_macau_taiwan: '港澳台通行证',
} as const;

const REVISION_FIELDS = [
  'Code', 'UserCode', 'ProjectId', 'Name', 'IDType', 'IDCard', 'Type', 'Mobile',
  'CompanyName', 'Booths', 'Halls', 'Face', 'RegTime', 'StartDate', 'EndDate',
  'Permissions', 'DataSource', 'Data',
] as const;

function boundedText(value: unknown, max: number): string {
  return typeof value === 'string' ? value.trim().slice(0, max) : '';
}

function normalizedEventDate(value: unknown, endOfDay = false): string {
  const date = boundedText(value, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return '';
  return `${date} ${endOfDay ? '23:59:59' : '00:00:00'}`;
}

function validVerificationMetadata(value: unknown): boolean {
  const metadata = value as { status?: unknown; provider?: unknown; verifiedAt?: unknown } | undefined;
  return metadata?.status === 'verified'
    && metadata.provider === 'tencent_faceid'
    && typeof metadata.verifiedAt === 'string'
    && Number.isFinite(Date.parse(metadata.verifiedAt));
}

export function isTonggaoEligible(record: any): boolean {
  const identity = normalizeIdentity(record?.idType, record?.idNumber);
  if (!identity) return false;
  return identity.idType !== 'idcard' || validVerificationMetadata(record?.identityVerification);
}

export function stableTonggaoCode(eventId: string, canonicalKey: string, hmacKey: string): string {
  const digest = crypto.createHmac('sha256', hmacKey)
    .update('fitool:tonggao:code:v1\0', 'utf8')
    .update(eventId, 'utf8')
    .update('\0', 'utf8')
    .update(canonicalKey, 'utf8')
    .digest('base64url')
    .slice(0, 28);
  return `V1${digest}`;
}

function stableJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableJson).join(',')}]`;
  if (value && typeof value === 'object') {
    return `{${Object.entries(value as Record<string, unknown>)
      .sort(([left], [right]) => left.localeCompare(right))
      .map(([key, item]) => `${JSON.stringify(key)}:${stableJson(item)}`)
      .join(',')}}`;
  }
  return JSON.stringify(value) ?? 'null';
}

function verificationRevision(value: any) {
  return {
    status: boundedText(value?.status, 32),
    provider: boundedText(value?.provider, 64),
    verifiedAt: boundedText(value?.verifiedAt, 64),
  };
}

function relevantStateProjection(state: any) {
  const events = (Array.isArray(state?.events) ? state.events : []).map((event: any) => ({
    id: boundedText(event?.id, 191),
    date: boundedText(event?.date, 10),
    dateEnd: boundedText(event?.dateEnd, 10),
    exhibitors: (Array.isArray(event?.exhibitors) ? event.exhibitors : []).map((item: any) => ({
      id: boundedText(item?.id, 191),
      name: boundedText(item?.name, 200),
      boothNumber: boundedText(item?.boothNumber, 100),
      contactName: boundedText(item?.contactName, 100),
      phone: boundedText(item?.phone, 30),
      idType: boundedText(item?.idType, 32),
      idNumber: boundedText(item?.idNumber, 100),
      createdAt: boundedText(item?.createdAt, 64),
      photo: boundedText(item?.photo, 500),
      identityVerification: verificationRevision(item?.identityVerification),
    })),
  }));
  const signees = (Array.isArray(state?.signees) ? state.signees : []).map((item: any) => ({
    id: boundedText(item?.id, 191),
    eventId: boundedText(item?.eventId, 191),
    exhibitorId: boundedText(item?.exhibitorId, 191),
    badgeNumber: boundedText(item?.badgeNumber, 80),
    name: boundedText(item?.name, 100),
    phone: boundedText(item?.phone, 30),
    idType: boundedText(item?.idType, 32),
    idNumber: boundedText(item?.idNumber, 100),
    role: boundedText(item?.role, 60),
    photo: boundedText(item?.photo, 500),
    identityVerification: verificationRevision(item?.identityVerification),
  }));
  const tickets = (Array.isArray(state?.tickets) ? state.tickets : []).map((item: any) => ({
    id: boundedText(item?.id, 191),
    eventId: boundedText(item?.eventId, 191),
    ticketNumber: boundedText(item?.ticketNumber, 80),
    name: boundedText(item?.name, 100),
    phone: boundedText(item?.phone, 30),
    idType: boundedText(item?.idType, 32),
    idNumber: boundedText(item?.idNumber, 100),
    addedAt: boundedText(item?.addedAt, 64),
    entryDate: boundedText(item?.entryDate, 10),
    entryDateEnd: boundedText(item?.entryDateEnd, 10),
    photo: boundedText(item?.photo, 500),
    identityVerification: verificationRevision(item?.identityVerification),
  }));
  return { events, signees, tickets };
}

export function tonggaoRelevantStateChanged(before: any, after: any): boolean {
  return stableJson(relevantStateProjection(before)) !== stableJson(relevantStateProjection(after));
}

export function tonggaoRevision(payload: Record<string, unknown>, destination: TonggaoDestination): string {
  const projected = Object.fromEntries(
    REVISION_FIELDS.filter(field => Object.hasOwn(payload, field)).map(field => [field, payload[field]]),
  );
  return crypto.createHash('sha256').update(stableJson({
    payload: projected,
    destination: {
      projectId: boundedText(destination.projectId, 120),
      permissionCodes: destination.permissionCodes.map(item => boundedText(item, 64)).filter(Boolean),
      ticketDeliveryEnabled: destination.ticketDeliveryEnabled === true,
    },
  })).digest('hex');
}

function tonggaoPersonRevision(
  payload: Record<string, unknown>,
  destination: TonggaoDestination,
  photoReference?: string,
): string {
  const baseRevision = tonggaoRevision(payload, destination);
  const photoRevision = photoReference
    ? crypto.createHash('sha256').update(photoReference, 'utf8').digest('hex')
    : '';
  return crypto.createHash('sha256')
    .update(`person-v1\0${baseRevision}\0${photoRevision}`, 'utf8')
    .digest('hex');
}

function personPayload(input: {
  code: string;
  userCode?: unknown;
  projectId: string;
  name?: unknown;
  idType?: unknown;
  idNumber?: unknown;
  type: string;
  phone?: unknown;
  companyName?: unknown;
  booth?: unknown;
  registeredAt?: unknown;
  startDate?: unknown;
  endDate?: unknown;
  permissionCodes: string[];
}) {
  const identity = normalizeIdentity(input.idType, input.idNumber)!;
  const payload: Record<string, unknown> = {
    Code: input.code,
    UserCode: boundedText(input.userCode, 80),
    ProjectId: boundedText(input.projectId, 120),
    Name: boundedText(input.name, 100),
    IDType: ID_TYPE_LABELS[identity.idType],
    IDCard: identity.idNumber,
    Type: input.type,
    Mobile: boundedText(input.phone, 30),
    Face: '',
    StartDate: normalizedEventDate(input.startDate),
    EndDate: normalizedEventDate(input.endDate || input.startDate, true),
    DataSource: 'Verify',
    Data: JSON.stringify({ schema: 1, source: 'verify' }),
  };
  const companyName = boundedText(input.companyName, 200);
  const booth = boundedText(input.booth, 100);
  const registeredAt = boundedText(input.registeredAt, 32);
  const permissions = input.permissionCodes.map(item => boundedText(item, 64)).filter(Boolean).slice(0, 50);
  if (companyName) payload.CompanyName = companyName;
  if (booth) payload.Booths = booth;
  if (registeredAt && Number.isFinite(Date.parse(registeredAt))) {
    payload.RegTime = new Date(registeredAt).toISOString().replace('T', ' ').replace(/\.\d{3}Z$/, '');
  }
  if (permissions.length) payload.Permissions = permissions;
  return payload;
}

function sameIdentityAndName(left: any, right: any): boolean {
  const leftIdentity = normalizeIdentity(left?.idType, left?.idNumber);
  const rightIdentity = normalizeIdentity(right?.idType, right?.idNumber);
  return Boolean(leftIdentity && rightIdentity
    && leftIdentity.key === rightIdentity.key
    && boundedText(left?.contactName, 100) === boundedText(right?.name, 100));
}

export function projectTonggaoPeople(state: any, config: TonggaoProjectionConfig): TonggaoProjectedPerson[] {
  const event = (Array.isArray(state?.events) ? state.events : [])
    .find((item: any) => String(item?.id || '') === config.eventId);
  if (!event) return [];
  const destination: TonggaoDestination = {
    projectId: config.projectId,
    permissionCodes: [...config.permissionCodes],
    ticketDeliveryEnabled: config.ticketDeliveryEnabled === true,
  };
  const signees = (Array.isArray(state?.signees) ? state.signees : [])
    .filter((item: any) => String(item?.eventId || '') === config.eventId);
  const exhibitors = Array.isArray(event.exhibitors) ? event.exhibitors : [];
  const projected: TonggaoProjectedPerson[] = [];
  const skippedMainSigneeIds = new Set<string>();

  for (const exhibitor of exhibitors) {
    if (!exhibitor?.id || !isTonggaoEligible(exhibitor)) continue;
    const matchingMain = signees.find((signee: any) => (
      String(signee?.exhibitorId || '') === String(exhibitor.id)
      && boundedText(signee?.role, 60) === '主填写人'
      && sameIdentityAndName(exhibitor, signee)
    ));
    if (matchingMain?.id) skippedMainSigneeIds.add(String(matchingMain.id));
    const canonicalKey = `exhibitor:${String(exhibitor.id)}:main`;
    const code = stableTonggaoCode(config.eventId, canonicalKey, config.codeHmacKey);
    const payload = personPayload({
      code,
      userCode: matchingMain?.badgeNumber || exhibitor.boothNumber,
      projectId: config.projectId,
      name: exhibitor.contactName,
      idType: exhibitor.idType,
      idNumber: exhibitor.idNumber,
      type: '活动登记人员',
      phone: exhibitor.phone,
      companyName: exhibitor.name,
      booth: exhibitor.boothNumber,
      registeredAt: exhibitor.createdAt,
      startDate: event.date,
      endDate: event.dateEnd,
      permissionCodes: config.permissionCodes,
    });
    const photoReference = boundedText(matchingMain?.photo || exhibitor.photo, 500) || undefined;
    projected.push({
      canonicalKey,
      population: 'event_person',
      sourceId: String(exhibitor.id),
      eventId: config.eventId,
      code,
      payload,
      photoReference,
      revision: tonggaoPersonRevision(payload, destination, photoReference),
    });
  }

  for (const signee of signees) {
    if (!signee?.id || skippedMainSigneeIds.has(String(signee.id)) || !isTonggaoEligible(signee)) continue;
    const exhibitor = exhibitors.find((item: any) => String(item?.id || '') === String(signee.exhibitorId || ''));
    const canonicalKey = `signee:${String(signee.id)}`;
    const code = stableTonggaoCode(config.eventId, canonicalKey, config.codeHmacKey);
    const payload = personPayload({
      code,
      userCode: signee.badgeNumber,
      projectId: config.projectId,
      name: signee.name,
      idType: signee.idType,
      idNumber: signee.idNumber,
      type: '活动登记人员',
      phone: signee.phone,
      companyName: exhibitor?.name,
      booth: exhibitor?.boothNumber,
      startDate: event.date,
      endDate: event.dateEnd,
      permissionCodes: config.permissionCodes,
    });
    const photoReference = boundedText(signee.photo, 500) || undefined;
    projected.push({
      canonicalKey,
      population: 'event_person',
      sourceId: String(signee.id),
      eventId: config.eventId,
      code,
      payload,
      photoReference,
      revision: tonggaoPersonRevision(payload, destination, photoReference),
    });
  }

  if (config.ticketDeliveryEnabled) {
    const tickets = (Array.isArray(state?.tickets) ? state.tickets : [])
      .filter((item: any) => String(item?.eventId || '') === config.eventId);
    for (const ticket of tickets) {
      if (!ticket?.id || !isTonggaoEligible(ticket)) continue;
      const canonicalKey = `ticket:${String(ticket.id)}`;
      const code = stableTonggaoCode(config.eventId, canonicalKey, config.codeHmacKey);
      const payload = personPayload({
        code,
        userCode: ticket.ticketNumber,
        projectId: config.projectId,
        name: ticket.name,
        idType: ticket.idType,
        idNumber: ticket.idNumber,
        type: '赠票人员',
        phone: ticket.phone,
        registeredAt: ticket.addedAt,
        startDate: ticket.entryDate || event.date,
        endDate: ticket.entryDateEnd || event.dateEnd,
        permissionCodes: config.permissionCodes,
      });
      const photoReference = boundedText(ticket.photo, 500) || undefined;
      projected.push({
        canonicalKey,
        population: 'ticket',
        sourceId: String(ticket.id),
        eventId: config.eventId,
        code,
        payload,
        photoReference,
        revision: tonggaoPersonRevision(payload, destination, photoReference),
      });
    }
  }

  return projected;
}

function safeProviderCode(value: unknown): string {
  const normalized = String(value ?? '').toUpperCase().replace(/[^A-Z0-9_-]/g, '_').slice(0, 48);
  return normalized ? `TG_${normalized}` : 'TG_FAILED';
}

function safeRequestId(body: any): string | undefined {
  const value = typeof body?.requestid === 'string' ? body.requestid.trim() : '';
  return /^[A-Za-z0-9_-]{1,160}$/.test(value) ? value : undefined;
}

export function classifyTonggaoResult(input: TonggaoHttpResult): TonggaoClassifiedResult {
  if (input.transportError) {
    return {
      ok: false,
      retryable: true,
      safeCode: input.transportError.toUpperCase(),
      safeMessage: '同高服务暂时不可用',
    };
  }
  const body = input.body as any;
  const requestId = safeRequestId(body);
  if (input.httpStatus >= 200 && input.httpStatus < 300 && body?.succ === true && Number(body?.code) === 0) {
    return {
      ok: true,
      retryable: false,
      safeCode: 'OK',
      safeMessage: '成功',
      ...(requestId ? { requestId } : {}),
    };
  }
  const retryable = input.httpStatus === 429 || input.httpStatus >= 500
    || (input.httpStatus >= 200 && input.httpStatus < 300 && (!body || typeof body !== 'object'));
  return {
    ok: false,
    retryable,
    safeCode: input.httpStatus >= 200 && input.httpStatus < 300
      ? safeProviderCode(body?.code)
      : `HTTP_${Math.max(0, Math.min(999, Math.trunc(input.httpStatus || 0)))}`,
    safeMessage: retryable ? '同高服务暂时不可用' : '同高拒绝了当前数据或配置',
    ...(requestId ? { requestId } : {}),
  };
}

const RETRY_DELAYS_MS = [60_000, 300_000, 1_800_000, 7_200_000, 7_200_000];

export function tonggaoRetryDelayMs(attempt: number, jitterUnit = Math.random()): number | null {
  const base = RETRY_DELAYS_MS[attempt - 1];
  if (!base) return null;
  if (jitterUnit === 0) return base;
  const boundedJitter = Math.max(0, Math.min(1, jitterUnit));
  return Math.round(base * (0.9 + boundedJitter * 0.2));
}
