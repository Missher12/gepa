type TicketWithVerificationCode = {
  id?: unknown;
  verifyCode?: unknown;
};

export function ensureTicketVerifyCode(
  incoming: TicketWithVerificationCode,
  existing: TicketWithVerificationCode | undefined,
  createCode: (ticketId: string) => string,
): void {
  if (typeof incoming.id !== 'string' || !incoming.id) return;
  if (typeof incoming.verifyCode === 'string' && incoming.verifyCode) return;
  if (typeof existing?.verifyCode === 'string' && existing.verifyCode) {
    incoming.verifyCode = existing.verifyCode;
    return;
  }
  incoming.verifyCode = createCode(incoming.id);
}
