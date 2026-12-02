import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { persistUserAvatar } from './userAvatarStorage.js';

const pngDataUrl = 'data:image/png;base64,iVBORw0KGgo=';

describe('user avatar storage', () => {
  it('writes data URLs to storage under a normalized user-specific key', async () => {
    const calls: Array<[string, string]> = [];
    const storage = {
      save: async (key: string, data: string) => {
        calls.push([key, data]);
        return '/api/images/avatar_user_42-deadbeef.png';
      },
    };

    const result = await persistUserAvatar(storage, 'user/42', pngDataUrl);

    assert.equal(result, '/api/images/avatar_user_42-deadbeef.png');
    assert.deepEqual(calls, [['avatar_user_42', pngDataUrl]]);
  });

  it('keeps an existing local image URL unchanged', async () => {
    const storage = {
      save: async () => {
        throw new Error('storage must not be called');
      },
    };

    const result = await persistUserAvatar(storage, 'u1', '/api/images/avatar_u1-deadbeef.png');

    assert.equal(result, '/api/images/avatar_u1-deadbeef.png');
  });
});
