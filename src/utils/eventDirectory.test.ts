import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { buildBoothDirectory, deriveEventDirectoryMeta, getAttendeeBadgeStage } from './eventDirectory';
import type { Event, Signee } from '../store';

describe('P1 event directory and P2 booth directory helpers', () => {
  it('derives stable event codes, lifecycle statuses, and portal mode labels', () => {
    const sampleEvent: Event = {
      id: 'evt-1',
      title: '2026 FFACG 广州国际动漫游戏展',
      date: '2026-12-02',
      dateEnd: '2026-12-04',
      location: '广州保利世贸博览馆',
      businessPassword: 'PASS',
      exhibitors: [],
    };

    const meta = deriveEventDirectoryMeta(sampleEvent, 0, new Date('2026-12-02T10:00:00'));
    assert.equal(meta.code, 'FF-GZ-202601');
    assert.equal(meta.status, 'ongoing');
    assert.equal(meta.statusLabel, '进行中');
    assert.equal(meta.linkModeLabel, '统一链接');
    assert.equal(meta.dateRange, '2026-12-02 ~ 2026-12-04');
  });

  it('builds booth quota and claimed/unclaimed counts accurately for P2 directory', () => {
    const exhibitors = [
      { id: 'exh-1', name: '星穹文创工作室', boothNumber: 'A102', maxAttendees: 10, hasSubmitted: true },
    ];
    const signees: Signee[] = [
      { id: 's1', eventId: 'evt-1', exhibitorId: 'exh-1', name: '陈明轩', phone: '13800000001', role: '展商', status: 'signed_in', photo: 'data:image/png;base64,a' },
      { id: 's2', eventId: 'evt-1', exhibitorId: 'exh-1', name: '沈清禾', phone: '13800000002', role: '展商', status: 'pending', photo: 'data:image/png;base64,b' },
      { id: 's3', eventId: 'evt-1', exhibitorId: 'exh-1', name: '许知行', phone: '13800000003', role: '展商', status: 'pending' },
    ];

    const dir = buildBoothDirectory(exhibitors, signees, 'evt-1');
    assert.equal(dir.length, 1);
    assert.equal(dir[0].boothLabel, 'A102');
    assert.equal(dir[0].quota, 10);
    assert.equal(dir[0].registeredCount, 3);
    assert.equal(dir[0].claimedCount, 1);
    assert.equal(dir[0].unclaimedCount, 2);
    assert.equal(getAttendeeBadgeStage(signees[0]), 'claimed');
    assert.equal(getAttendeeBadgeStage(signees[1]), 'electronic_ready');
    assert.equal(getAttendeeBadgeStage(signees[2]), 'awaiting_photo');
  });
});
