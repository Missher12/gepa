export const ROLE_PERMISSION_PRESETS: Record<string, string[]> = {
  super_admin: [
    'dashboard',
    'events',
    'sign_in',
    'tickets',
    'scan',
    'data_cleaning',
    'export',
    'settings',
    'users',
    'api_monitor',
  ],
  event_admin: ['dashboard', 'events', 'sign_in', 'data_cleaning', 'export'],
  ticket_admin: ['dashboard', 'tickets', 'export'],
  scanner: ['scan'],
};

const PAGE_PERMISSIONS = new Set([
  'dashboard',
  'events',
  'sign_in',
  'tickets',
  'scan',
  'data_cleaning',
  'settings',
  'users',
  'api_monitor',
]);

type EditableUser = {
  role?: unknown;
  permissions?: unknown;
} | null;

function explicitPermissions(user: EditableUser): string[] | null {
  if (!user || !Array.isArray(user.permissions)) return null;
  const permissions = [...new Set(user.permissions.filter(
    (permission): permission is string => typeof permission === 'string',
  ))];
  return permissions.includes('all')
    ? [...ROLE_PERMISSION_PRESETS.super_admin]
    : permissions;
}

function matchesPreset(permissions: string[], preset: string[]): boolean {
  if (permissions.length !== preset.length) return false;
  const permissionSet = new Set(permissions);
  return preset.every(permission => permissionSet.has(permission));
}

export function roleSelectionForUser(user: EditableUser): string {
  if (!user) return 'scanner';

  const permissions = explicitPermissions(user);
  if (permissions === null) {
    return typeof user.role === 'string' && ROLE_PERMISSION_PRESETS[user.role]
      ? user.role
      : 'scanner';
  }

  for (const [role, preset] of Object.entries(ROLE_PERMISSION_PRESETS)) {
    if (matchesPreset(permissions, preset)) return role;
  }
  return '__custom__';
}

export function defaultPermissionsForUser(user: EditableUser): string[] {
  if (!user) return [...ROLE_PERMISSION_PRESETS.scanner];

  const permissions = explicitPermissions(user);
  if (permissions !== null) return permissions;

  return typeof user.role === 'string' && ROLE_PERMISSION_PRESETS[user.role]
    ? [...ROLE_PERMISSION_PRESETS[user.role]]
    : [...ROLE_PERMISSION_PRESETS.scanner];
}

export function permissionsForRoleSelection(role: string, checkedPermissions: string[]): string[] {
  if (role !== '__custom__' && ROLE_PERMISSION_PRESETS[role]) {
    return [...ROLE_PERMISSION_PRESETS[role]];
  }
  return [...new Set(checkedPermissions)];
}

export function hasPagePermission(permissions: string[]): boolean {
  return permissions.includes('all')
    || permissions.some(permission => PAGE_PERMISSIONS.has(permission));
}
