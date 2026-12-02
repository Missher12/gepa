import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  displaySettingsImageSource,
  shouldFetchSettingsImage,
} from './settingsImagePolicy.js';

describe('settings image display policy', () => {
  it('fetches persisted local branding paths instead of rendering a cacheable fixed URL directly', () => {
    const stored = '/api/images/systemLogo.png';

    assert.equal(shouldFetchSettingsImage(stored), true);
    assert.equal(displaySettingsImageSource(stored, ''), '');
    assert.equal(displaySettingsImageSource(stored, 'blob:verified-logo'), 'blob:verified-logo');
  });

  it('keeps direct data and HTTPS image sources available while loading', () => {
    assert.equal(shouldFetchSettingsImage('data:image/png;base64,aGVsbG8='), false);
    assert.equal(displaySettingsImageSource('data:image/png;base64,aGVsbG8=', ''), 'data:image/png;base64,aGVsbG8=');
    assert.equal(displaySettingsImageSource('data:image/png;base64,aGVsbG8=', 'blob:old-logo'), 'data:image/png;base64,aGVsbG8=');
    assert.equal(shouldFetchSettingsImage('https://example.com/logo.png'), false);
    assert.equal(displaySettingsImageSource('https://example.com/logo.png', ''), 'https://example.com/logo.png');
  });

  it('fetches empty and transient blob sources rather than persisting them as render targets', () => {
    assert.equal(shouldFetchSettingsImage(''), true);
    assert.equal(shouldFetchSettingsImage('blob:old-session-url'), true);
  });
});
