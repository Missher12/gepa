import type { Event, Signee, TicketRecord, VerifyRecord } from '../store';
import { businessDate } from './businessDate';

export type TrafficRange = '24h' | '7d';

export interface TrafficPoint {
  label: string;
  key: string;
  verified: number;
  failed: number;
  total: number;
}

export interface DashboardSummary {
  totalEvents: number;
  totalExhibitors: number;
  totalSignees: number;
  signedInCount: number;
  signInRate: number;
  totalTickets: number;
  enteredTickets: number;
  pendingTickets: number;
  totalVerifyRecords: number;
  verifiedCount: number;
  failedCount: number;
  verifyRate: number | null;
}

export interface EventProgressItem {
  id: string;
  title: string;
  dateRange: string;
  location: string;
  exhibitorCount: number;
  signeeCount: number;
  signedInCount: number;
  progressPercent: number;
}

export function filterDashboardScope(
  events: Event[],
  signees: Signee[],
  tickets: TicketRecord[],
  verifyRecords: VerifyRecord[],
  selectedEventId: string,
) {
  const scopedEvents = selectedEventId
    ? events.filter((event) => event.id === selectedEventId)
    : events;
  const validEventIds = new Set(scopedEvents.map((event) => event.id));

  return {
    events: scopedEvents,
    signees: signees.filter((signee) => validEventIds.has(signee.eventId)),
    tickets: tickets.filter((ticket) => validEventIds.has(ticket.eventId)),
    verifyRecords: verifyRecords.filter((record) => {
      if (selectedEventId) return record.eventId === selectedEventId;
      return !record.eventId || validEventIds.has(record.eventId);
    }),
  };
}

export function computeDashboardSummary(
  events: Event[],
  signees: Signee[],
  tickets: TicketRecord[],
  verifyRecords: VerifyRecord[],
): DashboardSummary {
  const totalExhibitors = events.reduce((acc, event) => acc + (event.exhibitors?.length || 0), 0);
  const signedInCount = signees.filter((signee) => signee.status === 'signed_in').length;
  const signInRate = signees.length > 0 ? Math.round((signedInCount / signees.length) * 100) : 0;
  const enteredTickets = tickets.filter((ticket) => ticket.status === 'entered').length;
  const pendingTickets = Math.max(0, tickets.length - enteredTickets);
  const verifiedCount = verifyRecords.filter((record) => record.status === 'success').length;
  const failedCount = verifyRecords.filter((record) => record.status === 'failed').length;
  const verifyRate = verifyRecords.length > 0
    ? Math.round((verifiedCount / verifyRecords.length) * 100)
    : null;

  return {
    totalEvents: events.length,
    totalExhibitors,
    totalSignees: signees.length,
    signedInCount,
    signInRate,
    totalTickets: tickets.length,
    enteredTickets,
    pendingTickets,
    totalVerifyRecords: verifyRecords.length,
    verifiedCount,
    failedCount,
    verifyRate,
  };
}

export function buildSevenDayTrafficSeries(
  events: Event[],
  verifyRecords: VerifyRecord[],
  referenceNow: Date = new Date(),
): TrafficPoint[] {
  const eventMap = new Map(events.map((event) => [event.id, event]));
  const buckets = new Map<string, TrafficPoint>();
  const orderedKeys: string[] = [];

  for (let offset = 6; offset >= 0; offset--) {
    const day = new Date(referenceNow);
    day.setDate(day.getDate() - offset);
    const key = businessDate(undefined, day);
    const label = `${day.getMonth() + 1}/${day.getDate()}`;
    orderedKeys.push(key);
    buckets.set(key, { label, key, verified: 0, failed: 0, total: 0 });
  }

  for (const record of verifyRecords) {
    const parsedTime = new Date(record.time);
    if (Number.isNaN(parsedTime.getTime())) continue;
    const event = record.eventId ? eventMap.get(record.eventId) : undefined;
    const key = businessDate(event?.timeZone, parsedTime);
    const bucket = buckets.get(key);
    if (!bucket) continue;
    bucket.total += 1;
    if (record.status === 'success') bucket.verified += 1;
    else bucket.failed += 1;
  }

  return orderedKeys.map((key) => buckets.get(key)!);
}

export function buildHourlyTrafficSeries(
  verifyRecords: VerifyRecord[],
  referenceNow: Date = new Date(),
  hours = 12,
): TrafficPoint[] {
  const bucketCount = Math.max(1, hours);
  const endHour = new Date(referenceNow);
  endHour.setMinutes(0, 0, 0);

  const buckets = new Map<string, TrafficPoint>();
  const orderedKeys: string[] = [];

  for (let offset = bucketCount - 1; offset >= 0; offset--) {
    const slot = new Date(endHour.getTime() - offset * 60 * 60 * 1000);
    const key = `${slot.getFullYear()}-${slot.getMonth()}-${slot.getDate()}-${slot.getHours()}`;
    const label = `${String(slot.getHours()).padStart(2, '0')}:00`;
    orderedKeys.push(key);
    buckets.set(key, { label, key, verified: 0, failed: 0, total: 0 });
  }

  for (const record of verifyRecords) {
    const parsedTime = new Date(record.time);
    if (Number.isNaN(parsedTime.getTime())) continue;
    const key = `${parsedTime.getFullYear()}-${parsedTime.getMonth()}-${parsedTime.getDate()}-${parsedTime.getHours()}`;
    const bucket = buckets.get(key);
    if (!bucket) continue;
    bucket.total += 1;
    if (record.status === 'success') bucket.verified += 1;
    else bucket.failed += 1;
  }

  return orderedKeys.map((key) => buckets.get(key)!);
}

export function findPeakTrafficPoint(series: TrafficPoint[]): TrafficPoint | null {
  let peak: TrafficPoint | null = null;
  for (const point of series) {
    if (point.total > 0 && (!peak || point.total > peak.total)) {
      peak = point;
    }
  }
  return peak;
}

export function buildEventProgressItems(events: Event[], signees: Signee[]): EventProgressItem[] {
  return events.map((event) => {
    const eventSignees = signees.filter((signee) => signee.eventId === event.id);
    const signedInCount = eventSignees.filter((signee) => signee.status === 'signed_in').length;
    const progressPercent = eventSignees.length > 0
      ? Math.round((signedInCount / eventSignees.length) * 100)
      : 0;
    return {
      id: event.id,
      title: event.title,
      dateRange: event.dateEnd && event.dateEnd !== event.date ? `${event.date} - ${event.dateEnd}` : event.date,
      location: event.location || '主会场',
      exhibitorCount: event.exhibitors?.length || 0,
      signeeCount: eventSignees.length,
      signedInCount,
      progressPercent,
    };
  });
}

export interface ChannelDistributionItem {
  label: string;
  count: number;
  percent: number;
}

export function buildChannelDistribution(
  verifyRecords: VerifyRecord[],
  signees: Signee[],
  tickets: TicketRecord[],
): ChannelDistributionItem[] {
  const counts = new Map<string, number>();

  for (const record of verifyRecords) {
    const label = record.status === 'failed'
      ? '异常拦截'
      : record.type?.trim() || '常规通道';
    counts.set(label, (counts.get(label) || 0) + 1);
  }

  if (counts.size === 0) {
    const signed = signees.filter((s) => s.status === 'signed_in').length;
    const pending = Math.max(0, signees.length - signed);
    const entered = tickets.filter((t) => t.status === 'entered').length;
    const pendingTkt = Math.max(0, tickets.length - entered);
    if (signed > 0) counts.set('已签到人员', signed);
    if (pending > 0) counts.set('待签到人员', pending);
    if (entered > 0) counts.set('已入场赠票', entered);
    if (pendingTkt > 0) counts.set('待核销赠票', pendingTkt);
  }

  const total = Array.from(counts.values()).reduce((acc, v) => acc + v, 0);
  if (total === 0) return [];

  return Array.from(counts.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5)
    .map(([label, count]) => ({
      label,
      count,
      percent: Number(((count / total) * 100).toFixed(1)),
    }));
}

