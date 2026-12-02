import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { filterStateForRole } from './stateReadPolicy.ts';
import {
  ExhibitorSubmissionError,
  mergeExhibitorAttendees,
} from './exhibitorSubmission.ts';

function baseState(existing: any[] = []) {
  return {
    events: [{ id: 'evt-1', title: 'Test event', exhibitors: [] }],
    signees: existing,
    tickets: [],
    verifyRecords: [],
    settings: {},
    _version: 7,
  };
}

const event = { id: 'evt-1' };
const exhibitor = { id: 'exh-1', boothNumber: 'A01', maxAttendees: 2 };

describe('exhibitor submission', () => {
  it('rejects an empty attendee submission', () => {
    const state = baseState();
    assert.throws(() => mergeExhibitorAttendees({
      state,
      event,
      exhibitor,
      attendees: [],
      createId: () => 'usr-new',
    }), (error: unknown) => error instanceof ExhibitorSubmissionError && error.status === 400 && /至少登记/.test(error.message));
    assert.deepEqual(state.signees, []);
  });

  it('rejects a batch that would exceed the remaining attendee capacity without partial writes', () => {
    const existing = [{
      id: 'usr-existing', eventId: 'evt-1', exhibitorId: 'exh-1', name: 'Existing',
      phone: '13800138000', idType: 'idcard', idNumber: 'ID-EXISTING', role: '随行人员', status: 'pending',
    }];
    const state = baseState(existing);

    assert.throws(() => mergeExhibitorAttendees({
      state,
      event,
      exhibitor,
      attendees: [
        { name: 'One', phone: '13900139000', idType: 'passport', idNumber: 'P-ONE', role: '嘉宾' },
        { name: 'Two', phone: '13700137000', idType: 'passport', idNumber: 'P-TWO', role: '工作人员' },
      ],
      createId: () => 'usr-new',
    }), (error: unknown) => error instanceof ExhibitorSubmissionError && error.status === 400 && /仅可新增 1 人/.test(error.message));

    assert.deepEqual(state.signees, existing);
  });

  it('treats an explicit zero capacity as closed instead of falling back to five', () => {
    const state = baseState();

    assert.throws(() => mergeExhibitorAttendees({
      state,
      event,
      exhibitor: { ...exhibitor, maxAttendees: 0 },
      attendees: [
        { name: 'One', phone: '13900139000', idType: 'passport', idNumber: 'P-ONE', role: '嘉宾' },
      ],
      createId: () => 'usr-new',
    }), (error: unknown) => error instanceof ExhibitorSubmissionError && error.status === 400 && /人数上限为 0 人/.test(error.message));

    assert.deepEqual(state.signees, []);
  });

  it('rejects invalid or duplicate identity rows instead of returning partial success', () => {
    const state = baseState();

    assert.throws(() => mergeExhibitorAttendees({
      state,
      event,
      exhibitor,
      attendees: [
        { name: 'Valid', phone: '13900139000', idType: 'passport', idNumber: 'P-SAME', role: '嘉宾' },
        { name: 'Duplicate', phone: '13700137000', idType: 'passport', idNumber: 'p-same', role: '工作人员' },
      ],
      createId: () => 'usr-new',
    }), (error: unknown) => error instanceof ExhibitorSubmissionError && error.status === 409 && /证件已登记/.test(error.message));

    assert.deepEqual(state.signees, []);
  });

  it('rejects an identity already registered by another exhibitor in the same activity', () => {
    const state = baseState([{
      id: 'usr-other-exhibitor', eventId: 'evt-1', exhibitorId: 'exh-2', name: 'Already registered',
      phone: '13800138000', idType: 'passport', idNumber: 'P-SAME', role: '随行人员', status: 'pending',
    }, {
      id: 'usr-other-event', eventId: 'evt-2', exhibitorId: 'exh-3', name: 'Different event',
      phone: '13700137000', idType: 'passport', idNumber: 'P-SAME', role: '随行人员', status: 'pending',
    }]);

    assert.throws(() => mergeExhibitorAttendees({
      state,
      event,
      exhibitor,
      attendees: [{ name: 'Duplicate', phone: '13900139000', idType: 'passport', idNumber: 'p-same', role: '嘉宾' }],
      createId: () => 'usr-new',
    }), (error: unknown) => error instanceof ExhibitorSubmissionError && error.status === 409 && /已由其他展商登记/.test(error.message));
  });

  it('persists every normalized attendee field and exposes it to event administration', () => {
    const state = baseState();
    let nextId = 0;

    const result = mergeExhibitorAttendees({
      state,
      event,
      exhibitor,
      attendees: [
        { name: ' 张三 ', phone: '13900139000', phoneCode: '+86', idType: 'passport', idNumber: ' p-001 ', role: ' 嘉宾 ' },
        { name: '张三', phone: '13900139000', phoneCode: '+86', idType: 'passport', idNumber: 'P-002', role: '随行人员' },
      ],
      createId: () => `usr-${++nextId}`,
    });

    assert.equal(result.addedCount, 2);
    assert.deepEqual(result.addedSignees, [
      {
        id: 'usr-1', eventId: 'evt-1', exhibitorId: 'exh-1', badgeNumber: 'A01-01',
        name: '张三', phone: '13900139000', phoneCode: '+86', idType: 'passport', idNumber: 'P-001', role: '嘉宾', status: 'pending',
      },
      {
        id: 'usr-2', eventId: 'evt-1', exhibitorId: 'exh-1', badgeNumber: 'A01-02',
        name: '张三', phone: '13900139000', phoneCode: '+86', idType: 'passport', idNumber: 'P-002', role: '随行人员', status: 'pending',
      },
    ]);

    const adminState = filterStateForRole(state, 'event_admin');
    assert.deepEqual(adminState.signees, result.addedSignees);
  });

  it('allocates the next unused badge number after earlier attendees were removed', () => {
    const state = baseState([
      {
        id: 'usr-1', eventId: 'evt-1', exhibitorId: 'exh-1', badgeNumber: 'A01-01',
        name: 'Existing one', phone: '13800138000', idType: 'passport', idNumber: 'P-EXISTING-1', status: 'pending',
      },
      {
        id: 'usr-3', eventId: 'evt-1', exhibitorId: 'exh-1', badgeNumber: 'A01-03',
        name: 'Existing three', phone: '13700137000', idType: 'passport', idNumber: 'P-EXISTING-3', status: 'pending',
      },
    ]);
    let nextId = 0;

    const result = mergeExhibitorAttendees({
      state,
      event,
      exhibitor: { ...exhibitor, maxAttendees: 4 },
      attendees: [
        { name: 'New two', phone: '13900139000', idType: 'passport', idNumber: 'P-NEW-2', role: '嘉宾' },
        { name: 'New four', phone: '13600136000', idType: 'passport', idNumber: 'P-NEW-4', role: '工作人员' },
      ],
      createId: () => `usr-new-${++nextId}`,
    });

    assert.deepEqual(result.addedSignees.map(item => item.badgeNumber), ['A01-02', 'A01-04']);
  });

  it('repairs a legacy blank main badge before allocating the next attendee number', () => {
    const state = baseState([
      {
        id: 'usr-main', eventId: 'evt-1', exhibitorId: 'exh-1', badgeNumber: '',
        name: 'Main', phone: '13800138000', idType: 'passport', idNumber: 'P-MAIN', role: '主填写人', status: 'pending',
      },
      {
        id: 'usr-second', eventId: 'evt-1', exhibitorId: 'exh-1', badgeNumber: 'A02-01',
        name: 'Second', phone: '13700137000', idType: 'passport', idNumber: 'P-SECOND', role: '随行人员', status: 'pending',
      },
    ]);

    const result = mergeExhibitorAttendees({
      state,
      event,
      exhibitor: { ...exhibitor, boothNumber: 'A02', maxAttendees: 3 },
      attendees: [
        { name: 'Third', phone: '13900139000', idType: 'passport', idNumber: 'P-THIRD', role: '工作人员' },
      ],
      createId: () => 'usr-third',
    });

    assert.deepEqual(state.signees.map(item => item.badgeNumber), ['A02-01', 'A02-02', 'A02-03']);
    assert.equal(result.addedSignees[0].badgeNumber, 'A02-03');
  });

  it('requires a verified mainland-ID subject when the latest event switch is enabled', () => {
    const state = baseState();
    assert.throws(() => mergeExhibitorAttendees({
      state,
      event: { ...event, identityVerificationEnabled: true },
      exhibitor,
      attendees: [{
        name: '张三', phone: '13900139000', idType: 'idcard', idNumber: '11010519491231002X', role: '嘉宾',
      }],
      createId: () => 'usr-new',
    }), (error: unknown) => error instanceof ExhibitorSubmissionError && error.status === 409 && /尚未通过核验/.test(error.message));
    assert.deepEqual(state.signees, []);
  });

  it('authors verification metadata from a trusted matcher and keeps disabled events local-only', () => {
    const metadata = {
      status: 'verified' as const,
      provider: 'tencent_faceid' as const,
      verifiedAt: '2026-08-05T01:02:03.000Z',
    };
    const enabledState = baseState();
    const enabledResult = mergeExhibitorAttendees({
      state: enabledState,
      event: { ...event, identityVerificationEnabled: true },
      exhibitor,
      attendees: [{
        name: ' 张三 ', phone: '13900139000', idType: 'idcard', idNumber: '11010519491231002x', role: '嘉宾',
      }],
      createId: () => 'usr-enabled',
      matchIdentityVerification: subject => {
        assert.deepEqual(subject, {
          eventId: 'evt-1', name: '张三', idType: 'idcard', idNumber: '11010519491231002X',
        });
        return metadata;
      },
    });
    assert.deepEqual(enabledResult.addedSignees[0].identityVerification, metadata);

    const disabledState = baseState();
    const disabledResult = mergeExhibitorAttendees({
      state: disabledState,
      event: { ...event, identityVerificationEnabled: false },
      exhibitor,
      attendees: [{
        name: '张三', phone: '13900139000', idType: 'idcard', idNumber: '11010519491231002X', role: '嘉宾',
      }],
      createId: () => 'usr-disabled',
    });
    assert.equal(disabledResult.addedSignees[0].identityVerification, undefined);
  });
});
