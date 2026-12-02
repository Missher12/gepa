# Workflow-Preserving Hardening Design

## Goal

Harden the existing public ticket registration, guest QR, image, business-password, and API-monitoring paths without adding approval steps or changing the operator workflow.

## Global Constraints

- Public self-registration continues to issue a usable multi-entry ticket immediately when enabled.
- Guest lookup, one-hour configurable browser restoration, dynamic QR refresh, scan check-in, re-entry cooldown, and admin ticket management keep their current interaction flow.
- Existing tickets, photos, encrypted business passwords, and browser sessions remain readable during migration.
- No public response may expose ticket photos, identity details, plaintext business passwords, filesystem paths, or signing material.
- Every state mutation that affects a ticket remains protected by the existing database transaction and state-version checks.
- Changes are introduced with focused regression tests before production code and followed by the full test, lint, build, dependency-audit, and deployment health checks.

## 1. Immediate Ticket Issuance Safety

The public guest-ticket endpoint remains an immediate-issuance endpoint. Before creating a ticket inside the existing locked transaction, it validates the event, self-registration setting, normalized identity, photo, the existing 10,000-ticket storage ceiling, and duplicate identity.

Duplicate identity means the same normalized identity type and identity number in the same event. The endpoint returns a conflict response that tells the guest to use ticket lookup instead of creating another ticket. The 10,000-ticket ceiling is evaluated against the current transaction state so concurrent requests cannot both consume the final slot. Reaching the ceiling returns an explicit capacity error and never silently removes an older ticket.

Ticket numbers use the configured prefix plus a cryptographically random, human-readable suffix that excludes ambiguous characters. Generation checks all existing ticket numbers inside the transaction and retries a bounded number of times. Existing ticket numbers are not rewritten.

The internal status value `pending` continues to mean an issued ticket that has not entered. User-facing text describes it as `未入场`; no approval meaning is introduced.

## 2. Revocable Guest Sessions

Each ticket gains an integer `accessVersion`, defaulting to `1` for legacy tickets. Signed guest-session claims include this version. All guest-token consumers require the claim version to match the current ticket version.

Admin changes to identity, phone, event assignment, verify code, or explicit ticket invalidation increment `accessVersion`. Replacing or removing the selfie also increments it because the cached identity view changed. Ordinary successful multi-entry check-in does not increment it, so the guest can see cooldown state and receive a new dynamic QR after the cooldown.

Deletion naturally invalidates the session because the ticket no longer exists. Expired, mismatched, or revoked sessions are cleared by the client and return the guest to the existing lookup screen. The browser continues to persist only the signed token and non-sensitive presentation fields; it never stores identity numbers, phone numbers, photo bytes, or QR payloads.

## 3. Protected Photo Storage

New ticket and signee data-image uploads are decoded by the existing image policy, written to content-addressed files through the existing image-storage boundary, and represented in state by an internal protected reference. The public ticket-photo route remains the only path that serves a protected selfie after identity proof, a valid guest session, or an authorized scanner/admin session.

The generic public image route must not serve protected ticket photo references. Legacy `data:` photos remain readable and are migrated opportunistically on the next authorized save or photo upload. Missing files return the current empty-photo behavior without leaking filesystem details.

## 4. One-Way Business Passwords

Exhibitor and event business access passwords use bcrypt, matching the existing administrator-password dependency. Public validation compares submitted values to bcrypt hashes. Existing reversible encrypted values remain valid during a transition: after a successful legacy comparison, the value is replaced with a bcrypt hash during the same locked write path.

Authenticated state responses never contain plaintext or reversible password material. The admin UI receives only password-presence metadata, displays a fixed mask, and supports replacing the password by entering a new value. Leaving the field unchanged preserves the stored hash. The public form and its validation behavior remain unchanged.

## 5. Truthful API Monitoring

The server remains intentionally bounded to its in-memory request-log window. Health summary responses report the exact retained log count, retained-window average latency, retained-window error rate, uptime, and per-endpoint aggregate count/latency derived from those logs.

The frontend removes fixed endpoint latency values, random variation, generated history bars, and fallback values that imply healthy responses while the API is unreachable. It renders only endpoints present in real retained metrics, labels the scope as `最近 N 条请求`, and shows a clear unavailable or no-data state when appropriate.

## 6. Deferred Scaling Work

Normalized database tables, object storage, Redis-backed distributed rate limits, durable telemetry history, and multi-container coordination are intentionally deferred. They are architectural scaling changes and are not required to make the current single-container workflow safer.

## Verification

Focused tests cover capacity boundaries, duplicate normalized identities, ticket-number collision retries, guest-session version mismatch, legacy-token migration behavior, photo reference authorization, legacy password migration, password redaction, and real-only telemetry presentation.

The release gate is:

- `npm test`
- `npm run lint`
- `npm run build:all`
- `npm audit --omit=dev --audit-level=moderate`
- production container health, restart count, loopback health probe, and representative public/authenticated endpoint probes after deployment
