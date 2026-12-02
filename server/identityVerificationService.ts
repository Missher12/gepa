import crypto from 'node:crypto';
import { isValidIdentity } from './identityPolicy.js';
import type {
  IdentityVerificationOutcome,
  IdentityVerificationProvider,
  IdentityVerificationResult,
} from './identityVerificationProvider.js';
import {
  issueIdentityVerificationReceipt,
  normalizeIdentityVerificationSubject,
} from './identityVerificationReceipt.js';

const MAX_SUBJECTS = 50;
const DEFAULT_CONCURRENCY = 8;
const DEFAULT_TIMEOUT_MS = 8_000;
const CACHE_TTL_MS = 15 * 60 * 1_000;
const MAX_CACHE_ENTRIES = 5_000;

export class IdentityVerificationServiceError extends Error {
  constructor(public readonly status: number, message: string) {
    super(message);
    this.name = 'IdentityVerificationServiceError';
  }
}

export type IdentityVerificationSubject = {
  clientRef: string;
  name: string;
  idType: string;
  idNumber: string;
};

export type IdentityVerificationSubjectResult = {
  clientRef: string;
  status: 'local_only' | 'verified' | 'failed' | 'unavailable';
  outcome?: IdentityVerificationOutcome;
  receipt?: string;
  expiresAt?: number;
  requestId?: string;
};

type VerifiedCacheEntry = {
  verifiedAtMs: number;
  expiresAt: number;
  requestId?: string;
};

function boundedText(value: unknown, max: number): string {
  return typeof value === 'string' ? value.trim().slice(0, max) : '';
}

function cacheKey(secret: string, eventId: string, name: string, idNumber: string): string {
  return crypto.createHmac('sha256', secret)
    .update(`identity-cache:${eventId}\u0000${name}\u0000${idNumber}`)
    .digest('hex');
}

function statusForOutcome(outcome: IdentityVerificationOutcome): 'verified' | 'failed' | 'unavailable' {
  if (outcome === 'verified') return 'verified';
  return outcome === 'unavailable' ? 'unavailable' : 'failed';
}

async function verifyWithTimeout(
  provider: IdentityVerificationProvider,
  subject: { name: string; idNumber: string },
  timeoutMs: number,
): Promise<IdentityVerificationResult> {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const timeout = new Promise<IdentityVerificationResult>(resolve => {
      timer = setTimeout(() => {
        controller.abort();
        resolve({ outcome: 'unavailable' });
      }, timeoutMs);
    });
    return await Promise.race([
      provider.verify(subject, controller.signal).catch(() => ({ outcome: 'unavailable' as const })),
      timeout,
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export function createIdentityVerificationService(options: {
  provider: IdentityVerificationProvider;
  receiptSecret: string;
  now?: () => number;
  maxConcurrency?: number;
  timeoutMs?: number;
}) {
  const now = options.now || Date.now;
  const maxConcurrency = Math.max(1, Math.min(DEFAULT_CONCURRENCY, Math.floor(options.maxConcurrency || DEFAULT_CONCURRENCY)));
  const timeoutMs = Math.max(250, Math.min(30_000, Math.floor(options.timeoutMs || DEFAULT_TIMEOUT_MS)));
  const verifiedCache = new Map<string, VerifiedCacheEntry>();

  function pruneCache(nowMs: number) {
    for (const [key, entry] of verifiedCache) {
      if (entry.expiresAt <= nowMs) verifiedCache.delete(key);
    }
    while (verifiedCache.size > MAX_CACHE_ENTRIES) {
      const oldest = verifiedCache.keys().next().value;
      if (typeof oldest !== 'string') break;
      verifiedCache.delete(oldest);
    }
  }

  async function verifySubjects(input: {
    enabled: boolean;
    eventId: string;
    actorBinding: string;
    subjects: unknown;
  }): Promise<IdentityVerificationSubjectResult[]> {
    if (!Array.isArray(input.subjects) || input.subjects.length === 0 || input.subjects.length > MAX_SUBJECTS) {
      throw new IdentityVerificationServiceError(400, `单次身份核验数量必须为 1–${MAX_SUBJECTS}`);
    }
    const eventId = boundedText(input.eventId, 120);
    const actorBinding = boundedText(input.actorBinding, 180);
    if (!eventId || !actorBinding) throw new IdentityVerificationServiceError(400, '身份核验上下文无效');
    const rows = input.subjects.map((value: any, index) => {
      const clientRef = boundedText(value?.clientRef, 120) || `row-${index + 1}`;
      const idType = boundedText(value?.idType, 30);
      const normalized = normalizeIdentityVerificationSubject(value?.name, value?.idNumber);
      return { clientRef, idType, ...normalized };
    });
    if (!input.enabled) return rows.map(row => ({ clientRef: row.clientRef, status: 'local_only' }));

    const results: Array<IdentityVerificationSubjectResult | undefined> = new Array(rows.length);
    const groups = new Map<string, { name: string; idNumber: string; indexes: number[] }>();
    rows.forEach((row, index) => {
      if (row.idType !== 'idcard') {
        results[index] = isValidIdentity(row.idType, row.idNumber)
          ? { clientRef: row.clientRef, status: 'local_only' }
          : { clientRef: row.clientRef, status: 'failed', outcome: 'invalid_id' };
        return;
      }
      if (!row.name) {
        results[index] = { clientRef: row.clientRef, status: 'failed', outcome: 'invalid_name' };
        return;
      }
      if (!isValidIdentity('idcard', row.idNumber)) {
        results[index] = { clientRef: row.clientRef, status: 'failed', outcome: 'invalid_id' };
        return;
      }
      const key = `${row.name}\u0000${row.idNumber}`;
      const group = groups.get(key) || { name: row.name, idNumber: row.idNumber, indexes: [] };
      group.indexes.push(index);
      groups.set(key, group);
    });

    const nowMs = now();
    pruneCache(nowMs);
    const work = [...groups.values()];
    let cursor = 0;
    async function worker() {
      while (cursor < work.length) {
        const group = work[cursor++];
        const key = cacheKey(options.receiptSecret, eventId, group.name, group.idNumber);
        const cached = verifiedCache.get(key);
        let providerResult: IdentityVerificationResult;
        let verifiedAtMs = now();
        if (cached && cached.expiresAt > verifiedAtMs) {
          providerResult = { outcome: 'verified', ...(cached.requestId ? { requestId: cached.requestId } : {}) };
          verifiedAtMs = cached.verifiedAtMs;
        } else if (!options.provider.configured || options.provider.name === 'disabled') {
          providerResult = { outcome: 'unavailable' };
        } else {
          providerResult = await verifyWithTimeout(
            options.provider,
            { name: group.name, idNumber: group.idNumber },
            timeoutMs,
          );
          verifiedAtMs = now();
          if (providerResult.outcome === 'verified') {
            verifiedCache.set(key, {
              verifiedAtMs,
              expiresAt: verifiedAtMs + CACHE_TTL_MS,
              ...(providerResult.requestId ? { requestId: providerResult.requestId } : {}),
            });
          }
        }

        let common: Omit<IdentityVerificationSubjectResult, 'clientRef'>;
        if (providerResult.outcome === 'verified') {
          const issued = issueIdentityVerificationReceipt({
            secret: options.receiptSecret,
            eventId,
            actorBinding,
            name: group.name,
            idNumber: group.idNumber,
            provider: 'tencent_faceid',
            nowMs: verifiedAtMs,
          });
          common = {
            status: 'verified',
            outcome: 'verified',
            receipt: issued.token,
            expiresAt: issued.expiresAt,
            ...(providerResult.requestId ? { requestId: providerResult.requestId } : {}),
          };
        } else {
          common = {
            status: statusForOutcome(providerResult.outcome),
            outcome: providerResult.outcome,
            ...(providerResult.requestId ? { requestId: providerResult.requestId } : {}),
          };
        }
        for (const index of group.indexes) {
          results[index] = { clientRef: rows[index].clientRef, ...common };
        }
      }
    }
    await Promise.all(Array.from({ length: Math.min(maxConcurrency, work.length) }, () => worker()));
    return results as IdentityVerificationSubjectResult[];
  }

  return { verifySubjects };
}
