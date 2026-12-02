# Scan And Ticket Mobile Visual Design

## Goal

Make the mobile Scan Verification and Ticket Management pages match the existing administration theme while keeping every current ticket, check-in, image, and permission workflow intact.

## Shared Visual Language

- Use the current white, slate, indigo, emerald, and rose palette; do not introduce a new brand palette, gradients, bottom navigation, or dashboard-only decoration.
- Keep cards at compact 8px to 16px radii with one clear surface per task. Primary commands use indigo, successful check-ins use emerald, and destructive commands remain rose.
- Keep all touch targets at least 44px and preserve the desktop table layouts at `lg` and above.

## Scan Verification

- Keep the existing dark scanner surface, event filter, camera lifecycle, fast scan, and confirmation scan modes.
- Show a mobile-only `最近核销` section directly beneath the scanner preview. It displays the latest three records for the selected event with avatar, name, masked identity information, time, and success or failure status.
- The recent section includes an explicit `查看完整记录` control that expands and scrolls to the existing full searchable record list. The full list retains its current filters, pagination, image loading, and data source.
- The visible recent section uses unfiltered event records so entering text in the full-list search cannot make the operator believe that the event has no recent check-ins.

## Ticket Management

- On mobile, use a compact work header with title, event selector, search input, two visible count tiles, `新增赠票`, and the existing overflow actions for import and entry links.
- Rebuild each mobile ticket card into four distinct areas: attendee and ticket identifier, document information, entry arrangement, and operational buttons.
- Keep status, multiple-entry count, entry date range, edit, delete, and entry/revoke actions functionally identical to the current page.

## Validation

- Add source-level regression checks for the visible scan recent-record section and the ticket mobile work header/card structure.
- Run the entire test suite, TypeScript validation, and production build before deploying.
