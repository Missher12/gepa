import crypto from 'node:crypto';

interface RateEntry {
  count: number;
  start: number;
  expiresAt: number;
  blocked: boolean;
}

interface RateLimiterOptions {
  maxEntries?: number;
}

export function normalizeRateLimitSetting(value: unknown, fallback: number, min: number, max: number) {
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.min(max, Math.max(min, Math.floor(parsed)));
}

export function rateLimitKey(group: string, ip: string) {
  return `${group}:${ip}`;
}

export function rateLimitSubjectKey(group: string, subject: string) {
  const normalized = subject.trim().toLowerCase();
  const digest = crypto.createHash('sha256').update(normalized).digest('hex');
  return `${group}:${digest}`;
}

export function createRateLimiter(options: RateLimiterOptions = {}) {
  const maxEntries = options.maxEntries ?? Number.POSITIVE_INFINITY;
  const entries = new Map<string, RateEntry>();

  function prune(now = Date.now()) {
    for (const [key, entry] of entries) {
      if (entry.expiresAt <= now) entries.delete(key);
    }

    if (entries.size > maxEntries) {
      const oldest = [...entries.entries()]
        .sort((a, b) => a[1].start - b[1].start)
        .slice(0, entries.size - maxEntries);
      for (const [key] of oldest) entries.delete(key);
    }
  }

  return {
    check(key: string, limit: number, windowMs: number, now = Date.now(), weight = 1) {
      const normalizedWeight = Math.max(1, Math.floor(Number.isFinite(weight) ? weight : 1));
      const entry = entries.get(key);

      if (!entry || entry.expiresAt <= now) {
        const blocked = normalizedWeight > limit;
        entries.set(key, { count: normalizedWeight, start: now, expiresAt: now + windowMs, blocked });
        return !blocked;
      }

      if (entry.blocked) return false;

      entry.count += normalizedWeight;
      if (entry.count > limit) {
        entry.blocked = true;
        entries.set(key, entry);
        return false;
      }

      entries.set(key, entry);
      return true;
    },

    prune,

    reset(key: string) {
      entries.delete(key);
    },

    keys() {
      return [...entries.keys()];
    },
  };
}
