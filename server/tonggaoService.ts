import crypto from 'node:crypto';
import {
  projectTonggaoPeople,
  tonggaoRetryDelayMs,
  type TonggaoProjectedPerson,
} from './tonggaoPolicy.js';
import type { TonggaoAccessProvider, TonggaoProviderResult } from './tonggaoProvider.js';
import type {
  Queryable,
  TonggaoClaimedJob,
  TonggaoEventConfig,
  TonggaoJobInput,
  TonggaoStore,
} from './tonggaoStore.js';

type StoreApi = Pick<TonggaoStore,
  | 'getEventConfig'
  | 'listEventConfigs'
  | 'listEventJobs'
  | 'enqueue'
  | 'claimBatch'
  | 'completeAttempt'
  | 'cancelSuperseded'
  | 'requestReconcile'
  | 'listReconcileRequests'
  | 'clearReconcileRequest'
  | 'retryJobs'
>;

type TonggaoSelection = {
  populations?: Array<'event_person' | 'ticket'>;
  canonicalKeys?: string[];
  includeFailed?: boolean;
};

type ServiceOptions = {
  readState(): Promise<any>;
  store: StoreApi;
  enqueueConnection: Queryable;
  provider: TonggaoAccessProvider;
  codeHmacKey: string;
  createId?: () => string;
  now?: () => Date;
  workerOwner?: string;
  workerIntervalMs?: number;
  faceUrlForPerson?: (job: TonggaoClaimedJob, person: TonggaoProjectedPerson) => string | null | undefined;
  onWorkerError?: () => void;
};

function cancelRevision(job: TonggaoClaimedJob) {
  return crypto.createHash('sha256')
    .update(`cancel\0${job.eventId}\0${job.canonicalKey}\0${job.projectId}\0${job.sourceRevision}`, 'utf8')
    .digest('hex');
}

function acceptedSelection(person: TonggaoProjectedPerson, selection?: TonggaoSelection) {
  if (selection?.populations?.length && !selection.populations.includes(person.population)) return false;
  if (selection?.canonicalKeys?.length && !selection.canonicalKeys.includes(person.canonicalKey)) return false;
  return true;
}

function projectForEvent(state: any, config: TonggaoEventConfig, codeHmacKey: string) {
  return projectTonggaoPeople(state, {
    eventId: config.eventId,
    projectId: config.projectId,
    permissionCodes: config.permissionCodes,
    ticketDeliveryEnabled: config.ticketDeliveryEnabled,
    codeHmacKey,
  });
}

function jobForPerson(person: TonggaoProjectedPerson, projectId: string, createId: () => string): TonggaoJobInput {
  return {
    id: createId(),
    eventId: person.eventId,
    canonicalKey: person.canonicalKey,
    population: person.population,
    sourceId: person.sourceId,
    providerCode: person.code,
    projectId,
    action: 'upsert',
    sourceRevision: person.revision,
  };
}

function buildJobs(input: {
  projected: TonggaoProjectedPerson[];
  existing: Array<TonggaoClaimedJob & { status?: string }>;
  config: TonggaoEventConfig;
  createId: () => string;
  selection?: TonggaoSelection;
  allowUpserts: boolean;
}) {
  const selected = input.projected.filter(person => acceptedSelection(person, input.selection));
  const jobs: TonggaoJobInput[] = [];
  const latestByDestination = new Map<string, TonggaoClaimedJob & { status?: string }>();
  for (const job of input.existing) {
    const key = `${job.canonicalKey}\0${job.projectId}\0${job.action}`;
    if (!latestByDestination.has(key)) latestByDestination.set(key, job);
  }
  for (const person of selected) {
    const latest = latestByDestination.get(`${person.canonicalKey}\0${input.config.projectId}\0upsert`);
    const sameRevision = latest?.sourceRevision === person.revision;
    const explicitlyRetryingFailed = input.selection?.includeFailed === true
      && ['failed', 'cancelled'].includes(String(latest?.status || ''));
    if (input.allowUpserts && (!sameRevision || explicitlyRetryingFailed)) {
      jobs.push(jobForPerson(person, input.config.projectId, input.createId));
    }
  }

  const desiredKeys = new Set(selected.map(person => `${person.canonicalKey}\0${input.config.projectId}`));
  const latestSuccessful = new Map<string, TonggaoClaimedJob & { status?: string }>();
  for (const job of input.existing) {
    if (!['upsert', 'cancel'].includes(job.action) || job.status !== 'succeeded') continue;
    const key = `${job.canonicalKey}\0${job.projectId}`;
    if (!latestSuccessful.has(key)) latestSuccessful.set(key, job);
  }
  for (const [key, delivered] of latestSuccessful) {
    if (delivered.action !== 'upsert') continue;
    if (desiredKeys.has(key)) continue;
    const revision = cancelRevision(delivered);
    const deliveredIndex = input.existing.indexOf(delivered);
    const alreadyQueued = input.existing.slice(0, Math.max(0, deliveredIndex)).some(job => (
      job.canonicalKey === delivered.canonicalKey
      && job.projectId === delivered.projectId
      && job.action === 'cancel'
      && job.sourceRevision === revision
    ));
    if (alreadyQueued) continue;
    jobs.push({
      id: input.createId(),
      eventId: delivered.eventId,
      canonicalKey: delivered.canonicalKey,
      population: delivered.population,
      sourceId: delivered.sourceId,
      providerCode: delivered.providerCode,
      projectId: delivered.projectId,
      action: 'cancel',
      sourceRevision: revision,
    });
  }
  return jobs;
}

export function createTonggaoService(options: ServiceOptions) {
  const createId = options.createId || (() => crypto.randomUUID());
  const now = options.now || (() => new Date());
  const owner = options.workerOwner || `worker-${crypto.randomBytes(8).toString('hex')}`;
  let running = false;

  async function reconcileWithState(
    connection: Queryable,
    state: any,
    config: TonggaoEventConfig,
    selection?: TonggaoSelection,
  ) {
    if (!config.projectId) return { eligible: 0, enqueued: 0 };
    const projected = projectForEvent(state, config, options.codeHmacKey);
    const existing = await options.store.listEventJobs(config.eventId);
    const jobs = buildJobs({
      projected,
      existing,
      config,
      createId,
      selection,
      allowUpserts: config.deliveryEnabled,
    });
    const enqueued = await options.store.enqueue(connection, jobs);
    return { eligible: projected.length, enqueued };
  }

  async function currentPersonForJob(job: TonggaoClaimedJob, state: any) {
    const config = await options.store.getEventConfig(job.eventId);
    if (!config || config.projectId !== job.projectId || !config.deliveryEnabled) return null;
    const projected = projectForEvent(state, config, options.codeHmacKey);
    return projected.find(person => (
      person.canonicalKey === job.canonicalKey
      && person.revision === job.sourceRevision
      && person.code === job.providerCode
    )) || null;
  }

  async function completeJobs(
    jobs: TonggaoClaimedJob[],
    result: TonggaoProviderResult,
    startedAt: number,
  ) {
    for (const job of jobs) {
      const attemptNumber = job.attemptCount + 1;
      const delay = result.retryable && !result.ok ? tonggaoRetryDelayMs(attemptNumber, 0) : null;
      const status = result.ok
        ? 'succeeded' as const
        : delay !== null
          ? 'retry_wait' as const
          : 'failed' as const;
      await options.store.completeAttempt({
        jobId: job.id,
        attemptNumber,
        status,
        ...(delay !== null ? { retryAt: new Date(now().getTime() + delay) } : {}),
        safeCode: result.safeCode,
        safeMessage: result.safeMessage,
        requestId: result.requestId,
        durationMs: Math.max(0, Date.now() - startedAt),
      });
    }
  }

  return {
    async reconcileEvent(eventId: string, selection?: TonggaoSelection) {
      const config = await options.store.getEventConfig(eventId);
      if (!config) return { eligible: 0, enqueued: 0 };
      const state = await options.readState();
      return reconcileWithState(options.enqueueConnection, state, config, selection);
    },

    async reconcileStateChange(connection: Queryable, before: any, after: any) {
      const ids = new Set<string>();
      for (const state of [before, after]) {
        for (const event of (Array.isArray(state?.events) ? state.events : [])) {
          if (event?.id) ids.add(String(event.id));
        }
      }
      const configs = await options.store.listEventConfigs([...ids]);
      let enqueued = 0;
      for (const config of configs) {
        if (!config.projectId) continue;
        const result = await reconcileWithState(connection, after, config);
        enqueued += result.enqueued;
      }
      return enqueued;
    },

    async retry(ids: string[], actorId: string) {
      return options.store.retryJobs(ids, actorId);
    },

    async runOnce() {
      if (running) return;
      running = true;
      try {
        for (const config of await options.store.listReconcileRequests(10)) {
          await this.reconcileEvent(config.eventId);
          await options.store.clearReconcileRequest(config.eventId, config.revision);
        }

        const claimed = await options.store.claimBatch({ owner, limit: 10, now: now() });
        if (!claimed.length) return;
        const state = await options.readState();
        const validUpserts: Array<{ job: TonggaoClaimedJob; person: TonggaoProjectedPerson }> = [];
        const cancellations: TonggaoClaimedJob[] = [];
        const faces: Array<{ job: TonggaoClaimedJob; person: TonggaoProjectedPerson }> = [];

        for (const job of claimed) {
          if (job.action === 'cancel') {
            cancellations.push(job);
            continue;
          }
          const person = await currentPersonForJob(job, state);
          if (!person) {
            await options.store.cancelSuperseded(job.id);
            await options.store.requestReconcile(job.eventId);
            continue;
          }
          if (job.action === 'face_update') faces.push({ job, person });
          else validUpserts.push({ job, person });
        }

        if (validUpserts.length) {
          const startedAt = Date.now();
          const result = await options.provider.pushBadges(validUpserts.map(item => {
            const face = item.person.photoReference
              ? options.faceUrlForPerson?.(item.job, item.person)
              : undefined;
            return face ? { ...item.person.payload, Face: face } : item.person.payload;
          }));
          await completeJobs(validUpserts.map(item => item.job), result, startedAt);
        }
        if (cancellations.length) {
          const startedAt = Date.now();
          const result = await options.provider.cancelBadges(cancellations.map(job => ({
            Code: job.providerCode,
            ProjectId: job.projectId,
          })));
          await completeJobs(cancellations, result, startedAt);
        }
        for (const item of faces) {
          const startedAt = Date.now();
          const face = item.person.photoReference
            ? options.faceUrlForPerson?.(item.job, item.person) || ''
            : '';
          const result = await options.provider.updateFace({ code: item.job.providerCode, face });
          await completeJobs([item.job], result, startedAt);
        }
      } finally {
        running = false;
      }
    },

    start() {
      const interval = Math.max(500, Math.min(60_000, Math.trunc(options.workerIntervalMs || 2_000)));
      const run = () => {
        void this.runOnce().catch(() => options.onWorkerError?.());
      };
      const timer = setInterval(run, interval);
      timer.unref?.();
      run();
      return () => clearInterval(timer);
    },
  };
}

export type TonggaoService = ReturnType<typeof createTonggaoService>;
