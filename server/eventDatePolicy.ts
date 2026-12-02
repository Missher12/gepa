const DEFAULT_EVENT_TIME_ZONE = 'Asia/Shanghai';

function partsFor(timeZone: string, date: Date) {
  return new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);
}

export function eventBusinessDate(event: { timeZone?: unknown }, date = new Date()) {
  const timeZone = typeof event.timeZone === 'string' && event.timeZone.trim()
    ? event.timeZone.trim()
    : DEFAULT_EVENT_TIME_ZONE;
  let parts: Intl.DateTimeFormatPart[];
  try {
    parts = partsFor(timeZone, date);
  } catch {
    parts = partsFor(DEFAULT_EVENT_TIME_ZONE, date);
  }
  const values = Object.fromEntries(parts.map(({ type, value }) => [type, value]));
  return `${values.year}-${values.month}-${values.day}`;
}

export { DEFAULT_EVENT_TIME_ZONE };
