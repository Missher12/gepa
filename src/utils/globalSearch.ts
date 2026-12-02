import type { Event, Signee, TicketRecord } from '../store';

export type GlobalSearchNavItem = {
  label: string;
  path: string;
  perm: string;
};

export type GlobalSearchResult = {
  id: string;
  kind: 'navigation' | 'event' | 'signee' | 'ticket';
  label: string;
  detail: string;
  path: string;
};

type GlobalSearchInput = {
  query: string;
  permissions: string[];
  navItems: GlobalSearchNavItem[];
  events: Event[];
  signees: Signee[];
  tickets: TicketRecord[];
};

const MAX_RESULTS = 30;

function includesQuery(value: unknown, query: string) {
  return String(value || '').toLowerCase().includes(query);
}

function matches(query: string, values: unknown[]) {
  return values.some((value) => includesQuery(value, query));
}

function canAccess(permissions: string[], permission: string) {
  return permissions.includes('all') || permissions.includes(permission);
}

function scopedPath(path: string, eventId: string, query: string) {
  const params = new URLSearchParams({ event: eventId, search: query });
  return `${path}?${params.toString()}`;
}

export function buildGlobalSearchResults({ query, permissions, navItems, events, signees, tickets }: GlobalSearchInput): GlobalSearchResult[] {
  const normalizedQuery = query.trim().toLowerCase();
  if (!normalizedQuery) return [];

  const eventNames = new Map(events.map((event) => [event.id, event.title]));
  const navigationResults = navItems
    .filter((item) => includesQuery(item.label, normalizedQuery))
    .map((item) => ({ id: `nav:${item.path}`, kind: 'navigation' as const, label: item.label, detail: '系统功能', path: item.path }));

  const eventResults = canAccess(permissions, 'events')
    ? events
      .filter((event) => matches(normalizedQuery, [event.title, event.date, event.dateEnd, event.time, event.location]))
      .map((event) => ({
        id: `event:${event.id}`,
        kind: 'event' as const,
        label: event.title,
        detail: [event.date, event.location].filter(Boolean).join(' · ') || '活动管理',
        path: `/events?${new URLSearchParams({ search: query.trim() }).toString()}`,
      }))
    : [];

  const signeeResults = canAccess(permissions, 'sign_in')
    ? signees
      .filter((signee) => matches(normalizedQuery, [signee.name, signee.phone, signee.idNumber, signee.badgeNumber]))
      .map((signee) => ({
        id: `signee:${signee.id}`,
        kind: 'signee' as const,
        label: signee.name,
        detail: `${eventNames.get(signee.eventId) || '活动'} · 人员登记`,
        path: scopedPath('/sign-in', signee.eventId, query.trim()),
      }))
    : [];

  const ticketResults = canAccess(permissions, 'tickets')
    ? tickets
      .filter((ticket) => matches(normalizedQuery, [ticket.name, ticket.phone, ticket.idNumber, ticket.ticketNumber]))
      .map((ticket) => ({
        id: `ticket:${ticket.id}`,
        kind: 'ticket' as const,
        label: ticket.name,
        detail: `${eventNames.get(ticket.eventId) || '活动'} · ${ticket.ticketNumber || '赠票'}`,
        path: scopedPath('/tickets', ticket.eventId, query.trim()),
      }))
    : [];

  return [...navigationResults, ...eventResults, ...signeeResults, ...ticketResults].slice(0, MAX_RESULTS);
}
