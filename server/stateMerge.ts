export type Identified = { id?: string | number };

type MergeAdminCollectionOptions<T extends Identified> = {
  incoming: T[];
  existing: T[];
  deletedIds?: Array<string | number>;
  staleWrite: boolean;
  mergeExisting?: (incoming: T, existing: T) => T;
};

type MergeScopedAdminCollectionOptions<T extends Identified> = MergeAdminCollectionOptions<T> & {
  isWritable: (item: T) => boolean;
};

export function isStaleWrite(incomingVersion: unknown, existingVersion: unknown): boolean {
  const incoming = Number(incomingVersion || 0);
  const existing = Number(existingVersion || 0);
  return Number.isFinite(incoming) && Number.isFinite(existing) && incoming > 0 && incoming < existing;
}

export function hasMatchingStateVersion(requestedVersion: unknown, currentVersion: unknown): boolean {
  if (typeof requestedVersion !== 'string' || !/^\d+$/.test(requestedVersion)) return false;
  const requested = Number(requestedVersion);
  const current = typeof currentVersion === 'number' && Number.isSafeInteger(currentVersion) && currentVersion >= 0 ? currentVersion : 0;
  return Number.isSafeInteger(requested) && requested === current;
}

export function mergeAdminCollection<T extends Identified>({
  incoming,
  existing,
  deletedIds = [],
  staleWrite,
  mergeExisting,
}: MergeAdminCollectionOptions<T>): T[] {
  const deleteSet = new Set(deletedIds.map(String));
  const cleanExisting = existing.filter(item => !item.id || !deleteSet.has(String(item.id)));
  const cleanIncoming = incoming.filter(item => !item.id || !deleteSet.has(String(item.id)));

  if (cleanIncoming.length === 0) return cleanExisting;
  if (cleanExisting.length === 0) return cleanIncoming;

  const existingMap = new Map(cleanExisting.filter(item => item.id).map(item => [String(item.id), item]));
  const seen = new Set<string>();
  const result: T[] = [];

  for (const item of cleanIncoming) {
    if (!item.id) {
      result.push(item);
      continue;
    }
    const id = String(item.id);
    seen.add(id);
    const existingItem = existingMap.get(id);
    result.push(existingItem && mergeExisting ? mergeExisting(item, existingItem) : item);
  }

  if (staleWrite) {
    for (const item of cleanExisting) {
      if (item.id && !seen.has(String(item.id))) result.push(item);
    }
  }

  return result;
}

export function mergeScopedAdminCollection<T extends Identified>({
  incoming,
  existing,
  deletedIds = [],
  staleWrite,
  mergeExisting,
  isWritable,
}: MergeScopedAdminCollectionOptions<T>): T[] {
  const writableExisting = existing.filter(isWritable);
  const preservedExisting = existing.filter(item => !isWritable(item));
  const writableIncoming = incoming.filter(isWritable);
  const writableIds = new Set(
    [...writableExisting, ...writableIncoming]
      .filter(item => item.id !== undefined && item.id !== null)
      .map(item => String(item.id)),
  );
  const scopedDeletedIds = deletedIds.filter(id => writableIds.has(String(id)));

  return [
    ...mergeAdminCollection({
      incoming: writableIncoming,
      existing: writableExisting,
      deletedIds: scopedDeletedIds,
      staleWrite,
      mergeExisting,
    }),
    ...preservedExisting,
  ];
}
