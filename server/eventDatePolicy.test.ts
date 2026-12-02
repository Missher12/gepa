import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { eventBusinessDate } from './eventDatePolicy.js';

describe('event business date', () => {
  it('uses Asia/Shanghai by default instead of UTC', () => {
    assert.equal(eventBusinessDate({}, new Date('2026-07-11T16:30:00.000Z')), '2026-07-12');
  });

  it('honors an event-specific IANA time zone', () => {
    assert.equal(eventBusinessDate({ timeZone: 'America/Los_Angeles' }, new Date('2026-07-12T06:30:00.000Z')), '2026-07-11');
  });
});
