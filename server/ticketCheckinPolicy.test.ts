import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { checkInTicket, reviseTicketEntry } from './ticketCheckinPolicy.js';

function stateFor(ticket: any, verifyRecords: any[] = []) {
  return { tickets: [ticket], verifyRecords };
}

const event = { id: 'evt-1', timeZone: 'Asia/Shanghai' };

describe('ticket check-in policy', () => {
  it('atomically records a successful scan and marks the ticket entered', () => {
    const ticket = { id: 'tkt-1', eventId: 'evt-1', name: '张三', idNumber: 'P-001', idType: 'passport', ticketNumber: 'Z0001', entryMode: 'single', entryDate: '2026-07-12', status: 'pending' };
    const state = stateFor(ticket);

    const result = checkInTicket({ state, event, ticket, operator: '核销员', createId: () => 'vrf-1', now: new Date('2026-07-12T01:00:00.000Z') });

    assert.equal(result.record.status, 'success');
    assert.equal(ticket.status, 'entered');
    assert.deepEqual(state.verifyRecords, [result.record]);
  });

  it('does not mutate the ticket when a single-entry ticket has already been used', () => {
    const ticket = { id: 'tkt-1', eventId: 'evt-1', name: '张三', idNumber: 'P-001', entryMode: 'single', entryDate: '2026-07-12', status: 'entered' };
    const state = stateFor(ticket);

    const result = checkInTicket({ state, event, ticket, operator: '核销员', createId: () => 'vrf-2', now: new Date('2026-07-12T01:00:00.000Z') });

    assert.equal(result.record.status, 'failed');
    assert.equal(result.record.type, '重复核销');
    assert.equal(ticket.status, 'entered');
  });

  it('uses the event business date when rejecting scans before the entry day', () => {
    const ticket = { id: 'tkt-1', eventId: 'evt-1', name: '张三', idNumber: 'P-001', entryMode: 'single', entryDate: '2026-07-12', status: 'pending' };
    const state = stateFor(ticket);

    const result = checkInTicket({ state, event, ticket, operator: '核销员', createId: () => 'vrf-3', now: new Date('2026-07-11T15:30:00.000Z') });

    assert.equal(result.record.status, 'failed');
    assert.equal(result.record.type, '未到核销时间');
    assert.equal(ticket.status, 'pending');
  });

  it('records a manual reversal instead of silently changing ticket status', () => {
    const ticket = { id: 'tkt-1', eventId: 'evt-1', name: '张三', idNumber: 'P-001', entryMode: 'single', entryDate: '2026-07-12', status: 'entered' };
    const state = stateFor(ticket);

    const result = reviseTicketEntry({ state, event, ticket, operator: '票务管理员', createId: () => 'vrf-4', command: 'revoke', reason: '现场更正', now: new Date('2026-07-12T01:00:00.000Z') });

    assert.equal(ticket.status, 'pending');
    assert.equal(result.record.type, '人工撤销入场: 现场更正');
    assert.equal(result.record.status, 'success');
    assert.equal(state.verifyRecords[0].id, 'vrf-4');
  });
});
