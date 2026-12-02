import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { describe, it } from 'node:test';
import { projectTonggaoPeople } from './tonggaoPolicy.js';
import { createTonggaoService } from './tonggaoService.js';

const verified = {
  status: 'verified',
  provider: 'tencent_faceid',
  verifiedAt: '2026-08-06T00:00:00.000Z',
};

function fixtureState() {
  return {
    events: [{
      id: 'event-1', title: '活动一', date: '2026-08-20', dateEnd: '2026-08-22',
      exhibitors: [{
        id: 'exh-1', name: '甲公司', boothNumber: 'A01', contactName: '张三',
        phone: '13800138000', idType: 'idcard', idNumber: '11010519491231002X',
        identityVerification: verified,
      }],
    }],
    signees: [],
    tickets: [{
      id: 'ticket-1', eventId: 'event-1', ticketNumber: 'Z1', name: 'Alice', phone: '13700137000',
      idType: 'passport', idNumber: 'E12345678', entryDate: '2026-08-20', entryDateEnd: '2026-08-22',
      photo: 'protected-ticket-photo:ticket-face.webp',
    }],
  };
}

function fakeStore() {
  const enqueued: any[] = [];
  const completed: any[] = [];
  const superseded: string[] = [];
  const reconcileRequests: string[] = [];
  let claimed: any[] = [];
  let existing: any[] = [];
  const config = {
    eventId: 'event-1', projectId: 'A001', deliveryEnabled: true,
    ticketDeliveryEnabled: false, permissionCodes: ['A'], revision: 1,
  };
  return {
    enqueued, completed, superseded, reconcileRequests, config,
    setClaimed(value: any[]) { claimed = value; },
    setExisting(value: any[]) { existing = value; },
    async getEventConfig() { return config; },
    async listEventConfigs() { return [config]; },
    async listEventJobs() { return existing; },
    async enqueue(_connection: unknown, jobs: any[]) { enqueued.push(...jobs); return jobs.length; },
    async claimBatch() { const value = claimed; claimed = []; return value; },
    async completeAttempt(value: any) { completed.push(value); },
    async cancelSuperseded(id: string) { superseded.push(id); },
    async requestReconcile(id: string) { reconcileRequests.push(id); },
    async listReconcileRequests() { return []; },
    async clearReconcileRequest() {},
    async retryJobs(ids: string[]) { return ids.length; },
  };
}

describe('Tonggao reconciliation and worker', () => {
  it('backfills event people while tickets remain disabled by default', async () => {
    const store = fakeStore();
    let providerCalls = 0;
    const service = createTonggaoService({
      readState: async () => fixtureState(),
      store: store as any,
      enqueueConnection: {} as any,
      provider: {
        async pushBadges() { providerCalls += 1; throw new Error('not expected'); },
        async cancelBadges() { providerCalls += 1; throw new Error('not expected'); },
        async updateFace() { providerCalls += 1; throw new Error('not expected'); },
        async testConnection() { throw new Error('not expected'); },
      },
      codeHmacKey: 'fixture-code-key-with-enough-entropy',
      createId: () => `job-${store.enqueued.length + 1}`,
    });
    const result = await service.reconcileEvent('event-1');
    assert.equal(result.enqueued, 1);
    assert.deepEqual(store.enqueued.map(job => job.population), ['event_person']);
    assert.equal(providerCalls, 0);

    store.enqueued.length = 0;
    store.config.ticketDeliveryEnabled = true;
    assert.equal((await service.reconcileEvent('event-1')).enqueued, 2);
    assert.equal(store.enqueued.filter(job => job.population === 'ticket').length, 1);
  });

  it('creates cancellation work for a delivered person removed from Verify', async () => {
    const store = fakeStore();
    store.setExisting([{
      id: 'old-job', eventId: 'event-1', canonicalKey: 'signee:deleted', population: 'event_person',
      sourceId: 'deleted', providerCode: 'V1opaque', projectId: 'OLD', action: 'upsert',
      sourceRevision: 'a'.repeat(64), attemptCount: 1, status: 'succeeded',
    }]);
    const service = createTonggaoService({
      readState: async () => fixtureState(), store: store as any, enqueueConnection: {} as any,
      provider: {} as any, codeHmacKey: 'fixture-code-key-with-enough-entropy', createId: () => 'cancel-job',
    });
    await service.reconcileEvent('event-1');
    const cancel = store.enqueued.find(job => job.action === 'cancel');
    assert.equal(cancel.projectId, 'OLD');
    assert.equal(cancel.providerCode, 'V1opaque');
  });

  it('queues only revocation work while the event master switch is closed', async () => {
    const store = fakeStore();
    store.config.deliveryEnabled = false;
    store.setExisting([{
      id: 'old-job', eventId: 'event-1', canonicalKey: 'signee:deleted', population: 'event_person',
      sourceId: 'deleted', providerCode: 'V1opaque', projectId: 'A001', action: 'upsert',
      sourceRevision: 'a'.repeat(64), attemptCount: 1, status: 'succeeded',
    }]);
    const service = createTonggaoService({
      readState: async () => fixtureState(), store: store as any, enqueueConnection: {} as any,
      provider: {} as any, codeHmacKey: 'fixture-code-key-with-enough-entropy', createId: () => `job-${store.enqueued.length + 1}`,
    });

    const enqueued = await service.reconcileStateChange({} as any, fixtureState(), fixtureState());
    assert.equal(enqueued, 1);
    assert.deepEqual(store.enqueued.map(job => job.action), ['cancel']);
  });

  it('sends at most one claimed batch and records business success for every job', async () => {
    const store = fakeStore();
    const preparedService = createTonggaoService({
      readState: async () => fixtureState(), store: store as any, enqueueConnection: {} as any,
      provider: {} as any, codeHmacKey: 'fixture-code-key-with-enough-entropy', createId: () => 'job-current',
    });
    await preparedService.reconcileEvent('event-1');
    const job = { ...store.enqueued[0], attemptCount: 0 };
    store.enqueued.length = 0;
    store.setClaimed([job]);
    const batches: any[] = [];
    const service = createTonggaoService({
      readState: async () => fixtureState(), store: store as any, enqueueConnection: {} as any,
      provider: {
        async pushBadges(records: any[]) { batches.push(records); return { ok: true, retryable: false, safeCode: 'OK', safeMessage: '成功', requestId: 'request-1' }; },
        async cancelBadges() { throw new Error('not expected'); },
        async updateFace() { throw new Error('not expected'); },
        async testConnection() { throw new Error('not expected'); },
      },
      codeHmacKey: 'fixture-code-key-with-enough-entropy',
    });
    await service.runOnce();
    assert.equal(batches.length, 1);
    assert.equal(batches[0].length, 1);
    assert.equal(store.completed[0].status, 'succeeded');
    assert.equal(store.completed[0].requestId, 'request-1');
  });

  it('supersedes stale revisions without sending and requests current reconciliation', async () => {
    const store = fakeStore();
    store.setClaimed([{
      id: 'stale-job', eventId: 'event-1', canonicalKey: 'exhibitor:exh-1:main', population: 'event_person',
      sourceId: 'exh-1', providerCode: 'V1opaque', projectId: 'A001', action: 'upsert',
      sourceRevision: 'f'.repeat(64), attemptCount: 0,
    }]);
    let calls = 0;
    const service = createTonggaoService({
      readState: async () => fixtureState(), store: store as any, enqueueConnection: {} as any,
      provider: {
        async pushBadges() { calls += 1; return {} as any; },
        async cancelBadges() { calls += 1; return {} as any; },
        async updateFace() { calls += 1; return {} as any; },
        async testConnection() { return {} as any; },
      },
      codeHmacKey: 'fixture-code-key-with-enough-entropy',
    });
    await service.runOnce();
    assert.deepEqual(store.superseded, ['stale-job']);
    assert.deepEqual(store.reconcileRequests, ['event-1']);
    assert.equal(calls, 0);
  });

  it('schedules retryable failures without blocking later work', async () => {
    const store = fakeStore();
    const prepare = createTonggaoService({
      readState: async () => fixtureState(), store: store as any, enqueueConnection: {} as any,
      provider: {} as any, codeHmacKey: 'fixture-code-key-with-enough-entropy', createId: () => 'job-current',
    });
    await prepare.reconcileEvent('event-1');
    store.setClaimed([{ ...store.enqueued[0], attemptCount: 0 }]);
    const service = createTonggaoService({
      readState: async () => fixtureState(), store: store as any, enqueueConnection: {} as any,
      provider: {
        async pushBadges() { return { ok: false, retryable: true, safeCode: 'TIMEOUT', safeMessage: '暂不可用' }; },
        async cancelBadges() { throw new Error('not expected'); },
        async updateFace() { throw new Error('not expected'); },
        async testConnection() { throw new Error('not expected'); },
      },
      codeHmacKey: 'fixture-code-key-with-enough-entropy', now: () => new Date('2026-08-06T00:00:00Z'),
    });
    await service.runOnce();
    assert.equal(store.completed.at(-1).status, 'retry_wait');
    assert.equal(store.completed.at(-1).retryAt.toISOString(), '2026-08-06T00:01:00.000Z');
  });

  it('adds a short-lived protected face URL only while sending a current job', async () => {
    const store = fakeStore();
    store.config.ticketDeliveryEnabled = true;
    const prepare = createTonggaoService({
      readState: async () => fixtureState(), store: store as any, enqueueConnection: {} as any,
      provider: {} as any, codeHmacKey: 'fixture-code-key-with-enough-entropy', createId: () => `job-${store.enqueued.length + 1}`,
    });
    await prepare.reconcileEvent('event-1');
    const ticketJob = store.enqueued.find(job => job.population === 'ticket');
    assert.ok(ticketJob);
    store.setClaimed([{ ...ticketJob, attemptCount: 0 }]);
    const batches: any[] = [];
    const service = createTonggaoService({
      readState: async () => fixtureState(), store: store as any, enqueueConnection: {} as any,
      provider: {
        async pushBadges(records: any[]) { batches.push(records); return { ok: true, retryable: false, safeCode: 'OK', safeMessage: '成功' }; },
        async cancelBadges() { throw new Error('not expected'); },
        async updateFace() { throw new Error('not expected'); },
        async testConnection() { throw new Error('not expected'); },
      },
      codeHmacKey: 'fixture-code-key-with-enough-entropy',
      faceUrlForPerson(job, person) {
        assert.equal(job.id, ticketJob.id);
        assert.equal(person.photoReference, 'protected-ticket-photo:ticket-face.webp');
        return 'https://verify.example/api/provider-assets/tonggao/job-2/ticket-face.webp?token=opaque';
      },
    });
    await service.runOnce();

    assert.equal(batches.length, 1);
    assert.equal(batches[0][0].Face, 'https://verify.example/api/provider-assets/tonggao/job-2/ticket-face.webp?token=opaque');
    assert.equal(ticketJob.payload, undefined);
  });

  it('requeues a previously delivered revision after a later revision is reverted', async () => {
    const store = fakeStore();
    const stateA = fixtureState();
    const stateB = fixtureState();
    stateB.events[0].exhibitors[0].contactName = '李四';
    const projectionConfig = {
      eventId: 'event-1', projectId: 'A001', permissionCodes: ['A'],
      ticketDeliveryEnabled: false, codeHmacKey: 'fixture-code-key-with-enough-entropy',
    };
    const revisionA = projectTonggaoPeople(stateA, projectionConfig)[0].revision;
    const revisionB = projectTonggaoPeople(stateB, projectionConfig)[0].revision;
    store.setExisting([{
      id: 'job-b', eventId: 'event-1', canonicalKey: 'exhibitor:exh-1:main', population: 'event_person',
      sourceId: 'exh-1', providerCode: 'V1opaque', projectId: 'A001', action: 'upsert',
      sourceRevision: revisionB, attemptCount: 1, status: 'succeeded',
    }, {
      id: 'job-a', eventId: 'event-1', canonicalKey: 'exhibitor:exh-1:main', population: 'event_person',
      sourceId: 'exh-1', providerCode: 'V1opaque', projectId: 'A001', action: 'upsert',
      sourceRevision: revisionA, attemptCount: 1, status: 'succeeded',
    }]);
    const service = createTonggaoService({
      readState: async () => stateA, store: store as any, enqueueConnection: {} as any,
      provider: {} as any, codeHmacKey: projectionConfig.codeHmacKey, createId: () => 'job-a-replay',
    });

    assert.equal((await service.reconcileEvent('event-1')).enqueued, 1);
    assert.equal(store.enqueued.at(-1).sourceRevision, revisionA);
  });

  it('replays cancellation after a person was cancelled, restored, and delivered again', async () => {
    const store = fakeStore();
    const live = fixtureState();
    const projection = projectTonggaoPeople(live, {
      eventId: 'event-1', projectId: 'A001', permissionCodes: ['A'],
      ticketDeliveryEnabled: false, codeHmacKey: 'fixture-code-key-with-enough-entropy',
    })[0];
    const delivered = {
      id: 'upsert-a', eventId: 'event-1', canonicalKey: projection.canonicalKey, population: 'event_person',
      sourceId: projection.sourceId, providerCode: projection.code, projectId: 'A001', action: 'upsert',
      sourceRevision: projection.revision, attemptCount: 2, status: 'succeeded',
    };
    const historicalCancel = {
      ...delivered,
      id: 'cancel-a',
      action: 'cancel',
      sourceRevision: crypto.createHash('sha256')
        .update(`cancel\0${delivered.eventId}\0${delivered.canonicalKey}\0${delivered.projectId}\0${delivered.sourceRevision}`, 'utf8')
        .digest('hex'),
      attemptCount: 1,
    };
    store.setExisting([delivered, historicalCancel]);
    const deletedState = fixtureState();
    deletedState.events[0].exhibitors = [];
    const service = createTonggaoService({
      readState: async () => deletedState, store: store as any, enqueueConnection: {} as any,
      provider: {} as any, codeHmacKey: 'fixture-code-key-with-enough-entropy', createId: () => 'cancel-a-replay',
    });

    assert.equal((await service.reconcileEvent('event-1')).enqueued, 1);
    assert.equal(store.enqueued.at(-1).action, 'cancel');
  });
});
