# Async Image Storage Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Reduce event-loop blocking during admin saves that include base64 images.

**Architecture:** Extract image filename parsing, MIME detection, and disk writes from `server/index.ts` into a tested `server/imageStorage.ts` module. Use `fs.promises` for directory creation and image writes while preserving current URLs and API responses.

**Tech Stack:** Express 4, TypeScript NodeNext, Node test runner with `tsx`, Docker Compose.

## Global Constraints

- Preserve existing image URLs: saved images still return `/api/images/<filename>`.
- Preserve ports `60020` and `60021`.
- Do not print `.env` secret values.
- Verify with `npm test`, `npm run lint`, `npm run build:all`, production deploy script, and health checks.

---

### Task 1: Image Storage Module

**Files:**
- Create: `server/imageStorage.ts`
- Create: `server/imageStorage.test.ts`
- Modify: `server/index.ts`

**Interfaces:**
- Produces: `createImageStorage(imageDir)` with `save(key, data)`, `filePath(filename)`, and `mimeType(filename)`.
- Consumes: Express route handlers in `server/index.ts`.

- [ ] Write failing tests for async base64 save, non-data passthrough, path traversal rejection, and MIME lookup.
- [ ] Run `npm test` and verify failure is module-not-found.
- [ ] Implement `server/imageStorage.ts` using `fs.promises`.
- [ ] Replace sync image helpers in `server/index.ts` with module calls.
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
