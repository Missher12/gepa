import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';

describe('business password reveal presentation', () => {
  const eventsSource = readFileSync(new URL('./pages/Events.tsx', import.meta.url), 'utf8');
  const apiSource = readFileSync(new URL('./api.ts', import.meta.url), 'utf8');

  it('reveals and copies the current exhibitor password only in component memory', () => {
    assert.match(eventsSource, /revealBusinessPassword\(eventId, exhibitorId\)/);
    assert.match(eventsSource, /title="显示当前商务密码"/);
    assert.match(eventsSource, /title="复制当前商务密码"/);
    assert.match(eventsSource, /setRevealedPasswords\(\{\}\)/);
    assert.match(eventsSource, /title="复制展商通行证入口链接"/);
    assert.match(apiSource, /\/events\/\$\{encodeURIComponent\(eventId\)\}\/business-password\/reveal/);
    assert.doesNotMatch(apiSource, /localStorage\.setItem\([^\n]*businessPassword/);
  });

  it('drops a late reveal response after the password view is cleared', () => {
    assert.match(eventsSource, /const revealRequestEpoch = useRef\(0\);/);
    assert.match(eventsSource, /const clearRevealedPasswords = \(\) => \{\s*revealRequestEpoch\.current \+= 1;\s*setRevealedPasswords\(\{\}\);\s*\}/);
    assert.match(eventsSource, /const requestEpoch = revealRequestEpoch\.current;/);
    assert.match(eventsSource, /if \(requestEpoch !== revealRequestEpoch\.current\) return;/);
  });

  it('invalidates a revealed password before an administrator drafts a replacement', () => {
    assert.match(eventsSource, /const setExhibitorPassword = \(password: string\) => \{[\s\S]*hidePassword\(selectedEvent\.id, editingExhibitor\.id\);[\s\S]*setEditingExhibitor\(\{ \.\.\.editingExhibitor, password \}\);/);
    assert.match(eventsSource, /onChange=\{e => setExhibitorPassword\(e\.target\.value\)\}/);
    assert.match(eventsSource, /disabled=\{!revealedPassword \|\| !!editingExhibitor\.password\}/);
    assert.match(eventsSource, /onClick=\{\(\) => setExhibitorPassword\(generatePassword\(\)\)\}/);
  });

  it('retains the saved password marker when an exhibitor is edited without a replacement', () => {
    assert.match(eventsSource, /const existingExhibitor = isNew \? undefined : selectedEvent\.exhibitors\.find\(exhibitor => exhibitor\.id === exhId\);/);
    assert.match(eventsSource, /password: editingExhibitor\.password \|\| existingExhibitor\?\.password \|\| ''/);
  });

  it('uses a dedicated disclosure row so long current passwords are not squeezed into the edit input', () => {
    assert.match(eventsSource, /商务密码已保存/);
    assert.match(eventsSource, /break-all/);
    assert.match(eventsSource, /title="关闭当前商务密码"/);
  });

  it('copies one exhibitor-specific client handoff with the protected password reveal', () => {
    assert.match(eventsSource, /const copyExhibitorAccess = async/);
    assert.match(eventsSource, /revealBusinessPassword\(event\.id, exhibitor\.id\)/);
    assert.match(eventsSource, /商务密码：\$\{password\}/);
    assert.match(eventsSource, /title="复制入口链接和商务密码"/);
    assert.match(eventsSource, />复制入口信息</);
  });

  it('exposes credentials only to accounts with the event permission', () => {
    assert.match(eventsSource, /getUserPerms/);
    assert.match(eventsSource, /const canAccessEventCredentials = userPerms\.includes\('all'\) \|\| userPerms\.includes\('events'\);/);
    assert.doesNotMatch(eventsSource, /canAccessEventCredentials = \['super_admin'/);
    assert.match(eventsSource, /\{canAccessEventCredentials && \(\s*<button[\s\S]*title="复制入口链接和商务密码"/);
    assert.match(eventsSource, /\{canAccessEventCredentials && !editingExhibitor\.isNew && selectedEvent && editingExhibitor\.id && \(/);
  });

  it('exports only the selected exhibitor filling records as XLSX', () => {
    assert.match(eventsSource, /const exportExhibitorSignees = async/);
    assert.match(eventsSource, /s\.eventId === event\.id && s\.exhibitorId === exhibitor\.id/);
    assert.match(eventsSource, /downloadXlsx\(/);
    assert.match(eventsSource, /title="导出该展商填写记录"/);
    assert.match(eventsSource, />导出填写记录</);
  });
});
