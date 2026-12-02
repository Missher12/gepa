import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  ExhibitorImportError,
  prepareExhibitorImport,
} from './exhibitorImportPolicy.js';

const actor = {
  userId: 'user-a',
  username: '招商甲',
  role: 'event_admin',
  permissions: ['events'],
};

function baseState(identityVerificationEnabled = false) {
  return {
    events: [{
      id: 'evt-1',
      title: '测试活动',
      identityVerificationEnabled,
      exhibitors: [{
        id: 'exh-current',
        name: '既有展商',
        boothNumber: 'A01',
        customUid: 'CURRENT',
        createdByUserId: 'user-b',
      }],
    }],
    signees: [{
      id: 'usr-current',
      eventId: 'evt-1',
      exhibitorId: 'exh-current',
      name: '既有联系人',
      phone: '13800138000',
      phoneCode: '+86',
      idType: 'passport',
      idNumber: 'E11111111',
      role: '主填写人',
      status: 'pending',
    }],
  };
}

function validRow(overrides: Record<string, unknown> = {}) {
  return {
    sourceRow: 2,
    name: '新展商',
    boothNumber: 'B02',
    type: '展商',
    customUid: 'NEW-002',
    contactName: '新联系人',
    phoneCode: '+86',
    phone: '13900139000',
    idType: 'passport',
    idNumber: 'E22222222',
    maxAttendees: 50,
    password: 'A2bcdefg',
    passwordExpiry: '',
    ...overrides,
  };
}

describe('atomic exhibitor import policy', () => {
  it('prepares canonical owned exhibitors and main signees without mutating the input state', () => {
    const state = baseState();
    const before = structuredClone(state);
    const exhibitorIds = ['exh-new-1', 'exh-new-2'];
    const signeeIds = ['usr-new-1', 'usr-new-2'];

    const result = prepareExhibitorImport({
      state,
      eventId: 'evt-1',
      rows: [
        validRow(),
        validRow({
          sourceRow: 3,
          name: '第二展商',
          boothNumber: 'C03',
          customUid: '',
          contactName: '第二联系人',
          phone: '13700137000',
          idNumber: 'E33333333',
          maxAttendees: 12,
        }),
      ],
      actor,
      nowIso: '2026-08-04T02:03:04.000Z',
      createExhibitorId: () => exhibitorIds.shift()!,
      createSigneeId: () => signeeIds.shift()!,
    });

    assert.deepEqual(state, before);
    assert.equal(result.addedExhibitors.length, 2);
    assert.equal(result.addedSignees.length, 2);
    assert.deepEqual(
      {
        id: result.addedExhibitors[0].id,
        createdByUserId: result.addedExhibitors[0].createdByUserId,
        createdByName: result.addedExhibitors[0].createdByName,
        createdAt: result.addedExhibitors[0].createdAt,
        password: result.addedExhibitors[0].password,
        hasSubmitted: result.addedExhibitors[0].hasSubmitted,
      },
      {
        id: 'exh-new-1',
        createdByUserId: 'user-a',
        createdByName: '招商甲',
        createdAt: '2026-08-04T02:03:04.000Z',
        password: 'A2bcdefg',
        hasSubmitted: true,
      },
    );
    assert.deepEqual(result.addedSignees[0], {
      id: 'usr-new-1',
      eventId: 'evt-1',
      exhibitorId: 'exh-new-1',
      badgeNumber: 'B02-01',
      name: '新联系人',
      phone: '13900139000',
      phoneCode: '+86',
      idType: 'passport',
      idNumber: 'E22222222',
      role: '主填写人',
      status: 'pending',
    });
    assert.equal(result.nextState.events[0].exhibitors.length, 3);
    assert.equal(result.nextState.signees.length, 3);
  });

  it('rejects duplicates against the latest event state', () => {
    const cases = [
      validRow({ boothNumber: ' a01 ' }),
      validRow({ customUid: 'current' }),
      validRow({ idNumber: 'e11111111' }),
    ];

    for (const row of cases) {
      assert.throws(
        () => prepareExhibitorImport({
          state: baseState(),
          eventId: 'evt-1',
          rows: [row],
          actor,
          nowIso: '2026-08-04T02:03:04.000Z',
          createExhibitorId: () => 'unused',
          createSigneeId: () => 'unused',
        }),
        (error: unknown) => error instanceof ExhibitorImportError && error.status === 409 && error.sourceRow === 2,
      );
    }
  });

  it('validates the whole batch before returning any mutation', () => {
    const state = baseState();
    const before = structuredClone(state);

    assert.throws(
      () => prepareExhibitorImport({
        state,
        eventId: 'evt-1',
        rows: [validRow(), validRow({ sourceRow: 3, boothNumber: 'C03', phone: 'bad' })],
        actor,
        nowIso: '2026-08-04T02:03:04.000Z',
        createExhibitorId: () => 'unused',
        createSigneeId: () => 'unused',
      }),
      (error: unknown) => error instanceof ExhibitorImportError && error.status === 400 && error.sourceRow === 3,
    );
    assert.deepEqual(state, before);
  });

  it('rejects missing events and oversized batches', () => {
    assert.throws(
      () => prepareExhibitorImport({
        state: baseState(),
        eventId: 'missing',
        rows: [validRow()],
        actor,
        nowIso: '2026-08-04T02:03:04.000Z',
        createExhibitorId: () => 'unused',
        createSigneeId: () => 'unused',
      }),
      (error: unknown) => error instanceof ExhibitorImportError && error.status === 404,
    );
    assert.throws(
      () => prepareExhibitorImport({
        state: baseState(),
        eventId: 'evt-1',
        rows: Array.from({ length: 501 }, (_, index) => validRow({ sourceRow: index + 2 })),
        actor,
        nowIso: '2026-08-04T02:03:04.000Z',
        createExhibitorId: () => 'unused',
        createSigneeId: () => 'unused',
      }),
      (error: unknown) => error instanceof ExhibitorImportError && error.status === 400,
    );
  });

  it('reports the spreadsheet row when an enabled-event ID card lacks verification', () => {
    assert.throws(
      () => prepareExhibitorImport({
        state: baseState(true),
        eventId: 'evt-1',
        rows: [validRow({ idType: 'idcard', idNumber: '11010519491231002X' })],
        actor,
        nowIso: '2026-08-05T01:02:03.000Z',
        createExhibitorId: () => 'exh-new',
        createSigneeId: () => 'usr-new',
      }),
      (error: unknown) => error instanceof ExhibitorImportError
        && error.status === 409
        && error.sourceRow === 2
        && error.field === 'idNumber',
    );
  });

  it('applies trusted verification metadata to both imported representations', () => {
    const metadata = {
      status: 'verified' as const,
      provider: 'tencent_faceid' as const,
      verifiedAt: '2026-08-05T01:02:03.000Z',
    };
    const result = prepareExhibitorImport({
      state: baseState(true),
      eventId: 'evt-1',
      rows: [validRow({ idType: 'idcard', idNumber: '11010519491231002X' })],
      actor,
      nowIso: '2026-08-05T01:02:03.000Z',
      createExhibitorId: () => 'exh-new',
      createSigneeId: () => 'usr-new',
      matchIdentityVerification: subject => {
        assert.deepEqual(subject, {
          eventId: 'evt-1', name: '新联系人', idType: 'idcard', idNumber: '11010519491231002X', sourceRow: 2,
        });
        return metadata;
      },
    });
    assert.deepEqual(result.addedExhibitors[0].identityVerification, metadata);
    assert.deepEqual(result.addedSignees[0].identityVerification, metadata);
  });
});
