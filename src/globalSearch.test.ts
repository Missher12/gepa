import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';

describe('global search', () => {
  it('finds an authorized ticket by ticket number and opens its filtered event list', async () => {
    const { buildGlobalSearchResults } = await import('./utils/globalSearch');
    const results = buildGlobalSearchResults({
      query: 'zvip99',
      permissions: ['tickets'],
      navItems: [{ label: '赠票管理', path: '/tickets', perm: 'tickets' }],
      events: [{ id: 'evt-1', title: '萤火虫展', date: '2026-07-17', exhibitors: [] }],
      signees: [],
      tickets: [{ id: 'ticket-1', ticketNumber: 'ZVIP99', eventId: 'evt-1', name: '李晓', phone: '13800000000', idNumber: '110101200001010011', entryMode: 'single', entryDate: '2026-07-17', addedAt: '2026-07-01' }],
    });

    assert.deepEqual(results.map((result: { kind: string; label: string }) => ({ kind: result.kind, label: result.label })), [
      { kind: 'ticket', label: '李晓' },
    ]);
    assert.equal(results[0].path, '/tickets?event=evt-1&search=zvip99');
  });

  it('does not return records from areas the current user cannot access', async () => {
    const { buildGlobalSearchResults } = await import('./utils/globalSearch');
    const results = buildGlobalSearchResults({
      query: '13800000000',
      permissions: ['events'],
      navItems: [{ label: '活动管理', path: '/events', perm: 'events' }],
      events: [{ id: 'evt-1', title: '萤火虫展', date: '2026-07-17', exhibitors: [] }],
      signees: [{ id: 'signee-1', eventId: 'evt-1', name: '李晓', phone: '13800000000', role: '嘉宾', status: 'pending' }],
      tickets: [{ id: 'ticket-1', ticketNumber: 'ZVIP99', eventId: 'evt-1', name: '李晓', phone: '13800000000', idNumber: '110101200001010011', entryMode: 'single', entryDate: '2026-07-17', addedAt: '2026-07-01' }],
    });

    assert.deepEqual(results, []);
  });

  it('connects the header results to filtered activity, registration, and ticket lists', () => {
    const layout = readFileSync(new URL('./components/Layout.tsx', import.meta.url), 'utf8');
    const events = readFileSync(new URL('./pages/Events.tsx', import.meta.url), 'utf8');
    const signIn = readFileSync(new URL('./pages/SignInManagement.tsx', import.meta.url), 'utf8');
    const tickets = readFileSync(new URL('./pages/Tickets.tsx', import.meta.url), 'utf8');

    assert.match(layout, /buildGlobalSearchResults\(/);
    assert.match(layout, /events: eventsData/);
    assert.match(layout, /signees: signeesData/);
    assert.match(layout, /tickets: ticketsData/);
    for (const page of [events, signIn, tickets]) {
      assert.match(page, /useLocation/);
      assert.match(page, /new URLSearchParams\(location\.search\)/);
    }
  });
});
