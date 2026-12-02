import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { sanitizeSpreadsheetCell, serializeCsv } from './csv.ts';

describe('spreadsheet export safety', () => {
  it('neutralizes formula prefixes while preserving ordinary values', () => {
    assert.equal(sanitizeSpreadsheetCell('=HYPERLINK("https://evil.example")'), '\'=HYPERLINK("https://evil.example")');
    assert.equal(sanitizeSpreadsheetCell('  +SUM(1,1)'), '\'  +SUM(1,1)');
    assert.equal(sanitizeSpreadsheetCell('@cmd'), '\'@cmd');
    assert.equal(sanitizeSpreadsheetCell('-1+2'), '\'-1+2');
    assert.equal(sanitizeSpreadsheetCell('张三'), '张三');
    assert.equal(sanitizeSpreadsheetCell('13800138000'), '13800138000');
  });

  it('serializes exported rows with both formula and long-number protection', () => {
    const csv = serializeCsv([
      ['姓名', '证件号码'],
      ['=2+2', '110105199001011234'],
    ]);

    assert.match(csv, /"'=2\+2"/);
    assert.match(csv, /"\t110105199001011234"/);
  });
});
