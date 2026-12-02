import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { isAllowedSettingsImageSource, stripUnsafeSettingsImages, validateSettingsImageFields } from './imageUrlPolicy.js';

describe('settings image URL policy', () => {
  it('allows safe settings image sources', () => {
    assert.equal(isAllowedSettingsImageSource(''), true);
    assert.equal(isAllowedSettingsImageSource('https://example.com/logo.png'), true);
    assert.equal(isAllowedSettingsImageSource('/api/images/portalLogo.png'), true);
    assert.equal(isAllowedSettingsImageSource('data:image/png;base64,aGVsbG8='), true);
  });

  it('rejects app paths, scripts, insecure URLs, SVG and oversized data images', () => {
    const large = `data:image/png;base64,${Buffer.alloc(5 * 1024 * 1024 + 1).toString('base64')}`;
    assert.equal(isAllowedSettingsImageSource('/login'), false);
    assert.equal(isAllowedSettingsImageSource('/api/images/../../login'), false);
    assert.equal(isAllowedSettingsImageSource('http://example.com/logo.png'), false);
    assert.equal(isAllowedSettingsImageSource('javascript:alert(1)'), false);
    assert.equal(isAllowedSettingsImageSource('data:image/svg+xml;base64,PHN2Zy8+'), false);
    assert.equal(isAllowedSettingsImageSource(large), false);
  });

  it('reports the first invalid settings image field', () => {
    const result = validateSettingsImageFields({ systemLogo: 'https://example.com/logo.png', loginBackground: '/login' });
    assert.equal(result.ok, false);
    if (!result.ok) assert.equal(result.key, 'loginBackground');
  });

  it('strips unsafe image fields from restored settings', () => {
    const settings = stripUnsafeSettingsImages({ systemName: 'FFACG', systemLogo: '/login', portalLogo: '/api/images/logo.png' });
    assert.equal(settings.systemName, 'FFACG');
    assert.equal('systemLogo' in settings, false);
    assert.equal(settings.portalLogo, '/api/images/logo.png');
  });
});
