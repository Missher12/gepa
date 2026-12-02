# Verify Version History

The public release name uses `V<major>.<minor>`.

- Increase the major number when a release adds a new product capability or workflow.
- Increase the minor number for page adjustments, visual polish, compatibility fixes, performance corrections, and fixes that preserve the existing workflow.
- The machine-readable npm version uses the equivalent three-part form, such as release `V14.1` becoming `14.1.0` in `package.json`.
- Historical source lives on `archive/production-snapshots`. It excludes real `.env` files, credentials, databases, uploaded images, generated output, and deployment-transfer staging directories.
- Historical releases are retained for audit and rollback research. Only the latest release on `main` is approved for new production deployments.

| Version | Source date (CST) | Classification | Summary |
| --- | --- | --- | --- |
| V1.0 | 2026-07-15 13:56 | Baseline | Oldest recoverable production source snapshot. |
| V2.0 | 2026-07-15 14:21 | Feature | Administrator password and media management. |
| V2.1 | 2026-07-15 15:30 | Update | Guest credential and Settings presentation polish. |
| V3.0 | 2026-07-24 16:37 | Feature | Global search, mobile quick operations, and deployment hardening. |
| V4.0 | 2026-07-27 11:59 | Feature | Event workflow, expiry, XLSX import, and coordinated saves. |
| V5.0 | 2026-07-30 01:45 | Feature | Permission enforcement, cascades, verification codes, and mobile workflow. |
| V6.0 | 2026-08-01 12:00 | Feature | Verification-record cleanup workflow. |
| V6.1 | 2026-08-01 12:47 | Update | Scan cleanup confirmation and compatibility corrections. |
| V7.0 | 2026-08-03 17:05 | Feature | Public-production security hardening and login throttling. |
| V7.1 | 2026-08-03 17:22 | Update | Rate-limit correction. |
| V8.0 | 2026-08-03 17:47 | Feature | Dynamic guest credential and screenshot-replay hardening. |
| V8.1 | 2026-08-03 18:11 | Update | Guest credential presentation correction. |
| V8.2 | 2026-08-03 20:09 | Update | QR timing and watermark redesign. |
| V8.3 | 2026-08-03 22:02 | Update | Mobile form sizing corrections. |
| V8.4 | 2026-08-03 22:29 | Update | Country-code field overflow correction. |
| V8.5 | 2026-08-03 23:23 | Update | First-visit login icon correction. |
| V8.6 | 2026-08-04 10:05 | Update | State-save payload performance correction. |
| V9.0 | 2026-08-04 21:30 | Feature | Exhibitor ownership, bulk import, and Settings layout. |
| V9.1 | 2026-08-05 09:49 | Update | Exhibitor source-account provenance presentation. |
| V9.2 | 2026-08-05 11:04 | Update | Exhibitor mobile action visibility corrections. |
| V10.0 | 2026-08-05 12:03 | Feature | Bulk exhibitor deletion and source badges. |
| V10.1 | 2026-08-05 12:56 | Update | Desktop exhibitor action redesign. |
| V11.0 | 2026-08-05 19:19 | Feature | Badge assignment policy and mobile Settings corrections. |
| V12.0 | 2026-08-05 21:53 | Feature | Per-event identity-verification engine. |
| V12.1 | 2026-08-05 22:20 | Update | Ticket identity-verification integration corrections. |
| V12.2 | 2026-08-05 22:39 | Update | Administration layout polish. |
| V13.0 | 2026-08-05 23:32 | Feature | Identity-verification Settings and configuration control. |
| V13.1 | 2026-08-05 23:45 | Update | Identity-verification control styling correction. |
| V14.0 | 2026-08-06 00:20 | Feature | Encrypted managed secrets and live runtime reconfiguration. |
| V14.1 | 2026-08-06 | Update | Managed-secret safety corrections and formal source/version history. |
| V15.0 | 2026-08-06 11:03 | Feature | Secure Tonggao access-control delivery, event mapping, revocation, retry, logs, and responsive Settings controls. |
| V15.1 | 2026-08-06 12:18 | Update | Unified every Settings module with the preference-page header, responsive action wrapping, and visible named member actions. |
| V15.2 | 2026-08-06 13:34 | Update | Removed overlay-style sticky Settings headers so scrolling content and action buttons never render underneath them. |
| V15.3 | 2026-08-06 14:08 | Update | Rebuilt Tonggao event-card actions as an equal-width responsive grid and separated delivery descriptions from their dedicated switches. |
| V15.4 | 2026-08-06 16:05 | Update | Replaced Tonggao switch knob positioning with a clipped normal-flow layout so knobs cannot escape their tracks. |
