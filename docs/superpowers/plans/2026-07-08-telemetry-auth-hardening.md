# Telemetry Auth Hardening Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Reduce operational data exposure and malformed-login instability without changing normal admin workflows.

**Architecture:** Keep the changes small and testable by extracting pure policy helpers for request-log paths and login-body validation, and by reusing the existing role policy module for telemetry access. Wire those helpers into the Express server after red tests prove the current behavior is too permissive.

**Tech Stack:** Node 22, Express 4, TypeScript, node:test, Docker Compose.

## Global Constraints

- Do not expose secrets, bearer tokens, SSE tokens, passwords, phone numbers, or ID numbers through API logs.
- Only `super_admin` and `admin` may read operational telemetry endpoints.
- Invalid login payloads must return a client error instead of throwing.
- Keep public image uploads compatible with the existing 5 MB decoded image limit.

---

### Task 1: Add Red Tests

**Files:**
- Create: `server/requestLogPolicy.test.ts`
- Create: `server/authInputPolicy.test.ts`
- Modify: `server/stateAccessPolicy.test.ts`
- Modify: `server/httpSecurity.test.ts`
- Modify: `scripts/scriptSafety.test.ts`

**Interfaces:**
- Produces expected helper names: `sanitizeLogPath(input: string): string`, `normalizeLoginInput(body: unknown): { ok: true; username: string; password: string } | { ok: false }`, `canAccessOperationalTelemetry(role?: string): boolean`.

- [ ] Write tests proving query strings are removed from request-log paths.
- [ ] Write tests proving malformed login payloads are rejected.
- [ ] Write tests proving only full admins can access telemetry.
- [ ] Write tests proving CSP does not include `unsafe-eval`.
- [ ] Write a static server test that telemetry routes use the stricter guard and JSON body limit is not `25mb`.

### Task 2: Implement Helpers And Wiring

**Files:**
- Create: `server/requestLogPolicy.ts`
- Create: `server/authInputPolicy.ts`
- Modify: `server/stateAccessPolicy.ts`
- Modify: `server/httpSecurity.ts`
- Modify: `server/index.ts`

**Interfaces:**
- `sanitizeLogPath(input)` returns only a normalized pathname, preserving `/api/...` and dropping all query/fragment data.
- `normalizeLoginInput(body)` returns trimmed bounded strings only when both username and password are strings.
- `canAccessOperationalTelemetry(role)` returns true for `super_admin` and `admin` only.

- [ ] Use `sanitizeLogPath` before adding entries to `apiLogs`.
- [ ] Require operational telemetry access for `/api/health-summary` and `/api/logs`.
- [ ] Use `normalizeLoginInput` before password length/timing-safe comparisons.
- [ ] Reduce Express JSON limit from `25mb` to `10mb`.
- [ ] Remove `unsafe-eval` from CSP.

### Task 3: Verify And Deploy

**Files:**
- No additional files.

- [ ] Run `npm test` and confirm all tests pass.
- [ ] Run `npm run lint`.
- [ ] Run `npm run build:all`.
- [ ] Run `scripts/deploy.sh` on a remote work copy so it creates a fresh production backup before rebuild.
- [ ] Verify web/API health, container healthy state, container UID, telemetry endpoint auth behavior, and clean logs.
