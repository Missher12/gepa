const MAX_RECEIPTS = 1_100;
const MAX_TOKEN_LENGTH = 4_096;
const receipts = new Map<string, number>();

function prune(nowMs: number) {
  for (const [token, expiresAt] of receipts) {
    if (!Number.isFinite(expiresAt) || expiresAt <= nowMs) receipts.delete(token);
  }
  while (receipts.size > MAX_RECEIPTS) {
    const oldest = receipts.keys().next().value;
    if (typeof oldest !== 'string') break;
    receipts.delete(oldest);
  }
}

export function registerIdentityVerificationReceipt(
  token: unknown,
  expiresAt: unknown,
  nowMs = Date.now(),
) {
  prune(nowMs);
  if (
    typeof token !== 'string'
    || !token
    || token.length > MAX_TOKEN_LENGTH
    || !Number.isFinite(expiresAt)
    || Number(expiresAt) <= nowMs
  ) return false;
  receipts.set(token, Number(expiresAt));
  prune(nowMs);
  return true;
}

export function identityVerificationReceiptsForSave(nowMs = Date.now()): string[] {
  prune(nowMs);
  return [...receipts.keys()];
}

export function clearIdentityVerificationReceipts() {
  receipts.clear();
}
