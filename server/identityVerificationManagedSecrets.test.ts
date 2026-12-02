import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

async function loadManagedSecretsModule() {
  let loaded: any = null;
  try {
    const modulePath = './identityVerificationManagedSecrets.js';
    loaded = await import(modulePath);
  } catch {}
  assert.ok(loaded, 'identity-verification managed secret storage must exist');
  return loaded;
}

describe('identity verification managed secrets', () => {
  it('encrypts every field with randomized, field-bound authenticated encryption', async () => {
    const { createIdentityVerificationSecretCipher } = await loadManagedSecretsModule();
    const rootKey = Buffer.alloc(32, 7).toString('base64url');
    const cipher = createIdentityVerificationSecretCipher(rootKey);
    const first = cipher.encrypt('secretId', 'AKID-example');
    const second = cipher.encrypt('secretId', 'AKID-example');

    assert.notEqual(first, second);
    assert.equal(first.includes('AKID-example'), false);
    assert.equal(cipher.decrypt('secretId', first), 'AKID-example');
    assert.equal(cipher.decrypt('secretKey', first), null);
    const tampered = `${first.slice(0, -1)}${first.endsWith('x') ? 'y' : 'x'}`;
    assert.equal(cipher.decrypt('secretId', tampered), null);
  });

  it('stores secrets outside app_state and never writes plaintext to the database adapter', async () => {
    const {
      createIdentityVerificationSecretCipher,
      createIdentityVerificationSecretStore,
    } = await loadManagedSecretsModule();
    const rootKey = Buffer.alloc(32, 9).toString('base64url');
    const cipher = createIdentityVerificationSecretCipher(rootKey);
    let storedRow: Record<string, string> | null = null;
    const statements: Array<{ sql: string; params: unknown[] }> = [];
    const database = {
      async query(sql: string, params: unknown[] = []) {
        statements.push({ sql, params });
        if (/^\s*SELECT/i.test(sql)) return [[...(storedRow ? [storedRow] : [])], []];
        if (/^\s*(?:REPLACE|INSERT)/i.test(sql)) {
          storedRow = {
            secret_id_ciphertext: String(params[0]),
            secret_key_ciphertext: String(params[1]),
            receipt_secret_ciphertext: String(params[2]),
          };
        }
        if (/^\s*DELETE/i.test(sql)) storedRow = null;
        return [[], []];
      },
    };
    const store = createIdentityVerificationSecretStore(database, cipher);
    await store.initialize();
    await store.save({
      secretId: 'AKID-managed',
      secretKey: 'managed-secret-key',
      receiptSecret: 'managed-receipt-secret'.padEnd(48, 'r'),
    });

    assert.ok(storedRow);
    const rawDatabaseWrite = JSON.stringify(statements);
    assert.equal(rawDatabaseWrite.includes('AKID-managed'), false);
    assert.equal(rawDatabaseWrite.includes('managed-secret-key'), false);
    assert.equal(rawDatabaseWrite.includes('managed-receipt-secret'), false);
    assert.deepEqual(await store.load(), {
      secretId: 'AKID-managed',
      secretKey: 'managed-secret-key',
      receiptSecret: 'managed-receipt-secret'.padEnd(48, 'r'),
    });

    await store.clear();
    assert.equal(await store.load(), null);
    assert.equal(statements.some(entry => /app_state/i.test(entry.sql)), false);
  });

  it('uses one complete credential pair from settings before environment fallback', async () => {
    const { resolveIdentityVerificationSecrets } = await loadManagedSecretsModule();
    const environment = {
      secretId: 'AKID-env',
      secretKey: 'env-key',
      receiptSecret: 'env-receipt'.padEnd(48, 'e'),
    };
    const managed = {
      secretId: 'AKID-managed',
      secretKey: 'managed-key',
      receiptSecret: 'managed-receipt'.padEnd(48, 'm'),
    };
    assert.deepEqual(resolveIdentityVerificationSecrets({ managed, environment }), {
      secretId: 'AKID-managed',
      secretKey: 'managed-key',
      receiptSecret: 'managed-receipt'.padEnd(48, 'm'),
      credentialsManaged: true,
      receiptSecretManaged: true,
      configured: true,
    });
    assert.deepEqual(resolveIdentityVerificationSecrets({
      managed: { secretId: 'partial-only', secretKey: '', receiptSecret: '' },
      environment,
    }), {
      ...environment,
      credentialsManaged: false,
      receiptSecretManaged: false,
      configured: true,
    });
  });

  it('accepts only bounded complete Tencent credential pairs or an explicit receipt rotation', async () => {
    const { normalizeIdentityVerificationSecretUpdate } = await loadManagedSecretsModule();
    assert.deepEqual(normalizeIdentityVerificationSecretUpdate({
      secretId: ' AKID-new ',
      secretKey: ' new-key ',
    }), {
      ok: true,
      secretId: 'AKID-new',
      secretKey: 'new-key',
      rotateReceiptSecret: false,
    });
    assert.equal(normalizeIdentityVerificationSecretUpdate({ secretId: 'only-one' }).ok, false);
    assert.equal(normalizeIdentityVerificationSecretUpdate({ secretId: 'x'.repeat(300), secretKey: 'key' }).ok, false);
    assert.deepEqual(normalizeIdentityVerificationSecretUpdate({ rotateReceiptSecret: true }), {
      ok: true,
      secretId: '',
      secretKey: '',
      rotateReceiptSecret: true,
    });
    assert.equal(normalizeIdentityVerificationSecretUpdate({}).ok, false);
  });

  it('reduces database failures to a bounded code without retaining messages, SQL, or secret values', async () => {
    const { identityVerificationSecretFailureCode } = await loadManagedSecretsModule();
    const secret = 'VISUAL_ONLY_SECRET_KEY';
    const failure = {
      code: 'ER_LOCK_WAIT_TIMEOUT',
      message: `query failed for ${secret}`,
      sql: `REPLACE INTO secret_table VALUES ('${secret}')`,
    };

    const code = identityVerificationSecretFailureCode(failure);
    assert.equal(code, 'ER_LOCK_WAIT_TIMEOUT');
    assert.equal(JSON.stringify(code).includes(secret), false);
    assert.equal(identityVerificationSecretFailureCode({ code: `BAD-${secret}` }), 'UNKNOWN');
    assert.equal(identityVerificationSecretFailureCode(new Error(secret)), 'UNKNOWN');
  });
});
