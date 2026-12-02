import crypto from 'crypto';

const QR_BOUNDARY_GRACE_MS = 2_000;
const QR_REFRESH_BOUNDARY_MARGIN_MS = 150;
const QR_REFRESH_MINIMUM_DELAY_MS = 250;

function slotFor(timestamp: number, refreshSeconds: number, autoRefresh = true): number {
  return autoRefresh ? Math.floor(timestamp / Math.max(refreshSeconds, 5) / 1000) : 0;
}

function tokenForSlot(secret: string, ticketId: string, slot: number): string {
  return crypto.createHmac('sha256', secret).update(`ticket-qr:${ticketId}:${slot}`).digest('base64url');
}

export function ticketQrAutoRefreshEnabled(settings: unknown): boolean {
  return !settings || typeof settings !== 'object' || (settings as { autoRefreshQrCode?: unknown }).autoRefreshQrCode !== false;
}

export function ticketQrRefreshTiming(now: number, refreshSeconds: number, autoRefresh = true): { expiresAt: number | null; refreshAfterMs: number | null } {
  if (!autoRefresh) return { expiresAt: null, refreshAfterMs: null };
  const intervalMs = Math.max(refreshSeconds, 5) * 1_000;
  const expiresAt = (Math.floor(now / intervalMs) + 1) * intervalMs;
  return {
    expiresAt,
    refreshAfterMs: Math.max(expiresAt - now + QR_REFRESH_BOUNDARY_MARGIN_MS, QR_REFRESH_MINIMUM_DELAY_MS),
  };
}

export function createTicketQrToken(secret: string, ticketId: string, timestamp: number, refreshSeconds: number, autoRefresh = true): string {
  return tokenForSlot(secret, ticketId, slotFor(timestamp, refreshSeconds, autoRefresh));
}

export function isCurrentTicketQrToken(secret: string, ticketId: string, token: unknown, now: number, refreshSeconds: number, autoRefresh = true): boolean {
  if (typeof token !== 'string' || !token) return false;
  const current = slotFor(now, refreshSeconds, autoRefresh);
  const intervalMs = Math.max(refreshSeconds, 5) * 1_000;
  const slots = autoRefresh && now % intervalMs <= QR_BOUNDARY_GRACE_MS
    ? [current, current - 1]
    : [current];
  for (const slot of slots) {
    const expected = tokenForSlot(secret, ticketId, slot);
    const actualBuffer = Buffer.from(token);
    const expectedBuffer = Buffer.from(expected);
    if (actualBuffer.length === expectedBuffer.length && crypto.timingSafeEqual(actualBuffer, expectedBuffer)) return true;
  }
  return false;
}
