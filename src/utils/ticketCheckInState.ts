type TicketLike = { id?: string; status?: string };
type VerifyRecordLike = { id?: string };

export function mergeAuthoritativeTicketCheckIn<TTicket extends TicketLike, TRecord extends VerifyRecordLike>(
  tickets: TTicket[],
  records: TRecord[],
  result: { ticket: TicketLike; record: TRecord },
) {
  const mergedTickets = tickets.map(ticket => ticket.id === result.ticket.id ? { ...ticket, ...result.ticket } : ticket) as TTicket[];
  const mergedRecords = records.some(record => record.id === result.record.id) ? records : [result.record, ...records];
  return { tickets: mergedTickets, records: mergedRecords };
}
