export function reconcileSettingsDraft<T extends Record<string, unknown>>(
  current: T,
  baseline: T,
  incoming: T,
): T {
  const keys = new Set([...Object.keys(current), ...Object.keys(baseline)]);
  const isDirty = [...keys].some((key) => !Object.is(current[key], baseline[key]));
  return isDirty ? current : incoming;
}
