# Verify Portal Refactor And Full Business Audit Design

## Goal

Remove the false nested-panel appearance around the exhibitor portal heading, then verify every user-facing registration and administration workflow before the service is treated as release-ready.

## Scope

- Refactor the exhibitor entrance heading so `portalCardTitle` and `portalCardSubtitle` flow directly into the left form column without an inner border, background, or card.
- Trace exhibitor registration from public event state, password validation, attendee submission, locked persistence, state-change broadcast, authenticated state reads, and admin rendering.
- Review guest ticketing, ticket lookup and status changes, scanning, events, sign-in management, dashboards, data cleaning, settings, profile/avatar, header actions, audit logs, API monitoring, and role-based navigation.
- Review authorization, object access, input validation, file and image handling, CSP/CORS, path traversal, SSRF, XSS, secrets, dependencies, container hardening, concurrency, persistence, backup, and recovery.
- Verify desktop and mobile behavior in a real browser after deployment.

## Safety Boundary

- Static review runs against a local snapshot that excludes `.env`, certificates, build output, dependencies, and production data.
- Parallel agents may inspect source and write only their own report under `.superpowers/audit/`; they may not edit product code.
- End-to-end registration tests use temporary state and local ports. They must not create, update, or delete production events, exhibitors, attendees, tickets, users, or settings.
- Production changes begin only after a fresh server backup. Deployment uses the existing `scripts/deploy.sh` path and preserves `.env`, certificates, and persistent data.

## Portal Heading Design

The entrance page keeps the existing outer two-column surface. The left heading becomes a semantic `header` inside the left column with no background, border, rounded corners, or nested card styling. Its bottom spacing is reduced so the form reads as the immediate continuation of the heading. The settings-driven title and subtitle remain unchanged, and the right event summary is not restructured.

Success criteria:

- No visible line or framed region separates the heading from the form.
- The title, subtitle, and first form section share the same left content axis.
- Desktop and mobile layouts have no overlap, clipped text, or large dead zone.
- No submission, validation, session, or state behavior changes as part of the visual refactor.

## Audit Architecture

Six independent read-only tracks run in parallel:

1. Exhibitor and guest public flows, with emphasis on whether submitted data reaches authenticated backend state.
2. Authentication, roles, profile/avatar, settings persistence, header controls, and navigation.
3. Event, attendee, ticket, scan, dashboard, cleanup, audit, and API-monitoring business workflows.
4. OWASP and infrastructure security, including path traversal and file/image boundaries.
5. Concurrency, state locking, SSE refresh, persistence, backup, restore, and container lifecycle.
6. Frontend interaction, responsive layout, accessibility, empty/error/loading states, and cross-page consistency.

Each reported issue must include a concrete code path, file and line evidence, user impact, severity, and a reproducible verification. The coordinating agent rejects speculative findings, searches for variants of confirmed defects, and converts accepted defects into isolated test-driven fixes.

## Verification

- Baseline and final commands: `npm test`, `npm run lint`, `npm run build:all`, and `npm audit --omit=dev --audit-level=moderate`.
- Focused tests cover the portal heading structure and the public exhibitor submission data flow.
- The deployed container must be `running`, `healthy`, run as `node`, have zero unexpected restarts, and expose healthy responses on both configured local ports.
- Browser acceptance covers the public portal at desktop and mobile widths plus authenticated administration pages available to the configured test identity.

## Completion Rule

The audit is complete only when confirmed critical and high findings are fixed and re-verified, the full suite is green, the deployed service is healthy, and any remaining lower-risk limitation is explicitly listed with impact and mitigation.
