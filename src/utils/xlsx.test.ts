import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import readXlsxFile from 'read-excel-file/node';
import writeXlsxFile from 'write-excel-file/node';
import { buildXlsxSheetData, safeWorksheetName } from './xlsx.ts';

describe('XLSX export', () => {
  it('creates a real workbook with text-safe identity and formula cells', async () => {
    const sheetData = buildXlsxSheetData([
      ['姓名', '证件号码'],
      ['=HYPERLINK("https://evil.example")', '110105199001011234'],
    ]);
    const buffer = await writeXlsxFile(sheetData, { sheet: '填写记录' }).toBuffer();

    assert.equal(buffer[0], 0x50);
    assert.equal(buffer[1], 0x4b);
    const rows = await readXlsxFile(buffer);
    assert.deepEqual(rows, [
      ['姓名', '证件号码'],
      ['\'=HYPERLINK("https://evil.example")', '110105199001011234'],
    ]);
  });

  it('normalizes worksheet names to Excel limits', () => {
    assert.equal(safeWorksheetName('展商/填写:*?[]记录记录记录记录记录记录记录记录'), '展商_填写_____记录记录记录记录记录记录记录记录'.slice(0, 31));
    assert.equal(safeWorksheetName(''), '填写记录');
  });
});
