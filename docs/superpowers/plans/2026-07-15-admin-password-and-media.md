# Admin Password and Media Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use `superpowers:subagent-driven-development` (recommended) or `superpowers:executing-plans` to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let a super administrator reveal and copy newly saved business passwords from the activity-management page, while fixing ticket avatars, persisting uploaded user avatars to the server volume, preserving portal-link copying, and removing local generated artifacts.

**Architecture:** Business passwords become versioned AES-256-GCM ciphertext (`bp1:`) under a dedicated deployment-only key. State synchronization continues to receive only a mask; a separate audited, no-store reveal endpoint returns plaintext only after an explicit super-admin action. Ticket images remain protected and are displayed through the existing authenticated blob loader, while user avatar data URLs are normalized through the shared image storage before state persistence.

**Tech Stack:** TypeScript, Node.js crypto, Express, React 19, Vite, Node test runner, MySQL JSON state, Docker Compose deployment.

## Global Constraints

- Only `super_admin` may reveal a business password; no public, scanner, event-admin, or ticket-admin route may return it.
- Never include plaintext business passwords in `/api/state`, audit details, logs, URLs, localStorage, sessionStorage, or React persisted state.
- Use `BUSINESS_PASSWORD_ENCRYPTION_KEY` as a 32-byte base64url deployment secret; do not derive this key from `SESSION_SECRET`.
- Existing bcrypt business passwords continue to validate but must return a reset-required response when revealed.
- Protected ticket photo references must never appear in an `<img src>` attribute.
- Avatar files use the mounted image storage and a safe `avatar_<user-id>-<sha256-prefix>.<ext>` filename.
- Do not use `git clean`, delete application data, or remove `node_modules/`.
- This project is currently untracked in its parent Git worktree; use test checkpoints instead of staging or committing unrelated files.

---

### Task 1: Recoverable Business-Password Policy

**Files:**
- Create: `server/recoverableBusinessPassword.ts`
- Create: `server/recoverableBusinessPassword.test.ts`
- Modify: `server/businessPasswordPolicy.ts`
- Modify: `server/businessPasswordPolicy.test.ts`

**Interfaces:**
- Produces `createRecoverableBusinessPasswordCipher(base64urlKey: string): { encrypt(plaintext: string): string; decrypt(ciphertext: string): string | null }`.
- Produces `isRecoverableBusinessPassword(value: unknown): value is string` for the `bp1:` format.
- Extends `verifyBusinessPassword(submittedPassword, storedPassword, decryptStored?)` so it handles bcrypt, `aes:` legacy data, and `bp1:` data without leaking comparison timing.
- Extends `normalizeIncomingBusinessPassword(incoming, existing, encrypt?)` so a new non-empty password uses `encrypt` and rejects configuration errors instead of silently storing plaintext.

- [ ] **Step 1: Write the failing cipher tests**

```ts
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createRecoverableBusinessPasswordCipher } from './recoverableBusinessPassword.js';

const key = Buffer.alloc(32, 7).toString('base64url');

describe('recoverable business password cipher', () => {
  it('round-trips a password without storing plaintext in ciphertext', () => {
    const cipher = createRecoverableBusinessPasswordCipher(key);
    const ciphertext = cipher.encrypt('Expo-2026!');
    assert.match(ciphertext, /^bp1:[A-Za-z0-9_-]+:[A-Za-z0-9_-]+:[A-Za-z0-9_-]+$/);
    assert.doesNotMatch(ciphertext, /Expo-2026!/);
    assert.equal(cipher.decrypt(ciphertext), 'Expo-2026!');
  });

  it('rejects malformed and tampered ciphertext', () => {
    const cipher = createRecoverableBusinessPasswordCipher(key);
    const ciphertext = cipher.encrypt('Expo-2026!');
    assert.equal(cipher.decrypt('bp1:bad'), null);
    assert.equal(cipher.decrypt(`${ciphertext}x`), null);
  });
});
```

- [ ] **Step 2: Run the cipher test to verify RED**

Run: `npm test -- server/recoverableBusinessPassword.test.ts`  
Expected: FAIL because `recoverableBusinessPassword.ts` does not exist.

- [ ] **Step 3: Implement the minimal AES-GCM cipher**

```ts
import crypto from 'node:crypto';

export function createRecoverableBusinessPasswordCipher(base64urlKey: string) {
  const key = Buffer.from(base64urlKey, 'base64url');
  if (key.length !== 32) throw new Error('BUSINESS_PASSWORD_ENCRYPTION_KEY must decode to 32 bytes');
  return {
    encrypt(plaintext: string) {
      const iv = crypto.randomBytes(12);
      const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
      const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
      return `bp1:${iv.toString('base64url')}:${cipher.getAuthTag().toString('base64url')}:${encrypted.toString('base64url')}`;
    },
    decrypt(ciphertext: string) {
      const [prefix, ivValue, tagValue, bodyValue, ...rest] = ciphertext.split(':');
      if (prefix !== 'bp1' || rest.length > 0 || !ivValue || !tagValue || !bodyValue) return null;
      try {
        const decipher = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(ivValue, 'base64url'));
        decipher.setAuthTag(Buffer.from(tagValue, 'base64url'));
        return Buffer.concat([decipher.update(Buffer.from(bodyValue, 'base64url')), decipher.final()]).toString('utf8');
      } catch {
        return null;
      }
    },
  };
}
```

- [ ] **Step 4: Run the cipher test to verify GREEN**

Run: `npm test -- server/recoverableBusinessPassword.test.ts`  
Expected: PASS with 2 passing tests.

- [ ] **Step 5: Write failing policy tests for `bp1:` verification and save behavior**

```ts
it('verifies a recoverable password and rejects a different password', async () => {
  const cipher = createRecoverableBusinessPasswordCipher(key);
  const stored = cipher.encrypt('Expo-2026!');
  assert.equal(await verifyBusinessPassword('Expo-2026!', stored, cipher.decrypt), true);
  assert.equal(await verifyBusinessPassword('wrong', stored, cipher.decrypt), false);
});

it('uses the configured encryptor for a newly saved business password', async () => {
  const cipher = createRecoverableBusinessPasswordCipher(key);
  const stored = await normalizeIncomingBusinessPassword('Expo-2026!', undefined, cipher.encrypt);
  assert.match(stored || '', /^bp1:/);
});
```

- [ ] **Step 6: Run the policy test to verify RED**

Run: `npm test -- server/businessPasswordPolicy.test.ts`  
Expected: FAIL because `bp1:` is not recognized and the third normalizer argument is not supported.

- [ ] **Step 7: Extend `businessPasswordPolicy.ts` minimally**

```ts
export function isRecoverableBusinessPassword(value: unknown): value is string {
  return typeof value === 'string' && value.startsWith('bp1:');
}

function constantTimeEquals(left: string, right: string): boolean {
  const leftBuffer = Buffer.from(left);
  const rightBuffer = Buffer.from(right);
  return leftBuffer.length === rightBuffer.length && crypto.timingSafeEqual(leftBuffer, rightBuffer);
}

if (isAesEncrypted(input.storedPassword) || isRecoverableBusinessPassword(input.storedPassword)) {
  if (!input.decryptStored) return false;
  const decrypted = await input.decryptStored(input.storedPassword);
  return typeof decrypted === 'string' && constantTimeEquals(decrypted, submittedPassword);
}

if (!encrypt) throw new Error('Business password encryption is not configured');
return encrypt(incoming);
```

- [ ] **Step 8: Run focused policy tests and lint**

Run: `npm test -- server/recoverableBusinessPassword.test.ts server/businessPasswordPolicy.test.ts && npm run lint`  
Expected: all focused tests PASS and TypeScript exits 0.

### Task 2: Server Reveal Endpoint, Startup Migration, and User-Avatar Persistence

**Files:**
- Create: `server/userAvatarStorage.ts`
- Create: `server/userAvatarStorage.test.ts`
- Create: `server/businessPasswordRevealRoute.test.ts`
- Modify: `server/index.ts`
- Modify: `server/workflowHardeningIntegration.test.ts`

**Interfaces:**
- Produces `persistUserAvatar(imageStorage, userId, reference): Promise<string>`; data URLs become image-storage URLs and other valid references remain unchanged.
- Adds `POST /api/events/:eventId/business-password/reveal` with JSON body `{ exhibitorId?: string }` and response `{ password: string }`.
- A bcrypt/legacy password responds `409` with `{ code: 'PASSWORD_RESET_REQUIRED' }`; missing target responds `404`; non-super-admin is rejected by `requireSuperAdmin`.
- The route sets `Cache-Control: private, no-store` and calls `addAudit` with only target metadata.

- [ ] **Step 1: Write the failing avatar persistence tests**

```ts
it('writes a valid data URL to image storage under the avatar user key', async () => {
  const calls: Array<[string, string]> = [];
  const storage = { save: async (key: string, data: string) => { calls.push([key, data]); return '/api/images/avatar_user_42-deadbeef.png'; } };
  const result = await persistUserAvatar(storage as any, 'user/42', pngDataUrl);
  assert.equal(result, '/api/images/avatar_user_42-deadbeef.png');
  assert.deepEqual(calls, [['avatar_user_42', pngDataUrl]]);
});

it('keeps a valid existing local image URL unchanged', async () => {
  assert.equal(await persistUserAvatar(storage as any, 'u1', '/api/images/avatar_u1-deadbeef.png'), '/api/images/avatar_u1-deadbeef.png');
});
```

- [ ] **Step 2: Run the avatar test to verify RED**

Run: `npm test -- server/userAvatarStorage.test.ts`  
Expected: FAIL because `persistUserAvatar` does not exist.

- [ ] **Step 3: Implement `persistUserAvatar` using the shared image storage**

```ts
export async function persistUserAvatar(
  imageStorage: { save(key: string, data: string): Promise<string> },
  userId: unknown,
  reference: unknown,
): Promise<string> {
  const value = typeof reference === 'string' ? reference.trim() : '';
  if (!value.startsWith('data:')) return value;
  return imageStorage.save(`avatar_${String(userId).replace(/[^a-zA-Z0-9_-]/g, '_') || 'user'}`, value);
}
```

- [ ] **Step 4: Run the avatar test to verify GREEN**

Run: `npm test -- server/userAvatarStorage.test.ts`  
Expected: PASS with 2 passing tests.

- [ ] **Step 5: Write a failing server-source contract test for the reveal route**

```ts
assert.match(source, /app\.post\('\/api\/events\/:eventId\/business-password\/reveal', requireAuth, requireSuperAdmin/);
assert.match(source, /Cache-Control', 'private, no-store'/);
assert.match(source, /PASSWORD_RESET_REQUIRED/);
assert.match(source, /addAudit\('查看商务密码'/);
assert.doesNotMatch(source, /res\.json\(\{[^}]*businessPassword/);
```

- [ ] **Step 6: Run the route contract test to verify RED**

Run: `npm test -- server/businessPasswordRevealRoute.test.ts`  
Expected: FAIL because the endpoint and no-store header are absent.

- [ ] **Step 7: Integrate cipher, route, migration, and avatars in `server/index.ts`**

```ts
const businessPasswordCipher = process.env.BUSINESS_PASSWORD_ENCRYPTION_KEY
  ? createRecoverableBusinessPasswordCipher(process.env.BUSINESS_PASSWORD_ENCRYPTION_KEY)
  : null;
if (process.env.NODE_ENV === 'production' && !businessPasswordCipher) {
  throw new Error('BUSINESS_PASSWORD_ENCRYPTION_KEY must be configured in production');
}

function decryptStoredBusinessPassword(value: string) {
  if (isRecoverableBusinessPassword(value)) return businessPasswordCipher?.decrypt(value) || null;
  return decryptText(value);
}

function encryptBusinessPassword(value: string) {
  if (!businessPasswordCipher) throw new Error('Business password encryption is not configured');
  return businessPasswordCipher.encrypt(value);
}

app.post('/api/events/:eventId/business-password/reveal', requireAuth, requireSuperAdmin, async (req, res, next) => {
  try {
    const state = await readState();
    const event = (state.events || []).find((item: any) => item.id === req.params.eventId);
    const exhibitorId = typeof req.body?.exhibitorId === 'string' ? req.body.exhibitorId : '';
    const exhibitor = exhibitorId ? (event?.exhibitors || []).find((item: any) => item.id === exhibitorId) : undefined;
    const stored = exhibitor ? exhibitor.password : event?.businessPassword;
    if (!event || (exhibitorId && !exhibitor)) return res.status(404).json({ error: 'Password target not found' });
    if (!isRecoverableBusinessPassword(stored)) return res.status(409).json({ code: 'PASSWORD_RESET_REQUIRED', error: '此历史密码不可恢复，请重新设置后再查看' });
    const password = businessPasswordCipher?.decrypt(stored);
    if (!password) return res.status(409).json({ code: 'PASSWORD_RESET_REQUIRED', error: '此历史密码不可恢复，请重新设置后再查看' });
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('Pragma', 'no-cache');
    addAudit('查看商务密码', `${event.id}${exhibitor ? `/${exhibitor.id}` : ''}`, String((req as any).user?.name || 'super_admin'));
    return res.json({ password });
  } catch (error) { return next(error); }
});

for (const user of data.users as any[]) {
  if (typeof user.avatar === 'string' && user.avatar.startsWith('data:')) {
    user.avatar = await persistUserAvatar(imageStorage, user.id, user.avatar);
    stateDirty = true;
  }
}

nextUser.avatar = await persistUserAvatar(imageStorage, nextUser.id, body.avatar);
u.avatar = await persistUserAvatar(imageStorage, u.id, u.avatar);

ev.businessPassword = await normalizeIncomingBusinessPassword(ev.businessPassword, exEv?.businessPassword, encryptBusinessPassword);
exh.password = await normalizeIncomingBusinessPassword(exh.password, exExh?.password, encryptBusinessPassword);
```

- [ ] **Step 8: Run server-focused tests and lint**

Run: `npm test -- server/recoverableBusinessPassword.test.ts server/businessPasswordPolicy.test.ts server/userAvatarStorage.test.ts server/businessPasswordRevealRoute.test.ts server/workflowHardeningIntegration.test.ts && npm run lint`  
Expected: all tests PASS and TypeScript exits 0.

### Task 3: Activity Management Password Reveal and Portal Link Regression

**Files:**
- Modify: `src/api.ts`
- Modify: `src/pages/Events.tsx`
- Create: `src/businessPasswordRevealPresentation.test.ts`
- Modify: `src/businessPasswordPresentation.test.ts`

**Interfaces:**
- Produces `revealBusinessPassword(eventId: string, exhibitorId?: string): Promise<{ password: string }>` in `src/api.ts`.
- `Events` keeps a component-local `revealedPasswords: Record<string, string>` keyed as `${eventId}:${exhibitorId || 'event'}` and clears it when the editor closes or selection changes.
- Adds icon-only reveal/hide and copy actions next to the event and exhibitor password fields; controls have `title` values for accessibility.
- Keeps the existing `handleCopy(link, id)` registration URL action and its copy-success state.

- [ ] **Step 1: Write failing frontend presentation tests**

```ts
assert.match(eventsSource, /revealBusinessPassword\(selectedEvent\.id, editingExhibitor\.id\)/);
assert.match(eventsSource, /title="显示当前商务密码"/);
assert.match(eventsSource, /title="复制当前商务密码"/);
assert.match(eventsSource, /setRevealedPasswords\(\{\}\)/);
assert.match(eventsSource, /title="复制展商通行证入口链接"/);
assert.match(apiSource, /\/events\/\$\{encodeURIComponent\(eventId\)\}\/business-password\/reveal/);
assert.doesNotMatch(apiSource, /localStorage\.setItem\([^\n]*businessPassword/);
```

- [ ] **Step 2: Run the presentation tests to verify RED**

Run: `npm test -- src/businessPasswordRevealPresentation.test.ts src/businessPasswordPresentation.test.ts`  
Expected: FAIL because no reveal function or local-only revealed-password state exists.

- [ ] **Step 3: Add the typed API client and minimal events UI**

```ts
export async function revealBusinessPassword(eventId: string, exhibitorId?: string) {
  return request<{ password: string }>(`/events/${encodeURIComponent(eventId)}/business-password/reveal`, {
    method: 'POST',
    body: JSON.stringify(exhibitorId ? { exhibitorId } : {}),
    cache: 'no-store',
  });
}

const [revealedPasswords, setRevealedPasswords] = useState<Record<string, string>>({});
const passwordKey = (eventId: string, exhibitorId?: string) => `${eventId}:${exhibitorId || 'event'}`;
const revealPassword = async (eventId: string, exhibitorId?: string) => {
  try {
    const result = await revealBusinessPassword(eventId, exhibitorId);
    setRevealedPasswords(prev => ({ ...prev, [passwordKey(eventId, exhibitorId)]: result.password }));
  } catch (error: any) {
    toast.error(error?.message || '此历史密码不可恢复，请重新设置后再查看');
  }
};

<button type="button" title="显示当前商务密码" onClick={() => void revealPassword(selectedEvent.id, editingExhibitor.id)}><Eye className="w-3.5 h-3.5" /></button>
<button type="button" title="复制当前商务密码" onClick={() => void handleCopy(revealedPasswords[passwordKey(selectedEvent.id, editingExhibitor.id)], editingExhibitor.id)}><Copy className="w-3.5 h-3.5" /></button>
```

- [ ] **Step 4: Run the frontend tests to verify GREEN**

Run: `npm test -- src/businessPasswordRevealPresentation.test.ts src/businessPasswordPresentation.test.ts && npm run lint`  
Expected: all tests PASS and TypeScript exits 0.

### Task 4: Protected Ticket Avatar Rendering and Local Artifact Cleanup

**Files:**
- Modify: `src/pages/Tickets.tsx`
- Create: `src/ticketPhotoPresentation.test.ts`
- Modify: `.gitignore`

**Interfaces:**
- Tickets’ lazy loader calls `loadTicketPhoto(ticket.id)` only for records with a photo reference and caches the returned blob URL by ticket ID.
- Ticket list and compact list render only `photoUrls[ticket.id]`, never `ticket.photo`.
- `.gitignore` ignores `.playwright-cli/` and `output/playwright/`.

- [ ] **Step 1: Write the failing ticket photo presentation test**

```ts
const ticketImageRender = source.slice(source.indexOf('photoUrls[t.id] || t.photo'));
assert.match(source, /if \(t\.id && !photoUrls\[t\.id\] && t\.photo\)/);
assert.doesNotMatch(source, /<img src=\{photoUrls\[t\.id\] \|\| t\.photo\}/);
assert.doesNotMatch(source, /setPhotoPreview\(photoUrls\[t\.id\] \|\| t\.photo\)/);
assert.match(source, /<img src=\{photoUrls\[t\.id\]\}/);
```

- [ ] **Step 2: Run the ticket presentation test to verify RED**

Run: `npm test -- src/ticketPhotoPresentation.test.ts`  
Expected: FAIL because the current UI renders `protected-ticket-photo:` data through `t.photo`.

- [ ] **Step 3: Make the minimal ticket-photo rendering fix**

```tsx
if (t.id && !photoUrls[t.id] && t.photo) {
  const url = await loadTicketPhoto(t.id);
  if (url) setPhotoUrls(prev => ({ ...prev, [t.id]: url }));
}

{photoUrls[t.id] ? <img src={photoUrls[t.id]} alt="avatar" /> : <div className="w-12 h-12 rounded-full bg-slate-100 flex items-center justify-center"><Users className="w-5 h-5 text-slate-400" /></div>}
```

- [ ] **Step 4: Run the ticket test to verify GREEN**

Run: `npm test -- src/ticketPhotoPresentation.test.ts src/imageLoader.test.ts`  
Expected: PASS; no ticket list path can emit an internal photo reference into `img.src`.

- [ ] **Step 5: Add ignores, then clean generated local artifacts after all build checks**

```gitignore
.playwright-cli/
output/playwright/
```

Run: `rm -rf dist dist-server .playwright-cli output/playwright`  
Expected: only generated local build/test directories are removed. Do not remove `node_modules/`, `docs/`, source files, `.env*`, or server data.

### Task 5: Integrated Verification and Production Rollout

**Files:**
- Modify deployment environment only: production Compose or service environment must receive a freshly generated `BUSINESS_PASSWORD_ENCRYPTION_KEY`; do not add it to repository files.

**Interfaces:**
- Production passes the dedicated base64url key as an environment variable to the API container.
- Existing bcrypt values remain usable for public registration and display reset-required in admin UI until reset.

- [ ] **Step 1: Run the full local quality gate before deployment**

Run: `npm test && npm run lint && npm run build:all && npm audit --omit=dev --audit-level=moderate`  
Expected: all test suites pass, TypeScript passes, both client/server builds succeed, and audit exits 0.

- [ ] **Step 2: Verify browser-level behavior locally or against the staged deployment**

```text
1. Sign in as the super administrator.
2. Create/reset one event and one exhibitor business password.
3. Refresh; click "显示当前商务密码" and confirm the exact value is returned.
4. Copy it, then close the editor and confirm it is hidden after reopen/refresh.
5. Verify an untouched bcrypt password reports reset-required without returning a value.
6. Open ticket management and confirm a selfie avatar loads with no broken image request.
7. Upload a profile avatar, refresh, and confirm the URL is `/api/images/avatar_...` and the image persists.
8. Copy the exhibitor portal link and open it in a new browser context.
```

- [ ] **Step 3: Deploy with backup and verify production health**

Run on server: `docker compose up -d --build && docker compose ps && curl -fsS http://127.0.0.1:60021/api/health`  
Expected: the API and web containers are healthy, and health returns `{"ok":true}`. Create a timestamped `/opt/Verify-backups/` backup before replacing the running release.

- [ ] **Step 4: Run post-deploy HTTP and UI smoke checks**

```text
Confirm the public root, a valid portal path, image upload, protected ticket image, login, and reveal endpoint authorization behavior.
Confirm a non-super-admin receives no password and `/api/state` still contains only the password mask.
```
