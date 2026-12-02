# Verify Production Hardening Excluding Credentials Design

**Date:** 2026-08-03

## Goal

Harden the public Verify deployment without changing its pages, API payloads, business workflows, account credentials, or stored business data.

## Explicit boundary

- Do not rotate, disable, reveal, or otherwise modify any existing account password.
- Do not delete orphaned records or unreferenced media.
- Do not modify the shared MySQL container, host-wide SSH policy, firewall rules, or any other 1Panel site.
- Do not combine this deployment with UI refactors or major framework upgrades.

The known weak-account finding remains an accepted exception and prevents a claim that the entire service is secure until it is remediated.

## Application hardening

The in-memory rate limiter will use a true fixed window. Once a key exceeds its quota, it remains blocked until that window expires instead of reopening after a ten-second cooldown. Login will retain the existing per-IP quota and add a privacy-preserving per-account quota. The account component is normalized and SHA-256 hashed before it becomes an in-memory key, so usernames are not retained in limiter metadata.

Public endpoints that return exhibitor, attendee, ticket, QR, status, or newly created ticket data will set `Cache-Control: private, no-store` and `Pragma: no-cache`. Response bodies, status codes, request bodies, and client workflows remain unchanged.

## Dependency handling

`react-router-dom` will be patched from 7.18.1 to 7.18.2. Current registry data reports one remaining advisory that applies to React Server Components action processing; Verify is a client-only Vite SPA and has no RSC or server-action runtime. Upgrading to the fully patched 8.3.0 major release would create materially higher compatibility risk, while downgrading to 7.11.0 exposes several other advisories. The RSC-only advisory will therefore be documented as an architecture-scoped exception. No unrelated dependency will be upgraded.

## Reverse proxy hardening

The Verify site root proxy will use `location /` instead of `location ^~ /`. This allows the already present site-level hidden-file deny rule to run while retaining the longer `^~ /api/sse` route and exact `/api/health` denial. A production backup and `openresty -t` validation are mandatory before reload. No other virtual host is changed.

## Deployment and rollback

1. Validate the local source and run focused tests.
2. Run the full test, lint, and build gates.
3. Create a fresh Verify application/database/image backup using the existing deployment workflow.
4. Deploy the application through `scripts/deploy.sh`.
5. Back up the single Verify proxy file, install the verified one-line location change, run configuration validation, then reload OpenResty.
6. Verify both loopback health endpoints, container constraints, public pages, security headers, hidden-file denial, login failure behavior, public API behavior, SSE connectivity, and recent logs.
7. If any gate fails, restore the application backup or proxy backup as appropriate and keep the last healthy production state.

## Success criteria

- All existing automated tests plus new regression tests pass.
- Lint and both builds pass.
- Production container is healthy with zero unexpected restarts.
- Existing public and authenticated workflows preserve their response shapes.
- Sensitive public responses are non-cacheable.
- Hidden-file scanner paths return denial rather than the SPA shell.
- Account password hashes and account statuses are unchanged before and after deployment.
