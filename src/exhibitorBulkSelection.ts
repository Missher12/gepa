import { canDeleteExhibitorInUi } from './exhibitorOwnershipUi.js';

type SelectionActor = {
  userId?: string | null;
  role?: string | null;
  permissions?: string[] | null;
};

type SelectableExhibitor = {
  id?: unknown;
  createdByUserId?: string | null;
};

function visibleDeletableIds(exhibitors: SelectableExhibitor[], actor: SelectionActor): string[] {
  const seen = new Set<string>();
  const ids: string[] = [];
  for (const exhibitor of Array.isArray(exhibitors) ? exhibitors : []) {
    const id = typeof exhibitor.id === 'string' ? exhibitor.id.trim() : '';
    if (!id || seen.has(id) || !canDeleteExhibitorInUi(actor, exhibitor)) continue;
    seen.add(id);
    ids.push(id);
  }
  return ids;
}

export function selectVisibleDeletableExhibitors(
  exhibitors: SelectableExhibitor[],
  actor: SelectionActor,
  limit = 500,
) {
  const ids = visibleDeletableIds(exhibitors, actor);
  return {
    ids: ids.slice(0, Math.max(0, limit)),
    truncated: ids.length > Math.max(0, limit),
  };
}

export function retainVisibleSelectedExhibitors(
  selected: Iterable<string>,
  exhibitors: SelectableExhibitor[],
  actor: SelectionActor,
) {
  const visible = new Set(visibleDeletableIds(exhibitors, actor));
  return [...new Set(selected)].filter((id) => visible.has(id));
}
