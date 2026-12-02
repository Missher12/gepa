export interface AuditEntry {
  id: string;
  time: string;
  action: string;
  detail: string;
  user: string;
}

export function createAuditStore(maxEntries: number) {
  let entries: AuditEntry[] = [];

  function trim() {
    if (entries.length > maxEntries) entries = entries.slice(0, maxEntries);
  }

  return {
    add(entry: AuditEntry) {
      entries.unshift({ ...entry });
      trim();
    },

    load(nextEntries: AuditEntry[]) {
      entries = nextEntries.map((entry) => ({ ...entry }));
      trim();
    },

    list() {
      return entries.map((entry) => ({ ...entry }));
    },
  };
}
