const DEFAULT_EVENT_TIME_ZONE = 'Asia/Shanghai';

export type VerifyRecordLike = {
  id?: unknown;
  ticketId?: unknown;
  signeeId?: unknown;
  eventId?: unknown;
  status?: unknown;
};

type EventLike = {
  id?: unknown;
  date?: unknown;
  dateEnd?: unknown;
  timeZone?: unknown;
};

type TicketLike = {
  id?: unknown;
  eventId?: unknown;
  entryDate?: unknown;
  entryDateEnd?: unknown;
};

type SigneeLike = {
  id?: unknown;
  eventId?: unknown;
};

export type VerifyRecordCleanupState = {
  events?: unknown;
  tickets?: unknown;
  signees?: unknown;
  verifyRecords?: unknown;
};

export type VerifyRecordDeletionDecision = {
  allowed: boolean;
  expired: boolean;
  eventId?: string;
  reason: 'failed' | 'expired' | 'active' | 'missing-association' | 'forbidden';
};

function stringValue(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

function arrayValue<T>(value: unknown): T[] {
  return Array.isArray(value) ? value : [];
}

function businessDate(timeZone: unknown, date: Date): string {
  const resolvedTimeZone = stringValue(timeZone) || DEFAULT_EVENT_TIME_ZONE;
  const format = (zone: string) => Object.fromEntries(new Intl.DateTimeFormat('en-US', {
    timeZone: zone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date).map(({ type, value }) => [type, value]));

  let values: Record<string, string>;
  try {
    values = format(resolvedTimeZone);
  } catch {
    values = format(DEFAULT_EVENT_TIME_ZONE);
  }
  return `${values.year}-${values.month}-${values.day}`;
}

function hasPermission(permissions: readonly string[], permission: string): boolean {
  return permissions.includes('all') || permissions.includes(permission);
}

function isTicketRecord(record: VerifyRecordLike): boolean {
  return Boolean(stringValue(record.ticketId));
}

function canDeleteRecordType(permissions: readonly string[], record: VerifyRecordLike): boolean {
  if (isTicketRecord(record)) return hasPermission(permissions, 'tickets');
  return ['events', 'sign_in', 'data_cleaning'].some(permission => hasPermission(permissions, permission));
}

function eventById(state: VerifyRecordCleanupState, eventId: unknown): EventLike | undefined {
  const id = stringValue(eventId);
  if (!id) return undefined;
  return arrayValue<EventLike>(state.events).find(event => stringValue(event.id) === id);
}

function resolveBusinessPeriod(
  state: VerifyRecordCleanupState,
  record: VerifyRecordLike,
): { eventId: string; event: EventLike; endDate: string } | undefined {
  if (isTicketRecord(record)) {
    const ticketId = stringValue(record.ticketId);
    const ticket = arrayValue<TicketLike>(state.tickets)
      .find(item => stringValue(item.id) === ticketId);
    if (!ticket) return undefined;
    const event = eventById(state, ticket.eventId);
    const eventId = stringValue(event?.id);
    const endDate = stringValue(ticket.entryDateEnd) || stringValue(ticket.entryDate);
    if (!event || !eventId || !endDate) return undefined;
    return { eventId, event, endDate };
  }

  const signeeId = stringValue(record.signeeId);
  const signee = arrayValue<SigneeLike>(state.signees)
    .find(item => stringValue(item.id) === signeeId);
  let event = eventById(state, signee?.eventId);
  if (!event) event = eventById(state, record.eventId);
  const eventId = stringValue(event?.id);
  const endDate = stringValue(event?.dateEnd) || stringValue(event?.date);
  if (!event || !eventId || !endDate) return undefined;
  return { eventId, event, endDate };
}

export function hasVerifyRecordCleanupPermission(permissions: readonly string[]): boolean {
  return ['tickets', 'events', 'sign_in', 'data_cleaning']
    .some(permission => hasPermission(permissions, permission));
}

export function evaluateVerifyRecordDeletion(
  state: VerifyRecordCleanupState,
  permissions: readonly string[],
  record: VerifyRecordLike,
  now = new Date(),
): VerifyRecordDeletionDecision {
  if (!canDeleteRecordType(permissions, record)) {
    return {
      allowed: false,
      expired: false,
      eventId: undefined,
      reason: 'forbidden',
    };
  }

  const period = resolveBusinessPeriod(state, record);
  const expired = Boolean(period && period.endDate < businessDate(period.event.timeZone, now));
  if (record.status === 'failed') {
    return {
      allowed: true,
      expired,
      eventId: period?.eventId,
      reason: 'failed',
    };
  }
  if (!period) {
    return {
      allowed: true,
      expired: false,
      eventId: undefined,
      reason: 'missing-association',
    };
  }
  if (expired) {
    return {
      allowed: true,
      expired: true,
      eventId: period.eventId,
      reason: 'expired',
    };
  }
  return {
    allowed: false,
    expired: false,
    eventId: period.eventId,
    reason: 'active',
  };
}

export function selectExpiredVerifyRecordIds(
  state: VerifyRecordCleanupState,
  permissions: readonly string[],
  eventId?: string,
  now = new Date(),
): string[] {
  const selectedEventId = stringValue(eventId);
  return arrayValue<VerifyRecordLike>(state.verifyRecords).flatMap(record => {
    if (!record || typeof record !== 'object') return [];
    const id = stringValue(record.id);
    if (!id) return [];
    const decision = evaluateVerifyRecordDeletion(state, permissions, record, now);
    if (!decision.expired || !decision.allowed) return [];
    if (selectedEventId && decision.eventId !== selectedEventId) return [];
    return [id];
  });
}
