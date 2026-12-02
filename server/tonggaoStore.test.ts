import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  createTonggaoStore,
  normalizeTonggaoDeliveryQuery,
  normalizeTonggaoEventConfigInput,
} from './tonggaoStore.js';

function recordingDatabase(selectRows: any[] = []) {
  const statements: Array<{ sql: string; params: unknown[] }> = [];
  const connection = {
    async beginTransaction() { statements.push({ sql: 'BEGIN', params: [] }); },
    async commit() { statements.push({ sql: 'COMMIT', params: [] }); },
    async rollback() { statements.push({ sql: 'ROLLBACK', params: [] }); },
    release() { statements.push({ sql: 'RELEASE', params: [] }); },
    async query(sql: string, params: unknown[] = []) {
      statements.push({ sql, params });
      if (/SELECT\s+j\./is.test(sql)) return [selectRows, []];
      return [{ affectedRows: 1 }, []];
    },
  };
  return {
    statements,
    connection,
    database: {
      query: connection.query,
      async getConnection() { return connection; },
    },
  };
}

describe('Tonggao delivery store', () => {
  it('normalizes event configuration with every delivery switch off by default', () => {
    assert.deepEqual(normalizeTonggaoEventConfigInput({ projectId: ' A001 ' }), {
      ok: true,
      projectId: 'A001',
      deliveryEnabled: false,
      ticketDeliveryEnabled: false,
      permissionCodes: [],
    });
    assert.equal(normalizeTonggaoEventConfigInput({ projectId: 'A\n001' }).ok, false);
    assert.equal(normalizeTonggaoEventConfigInput({ projectId: 'x'.repeat(121) }).ok, false);
    assert.deepEqual(normalizeTonggaoEventConfigInput({
      projectId: 'A001',
      deliveryEnabled: true,
      ticketDeliveryEnabled: true,
      permissionCodes: [' A ', 'A', 'B'],
    }), {
      ok: true,
      projectId: 'A001',
      deliveryEnabled: true,
      ticketDeliveryEnabled: true,
      permissionCodes: ['A', 'B'],
    });
  });

  it('creates additive secret-independent configuration, job, and attempt tables', async () => {
    const fake = recordingDatabase();
    const store = createTonggaoStore(fake.database);
    await store.initialize();
    const ddl = fake.statements.map(entry => entry.sql).join('\n');
    assert.match(ddl, /CREATE TABLE IF NOT EXISTS tonggao_event_config/i);
    assert.match(ddl, /delivery_enabled TINYINT\(1\) NOT NULL DEFAULT 0/i);
    assert.match(ddl, /ticket_delivery_enabled TINYINT\(1\) NOT NULL DEFAULT 0/i);
    assert.match(ddl, /CREATE TABLE IF NOT EXISTS tonggao_delivery_job/i);
    assert.match(ddl, /UNIQUE KEY uq_tonggao_job_revision/i);
    assert.match(ddl, /project_id VARCHAR\(120\) NOT NULL/i);
    assert.match(ddl, /CREATE TABLE IF NOT EXISTS tonggao_delivery_attempt/i);
    assert.doesNotMatch(ddl, /appsecret|appid_ciphertext|app_state/i);
  });

  it('enqueues metadata without duplicating a plaintext person payload', async () => {
    const fake = recordingDatabase();
    const store = createTonggaoStore(fake.database);
    await store.enqueue(fake.connection, [{
      id: 'job-1',
      eventId: 'event-1',
      canonicalKey: 'signee:usr-1',
      population: 'event_person',
      sourceId: 'usr-1',
      providerCode: 'V1opaque',
      projectId: 'A001',
      action: 'upsert',
      sourceRevision: 'a'.repeat(64),
    }]);
    const insert = fake.statements.find(entry => /INSERT INTO tonggao_delivery_job/i.test(entry.sql));
    assert.ok(insert);
    assert.equal(insert.sql.includes('payload'), false);
    assert.equal(JSON.stringify(insert.params).includes('身份证'), false);
    assert.equal(JSON.stringify(insert.params).includes('13800138000'), false);
  });

  it('reactivates a historical final revision without disturbing in-flight work', async () => {
    const fake = recordingDatabase();
    const store = createTonggaoStore(fake.database);
    await store.enqueue(fake.connection, [{
      id: 'job-replay', eventId: 'event-1', canonicalKey: 'signee:usr-1', population: 'event_person',
      sourceId: 'usr-1', providerCode: 'V1opaque', projectId: 'A001', action: 'upsert',
      sourceRevision: 'a'.repeat(64),
    }]);
    const insert = fake.statements.find(entry => /INSERT INTO tonggao_delivery_job/i.test(entry.sql));
    assert.ok(insert);
    assert.match(insert.sql, /ON DUPLICATE KEY UPDATE/i);
    assert.match(insert.sql, /status IN \('succeeded','failed','cancelled'\)/i);
    assert.match(insert.sql, /next_attempt_at = IF/i);
  });

  it('does not erase a pending reconciliation marker during a no-op settings save', async () => {
    const fake = recordingDatabase();
    const store = createTonggaoStore(fake.database);
    await store.saveEventConfig({
      eventId: 'event-1', projectId: 'A001', deliveryEnabled: true,
      ticketDeliveryEnabled: false, permissionCodes: [], actorId: 'admin-1', requestReconcile: false,
    });
    const statement = fake.statements.find(entry => /INSERT INTO tonggao_event_config/i.test(entry.sql));
    assert.ok(statement);
    assert.match(statement.sql, /reconcile_requested_at = COALESCE\(VALUES\(reconcile_requested_at\), reconcile_requested_at\)/i);
  });

  it('clears only the reconciliation revision that the worker actually processed', async () => {
    const fake = recordingDatabase();
    const store = createTonggaoStore(fake.database);
    await store.clearReconcileRequest('event-1', 7);
    const statement = fake.statements.find(entry => /SET reconcile_requested_at = NULL/i.test(entry.sql));
    assert.ok(statement);
    assert.match(statement.sql, /WHERE event_id = \? AND revision = \?/i);
    assert.deepEqual(statement.params, ['event-1', 7]);
  });

  it('claims cancellations even when normal event and ticket delivery are closed', async () => {
    const row = {
      id: 'job-cancel', event_id: 'event-1', canonical_key: 'ticket:ticket-1', population: 'ticket',
      source_id: 'ticket-1', provider_code: 'V1opaque', project_id: 'OLD', action: 'cancel',
      source_revision: 'b'.repeat(64), attempt_count: 0,
    };
    const fake = recordingDatabase([row]);
    const store = createTonggaoStore(fake.database);
    const jobs = await store.claimBatch({ owner: 'worker-1', limit: 10, now: new Date('2026-08-06T00:00:00Z') });
    assert.equal(jobs[0].projectId, 'OLD');
    const claimSelect = fake.statements.find(entry => /SELECT\s+j\./is.test(entry.sql));
    assert.ok(claimSelect);
    assert.match(claimSelect.sql, /j\.action = 'cancel'/i);
    assert.match(claimSelect.sql, /delivery_enabled = 1/i);
    assert.match(claimSelect.sql, /ticket_delivery_enabled = 1/i);
    assert.ok(fake.statements.some(entry => /UPDATE tonggao_delivery_job[\s\S]*claim_owner/is.test(entry.sql)));
  });

  it('bounds delivery queries and retry selections', () => {
    assert.deepEqual(normalizeTonggaoDeliveryQuery({ status: 'failed', page: '2', pageSize: '500' }), {
      eventId: '',
      population: '',
      action: '',
      status: 'failed',
      page: 2,
      pageSize: 100,
    });
    assert.equal(normalizeTonggaoDeliveryQuery({ status: 'unknown' }).status, '');
  });
});
