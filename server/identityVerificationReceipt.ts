import crypto from 'node:crypto';

const RECEIPT_VERSION = 1;
const RECEIPT_TTL_MS = 15 * 60 * 1_000;
const MAX_TOKEN_LENGTH = 4_096;

type ReceiptPayload = {
  v: number;
  e: string;
  a: string;
  s: string;
  p: 'tencent_faceid';
  iat: number;
  exp: number;
};

export type ValidIdentityVerificationReceipt = {
  valid: true;
  provider: 'tencent_faceid';
  verifiedAt: string;
  expiresAt: number;
};

export type InvalidIdentityVerificationReceipt = { valid: false };
export type IdentityVerificationReceiptMatch =
  | ValidIdentityVerificationReceipt
  | InvalidIdentityVerificationReceipt;

function usableSecret(secret: unknown): secret is string {
  return typeof secret === 'string' && Buffer.byteLength(secret) >= 32;
}

function hmacHex(secret: string, value: string): string {
  return crypto.createHmac('sha256', secret).update(value).digest('hex');
}

function signature(secret: string, encodedPayload: string): Buffer {
  return crypto.createHmac('sha256', secret).update(`verify-receipt:${encodedPayload}`).digest();
}

function safeEqual(left: Buffer, right: Buffer): boolean {
  return left.length === right.length && crypto.timingSafeEqual(left, right);
}

export function normalizeIdentityVerificationSubject(name: unknown, idNumber: unknown) {
  return {
    name: typeof name === 'string' ? name.trim().normalize('NFC') : '',
    idNumber: typeof idNumber === 'string' ? idNumber.trim().toUpperCase() : '',
  };
}

export function identityVerificationActorBindingForSession(sessionId: string, secret: string): string {
  if (!usableSecret(secret)) throw new Error('Identity verification receipt secret is not configured');
  return `exhibitor:${hmacHex(secret, `session:${sessionId}`)}`;
}

function actorDigest(secret: string, actorBinding: string): string {
  return hmacHex(secret, `actor:${actorBinding}`);
}

function subjectDigest(secret: string, eventId: string, name: string, idNumber: string): string {
  return hmacHex(secret, `subject:${eventId}\u0000${name}\u0000${idNumber}`);
}

export function issueIdentityVerificationReceipt(input: {
  secret: string;
  eventId: string;
  actorBinding: string;
  name: string;
  idNumber: string;
  provider: 'tencent_faceid';
  nowMs?: number;
}) {
  if (!usableSecret(input.secret)) throw new Error('Identity verification receipt secret is not configured');
  const eventId = String(input.eventId || '').trim();
  const actorBinding = String(input.actorBinding || '').trim();
  const subject = normalizeIdentityVerificationSubject(input.name, input.idNumber);
  if (!eventId || !actorBinding || !subject.name || !subject.idNumber) {
    throw new Error('Identity verification receipt input is incomplete');
  }
  const nowMs = Number.isFinite(input.nowMs) ? Number(input.nowMs) : Date.now();
  const expiresAt = nowMs + RECEIPT_TTL_MS;
  const payload: ReceiptPayload = {
    v: RECEIPT_VERSION,
    e: eventId,
    a: actorDigest(input.secret, actorBinding),
    s: subjectDigest(input.secret, eventId, subject.name, subject.idNumber),
    p: input.provider,
    iat: nowMs,
    exp: expiresAt,
  };
  const encodedPayload = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const encodedSignature = signature(input.secret, encodedPayload).toString('base64url');
  return { token: `${encodedPayload}.${encodedSignature}`, expiresAt };
}

export function verifyIdentityVerificationReceipt(input: {
  token: unknown;
  secret: string;
  eventId: string;
  actorBinding: string;
  name: string;
  idNumber: string;
  nowMs?: number;
}): ValidIdentityVerificationReceipt | InvalidIdentityVerificationReceipt {
  return createIdentityVerificationReceiptMatcher({
    tokens: [input.token],
    secret: input.secret,
    actorBinding: input.actorBinding,
    nowMs: input.nowMs,
  })(input.eventId, input.name, input.idNumber);
}

function readIndexedReceipt(input: {
  token: string;
  secret: string;
  actorBinding: string;
  nowMs: number;
}): { eventId: string; subject: string; match: ValidIdentityVerificationReceipt } | null {
  try {
    const parts = input.token.split('.');
    if (parts.length !== 2 || !parts[0] || !parts[1]) return null;
    const actualSignature = Buffer.from(parts[1], 'base64url');
    if (!safeEqual(signature(input.secret, parts[0]), actualSignature)) return null;
    const payload = JSON.parse(Buffer.from(parts[0], 'base64url').toString('utf8')) as Partial<ReceiptPayload>;
    if (
      payload.v !== RECEIPT_VERSION
      || payload.p !== 'tencent_faceid'
      || typeof payload.e !== 'string'
      || !payload.e
      || payload.e.length > 120
      || typeof payload.s !== 'string'
      || !/^[a-f0-9]{64}$/.test(payload.s)
      || payload.a !== actorDigest(input.secret, input.actorBinding)
      || !Number.isFinite(payload.iat)
      || !Number.isFinite(payload.exp)
      || Number(payload.iat) > input.nowMs + 30_000
      || Number(payload.exp) <= input.nowMs
      || Number(payload.exp) - Number(payload.iat) !== RECEIPT_TTL_MS
    ) return null;
    return {
      eventId: payload.e,
      subject: payload.s,
      match: {
        valid: true,
        provider: payload.p,
        verifiedAt: new Date(Number(payload.iat)).toISOString(),
        expiresAt: Number(payload.exp),
      },
    };
  } catch {
    return null;
  }
}

export function createIdentityVerificationReceiptMatcher(input: {
  tokens: unknown;
  secret: string;
  actorBinding: string;
  nowMs?: number;
}) {
  const invalid = (): InvalidIdentityVerificationReceipt => ({ valid: false });
  const actorBinding = String(input.actorBinding || '').trim();
  if (!usableSecret(input.secret) || !actorBinding) return invalid;
  const nowMs = Number.isFinite(input.nowMs) ? Number(input.nowMs) : Date.now();
  const index = new Map<string, ValidIdentityVerificationReceipt>();
  const tokens = (Array.isArray(input.tokens) ? input.tokens : [])
    .filter((token): token is string => typeof token === 'string' && token.length > 0 && token.length <= MAX_TOKEN_LENGTH)
    .slice(0, 1_100);
  for (const token of tokens) {
    const receipt = readIndexedReceipt({
      token,
      secret: input.secret,
      actorBinding,
      nowMs,
    });
    if (!receipt) continue;
    const key = `${receipt.eventId}\u0000${receipt.subject}`;
    const previous = index.get(key);
    if (!previous || receipt.match.expiresAt > previous.expiresAt) index.set(key, receipt.match);
  }
  return (eventIdValue: unknown, name: unknown, idNumber: unknown): IdentityVerificationReceiptMatch => {
    const eventId = String(eventIdValue || '').trim();
    const subject = normalizeIdentityVerificationSubject(name, idNumber);
    if (!eventId || !subject.name || !subject.idNumber) return { valid: false };
    return index.get(`${eventId}\u0000${subjectDigest(input.secret, eventId, subject.name, subject.idNumber)}`)
      || { valid: false };
  };
}
