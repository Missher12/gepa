import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  allocateExhibitorBadgeNumbers,
  formatExhibitorBadgeNumber,
  repairMissingExhibitorBadgeNumbers,
} from '../shared/exhibitorBadgePolicy.js';

const events = [{
  id: 'evt-1',
  exhibitors: [
    { id: 'exh-a', boothNumber: 'A02' },
    { id: 'exh-b', boothNumber: 'B03' },
  ],
}];

describe('exhibitor badge policy', () => {
  it('formats canonical two-digit badge numbers and reuses only genuine gaps', () => {
    assert.equal(formatExhibitorBadgeNumber(' A02 ', 1), 'A02-01');
    assert.deepEqual(allocateExhibitorBadgeNumbers([
      { badgeNumber: 'A02-01' },
      { badgeNumber: 'A02-03' },
      { badgeNumber: 'OTHER-02' },
    ], 'A02', 2), ['A02-02', 'A02-04']);
  });

  it('renumbers only a group with missing badges and puts its main signee first', () => {
    const complete = {
      id: 'b-main', eventId: 'evt-1', exhibitorId: 'exh-b', role: '主填写人', badgeNumber: 'B03-01',
    };
    const signees = [
      { id: 'a-second', eventId: 'evt-1', exhibitorId: 'exh-a', role: '随行人员', badgeNumber: 'A02-01' },
      { id: 'a-main', eventId: 'evt-1', exhibitorId: 'exh-a', role: '主填写人', badgeNumber: '' },
      complete,
    ];

    const result = repairMissingExhibitorBadgeNumbers(events, signees);

    assert.equal(result.changed, true);
    assert.equal(result.changedCount, 2);
    assert.deepEqual(result.signees.map(item => item.badgeNumber), ['A02-02', 'A02-01', 'B03-01']);
    assert.equal(result.signees[2], complete);
    assert.deepEqual(signees.map(item => item.badgeNumber), ['A02-01', '', 'B03-01']);
  });

  it('returns the original collection when every linked badge is already present', () => {
    const signees = [
      { id: 'a-main', eventId: 'evt-1', exhibitorId: 'exh-a', role: '主填写人', badgeNumber: 'A02-01' },
      { id: 'a-second', eventId: 'evt-1', exhibitorId: 'exh-a', role: '随行人员', badgeNumber: 'A02-02' },
    ];

    const result = repairMissingExhibitorBadgeNumbers(events, signees);

    assert.equal(result.changed, false);
    assert.equal(result.changedCount, 0);
    assert.equal(result.signees, signees);
  });
});
