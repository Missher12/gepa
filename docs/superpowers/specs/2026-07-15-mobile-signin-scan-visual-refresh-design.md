# Mobile Sign-in and Scan Visual Refresh

## Goal

Make the mobile versions of Sign-in Management and Scan Verification feel like focused operational tools. Preserve their existing data, permissions, scanner lifecycle, check-in actions, and desktop layouts.

## Sign-in Management

- Use a compact white work surface with a small page heading, event selector, search field, and concise totals.
- Keep one full-width primary action, `添加用户`, with secondary metrics grouped beneath the filters instead of hidden behind an action menu.
- Rework each mobile person item into a clear information row: identity, status, phone, document number, then a prominent entry action and a separate delete icon target.
- Keep the existing add, view-booth, entry reversal, and delete behaviors unchanged.

## Scan Verification

- Retain the dark scanner surface, but remove decorative device indicators and excessive visual effects.
- Make the scanner preview the dominant element, with a compact title, event selector, and two equal mode controls.
- Keep the current camera lifecycle mounted while the records section is opened or closed.
- Present records as a restrained light panel below the scanner on mobile. The panel remains collapsed until explicitly opened.
- Preserve rapid scan, confirmation scan, error feedback, photo display, and existing verification record data.

## Responsive and Validation Requirements

- Desktop remains structurally unchanged at `lg` and above.
- Mobile controls have at least a 44px target size and do not require horizontal page scrolling at 375px or 430px widths.
- Add focused source-level regression checks for the new mobile structure, then run the full test suite and production build before deployment.
