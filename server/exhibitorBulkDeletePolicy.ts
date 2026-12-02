import {
  assertExhibitorDeletesAllowed,
  type ExhibitorOwnershipActor,
} from './exhibitorOwnershipPolicy.js';

export const MAX_EXHIBITOR_BULK_DELETE = 500;

export class ExhibitorBulkDeleteError extends Error {
  constructor(public readonly status: number, message: string) {
    super(message);
    this.name = 'ExhibitorBulkDeleteError';
  }
}

type DeleteExhibitorsInput = {
  state: any;
  eventId: string;
  exhibitorIds: unknown;
  actor: ExhibitorOwnershipActor;
};

function recordId(value: unknown): string {
  return value === undefined || value === null ? '' : String(value);
}

export function deleteExhibitorsFromState(input: DeleteExhibitorsInput) {
  if (!Array.isArray(input.exhibitorIds) || input.exhibitorIds.length === 0) {
    throw new ExhibitorBulkDeleteError(400, '请选择要删除的展商');
  }

  const normalizedIds = input.exhibitorIds.map((value) => {
    if (typeof value !== 'string' || !value.trim()) {
      throw new ExhibitorBulkDeleteError(400, '展商 ID 格式不正确');
    }
    return value.trim();
  });
  const exhibitorIds = [...new Set(normalizedIds)];
  if (exhibitorIds.length > MAX_EXHIBITOR_BULK_DELETE) {
    throw new ExhibitorBulkDeleteError(400, `单次最多删除 ${MAX_EXHIBITOR_BULK_DELETE} 个展商`);
  }

  const events = Array.isArray(input.state?.events) ? input.state.events : [];
  const event = events.find((item: any) => recordId(item?.id) === recordId(input.eventId));
  if (!event) throw new ExhibitorBulkDeleteError(404, '活动不存在');

  const exhibitors = Array.isArray(event.exhibitors) ? event.exhibitors : [];
  const presentIds = new Set(exhibitors.map((item: any) => recordId(item?.id)).filter(Boolean));
  if (exhibitorIds.some((id) => !presentIds.has(id))) {
    throw new ExhibitorBulkDeleteError(404, '部分展商已不存在，请刷新后重试');
  }

  assertExhibitorDeletesAllowed([event], exhibitorIds, [], input.actor);

  const deleteSet = new Set(exhibitorIds);
  const signees = Array.isArray(input.state?.signees) ? input.state.signees : [];
  const deletedSignees = signees.filter((item: any) => deleteSet.has(recordId(item?.exhibitorId)));
  const deletedSigneeIds = new Set(deletedSignees.map((item: any) => recordId(item?.id)).filter(Boolean));
  const verifyRecords = Array.isArray(input.state?.verifyRecords) ? input.state.verifyRecords : [];
  const deletedVerifyRecords = verifyRecords.filter((item: any) => deletedSigneeIds.has(recordId(item?.signeeId)));
  const remainingExhibitors = exhibitors.filter((item: any) => !deleteSet.has(recordId(item?.id)));

  const nextState = {
    ...input.state,
    events: events.map((item: any) => (
      item === event ? { ...item, exhibitors: remainingExhibitors } : item
    )),
    signees: signees.filter((item: any) => !deleteSet.has(recordId(item?.exhibitorId))),
    verifyRecords: verifyRecords.filter((item: any) => !deletedSigneeIds.has(recordId(item?.signeeId))),
  };

  return {
    nextState,
    deletedExhibitorIds: exhibitorIds,
    deletedExhibitorCount: exhibitors.length - remainingExhibitors.length,
    deletedSigneeCount: deletedSignees.length,
    deletedVerifyRecordCount: deletedVerifyRecords.length,
  };
}
