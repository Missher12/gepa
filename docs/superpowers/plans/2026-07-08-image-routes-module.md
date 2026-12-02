# Image Routes Module Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Continue shrinking `server/index.ts` by extracting image API routes into a tested module.

**Architecture:** Move `/api/images/:filename`, `/api/images/settings/:key`, and `/api/images/tickets/:id/photo` into `server/imageRoutes.ts`. Inject `imageStorage` and `readState` so route behavior stays unchanged while the module remains testable without the full server.

**Tech Stack:** Express 4, TypeScript NodeNext, Node test runner with `tsx`, Docker Compose.

## Global Constraints

- Preserve existing image URLs and response behavior.
- Preserve ports `60020` and `60021`.
- Do not print `.env` secret values.
- Verify with `npm test`, `npm run lint`, `npm run build:all`, production deploy script, and health checks.

---

### Task 1: Image Routes Module

**Files:**
- Create: `server/imageRoutes.ts`
- Create: `server/imageRoutes.test.ts`
- Modify: `server/index.ts`

**Interfaces:**
- Consumes: `createImageStorage(imageDir)` from `server/imageStorage.ts`.
- Consumes: `readState(): Promise<any>` from `server/index.ts`.
- Produces: `registerImageRoutes(app, { imageStorage, readState })`.

- [ ] Write failing route tests for stored images, settings data URLs, redirects, invalid keys, and missing ticket photos.
- [ ] Run `npm test` and verify failure is module-not-found.
- [ ] Implement `server/imageRoutes.ts`.
- [ ] Replace the inline image routes in `server/index.ts` with `registerImageRoutes(...)`.
- [ ] Run `npm test`, `npm run lint`, and `npm run build:all`.

### Task 2: Deploy And Verify

**Files:**
- Modify live `/opt/Verify`.

**Interfaces:**
- Produces healthy deployed container.

- [ ] Sync phase work to `/opt/Verify`.
- [ ] Run `scripts/deploy.sh`.
- [ ] Verify `/api/health` on ports `60020` and `60021`.
- [ ] Verify `/api/public-state` returns HTTP 200.
- [ ] Check `docker logs --tail 40 fitool-verify`.
