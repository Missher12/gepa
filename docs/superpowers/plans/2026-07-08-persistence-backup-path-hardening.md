# Persistence Backup Path Hardening Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make uploaded images durable across container rebuilds, make backups fail closed when required data is missing, and tighten path traversal defenses around image files and deployment archives.

**Architecture:** Use a host-mounted image directory for runtime writes, add explicit backup artifacts for images and database dumps, harden Docker runtime limits, and add script/static tests that prevent unsafe path extraction and secret leakage regressions.

**Tech Stack:** Docker Compose, POSIX shell, Node 22, Express, TypeScript, node:test.

## Global Constraints

- Uploaded image files must live outside the container at `/opt/Verify-data/images` by default.
- Backups must contain source, DB dump, and image archive unless `SKIP_DB_BACKUP=1` or `SKIP_IMAGE_BACKUP=1` is explicitly set.
- Backup and deploy scripts must fail closed on DB dump failure.
- Docker runtime must remain non-root and add `cap_drop`, `no-new-privileges`, `pids_limit`, CPU, and memory limits.
- Image file serving must reject path traversal, encoded separators, control characters, absolute paths, and unexpected extensions.

---

### Task 1: Runtime Image Persistence

**Files:**
- Modify: `docker-compose.yml`
- Modify: `scripts/deploy.sh`
- Test: `scripts/scriptSafety.test.ts`

**Interfaces:**
- Compose mounts `${IMAGE_DATA_DIR:-/opt/Verify-data/images}` to `/app/data/images`.
- Deploy creates and chowns the host image directory before `docker compose up`.

### Task 2: Backup Completeness And Fail-Closed

**Files:**
- Modify: `scripts/backup.sh`
- Test: `scripts/scriptSafety.test.ts`

**Interfaces:**
- `verify-source.tar.gz` excludes secrets and certs.
- `verify-images.tar.gz` includes image files when `IMAGE_DATA_DIR` exists.
- DB dump failure exits non-zero by default.
- `SKIP_DB_BACKUP=1` and `SKIP_IMAGE_BACKUP=1` intentionally skip those artifacts.
- Docker logs are redacted before backup storage.

### Task 3: Path Traversal Guardrails

**Files:**
- Modify: `server/imageStorage.ts`
- Test: `server/imageStorage.test.ts`
- Modify: `scripts/deploy.sh`
- Test: `scripts/scriptSafety.test.ts`

**Interfaces:**
- Image filenames only allow safe basename characters and raster extensions.
- Deploy validation tar extraction uses a checked helper that rejects absolute paths and `..` path entries before extraction.

### Task 4: Verify And Deploy

**Files:**
- No additional files.

- [ ] Run red tests and confirm expected failures.
- [ ] Run full tests, lint, and build after implementation.
- [ ] Migrate any existing `/app/data/images` files from the running container into `/opt/Verify-data/images`.
- [ ] Back up production and deploy.
- [ ] Verify container healthy state, image volume mount, UID 1000, backup artifacts, and clean logs.
