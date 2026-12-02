# Verify Server HTTP Modules Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Reduce `server/index.ts` risk by extracting tested HTTP infrastructure modules without changing business APIs.

**Architecture:** Move reusable HTTP security headers and static SPA serving into small modules. Keep route handlers and database logic in `server/index.ts` for this slice.

**Tech Stack:** Express 4, TypeScript NodeNext, Node test runner with `tsx`, Docker Compose.

## Global Constraints

- Preserve ports `60020` and `60021`.
- Preserve current security headers and SPA fallback behavior.
- No `.env` secret values printed.
- Verify with `npm test`, `npm run lint`, `npm run build:all`, `scripts/deploy.sh`, and HTTP health checks.

---

### Task 1: Security Header Module

**Files:**
- Create: `server/httpSecurity.ts`
- Create: `server/httpSecurity.test.ts`
- Modify: `server/index.ts`

**Interfaces:**
- Produces: `securityHeaders: Record<string, string>`.
- Produces: `applySecurityHeaders(res: Pick<Response, 'setHeader'>): void`.

- [ ] Write failing test for required headers and `X-Powered-By` omission.
- [ ] Implement module.
- [ ] Replace inline security header middleware in `server/index.ts`.

### Task 2: Static Web Module

**Files:**
- Create: `server/staticWeb.ts`
- Modify: `server/index.ts`

**Interfaces:**
- Produces: `createWebServer(apiApp: express.Express, options?: { distDir?: string }): express.Express`.

- [ ] Move static assets, SPA fallback, and web-level `x-powered-by` disable into module.
- [ ] Preserve `/assets` immutable cache and index no-cache headers.

### Task 3: Verify And Deploy

**Files:**
- Live `/opt/Verify`.

**Interfaces:**
- Produces healthy deployed container.

- [ ] Run tests, lint, build in a temporary workdir.
- [ ] Sync to production.
- [ ] Run `scripts/deploy.sh`.
- [ ] Verify health, public state, root headers, and logs.
