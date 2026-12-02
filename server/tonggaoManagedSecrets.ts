import crypto from 'node:crypto';

export type TonggaoManagedSecrets = {
  appId: string;
  appSecret: string;
};

type SecretField = keyof TonggaoManagedSecrets;

type Queryable = {
  query(sql: string, params?: unknown[]): Promise<any>;
};

function decodeBase64url(value: string): Buffer | null {
  if (!/^[A-Za-z0-9_-]+$/.test(value)) return null;
  const decoded = Buffer.from(value, 'base64url');
  return decoded.toString('base64url') === value ? decoded : null;
}

function encryptionContext(field: SecretField): Buffer {
  return Buffer.from(`fitool:tonggao:${field}:v1`, 'utf8');
}

export function createTonggaoSecretCipher(base64urlRootKey: string) {
  const rootKey = decodeBase64url(base64urlRootKey);
  if (!rootKey || rootKey.length !== 32) {
    throw new Error('Tonggao secret encryption requires a 32-byte base64url root key');
  }
  const key = Buffer.from(crypto.hkdfSync(
    'sha256',
    rootKey,
    Buffer.from('fitool-managed-secret-salt:v1', 'utf8'),
    Buffer.from('tonggao-managed-secrets:v1', 'utf8'),
    32,
  ));

  return {
    encrypt(field: SecretField, plaintext: string): string {
      const iv = crypto.randomBytes(12);
      const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
      cipher.setAAD(encryptionContext(field));
      const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
      return `tgs1:${iv.toString('base64url')}:${cipher.getAuthTag().toString('base64url')}:${encrypted.toString('base64url')}`;
    },
    decrypt(field: SecretField, ciphertext: string): string | null {
      const [prefix, ivValue, tagValue, bodyValue, ...rest] = String(ciphertext || '').split(':');
      if (prefix !== 'tgs1' || rest.length || !ivValue || !tagValue || !bodyValue) return null;
      const iv = decodeBase64url(ivValue);
      const tag = decodeBase64url(tagValue);
      const body = decodeBase64url(bodyValue);
      if (!iv || iv.length !== 12 || !tag || tag.length !== 16 || !body) return null;
      try {
        const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
        decipher.setAAD(encryptionContext(field));
        decipher.setAuthTag(tag);
        return Buffer.concat([decipher.update(body), decipher.final()]).toString('utf8');
      } catch {
        return null;
      }
    },
  };
}

type TonggaoSecretCipher = ReturnType<typeof createTonggaoSecretCipher>;

export function createTonggaoSecretStore(database: Queryable, cipher: TonggaoSecretCipher) {
  return {
    async initialize() {
      await database.query(`
        CREATE TABLE IF NOT EXISTS tonggao_secret_config (
          id TINYINT PRIMARY KEY,
          appid_ciphertext TEXT NOT NULL,
          appsecret_ciphertext TEXT NOT NULL,
          updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
      `);
    },
    async load(): Promise<TonggaoManagedSecrets | null> {
      const [rows] = await database.query(`
        SELECT appid_ciphertext, appsecret_ciphertext
        FROM tonggao_secret_config
        WHERE id = 1
      `);
      const row = Array.isArray(rows) ? rows[0] : null;
      if (!row) return null;
      const appId = cipher.decrypt('appId', row.appid_ciphertext);
      const appSecret = cipher.decrypt('appSecret', row.appsecret_ciphertext);
      return appId !== null && appSecret !== null ? { appId, appSecret } : null;
    },
    async save(values: TonggaoManagedSecrets) {
      await database.query(`
        REPLACE INTO tonggao_secret_config (id, appid_ciphertext, appsecret_ciphertext)
        VALUES (1, ?, ?)
      `, [cipher.encrypt('appId', values.appId), cipher.encrypt('appSecret', values.appSecret)]);
    },
    async clear() {
      await database.query('DELETE FROM tonggao_secret_config WHERE id = 1');
    },
  };
}

type TonggaoSecretUpdate =
  | { ok: true; appId: string; appSecret: string }
  | { ok: false; error: string };

export function normalizeTonggaoSecretUpdate(input: unknown): TonggaoSecretUpdate {
  const body = input && typeof input === 'object' ? input as Record<string, unknown> : {};
  const rawAppId = typeof body.appId === 'string' ? body.appId : '';
  const rawAppSecret = typeof body.appSecret === 'string' ? body.appSecret : '';
  if (/[\u0000-\u001f\u007f]/.test(rawAppId) || /[\u0000-\u001f\u007f]/.test(rawAppSecret)) {
    return { ok: false, error: '同高密钥格式无效' };
  }
  const appId = rawAppId.trim();
  const appSecret = rawAppSecret.trim();
  if (!appId || !appSecret) return { ok: false, error: 'AppId 与 AppSecret 必须同时填写' };
  if (appId.length > 256 || appSecret.length > 512) return { ok: false, error: '同高密钥格式无效' };
  return { ok: true, appId, appSecret };
}

export function tonggaoSecretFailureCode(error: unknown): string {
  const rawCode = error && typeof error === 'object' ? (error as { code?: unknown }).code : undefined;
  return typeof rawCode === 'string' && /^[A-Z][A-Z0-9_]{0,63}$/.test(rawCode)
    ? rawCode
    : 'UNKNOWN';
}
