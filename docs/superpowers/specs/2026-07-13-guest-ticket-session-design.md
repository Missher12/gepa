# Guest Ticket Session Cache Design

## Goal

After a guest has completed ticket lookup and reached the QR page, refreshing or reopening the same browser should restore that ticket page without requiring the identity form again. The default cache lifetime is one hour and administrators can configure it.

## Security Model

The browser must not persist the guest's name, phone number, identity number, verify code, photo data, or QR payload. It stores only a server-signed, ticket-scoped, expiring access token and minimal non-sensitive display state. The QR token is never stored and is always reissued by the server after restoration.

The access token is bound to one ticket and event, has a server-controlled expiry, and is rejected if malformed, expired, or used with another ticket. Selecting Exit or an invalid/expired response removes the cached session immediately.

## Server Changes

Add `guestTicketSessionMinutes` to persisted settings, defaulting to `60` and clamped server-side to `5..1440` minutes. Expose only this non-sensitive setting in the public settings response.

After a successful `/api/public/lookup-ticket`, return a signed guest ticket access token and its expiry. The following guest routes accept that token as an alternative to raw identity proof, while retaining the existing raw-proof path for compatibility:

- `/api/public/ticket-qr`
- `/api/public/ticket-status`
- `/api/public/ticket-photo`
- `/api/images/tickets/:ticketId/photo`

Each route checks that the token is current, ticket-scoped, and event-scoped before accessing ticket state or photo data.

## Client Changes

Create an isolated guest ticket session helper that validates, reads, writes, and clears one local browser cache record. On successful lookup, the portal stores the signed token, expiry, ticket id, event id, and non-sensitive ticket presentation fields. On startup, it restores only a nonexpired session for the current event, then fetches a fresh QR token, current ticket status, and the protected selfie photo using the signed token.

The portal keeps the existing dynamic QR refresh and multiple-entry cooldown behavior. It does not persist the dynamically generated QR token, blob photo URL, selfie image data, or identity form values. Uploading a missing selfie uses the access token; the image is then refetched from the protected image endpoint. The existing Exit action clears the cache and in-memory photo URL.

## Settings UI

Add a numeric control in Business and Event Features labelled `赠票二维码页缓存时长 (分钟)`. The control defaults to `60`, accepts `5..1440`, and follows the existing explicit settings save flow. Its supporting text makes clear that it controls the post-verification browser cache and that Exit clears it immediately.

## Tests

Add focused tests for:

- settings normalization and server bounds;
- signed token creation, expiry, ticket/event binding, and rejection of tampering;
- public ticket endpoints accepting a valid cache token but rejecting wrong or expired tokens;
- client cache parsing, expiry removal, event isolation, and no PII/QR/photo persistence;
- source-level coverage that the Guest Portal restores its session, refetches the photo, and clears the cache on exit.

Run the focused tests first, then the full test suite, type check, production build, and live health probes after deployment.
