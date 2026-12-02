import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';

describe('business password presentation', () => {
  const eventsPage = readFileSync(new URL('./pages/Events.tsx', import.meta.url), 'utf8');
  const portalPage = readFileSync(new URL('./pages/ExhibitorPortal.tsx', import.meta.url), 'utf8');

  it('uses reset-only editing and never renders or copies stored exhibitor passwords', () => {
    assert.match(eventsPage, /setEditingExhibitor\(\{ \.\.\.exh, password: '', isNew: false/);
    assert.doesNotMatch(eventsPage, /handleCopy\(exh\.password/);
    assert.doesNotMatch(eventsPage, /商务密码：\$\{exh\.password\}/);
  assert.match(eventsPage, /商务密码已保存/);
  });

  it('clears the submitted password after validation and omits it from token-authorized registration', () => {
    assert.match(portalPage, /businessPassword: ''/);
    assert.match(portalPage, /const \{ businessPassword: _businessPassword, \.\.\.registrationIdentity \} = entranceForm;/);
    assert.match(portalPage, /\.\.\.registrationIdentity,/);
    assert.doesNotMatch(portalPage, /exhSessionToken: exhSessionToken \|\| undefined,\s*\.\.\.entranceForm,/);
  });
});
