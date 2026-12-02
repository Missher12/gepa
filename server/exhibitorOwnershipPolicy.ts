export type ExhibitorOwnershipActor = {
  userId?: unknown;
  username?: unknown;
  role?: string;
  permissions?: unknown;
};

type ExhibitorRecord = {
  id?: unknown;
  createdByUserId?: unknown;
  createdByName?: unknown;
  createdAt?: unknown;
  [key: string]: unknown;
};

type EventRecord = {
  id?: unknown;
  exhibitors?: ExhibitorRecord[];
  [key: string]: unknown;
};

export class ExhibitorOwnershipError extends Error {
  constructor(public readonly status: number, message: string) {
    super(message);
    this.name = 'ExhibitorOwnershipError';
  }
}

function actorUserId(actor: ExhibitorOwnershipActor | undefined): string {
  return actor?.userId === undefined || actor?.userId === null ? '' : String(actor.userId);
}

export function isFullExhibitorAdmin(actor: ExhibitorOwnershipActor | undefined): boolean {
  return actor?.role === 'super_admin';
}

export function canDeleteExhibitor(
  actor: ExhibitorOwnershipActor | undefined,
  exhibitor: ExhibitorRecord | undefined,
): boolean {
  if (isFullExhibitorAdmin(actor)) return true;
  const userId = actorUserId(actor);
  const ownerId = exhibitor?.createdByUserId === undefined || exhibitor?.createdByUserId === null
    ? ''
    : String(exhibitor.createdByUserId);
  return Boolean(userId && ownerId && userId === ownerId);
}

export function assertExhibitorDeletesAllowed(
  events: EventRecord[],
  exhibitorIds: Array<string | number>,
  deletedEventIds: Array<string | number>,
  actor: ExhibitorOwnershipActor | undefined,
): void {
  if (isFullExhibitorAdmin(actor)) return;

  const exhibitorDeleteSet = new Set(exhibitorIds.map(String));
  const eventDeleteSet = new Set(deletedEventIds.map(String));
  for (const event of Array.isArray(events) ? events : []) {
    const deletingEvent = event.id !== undefined && event.id !== null && eventDeleteSet.has(String(event.id));
    for (const exhibitor of Array.isArray(event.exhibitors) ? event.exhibitors : []) {
      const deletingExhibitor = exhibitor.id !== undefined && exhibitor.id !== null
        && exhibitorDeleteSet.has(String(exhibitor.id));
      if ((deletingEvent || deletingExhibitor) && !canDeleteExhibitor(actor, exhibitor)) {
        throw new ExhibitorOwnershipError(403, '只能删除自己创建的展商');
      }
    }
  }
}

export function applyExhibitorOwnership<T extends EventRecord>(
  events: T[],
  existingEvents: EventRecord[],
  actor: ExhibitorOwnershipActor | undefined,
  nowIso: string,
): T[] {
  const userId = actorUserId(actor);
  if (!userId) {
    throw new ExhibitorOwnershipError(403, '当前账号缺少稳定用户标识，无法创建展商');
  }
  const createdByName = String(actor?.username || '').trim();
  const existingEventMap = new Map(
    (Array.isArray(existingEvents) ? existingEvents : [])
      .filter(event => event.id !== undefined && event.id !== null)
      .map(event => [String(event.id), event]),
  );

  return (Array.isArray(events) ? events : []).map((event) => {
    const existingEvent = event.id === undefined || event.id === null
      ? undefined
      : existingEventMap.get(String(event.id));
    const existingExhibitorMap = new Map(
      (Array.isArray(existingEvent?.exhibitors) ? existingEvent.exhibitors : [])
        .filter(exhibitor => exhibitor.id !== undefined && exhibitor.id !== null)
        .map(exhibitor => [String(exhibitor.id), exhibitor]),
    );
    const exhibitors = (Array.isArray(event.exhibitors) ? event.exhibitors : []).map((exhibitor) => {
      const existing = exhibitor.id === undefined || exhibitor.id === null
        ? undefined
        : existingExhibitorMap.get(String(exhibitor.id));
      if (existing) {
        return {
          ...exhibitor,
          createdByUserId: existing.createdByUserId,
          createdByName: existing.createdByName,
          createdAt: existing.createdAt,
        };
      }
      return {
        ...exhibitor,
        createdByUserId: userId,
        createdByName,
        createdAt: nowIso,
      };
    });
    return { ...event, exhibitors } as T;
  });
}
