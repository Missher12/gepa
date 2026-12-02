# Audit And Image Hardening Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Prevent client-forged audit entries and reject unsafe/oversized image data.

**Architecture:** Disable direct client audit writes while keeping server-owned `addAudit()` events. Add a shared `imageDataPolicy` module used by image storage, image routes, and public ticket photo writes so accepted data URLs are consistently limited to safe raster image types and bounded decoded size.

**Tech Stack:** Express 4, TypeScript NodeNext, Node test runner with `tsx`, Docker Compose.

## Global Constraints

- Preserve existing API paths and ports `60020` and `60021`.
- Do not print `.env` secret values.
- Keep existing valid PNG/JPEG/GIF/WebP image flows working.
- Verify with `npm test`, `npm run lint`, `npm run build:all`, production deploy script, and health checks.

---

### Task 1: Image Data Policy

**Files:**
- Create: `server/imageDataPolicy.ts`
- Create: `server/imageDataPolicy.test.ts`
- Modify: `server/imageStorage.ts`
- Modify: `server/imageRoutes.ts`
- Modify: `server/index.ts`

**Interfaces:**
- Produces: `parseImageDataUrl(value, options?)`.
- Produces: `isAllowedImageDataUrl(value, options?)`.

- [ ] Write failing tests for allowed PNG/JPEG/WebP, SVG rejection, non-image rejection, malformed base64 rejection, and max-size rejection.
- [ ] Run `npm test` and verify failure is module-not-found.
- [ ] Implement `server/imageDataPolicy.ts`.
- [ ] Use it in storage, route responses, and public ticket photo inputs.
- [ ] Run `npm test`, `npm run lint`, and `npm run build:all`.

### Task 2: Audit Write Lockdown

**Files:**
- Modify: `server/index.ts`
- Modify: `scripts/scriptSafety.test.ts`

**Interfaces:**
- Produces: direct `POST /api/audit` rejection with HTTP 405.

- [ ] Add a static safety test that client audit writes are disabled.
- [ ] Replace client-writeable audit endpoint with a 405 response.
- [ ] Keep `GET /api/audit` and server-owned `addAudit()` behavior unchanged.

### Task 3: Deploy And Verify

**Files:**
- Modify live `/opt/Verify`.

**Interfaces:**
- Produces healthy deployed container.

- [ ] Sync phase work to `/opt/Verify`.
- [ ] Run `scripts/deploy.sh`.
- [ ] Verify `/api/health` on ports `60020` and `60021`.
- [ ] Verify `/api/public-state` returns HTTP 200.
- [ ] Check `docker logs --tail 40 fitool-verify`.
