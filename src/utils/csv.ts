export function parseCsv(text: string): string[][] {
  // Strip BOM
  const clean = text.replace(/^﻿/, '').trim();
  if (!clean) return [];

  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let quoted = false;

  for (let i = 0; i < clean.length; i++) {
    const char = clean[i];
    const next = clean[i + 1];

    if (char === '"' && quoted && next === '"') {
      field += '"';
      i++;
    } else if (char === '"') {
      quoted = !quoted;
    } else if (char === ',' && !quoted) {
      row.push(field);
      field = '';
    } else if ((char === '\n' || char === '\r') && !quoted) {
      if (char === '\r' && next === '\n') i++;
      row.push(field);
      if (row.some((item) => item.trim().length > 0)) rows.push(row);
      row = [];
      field = '';
    } else {
      field += char;
    }
  }

  row.push(field);
  if (row.some((item) => item.trim().length > 0)) rows.push(row);
  return rows;
}

// Map columns by header name, not position
export function mapCsvRows(rows: string[][]) {
  if (rows.length < 2) return { mapped: [] as { name: string; phone: string; phoneCode: string; idType: string; idNumber: string; role: string }[], headers: [] as string[], error: '数据行不足' };
  const headers = rows[0].map(h => String(h).trim().replace(/^﻿/, '').replace(/\?/g, ''));
  const idx = (keywords: string[]) => {
    for (const kw of keywords) {
      const i = headers.findIndex(h => h === kw || h.includes(kw));
      if (i >= 0) return i;
    }
    return -1;
  };
  const nameIdx = idx(['姓名']);
  const phoneIdx = idx(['手机号', '手机号码', '手机', '电话', '联系方式']);
  const phoneCodeIdx = idx(['手机区号', '国家区号', '国际区号', '区号']);
  const idTypeIdx = idx(['证件类型']);
  const idNumIdx = idx(['证件号码', '证件编号', '证件号']);
  const roleIdx = idx(['角色', '身份']);

  if (nameIdx < 0 && phoneIdx < 0) {
    return { mapped: [], headers, error: `表头未识别。当前表头：${headers.join(', ')}。请确保包含：姓名,手机号,证件类型,证件号码,角色` };
  }

  const mapped = rows.slice(1).map(row => ({
    name: nameIdx >= 0 ? String(row[nameIdx] || '').trim() : '',
    phone: phoneIdx >= 0 ? String(row[phoneIdx] || '').trim() : '',
    phoneCode: phoneCodeIdx >= 0 ? (String(row[phoneCodeIdx] || '').trim() || '+86') : '+86',
    idType: idTypeIdx >= 0 ? String(row[idTypeIdx] || '').trim() : '',
    idNumber: idNumIdx >= 0 ? String(row[idNumIdx] || '').trim() : '',
    role: roleIdx >= 0 ? String(row[roleIdx] || '').trim() : '',
  })).filter(row => row.name || row.phone || row.idNumber);

  return { mapped, headers, error: null };
}

export function sanitizeSpreadsheetCell(value: unknown) {
  const text = String(value ?? '');
  return /^[\t\r\n ]*[=+\-@]/.test(text) ? `'${text}` : text;
}

export function serializeCsv(rows: string[][]) {
  return rows
    .map((row) => row.map((cell) => {
      const safe = sanitizeSpreadsheetCell(cell);
      const val = safe.replace(/"/g, '""');
      // Tab prefix forces Excel to treat long numbers as text, not scientific notation.
      if (/^\d{8,}$/.test(safe)) return '"\t' + val + '"';
      return '"' + val + '"';
    }).join(','))
    .join('\n');
}

export function downloadCsv(filename: string, rows: string[][]) {
  const csv = serializeCsv(rows);
  const bom = '\uFEFF';
  const blob = new Blob([bom + csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

export function downloadText(filename: string, content: string) {
  const blob = new Blob([content], { type: 'text/plain;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}
