import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { mapExhibitorImportRows } from './exhibitorImport.js';

describe('exhibitor import mapping', () => {
  it('maps the Chinese template and applies safe defaults', () => {
    const result = mapExhibitorImportRows([
      ['展商名称', '摊位号', '展商类型', '自定义UID', '联系人姓名', '手机区号', '手机号', '证件类型', '证件号码', '限制人数', '商务密码', '密码过期时间'],
      [' 星河科技 ', ' A-01 ', '', ' vip-001 ', ' 张三 ', '', '13800138000', '护照', ' e12345678 ', '', '', '2026-09-01 18:00'],
    ]);

    assert.equal(result.error, null);
    assert.deepEqual(result.errors, []);
    assert.deepEqual(result.rows, [{
      sourceRow: 2,
      name: '星河科技',
      boothNumber: 'A-01',
      type: '展商',
      customUid: 'vip-001',
      contactName: '张三',
      phoneCode: '+86',
      phone: '13800138000',
      idType: 'passport',
      idNumber: 'E12345678',
      maxAttendees: 50,
      password: '',
      passwordExpiry: '2026-09-01T18:00',
    }]);
  });

  it('accepts normalized English header aliases', () => {
    const result = mapExhibitorImportRows([
      ['Exhibitor Name', 'Booth Number', 'Contact Name', 'Phone', 'ID Type', 'ID Number', 'Max Attendees'],
      ['Acme', 'B02', 'Alice', '15500000000', 'passport', 'P12345678', '12'],
    ]);

    assert.equal(result.error, null);
    assert.deepEqual(result.errors, []);
    assert.equal(result.rows[0].name, 'Acme');
    assert.equal(result.rows[0].boothNumber, 'B02');
    assert.equal(result.rows[0].maxAttendees, 12);
  });

  it('rejects files without every required identity and contact header', () => {
    const result = mapExhibitorImportRows([
      ['展商名称', '摊位号', '联系人姓名', '手机号'],
      ['星河科技', 'A01', '张三', '13800138000'],
    ]);

    assert.match(result.error || '', /证件类型、证件号码/);
    assert.deepEqual(result.rows, []);
  });

  it('reports invalid values and duplicate booth, UID, and identity rows together', () => {
    const result = mapExhibitorImportRows([
      ['展商名称', '摊位号', '自定义UID', '联系人姓名', '手机号', '证件类型', '证件号码', '限制人数'],
      ['甲公司', 'A01', 'same', '张三', '13800138000', '身份证', '11010519491231002X', '50'],
      ['乙公司', 'a01', 'SAME', '李四', 'abc', '身份证', '11010519491231002x', '201'],
    ]);

    assert.equal(result.error, null);
    assert.ok(result.errors.some(error => error.sourceRow === 3 && error.field === 'boothNumber' && error.message.includes('重复')));
    assert.ok(result.errors.some(error => error.sourceRow === 3 && error.field === 'customUid' && error.message.includes('重复')));
    assert.ok(result.errors.some(error => error.sourceRow === 3 && error.field === 'phone'));
    assert.ok(result.errors.some(error => error.sourceRow === 3 && error.field === 'idNumber' && error.message.includes('重复')));
    assert.ok(result.errors.some(error => error.sourceRow === 3 && error.field === 'maxAttendees'));
  });

  it('caps one atomic batch at 500 non-empty rows', () => {
    const rows = [
      ['展商名称', '摊位号', '联系人姓名', '手机号', '证件类型', '证件号码'],
      ...Array.from({ length: 501 }, (_, index) => [
        `展商${index}`,
        `A${index}`,
        `联系人${index}`,
        '13800138000',
        '护照',
        `P${String(index).padStart(8, '0')}`,
      ]),
    ];

    const result = mapExhibitorImportRows(rows);
    assert.match(result.error || '', /最多.*500/);
    assert.deepEqual(result.rows, []);
  });

  it('keeps physical spreadsheet row numbers and never silently truncates oversized values', () => {
    const longName = '超'.repeat(121);
    const result = mapExhibitorImportRows([
      ['展商名称', '摊位号', '联系人姓名', '手机号', '证件类型', '证件号码'],
      ['', '', '', '', '', ''],
      [longName, 'A01', '张三', '13800138000', '护照', 'E12345678'],
    ]);

    assert.equal(result.rows[0].sourceRow, 3);
    assert.equal(result.rows[0].name, longName);
    assert.ok(result.errors.some(error => error.sourceRow === 3 && error.field === 'name' && error.message.includes('过长')));
  });
});
