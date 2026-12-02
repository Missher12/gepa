import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';

describe('client permission presentation', () => {
  it('gates business-password controls with the events permission', () => {
    const events = readFileSync(new URL('./pages/Events.tsx', import.meta.url), 'utf8');

    assert.match(events, /const canAccessEventCredentials = userPerms\.includes\('all'\) \|\| userPerms\.includes\('events'\);/);
    assert.doesNotMatch(events, /canAccessEventCredentials = \['super_admin'/);
  });

  it('opens the settings workspace for any supported settings permission', () => {
    const app = readFileSync(new URL('./App.tsx', import.meta.url), 'utf8');
    const layout = readFileSync(new URL('./components/Layout.tsx', import.meta.url), 'utf8');
    const settings = readFileSync(new URL('./pages/Settings.tsx', import.meta.url), 'utf8');

    assert.match(app, /<PermissionRoute permissions=\{\['settings', 'users', 'api_monitor'\]\}/);
    assert.match(layout, /const canOpenSettings = hasAll \|\| \['settings', 'users', 'api_monitor'\]\.some/);
    assert.match(settings, /const canOpenSettings = canConfigureSystem \|\| canManageUsers \|\| canMonitor;/);
  });
});
