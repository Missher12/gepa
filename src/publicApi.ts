import type { IDType, Signee } from './store';
import type { IdentityVerificationResult, IdentityVerificationSubject } from './identityVerificationTypes';

const API_BASE = import.meta.env.VITE_API_BASE || '/api';

export class PublicApiError extends Error {
  constructor(message: string, public status: number) {
    super(message);
    this.name = 'PublicApiError';
  }
}

export function isGuestAccessRejected(error: unknown): boolean {
  return error instanceof PublicApiError && (error.status === 401 || error.status === 403);
}

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, {
    ...options,
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
      ...(options.headers || {}),
    },
  });
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new PublicApiError(body.error || `API request failed: ${res.status}`, res.status);
  }
  return res.json();
}

export async function validateExhibitorPassword(eventId: string, businessPassword?: string, exhSessionToken?: string, phone?: string, idNumber?: string) {
  return request<{
    ok: true;
    exhibitor?: { id: string; name: string; boothNumber?: string; contactName?: string; phone?: string; phoneCode?: string; idType?: string; idNumber?: string; hasSubmitted?: boolean; maxAttendees?: number };
    exhSessionToken?: string;
    signees?: { id: string; name: string; phone: string; idType?: string; idNumber?: string; role: string; status: string }[];
  }>('/public/validate-password', {
    method: 'POST',
    body: JSON.stringify({ eventId, businessPassword: businessPassword || undefined, exhSessionToken, phone, idNumber }),
  });
}

export async function submitExhibitorPortal(input: {
  eventId: string;
  exhibitorId?: string;
  name: string;
  boothNumber?: string;
  contactName?: string;
  phone?: string;
  phoneCode?: string;
  idType: IDType;
  idNumber: string;
  businessPassword?: string;
  exhSessionToken?: string;
  attendees: Partial<Signee>[];
  identityVerificationReceipts?: string[];
}) {
  return request<{ ok: true; addedCount: number; signees: Partial<Signee>[] }>('/public/exhibitor-submit', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export async function verifyExhibitorIdentities(
  eventId: string,
  exhSessionToken: string,
  subjects: IdentityVerificationSubject[],
  signal?: AbortSignal,
) {
  const response = await request<{ results: IdentityVerificationResult[] }>(
    `/public/events/${encodeURIComponent(eventId)}/exhibitor-identity-verifications`,
    {
      method: 'POST',
      cache: 'no-store',
      signal,
      body: JSON.stringify({ exhSessionToken, subjects }),
    },
  );
  return response.results;
}

export type TicketAccessProof = { ticketAccessToken: string };
type TicketIdentityProof = { name: string; phone: string; idNumber: string; verifyCode: string };

export async function submitTicketPhoto(ticketId: string, photo: string, verify?: TicketIdentityProof | TicketAccessProof) {
  return request<{ ok: true; ticketAccessToken: string; ticketAccessExpiresAt: number }>('/public/ticket-photo', {
    method: 'POST',
    body: JSON.stringify({ ticketId, photo, ...(verify || {}) }),
  });
}

export async function lookupTicket(input: { eventId: string; name: string; phone: string; phoneCode?: string; idType: IDType; idNumber: string }) {
  return request<{
    ok: true;
    ticketAccessToken: string;
    ticketAccessExpiresAt: number;
    ticket: { id: string; ticketNumber?: string; eventId: string; name: string; phone: string; idType?: string; idNumber: string; entryMode: string; entryDate: string; entryDateEnd?: string; status: string; addedAt: string; hasPhoto?: boolean; verifyCode?: string };
  }>('/public/lookup-ticket', { method: 'POST', body: JSON.stringify(input) });
}

export async function checkTicketStatus(ticketId: string, proof: { idNumber: string; verifyCode: string } | TicketAccessProof) {
  return request<{ status: string; lastScannedAt: string | null; cooldownEndsAt?: string | null; holder?: { name: string; phone: string; idType: IDType; idNumber: string } }>('/public/ticket-status', {
    method: 'POST',
    body: JSON.stringify({ ticketId, ...proof }),
  });
}

export async function fetchTicketQr(input: { ticketId: string; name: string; phone: string; idNumber: string; verifyCode: string } | { ticketId: string; ticketAccessToken: string }) {
  return request<{ token: string; expiresAt: number | null; refreshAfterMs: number | null; verifyCode?: string }>('/public/ticket-qr', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}
