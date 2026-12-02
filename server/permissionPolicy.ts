export type PermissionSubject = string | {
  role?: string;
  permissions?: unknown;
};

export const PERMISSION_NAMES = [
  'all',
  'dashboard',
  'events',
  'sign_in',
  'tickets',
  'scan',
  'data_cleaning',
  'settings',
  'users',
  'api_monitor',
  'export',
] as const;

const permissionNames = new Set<string>(PERMISSION_NAMES);

const rolePermissions: Record<string, string[]> = {
  super_admin: ['all'],
  admin: ['dashboard', 'events', 'sign_in', 'tickets', 'scan', 'data_cleaning', 'settings', 'api_monitor', 'export'],
  event_admin: ['dashboard', 'events', 'sign_in', 'data_cleaning', 'export'],
  ticket_admin: ['dashboard', 'tickets', 'export'],
  scanner: ['scan'],
};

export function effectivePermissions(subject: PermissionSubject | undefined): string[] {
  const role = typeof subject === 'string' ? subject : subject?.role || '';
  const explicitPermissions = typeof subject === 'object' && Array.isArray(subject?.permissions)
    ? subject.permissions
    : null;
  const explicit = explicitPermissions
    ? explicitPermissions.filter((value): value is string => typeof value === 'string' && permissionNames.has(value))
    : [];
  if (explicitPermissions) return [...new Set(explicit)];
  return [...(rolePermissions[role] || [])];
}

export function hasPermission(subject: PermissionSubject | undefined, permission: string): boolean {
  const permissions = effectivePermissions(subject);
  return permissions.includes('all') || permissions.includes(permission);
}

export function hasAnyPermission(subject: PermissionSubject | undefined, permissions: string[]): boolean {
  return permissions.some(permission => hasPermission(subject, permission));
}
