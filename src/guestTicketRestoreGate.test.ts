import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';

describe('guest ticket restore gate', () => {
  it('keeps the query screen active until a cached ticket is revalidated', () => {
    const guestPortal = readFileSync(new URL('./pages/GuestPortal.tsx', import.meta.url), 'utf8');

    assert.match(guestPortal, /const \[restoringGuestTicket, setRestoringGuestTicket\] = useState\(false\);/);
    assert.match(guestPortal, /setRestoringGuestTicket\(true\);/);
    assert.match(guestPortal, /const status = await checkTicketStatus\(session\.ticketId, \{ ticketAccessToken: session\.accessToken \}\);/);
    assert.match(guestPortal, /const ticketPhoto = await loadTicketPhoto\(session\.ticketId, \{ ticketAccessToken: session\.accessToken \}\);/);
    assert.match(guestPortal, /setPhoto\(ticketPhoto\);[\s\S]*?setStep\('success'\);/);
    assert.doesNotMatch(guestPortal, /setEntryDateEnd\(session\.entryDateEnd \|\| ''\);\s*setStep\('success'\);/);
    assert.match(guestPortal, /const syncMultiEntryCooldownRef = useRef\(syncMultiEntryCooldown\);/);
    assert.match(guestPortal, /syncMultiEntryCooldownRef\.current = syncMultiEntryCooldown;/);
    assert.match(guestPortal, /syncMultiEntryCooldownRef\.current\(status\.cooldownEndsAt\);/);
  });
});
