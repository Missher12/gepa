import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { businessDate, spreadsheetDate } from './businessDate.js';

describe('browser business date helpers', () => {
  it('uses the configured event timezone rather than UTC for a default ticket date', () => {
    const instant = new Date('2026-07-13T17:30:00.000Z');
    assert.equal(businessDate('Asia/Shanghai', instant), '2026-07-14');
  });

  it('keeps a spreadsheet calendar date unchanged across browser timezones', () => {
    const workbookDate = new Date(2026, 6, 14);
    assert.equal(spreadsheetDate(workbookDate), '2026-07-14');
  });
});
