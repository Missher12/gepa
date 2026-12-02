import { hasAnyPermission, hasPermission, type PermissionSubject } from './permissionPolicy.js';

function cloneJson<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function publicEventSummary(event: any) {
  return {
    id: event.id,
    title: event.title,
    date: event.date,
    dateEnd: event.dateEnd,
    time: event.time,
    location: event.location,
    exhibitors: [],
  };
}

const restrictedSettingKeys = [
  'systemName', 'systemTitle', 'theme', 'ticketPrefix', 'signInPrefix',
  'allowDuplicateCheckIn', 'reentryCooldown', 'qrCodeRefreshInterval',
  'portalTitle', 'portalSubtitle', 'portalCardTitle', 'portalCardSubtitle',
  'portalSystemAccess', 'portalCopyright', 'guestPortalTitle', 'guestPortalSubtitle',
  'guestPortalSystemAccess', 'guestPortalCopyright', 'loginPath', 'portalPath', 'guestPortalPath',
];

function restrictedSettings(settings: any) {
  return Object.fromEntries(restrictedSettingKeys
    .filter((key) => Object.prototype.hasOwnProperty.call(settings || {}, key))
    .map((key) => [key, settings[key]]));
}

function baseState(state: any) {
  return {
    settings: restrictedSettings(state.settings || {}),
    events: [],
    signees: [],
    tickets: [],
    verifyRecords: [],
    _version: state._version || 0,
  };
}

export function filterStateForRole(state: any, subject?: PermissionSubject): any {
  const source = cloneJson(state || {});
  if (source.settings && typeof source.settings === 'object') {
    delete source.settings.adminAvatar;
  }
  const canReadSettings = hasPermission(subject, 'settings');
  const canReadEvents = hasPermission(subject, 'events');
  const canReadAttendees = hasAnyPermission(subject, ['events', 'sign_in', 'data_cleaning']);
  const canReadTickets = hasPermission(subject, 'tickets');
  const canScan = hasPermission(subject, 'scan');
  const needsEventSummaries = hasAnyPermission(subject, ['dashboard', 'sign_in', 'tickets', 'scan', 'settings']);
  const fullCollections = canReadEvents && canReadAttendees && canReadTickets;

  if (fullCollections) {
    return {
      settings: canReadSettings ? source.settings || {} : restrictedSettings(source.settings || {}),
      events: Array.isArray(source.events) ? source.events : [],
      signees: Array.isArray(source.signees) ? source.signees : [],
      tickets: Array.isArray(source.tickets) ? source.tickets : [],
      verifyRecords: Array.isArray(source.verifyRecords) ? source.verifyRecords : [],
      _version: source._version || 0,
    };
  }

  const filtered = baseState(source);
  if (canReadSettings) filtered.settings = source.settings || {};
  if (canReadEvents) {
    filtered.events = Array.isArray(source.events) ? source.events : [];
  } else if (needsEventSummaries) {
    filtered.events = Array.isArray(source.events) ? source.events.map(publicEventSummary) : [];
  }
  if (canReadAttendees) {
    filtered.signees = Array.isArray(source.signees) ? source.signees : [];
  }
  if (canReadTickets) {
    filtered.tickets = Array.isArray(source.tickets) ? source.tickets : [];
  }
  if (canReadAttendees || canReadTickets || canScan) {
    filtered.verifyRecords = Array.isArray(source.verifyRecords)
      ? source.verifyRecords.filter((record: any) => record.ticketId
        ? canReadTickets || canScan
        : canReadAttendees)
      : [];
  }

  return filtered;
}
