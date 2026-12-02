# Tonggao Access-Control Delivery Design

**Date:** 2026-08-06  
**Project:** Verify  
**Decision status:** Approved for implementation by the user on 2026-08-06

## 1. Context

Verify already collects exhibitor contacts, registered attendees, administratively created or imported attendees, tickets, and public guest-ticket registrations. Mainland identity cards may be verified through the existing per-event Tencent identity-verification flow. Passports and Hong Kong, Macao, and Taiwan documents use local format validation only.

The next integration sends eligible people to Tonggao's access-control data service. Collection and access release are deliberately separate: people may register and verify before an event, while a super administrator chooses the later date on which to open that event's access-control delivery. Opening the switch backfills eligible historical people and then keeps new eligible people synchronized automatically.

The vendor documentation exposes:

- a signed `POST /api/badge/push` endpoint for badge and ticket delivery, accepting at most ten records per request;
- a signed `POST /api/badge/face/update` endpoint for later face-image changes;
- HTTP responses whose business success is represented by `succ=true` and `code=0`;
- callback-style gate/print write-off and ticket-verification interfaces that require a customer-provided URL;
- no project-list endpoint from which Verify can discover Tonggao `ProjectId` values.

The supplied vendor credentials are operational secrets. Their values must never appear in this specification, source control, browser storage, application logs, audit details, test snapshots, terminal output, or deployment archives.

## 2. Goals

- Add a super-administrator-only `Settings -> Access Control` module.
- Store Tonggao AppId and AppSecret encrypted on the server.
- Bind each Verify event to a manually entered Tonggao `ProjectId`.
- Keep access delivery disabled for every existing and new event by default.
- Make event-registration people the primary delivery population.
- Support ticket and public guest-ticket delivery with a separate per-event option that is disabled by default.
- Collect first, then let a super administrator open delivery manually on the intended date.
- Backfill all eligible historical people when delivery is opened.
- Automatically deliver people who become eligible after the switch is open.
- Provide a manual supplement/retry entry point without creating duplicate Tonggao people.
- Synchronize identity changes, face changes, and deletions after an initial successful delivery.
- Persist delivery state and attempt history so a container restart cannot lose work.
- Keep Tonggao latency and outages outside user-facing save transactions.
- Show which deliveries are waiting, successful, retrying, failed, or invalidated.
- Preserve every existing registration, identity-verification, ticket, scanning, export, and authorization behavior.

## 3. Non-Goals

- No automatic calendar scheduler in the first release. The administrator opens an event manually on the intended date.
- No Tonggao project discovery because the provided API has no project-list endpoint.
- No implementation of gate write-off callbacks, print callbacks, or Tonggao-to-Verify ticket verification in the first release.
- No change to Verify's current QR-code validation or local check-in behavior.
- No attempt to remotely verify passports or Hong Kong, Macao, and Taiwan documents through Tencent.
- No direct browser-to-Tonggao request.
- No synchronous Tonggao request inside a registration, import, state-save, or deletion transaction.
- No general-purpose arbitrary outbound-URL configuration.

## 4. Chosen Architecture

Use a durable MySQL outbox plus one bounded background worker in the existing server process.

The alternatives were rejected for these reasons:

- Direct push during save would delay registration, couple data integrity to a third-party outage, and conflict with collect-first release.
- Periodic full-state scanning would repeatedly traverse private data, complicate deletion detection, waste resources, and make exact delivery state ambiguous.

The outbox design separates four facts:

1. Verify accepted and persisted a person.
2. The person is eligible for access delivery.
3. The local event is currently open for delivery.
4. Tonggao accepted a particular revision of the person.

Only fact 4 is represented as `succeeded`. A locally saved or verified person is never shown as delivered merely because the work was queued.

## 5. Eligibility and Canonical People

### 5.1 Identity-document rules

- `idcard`: eligible only when server-authored `identityVerification.status` is `verified` with provider `tencent_faceid`.
- `passport`: eligible immediately after local validation and successful persistence.
- `hk_macau_taiwan`: eligible immediately after local validation and successful persistence.
- Missing, malformed, or unsupported document types are not eligible.

The access-control switch does not weaken the existing identity-verification write boundary. It consumes only the authoritative persisted result.

### 5.2 Event-registration population

The primary population includes:

- exhibitor main contacts;
- attendee records submitted through the exhibitor portal;
- attendee records created in administration;
- attendee records created through batch exhibitor import.

Verify currently may represent an imported exhibitor main contact both on the exhibitor and as a `Signee` with role `主填写人`. Delivery canonicalization must prevent this from becoming two Tonggao people:

- an exhibitor main contact uses canonical key `exhibitor:<exhibitorId>:main`;
- a signee whose exhibitor, normalized identity, and main-contact role match that exhibitor is treated as the same canonical person and is not delivered separately;
- every other attendee uses canonical key `signee:<signeeId>`.

### 5.3 Ticket population

The optional ticket population includes:

- tickets created by administrators;
- tickets created through import;
- public self-registered guest tickets.

It uses canonical key `ticket:<ticketId>`. Ticket delivery requires both the event master access switch and the event ticket-delivery option. The ticket option defaults to false.

## 6. Configuration and Permissions

### 6.1 Global credential configuration

Only `super_admin` may read configuration status, save credentials, clear credentials, or test connectivity.

The browser sends new AppId and AppSecret values only on an explicit save. Successful responses return booleans and masked status, never either secret. The inputs clear immediately after a successful save and are excluded from browser caches and local storage.

Credentials use a dedicated encrypted table and a dedicated AES-256-GCM context derived from the existing server-managed root key. Encryption domains must differ from Tencent identity-verification secrets even if the same root key is used.

The server allowlists the Tonggao HTTPS origin. The base URL cannot be edited through the UI.

### 6.2 Per-event configuration

Each event has a dedicated database row containing:

- local event ID;
- Tonggao `ProjectId`;
- master access-delivery switch, default false;
- ticket-delivery switch, default false;
- optional Tonggao permission codes;
- configuration revision and audit timestamps.

The master switch cannot be enabled unless credentials are configured and a non-empty bounded `ProjectId` has been saved. The ticket option may be prepared while the master is off, but it causes no delivery until the master is on.

All configuration changes refresh the current authenticated user from the database and require `super_admin`; a crafted full-state request cannot alter dedicated Tonggao tables.

## 7. Database Model

All tables are additive and initialized with `CREATE TABLE IF NOT EXISTS`.

### 7.1 `tonggao_secret_config`

One encrypted row:

- `id` fixed to 1;
- `appid_ciphertext`;
- `appsecret_ciphertext`;
- `updated_at`.

### 7.2 `tonggao_event_config`

- `event_id` primary key;
- `project_id`;
- `delivery_enabled`;
- `ticket_delivery_enabled`;
- `permission_codes_json`;
- `revision`;
- `reconcile_requested_at`;
- `updated_by_user_id`;
- `created_at`, `updated_at`.

Deleting a Verify event disables its configuration and creates cancellation work for successfully delivered canonical people before the row is retired.

### 7.3 `tonggao_delivery_job`

- opaque job ID;
- event ID;
- canonical subject kind and subject ID;
- stable provider `Code` containing no identity number;
- snapshot of the destination `ProjectId` for this exact operation;
- action: `upsert`, `face_update`, or `cancel`;
- source revision hash;
- status: `pending`, `sending`, `retry_wait`, `succeeded`, `failed`, or `cancelled`;
- attempt count and next-attempt time;
- claim owner and claim expiry;
- latest safe error code/message;
- latest Tonggao request ID;
- created, updated, started, and completed timestamps.

A unique constraint on event, canonical subject, action, and source revision makes enqueue idempotent. An additional current-delivery index makes reconciliation and UI filters bounded.

The job stores identifiers and delivery metadata, not a duplicate plaintext person payload. The worker loads the latest authorized person from `app_state` immediately before an upsert. A cancellation job requires only the stable provider `Code` and its destination-project snapshot, so deletion does not require retaining deleted PII. Keeping the project snapshot also ensures a later `ProjectId` change can cancel the old project rather than accidentally targeting the new one.

### 7.4 `tonggao_delivery_attempt`

Append-only bounded operational history:

- attempt ID and job ID;
- attempt number;
- outcome and safe provider code;
- Tonggao request ID;
- duration;
- created timestamp.

No request body, AppSecret, signature, full identity number, phone number, face URL, SQL, driver message, or raw provider response is stored.

Retention defaults to 90 days for attempts while the latest job summary remains available. Cleanup runs in small batches and is itself audited only by aggregate count.

## 8. Stable Identity, Revisions, and Idempotency

The provider `Code` is derived from a versioned HMAC of the local event ID and canonical key, then encoded to a conservative bounded identifier. It never contains an identity number, phone number, name, email, or raw database ID.

The source revision hash covers only fields that affect Tonggao delivery:

- canonical identity and document type;
- display name and phone;
- badge or ticket number;
- exhibitor/company and booth information;
- event validity dates;
- entry mode;
- face-image reference revision;
- project mapping and permission codes.

Unrelated edits do not enqueue another delivery. A changed relevant field creates a new `upsert` revision with the same provider `Code`, so Tonggao updates the same person rather than creating a duplicate.

Manual supplement operations reconcile desired state against successful revisions. They enqueue only missing, failed, stale, or explicitly selected revisions. A forced resend uses the same `Code` and records the actor and reason.

## 9. Outbox Creation Boundaries

Relevant state mutations calculate outbox changes inside the same MySQL transaction as the authoritative business write, after all server validation but before commit:

- public exhibitor attendee submission;
- public guest-ticket creation;
- exhibitor batch import;
- authenticated full-state saves that add, change, or delete exhibitors, signees, or tickets;
- attendee or ticket photo changes that affect the Tonggao face field;
- event deletion and exhibitor bulk deletion.

No network request occurs in those transactions.

Contract tests enumerate every relevant `writeStateLocked` call site and fail if a future person mutation bypasses outbox reconciliation. Unrelated writes such as user-profile changes, check-in status, QR refresh, audit writes, and settings-image saves do not enqueue Tonggao work.

When the event master switch is off, the business write remains unchanged and no network work is claimable. Eligibility is computed from authoritative state when the event is opened or manually reconciled. This prevents a large dormant job table while preserving exact backfill behavior.

## 10. Opening, Closing, and Backfill

Opening an event does not synchronously loop through all people in the settings request. It atomically updates the event configuration and sets `reconcile_requested_at`. The worker then scans only that event in bounded chunks and creates jobs for eligible canonical people.

The UI immediately shows `Backfill queued` with live counters. Existing successful current revisions are skipped. Historical failed or stale revisions are re-enqueued according to policy.

After opening:

- new eligible people enqueue automatically;
- identity changes enqueue an upsert automatically;
- face changes enqueue the documented face update after the base person exists;
- deletions enqueue cancellation automatically;
- event-registration people always participate;
- tickets participate only when the ticket option is enabled.

Closing the master switch prevents the worker from claiming new `upsert` or `face_update` jobs for that event. An already transmitted HTTPS request may finish and records its result. Reopening resumes pending work and performs a fresh reconciliation so no eligible person is missed.

Cancellation work caused by a person/event deletion, ticket-delivery disable, or `ProjectId` migration remains claimable even when normal delivery is closed. Otherwise a locally revoked person could remain active at Tonggao indefinitely. Cancellation still pauses safely when credentials are unavailable.

Disabling ticket delivery creates cancellation work for successfully delivered tickets while leaving event-registration people active. Changing `ProjectId` requires explicit confirmation because it cancels the old mapping and backfills the new project.

## 11. Worker State Machine and Retry Policy

One worker loop runs in the existing server process with bounded concurrency. Database claims use a short transaction and claim expiry so crashed `sending` jobs recover safely.

The transition model is:

```text
pending -> sending -> succeeded
                   -> retry_wait -> sending
                   -> failed
succeeded -> pending(new revision)
succeeded -> pending(cancel)
```

Rules:

- Ticket/badge requests contain at most ten people, matching the vendor limit.
- Worker concurrency starts at two outbound requests and remains configuration-bounded.
- Connection and response timeout is eight seconds.
- Success requires an HTTP 2xx response, `succ === true`, and `code === 0`.
- A body parse error, timeout, connection reset, HTTP 429, or HTTP 5xx is retryable.
- Authentication/signature failures, invalid AppId/ProjectId, malformed person fields, and other deterministic business failures are terminal until configuration or person data changes, or an administrator explicitly retries.
- Retry delays are one minute, five minutes, thirty minutes, and two hours, with bounded jitter.
- The default maximum is six attempts; later attempts remain manual.
- Opening, closing, or saving settings never waits for the worker.
- Immediately before an upsert or face update, the worker reloads the canonical person and recomputes its source revision. If the person disappeared, became ineligible, moved project, or changed revision after the job was queued, the old job is marked superseded and the correct current upsert or cancellation is reconciled. An old revision can never be reported as the success of newer data.

## 12. Tonggao Adapter and Field Mapping

All vendor details live behind a server-only `TonggaoAccessProvider` interface. The application never constructs signatures in React code.

For each request the adapter creates a cryptographically random nonce, current timestamp, and the vendor-mandated MD5 signature over AppId, AppSecret, timestamp, and nonce. The weak primitive is isolated because it is mandated by the vendor protocol; HTTPS, strict host allowlisting, no redirects, bounded timestamps, and secret redaction remain mandatory.

Core mapping:

| Tonggao field | Verify source |
| --- | --- |
| `Code` | stable non-PII provider code |
| `UserCode` | attendee badge number or ticket number |
| `ProjectId` | event configuration |
| `Name` | canonical person name |
| `IDType` | localized Verify document type |
| `IDCard` | authoritative persisted document number |
| `Type` | event attendee or ticket category |
| `Mobile` | normalized local phone field |
| `CompanyName` | exhibitor name when available |
| `Booths` | exhibitor booth number when available |
| `Face` | empty or short-lived same-origin signed photo URL |
| `RegTime` | source creation time when available |
| `StartDate`, `EndDate` | event business dates and timezone |
| `Permissions` | optional event permission-code configuration |
| `DataSource` | fixed bounded Verify identifier |
| `Data` | versioned non-sensitive integration metadata only |

Undocumented optional fields remain omitted rather than guessed. Ticket entry limits are not mapped to vendor `Limit` fields until the vendor contract confirms their semantics. Verify's own single/multiple-entry behavior remains authoritative.

Cancellation uses the vendor's documented/example cancellation marker with the same stable `Code`. A mock-mode contract check must confirm the exact payload before live cancellation is enabled. If the vendor does not confirm cancellation semantics, cancellation jobs remain visibly failed instead of being misreported as successful.

## 13. Face-Image Delivery

The vendor requires an internet-accessible URL for face updates. Existing protected Verify photo routes must not be made public.

When an eligible person has a supported stored image, the server creates a short-lived HMAC-signed, Tonggao-audience image URL that:

- references one exact image and one provider job;
- expires quickly;
- permits only `GET` and `HEAD`;
- sends private-cache and anti-sniffing headers;
- cannot be used to enumerate other images;
- never embeds credentials or identity values;
- is logged only as a route template, never as the tokenized URL.

No photo means `Face` is empty and does not block base badge delivery. Face update runs only after the corresponding base person has succeeded.

## 14. Settings User Interface

The new module follows the repaired Settings single-scroll layout and mobile control-size rules.

### 14.1 Credential card

- provider status: unconfigured, ready, or degraded;
- masked AppId and AppSecret inputs;
- save, clear, and safe connectivity-test actions;
- explicit note that connectivity does not prove every `ProjectId` is valid;
- no secret values returned after save.

Connectivity testing uses a vendor-documented mock mode only when confirmed for the exact endpoint. Otherwise it performs local readiness checks and does not invent or submit a person.

### 14.2 Event cards

Each event card shows:

- Verify event name and dates;
- Tonggao `ProjectId` input;
- master access-delivery switch;
- ticket-delivery sub-switch, visibly default off;
- waiting, queued, successful, retrying, and failed counts;
- last successful synchronization time;
- `Manual supplement` and `View logs` actions.

Opening an event shows a confirmation with eligible counts and clarifies that delivery begins immediately in the background. Changing `ProjectId`, disabling ticket delivery, clearing credentials, or closing an active event uses a more explicit confirmation because it can create cancellation or stalled work.

### 14.3 Delivery log

Desktop uses a bounded table; mobile uses full-width cards. Filters include event, population, action, state, and date. Search accepts a name or internal badge/ticket number but never renders a full identity number.

Rows show:

- masked person identity;
- local person type;
- action and status;
- attempt count;
- safe error reason;
- Tonggao request ID;
- first, latest, and success timestamps;
- retry or supplement action when permitted.

Bulk actions operate only on the currently filtered explicit selection and require confirmation. The UI never marks a request successful optimistically.

## 15. API Surface

All endpoints require current `super_admin` authorization and existing CSRF/origin controls:

```text
GET    /api/tonggao/configuration
PUT    /api/tonggao/configuration
DELETE /api/tonggao/configuration
POST   /api/tonggao/configuration/test

GET    /api/tonggao/events
PUT    /api/tonggao/events/:eventId
POST   /api/tonggao/events/:eventId/reconcile

GET    /api/tonggao/deliveries
POST   /api/tonggao/deliveries/retry
POST   /api/tonggao/deliveries/supplement
```

Requests use bounded arrays and page sizes. Event IDs and selected job IDs are revalidated server-side. Responses expose status booleans, counts, masked identities, safe errors, and request IDs only.

The live state API does not expose Tonggao credentials or internal jobs. Event delivery flags remain in the dedicated configuration API so ordinary event-management accounts cannot spoof them through `/api/state`.

## 16. Audit, Privacy, and Security

Audit actions include:

- save or clear Tonggao credentials;
- enable or disable an event;
- change `ProjectId` or ticket-delivery state;
- run connectivity test;
- manual supplement, force resend, retry, or cancellation;
- automated retention cleanup by aggregate count.

Audit detail contains event name/ID, counts, safe state, and actor. It does not contain credentials, signatures, raw payloads, full document numbers, phone numbers, face URLs, or raw provider errors.

Additional controls:

- dedicated server-side encryption context and no browser persistence;
- fixed HTTPS origin and disabled redirects to prevent secret forwarding;
- outbound response size cap before JSON parsing;
- cryptographically random nonces and bounded clock-skew checks;
- constant redaction policy covering HTTP logs, errors, metrics, and tests;
- no raw request/response debug logging even when a provider call fails;
- provider-facing image tokens separate from existing user photo access tokens;
- administrative write rate limits and current-user refresh before authorization;
- safe database error codes rather than SQL or driver details.

## 17. Failure and Operator Behavior

| Condition | Behavior |
| --- | --- |
| Credentials absent | All event switches remain off; collection is unaffected |
| `ProjectId` absent | Event cannot be opened |
| Tonggao timeout/outage | Save succeeds; job retries in background |
| Signature/AppId failure | Jobs fail safely; settings show degraded status |
| Person field rejected | Only that canonical person fails; others continue |
| Container restart | Expired claims return to retry; successful jobs stay successful |
| Switch closed during backfill | New claims stop; in-flight response is recorded |
| Relevant person edited | New revision is queued with the same `Code` |
| Successfully delivered person deleted | Cancellation is queued automatically |
| Ticket option disabled | Delivered tickets are cancelled; attendee delivery continues |
| `ProjectId` changed | Confirm, cancel old mapping, then backfill new mapping |
| Photo unavailable | Base person may succeed; face remains empty |

## 18. Test Strategy

### 18.1 Unit tests

- signature construction with fixed non-secret fixtures;
- nonce/timestamp validation and secret redaction;
- eligibility for all three Verify document types;
- canonical main-contact/signee deduplication;
- stable provider codes and revision hashes;
- field mapping and omission of undocumented fields;
- response classification and safe errors;
- retry schedule and terminal/retryable decisions;
- face-token validation and route isolation;
- permission and configuration normalization.

### 18.2 Database and service tests

- encrypted secret round trip and wrong-context failure;
- additive table initialization;
- event defaults remain disabled;
- state write and outbox creation commit or roll back together;
- every relevant write boundary creates the expected work once;
- dormant events create no claimable network work;
- opening an event backfills in chunks;
- tickets remain excluded until their option is enabled;
- crash recovery reclaims stale jobs without duplicating success;
- deletion and `ProjectId` changes create cancellation work;
- attempt retention removes only expired attempts.

### 18.3 Provider integration tests

Use a local fake HTTPS provider to prove headers, maximum batch size ten, timeouts, malformed JSON handling, HTTP/business success rules, redaction, and retry classification. No real credential is present in the test process.

The vendor demo credential may be saved only through the production encrypted configuration flow after deployment. A real-provider check uses documented mock behavior and contains no real person data.

### 18.4 UI and browser tests

- super-admin visibility and ordinary-account denial;
- desktop and 390 x 844 mobile Settings layout with no overflow or overlapping cards;
- secret inputs clear after save and never enter browser storage;
- event switch confirmations and ticket default-off behavior;
- live counters and log filtering;
- manual supplement selection and confirmation;
- no console/page errors;
- registration and ticket saves remain responsive while Tonggao is unavailable.

### 18.5 Production invariants

Before and after deployment record:

- exact event, exhibitor, signee, ticket, verification-record, and user counts;
- normalized business-state hash excluding new dedicated integration tables;
- container health/restarts/OOM state;
- public TLS and security headers;
- unauthorized Tonggao endpoint responses;
- absence of outbound Tonggao requests while all event switches are off;
- absence of secrets in source, image, logs, audit rows, and browser storage.

## 19. Rollout and Rollback

1. Recheck `/opt/Verify`, container health, current business counts, and the existing SSH ControlMaster.
2. Create and verify a full source/image/database backup.
3. Implement and run the complete test, lint, server-build, and frontend-build suites locally.
4. Deploy additive tables, provider adapter, worker, APIs, and UI with every event disabled.
5. Verify no outbound request occurred and all existing business-state invariants remain unchanged.
6. Save the supplied demo credential through the encrypted production settings flow without printing it.
7. Run a no-person mock connectivity check only if the exact vendor endpoint documents mock support.
8. Keep every event and ticket-delivery switch disabled until the administrator intentionally configures `ProjectId` and opens it.
9. Perform intercepted browser QA and, if available, a vendor-sandbox test with synthetic identity data only.
10. Retain the rollback snapshot and keep the SSH ControlMaster open.

Rollback stops the worker and returns the prior application image/source. Additive tables remain inert and preserve job evidence; they are not destructively dropped during rollback. Because all switches default off and existing business state remains in `app_state`, rollback does not require rewriting people, tickets, or events.

## 20. Acceptance Criteria

- Ordinary collection behavior is unchanged while access delivery is off.
- A mainland identity-card person is never eligible without server-authored Tencent verification metadata.
- Passport and Hong Kong, Macao, and Taiwan documents become eligible after successful local validation and persistence.
- Opening an event backfills eligible event-registration people without blocking the settings request.
- New eligible event-registration people push automatically after opening.
- Tickets and public guest tickets remain excluded until the explicit ticket option is enabled.
- Manual supplement and retry do not create duplicate Tonggao people.
- Updates keep the same provider `Code`; deletions create cancellation work.
- HTTP 200 with `succ=false` or nonzero `code` is never reported as success.
- Failed work and attempt history survive container restart.
- No third-party call occurs while holding the `app_state` row lock.
- No credential or full private payload appears in source, response, log, audit, metric, browser storage, or test artifact.
- Settings and logs work without horizontal overflow or inaccessible actions on desktop and mobile.
- Production deployment preserves existing business counts, normalized state hash, security headers, container hardening, and all prior tests.
