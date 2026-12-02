export function canRevealEventCredential(role: string | undefined): boolean {
  return role === 'super_admin' || role === 'admin' || role === 'event_admin';
}
