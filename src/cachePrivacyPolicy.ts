const blockedSettingKeys = new Set(['adminPassword', 'adminEmail', 'adminAvatar']);
const imageSettingKeys = new Set(['systemLogo', 'systemFavicon', 'loginBackground', 'portalBackground', 'scanBackground', 'portalLogo', 'guestPortalBackground']);

function safeSettings(settings: Record<string, unknown> = {}) {
  const result: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(settings)) {
    if (blockedSettingKeys.has(key)) continue;
    if (imageSettingKeys.has(key) && typeof value === 'string' && value.startsWith('data:')) continue;
    result[key] = value;
  }
  return result;
}

function publicEvent(event: any) {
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

export function sanitizeStateForLocalCache(state: any) {
  return {
    settings: safeSettings(state?.settings || {}),
    events: Array.isArray(state?.events) ? state.events.map(publicEvent) : [],
    signees: [],
    tickets: [],
    verifyRecords: [],
    _version: state?._version || 0,
  };
}
