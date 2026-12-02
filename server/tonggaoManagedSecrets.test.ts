import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  createTonggaoSecretCipher,
  createTonggaoSecretStore,
  normalizeTonggaoSecretUpdate,
  tonggaoSecretFailureCode,
} from './tonggaoManagedSecrets.js';

describe('Tonggao managed secrets', () => {
  it('uses randomized field-bound authenticated encryption', () => {
    const rootKey = Buffer.alloc(32, 17).toString('base64url');
    const cipher = createTonggaoSecretCipher(rootKey);
    const first = cipher.encrypt('appSecret', 'fixture-secret');
    const second = cipher.encrypt('appSecret', 'fixture-secret');
    assert.notEqual(first, second);
    assert.equal(first.includes('fixture-secret'), false);
    assert.equal(cipher.decrypt('appSecret', first), 'fixture-secret');
    assert.equal(cipher.decrypt('appId', first), null);
    assert.equal(cipher.decrypt('appSecret', `${first.slice(0, -1)}x`), null);
    assert.throws(() => createTonggaoSecretCipher('not-a-root-key'));
  });

  it('stores only ciphertext outside app_state and clears it', async () => {
    const cipher = createTonggaoSecretCipher(Buffer.alloc(32, 18).toString('base64url'));
    let row: Record<string, string> | null = null;
    const statements: Array<{ sql: string; params: unknown[] }> = [];
    const database = {
      async query(sql: string, params: unknown[] = []) {
        statements.push({ sql, params });
        if (/^\s*SELECT/i.test(sql)) return [[...(row ? [row] : [])], []];
        if (/^\s*REPLACE/i.test(sql)) {
          row = { appid_ciphertext: String(params[0]), appsecret_ciphertext: String(params[1]) };
        }
        if (/^\s*DELETE/i.test(sql)) row = null;
        return [[], []];
      },
    };
    const store = createTonggaoSecretStore(database, cipher);
    await store.initialize();
    await store.save({ appId: 'fixture-app', appSecret: 'fixture-secret' });

    const rawWrites = JSON.stringify(statements);
    assert.equal(rawWrites.includes('fixture-app'), false);
    assert.equal(rawWrites.includes('fixture-secret'), false);
    assert.equal(statements.some(entry => /app_state/i.test(entry.sql)), false);
    assert.deepEqual(await store.load(), { appId: 'fixture-app', appSecret: 'fixture-secret' });

    await store.clear();
    assert.equal(await store.load(), null);
  });

  it('accepts only bounded complete credential pairs', () => {
    assert.deepEqual(normalizeTonggaoSecretUpdate({ appId: ' app ', appSecret: ' secret ' }), {
      ok: true,
      appId: 'app',
      appSecret: 'secret',
    });
    assert.equal(normalizeTonggaoSecretUpdate({ appId: 'only-one' }).ok, false);
    assert.equal(normalizeTonggaoSecretUpdate({ appId: 'x'.repeat(300), appSecret: 'secret' }).ok, false);
    assert.equal(normalizeTonggaoSecretUpdate({ appId: 'app\n', appSecret: 'secret' }).ok, false);
    assert.equal(normalizeTonggaoSecretUpdate({}).ok, false);
  });

  it('reduces persistence failures to a bounded code', () => {
    const unsafe = { code: 'ER_LOCK_WAIT_TIMEOUT', message: 'fixture-secret', sql: 'private sql' };
    assert.equal(tonggaoSecretFailureCode(unsafe), 'ER_LOCK_WAIT_TIMEOUT');
    assert.equal(tonggaoSecretFailureCode({ code: 'bad-code' }), 'UNKNOWN');
    assert.equal(tonggaoSecretFailureCode(new Error('fixture-secret')), 'UNKNOWN');
  });
});
