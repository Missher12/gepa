# Verify Authentication and State Hardening Design

## Goal

Close confirmed privacy and session-security gaps while preventing an authenticated administrator's local edits from being overwritten by background synchronization.

## Scope

- Public ticket-status polling requires the same holder proof already used for ticket-photo access: ticket ID, identity number, and ticket verification code. Authenticated ticket administrators and scanners retain their existing access.
- Password changes invalidate every pre-change signed session for that user, including the current browser session after its successful password update.
- The admin client never applies a fetched remote state while it has a pending or newer local mutation. A save confirms only the deletions that were included in that save request.
- Logout clears in-memory state, timers, SSE, browser cache, and synchronizes the logout event to sibling tabs.
- All persisted avatar, ticket-photo, and attendee-photo references are checked by one server policy. Permitted values are empty values, safe local `/api/images/<safe-raster-file>` paths, bounded safe raster data URLs, and HTTPS URLs. Browser `blob:`, HTTP, relative paths, script URLs, SVG data URLs, and malformed values are rejected.

## Compatibility Decisions

- The guest portal already retains the holder's identity number and verification code in session state after a successful lookup, so its status poll will send those values without introducing a new screen or endpoint.
- Existing stored users without `sessionVersion` are treated as version `0`. Their current tokens remain valid until the next password change, when the stored version increments.
- Existing externally hosted HTTPS images remain supported for compatibility. They are deliberately not fetched server-side, so this does not add SSRF exposure.
- A stale same-record admin write is not silently made authoritative. The client protects its own pending work; server merge behavior continues preserving records added only on the server.

## Data Flow

1. The guest portal receives a ticket through the existing holder-verified lookup. Polling then submits `ticketId`, `idNumber`, and `verifyCode`. The server accepts that proof or an authenticated read role before returning status or scan time.
2. Token creation embeds `sv`. Authentication resolves the current stored user and rejects a token when its `sv` differs from the stored `sessionVersion`. Password update paths increment `sessionVersion` in the same transaction that stores the new password.
3. Every local mutation increments a client generation. Every remote fetch captures that generation; its payload is applied only if the generation is unchanged and the client is neither saving nor dirty. A save uses a deletion snapshot and removes only that exact snapshot after acknowledgement.
4. Logout sends a broadcast message plus a storage fallback, closes resources, removes cached data, empties shared arrays, and navigates every tab to the configured login route.

## Error Handling and Tests

- Holder-less ticket status calls return `403`; valid proof and eligible role remain permitted.
- A token from before a password change fails the session-version matcher; an updated password creates a higher version.
- State-sync policy tests prove that a dirty generation rejects a remote replacement and that an acknowledgement does not clear newer deletion IDs.
- Image policy tests reject browser-only and unsafe values while retaining valid raster data, local image paths, and HTTPS URLs.
- The deployment-script test uses a filesystem path conversion that works when the repository path contains Chinese characters.

## Deployment Safety

The live project is backed up before transfer. Production configuration and business data are not read or changed by tests. Deployment uses the existing validation-and-health-check script after the full test, lint, and build checks pass.
