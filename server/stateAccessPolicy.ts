import { hasAnyPermission, hasPermission, type PermissionSubject } from './permissionPolicy.js';

export function canViewStateSecrets(subject: PermissionSubject | undefined): boolean {
  return hasPermission(subject, 'settings');
}

export function canAccessOperationalTelemetry(subject: PermissionSubject | undefined): boolean {
  return hasPermission(subject, 'api_monitor');
}

export function canReadState(subject: PermissionSubject | undefined): boolean {
  return hasAnyPermission(subject, [
    'dashboard', 'events', 'sign_in', 'tickets', 'scan', 'data_cleaning',
    'settings', 'users', 'api_monitor',
  ]);
}

export function canWriteVerifyRecord(
  subject: PermissionSubject | undefined,
  record: { ticketId?: unknown; [key: string]: unknown },
): boolean {
  const ticketScope = hasPermission(subject, 'tickets');
  const attendeeScope = hasAnyPermission(subject, ['events', 'sign_in', 'data_cleaning']);
  return record?.ticketId ? ticketScope : attendeeScope;
}

export function stateWritePermissions(subject: PermissionSubject | undefined) {
  const events = hasPermission(subject, 'events');
  const signees = hasAnyPermission(subject, ['events', 'sign_in', 'data_cleaning']);
  const tickets = hasPermission(subject, 'tickets');

  return {
    settings: hasPermission(subject, 'settings'),
    events,
    signees,
    tickets,
    verifyRecords: signees || tickets,
    exhibitors: events,
  };
}
