import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  ExhibitorOwnershipError,
  applyExhibitorOwnership,
  assertExhibitorDeletesAllowed,
  canDeleteExhibitor,
  isFullExhibitorAdmin,
} from './exhibitorOwnershipPolicy.js';

const creator = {
  userId: 'user-a',
  username: '招商甲',
  role: 'event_admin',
  permissions: ['events'],
};

const otherEventAdmin = {
  userId: 'user-b',
  username: '招商乙',
  role: 'event_admin',
  permissions: ['events'],
};

describe('exhibitor ownership policy', () => {
  it('allows only the creator or any super administrator role to delete an owned exhibitor', () => {
    const exhibitor = { id: 'exh-1', createdByUserId: 'user-a' };
    const fullAdmin = { userId: 'admin-1', role: 'super_admin', permissions: ['all'] };
    const expandedPermissionsAdmin = { userId: 'admin-2', role: 'super_admin', permissions: ['events', 'settings', 'users'] };

    assert.equal(canDeleteExhibitor(creator, exhibitor), true);
    assert.equal(canDeleteExhibitor(otherEventAdmin, exhibitor), false);
    assert.equal(canDeleteExhibitor(fullAdmin, exhibitor), true);
    assert.equal(canDeleteExhibitor(expandedPermissionsAdmin, exhibitor), true);
    assert.equal(isFullExhibitorAdmin(fullAdmin), true);
    assert.equal(isFullExhibitorAdmin(expandedPermissionsAdmin), true);
  });

  it('keeps legacy ownerless exhibitors administrator-only', () => {
    assert.equal(canDeleteExhibitor(creator, { id: 'legacy' }), false);
    assert.equal(canDeleteExhibitor({ userId: 'admin-1', role: 'super_admin', permissions: ['all'] }, { id: 'legacy' }), true);
  });

  it('rejects explicit foreign exhibitor deletion and containing-event deletion', () => {
    const events = [{
      id: 'evt-1',
      exhibitors: [
        { id: 'exh-own', createdByUserId: 'user-a' },
        { id: 'exh-foreign', createdByUserId: 'user-b' },
      ],
    }];

    assert.throws(
      () => assertExhibitorDeletesAllowed(events, ['exh-foreign'], [], creator),
      (error: unknown) => error instanceof ExhibitorOwnershipError && error.status === 403,
    );
    assert.throws(
      () => assertExhibitorDeletesAllowed(events, [], ['evt-1'], creator),
      (error: unknown) => error instanceof ExhibitorOwnershipError && error.status === 403,
    );
    assert.doesNotThrow(() => assertExhibitorDeletesAllowed(events, ['exh-own'], [], creator));
  });

  it('preserves existing provenance and stamps every new exhibitor from the server actor', () => {
    const existing = [{
      id: 'evt-1',
      exhibitors: [{
        id: 'exh-existing',
        name: '原展商',
        createdByUserId: 'original-user',
        createdByName: '原创建人',
        createdAt: '2026-08-01T01:02:03.000Z',
      }],
    }];
    const incoming = [{
      id: 'evt-1',
      exhibitors: [
        {
          id: 'exh-existing',
          name: '已编辑展商',
          createdByUserId: 'spoofed-user',
          createdByName: '伪造创建人',
          createdAt: '2099-01-01T00:00:00.000Z',
        },
        {
          id: 'exh-new',
          name: '新展商',
          createdByUserId: 'spoofed-user',
          createdByName: '伪造创建人',
          createdAt: '2099-01-01T00:00:00.000Z',
        },
      ],
    }];

    const result = applyExhibitorOwnership(incoming, existing, creator, '2026-08-04T02:03:04.000Z');
    const [preserved, stamped] = result[0].exhibitors;

    assert.deepEqual(
      {
        createdByUserId: preserved.createdByUserId,
        createdByName: preserved.createdByName,
        createdAt: preserved.createdAt,
      },
      {
        createdByUserId: 'original-user',
        createdByName: '原创建人',
        createdAt: '2026-08-01T01:02:03.000Z',
      },
    );
    assert.deepEqual(
      {
        createdByUserId: stamped.createdByUserId,
        createdByName: stamped.createdByName,
        createdAt: stamped.createdAt,
      },
      {
        createdByUserId: 'user-a',
        createdByName: '招商甲',
        createdAt: '2026-08-04T02:03:04.000Z',
      },
    );
    assert.equal(incoming[0].exhibitors[1].createdByUserId, 'spoofed-user');
  });
});
