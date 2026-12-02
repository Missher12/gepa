import type { SheetData } from 'write-excel-file/browser';
import { sanitizeSpreadsheetCell } from './csv';

export function safeWorksheetName(value: string) {
  const normalized = value.trim().replace(/[\\/:*?\[\]]/g, '_').slice(0, 31);
  return normalized || '填写记录';
}

export function buildXlsxSheetData(rows: string[][]): SheetData {
  return rows.map((row, rowIndex) => row.map((value) => ({
    value: sanitizeSpreadsheetCell(value),
    type: String,
    fontWeight: rowIndex === 0 ? 'bold' : undefined,
    backgroundColor: rowIndex === 0 ? '#EEF2FF' : undefined,
    textColor: '#1E293B',
    borderColor: '#CBD5E1',
    borderStyle: 'thin',
    wrap: false,
  })));
}

export async function downloadXlsx(filename: string, rows: string[][], sheetName = '填写记录') {
  const { default: writeXlsxFile } = await import('write-excel-file/browser');
  const maxColumns = Math.max(0, ...rows.map(row => row.length));
  const columns = Array.from({ length: maxColumns }, (_, columnIndex) => {
    const longest = Math.max(8, ...rows.map(row => String(row[columnIndex] || '').length));
    return { width: Math.min(32, longest + 2) };
  });

  await writeXlsxFile(buildXlsxSheetData(rows), {
    sheet: safeWorksheetName(sheetName),
    columns,
    stickyRowsCount: rows.length > 0 ? 1 : 0,
    orientation: 'landscape',
  }, {
    fontFamily: 'Microsoft YaHei',
    fontSize: 11,
  }).toFile(filename);
}
