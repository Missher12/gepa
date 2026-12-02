import { ID_REGEX, type IDType } from '../store';

export const MAX_EXHIBITOR_IMPORT_ROWS = 500;

export type ExhibitorImportRow = {
  sourceRow: number;
  name: string;
  boothNumber: string;
  type: string;
  customUid: string;
  contactName: string;
  phoneCode: string;
  phone: string;
  idType: IDType;
  idNumber: string;
  maxAttendees: number;
  password: string;
  passwordExpiry: string;
};

export type ExhibitorImportRowError = {
  sourceRow: number;
  field: keyof ExhibitorImportRow | 'row';
  message: string;
};

const headerAliases: Record<Exclude<keyof ExhibitorImportRow, 'sourceRow'>, string[]> = {
  name: ['展商名称', '展商名', '公司名称', 'exhibitorname', 'companyname', 'name'],
  boothNumber: ['摊位号', '展位号', '摊位编号', '展位编号', 'boothnumber', 'booth'],
  type: ['展商类型', '类型', 'exhibitortype', 'type'],
  customUid: ['自定义uid', '展商uid', 'customuid', 'uid'],
  contactName: ['联系人姓名', '主联系人', '联系人', 'contactname', 'contact'],
  phoneCode: ['手机区号', '国家区号', '国际区号', '区号', 'phonecode', 'countrycode'],
  phone: ['手机号', '手机号码', '手机', '电话', '联系方式', 'phone', 'mobile'],
  idType: ['证件类型', 'idtype', 'identitytype'],
  idNumber: ['证件号码', '证件编号', '证件号', 'idnumber', 'identitynumber'],
  maxAttendees: ['限制人数', '人数上限', '最大人数', 'maxattendees', 'capacity'],
  password: ['商务密码', '初始密码', '密码', 'businesspassword', 'password'],
  passwordExpiry: ['密码过期时间', '密码有效期', '过期时间', 'passwordexpiry', 'expiry'],
};

const requiredFields = [
  'name', 'boothNumber', 'contactName', 'phone', 'idType', 'idNumber',
] as const satisfies ReadonlyArray<Exclude<keyof ExhibitorImportRow, 'sourceRow'>>;

const requiredLabels: Record<(typeof requiredFields)[number], string> = {
  name: '展商名称',
  boothNumber: '摊位号',
  contactName: '联系人姓名',
  phone: '手机号',
  idType: '证件类型',
  idNumber: '证件号码',
};

function normalizeHeader(value: unknown): string {
  return String(value || '').trim().replace(/^﻿/, '').toLowerCase().replace(/[\s_-]+/g, '');
}

function indexFor(headers: string[], key: Exclude<keyof ExhibitorImportRow, 'sourceRow'>): number {
  return headers.findIndex(header => headerAliases[key].some(alias => header === normalizeHeader(alias)));
}

function text(value: unknown, _max: number): string {
  return String(value ?? '').trim();
}

function parseIdType(value: unknown): IDType | null {
  const normalized = normalizeHeader(value);
  if (['身份证', 'idcard', 'identitycard'].includes(normalized)) return 'idcard';
  if (['护照', 'passport'].includes(normalized)) return 'passport';
  if (['港澳台通行证', '港澳通行证', '台湾通行证', 'hkmacautaiwan', 'hkmacau'].includes(normalized)) return 'hk_macau_taiwan';
  return null;
}

function normalizePhoneCode(value: unknown): string {
  const raw = text(value, 10);
  if (!raw) return '+86';
  if (raw.startsWith('+')) return raw;
  return /^\d{1,4}$/.test(raw) ? `+${raw}` : raw;
}

function normalizeDateTime(value: unknown): string {
  if (value instanceof Date && Number.isFinite(value.getTime())) {
    const two = (part: number) => String(part).padStart(2, '0');
    return `${value.getFullYear()}-${two(value.getMonth() + 1)}-${two(value.getDate())}T${two(value.getHours())}:${two(value.getMinutes())}`;
  }
  const raw = text(value, 40).replace(/\s+/, 'T');
  if (!raw) return '';
  const match = raw.match(/^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2})(?::\d{2})?/);
  return match ? `${match[1]}T${match[2]}` : raw;
}

export function mapExhibitorImportRows(rows: unknown[][]): {
  rows: ExhibitorImportRow[];
  errors: ExhibitorImportRowError[];
  error: string | null;
} {
  if (!Array.isArray(rows) || rows.length < 2) {
    return { rows: [], errors: [], error: '请提供包含表头和数据行的文件' };
  }
  const headers = rows[0].map(normalizeHeader);
  const indices = Object.fromEntries(
    (Object.keys(headerAliases) as Array<Exclude<keyof ExhibitorImportRow, 'sourceRow'>>)
      .map(key => [key, indexFor(headers, key)]),
  ) as Record<Exclude<keyof ExhibitorImportRow, 'sourceRow'>, number>;
  const missing = requiredFields.filter(field => indices[field] < 0).map(field => requiredLabels[field]);
  if (missing.length > 0) {
    return { rows: [], errors: [], error: `表头必须包含：${missing.join('、')}` };
  }

  const dataRows = rows.slice(1)
    .map((row, index) => ({ row, sourceRow: index + 2 }))
    .filter(({ row }) => Array.isArray(row) && row.some(value => String(value ?? '').trim()));
  if (dataRows.length === 0) return { rows: [], errors: [], error: '文件中没有可导入的数据行' };
  if (dataRows.length > MAX_EXHIBITOR_IMPORT_ROWS) {
    return { rows: [], errors: [], error: `单次最多导入 ${MAX_EXHIBITOR_IMPORT_ROWS} 条展商数据` };
  }

  const valueAt = (row: unknown[], key: Exclude<keyof ExhibitorImportRow, 'sourceRow'>): unknown => (
    indices[key] >= 0 ? row[indices[key]] : ''
  );
  const errors: ExhibitorImportRowError[] = [];
  const seenBooths = new Set<string>();
  const seenUids = new Set<string>();
  const seenIdentities = new Set<string>();

  const imported = dataRows.map(({ row: source, sourceRow }): ExhibitorImportRow => {
    const parsedIdType = parseIdType(valueAt(source, 'idType'));
    const rawCapacity = text(valueAt(source, 'maxAttendees'), 20);
    const capacity = rawCapacity === '' ? 50 : Number(rawCapacity);
    const row: ExhibitorImportRow = {
      sourceRow,
      name: text(valueAt(source, 'name'), 120),
      boothNumber: text(valueAt(source, 'boothNumber'), 60),
      type: text(valueAt(source, 'type'), 60) || '展商',
      customUid: text(valueAt(source, 'customUid'), 100),
      contactName: text(valueAt(source, 'contactName'), 100),
      phoneCode: normalizePhoneCode(valueAt(source, 'phoneCode')),
      phone: text(valueAt(source, 'phone'), 30),
      idType: parsedIdType || 'idcard',
      idNumber: text(valueAt(source, 'idNumber'), 60).toUpperCase(),
      maxAttendees: Number.isFinite(capacity) ? capacity : -1,
      password: text(valueAt(source, 'password'), 128),
      passwordExpiry: normalizeDateTime(valueAt(source, 'passwordExpiry')),
    };

    const addError = (field: ExhibitorImportRowError['field'], message: string) => errors.push({ sourceRow, field, message });
    if (!row.name) addError('name', '展商名称不能为空');
    else if (row.name.length > 120) addError('name', '展商名称过长，最多 120 个字符');
    if (!row.boothNumber) addError('boothNumber', '摊位号不能为空');
    else if (row.boothNumber.length > 60) addError('boothNumber', '摊位号过长，最多 60 个字符');
    if (row.type.length > 60) addError('type', '展商类型过长，最多 60 个字符');
    if (row.customUid.length > 100) addError('customUid', '自定义 UID 过长，最多 100 个字符');
    if (!row.contactName) addError('contactName', '联系人姓名不能为空');
    else if (row.contactName.length > 100) addError('contactName', '联系人姓名过长，最多 100 个字符');
    if (row.phoneCode.length > 10) addError('phoneCode', '手机区号过长');
    if (!/^\d{5,15}$/.test(row.phone)) addError('phone', '手机号必须为 5–15 位数字');
    if (!parsedIdType) addError('idType', '证件类型不受支持');
    if (!row.idNumber || (parsedIdType && !ID_REGEX[parsedIdType].test(row.idNumber))) {
      addError('idNumber', '证件号码格式不正确');
    }
    if (!Number.isInteger(row.maxAttendees) || row.maxAttendees < 0 || row.maxAttendees > 200) {
      addError('maxAttendees', '限制人数必须是 0–200 的整数');
    }
    if (row.password.length > 128) addError('password', '商务密码过长，最多 128 个字符');
    if (row.passwordExpiry && !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(row.passwordExpiry)) {
      addError('passwordExpiry', '密码过期时间格式不正确');
    }

    const boothKey = row.boothNumber.toLocaleLowerCase();
    if (boothKey) {
      if (seenBooths.has(boothKey)) addError('boothNumber', '摊位号在文件中重复');
      seenBooths.add(boothKey);
    }
    const uidKey = row.customUid.toLocaleLowerCase();
    if (uidKey) {
      if (seenUids.has(uidKey)) addError('customUid', '自定义 UID 在文件中重复');
      seenUids.add(uidKey);
    }
    const identityKey = parsedIdType && row.idNumber ? `${parsedIdType}:${row.idNumber}` : '';
    if (identityKey) {
      if (seenIdentities.has(identityKey)) addError('idNumber', '联系人证件在文件中重复');
      seenIdentities.add(identityKey);
    }
    return row;
  });

  return { rows: imported, errors, error: null };
}
