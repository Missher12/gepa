export function ticketCooldownEndsAt(ticket: any, records: unknown, reentryCooldownMinutes: unknown): string | null {
  if (ticket?.entryMode !== 'multiple' || !Array.isArray(records)) return null;
  const lastSuccess = records.find((record: any) => record?.ticketId === ticket.id && record?.status === 'success');
  const scannedAt = typeof lastSuccess?.time === 'string' ? Date.parse(lastSuccess.time) : Number.NaN;
  if (!Number.isFinite(scannedAt)) return null;
  const minutes = Math.max(Number(reentryCooldownMinutes) || 0, 0);
  return new Date(scannedAt + minutes * 60 * 1000).toISOString();
}
