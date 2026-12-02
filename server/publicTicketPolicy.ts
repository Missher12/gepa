import { randomBytes as cryptoRandomBytes } from 'node:crypto';
import { normalizeIdentity } from './identityPolicy.js';

export const MAX_TICKETS = 10_000;

const TICKET_NUMBER_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const MAX_TICKET_NUMBER_ATTEMPTS = 8;

export class GuestTicketCreationError extends Error {
  constructor(public status: 409 | 503, message: string) {
    super(message);
    this.name = 'GuestTicketCreationError';
  }
}

export function canCreateGuestTicket(settings: unknown): boolean {
  return !!(settings && typeof settings === 'object' && (settings as any).allowSelfRegistration === true);
}

function ticketIdentityKey(ticket: any): string | null {
  if (typeof ticket?.identityKey === 'string') return ticket.identityKey;
  return normalizeIdentity(ticket?.idType, ticket?.idNumber)?.key || null;
}

export function assertGuestTicketCanBeCreated(
  tickets: any[], eventId: string, identityKey: string,
): void {
  if (tickets.length >= MAX_TICKETS) {
    throw new GuestTicketCreationError(409, '赠票容量已达上限，请联系主办方');
  }

  const normalizedIdentityKey = identityKey.trim().toUpperCase();
  const duplicate = tickets.some((ticket) =>
    ticket?.eventId === eventId && ticketIdentityKey(ticket)?.toUpperCase() === normalizedIdentityKey,
  );
  if (duplicate) {
    throw new GuestTicketCreationError(409, '您已领取过该活动的赠票，请使用赠票查询');
  }
}

export function createUniqueTicketNumber(
  prefix: unknown,
  existingNumbers: Iterable<unknown>,
  randomBytes: (size: number) => Buffer = cryptoRandomBytes,
): string {
  const trimmedPrefix = typeof prefix === 'string' ? prefix.trim().slice(0, 8) : '';
  const safePrefix = trimmedPrefix || 'Z';
  const existing = new Set(Array.from(existingNumbers, (number) => String(number).toUpperCase()));

  for (let attempt = 0; attempt < MAX_TICKET_NUMBER_ATTEMPTS; attempt += 1) {
    const bytes = randomBytes(6);
    let suffix = '';
    for (let index = 0; index < 6; index += 1) {
      suffix += TICKET_NUMBER_ALPHABET[bytes[index] % TICKET_NUMBER_ALPHABET.length];
    }
    const ticketNumber = `${safePrefix}${suffix}`;
    if (!existing.has(ticketNumber.toUpperCase())) return ticketNumber;
  }

  throw new GuestTicketCreationError(503, '暂时无法生成唯一票号，请稍后重试');
}
