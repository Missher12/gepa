import type { IDType } from '../store';

export type TicketImportRow = {
  name: string;
  phone: string;
  phoneCode: string;
  idType: IDType;
  idNumber: string;
  entryMode: 'single' | 'multiple';
  entryDate: string;
  entryDateEnd: string;
};

const headerAliases: Record<string, string[]> = {
  name: ['姓名', 'name'],
  phone: ['手机号', '手机号码', '手机', '电话', '联系方式', 'phone'],
  phoneCode: ['手机区号', '国家区号', '国际区号', '区号', 'phonecode'],
  idType: ['证件类型', 'idtype'],
  idNumber: ['证件号码', '证件编号', '证件号', 'idnumber'],
  entryMode: ['入场模式', 'entrymode'],
  entryDate: ['入场日期', 'entrydate'],
  entryDateEnd: ['结束日期', '截止日期', '入场结束日期', 'entrydateend'],
};

function indexFor(headers: string[], key: string) {
  return headers.findIndex((header) => headerAliases[key].some((alias) => header === alias || header.includes(alias)));
}

function parseIdType(value: string): IDType {
  const normalized = value.trim().toLowerCase();
  if (normalized === '护照' || normalized === 'passport') return 'passport';
  if (['港澳台通行证', '港澳通行证', '台湾通行证', 'hk_macau_taiwan', 'hk_macau'].includes(normalized)) return 'hk_macau_taiwan';
  return 'idcard';
}

function parseEntryMode(value: string): 'single' | 'multiple' {
  return ['多次', '多次入场', 'multiple'].includes(value.trim().toLowerCase()) ? 'multiple' : 'single';
}

export function mapTicketImportRows(rows: unknown[][]) {
  if (rows.length < 2) return { rows: [] as TicketImportRow[], error: '请提供包含表头和数据行的文件' };
  const headers = rows[0].map((value) => String(value || '').trim().replace(/^﻿/, '').toLowerCase());
  const indices = Object.fromEntries(Object.keys(headerAliases).map((key) => [key, indexFor(headers, key)])) as Record<string, number>;
  for (const required of ['name', 'phone', 'idType', 'idNumber']) {
    if (indices[required] < 0) return { rows: [] as TicketImportRow[], error: '表头必须包含姓名、手机号、证件类型和证件号码' };
  }
  const valueAt = (row: unknown[], key: string) => indices[key] >= 0 ? String(row[indices[key]] || '').trim() : '';
  const imported = rows.slice(1).map((row) => ({
    name: valueAt(row, 'name'),
    phone: valueAt(row, 'phone'),
    phoneCode: valueAt(row, 'phoneCode') || '+86',
    idType: parseIdType(valueAt(row, 'idType')),
    idNumber: valueAt(row, 'idNumber').toUpperCase(),
    entryMode: parseEntryMode(valueAt(row, 'entryMode')),
    entryDate: valueAt(row, 'entryDate'),
    entryDateEnd: valueAt(row, 'entryDateEnd'),
  })).filter((row) => row.name || row.phone || row.idNumber);
  return { rows: imported, error: null };
}
