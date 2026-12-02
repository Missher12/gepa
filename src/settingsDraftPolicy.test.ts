import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { reconcileSettingsDraft } from './settingsDraftPolicy.ts';

describe('settings draft policy', () => {
  it('accepts a remote refresh when the local form is clean', () => {
    const baseline = { systemTitle: 'Old', systemLogo: '/old.png' };
    const incoming = { systemTitle: 'Remote', systemLogo: '/new.png' };
    assert.equal(reconcileSettingsDraft({ ...baseline }, baseline, incoming), incoming);
  });

  it('preserves local edits when a remote refresh arrives', () => {
    const baseline = { systemTitle: 'Old', systemLogo: '/old.png' };
    const draft = { systemTitle: 'My draft', systemLogo: '/old.png' };
    const incoming = { systemTitle: 'Remote', systemLogo: '/new.png' };
    assert.equal(reconcileSettingsDraft(draft, baseline, incoming), draft);
  });
});
