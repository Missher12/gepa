import crypto from 'node:crypto';
import { normalizeTicketAccessVersion } from './ticketAccessVersionPolicy.js';

const DEFAULT_GUEST_TICKET_SESSION_MINUTES = 60;
const MIN_GUEST_TICKET_SESSION_MINUTES = 5;
const MAX_GUEST_TICKET_SESSION_MINUTES = 1440;
const PURPOSE = 'guest-ticket-session';

export type GuestTicketAccessClaims = {
  ticketId: string;
  eventId: string;
  expiresAt: number;
  accessVersion: number;
};

type GuestTicketAccessTokenClaims = Omit<GuestTicketAccessClaims, 'accessVersion'> & { accessVersion?: unknown };
type SignedGuestTicketAccessClaims = GuestTicketAccessClaims & { purpose: typeof PURPOSE };

export function guestTicketSessionMinutes(value: unknown): number {
  const parsed = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(parsed)) return DEFAULT_GUEST_TICKET_SESSION_MINUTES;
  return Math.min(MAX_GUEST_TICKET_SESSION_MINUTES, Math.max(MIN_GUEST_TICKET_SESSION_MINUTES, Math.floor(parsed)));
}

function signature(secret: string, payload: string) {
  return crypto.createHmac('sha256', secret).update(payload).digest('base64url');
}

export function createGuestTicketAccessToken(secret: string, claims: GuestTicketAccessTokenClaims): string {
  const payload = Buffer.from(JSON.stringify({
    purpose: PURPOSE,
    ...claims,
    accessVersion: normalizeTicketAccessVersion(claims.accessVersion),
  } satisfies SignedGuestTicketAccessClaims)).toString('base64url');
  return `${payload}.${signature(secret, payload)}`;
}

export function verifyGuestTicketAccessToken(secret: string, token: unknown, now = Date.now()): GuestTicketAccessClaims | null {
  if (typeof token !== 'string') return null;
  const [payload, receivedSignature, ...extra] = token.split('.');
  if (!payload || !receivedSignature || extra.length > 0) return null;
  const expectedSignature = signature(secret, payload);
  const received = Buffer.from(receivedSignature, 'utf8');
  const expected = Buffer.from(expectedSignature, 'utf8');
  if (received.length !== expected.length || !crypto.timingSafeEqual(received, expected)) return null;

  try {
    const claims = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as Partial<SignedGuestTicketAccessClaims>;
    if (claims.purpose !== PURPOSE || typeof claims.ticketId !== 'string' || !claims.ticketId
      || typeof claims.eventId !== 'string' || !claims.eventId || typeof claims.expiresAt !== 'number'
      || !Number.isFinite(claims.expiresAt) || claims.expiresAt <= now) return null;
    return {
      ticketId: claims.ticketId,
      eventId: claims.eventId,
      expiresAt: claims.expiresAt,
      accessVersion: normalizeTicketAccessVersion(claims.accessVersion),
    };
  } catch {
    return null;
  }
}
