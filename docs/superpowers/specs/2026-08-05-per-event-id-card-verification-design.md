# Per-Event ID Card Verification Design

**Date:** 2026-08-05  
**Project:** Verify  
**Decision status:** Conversational design approved; written specification awaiting final user review

## 1. Context

Verify accepts a person's name and identity document in several administrative and public workflows. The project may later use Tencent Cloud FaceID `IdCardVerification` to verify that a mainland Chinese identity-card number and name are authentic and consistent.

The integration must be prepared now without changing existing production behavior before credentials are configured and an activity explicitly enables verification. When enabled, verification should happen while the user fills a form, one row at a time, so the user can continue entering later rows while earlier rows are being checked.

## 2. Goals

- Control Tencent verification independently for each activity.
- Keep verification disabled by default for every existing and new activity.
- Verify only mainland Chinese identity cards; retain local validation for passports and Hong Kong, Macao, and Taiwan documents.
- Start verification as soon as a complete name and locally valid identity-card number are available.
- Let each row progress independently through checking, verified, and failed states.
- Prevent stale responses from overwriting a row after the user edits it.
- Let final writes trust only server-signed, short-lived verification receipts.
- Cover exhibitor, attendee, sign-in, ticket, ticket import, and currently available public creation boundaries.
- Never wait for Tencent Cloud while holding the MySQL `app_state` row lock.
- Make disabling an activity's verification switch immediately restore local-format-only behavior.
- Keep credentials and full identity information out of browser bundles, URLs, audit text, application logs, and metrics.

## 3. Non-Goals

- No face image, liveness, OCR, mobile-carrier, or bank-card verification.
- No Tencent request for passports or Hong Kong, Macao, and Taiwan documents.
- No automatic paid re-verification of historical records when an activity is enabled.
- No Tencent request during ticket lookup, exhibitor login, check-in, scanning, status polling, QR refresh, or record export.
- No unprotected general-purpose public endpoint that can be used to spend the Tencent account balance.
- No storage of Tencent SecretId or SecretKey in `app_state` or browser-visible settings.

## 4. Chosen Architecture

### 4.1 Activity configuration

Each event may contain this server-enforced field:

```ts
identityVerificationEnabled?: boolean
```

Missing and false values both mean disabled. No startup migration writes false values into existing events.

The event creation and editing interface shows an `身份证二要素核验` switch. Only a `super_admin` may change it. Other accounts may see the current state where useful but cannot change it in the UI or through a crafted full-state request.

The server rejects an attempt to enable the switch unless the Tencent provider and receipt-signing secret are both configured. Disabling remains available even when the provider is unhealthy or credentials have become invalid.

### 4.2 Provider interface

Business flows depend on an internal interface rather than Tencent SDK types:

```ts
type IdentityVerificationOutcome =
  | 'verified'
  | 'mismatched'
  | 'invalid_id'
  | 'invalid_name'
  | 'not_found'
  | 'unavailable';

type IdentityVerificationResult = {
  outcome: IdentityVerificationOutcome;
  requestId?: string;
  verifiedAt?: string;
};

interface IdentityVerificationProvider {
  readonly name: 'disabled' | 'tencent_faceid';
  readonly configured: boolean;
  verify(input: { name: string; idNumber: string }, signal: AbortSignal): Promise<IdentityVerificationResult>;
}
```

Two implementations are required:

- `DisabledIdentityVerificationProvider`: never calls a network service.
- `TencentFaceIdVerificationProvider`: uses the reviewed product-specific `tencentcloud-sdk-nodejs-faceid` package and the `2018-03-01` FaceID client.

Tencent result mapping is fixed:

| Tencent result | Internal outcome | Writable receipt |
| --- | --- | --- |
| `0` | `verified` | Yes |
| `-1` | `mismatched` | No |
| `-2` | `invalid_id` | No |
| `-3` | `invalid_name` | No |
| `-5` | `not_found` | No |
| `-4`, `-6`, `-7`, SDK error, timeout | `unavailable` | No |

The adapter has an eight-second request timeout. Callers never see raw SDK errors or credentials.

### 4.3 Environment configuration

The server reads only environment variables:

```text
IDENTITY_VERIFICATION_PROVIDER=disabled|tencent_faceid
IDENTITY_VERIFICATION_RECEIPT_SECRET=<independent high-entropy secret>
IDENTITY_VERIFICATION_TIMEOUT_MS=8000
TENCENTCLOUD_SECRET_ID=<server-only credential>
TENCENTCLOUD_SECRET_KEY=<server-only credential>
```

Production defaults to `disabled`. The Compose file passes variables through without containing values. `.env.example` documents names and safe generation requirements but never contains usable secrets.

The SDK runs only in the server build. It is never imported by browser code.

## 5. Client Verification State Machine

Every editable identity row uses a shared client controller with these states:

```text
local_only -> no remote request, local format rules apply
idle       -> name or ID card is incomplete
checking   -> one current server request is active
verified   -> receipt matches the current normalized name and ID card
failed     -> Tencent gave a definite negative result
unavailable-> provider could not produce an authoritative result
```

The trigger rules are:

1. Do not request while a Chinese input method is composing the name.
2. Require a non-empty normalized name and a locally valid `idcard` number.
3. Start after 600 ms without edits, or immediately when the name or ID field loses focus.
4. Limit the browser to four concurrent identity-verification requests.
5. Assign each row a stable `clientRef` and each attempt a monotonically increasing generation.
6. Abort the previous request when the name, document type, ID number, or activity changes.
7. Ignore a response unless its generation and normalized subject still match the current row.
8. Any edit to name or ID clears the previous receipt before starting another request.
9. Changing from `idcard` to another document type transitions immediately to `local_only`.

The UI shows compact row-level feedback:

- `正在核验身份…` with a spinner for `checking`.
- `身份信息已通过` for `verified`.
- A specific corrective message for `mismatched`, `invalid_id`, `invalid_name`, or `not_found`.
- `核验服务暂不可用；管理员可关闭当前活动的身份核验` for `unavailable`.

Users may continue editing other rows during every state. If final submit is pressed while rows are still checking, the submit button shows `等待剩余 N 项核验` and automatically continues only after all non-empty rows are verified. A failed row keeps the draft intact and focuses or scrolls to the first failed row.

## 6. Verification Endpoints and Receipts

### 6.1 Authenticated administrative endpoint

```text
POST /api/events/:eventId/identity-verifications
```

It requires an active authenticated user with write access to the requested business area. The request contains at most 50 subjects:

```ts
{
  context: 'exhibitor' | 'signee' | 'ticket' | 'ticket_import';
  subjects: Array<{
    clientRef: string;
    name: string;
    idType: IDType;
    idNumber: string;
  }>;
}
```

The response preserves `clientRef` and gives an independent outcome for every subject. Only verified mainland identity cards receive a receipt.

### 6.2 Exhibitor-session endpoint

```text
POST /api/public/events/:eventId/exhibitor-identity-verifications
```

It requires the existing valid exhibitor session token and binds every receipt to that session's event and exhibitor. It cannot be used before the business password and exhibitor identity have established the session. The existing attendee capacity bounds the maximum distinct subjects that the session can verify.

### 6.3 Receipt format

A receipt is an opaque, HMAC-signed token containing no plaintext name or identity-card number. Its signed claims include:

- receipt format version;
- event ID;
- actor binding (`user:<id>` or a server HMAC of the exhibitor session ID);
- HMAC digest of the normalized name and identity-card number;
- provider name;
- verification timestamp;
- expiration timestamp.

The receipt expires after 15 minutes. It may be reused for the same actor, event, and subject during that window so an exhibitor and its duplicate main-signee representation do not cause two paid calls. It cannot authorize a different identity or a different activity.

Receipts are transient request data. The server strips them before writing `app_state`.

### 6.4 Server-authored verification metadata

When a verified identity is persisted, the server may attach:

```ts
identityVerification?: {
  status: 'verified';
  provider: 'tencent_faceid';
  verifiedAt: string;
}
```

The server ignores client-authored metadata. Unchanged verified identities do not require another paid request. Changing the name, identity-card number, or document type invalidates the old metadata and requires a new receipt when the activity remains enabled.

Existing unverified records remain valid until their name or identity document is changed. Disabling and later re-enabling an activity does not rewrite historical data or automatically generate paid requests.

## 7. Business-Flow Coverage

### 7.1 Event exhibitor management

- Creating or editing an exhibitor triggers verification for the contact name and ID card.
- Saving the exhibitor and its `主填写人` signee uses one receipt for the same normalized subject.
- The atomic exhibitor import validates local format and duplicates first, then verifies ID-card rows in chunks, and saves only after all rows pass.
- A row reports its original spreadsheet row number on failure.

### 7.2 Exhibitor portal attendees

- Each manual attendee row verifies independently through the exhibitor-session endpoint.
- CSV/XLSX attendee rows enter the same client queue after parsing.
- Existing attendee, capacity, and duplicate checks run before paid calls where possible and are repeated under the final database lock.
- The final `/api/public/exhibitor-submit` route requires matching receipts for every new or identity-changed mainland ID-card attendee while the event is enabled.

### 7.3 Sign-in management

- Adding or editing a signee uses the authenticated endpoint.
- Status-only changes such as checking in or reverting check-in never cause identity verification.
- Deletion never causes identity verification.

### 7.4 Ticket management

- Administrative ticket add and identity edits verify as soon as name and ID card are complete.
- Phone, date, entry mode, and photo remain editable while verification runs.
- Ticket import verifies locally valid rows in chunks of at most 50, with a shared client progress indicator and server concurrency control.
- The current ticket import remains all-or-nothing. Failed rows can be corrected or removed before persistence.
- Unchanged ticket identities are not re-verified during unrelated edits.

### 7.5 Public ticket behavior

The current Guest Portal only looks up an already-created ticket. Lookup, photo upload, status checks, QR refresh, and check-in therefore do not call Tencent.

The existing server-side `/api/public/guest-ticket` creation route has no corresponding browser creation flow. To preserve defense in depth, when an event is enabled that route performs one synchronous provider check after local/rate-limit validation and before opening the database transaction. It does not expose a reusable anonymous pre-verification endpoint.

If a public self-registration UI is added later, immediate pre-verification requires a server-issued, rate-limited anti-abuse challenge before the public precheck endpoint can exist. This future endpoint is outside the present UI scope.

## 8. Final Write Enforcement

Client feedback is never the authority. Every write boundary enforces the latest activity configuration.

For authenticated full-state saves:

1. The client sends transient receipts with new or changed records.
2. The server determines which identity fields the refreshed user is allowed to write.
3. Under the existing state lock, it compares incoming and current server state.
4. If the latest activity has verification enabled, every new or changed mainland ID-card subject must have a valid matching receipt or unchanged server-authored verification metadata.
5. The server authors verification metadata and strips receipts before persistence.
6. Non-super-admin attempts to alter `identityVerificationEnabled` are discarded or rejected without affecting other fields.

For dedicated public and import routes:

1. Perform local validation, session/authentication, capacity, and obvious duplicate checks without a database lock.
2. Perform provider verification or validate receipts without a database lock.
3. Open the transaction and read the latest state with `FOR UPDATE`.
4. Re-check activity existence, latest toggle value, ownership/session, capacity, duplicates, and receipt binding.
5. If the switch was disabled while verification was in progress, use local validation and allow the latest request to proceed without requiring a receipt.
6. If the switch was enabled after an unverified request began, return a safe conflict response so the client refreshes policy and verifies before retrying.
7. Persist once only after every check succeeds.

No network call to Tencent Cloud may appear inside `withTransaction` or between `readStateLocked` and `writeStateLocked`.

## 9. Bulk Verification and Resource Bounds

- Local format, required-field, duplicate, activity, and capacity validation runs before remote calls.
- Browser batch size: at most 50 subjects per request.
- Browser concurrency: at most four requests.
- Server Tencent concurrency: at most eight calls per process.
- Server aggregate outbound rate: capped below 80 calls per second per process, leaving margin below Tencent's documented default limit.
- Existing business limits remain authoritative: exhibitor import 500, attendee capacity at most 200 per exhibitor, and ticket import 1000.
- The server counts subjects, not only HTTP requests, for rate limiting.
- In-memory successful-result cache lifetime: 15 minutes, keyed by an HMAC digest rather than plaintext PII.
- Cache entries and receipts disappear safely on restart; a restart may require re-verification but cannot turn an unverified identity into a verified one.

## 10. Activity Switch Changes During Editing

- Switching off publishes the normal live state update. Clients abort or ignore active checks and move relevant rows to `local_only`.
- Switching on publishes the update and triggers checks for complete locally valid ID-card rows.
- If live refresh cannot arrive, final server enforcement still uses the latest toggle and returns a conflict that causes a policy refresh.
- A provider outage never prevents a super administrator from disabling the switch.
- A provider outage does prevent new or identity-changed ID-card records from being saved while the switch remains enabled.

## 11. Privacy, Security, and Audit

- All Tencent calls use HTTPS through the official server SDK.
- SecretId, SecretKey, and receipt secret are server environment variables only.
- Request bodies are never logged.
- Identity values are never placed in URLs, query strings, metric labels, audit descriptions, or provider error messages.
- Application logs may record only event ID, internal outcome, latency bucket, and Tencent RequestId.
- Toggle changes are audited with event ID/name, actor, timestamp, and enabled/disabled value.
- Verification successes and failures contribute only aggregate counters and latency metrics.
- The public exhibitor endpoint requires a valid exhibitor session and retains existing IP/session rate limits.
- Authenticated endpoints refresh the stored user and permissions before authorizing a verification request.
- The provider adapter returns safe internal outcomes; raw Tencent errors never reach the browser.
- Incoming `identityVerification` metadata and receipts are treated as untrusted and normalized or removed at the server boundary.

## 12. Failure Messages

| Outcome | User-facing behavior |
| --- | --- |
| `verified` | Green success state and short-lived receipt |
| `mismatched` | `姓名与身份证号码不一致，请检查后重试` |
| `invalid_id` | `身份证号码未通过权威校验，请检查号码` |
| `invalid_name` | `姓名格式未通过权威校验，请检查姓名` |
| `not_found` | `权威库中未查询到该身份证记录，请联系管理员核实` |
| `unavailable` | `身份核验服务暂不可用；可稍后重试或由管理员关闭当前活动的身份核验` |
| Expired receipt | Clear verified state and automatically request again |
| Latest policy became enabled | Refresh activity policy, verify, then retry |

Draft form data remains present after every failure.

## 13. Compatibility and Rollout

1. Add the provider interface, disabled provider, receipt policy, and tests without enabling any activity.
2. Add event-level server enforcement and UI switch with default false.
3. Add shared client row controller and integrate each administrative and exhibitor flow.
4. Add Tencent adapter and server-only SDK dependency.
5. Add Compose and example environment-variable names without adding credentials.
6. Run focused red-green tests, the complete suite, lint, browser build, server build, and mobile/desktop browser checks.
7. Take a complete production backup and deploy with all event switches effectively false.
8. Verify that no Tencent request occurs, all existing business counts/hashes remain unchanged, and the ControlMaster remains open.
9. A later credential-installation change must be separately backed up and verified. Enabling the first real event should start with a controlled test identity and confirmed billing/console observations.

The initial deployment is behavior-preserving because provider mode and every event flag are disabled. No existing database record needs migration.

## 14. Test Strategy

### Provider and receipt tests

- Every Tencent result code maps to the intended safe outcome.
- Timeout and SDK errors map to `unavailable` without leaking raw details.
- Receipt validation binds actor, event, normalized subject, provider, and expiration.
- Tampered, expired, cross-event, cross-user, cross-session, and changed-subject receipts fail.
- Receipts and cache keys contain no plaintext name or ID number.

### Server enforcement tests

- Disabled events make zero provider calls and preserve current local validation.
- Non-ID-card documents make zero provider calls.
- Enabled event writes reject missing or invalid receipts.
- Unchanged verified identities do not call the provider again.
- Name, ID number, or document-type changes invalidate prior verification.
- Non-super-admins cannot toggle event verification.
- Provider-unconfigured events cannot be enabled but can be disabled.
- Every exhibitor, signee, ticket, import, and public creation boundary is covered.
- Ticket lookup, exhibitor login, check-in, QR, scan, photo, delete, export, and status-only changes make zero provider calls.
- Provider calls occur outside locked transactions.
- Bulk failures preserve all-or-nothing writes and report correct row references.

### Client tests

- Debounce starts once after a complete subject.
- Blur starts immediately.
- IME composition does not trigger partial-name requests.
- Editing aborts and invalidates previous results.
- Stale responses cannot overwrite a newer row generation.
- Independent rows can check concurrently.
- Submit waits for checking rows and proceeds automatically only when all pass.
- Closing the activity switch changes rows to local validation without a provider request.
- Ticket, exhibitor, attendee, sign-in, and import interfaces expose the same clear statuses.
- Mobile fields and messages stay touch-safe and within the viewport.

### Production verification

- Full automated suite, TypeScript lint, Vite build, and server build pass.
- Production assets and both internal health endpoints return 200; public health remains intentionally 404.
- Container remains healthy, non-root, read-only, localhost-bound, and free of new error logs.
- All event flags remain false or absent after deployment.
- Existing business-data counts and state hash remain unchanged.
- No Tencent credential value or identity subject appears in built browser assets, container inspection output, or logs.
- SSH ControlMaster remains running.

## 15. Acceptance Criteria

- With an activity disabled, every current identity workflow behaves exactly as before and no Tencent call occurs.
- With an activity enabled and provider configured, each complete ID-card row starts one debounced asynchronous verification while other rows remain editable.
- A row is treated as verified only for the exact current name and ID card.
- Final writes cannot bypass verification with modified browser code or forged metadata.
- Gift-ticket add, edit, import, and protected public creation boundaries enforce the same rule.
- Disabling the activity immediately restores local-format-only writes, including during a provider outage.
- No Tencent network wait holds the global state transaction lock.
- Secrets and plaintext identity values do not leak through URLs, logs, audits, metrics, or browser bundles.
- Existing production behavior and data remain unchanged until credentials are configured and an activity is explicitly enabled.
