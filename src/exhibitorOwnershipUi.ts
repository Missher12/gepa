type OwnershipActor = {
  userId?: string | null;
  role?: string | null;
  permissions?: string[] | null;
};

type OwnedExhibitor = {
  createdByUserId?: string | null;
};

type ExhibitorCreator = {
  createdByUserId?: unknown;
  createdByName?: unknown;
};

export type ExhibitorCreatorTone = {
  key: string;
  containerClassName: string;
  iconClassName: string;
  labelClassName: string;
  valueClassName: string;
};

const CREATOR_TONES: ExhibitorCreatorTone[] = [
  { key: 'indigo', containerClassName: 'border-indigo-200 bg-indigo-50', iconClassName: 'text-indigo-600', labelClassName: 'text-indigo-700', valueClassName: 'text-indigo-900' },
  { key: 'sky', containerClassName: 'border-sky-200 bg-sky-50', iconClassName: 'text-sky-600', labelClassName: 'text-sky-700', valueClassName: 'text-sky-900' },
  { key: 'teal', containerClassName: 'border-teal-200 bg-teal-50', iconClassName: 'text-teal-600', labelClassName: 'text-teal-700', valueClassName: 'text-teal-900' },
  { key: 'emerald', containerClassName: 'border-emerald-200 bg-emerald-50', iconClassName: 'text-emerald-600', labelClassName: 'text-emerald-700', valueClassName: 'text-emerald-900' },
  { key: 'orange', containerClassName: 'border-orange-200 bg-orange-50', iconClassName: 'text-orange-600', labelClassName: 'text-orange-700', valueClassName: 'text-orange-900' },
  { key: 'rose', containerClassName: 'border-rose-200 bg-rose-50', iconClassName: 'text-rose-600', labelClassName: 'text-rose-700', valueClassName: 'text-rose-900' },
  { key: 'violet', containerClassName: 'border-violet-200 bg-violet-50', iconClassName: 'text-violet-600', labelClassName: 'text-violet-700', valueClassName: 'text-violet-900' },
];

const LEGACY_TONE: ExhibitorCreatorTone = {
  key: 'legacy',
  containerClassName: 'border-amber-300 bg-amber-50',
  iconClassName: 'text-amber-600',
  labelClassName: 'text-amber-700',
  valueClassName: 'text-amber-900',
};

export function exhibitorCreatorLabel(exhibitor: ExhibitorCreator): string {
  const creatorName = typeof exhibitor.createdByName === 'string'
    ? exhibitor.createdByName.trim()
    : '';
  return creatorName || '历史数据（未记录）';
}

export function exhibitorCreatorTone(exhibitor: ExhibitorCreator): ExhibitorCreatorTone {
  const userId = typeof exhibitor.createdByUserId === 'string' || typeof exhibitor.createdByUserId === 'number'
    ? String(exhibitor.createdByUserId).trim()
    : '';
  const creatorName = typeof exhibitor.createdByName === 'string'
    ? exhibitor.createdByName.trim().toLocaleLowerCase()
    : '';
  const stableKey = userId || creatorName;
  if (!stableKey) return LEGACY_TONE;

  let hash = 2166136261;
  for (let index = 0; index < stableKey.length; index += 1) {
    hash ^= stableKey.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return CREATOR_TONES[(hash >>> 0) % CREATOR_TONES.length];
}

function isFullAdmin(actor: OwnershipActor): boolean {
  return actor.role === 'super_admin';
}

export function canDeleteExhibitorInUi(actor: OwnershipActor, exhibitor: OwnedExhibitor): boolean {
  if (isFullAdmin(actor)) return true;
  return Boolean(actor.userId && exhibitor.createdByUserId && String(actor.userId) === String(exhibitor.createdByUserId));
}

export function canDeleteEventWithExhibitors(actor: OwnershipActor, exhibitors: OwnedExhibitor[]): boolean {
  return (Array.isArray(exhibitors) ? exhibitors : []).every(exhibitor => canDeleteExhibitorInUi(actor, exhibitor));
}
