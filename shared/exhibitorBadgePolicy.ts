function normalizedBadgePrefix(boothNumber: unknown): string {
  return String(boothNumber || 'B').trim().slice(0, 50) || 'B';
}

export function formatExhibitorBadgeNumber(boothNumber: unknown, ordinal: number): string {
  const safeOrdinal = Number.isSafeInteger(ordinal) && ordinal > 0 ? ordinal : 1;
  return `${normalizedBadgePrefix(boothNumber)}-${String(safeOrdinal).padStart(2, '0')}`;
}

export function allocateExhibitorBadgeNumbers(
  existing: readonly any[],
  boothNumber: unknown,
  count: number,
): string[] {
  const prefix = normalizedBadgePrefix(boothNumber);
  const marker = `${prefix}-`;
  const used = new Set<number>();
  for (const signee of Array.isArray(existing) ? existing : []) {
    const badge = String(signee?.badgeNumber || '').trim();
    if (!badge.startsWith(marker)) continue;
    const suffix = badge.slice(marker.length);
    if (/^\d+$/.test(suffix)) used.add(Number(suffix));
  }

  const wanted = Number.isFinite(count) ? Math.max(0, Math.floor(count)) : 0;
  const badges: string[] = [];
  let candidate = 1;
  while (badges.length < wanted) {
    while (used.has(candidate)) candidate += 1;
    used.add(candidate);
    badges.push(formatExhibitorBadgeNumber(prefix, candidate));
    candidate += 1;
  }
  return badges;
}

export function repairMissingExhibitorBadgeNumbers(
  events: readonly any[],
  signees: readonly any[],
): { signees: any[]; changed: boolean; changedCount: number } {
  const source = Array.isArray(signees) ? signees : [];
  let repaired: any[] = source as any[];
  let changedCount = 0;

  for (const event of Array.isArray(events) ? events : []) {
    const eventId = String(event?.id || '');
    if (!eventId) continue;
    for (const exhibitor of Array.isArray(event?.exhibitors) ? event.exhibitors : []) {
      const exhibitorId = String(exhibitor?.id || '');
      if (!exhibitorId) continue;

      const linked = source
        .map((signee, index) => ({ signee, index }))
        .filter(({ signee }) => (
          String(signee?.eventId || '') === eventId
          && String(signee?.exhibitorId || '') === exhibitorId
        ));
      if (linked.length === 0 || linked.every(({ signee }) => String(signee?.badgeNumber || '').trim())) continue;

      const canonicalOrder = [...linked].sort((left, right) => {
        const leftRank = left.signee?.role === '主填写人' ? 0 : 1;
        const rightRank = right.signee?.role === '主填写人' ? 0 : 1;
        return leftRank - rightRank || left.index - right.index;
      });
      canonicalOrder.forEach(({ signee, index }, position) => {
        const badgeNumber = formatExhibitorBadgeNumber(exhibitor.boothNumber, position + 1);
        if (String(signee?.badgeNumber || '').trim() === badgeNumber) return;
        if (repaired === source) repaired = [...source];
        repaired[index] = { ...signee, badgeNumber };
        changedCount += 1;
      });
    }
  }

  return { signees: repaired, changed: changedCount > 0, changedCount };
}
