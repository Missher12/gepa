# Ticket QR Timing and Watermark Polish Design

**Date:** 2026-08-03

## Goal

Make the guest ticket visibly rotate on the configured ten-second cadence, recover automatically from transient refresh failures, and replace the dense live-time watermark with a quieter anti-forwarding treatment. Ticket lookup, check-in payloads, scanner validation, entry modes, screenshot shielding, and the two-second server boundary grace must remain unchanged.

## Root cause

The browser currently requests the next QR token 1.5 seconds before the server slot ends. The server still returns the token and expiry for the current slot. Because the returned `expiresAt` is identical to the value already held in React state, the scheduling effect does not run again and automatic rotation can stop. Scheduling from the absolute server timestamp also depends on the guest device clock being accurate.

## Selected approach

1. Keep `expiresAt` as scanner-semantic metadata, and add `refreshAfterMs` to the ticket QR response.
2. Compute `refreshAfterMs` from server time so the browser never depends on local/server clock alignment. Schedule the request just after the slot boundary, with a small safety margin.
3. Store a browser-local `qrRefreshAt` deadline derived from the relative delay. Every successful response produces a new local deadline even if an edge response happens to contain the same expiry.
4. Show a live countdown next to the QR so guests can see the ten-second behavior. The first partial slot may display fewer than ten seconds; subsequent slots display the complete cadence.
5. On transient network failure, remove the stale QR and retry after two seconds. Authentication rejection continues to invalidate the guest session and require re-verification.
6. Keep the existing HMAC slot token, two-second previous-slot grace, black screenshot shield, and fresh-token recovery flow unchanged.
7. Replace thirty bold watermark rows with six low-opacity marks in a staggered two-column layout. Split identity and live-time text into two light-weight lines, leaving the QR above the watermark layer.

## Server timing contract

`server/ticketQrPolicy.ts` will expose one timing helper. For automatic rotation it returns the next slot boundary and a relative refresh delay based on the same minimum-five-second interval used by token generation. The delay includes a 150 ms post-boundary margin and is never below 250 ms. When rotation is disabled, both values are `null`.

The scanner contract remains authoritative: the current token is accepted, and the immediately previous token is accepted only within the existing two-second boundary grace.

## Client state and recovery

`src/pages/GuestPortal.tsx` keeps `qrExpiresAt` for response state and adds `qrRefreshAt` for scheduling. Successful responses convert `refreshAfterMs` into a local deadline. A one-shot timeout requests the next token at that deadline. A small presentation timer updates only the visible countdown; it does not make network requests.

All access invalidation, screenshot lock, and exit paths clear both timing values. A non-authentication refresh failure clears the QR and supplies a two-second retry deadline. The black shield is removed only after a fresh token is successfully fetched.

## Watermark presentation

The watermark continues to contain only data already visible on the verified ticket: system name, ticket identifier, entry date, entry mode, and live local time. Six compact marks use lower opacity, medium weight, two columns, and restrained diagonal rotation. The credential card clips the layer and the QR remains at the higher `z-30` stacking level.

## Testing and deployment

- Unit tests cover server relative timing, disabled rotation, current/previous token behavior, and unchanged boundary grace.
- Presentation policy tests cover `refreshAfterMs`, local scheduling, countdown copy, transient retry, timing resets, and the sparse watermark structure.
- Full tests, lint, client build, and server build must pass locally and again through the production deployment path.
- Deployment must start with a rollback backup and current-image tag, sync only planned files, preserve database collection counts and account digests, and leave the SSH ControlMaster open.
- Production verification checks health, container hardening, response contract, built bundle markers, browser rendering, recent logs, and data invariants.

## Success criteria

- A healthy connection continuously rotates the QR at the configured ten-second cadence.
- The visible countdown reflects the server-directed refresh deadline.
- Client clock skew cannot stop or materially delay rotation.
- A transient refresh failure retries automatically without showing an expired token.
- Scanner acceptance and the two-second grace remain unchanged.
- The watermark is visibly lighter and less repetitive while retaining live-time deterrence.
- Existing guest, administrator, event, ticket, and check-in behavior remains intact.

