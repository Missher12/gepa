import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';

describe('event identity verification controls', () => {
  const eventsPage = readFileSync(new URL('./pages/Events.tsx', import.meta.url), 'utf8');
  const settingsPage = readFileSync(new URL('./pages/Settings.tsx', import.meta.url), 'utf8');
  const settingsModule = readFileSync(new URL('./components/IdentityVerificationSettings.tsx', import.meta.url), 'utf8');

  it('manages per-event verification from a dedicated super-admin settings module', () => {
    assert.match(settingsPage, /currentUserRole === 'super_admin'/);
    assert.match(settingsPage, /identity_verification/);
    assert.match(settingsPage, /IdentityVerificationSettings/);
    assert.match(settingsModule, /fetchIdentityVerificationConfigurationStatus/);
    assert.match(settingsModule, /credentialsConfigured/);
    assert.match(settingsModule, /receiptSecretConfigured/);
    assert.match(settingsModule, /eventsData/);
    assert.match(settingsModule, /identityVerificationEnabled:/);
    assert.match(settingsModule, /await saveNow\(\)/);
    assert.match(settingsModule, /腾讯云密钥/);
    assert.match(settingsModule, /独立回执密钥/);
    assert.match(settingsModule, /break-words \[overflow-wrap:anywhere\]/);
    assert.match(settingsModule, /saveIdentityVerificationConfiguration/);
    assert.match(settingsModule, /clearIdentityVerificationConfiguration/);
    assert.match(settingsModule, /rotateIdentityVerificationReceiptSecret/);
    assert.match(settingsModule, /name="tencent-secret-id"/);
    assert.match(settingsModule, /name="tencent-secret-key"/);
    assert.match(settingsModule, /autoComplete="new-password"/);
    assert.match(settingsModule, /留空不会读取或回显旧密钥/);
    assert.doesNotMatch(settingsModule, /localStorage\.(?:setItem|getItem)[^\n]*(?:secretId|secretKey|receiptSecret)/);
  });

  it('keeps the event header status-only so the control cannot crowd or overlap actions', () => {
    assert.match(eventsPage, /身份核验 \{selectedEvent\.identityVerificationEnabled \? '已开启' : '已关闭'\}/);
    assert.doesNotMatch(eventsPage, /handleToggleIdentityVerification/);
    assert.doesNotMatch(eventsPage, /identityToggleSaving/);
    const headerStart = eventsPage.indexOf('{\/\* Right Column: Event Details & Exhibitors \*\/}');
    const headerEnd = eventsPage.indexOf('placeholder="搜索展商名称', headerStart);
    assert.doesNotMatch(eventsPage.slice(headerStart, headerEnd), /role="switch"/);
  });

  it('verifies exhibitor contact rows and waits without discarding drafts', () => {
    assert.match(eventsPage, /useIdentityVerification\(\{/);
    assert.match(eventsPage, /context: 'exhibitor'|verifyEventIdentities\([^\n]*'exhibitor'/);
    assert.match(eventsPage, /IdentityVerificationStatus/);
    assert.match(eventsPage, /pendingExhibitorSubmit/);
    assert.match(eventsPage, /requestSubmit\(\)/);
  });
});
