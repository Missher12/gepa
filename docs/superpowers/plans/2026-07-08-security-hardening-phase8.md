# Security Hardening Phase 8 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Harden cross-origin request handling and image redirects without changing the public API shape.

**Architecture:** Extract Origin policy decisions into a small tested module and wire Express CORS/preflight/custom guard through it. Add a redirect target validator in image routes so admin-configured image URLs only redirect to safe `http:`, `https:`, or root-relative paths.

**Tech Stack:** Express 4, TypeScript NodeNext, Node test runner with `tsx`, Docker Compose.

## Global Constraints

- Preserve existing API paths and ports `60020` and `60021`.
- Do not print `.env` secret values.
- Keep same-origin browser traffic working when `CORS_ORIGIN` is empty.
- Verify with `npm test`, `npm run lint`, `npm run build:all`, production deploy script, and health checks.

---

### Task 1: Origin Policy

**Files:**
- Create: `server/originPolicy.ts`
- Create: `server/originPolicy.test.ts`
- Modify: `server/index.ts`

**Interfaces:**
- Produces: `createOriginPolicy(rawCorsOrigin: string | undefined)`.
- Produces methods: `isAllowed(origin, host)`, `corsOptions(origin, host)`, and `allowedOrigins`.

- [ ] Write failing tests for explicit allowlist, same-host fallback, malformed origin rejection, and cross-origin rejection when no allowlist is set.
- [ ] Run `npm test` and verify failure is module-not-found.
- [ ] Implement `server/originPolicy.ts`.
- [ ] Replace inline CORS logic in `server/index.ts`.

### Task 2: Safe Image Redirects

**Files:**
- Modify: `server/imageRoutes.ts`
- Modify: `server/imageRoutes.test.ts`

**Interfaces:**
- Produces: `safeImageRedirectTarget(value)` internal helper.

- [ ] Add failing tests for `javascript:` and protocol-relative image redirects.
- [ ] Implement redirect validation allowing only `http:`, `https:`, and root-relative paths.
- [ ] Run `npm test`, `npm run lint`, and `npm run build:all`.

### Task 3: Deployment And State Access Hardening

**Files:**
- Modify: `scripts/backup.sh`
- Modify: `scripts/deploy.sh`
- Modify: `Dockerfile`
- Create: `server/publicTicketPolicy.ts`
- Create: `server/stateAccessPolicy.ts`
- Modify: `server/index.ts`

**Interfaces:**
- Produces safe `.env` parsing and redacted backups.
- Produces non-root runtime container.
- Produces public guest ticket gating via `allowSelfRegistration`.
- Produces role-scoped `/api/state` read/write behavior.

- [ ] Add tests for backup `.env` parsing, redaction, deployment temp workspace, non-root runtime, guest-ticket gating, and state role policy.
- [ ] Implement script and API hardening.
- [ ] Run `npm test`, `npm run lint`, and `npm run build:all`.

### Task 4: Deploy And Verify

**Files:**
- Modify live `/opt/Verify`.

**Interfaces:**
- Produces healthy deployed container.

- [ ] Sync phase work to `/opt/Verify`.
- [ ] Run `scripts/deploy.sh`.
- [ ] Verify `/api/health` on ports `60020` and `60021`.
- [ ] Verify `/api/public-state` returns HTTP 200.
- [ ] Check `docker logs --tail 40 fitool-verify`.
