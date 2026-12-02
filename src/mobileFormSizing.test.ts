import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';

const readSource = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');

describe('mobile form sizing', () => {
  it('keeps editable controls at a touch-safe size without triggering iPhone focus zoom', () => {
    const styles = readSource('./index.css');

    assert.match(styles, /@media \(max-width: 639px\)/);
    assert.match(styles, /input:not\(\[type="checkbox"\]\)[\s\S]*select,[\s\S]*textarea/);
    assert.match(styles, /min-height:\s*2\.75rem/);
    assert.match(styles, /font-size:\s*1rem/);
  });

  it('stacks ticket name and phone fields on phones in both add and edit flows', () => {
    const tickets = readSource('./pages/Tickets.tsx');
    const responsiveRows = tickets.match(/grid grid-cols-1 sm:grid-cols-2 gap-3/g) || [];

    assert.equal(responsiveRows.length, 2);
    assert.doesNotMatch(tickets, /grid grid-cols-\[1fr_1fr\] gap-3/);
  });

  it('stacks long identity fields on phones while retaining compact desktop layouts', () => {
    const tickets = readSource('./pages/Tickets.tsx');
    const signIn = readSource('./pages/SignInManagement.tsx');

    const ticketIdentityRows = tickets.match(/grid grid-cols-1 sm:grid-cols-\[110px_1fr\] gap-3/g) || [];
    const signInResponsiveRows = signIn.match(/grid grid-cols-1 sm:grid-cols-2 gap-4/g) || [];

    assert.equal(ticketIdentityRows.length, 2);
    assert.equal(signInResponsiveRows.length, 2);
    assert.doesNotMatch(tickets, /grid grid-cols-\[110px_1fr\] gap-3/);
    assert.doesNotMatch(signIn, /grid grid-cols-2 gap-4/);
  });

  it('moves ticket date controls onto a full-width mobile row', () => {
    const tickets = readSource('./pages/Tickets.tsx');
    const responsiveDateRows = tickets.match(/flex flex-wrap gap-2 items-stretch/g) || [];

    assert.equal(responsiveDateRows.length, 2);
    assert.match(tickets, /w-full sm:flex-1 min-w-0/);
  });

  it('uses the telephone keyboard for organization member phone entry', () => {
    const settings = readSource('./pages/Settings.tsx');

    assert.match(settings, /<input type="tel"[^>]*id="user_phone"/);
  });

  it('keeps country codes padded, centered, and wide enough on phones', () => {
    const countryCodeSelect = readSource('./components/CountryCodeSelect.tsx');

    assert.match(countryCodeSelect, /min-w-\[68px\]/);
    assert.match(countryCodeSelect, /px-1\.5/);
    assert.match(countryCodeSelect, /text-center/);
    assert.match(countryCodeSelect, /\[text-align-last:center\]/);
  });
});
