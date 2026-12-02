import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { mapTicketImportRows } from './ticketImport.js';

describe('ticket import mapping', () => {
  it('maps Chinese ticket spreadsheet headers and normalizes identity data', () => {
    const result = mapTicketImportRows([
      ['姓名', '手机号', '手机区号', '证件类型', '证件号码', '入场模式', '入场日期', '结束日期'],
      [' 张三 ', '13800138000', '+86', '护照', ' p-001 ', '多次', '2026-07-12', '2026-07-13'],
    ]);

    assert.equal(result.error, null);
    assert.deepEqual(result.rows, [{
      name: '张三', phone: '13800138000', phoneCode: '+86', idType: 'passport', idNumber: 'P-001',
      entryMode: 'multiple', entryDate: '2026-07-12', entryDateEnd: '2026-07-13',
    }]);
  });

  it('rejects an import without identity columns', () => {
    const result = mapTicketImportRows([['姓名', '手机号'], ['张三', '13800138000']]);
    assert.match(result.error || '', /证件/);
  });
});
