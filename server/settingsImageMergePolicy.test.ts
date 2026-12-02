import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { mergeSettingsImageReferences } from './settingsImageMergePolicy.js';

describe('settings image merge policy', () => {
  it('keeps an explicit empty string so administrators can remove an existing image', () => {
    assert.equal(mergeSettingsImageReferences({ systemLogo: '' }, { systemLogo: '/api/images/logo.png' }).systemLogo, '');
  });

  it('preserves an existing image only when the field is absent from a partial update', () => {
    assert.equal(mergeSettingsImageReferences({}, { systemLogo: '/api/images/logo.png' }).systemLogo, '/api/images/logo.png');
  });

  it('drops the legacy administrator avatar instead of persisting it in global settings', () => {
    const merged = mergeSettingsImageReferences(
      { systemName: 'FFACG', adminAvatar: 'data:image/png;base64,incoming' },
      { adminAvatar: 'data:image/png;base64,existing' },
    );

    assert.equal(merged.systemName, 'FFACG');
    assert.equal('adminAvatar' in merged, false);
  });
});
