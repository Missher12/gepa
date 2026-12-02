const STORAGE_PREFIX = 'fitool:guest-ticket-session:';

export type GuestTicketSession = {
  ticketId: string;
  eventId: string;
  accessToken: string;
  expiresAt: number;
  ticketNumber?: string;
  entryMode: 'single' | 'multiple';
  entryDate: string;
  entryDateEnd?: string;
};

function storageKey(eventId: string) {
  return `${STORAGE_PREFIX}${eventId}`;
}

function safeStorage(): Storage | null {
  try {
    return globalThis.localStorage || null;
  } catch {
    return null;
  }
}

function normalizeSession(value: unknown): GuestTicketSession | null {
  if (!value || typeof value !== 'object') return null;
  const session = value as Partial<GuestTicketSession>;
  if (typeof session.ticketId !== 'string' || !session.ticketId
    || typeof session.eventId !== 'string' || !session.eventId
    || typeof session.accessToken !== 'string' || !session.accessToken
    || typeof session.expiresAt !== 'number' || !Number.isFinite(session.expiresAt)
    || (session.entryMode !== 'single' && session.entryMode !== 'multiple')
    || typeof session.entryDate !== 'string') return null;
  if (session.ticketNumber !== undefined && typeof session.ticketNumber !== 'string') return null;
  if (session.entryDateEnd !== undefined && typeof session.entryDateEnd !== 'string') return null;
  return {
    ticketId: session.ticketId,
    eventId: session.eventId,
    accessToken: session.accessToken,
    expiresAt: session.expiresAt,
    ...(session.ticketNumber ? { ticketNumber: session.ticketNumber } : {}),
    entryMode: session.entryMode,
    entryDate: session.entryDate,
    ...(session.entryDateEnd ? { entryDateEnd: session.entryDateEnd } : {}),
  };
}

export function storeGuestTicketSession(session: GuestTicketSession) {
  const normalized = normalizeSession(session);
  if (!normalized) return;
  try {
    safeStorage()?.setItem(storageKey(normalized.eventId), JSON.stringify(normalized));
  } catch {}
}

export function clearGuestTicketSession(eventId: string) {
  try {
    safeStorage()?.removeItem(storageKey(eventId));
  } catch {}
}

export function readGuestTicketSession(eventId: string, now = Date.now()): GuestTicketSession | null {
  const storage = safeStorage();
  if (!storage) return null;
  const key = storageKey(eventId);
  try {
    const raw = storage.getItem(key);
    if (!raw) return null;
    const session = normalizeSession(JSON.parse(raw));
    if (!session || session.eventId !== eventId || session.expiresAt <= now) {
      storage.removeItem(key);
      return null;
    }
    return session;
  } catch {
    try { storage.removeItem(key); } catch {}
    return null;
  }
}
