import { useEffect, useState } from 'react';
import { eventsData } from '../store';

export const ACTIVE_EVENT_STORAGE_KEY = 'ffacg_active_event_id';
export const ACTIVE_EVENT_CHANGED = 'ffacg-active-event-changed';

export function resolveActiveEventId(
  storedId: string | null | undefined,
  eventIds: string[],
): string {
  if (storedId && eventIds.includes(storedId)) {
    return storedId;
  }
  return eventIds[0] || '';
}

export function getActiveEventId(): string {
  const ids = eventsData.map((e) => e.id);
  const stored = typeof localStorage !== 'undefined'
    ? localStorage.getItem(ACTIVE_EVENT_STORAGE_KEY)
    : null;
  return resolveActiveEventId(stored, ids);
}

export function setActiveEventId(eventId: string): void {
  if (typeof localStorage !== 'undefined') {
    if (eventId) {
      localStorage.setItem(ACTIVE_EVENT_STORAGE_KEY, eventId);
    } else {
      localStorage.removeItem(ACTIVE_EVENT_STORAGE_KEY);
    }
  }
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(ACTIVE_EVENT_CHANGED, { detail: { eventId } }));
  }
}

export function useActiveEventId(): [string, (eventId: string) => void] {
  const [activeId, setActiveId] = useState<string>(() => getActiveEventId());

  useEffect(() => {
    const sync = () => setActiveId(getActiveEventId());
    window.addEventListener(ACTIVE_EVENT_CHANGED, sync);
    window.addEventListener('data-synced', sync);
    return () => {
      window.removeEventListener(ACTIVE_EVENT_CHANGED, sync);
      window.removeEventListener('data-synced', sync);
    };
  }, []);

  const update = (nextId: string) => {
    setActiveEventId(nextId);
    setActiveId(nextId);
  };

  return [activeId, update];
}
