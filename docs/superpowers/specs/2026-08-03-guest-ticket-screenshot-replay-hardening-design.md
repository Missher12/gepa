# Guest Ticket Screenshot Replay Hardening Design

**Date:** 2026-08-03

## Goal

Reduce the usefulness of copied or forwarded guest-ticket screenshots while preserving the existing browser-based ticket lookup and scanner workflow.

## Platform boundary

A browser cannot reliably observe every operating-system screenshot. Page Visibility reports only whether a document becomes visible or hidden, and common mobile screenshot gestures may leave the page visible. The product must therefore avoid claiming guaranteed screenshot prevention.

The browser layer will continue to black out the credential on detectable capture-adjacent events. The security boundary is the server: a copied QR token expires quickly and is rejected by the check-in endpoint.

## Selected approach

1. Keep the existing `blur`, `pagehide`, `visibilitychange`, and common desktop screenshot-shortcut listeners.
2. Immediately remove the QR token and show the existing full-screen black lock when one of those events fires.
3. Add a recovery button that fetches a newly signed QR token before returning to the credential card. It does not reuse the hidden token or force the holder to re-enter identity data while the existing guest access session is valid.
4. Reduce the production QR refresh interval from 30 seconds to 10 seconds.
5. Accept the previous server time slot only during a two-second boundary grace period. A screenshot is therefore usable for no more than approximately 12 seconds, instead of the current approximately 30 to 60 seconds.
6. Schedule browser refreshes from the server-provided `expiresAt` boundary and refresh 1.5 seconds early. This avoids invalid gaps caused by a fixed client interval that is not aligned with server time slots.
7. Enable the existing full-card ticket watermark in production and add a live time component. The QR remains unobscured for scanner reliability.

## Components

### Server QR policy

`server/ticketQrPolicy.ts` remains the single authority for QR token creation and validation. Tokens remain HMAC-bound to the ticket ID and time slot. Validation checks the current slot, plus the previous slot only while the current slot is no more than two seconds old. Static QR behavior remains unchanged when automatic refresh is explicitly disabled.

### Guest ticket presentation

`src/pages/GuestPortal.tsx` stores the server expiration timestamp for the active QR. A timeout refreshes the token shortly before expiration. When the screenshot shield activates, the token and expiration timestamp are cleared and refresh scheduling stops. The recovery action requests a fresh token, then removes the black overlay.

The visible watermark includes the configured system name, ticket identifier, entry date, entry mode, and a live local time. It contains no new data beyond information already present on the verified credential card.

### Production settings

The persisted Verify settings change only these fields:

- `ticketWatermark`: `true`
- `autoRefreshQrCode`: remains `true`
- `qrCodeRefreshInterval`: `10`

No account, ticket, attendee, event, photo, or verification record is modified.

## Error handling

- If QR refresh fails during ordinary display, the current token is cleared and the existing network-recovery message remains visible.
- If recovery from the black shield fails, the shield stays in place and shows a retry action.
- If the guest access token is expired or revoked, the existing full re-verification flow is used.
- The scanner returns the existing `二维码已过期或验证失败` response for expired screenshots.

## Testing

- Unit tests prove current-slot acceptance, two-second previous-slot grace, rejection immediately after grace, cross-ticket rejection, and unchanged static-QR behavior.
- Presentation policy tests prove server-expiry scheduling, QR removal on shield activation, recovery through a fresh server token, and dynamic watermark time.
- Full test, TypeScript lint, and client/server production builds must pass.
- Production deployment must preserve account hashes and all business collection counts.
- Browser smoke testing verifies the guest portal, black shield rendering, recovery control, console output, and network requests.
- A production token-boundary smoke test verifies a previous-slot token is accepted within grace and rejected after grace without creating a check-in record.

## Rollback

Create a fresh source/database/image backup and retain the current healthy Docker image before deployment. Preserve a copy of the pre-change application settings. If deployment or production regression fails, restore the previous image/source and the three prior QR settings.

## Success criteria

- Normal ticket lookup and check-in payloads are unchanged.
- The guest page always refreshes before the server token boundary under normal network conditions.
- A screenshot QR cannot pass server validation more than approximately 12 seconds after its slot begins.
- Detectable capture-adjacent events show a black lock and remove the displayed QR immediately.
- The user can recover from the lock only by fetching a newly signed QR.
- Production tests, health checks, browser console, logs, account hashes, and business data invariants remain clean.

