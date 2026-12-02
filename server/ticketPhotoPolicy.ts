import { isAllowedTicketPhotoReference } from './imageReferencePolicy.js';

type TicketPhotoProof = {
  name?: unknown;
  phone?: unknown;
  idNumber?: unknown;
  verifyCode?: unknown;
};

function normalizeComparable(value: unknown): string {
  return typeof value === 'string' ? value.trim().toUpperCase() : '';
}

export function hasTicketPhotoProof(ticket: any, proof: TicketPhotoProof): boolean {
  const expectedId = normalizeComparable(ticket?.idNumber);
  const actualId = normalizeComparable(proof.idNumber);
  const expectedCode = typeof ticket?.verifyCode === 'string' ? ticket.verifyCode.trim() : '';
  const actualCode = typeof proof.verifyCode === 'string' ? proof.verifyCode.trim() : '';
  return !!expectedId && !!actualId && expectedId === actualId && !!expectedCode && expectedCode === actualCode;
}

export function canReadTicketPhotoRole(role: string | undefined): boolean {
  return role === 'super_admin' || role === 'admin' || role === 'ticket_admin' || role === 'scanner';
}

export function canReadTicketStatus(ticket: any, proof: TicketPhotoProof, hasAdminRead: boolean): boolean {
  return hasAdminRead || hasTicketPhotoProof(ticket, proof);
}

export function canReadFullTicketStatus(ticket: any, proof: TicketPhotoProof, hasAdminRead: boolean): boolean {
  if (hasAdminRead) return true;
  const expectedName = typeof ticket?.name === 'string' ? ticket.name.trim() : '';
  const actualName = typeof proof.name === 'string' ? proof.name.trim() : '';
  const expectedPhone = typeof ticket?.phone === 'string' ? ticket.phone.trim() : '';
  const actualPhone = typeof proof.phone === 'string' ? proof.phone.trim() : '';
  return !!expectedName && expectedName === actualName
    && !!expectedPhone && expectedPhone === actualPhone
    && hasTicketPhotoProof(ticket, proof);
}

export function mergeTicketPhoto(incomingPhoto: unknown, existingPhoto: unknown): string {
  const existing = typeof existingPhoto === 'string' ? existingPhoto : '';
  if (incomingPhoto === null) return '';
  if (typeof incomingPhoto !== 'string' || !incomingPhoto) return existing;
  return isAllowedTicketPhotoReference(incomingPhoto) ? incomingPhoto : existing;
}
