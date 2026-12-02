import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  orphanedProtectedPhotoFilenames,
  orphanedStoredImageFilenames,
} from './imageReferenceCleanupPolicy.js';

describe('image reference cleanup policy', () => {
  it('removes only local image files no longer referenced anywhere in state', () => {
    const before = {
      settings: {
        systemLogo: '/api/images/systemLogo-0123456789abcdef.png',
        portalLogo: '/api/images/shared-0123456789abcdef.png',
      },
      users: [
        { avatar: '/api/images/avatar_admin-0123456789abcdef.jpg' },
        { avatar: '/api/images/shared-0123456789abcdef.png' },
      ],
    };
    const after = {
      settings: {
        systemLogo: '/api/images/systemLogo-fedcba9876543210.png',
        portalLogo: '/api/images/shared-0123456789abcdef.png',
      },
      users: [],
    };

    assert.deepEqual(orphanedStoredImageFilenames(before, after).sort(), [
      'avatar_admin-0123456789abcdef.jpg',
      'systemLogo-0123456789abcdef.png',
    ]);
  });

  it('removes protected ticket photos only after their final state reference disappears', () => {
    const shared = 'protected-ticket-photo:ticket-shared-0123456789abcdef.jpg';
    const removed = 'protected-ticket-photo:ticket-old-0123456789abcdef.jpg';
    const before = {
      tickets: [{ photo: shared }, { photo: shared }, { photo: removed }],
    };
    const after = {
      tickets: [{ photo: shared }],
    };

    assert.deepEqual(orphanedProtectedPhotoFilenames(before, after), [
      'ticket-old-0123456789abcdef.jpg',
    ]);
  });

  it('ignores traversal and remote image-looking values', () => {
    const before = {
      values: [
        '/api/images/../../secret.png',
        'https://example.test/api/images/logo-0123456789abcdef.png',
        'protected-ticket-photo:../../secret.png',
      ],
    };

    assert.deepEqual(orphanedStoredImageFilenames(before, {}), []);
    assert.deepEqual(orphanedProtectedPhotoFilenames(before, {}), []);
  });
});
