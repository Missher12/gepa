# Role Cache Photo Hardening Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Prevent lower-privilege reads and browser caches from exposing PII, and require stronger ownership proof for public ticket photo access.

**Architecture:** Add pure policy modules for role-readable state, local cache privacy, and ticket photo proof validation. Wire those policies into `/api/state`, ticket photo upload/read routes, and frontend guest-photo submission while preserving the current user flow.

**Tech Stack:** Node 22, Express 4, TypeScript, React/Vite, node:test.

## Global Constraints

- `event_admin` must not receive tickets through `/api/state`.
- `ticket_admin` must not receive signees or exhibitor contact/password data through `/api/state`.
- `localStorage.fitool_cache` must not contain phone numbers, ID numbers, photos, verify records, or recoverable passwords.
- Public ticket photo upload/read must require `idNumber` plus `verifyCode`; admin reads may use the existing httpOnly cookie.

---

### Task 1: Role-Readable State Policy

**Files:**
- Create: `server/stateReadPolicy.ts`
- Test: `server/stateReadPolicy.test.ts`
- Modify: `server/index.ts`

**Interfaces:**
- `filterStateForRole(state: any, role?: string): any`
- Full admins receive all non-user state.
- Event admins receive settings, events, signees, and verify records, but no tickets.
- Ticket admins receive settings, public event summaries, tickets, and ticket verify records only.

### Task 2: Browser Cache Privacy

**Files:**
- Create: `src/cachePrivacyPolicy.ts`
- Test: `src/cachePrivacyPolicy.test.ts`
- Modify: `src/api.ts`
- Modify: `package.json`

**Interfaces:**
- `sanitizeStateForLocalCache(state: any): any`
- Cache keeps safe settings and public event shells only.
- Cache clears signees, tickets, verify records, photos, phones, ID numbers, passwords, and verify codes.

### Task 3: Ticket Photo Ownership Proof

**Files:**
- Create: `server/ticketPhotoPolicy.ts`
- Test: `server/ticketPhotoPolicy.test.ts`
- Modify: `server/imageRoutes.ts`
- Modify: `server/imageRoutes.test.ts`
- Modify: `server/index.ts`
- Modify: `src/publicApi.ts`
- Modify: `src/pages/GuestPortal.tsx`

**Interfaces:**
- `hasTicketPhotoProof(ticket, proof)` checks `idNumber` and `verifyCode`.
- Public upload and public read require that proof.
- Admin read uses the existing signed token from bearer/cookie.

### Task 4: Verify And Deploy

**Files:**
- No additional files.

- [ ] Run red tests before implementation and confirm expected failures.
- [ ] Run full test suite after implementation.
- [ ] Run lint and build.
- [ ] Back up production and deploy from `/opt/Verify`.
- [ ] Verify health, CSP, invalid photo proof behavior, and clean logs.
