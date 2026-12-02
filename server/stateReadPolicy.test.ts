import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { filterStateForRole } from './stateReadPolicy.js';

const state = {
  _version: 7,
  settings: { systemName: 'FFACG' },
  events: [{
    id: 'evt-1',
    title: 'Event',
    businessPassword: '(已设置，不可查看，请重置)',
    exhibitors: [{
      id: 'exh-1',
      name: 'Exhibitor',
      boothNumber: 'A1',
      phone: '13800138000',
      idNumber: 'ID123',
      password: '(已设置，不可查看，请重置)',
      hasSubmitted: true,
    }],
  }],
  signees: [{ id: 'sig-1', eventId: 'evt-1', phone: '13900139000', idNumber: 'ID456' }],
  tickets: [{ id: 'tkt-1', eventId: 'evt-1', phone: '13700137000', idNumber: 'ID789', verifyCode: 'vc' }],
  verifyRecords: [
    { id: 'vr-ticket', ticketId: 'tkt-1', identityInfo: '13700137000' },
    { id: 'vr-signee', signeeId: 'sig-1', identityInfo: '13900139000' },
  ],
};

describe('state read policy', () => {
  it('gives full administrators the complete non-user state', () => {
    const filtered = filterStateForRole(state, 'admin');
    assert.equal(filtered.tickets.length, 1);
    assert.equal(filtered.signees.length, 1);
    assert.equal(filtered.events[0].exhibitors[0].phone, '13800138000');
  });

  it('does not send the legacy administrator avatar in a full state response', () => {
    const filtered = filterStateForRole({
      ...state,
      settings: {
        ...state.settings,
        adminAvatar: 'data:image/png;base64,large-legacy-copy',
      },
    }, 'admin');

    assert.equal('adminAvatar' in filtered.settings, false);
    assert.equal(filtered.settings.systemName, 'FFACG');
  });

  it('prevents event administrators from reading ticket records', () => {
    const filtered = filterStateForRole(state, 'event_admin');
    assert.equal(filtered.events.length, 1);
    assert.equal(filtered.signees.length, 1);
    assert.deepEqual(filtered.tickets, []);
    assert.equal(filtered.verifyRecords.length, 1);
    assert.equal(filtered.verifyRecords[0].id, 'vr-signee');
  });

  it('prevents ticket administrators from reading signees and exhibitor PII', () => {
    const filtered = filterStateForRole(state, 'ticket_admin');
    assert.deepEqual(filtered.signees, []);
    assert.equal(filtered.tickets.length, 1);
    assert.equal(filtered.verifyRecords.length, 1);
    assert.equal(filtered.verifyRecords[0].id, 'vr-ticket');
    assert.equal(filtered.events[0].title, 'Event');
    assert.deepEqual(filtered.events[0].exhibitors, []);
    assert.equal('businessPassword' in filtered.events[0], false);
  });

  it('lets scanners restore ticket check-in history without exposing ticket or exhibitor data', () => {
    const filtered = filterStateForRole(state, 'scanner');
    assert.deepEqual(filtered.signees, []);
    assert.deepEqual(filtered.tickets, []);
    assert.equal(filtered.verifyRecords.length, 1);
    assert.equal(filtered.verifyRecords[0].id, 'vr-ticket');
    assert.equal(filtered.events[0].title, 'Event');
    assert.deepEqual(filtered.events[0].exhibitors, []);
    assert.equal('businessPassword' in filtered.events[0], false);
  });

  it('does not expose administrator settings to restricted roles', () => {
    const filtered = filterStateForRole({
      settings: {
        systemName: 'Verify', ticketPrefix: 'VIP', adminEmail: 'admin@example.test',
        adminAvatar: 'data:image/png;base64,secret', adminPassword: 'legacy-secret',
      },
      events: [], signees: [], tickets: [], verifyRecords: [],
    }, 'ticket_admin');

    assert.equal(filtered.settings.systemName, 'Verify');
    assert.equal(filtered.settings.ticketPrefix, 'VIP');
    assert.equal('adminEmail' in filtered.settings, false);
    assert.equal('adminAvatar' in filtered.settings, false);
    assert.equal('adminPassword' in filtered.settings, false);
  });

  it('uses explicit custom permissions instead of the stored elevated role', () => {
    const filtered = filterStateForRole(state, { role: 'super_admin', permissions: ['settings'] });

    assert.deepEqual(filtered.signees, []);
    assert.deepEqual(filtered.tickets, []);
    assert.deepEqual(filtered.verifyRecords, []);
    assert.equal(filtered.events[0].title, 'Event');
    assert.deepEqual(filtered.events[0].exhibitors, []);
  });
});
