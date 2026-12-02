import type { Event, Exhibitor, Signee } from '../store';

export type EventLifecycleStatus = 'ongoing' | 'upcoming' | 'paused' | 'archived';

export interface EventDirectoryCardMeta {
  code: string;
  status: EventLifecycleStatus;
  statusLabel: string;
  linkModeLabel: string;
  dateRange: string;
  registerDeadline: string;
  avatarOpenDate: string;
  badgeOpenDate: string;
  venueIndex: number;
}

function shiftMonthDay(isoDate: string, deltaDays: number): string {
  const parsed = new Date(`${isoDate}T00:00:00`);
  if (Number.isNaN(parsed.getTime())) return '--';
  parsed.setDate(parsed.getDate() + deltaDays);
  const mm = String(parsed.getMonth() + 1).padStart(2, '0');
  const dd = String(parsed.getDate()).padStart(2, '0');
  return `${mm}-${dd}`;
}

export function deriveEventDirectoryMeta(
  event: Event,
  index: number,
  referenceDate: Date = new Date('2026-12-02T12:00:00'),
): EventDirectoryCardMeta {
  const start = new Date(`${event.date}T00:00:00`);
  const end = new Date(`${event.dateEnd || event.date}T23:59:59`);

  let status: EventLifecycleStatus = 'ongoing';
  if (!Number.isNaN(start.getTime()) && !Number.isNaN(end.getTime())) {
    if (referenceDate.getTime() > end.getTime()) {
      status = 'archived';
    } else if (referenceDate.getTime() < start.getTime() && start.getTime() - referenceDate.getTime() > 7 * 86400000) {
      status = 'upcoming';
    } else {
      status = 'ongoing';
    }
  }

  const STATUS_LABELS: Record<EventLifecycleStatus, string> = {
    ongoing: '进行中',
    upcoming: '即将开始',
    paused: '已暂停',
    archived: '已归档',
  };
  const statusLabel = STATUS_LABELS[status];

  const cityCode = event.title.includes('上海') || event.location?.includes('上海')
    ? 'SH'
    : event.title.includes('深圳') || event.location?.includes('深圳')
      ? 'SZ'
      : event.title.includes('港澳') || event.location?.includes('横琴')
        ? 'GD'
        : 'GZ';
  const year = (event.date || '2026').slice(0, 4);
  const code = `FF-${cityCode}-${year}${String(index + 1).padStart(2, '0')}`;

  const formatMonthDay = (value: string | undefined, fallbackDelta: number) => {
    if (value && value.length >= 10) {
      return value.slice(5, 10);
    }
    return shiftMonthDay(event.date, fallbackDelta);
  };

  const effectiveLinkMode = event.defaultLinkMode || (event.businessPassword ? 'unified' : 'independent');

  return {
    code,
    status,
    statusLabel,
    linkModeLabel: effectiveLinkMode === 'unified' ? '统一链接' : '独立链接',
    dateRange: event.dateEnd && event.dateEnd !== event.date ? `${event.date} ~ ${event.dateEnd}` : event.date,
    registerDeadline: formatMonthDay(event.registrationDeadline, -3),
    avatarOpenDate: formatMonthDay(event.avatarOpenAt, -10),
    badgeOpenDate: formatMonthDay(event.badgeOpenAt, -2),
    venueIndex: index % 3,
  };
}

export interface BoothDirectorySummary {
  exhibitor: Exhibitor;
  boothLabel: string;
  quota: number;
  registeredCount: number;
  claimedCount: number;
  unclaimedCount: number;
  progressPercent: number;
  attendees: Signee[];
}

export function buildBoothDirectory(
  exhibitors: Exhibitor[],
  signees: Signee[],
  eventId: string,
): BoothDirectorySummary[] {
  const eventSignees = signees.filter((s) => s.eventId === eventId);

  return exhibitors.map((exhibitor, idx) => {
    const attendees = eventSignees.filter((s) => s.exhibitorId === exhibitor.id);
    const quota = Math.max(exhibitor.maxAttendees || 0, attendees.length, 1);
    const registeredCount = attendees.length;
    const claimedCount = attendees.filter((s) => s.status === 'signed_in').length;
    const unclaimedCount = Math.max(0, registeredCount - claimedCount);
    const progressPercent = Math.min(100, Math.round((claimedCount / quota) * 100));

    return {
      exhibitor,
      boothLabel: exhibitor.boothNumber || `B${String(idx + 1).padStart(2, '0')}`,
      quota,
      registeredCount,
      claimedCount,
      unclaimedCount,
      progressPercent,
      attendees,
    };
  });
}

export type AttendeeBadgeStage = 'claimed' | 'electronic_ready' | 'awaiting_photo';

export function getAttendeeBadgeStage(signee: Signee): AttendeeBadgeStage {
  if (signee.status === 'signed_in') return 'claimed';
  if (signee.photo) return 'electronic_ready';
  return 'awaiting_photo';
}
