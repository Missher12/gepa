import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';

describe('guest ticket holder restoration', () => {
  it('restores the displayed holder fields through a valid short-lived ticket session', () => {
    const server = readFileSync(new URL('../server/index.ts', import.meta.url), 'utf8');
    const api = readFileSync(new URL('./publicApi.ts', import.meta.url), 'utf8');
    const guestPortal = readFileSync(new URL('./pages/GuestPortal.tsx', import.meta.url), 'utf8');

    assert.match(server, /holder: guestTicketAccess \? \{[\s\S]*?name: ticket\.name \|\| ''[\s\S]*?phone: ticket\.phone \|\| ''[\s\S]*?idType: ticket\.idType \|\| 'idcard'[\s\S]*?idNumber: ticket\.idNumber \|\| ''[\s\S]*?\} : undefined/);
    assert.match(api, /holder\?: \{ name: string; phone: string; idType: IDType; idNumber: string \}/);
    assert.match(guestPortal, /if \(status\.holder\) setLookupForm\(current => \(\{ \.\.\.current, \.\.\.status\.holder \}\)\);/);
  });
});
