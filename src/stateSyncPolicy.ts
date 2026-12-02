export type DeletedIds = Record<string, string[]>;

export function canApplyInitialState(input: {
  requestAuthenticated: boolean;
  currentAuthenticated: boolean;
  requestSessionEpoch: number;
  currentSessionEpoch: number;
}): boolean {
  return input.requestAuthenticated === input.currentAuthenticated
    && input.requestSessionEpoch === input.currentSessionEpoch;
}

export function canApplyRemoteState(input: {
  fetchSessionEpoch: number;
  currentSessionEpoch: number;
  fetchRevision: number;
  currentRevision: number;
  fetchEpoch: number;
  currentFetchEpoch: number;
  saving: boolean;
  dirty: boolean;
}): boolean {
  return input.fetchSessionEpoch === input.currentSessionEpoch
    && input.fetchRevision === input.currentRevision
    && input.fetchEpoch === input.currentFetchEpoch
    && !input.saving
    && !input.dirty;
}

export function confirmDeletedIds(pending: DeletedIds, acknowledged: DeletedIds): DeletedIds {
  const next: DeletedIds = {};
  for (const [collection, ids] of Object.entries(pending)) {
    const confirmed = new Set(acknowledged[collection] || []);
    const remaining = ids.filter((id) => !confirmed.has(id));
    if (remaining.length > 0) next[collection] = remaining;
  }
  return next;
}
