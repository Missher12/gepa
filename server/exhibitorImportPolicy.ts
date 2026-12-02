import { isValidIdentity, normalizeIdentity, validIdType } from './identityPolicy.js';
import {
  applyExhibitorOwnership,
  type ExhibitorOwnershipActor,
} from './exhibitorOwnershipPolicy.js';
import { formatExhibitorBadgeNumber } from '../shared/exhibitorBadgePolicy.js';

export const MAX_EXHIBITOR_IMPORT_ROWS = 500;

export class ExhibitorImportError extends Error {
  constructor(
    public readonly status: number,
    message: string,
    public readonly sourceRow?: number,
    public readonly field?: string,
  ) {
    super(message);
    this.name = 'ExhibitorImportError';
  }
}

type PrepareExhibitorImportInput = {
  state: any;
  eventId: string;
  rows: unknown;
  actor: ExhibitorOwnershipActor;
  nowIso: string;
  createExhibitorId: () => string;
  createSigneeId: () => string;
  matchIdentityVerification?: (subject: {
    eventId: string;
    name: string;
    idType: string;
    idNumber: string;
    sourceRow: number;
  }) => {
    status: 'verified';
    provider: 'tencent_faceid';
    verifiedAt: string;
  } | null;
};

function sourceRowFor(row: any, index: number): number {
  const value = Number(row?.sourceRow);
  return Number.isSafeInteger(value) && value >= 2 ? value : index + 2;
}

function normalizedText(value: unknown): string {
  return typeof value === 'string' || typeof value === 'number' ? String(value).trim() : '';
}

function requiredText(row: any, key: string, label: string, max: number, sourceRow: number): string {
  const value = normalizedText(row?.[key]);
  if (!value) throw new ExhibitorImportError(400, `第 ${sourceRow} 行${label}不能为空`, sourceRow, key);
  if (value.length > max) throw new ExhibitorImportError(400, `第 ${sourceRow} 行${label}过长`, sourceRow, key);
  return value;
}

function optionalText(row: any, key: string, label: string, max: number, sourceRow: number): string {
  const value = normalizedText(row?.[key]);
  if (value.length > max) throw new ExhibitorImportError(400, `第 ${sourceRow} 行${label}过长`, sourceRow, key);
  return value;
}

function duplicateError(sourceRow: number, field: string, label: string): never {
  throw new ExhibitorImportError(409, `第 ${sourceRow} 行${label}已存在或在本批次中重复`, sourceRow, field);
}

export function prepareExhibitorImport(input: PrepareExhibitorImportInput) {
  const events = Array.isArray(input.state?.events) ? input.state.events : [];
  const event = events.find((item: any) => String(item?.id || '') === String(input.eventId || ''));
  if (!event) throw new ExhibitorImportError(404, '活动不存在');
  if (!Array.isArray(input.rows) || input.rows.length === 0) {
    throw new ExhibitorImportError(400, '没有可导入的展商数据');
  }
  if (input.rows.length > MAX_EXHIBITOR_IMPORT_ROWS) {
    throw new ExhibitorImportError(400, `单次最多导入 ${MAX_EXHIBITOR_IMPORT_ROWS} 条展商数据`);
  }

  const existingExhibitors = Array.isArray(event.exhibitors) ? event.exhibitors : [];
  const existingSignees = (Array.isArray(input.state?.signees) ? input.state.signees : [])
    .filter((signee: any) => String(signee?.eventId || '') === String(event.id || ''));
  const boothKeys = new Set(
    existingExhibitors.map((exhibitor: any) => normalizedText(exhibitor?.boothNumber).toLocaleLowerCase()).filter(Boolean),
  );
  const uidKeys = new Set(
    existingExhibitors.map((exhibitor: any) => normalizedText(exhibitor?.customUid).toLocaleLowerCase()).filter(Boolean),
  );
  const identityKeys = new Set(
    existingSignees
      .map((signee: any) => normalizeIdentity(signee?.idType, signee?.idNumber)?.key || '')
      .filter(Boolean),
  );

  const normalizedRows = input.rows.map((raw: any, index: number) => {
    const sourceRow = sourceRowFor(raw, index);
    const name = requiredText(raw, 'name', '展商名称', 120, sourceRow);
    const boothNumber = requiredText(raw, 'boothNumber', '摊位号', 60, sourceRow);
    const type = optionalText(raw, 'type', '展商类型', 60, sourceRow) || '展商';
    const customUid = optionalText(raw, 'customUid', '自定义 UID', 100, sourceRow);
    const contactName = requiredText(raw, 'contactName', '联系人姓名', 100, sourceRow);
    const phoneCode = optionalText(raw, 'phoneCode', '手机区号', 10, sourceRow) || '+86';
    const phone = requiredText(raw, 'phone', '手机号', 30, sourceRow);
    const idType = normalizedText(raw?.idType);
    const idNumber = requiredText(raw, 'idNumber', '证件号码', 60, sourceRow).toUpperCase();
    const password = requiredText(raw, 'password', '商务密码', 128, sourceRow);
    const passwordExpiry = optionalText(raw, 'passwordExpiry', '密码过期时间', 40, sourceRow);
    const maxAttendees = Number(raw?.maxAttendees ?? 50);

    if (!/^\+\d{1,4}$/.test(phoneCode)) {
      throw new ExhibitorImportError(400, `第 ${sourceRow} 行手机区号格式不正确`, sourceRow, 'phoneCode');
    }
    if (!/^\d{5,15}$/.test(phone)) {
      throw new ExhibitorImportError(400, `第 ${sourceRow} 行手机号格式不正确`, sourceRow, 'phone');
    }
    if (!validIdType(idType) || !isValidIdentity(idType, idNumber)) {
      throw new ExhibitorImportError(400, `第 ${sourceRow} 行证件信息不正确`, sourceRow, 'idNumber');
    }
    if (!Number.isInteger(maxAttendees) || maxAttendees < 0 || maxAttendees > 200) {
      throw new ExhibitorImportError(400, `第 ${sourceRow} 行限制人数必须是 0–200 的整数`, sourceRow, 'maxAttendees');
    }
    if (passwordExpiry && (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(passwordExpiry) || !Number.isFinite(Date.parse(passwordExpiry)))) {
      throw new ExhibitorImportError(400, `第 ${sourceRow} 行密码过期时间格式不正确`, sourceRow, 'passwordExpiry');
    }

    const boothKey = boothNumber.toLocaleLowerCase();
    if (boothKeys.has(boothKey)) duplicateError(sourceRow, 'boothNumber', '摊位号');
    boothKeys.add(boothKey);
    const uidKey = customUid.toLocaleLowerCase();
    if (uidKey) {
      if (uidKeys.has(uidKey)) duplicateError(sourceRow, 'customUid', '自定义 UID');
      uidKeys.add(uidKey);
    }
    const identity = normalizeIdentity(idType, idNumber)!;
    if (identityKeys.has(identity.key)) duplicateError(sourceRow, 'idNumber', '联系人证件');
    identityKeys.add(identity.key);
    const identityVerification = event.identityVerificationEnabled === true && identity.idType === 'idcard'
      ? input.matchIdentityVerification?.({
          eventId: String(event.id || ''),
          name: contactName,
          idType: identity.idType,
          idNumber: identity.idNumber,
          sourceRow,
        }) || null
      : null;
    if (event.identityVerificationEnabled === true && identity.idType === 'idcard' && !identityVerification) {
      throw new ExhibitorImportError(
        409,
        `第 ${sourceRow} 行联系人身份证信息尚未通过核验`,
        sourceRow,
        'idNumber',
      );
    }

    return {
      sourceRow,
      name,
      boothNumber,
      type,
      customUid,
      contactName,
      phoneCode,
      phone,
      idType: identity.idType,
      idNumber: identity.idNumber,
      maxAttendees,
      password,
      passwordExpiry,
      identityVerification,
    };
  });

  const rawExhibitors = normalizedRows.map(row => ({
    id: input.createExhibitorId(),
    customUid: row.customUid,
    type: row.type,
    name: row.name,
    boothNumber: row.boothNumber,
    contactName: row.contactName,
    phone: row.phone,
    phoneCode: row.phoneCode,
    idType: row.idType,
    idNumber: row.idNumber,
    password: row.password,
    passwordExpiry: row.passwordExpiry,
    hasSubmitted: true,
    maxAttendees: row.maxAttendees,
    ...(row.identityVerification ? { identityVerification: row.identityVerification } : {}),
  }));
  const rawEvents = events.map((item: any) => (
    item === event
      ? { ...item, exhibitors: [...existingExhibitors, ...rawExhibitors] }
      : item
  ));
  const ownedEvents = applyExhibitorOwnership(rawEvents, events, input.actor, input.nowIso);
  const ownedEvent = ownedEvents.find((item: any) => String(item?.id || '') === String(event.id || ''));
  const addedIds = new Set(rawExhibitors.map(exhibitor => exhibitor.id));
  const addedExhibitors = (Array.isArray(ownedEvent?.exhibitors) ? ownedEvent.exhibitors : [])
    .filter((exhibitor: any) => addedIds.has(exhibitor.id));
  const addedSignees = normalizedRows.map((row, index) => ({
    id: input.createSigneeId(),
    eventId: event.id,
    exhibitorId: rawExhibitors[index].id,
    badgeNumber: formatExhibitorBadgeNumber(row.boothNumber, 1),
    name: row.contactName,
    phone: row.phone,
    phoneCode: row.phoneCode,
    idType: row.idType,
    idNumber: row.idNumber,
    role: '主填写人',
    status: 'pending',
    ...(row.identityVerification ? { identityVerification: row.identityVerification } : {}),
  }));
  const nextState = {
    ...input.state,
    events: ownedEvents,
    signees: [...(Array.isArray(input.state?.signees) ? input.state.signees : []), ...addedSignees],
  };

  return { nextState, addedExhibitors, addedSignees };
}
