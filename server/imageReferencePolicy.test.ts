import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  isAllowedAvatarReference,
  isAllowedStoredImageReference,
  isAllowedTicketPhotoReference,
  protectedTicketPhotoFilename,
  protectedTicketPhotoReference,
} from './imageReferencePolicy.js';

describe('persisted image reference policy', () => {
  const data = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/ScL9WQAAAABJRU5ErkJggg==';

  it('allows only bounded data, local image paths, and credential-free HTTPS for avatars', () => {
    assert.equal(isAllowedAvatarReference(''), true);
    assert.equal(isAllowedAvatarReference(data), true);
    assert.equal(isAllowedAvatarReference('/api/images/avatar-a1.png'), true);
    assert.equal(isAllowedAvatarReference('https://cdn.example.test/avatar.png'), true);
    assert.equal(isAllowedAvatarReference('https://user:pass@example.test/avatar.png'), false);
  });

  it('rejects browser-only, executable, traversal, and insecure image references', () => {
    for (const value of ['blob:https://app.test/x', 'javascript:alert(1)', 'http://example.test/x.png', '/api/images/../../login', '//example.test/x.png', 'data:image/svg+xml;base64,PHN2Zy8+']) {
      assert.equal(isAllowedAvatarReference(value), false, value);
      assert.equal(isAllowedStoredImageReference(value), false, value);
      assert.equal(isAllowedTicketPhotoReference(value), false, value);
    }
  });

  it('keeps ticket photos private by accepting legacy raster data and protected file references', () => {
    assert.equal(isAllowedTicketPhotoReference(data), true);
    assert.equal(isAllowedTicketPhotoReference('protected-ticket-photo:ticket-a1b2c3d4e5f60708.png'), true);
    assert.equal(isAllowedTicketPhotoReference('/api/images/public.png'), false);
    assert.equal(isAllowedTicketPhotoReference('https://cdn.example.test/photo.png'), false);
  });

  it('round-trips only exact safe protected ticket-photo references', () => {
    const filename = 'ticket-a1b2c3d4e5f60708.webp';
    const reference = protectedTicketPhotoReference(filename);

    assert.equal(reference, `protected-ticket-photo:${filename}`);
    assert.equal(protectedTicketPhotoFilename(reference), filename);
    for (const value of [
      'protected-ticket-photo:../secret.png',
      'protected-ticket-photo:ticket-a1b2c3d4e5f60708.png/extra',
      'protected-ticket-photo:ticket-not-a-hash.png',
      'protected-ticket-photo:ticket-a1b2c3d4e5f60708.svg',
      ' protected-ticket-photo:ticket-a1b2c3d4e5f60708.png',
    ]) {
      assert.equal(protectedTicketPhotoFilename(value), null, value);
      assert.equal(isAllowedTicketPhotoReference(value), false, value);
    }
  });
});
