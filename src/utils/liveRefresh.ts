import { useEffect, useRef } from 'react';

const ticketPhotoRefreshSources = new Set(['ticket-photo', 'admin-save', 'remote-refresh', 'cross-tab']);

export function shouldRefreshTicketPhotos(event?: Event | { detail?: { source?: unknown } }) {
  const source = (event as { detail?: { source?: unknown } } | undefined)?.detail?.source;
  return typeof source === 'string' && ticketPhotoRefreshSources.has(source);
}

// Hook: re-renders component when server polling updates data
// Only fires when actual changes detected (not every poll cycle)
export function useLiveRefresh(onRefresh: (event: Event) => void) {
  const cbRef = useRef(onRefresh);
  cbRef.current = onRefresh;

  useEffect(() => {
    const handler = (event: Event) => cbRef.current(event);
    window.addEventListener('system-settings-changed', handler);
    return () => window.removeEventListener('system-settings-changed', handler);
  }, []);
}
