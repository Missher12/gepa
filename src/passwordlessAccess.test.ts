import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { describe, it } from 'node:test';

const appSource = readFileSync(new URL('./App.tsx', import.meta.url), 'utf8');
const layoutSource = readFileSync(new URL('./components/Layout.tsx', import.meta.url), 'utf8');
const apiSource = readFileSync(new URL('./api.ts', import.meta.url), 'utf8');

describe('passwordless direct admin access', () => {
  it('keeps the workspace directly accessible without authentication gating while serving the Liquid Glass Login page at /login', () => {
    assert.equal(existsSync(new URL('./pages/Login.tsx', import.meta.url)), true);
    assert.doesNotMatch(appSource, /localStorage\.getItem\('isAuthenticated'\)/);
    assert.match(appSource, /<Route path="\/login" element=\{<Login \/>\} \/>/);
    const loginSource = readFileSync(new URL('./pages/Login.tsx', import.meta.url), 'utf8');
    assert.match(loginSource, /login-liquid-bg/);
  });

  it('removes logout buttons from the main navigation shell', () => {
    assert.doesNotMatch(layoutSource, /退出登录/);
    assert.doesNotMatch(layoutSource, /handleLogout/);
  });

  it('defaults user role and permissions for immediate full access without login redirects', () => {
    assert.match(apiSource, /return localStorage\.getItem\('userRole'\) \|\| 'super_admin';/);
    assert.match(apiSource, /return \['all'\];/);
    assert.doesNotMatch(apiSource, /window\.location\.assign\(systemSettings\.loginPath\)/);
  });
});
