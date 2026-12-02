import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';

export const BUSINESS_PASSWORD_MASK = '(已设置，不可查看，请重置)';
export const BUSINESS_PASSWORD_BCRYPT_COST = 10;

export type LegacyBusinessPasswordDecryptor = (
  ciphertext: string,
) => string | null | Promise<string | null>;

export interface BusinessPasswordVerificationInput {
  submittedPassword: string;
  storedPassword?: unknown;
  decryptLegacy?: LegacyBusinessPasswordDecryptor;
  decryptStored?: LegacyBusinessPasswordDecryptor;
}

export function isBcryptHash(value: unknown): value is string {
  return typeof value === 'string'
    && /^\$2[aby]\$\d{2}\$[./A-Za-z0-9]{53}$/.test(value);
}

export function isAesEncrypted(value: unknown): value is string {
  return typeof value === 'string' && value.startsWith('aes:');
}

export function isRecoverableBusinessPassword(value: unknown): value is string {
  return typeof value === 'string' && value.startsWith('bp1:');
}

function constantTimeEquals(left: string, right: string): boolean {
  const leftBuffer = Buffer.from(left);
  const rightBuffer = Buffer.from(right);
  const paddedLength = Math.max(leftBuffer.length, rightBuffer.length);
  const paddedLeft = Buffer.alloc(paddedLength);
  const paddedRight = Buffer.alloc(paddedLength);
  leftBuffer.copy(paddedLeft);
  rightBuffer.copy(paddedRight);
  const equal = crypto.timingSafeEqual(paddedLeft, paddedRight);
  return equal && leftBuffer.length === rightBuffer.length;
}

export function isBusinessPasswordMask(value: unknown): value is string {
  return value === BUSINESS_PASSWORD_MASK;
}

export function redactBusinessPassword(value: unknown): unknown {
  if (typeof value !== 'string' || value.length === 0) return value;
  return BUSINESS_PASSWORD_MASK;
}

export async function verifyBusinessPassword(
  input: BusinessPasswordVerificationInput,
): Promise<boolean>;
export async function verifyBusinessPassword(
  submittedPassword: string,
  storedPassword: unknown,
  decryptLegacy?: LegacyBusinessPasswordDecryptor,
): Promise<boolean>;
export async function verifyBusinessPassword(
  inputOrSubmittedPassword: BusinessPasswordVerificationInput | string,
  storedPassword?: unknown,
  decryptLegacy?: LegacyBusinessPasswordDecryptor,
): Promise<boolean> {
  const input = typeof inputOrSubmittedPassword === 'string'
    ? {
      submittedPassword: inputOrSubmittedPassword,
      storedPassword,
      decryptLegacy,
    }
    : inputOrSubmittedPassword;
  const { submittedPassword } = input;
  if (typeof submittedPassword !== 'string' || typeof input.storedPassword !== 'string' || !input.storedPassword) {
    return false;
  }
  if (isBusinessPasswordMask(input.storedPassword)) return false;

  if (isBcryptHash(input.storedPassword)) {
    try {
      return await bcrypt.compare(submittedPassword, input.storedPassword);
    } catch {
      return false;
    }
  }

  if (isAesEncrypted(input.storedPassword) || isRecoverableBusinessPassword(input.storedPassword)) {
    const decryptStored = input.decryptStored ?? input.decryptLegacy;
    if (!decryptStored) return false;
    try {
      const decrypted = await decryptStored(input.storedPassword);
      return typeof decrypted === 'string' && constantTimeEquals(decrypted, submittedPassword);
    } catch {
      return false;
    }
  }

  return constantTimeEquals(input.storedPassword, submittedPassword);
}

export function hashBusinessPassword(plaintext: string): Promise<string> {
  return bcrypt.hash(plaintext, BUSINESS_PASSWORD_BCRYPT_COST);
}

export async function normalizeIncomingBusinessPassword(
  incoming: unknown,
  existing?: unknown,
  encrypt?: (plaintext: string) => string | Promise<string>,
): Promise<string | undefined> {
  const preservedExisting = typeof existing === 'string' && existing && !isBusinessPasswordMask(existing)
    ? existing
    : undefined;
  if (typeof incoming !== 'string') {
    return preservedExisting;
  }

  const trimmed = incoming.trim();
  if (!trimmed || isBusinessPasswordMask(trimmed)) {
    return preservedExisting;
  }

  if (!encrypt) throw new Error('Business password encryption is not configured');
  return encrypt(incoming);
}

export async function migrateBusinessPassword(
  input: BusinessPasswordVerificationInput,
): Promise<string | undefined> {
  if (typeof input.storedPassword !== 'string'
    || isBcryptHash(input.storedPassword)
    || isBusinessPasswordMask(input.storedPassword)
    || isRecoverableBusinessPassword(input.storedPassword)) {
    return undefined;
  }
  if (!(await verifyBusinessPassword(input))) return undefined;
  return hashBusinessPassword(input.submittedPassword);
}
