import crypto from 'node:crypto';

export type IdentityVerificationManagedSecrets = {
  secretId: string;
  secretKey: string;
  receiptSecret: string;
};

type SecretField = keyof IdentityVerificationManagedSecrets;

type Queryable = {
  query(sql: string, params?: unknown[]): Promise<any>;
};

function decodeBase64url(value: string): Buffer | null {
  if (!/^[A-Za-z0-9_-]+$/.test(value)) return null;
  const decoded = Buffer.from(value, 'base64url');
  return decoded.toString('base64url') === value ? decoded : null;
}

function decodeCipherPart(value: string): Buffer | null {
  return decodeBase64url(value);
}

function encryptionContext(field: SecretField): Buffer {
  return Buffer.from(`fitool:identity-verification:${field}:v1`, 'utf8');
}

export function createIdentityVerificationSecretCipher(base64urlRootKey: string) {
  const rootKey = decodeBase64url(base64urlRootKey);
  if (!rootKey || rootKey.length !== 32) {
    throw new Error('Identity verification secret encryption requires a 32-byte base64url root key');
  }
  const key = Buffer.from(crypto.hkdfSync(
    'sha256',
    rootKey,
    Buffer.from('fitool-managed-secret-salt:v1', 'utf8'),
    Buffer.from('identity-verification-managed-secrets:v1', 'utf8'),
    32,
  ));

  return {
    encrypt(field: SecretField, plaintext: string): string {
      const iv = crypto.randomBytes(12);
      const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
      cipher.setAAD(encryptionContext(field));
      const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
      return `ivs1:${iv.toString('base64url')}:${cipher.getAuthTag().toString('base64url')}:${encrypted.toString('base64url')}`;
    },
    decrypt(field: SecretField, ciphertext: string): string | null {
      const [prefix, ivValue, tagValue, bodyValue, ...rest] = String(ciphertext || '').split(':');
      if (prefix !== 'ivs1' || rest.length > 0 || !ivValue || !tagValue || !bodyValue) return null;
      const iv = decodeCipherPart(ivValue);
      const tag = decodeCipherPart(tagValue);
      const body = decodeCipherPart(bodyValue);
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

type IdentityVerificationSecretCipher = ReturnType<typeof createIdentityVerificationSecretCipher>;

export function createIdentityVerificationSecretStore(
  database: Queryable,
  cipher: IdentityVerificationSecretCipher,
) {
  return {
    async initialize() {
      await database.query(`
        CREATE TABLE IF NOT EXISTS identity_verification_secret_config (
          id TINYINT PRIMARY KEY,
          secret_id_ciphertext TEXT NOT NULL,
          secret_key_ciphertext TEXT NOT NULL,
          receipt_secret_ciphertext TEXT NOT NULL,
          updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
      `);
    },
    async load(): Promise<IdentityVerificationManagedSecrets | null> {
      const [rows] = await database.query(`
        SELECT secret_id_ciphertext, secret_key_ciphertext, receipt_secret_ciphertext
        FROM identity_verification_secret_config
        WHERE id = 1
      `);
      const row = Array.isArray(rows) ? rows[0] : null;
      if (!row) return null;
      const secretId = cipher.decrypt('secretId', row.secret_id_ciphertext);
      const secretKey = cipher.decrypt('secretKey', row.secret_key_ciphertext);
      const receiptSecret = cipher.decrypt('receiptSecret', row.receipt_secret_ciphertext);
      if (secretId === null || secretKey === null || receiptSecret === null) return null;
      return { secretId, secretKey, receiptSecret };
    },
    async save(values: IdentityVerificationManagedSecrets) {
      await database.query(`
        REPLACE INTO identity_verification_secret_config
          (id, secret_id_ciphertext, secret_key_ciphertext, receipt_secret_ciphertext)
        VALUES (1, ?, ?, ?)
      `, [
        cipher.encrypt('secretId', values.secretId),
        cipher.encrypt('secretKey', values.secretKey),
        cipher.encrypt('receiptSecret', values.receiptSecret),
      ]);
    },
    async clear() {
      await database.query('DELETE FROM identity_verification_secret_config WHERE id = 1');
    },
  };
}

function cleanSecret(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

export function resolveIdentityVerificationSecrets(input: {
  managed?: Partial<IdentityVerificationManagedSecrets> | null;
  environment?: Partial<IdentityVerificationManagedSecrets> | null;
}) {
  const managedSecretId = cleanSecret(input.managed?.secretId);
  const managedSecretKey = cleanSecret(input.managed?.secretKey);
  const environmentSecretId = cleanSecret(input.environment?.secretId);
  const environmentSecretKey = cleanSecret(input.environment?.secretKey);
  const credentialsManaged = Boolean(managedSecretId && managedSecretKey);
  const secretId = credentialsManaged ? managedSecretId : environmentSecretId;
  const secretKey = credentialsManaged ? managedSecretKey : environmentSecretKey;
  const managedReceiptSecret = cleanSecret(input.managed?.receiptSecret);
  const environmentReceiptSecret = cleanSecret(input.environment?.receiptSecret);
  const receiptSecretManaged = Buffer.byteLength(managedReceiptSecret) >= 32;
  const receiptSecret = receiptSecretManaged ? managedReceiptSecret : environmentReceiptSecret;
  return {
    secretId,
    secretKey,
    receiptSecret,
    credentialsManaged,
    receiptSecretManaged,
    configured: Boolean(secretId && secretKey && Buffer.byteLength(receiptSecret) >= 32),
  };
}

type IdentityVerificationSecretUpdate =
  | {
      ok: true;
      secretId: string;
      secretKey: string;
      rotateReceiptSecret: boolean;
    }
  | { ok: false; error: string };

export function normalizeIdentityVerificationSecretUpdate(input: unknown): IdentityVerificationSecretUpdate {
  const body = input && typeof input === 'object' ? input as Record<string, unknown> : {};
  const secretId = cleanSecret(body.secretId);
  const secretKey = cleanSecret(body.secretKey);
  const rotateReceiptSecret = body.rotateReceiptSecret === true;
  const containsControlCharacters = (value: string) => /[\u0000-\u001f\u007f]/.test(value);
  if (secretId.length > 256 || secretKey.length > 512
    || containsControlCharacters(secretId) || containsControlCharacters(secretKey)) {
    return { ok: false, error: '腾讯云密钥格式无效' };
  }
  if (Boolean(secretId) !== Boolean(secretKey)) {
    return { ok: false, error: 'SecretId 与 SecretKey 必须同时填写' };
  }
  if (!secretId && !rotateReceiptSecret) {
    return { ok: false, error: '请填写完整腾讯云密钥或选择轮换回执密钥' };
  }
  return { ok: true, secretId, secretKey, rotateReceiptSecret };
}

export function generateIdentityVerificationReceiptSecret(): string {
  return crypto.randomBytes(48).toString('base64url');
}

export function identityVerificationSecretFailureCode(error: unknown): string {
  const rawCode = error && typeof error === 'object'
    ? (error as { code?: unknown }).code
    : undefined;
  return typeof rawCode === 'string' && /^[A-Z][A-Z0-9_]{0,63}$/.test(rawCode)
    ? rawCode
    : 'UNKNOWN';
}
