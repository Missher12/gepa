# Verify Optimization Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Harden the live Verify deployment, restore clean TypeScript checks, and reduce high-risk state and credential handling issues without changing the product workflow.

**Architecture:** Keep the current React/Vite frontend, Express API, MySQL JSON state store, Docker, nginx, and supervisor deployment. Apply focused changes that are independently testable before attempting larger table-level data migration.

**Tech Stack:** React 19, Vite 6, TypeScript 5.8, Express 4, mysql2, Docker Compose, nginx, supervisor.

## Global Constraints

- Back up `/opt/Verify`, the running container rootfs, logs, compose config, and `fitool_db` before edits.
- Do not read or print `.env` secret values.
- Do not change the public portal, guest ticket, scan, or admin workflows.
- Keep API ports `60020` and `60021`.
- Verify with `npm run lint`, `npm run build:all`, container rebuild, and `/api/health`.

---

### Task 1: Fix Current TypeScript Failure

**Files:**
- Modify: `src/utils/csv.ts`

**Interfaces:**
- Produces: `mapCsvRows(rows)` mapped rows include `phoneCode: string`.

- [ ] Add the `phoneCode` field to the mapped CSV row type.
- [ ] Detect headers `手机区号`, `区号`, `国家区号`, `国际区号`.
- [ ] Default missing phone code values to `+86`.
- [ ] Run `npm run lint`; expected no `phoneCode` error.

### Task 2: Remove Password Storage From Browser

**Files:**
- Modify: `src/pages/Login.tsx`

**Interfaces:**
- Produces: remember-login behavior stores only `username` and `remember`.

- [ ] Stop restoring `password` from `localStorage`.
- [ ] Stop saving `password` to `localStorage`.
- [ ] Change visible copy from `记住密码` to `记住账号`.
- [ ] Clear any legacy password value from `verify_remember` on load.

### Task 3: Remove Scan Debug PII Logging

**Files:**
- Modify: `src/pages/Scan.tsx`

**Interfaces:**
- Produces: no console logging of scanned text, names, or identity info.

- [ ] Remove debug `console.log` statements that include QR content, names, identity info, and scan status.
- [ ] Leave user-facing scan behavior unchanged.

### Task 4: Prevent Cached State Mutation

**Files:**
- Modify: `server/index.ts`

**Interfaces:**
- Produces: `cloneJson<T>(value: T): T`.

- [ ] Add a JSON clone helper for plain app state values.
- [ ] In `/api/state`, clone the cached state before decrypting event/exhibitor passwords for the admin response.
- [ ] Send `safeState` from the cloned object, leaving `stateCache.data` encrypted.

### Task 5: Harden Production Deployment Defaults

**Files:**
- Modify: `docker-compose.yml`
- Modify: `.env.example`
- Modify: `README.md`

**Interfaces:**
- Produces: compose config sets `NODE_ENV=production` and exposes health status.

- [ ] Add `NODE_ENV=production` to compose environment.
- [ ] Add Docker healthcheck using `wget http://127.0.0.1:60020/api/health`.
- [ ] Replace example/default password values with placeholders that are not real secrets.
- [ ] Document that production must set strong `ADMIN_PASSWORD`, `SESSION_SECRET`, and database credentials.

### Task 6: Verify And Deploy

**Files:**
- Modify: live `/opt/Verify` after local verification.

**Interfaces:**
- Produces: rebuilt `fitool-verify` container with passing health check.

- [ ] Run local-in-container `npm run lint`.
- [ ] Run local-in-container `npm run build:all`.
- [ ] Sync patched source to `/opt/Verify`.
- [ ] Run `docker compose up -d --build`.
- [ ] Check `docker compose ps`, `/api/health`, `/api/health` through nginx, and recent logs.
