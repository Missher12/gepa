import {
  evaluateVerifyRecordDeletion,
  hasVerifyRecordCleanupPermission,
  selectExpiredVerifyRecordIds,
  type VerifyRecordLike,
} from '../shared/verifyRecordCleanupPolicy.js';

type MutableVerifyRecordState = {
  verifyRecords?: unknown;
  [key: string]: unknown;
};

type StoredVerifyRecord = VerifyRecordLike & {
  id: string;
  type?: unknown;
  [key: string]: unknown;
};

export class VerifyRecordCleanupError extends Error {
  constructor(
    message: string,
    public readonly status: 403 | 404 | 409,
  ) {
    super(message);
    this.name = 'VerifyRecordCleanupError';
  }
}

function recordsFrom(state: MutableVerifyRecordState): StoredVerifyRecord[] {
  return Array.isArray(state.verifyRecords)
    ? state.verifyRecords.filter((record): record is StoredVerifyRecord => (
      Boolean(record)
      && typeof record === 'object'
      && typeof (record as StoredVerifyRecord).id === 'string'
    ))
    : [];
}

function rawRecordsFrom(state: MutableVerifyRecordState): unknown[] {
  return Array.isArray(state.verifyRecords) ? state.verifyRecords : [];
}

function storedRecordId(value: unknown): string | undefined {
  if (!value || typeof value !== 'object') return undefined;
  return typeof (value as { id?: unknown }).id === 'string'
    ? (value as { id: string }).id
    : undefined;
}

export function deleteVerifyRecordFromState(
  state: MutableVerifyRecordState,
  permissions: readonly string[],
  recordId: string,
  now = new Date(),
): StoredVerifyRecord {
  const records = recordsFrom(state);
  const record = records.find(item => item.id === recordId);
  if (!record) {
    throw new VerifyRecordCleanupError('核销记录不存在或已被删除', 404);
  }

  const decision = evaluateVerifyRecordDeletion(state, permissions, record, now);
  if (decision.reason === 'forbidden') {
    throw new VerifyRecordCleanupError('无权删除这类核销记录', 403);
  }
  if (!decision.allowed) {
    const message = decision.reason === 'missing-association'
      ? '无法确认这条核销记录已经过期，不能删除'
      : '这条成功核销记录仍在有效期内，不能删除';
    throw new VerifyRecordCleanupError(message, 409);
  }

  state.verifyRecords = rawRecordsFrom(state).filter(item => storedRecordId(item) !== recordId);
  return record;
}

export function cleanupExpiredVerifyRecordsFromState(
  state: MutableVerifyRecordState,
  permissions: readonly string[],
  eventId?: string,
  now = new Date(),
): { deletedIds: string[]; deletedRecords: StoredVerifyRecord[] } {
  if (!hasVerifyRecordCleanupPermission(permissions)) {
    throw new VerifyRecordCleanupError('无权清理核销记录', 403);
  }

  const records = recordsFrom(state);
  const deletedIds = selectExpiredVerifyRecordIds(state, permissions, eventId, now);
  if (deletedIds.length === 0) {
    return { deletedIds: [], deletedRecords: [] };
  }

  const deletedIdSet = new Set(deletedIds);
  const deletedRecords = records.filter(record => deletedIdSet.has(record.id));
  state.verifyRecords = rawRecordsFrom(state)
    .filter(record => !deletedIdSet.has(storedRecordId(record) || ''));
  return { deletedIds, deletedRecords };
}
