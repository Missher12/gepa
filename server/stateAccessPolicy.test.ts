import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  canAccessOperationalTelemetry,
  canReadState,
  canViewStateSecrets,
  canWriteVerifyRecord,
  stateWritePermissions,
} from './stateAccessPolicy.js';

describe('state access policy', () => {
  it('allows only full administrators to view recoverable secrets', () => {
    assert.equal(canViewStateSecrets('super_admin'), true);
    assert.equal(canViewStateSecrets('admin'), true);
    assert.equal(canViewStateSecrets('event_admin'), false);
    assert.equal(canViewStateSecrets('ticket_admin'), false);
  });

  it('allows event administrators to write event and signee data only', () => {
    assert.deepEqual(stateWritePermissions('event_admin'), {
      settings: false,
      events: true,
      signees: true,
      tickets: false,
      verifyRecords: true,
      exhibitors: true,
    });
  });

  it('allows ticket administrators to write ticket data only', () => {
    assert.deepEqual(stateWritePermissions('ticket_admin'), {
      settings: false,
      events: false,
      signees: false,
      tickets: true,
      verifyRecords: true,
      exhibitors: false,
    });
  });

  it('allows only full administrators to read operational telemetry', () => {
    assert.equal(canAccessOperationalTelemetry('super_admin'), true);
    assert.equal(canAccessOperationalTelemetry('admin'), true);
    assert.equal(canAccessOperationalTelemetry('event_admin'), false);
    assert.equal(canAccessOperationalTelemetry('ticket_admin'), false);
    assert.equal(canAccessOperationalTelemetry('scanner'), false);
  });

  it('allows scanner state reads needed to restore check-in history', () => {
    assert.equal(canReadState('super_admin'), true);
    assert.equal(canReadState('event_admin'), true);
    assert.equal(canReadState('ticket_admin'), true);
    assert.equal(canReadState('scanner'), true);
    assert.equal(canReadState(undefined), false);
  });

  it('allows settings submodules to finish authenticated state hydration', () => {
    assert.equal(canReadState({ role: 'super_admin', permissions: ['users'] }), true);
    assert.equal(canReadState({ role: 'super_admin', permissions: ['api_monitor'] }), true);
  });

  it('keeps ticket and attendee verification write scopes isolated', () => {
    const ticketRecord = { id: 'vr-ticket', ticketId: 'ticket-1' };
    const attendeeRecord = { id: 'vr-signee', signeeId: 'signee-1' };

    assert.equal(canWriteVerifyRecord('ticket_admin', ticketRecord), true);
    assert.equal(canWriteVerifyRecord('ticket_admin', attendeeRecord), false);
    assert.equal(canWriteVerifyRecord('event_admin', ticketRecord), false);
    assert.equal(canWriteVerifyRecord('event_admin', attendeeRecord), true);
    assert.equal(canWriteVerifyRecord('admin', ticketRecord), true);
    assert.equal(canWriteVerifyRecord('admin', attendeeRecord), true);
    assert.equal(canWriteVerifyRecord('scanner', ticketRecord), false);
  });

  it('does not inherit broad writes from a custom user stored with an elevated role', () => {
    const customSettingsUser = { role: 'super_admin', permissions: ['settings'] };

    assert.deepEqual(stateWritePermissions(customSettingsUser), {
      settings: true,
      events: false,
      signees: false,
      tickets: false,
      verifyRecords: false,
      exhibitors: false,
    });
    assert.equal(canAccessOperationalTelemetry(customSettingsUser), false);
    assert.equal(canWriteVerifyRecord(customSettingsUser, { ticketId: 'ticket-1' }), false);
  });
});
