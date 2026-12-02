import {
  createIdentityVerificationReceiptMatcher,
  normalizeIdentityVerificationSubject,
  type IdentityVerificationReceiptMatch,
} from './identityVerificationReceipt.js';

export class IdentityVerificationWriteError extends Error {
  constructor(public readonly status: number, message: string) {
    super(message);
    this.name = 'IdentityVerificationWriteError';
  }
}

type Actor = { role?: unknown; permissions?: unknown } | undefined;

function isSuperAdministrator(actor: Actor): boolean {
  return actor?.role === 'super_admin';
}

export function applyEventIdentityVerificationControl(input: {
  incomingEvents: unknown;
  existingEvents: unknown;
  actor: Actor;
  providerConfigured: boolean;
}): any[] {
  const incoming = Array.isArray(input.incomingEvents) ? input.incomingEvents : [];
  const existing = Array.isArray(input.existingEvents) ? input.existingEvents : [];
  const superAdministrator = isSuperAdministrator(input.actor);
  return incoming.map((raw: any) => {
    const event = { ...(raw || {}) };
    const previous = existing.find((item: any) => String(item?.id || '') === String(event.id || '')) as any;
    const previousEnabled = previous?.identityVerificationEnabled === true;
    if (!superAdministrator) {
      event.identityVerificationEnabled = previous ? previousEnabled : false;
      return event;
    }
    const requestedEnabled = Object.hasOwn(event, 'identityVerificationEnabled')
      ? event.identityVerificationEnabled === true
      : previousEnabled;
    if (requestedEnabled && !previousEnabled && !input.providerConfigured) {
      throw new IdentityVerificationWriteError(503, '身份核验服务尚未配置，暂不能开启');
    }
    event.identityVerificationEnabled = requestedEnabled;
    return event;
  });
}

export type IdentityMetadata = {
  status: 'verified';
  provider: 'tencent_faceid';
  verifiedAt: string;
};

type MetadataMatcher = (eventId: string, name: string, idNumber: string) => IdentityMetadata | null;

function metadataFromMatch(match: IdentityVerificationReceiptMatch): IdentityMetadata | null {
  return match.valid ? {
    status: 'verified',
    provider: match.provider,
    verifiedAt: match.verifiedAt,
  } : null;
}

export function createIdentityVerificationMetadataMatcher(input: {
  receipts: unknown;
  receiptSecret: string;
  actorBinding: string;
  nowMs?: number;
}): MetadataMatcher {
  const matchReceipt = createIdentityVerificationReceiptMatcher({
    tokens: input.receipts,
    secret: input.receiptSecret,
    actorBinding: input.actorBinding,
    nowMs: input.nowMs,
  });
  return (eventId, name, idNumber) => metadataFromMatch(matchReceipt(eventId, name, idNumber));
}

export function identityVerificationMetadataFromReceipts(input: {
  receipts: unknown;
  receiptSecret: string;
  eventId: string;
  actorBinding: string;
  name: string;
  idNumber: string;
  nowMs?: number;
}): IdentityMetadata | null {
  return createIdentityVerificationMetadataMatcher({
    receipts: input.receipts,
    receiptSecret: input.receiptSecret,
    actorBinding: input.actorBinding,
    nowMs: input.nowMs,
  })(String(input.eventId || ''), String(input.name || ''), String(input.idNumber || ''));
}

type IdentityRecord = {
  id?: unknown;
  eventId?: unknown;
  idType?: unknown;
  idNumber?: unknown;
  name?: unknown;
  contactName?: unknown;
  identityVerification?: unknown;
  [key: string]: unknown;
};

function cleanMetadata(value: unknown): IdentityMetadata | undefined {
  const metadata = value as Partial<IdentityMetadata> | undefined;
  if (
    metadata?.status !== 'verified'
    || metadata.provider !== 'tencent_faceid'
    || typeof metadata.verifiedAt !== 'string'
    || !Number.isFinite(Date.parse(metadata.verifiedAt))
  ) return undefined;
  return {
    status: 'verified',
    provider: 'tencent_faceid',
    verifiedAt: metadata.verifiedAt,
  };
}

function normalizedRecordSubject(record: IdentityRecord, nameKey: 'name' | 'contactName') {
  const normalized = normalizeIdentityVerificationSubject(record?.[nameKey], record?.idNumber);
  return {
    idType: typeof record?.idType === 'string' && record.idType ? record.idType : 'idcard',
    ...normalized,
  };
}

function sameSubject(
  left: IdentityRecord | undefined,
  right: IdentityRecord,
  nameKey: 'name' | 'contactName',
): boolean {
  if (!left) return false;
  const a = normalizedRecordSubject(left, nameKey);
  const b = normalizedRecordSubject(right, nameKey);
  return a.idType === b.idType && a.name === b.name && a.idNumber === b.idNumber;
}

function recordMap(records: unknown): Map<string, IdentityRecord> {
  return new Map(
    (Array.isArray(records) ? records : [])
      .filter((record: any) => record && record.id !== undefined && record.id !== null)
      .map((record: any) => [String(record.id), record] as const),
  );
}

function enforceRecords(input: {
  nextRecords: IdentityRecord[];
  existingRecords: unknown;
  eventEnabled: (eventId: string) => boolean;
  eventIdFor: (record: IdentityRecord) => string;
  nameKey: 'name' | 'contactName';
  matchIdentityVerification: MetadataMatcher;
}) {
  const existing = recordMap(input.existingRecords);
  for (const record of input.nextRecords) {
    const previous = record?.id === undefined || record?.id === null ? undefined : existing.get(String(record.id));
    const eventId = input.eventIdFor(record);
    const subject = normalizedRecordSubject(record, input.nameKey);
    const unchanged = sameSubject(previous, record, input.nameKey);
    const previousMetadata = cleanMetadata(previous?.identityVerification);
    delete record.identityVerification;
    if (unchanged) {
      if (previousMetadata) record.identityVerification = previousMetadata;
      continue;
    }
    if (!input.eventEnabled(eventId) || subject.idType !== 'idcard') continue;
    const verified = input.matchIdentityVerification(eventId, subject.name, subject.idNumber);
    if (!verified) {
      throw new IdentityVerificationWriteError(409, `${subject.name || '该人员'} 的身份证信息尚未通过核验`);
    }
    record.identityVerification = {
      status: 'verified',
      provider: verified.provider,
      verifiedAt: verified.verifiedAt,
    } satisfies IdentityMetadata;
  }
}

export function enforceIdentityVerificationForStateWrite(input: {
  existingState: any;
  nextState: any;
  actorBinding: string;
  receiptSecret: string;
  receipts: unknown;
  nowMs?: number;
}) {
  const state = structuredClone(input.nextState || {});
  delete state._identityVerificationReceipts;
  const matchIdentityVerification = createIdentityVerificationMetadataMatcher({
    receipts: input.receipts,
    receiptSecret: input.receiptSecret,
    actorBinding: input.actorBinding,
    nowMs: input.nowMs,
  });
  const eventEnabled = new Map(
    (Array.isArray(state.events) ? state.events : []).map((event: any) => [
      String(event?.id || ''),
      event?.identityVerificationEnabled === true,
    ]),
  );
  const enabled = (eventId: string) => eventEnabled.get(eventId) === true;
  const existingEvents = recordMap(input.existingState?.events);
  for (const event of (Array.isArray(state.events) ? state.events : [])) {
    const existingEvent = existingEvents.get(String(event?.id || '')) as any;
    enforceRecords({
      nextRecords: Array.isArray(event?.exhibitors) ? event.exhibitors : [],
      existingRecords: existingEvent?.exhibitors,
      eventEnabled: enabled,
      eventIdFor: () => String(event?.id || ''),
      nameKey: 'contactName',
      matchIdentityVerification,
    });
  }
  const common = {
    eventEnabled: enabled,
    eventIdFor: (record: IdentityRecord) => String(record?.eventId || ''),
    matchIdentityVerification,
  };
  enforceRecords({
    ...common,
    nextRecords: Array.isArray(state.signees) ? state.signees : [],
    existingRecords: input.existingState?.signees,
    nameKey: 'name',
  });
  enforceRecords({
    ...common,
    nextRecords: Array.isArray(state.tickets) ? state.tickets : [],
    existingRecords: input.existingState?.tickets,
    nameKey: 'name',
  });
  return state;
}
