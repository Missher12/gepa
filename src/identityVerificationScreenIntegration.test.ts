import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';

describe('identity verification write-screen integration', () => {
  const signees = readFileSync(new URL('./pages/SignInManagement.tsx', import.meta.url), 'utf8');
  const tickets = readFileSync(new URL('./pages/Tickets.tsx', import.meta.url), 'utf8');

  it('verifies new attendee identities and waits at submit while enabled', () => {
    assert.match(signees, /useIdentityVerification\(\{/);
    assert.match(signees, /verifyEventIdentities/);
    assert.match(signees, /context: 'signee'|, 'signee',/);
    assert.match(signees, /IdentityVerificationStatus/);
    assert.match(signees, /pendingAddSubmit/);
  });

  it('verifies ticket add and changed edit identities', () => {
    assert.match(tickets, /addIdentityVerification = useIdentityVerification\(\{/);
    assert.match(tickets, /editIdentityVerification = useIdentityVerification\(\{/);
    assert.match(tickets, /initiallyVerified/);
    assert.match(tickets, /IdentityVerificationStatus/);
  });

  it('bulk verifies mainland ID ticket imports in server-sized chunks before saving', () => {
    assert.match(tickets, /['"]ticket_import['"]/);
    assert.match(tickets, /slice\([^)]*,[^)]*\+ 50\)/);
    assert.match(tickets, /identityImportProgress/);
    assert.match(tickets, /await saveNow\(\)/);
  });

  it('requires an explicit parsed-row confirmation before ticket verification or persistence', () => {
    const importFlow = tickets.slice(tickets.indexOf('const simulateImport'), tickets.indexOf('const filtered'));
    const confirmation = importFlow.indexOf('await confirmAction(');
    const verification = importFlow.indexOf('await verifyEventIdentities(');
    const mutation = importFlow.indexOf('ticketsData.unshift(...imported)');

    assert.ok(confirmation >= 0, 'ticket imports must show a confirmation after parsing');
    assert.ok(verification > confirmation, 'remote verification must not start before confirmation');
    assert.ok(mutation > confirmation, 'ticket data must not mutate before confirmation');
    assert.match(importFlow, /if \(!confirmed\) return;/);
  });
});
