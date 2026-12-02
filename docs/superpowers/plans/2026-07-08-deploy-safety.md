# Verify Deploy Safety Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make future Verify production changes repeatable with tested backup and deployment scripts.

**Architecture:** Add shell scripts under `scripts/` for backup and deployment. Add Node tests that inspect scripts for required safety properties before production code can deploy.

**Tech Stack:** POSIX shell, Docker Compose, Node test runner with `tsx`, MySQL dump through the existing MySQL container.

## Global Constraints

- Do not print `.env` values.
- Keep app ports `60020` and `60021`.
- Run `npm test`, `npm run lint`, and `npm run build:all` before deployment.
- Backup database with `--no-tablespaces --single-transaction --quick`.
- Retain backups by configurable day count.

---

### Task 1: Script Safety Tests

**Files:**
- Create: `scripts/scriptSafety.test.ts`

**Interfaces:**
- Produces tests for `scripts/backup.sh` and `scripts/deploy.sh`.

- [ ] Test backup script has no-tablespaces mysqldump, retention cleanup, and root-only credential handling.
- [ ] Test deploy script runs tests/build before compose deployment and calls backup first.
- [ ] Run `npm test`; expected fail because scripts do not exist.

### Task 2: Backup Script

**Files:**
- Create: `scripts/backup.sh`

**Interfaces:**
- Produces executable `scripts/backup.sh [backup-dir]`.

- [ ] Create source, compose, logs, inspect, and database backups.
- [ ] Use `--no-tablespaces` for mysqldump.
- [ ] Delete backups older than `BACKUP_RETENTION_DAYS`, default 14.

### Task 3: Deploy Script

**Files:**
- Create: `scripts/deploy.sh`

**Interfaces:**
- Produces executable `scripts/deploy.sh`.

- [ ] Run backup script first.
- [ ] Run `npm test`, `npm run lint`, `npm run build:all` inside `node:22-alpine`.
- [ ] Run `docker compose up -d --build`.
- [ ] Verify health endpoints and print concise status.

### Task 4: Document Operations

**Files:**
- Modify: `README.md`

**Interfaces:**
- Produces operator docs for backup and deploy commands.

- [ ] Document backup path and deploy command.
- [ ] Document credential file from earlier hardening.

### Task 5: Deploy And Verify

**Files:**
- Live `/opt/Verify`.

**Interfaces:**
- Produces healthy container with scripts present.

- [ ] Run tests, lint, build, Docker build.
- [ ] Sync to production and run `scripts/deploy.sh`.
- [ ] Verify container health, API health, public state, and logs.
