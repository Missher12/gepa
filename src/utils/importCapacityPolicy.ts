export function planAttendeeImport<T>(records: T[], availableSlots: number) {
  const acceptedCount = Math.max(0, Math.min(records.length, Math.floor(availableSlots)));
  const accepted = records.slice(0, acceptedCount);
  const overflow = records.slice(acceptedCount);
  return {
    accepted,
    overflow,
    requiresConfirmation: overflow.length > 0,
  };
}
