import type { Event, Signee, TicketRecord } from '../store';

export interface TicketPassPreview {
  eventTitle: string;
  eventDate: string;
  holderName: string;
  ticketNumber: string;
  seatZone: string;
  statusLabel: string;
  isUsed: boolean;
  totalCount: number;
  usedCount: number;
  pendingCount: number;
}

export interface CredentialPassPreview {
  eventTitle: string;
  holderName: string;
  companyName: string;
  boothNumber: string;
  badgeCode: string;
  roleLabel: string;
  statusLabel: string;
  isSignedIn: boolean;
  totalCount: number;
  signedInCount: number;
  exhibitorCount: number;
}

export function buildTicketPassPreview(
  events: Event[],
  tickets: TicketRecord[],
): TicketPassPreview {
  const primaryEvent = events[0];
  const featuredTicket = tickets.find((t) => t.status !== 'entered') || tickets[0];
  const matchedEvent = featuredTicket
    ? events.find((e) => e.id === featuredTicket.eventId) || primaryEvent
    : primaryEvent;

  const usedCount = tickets.filter((t) => t.status === 'entered').length;
  const totalCount = tickets.length;
  const pendingCount = Math.max(0, totalCount - usedCount);
  const isUsed = featuredTicket?.status === 'entered';

  return {
    eventTitle: matchedEvent?.title || '2026 FFACG 国际动漫游戏展',
    eventDate: featuredTicket?.entryDate || matchedEvent?.date || '2026-12-02',
    holderName: featuredTicket?.name || '特邀嘉宾',
    ticketNumber: featuredTicket?.ticketNumber || 'VIP20260001',
    seatZone: featuredTicket?.entryMode === 'multiple' ? 'VIP 全通 · A 馆' : 'VIP 尊享 · A 馆',
    statusLabel: isUsed ? '已入场' : '有效入场',
    isUsed,
    totalCount,
    usedCount,
    pendingCount,
  };
}

export function buildCredentialPassPreview(
  events: Event[],
  signees: Signee[],
): CredentialPassPreview {
  const primaryEvent = events[0];
  const featuredSignee = signees.find((s) => s.status === 'signed_in') || signees[0];
  const matchedEvent = featuredSignee
    ? events.find((e) => e.id === featuredSignee.eventId) || primaryEvent
    : primaryEvent;
  const matchedExhibitor = matchedEvent?.exhibitors.find(
    (ex) => ex.id === featuredSignee?.exhibitorId,
  ) || matchedEvent?.exhibitors[0];

  const signedInCount = signees.filter((s) => s.status === 'signed_in').length;
  const exhibitorCount = events.reduce((acc, item) => acc + item.exhibitors.length, 0);

  return {
    eventTitle: matchedEvent?.title || '2026 FFACG 国际动漫游戏展',
    holderName: featuredSignee?.name || '参展代表',
    companyName: matchedExhibitor?.name || '特约参展商',
    boothNumber: matchedExhibitor?.boothNumber || 'A1-08',
    badgeCode: featuredSignee?.badgeNumber || 'EX20260101',
    roleLabel: featuredSignee?.role || '参展商通行证',
    statusLabel: featuredSignee?.status === 'signed_in' ? '已签到' : '待签到',
    isSignedIn: featuredSignee?.status === 'signed_in',
    totalCount: signees.length,
    signedInCount,
    exhibitorCount,
  };
}
