# Verify Rate Limit And Audit Modules Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Continue shrinking `server/index.ts` by extracting tested rate limiting and audit log memory behavior.

**Architecture:** Move pure rate-limit bookkeeping and audit list trimming into small modules. Keep database persistence wiring in `server/index.ts`.

**Tech Stack:** Express 4, TypeScript NodeNext, Node test runner with `tsx`, Docker Compose.

## Global Constraints

- Preserve current public API behavior and ports `60020`/`60021`.
- Do not print `.env` secret values.
- Verify with `npm test`, `npm run lint`, `npm run build:all`, `scripts/deploy.sh`, and health checks.

---

### Task 1: Rate Limiter Module

**Files:**
- Create: `server/rateLimit.ts`
- Create: `server/rateLimit.test.ts`
- Modify: `server/index.ts`

**Interfaces:**
- Produces: `createRateLimiter(options?)` with `check(key, limit, windowMs)` and `prune(now?)`.

### Task 2: Audit Store Module

**Files:**
- Create: `server/auditStore.ts`
- Create: `server/auditStore.test.ts`
- Modify: `server/index.ts`

**Interfaces:**
- Produces: `createAuditStore(maxEntries)` with `add(entry)`, `load(entries)`, `list()`.

### Task 3: Verify And Deploy

**Files:**
- Live `/opt/Verify`.

**Interfaces:**
- Produces healthy deployed container.
