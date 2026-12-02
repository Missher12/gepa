const DEFAULT_TIME_ZONE = 'Asia/Shanghai';

export function businessDate(timeZone?: unknown, date = new Date()) {
  const resolvedTimeZone = typeof timeZone === 'string' && timeZone.trim() ? timeZone.trim() : DEFAULT_TIME_ZONE;
  try {
    const values = Object.fromEntries(new Intl.DateTimeFormat('en-CA', {
      timeZone: resolvedTimeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(date).map(({ type, value }) => [type, value]));
    return `${values.year}-${values.month}-${values.day}`;
  } catch {
    return businessDate(DEFAULT_TIME_ZONE, date);
  }
}

export function spreadsheetDate(value: Date) {
  const year = value.getFullYear();
  const month = String(value.getMonth() + 1).padStart(2, '0');
  const day = String(value.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}
