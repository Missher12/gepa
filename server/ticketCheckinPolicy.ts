import { eventBusinessDate } from './eventDatePolicy.js';

type CheckInInput = {
  state: any;
  event: any;
  ticket: any;
  operator: string;
  createId: () => string;
  now?: Date;
};

function recordFor(input: CheckInInput, status: 'success' | 'failed', type: string, now: Date) {
  const { ticket, event, operator, createId } = input;
  return {
    id: createId(),
    ticketId: ticket.id,
    ticketNumber: ticket.ticketNumber || '',
    name: ticket.name || 'VIP赠票',
    identityInfo: ticket.idNumber ? `证件: ${ticket.idNumber}` : ticket.phone ? `手机号: ${ticket.phone}` : '-',
    type,
    mode: ticket.entryMode === 'single' ? '单次入场' : '多次入场',
    operator,
    eventId: event.id,
    status,
    time: now.toISOString(),
  };
}

export function checkInTicket(input: CheckInInput) {
  const now = input.now || new Date();
  const { state, event, ticket } = input;
  const today = eventBusinessDate(event, now);
  const entryDate = typeof ticket.entryDate === 'string' ? ticket.entryDate : '';
  const entryDateEnd = typeof ticket.entryDateEnd === 'string' && ticket.entryDateEnd ? ticket.entryDateEnd : entryDate;
  const records = Array.isArray(state.verifyRecords) ? state.verifyRecords : [];
  const cooldownMs = Math.max(Number(state.settings?.reentryCooldown) || 5, 0) * 60 * 1000;
  const lastSuccess = records.find((record: any) => record.ticketId === ticket.id && record.status === 'success');

  let status: 'success' | 'failed' = 'success';
  let type = ticket.entryMode === 'multiple' ? '多次入场' : 'VIP赠票';
  if (entryDate && today < entryDate) {
    status = 'failed';
    type = '未到核销时间';
  } else if (entryDateEnd && today > entryDateEnd) {
    status = 'failed';
    type = '已过期';
  } else if (ticket.entryMode === 'single' && ticket.status === 'entered' && !state.settings?.allowDuplicateCheckIn) {
    status = 'failed';
    type = '重复核销';
  } else if (ticket.entryMode === 'multiple' && ticket.status === 'entered' && lastSuccess
    && now.getTime() - new Date(lastSuccess.time).getTime() < cooldownMs) {
    status = 'failed';
    type = '冷却中';
  }

  if (status === 'success') ticket.status = 'entered';
  const record = recordFor(input, status, type, now);
  state.verifyRecords = [record, ...records].slice(0, 10000);
  return { record, ticket };
}

export function reviseTicketEntry(input: CheckInInput & { command: 'enter' | 'revoke'; reason?: unknown }) {
  if (input.command === 'enter') {
    const result = checkInTicket(input);
    if (result.record.status === 'success') {
      result.record.type = '后台人工入场';
      if (typeof input.reason === 'string' && input.reason.trim()) result.record.type += `: ${input.reason.trim().slice(0, 120)}`;
    }
    return result;
  }
  const now = input.now || new Date();
  input.ticket.status = 'pending';
  const record = recordFor(input, 'success', '人工撤销入场', now);
  if (typeof input.reason === 'string' && input.reason.trim()) record.type += `: ${input.reason.trim().slice(0, 120)}`;
  const records = Array.isArray(input.state.verifyRecords) ? input.state.verifyRecords : [];
  input.state.verifyRecords = [record, ...records].slice(0, 10000);
  return { record, ticket: input.ticket };
}
