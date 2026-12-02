const SENSITIVE_TICKET_FIELDS = [
  'name',
  'phone',
  'phoneCode',
  'idType',
  'idNumber',
  'eventId',
  'verifyCode',
  'photo',
  'entryMode',
  'entryDate',
  'entryDateEnd',
] as const;

const MAX_TICKET_ACCESS_VERSION = 2_147_483_647;

export function normalizeTicketAccessVersion(value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0 || value > MAX_TICKET_ACCESS_VERSION) return 1;
  return Math.floor(value) || 1;
}

export function mergeTicketAccessVersion(incoming: any, existing: any): number {
  const existingVersion = normalizeTicketAccessVersion(existing?.accessVersion);
  if (SENSITIVE_TICKET_FIELDS.some((field) => Object.hasOwn(incoming ?? {}, field) && incoming[field] !== existing?.[field])) {
    return existingVersion >= MAX_TICKET_ACCESS_VERSION ? 1 : existingVersion + 1;
  }
  return existingVersion;
}
