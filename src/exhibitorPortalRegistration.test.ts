import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';

describe('exhibitor portal registration flow', () => {
  it('uses a real XLSX template, accepts CSV and XLSX imports, and keeps registration recovery states accurate', () => {
    const page = readFileSync(new URL('./pages/ExhibitorPortal.tsx', import.meta.url), 'utf8');
    const template = readFileSync(new URL('../public/templates/参会人员导入模板.xlsx', import.meta.url));

    assert.equal(template.subarray(0, 2).toString('utf8'), 'PK');
    assert.match(page, /await import\('read-excel-file'\)/);
    assert.match(page, /参会人员导入模板\.xlsx/);
    assert.match(page, /accept="\.csv,text\/csv,\.xlsx,application\/vnd\.openxmlformats-officedocument\.spreadsheetml\.sheet"/);
    assert.match(page, /file\.name\.toLowerCase\(\)\.endsWith\('\.xlsx'\)/);
    assert.match(page, /className="w-full max-w-5xl mx-auto"/);
    assert.match(page, /继续登记/);
    assert.match(page, /setAttendees\(\[emptyAttendee\(\)\]\);/);
    assert.match(page, /setStep\('collection'\);/);
    assert.match(page, />提交信息</);
    assert.match(page, />本次提交</);
    assert.doesNotMatch(page, /本次新登记/);
    assert.doesNotMatch(page, /短信通知/);
    assert.match(page, /Info className="w-4 h-4 shrink-0 text-slate-400"/);
    assert.match(page, /w-full justify-center gap-2 bg-\[#5b21b6\]/);
    assert.match(page, /setSubmittedCount\(result\.addedCount\);/);
    assert.match(page, /planAttendeeImport/);
    assert.match(page, /导入人数超过剩余名额/);
    assert.match(page, /仅导入前 \{pendingImport\.accepted\.length\} 人/);
    assert.doesNotMatch(page, /setAttendees\(capped\);/);
    assert.match(page, /本次已提交 \{submittedCount\} 名人员/);
    assert.match(page, /a\.status === 'signed_in' \? '已签到' : '待签到'/);
    assert.doesNotMatch(page, /等待主办方审核/);
    assert.match(page, /setAttendees\(\[emptyAttendee\(\)\]\);\n\s*setExistingAttendees\(\[\]\);/);
    assert.match(page, /会话已过期，请重新输入商务密码后继续提交/);
    assert.match(page, /sessionStorage\.removeItem\(AUTH_KEY\);\n\s*setExhSessionToken\(null\);\n\s*setMatchedExhId\(null\);\n\s*setStep\('entrance'\);/);
    assert.match(page, /a\.status === 'signed_in' \? 'bg-emerald-50 text-emerald-600 border-emerald-100' : 'bg-slate-50 text-slate-500 border-slate-200'/);
  });
});
