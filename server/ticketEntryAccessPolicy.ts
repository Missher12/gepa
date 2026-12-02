export function canReviseTicketEntry(role: string | undefined): boolean {
  return role === 'super_admin' || role === 'admin' || role === 'ticket_admin';
}
