import assert from 'node:assert/strict';
import http from 'node:http';
import express from 'express';
import { after, before, describe, it } from 'node:test';
import { registerTonggaoRoutes } from './tonggaoRoutes.js';

describe('Tonggao super-administrator routes', () => {
  let base = '';
  let server: http.Server;
  let secrets: any = null;
  const savedConfigs: any[] = [];
  const audits: any[] = [];
  const reconciles: any[] = [];
  const retries: any[] = [];

  before(async () => {
    const app = express();
    app.use(express.json());
    const requireAuth: express.RequestHandler = (request, response, next) => {
      const role = request.get('x-role');
      if (!role) { response.status(401).json({ error: 'Unauthorized' }); return; }
      (request as any).user = { userId: `${role}-1`, username: role, role };
      next();
    };
    const config = {
      eventId: 'event-1', projectId: '', deliveryEnabled: false,
      ticketDeliveryEnabled: false, permissionCodes: [], revision: 0,
    };
    registerTonggaoRoutes(app, {
      requireAuth,
      rateLimitWrite: (_request, _response, next) => next(),
      readState: async () => ({
        events: [{ id: 'event-1', title: '活动一', date: '2026-08-20', exhibitors: [] }],
        signees: [], tickets: [],
      }),
      secretStore: {
        async load() { return secrets; },
        async save(value: any) { secrets = value; },
        async clear() { secrets = null; },
      },
      store: {
        async listEventConfigs() { return savedConfigs.length ? [savedConfigs.at(-1)] : []; },
        async getEventConfig() { return savedConfigs.at(-1) || config; },
        async saveEventConfig(value: any) { savedConfigs.push({ ...value, revision: savedConfigs.length + 1 }); return savedConfigs.at(-1); },
        async eventCounters() { return { 'event-1': { succeeded: 2, failed: 1 } }; },
        async listDeliveries() {
          return {
            items: [{
              id: 'job-1', event_id: 'event-1', canonical_key: 'signee:usr-1', population: 'event_person',
              source_id: 'usr-1', provider_code: 'V1opaque', project_id: 'A001', action: 'upsert',
              status: 'failed', attempt_count: 2, latest_safe_code: 'TG_12',
              latest_safe_message: '同高拒绝了当前数据或配置', latest_request_id: 'request-1',
            }],
            total: 1, page: 1, pageSize: 30,
          };
        },
      } as any,
      service: {
        async reconcileEvent(eventId: string, selection: any) { reconciles.push({ eventId, selection }); return { eligible: 2, enqueued: 2 }; },
        async retry(ids: string[], actorId: string) { retries.push({ ids, actorId }); return ids.length; },
      } as any,
      provider: {
        async testConnection() {
          return secrets
            ? { ok: true, retryable: false, safeCode: 'LOCAL_READY', safeMessage: '凭证已安全保存；未发送人员数据' }
            : { ok: false, retryable: false, safeCode: 'NOT_CONFIGURED', safeMessage: '同高凭证尚未配置' };
        },
      } as any,
      addAudit(action, detail, user) { audits.push({ action, detail, user }); },
    });
    server = app.listen(0, '127.0.0.1');
    await new Promise<void>(resolve => server.once('listening', resolve));
    const address = server.address();
    if (!address || typeof address === 'string') throw new Error('test server unavailable');
    base = `http://127.0.0.1:${address.port}`;
  });

  after(async () => {
    await new Promise<void>(resolve => server.close(() => resolve()));
  });

  async function request(path: string, options: { role?: string; method?: string; body?: unknown } = {}) {
    return fetch(`${base}${path}`, {
      method: options.method || 'GET',
      headers: {
        ...(options.role ? { 'x-role': options.role } : {}),
        ...(options.body ? { 'content-type': 'application/json' } : {}),
      },
      ...(options.body ? { body: JSON.stringify(options.body) } : {}),
    });
  }

  it('returns 401 unauthenticated and 403 to non-super administrators', async () => {
    assert.equal((await request('/api/tonggao/configuration')).status, 401);
    assert.equal((await request('/api/tonggao/configuration', { role: 'event_admin' })).status, 403);
  });

  it('stores credentials without ever echoing either value', async () => {
    const response = await request('/api/tonggao/configuration', {
      role: 'super_admin', method: 'PUT', body: { appId: 'fixture-app', appSecret: 'fixture-secret' },
    });
    assert.equal(response.status, 200);
    const body = await response.json();
    assert.equal(body.credentialsConfigured, true);
    assert.equal(JSON.stringify(body).includes('fixture-app'), false);
    assert.equal(JSON.stringify(body).includes('fixture-secret'), false);
    assert.ok(audits.some(entry => entry.action === '保存同高门禁凭证'));
  });

  it('keeps event delivery and tickets disabled by default and requires ProjectId before opening', async () => {
    const list = await (await request('/api/tonggao/events', { role: 'super_admin' })).json();
    assert.equal(list.events[0].deliveryEnabled, false);
    assert.equal(list.events[0].ticketDeliveryEnabled, false);

    const missing = await request('/api/tonggao/events/event-1', {
      role: 'super_admin', method: 'PUT', body: { deliveryEnabled: true },
    });
    assert.equal(missing.status, 400);

    const saved = await request('/api/tonggao/events/event-1', {
      role: 'super_admin', method: 'PUT',
      body: { projectId: ' A001 ', deliveryEnabled: true, permissionCodes: ['A'] },
    });
    assert.equal(saved.status, 200);
    const body = await saved.json();
    assert.equal(body.event.projectId, 'A001');
    assert.equal(body.event.ticketDeliveryEnabled, false);
    assert.equal(savedConfigs.at(-1).requestReconcile, true);

    const savedCount = savedConfigs.length;
    const unchanged = await request('/api/tonggao/events/event-1', {
      role: 'super_admin', method: 'PUT',
      body: { projectId: 'A001', deliveryEnabled: true, permissionCodes: ['A'] },
    });
    assert.equal(unchanged.status, 200);
    assert.equal(savedConfigs.length, savedCount);
  });

  it('returns safe delivery logs and bounds manual retry/supplement actions', async () => {
    const page = await (await request('/api/tonggao/deliveries?status=failed', { role: 'super_admin' })).json();
    assert.equal(page.items[0].subjectLabel, '已删除或不可见人员');
    assert.equal(JSON.stringify(page).includes('身份证'), false);

    const retryIds = Array.from({ length: 101 }, (_, index) => `job-${index}`);
    assert.equal((await request('/api/tonggao/deliveries/retry', {
      role: 'super_admin', method: 'POST', body: { ids: retryIds },
    })).status, 400);
    assert.equal((await request('/api/tonggao/deliveries/retry', {
      role: 'super_admin', method: 'POST', body: { ids: ['job-1'] },
    })).status, 200);
    assert.deepEqual(retries.at(-1).ids, ['job-1']);

    const supplement = await request('/api/tonggao/deliveries/supplement', {
      role: 'super_admin', method: 'POST',
      body: { eventId: 'event-1', populations: ['event_person'] },
    });
    assert.equal(supplement.status, 200);
    assert.equal(reconciles.at(-1).eventId, 'event-1');
  });
});
