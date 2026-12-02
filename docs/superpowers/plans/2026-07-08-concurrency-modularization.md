# Verify Concurrency And Modularization Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Improve multi-admin concurrency, add executable API/core tests, split frontend route chunks, and clean deployment residue without changing product workflows.

**Architecture:** Extract pure state merge helpers from the large Express server so stale writes can be tested and handled safely. Keep the current JSON state storage for this phase, but make concurrent saves preserve server-side additions unless the client explicitly deletes IDs.

**Tech Stack:** React 19, Vite 6, TypeScript 5.8, Node test runner with `tsx`, Express 4, mysql2, Docker Compose.

## Global Constraints

- Preserve current ports `60020` and `60021`.
- Do not print `.env` secret values.
- Back up production before deployment.
- Write failing tests before production behavior changes.
- Verify with `npm test`, `npm run lint`, `npm run build:all`, Docker rebuild, and HTTP health checks.

---

### Task 1: Add Core State Merge Tests

**Files:**
- Modify: `package.json`
- Create: `server/stateMerge.test.ts`

**Interfaces:**
- Produces: `npm test` running `node --import tsx --test "server/**/*.test.ts"`.

- [ ] Add `test` script.
- [ ] Write tests for stale writes preserving server-only items and explicit deletes removing them.
- [ ] Run `npm test`; expected failure because `server/stateMerge.ts` does not exist yet.

### Task 2: Extract Concurrency Merge Helper

**Files:**
- Create: `server/stateMerge.ts`
- Modify: `server/index.ts`

**Interfaces:**
- Produces: `isStaleWrite(incomingVersion, existingVersion): boolean`.
- Produces: `mergeAdminCollection(options)`.

- [ ] Implement helper functions.
- [ ] Use helpers in `/api/state` for events, signees, tickets, and verify records.
- [ ] Run `npm test`; expected pass.

### Task 3: Frontend Route Code Splitting

**Files:**
- Modify: `src/App.tsx`

**Interfaces:**
- Produces: route components loaded with `React.lazy` and `Suspense`.

- [ ] Convert page imports to lazy imports.
- [ ] Add a compact loading fallback.
- [ ] Run `npm run build:all`; expected separate page chunks.

### Task 4: Deployment Hygiene

**Files:**
- Remove: root `fix_*.py`
- Remove: `src/**/*.bak`
- Remove: `entrypoint.sh`, `nginx.conf`, `supervisord.conf`

**Interfaces:**
- Produces: smaller source context without obsolete runtime files.

- [ ] Delete obsolete files from production source.
- [ ] Verify Docker context remains small.

### Task 5: Deploy And Verify

**Files:**
- Modify live `/opt/Verify` after local/temporary verification.

**Interfaces:**
- Produces: rebuilt healthy `fitool-verify` container.

- [ ] Run `npm test`, `npm run lint`, `npm run build:all` in temporary workdir.
- [ ] Sync source to `/opt/Verify`.
- [ ] Run `docker compose up -d --build`.
- [ ] Verify `docker compose ps`, `/api/health` on ports `60020` and `60021`, front page headers, and logs.
