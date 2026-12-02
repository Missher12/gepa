import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { buildCredentialPassPreview, buildTicketPassPreview } from './passPreview';
import type { Event, Signee, TicketRecord } from '../store';

const sampleEvents: Event[] = [
  {
    id: 'evt-1',
    title: '2026 FFACG 广州国际动漫游戏展',
    date: '2026-12-02',
    dateEnd: '2026-12-05',
    exhibitors: [
      {
        id: 'ex-1',
        name: '星穹互动娱乐',
        boothNumber: 'A1-08',
        contactName: '程既明',
        phone: '13800138000',
        hasSubmitted: true,
      },
    ],
  },
];

const sampleTickets: TicketRecord[] = [
  {
    id: 'tk-1',
    eventId: 'evt-1',
    name: '林知夏',
    idNumber: '440101199801010011',
    phone: '13800138001',
    entryMode: 'multiple',
    entryDate: '2026-12-02',
    status: 'pending',
    ticketNumber: 'VIP20260001',
    addedAt: '2026-12-01 10:00',
  },
  {
    id: 'tk-2',
    eventId: 'evt-1',
    name: '周明轩',
    idNumber: '440101199801010022',
    phone: '13800138002',
    entryMode: 'single',
    entryDate: '2026-12-02',
    status: 'entered',
    ticketNumber: 'VIP20260002',
    addedAt: '2026-12-01 10:05',
  },
];

const sampleSignees: Signee[] = [
  {
    id: 'sg-1',
    eventId: 'evt-1',
    exhibitorId: 'ex-1',
    badgeNumber: 'EX20260018',
    name: '程既明',
    phone: '13800138000',
    idNumber: '440101199001010001',
    role: '参展商通行证',
    status: 'signed_in',
  },
];

describe('dashboard pass preview builders', () => {
  it('builds VIP ticket preview preferring pending ticket and accurate counts', () => {
    const preview = buildTicketPassPreview(sampleEvents, sampleTickets);
    assert.equal(preview.holderName, '林知夏');
    assert.equal(preview.ticketNumber, 'VIP20260001');
    assert.equal(preview.totalCount, 2);
    assert.equal(preview.usedCount, 1);
    assert.equal(preview.pendingCount, 1);
    assert.equal(preview.isUsed, false);
  });

  it('builds exhibitor credential preview with matched booth number and totals', () => {
    const preview = buildCredentialPassPreview(sampleEvents, sampleSignees);
    assert.equal(preview.holderName, '程既明');
    assert.equal(preview.companyName, '星穹互动娱乐');
    assert.equal(preview.boothNumber, 'A1-08');
    assert.equal(preview.badgeCode, 'EX20260018');
    assert.equal(preview.signedInCount, 1);
    assert.equal(preview.exhibitorCount, 1);
  });

  it('falls back gracefully when collections are empty', () => {
    const ticket = buildTicketPassPreview([], []);
    const badge = buildCredentialPassPreview([], []);
    assert.equal(ticket.totalCount, 0);
    assert.ok(ticket.ticketNumber.length > 0);
    assert.equal(badge.exhibitorCount, 0);
    assert.ok(badge.boothNumber.length > 0);
  });
});
