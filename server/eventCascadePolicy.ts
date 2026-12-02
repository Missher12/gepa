type EventBoundRecord = {
  id?: string | number;
  eventId?: string | number;
};

type VerificationRecord = EventBoundRecord & {
  signeeId?: string | number;
  ticketId?: string | number;
};

type EventCascadeData<
  S extends EventBoundRecord,
  T extends EventBoundRecord,
  V extends VerificationRecord,
> = {
  signees: S[];
  tickets: T[];
  verifyRecords: V[];
};

function key(value: unknown): string | null {
  return value === undefined || value === null ? null : String(value);
}

export function cascadeDeletedEventData<
  S extends EventBoundRecord,
  T extends EventBoundRecord,
  V extends VerificationRecord,
>(
  data: EventCascadeData<S, T, V>,
  deletedEventIds: Array<string | number>,
): EventCascadeData<S, T, V> {
  const eventIds = new Set(deletedEventIds.map(String));
  if (eventIds.size === 0) return data;

  const removedSigneeIds = new Set(
    data.signees
      .filter(item => {
        const eventId = key(item.eventId);
        return eventId !== null && eventIds.has(eventId);
      })
      .map(item => key(item.id))
      .filter((id): id is string => id !== null),
  );
  const removedTicketIds = new Set(
    data.tickets
      .filter(item => {
        const eventId = key(item.eventId);
        return eventId !== null && eventIds.has(eventId);
      })
      .map(item => key(item.id))
      .filter((id): id is string => id !== null),
  );

  return {
    signees: data.signees.filter(item => {
      const eventId = key(item.eventId);
      return eventId === null || !eventIds.has(eventId);
    }),
    tickets: data.tickets.filter(item => {
      const eventId = key(item.eventId);
      return eventId === null || !eventIds.has(eventId);
    }),
    verifyRecords: data.verifyRecords.filter(item => {
      const eventId = key(item.eventId);
      const signeeId = key(item.signeeId);
      const ticketId = key(item.ticketId);
      return !(
        (eventId !== null && eventIds.has(eventId))
        || (signeeId !== null && removedSigneeIds.has(signeeId))
        || (ticketId !== null && removedTicketIds.has(ticketId))
      );
    }),
  };
}
