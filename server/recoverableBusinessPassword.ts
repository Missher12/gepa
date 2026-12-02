import crypto from 'node:crypto';

function decodeBase64url(value: string): Buffer | null {
  if (!/^[A-Za-z0-9_-]+$/.test(value)) return null;
  const decoded = Buffer.from(value, 'base64url');
  return decoded.toString('base64url') === value ? decoded : null;
}

export function createRecoverableBusinessPasswordCipher(base64urlKey: string) {
  const key = decodeBase64url(base64urlKey);
  if (!key) {
    throw new Error('BUSINESS_PASSWORD_ENCRYPTION_KEY must be valid base64url');
  }
  if (key.length !== 32) {
    throw new Error('BUSINESS_PASSWORD_ENCRYPTION_KEY must decode to 32 bytes');
  }

  return {
    encrypt(plaintext: string) {
      const iv = crypto.randomBytes(12);
      const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
      const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
      return `bp1:${iv.toString('base64url')}:${cipher.getAuthTag().toString('base64url')}:${encrypted.toString('base64url')}`;
    },
    decrypt(ciphertext: string) {
      const [prefix, ivValue, tagValue, bodyValue, ...rest] = ciphertext.split(':');
      if (prefix !== 'bp1' || rest.length > 0 || !ivValue || !tagValue || !bodyValue) return null;
      const iv = decodeBase64url(ivValue);
      const authTag = decodeBase64url(tagValue);
      const body = decodeBase64url(bodyValue);
      if (!iv || iv.length !== 12 || !authTag || authTag.length !== 16 || !body) return null;

      try {
        const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
        decipher.setAuthTag(authTag);
        return Buffer.concat([
          decipher.update(body),
          decipher.final(),
        ]).toString('utf8');
      } catch {
        return null;
      }
    },
  };
}
