import type { TonggaoAction, TonggaoPopulation } from './tonggaoPolicy.js';

export type Queryable = {
  query(sql: string, params?: unknown[]): Promise<any>;
};

type TransactionConnection = Queryable & {
  beginTransaction(): Promise<void>;
  commit(): Promise<void>;
  rollback(): Promise<void>;
  release(): void;
};

type Database = Queryable & {
  getConnection?(): Promise<TransactionConnection>;
};

export type TonggaoDeliveryStatus = 'pending' | 'sending' | 'retry_wait' | 'succeeded' | 'failed' | 'cancelled';

export type TonggaoEventConfig = {
  eventId: string;
  projectId: string;
  deliveryEnabled: boolean;
  ticketDeliveryEnabled: boolean;
  permissionCodes: string[];
  revision: number;
  reconcileRequestedAt?: string;
  updatedAt?: string;
};

export type TonggaoJobInput = {
  id: string;
  eventId: string;
  canonicalKey: string;
  population: TonggaoPopulation;
  sourceId: string;
  providerCode: string;
  projectId: string;
  action: TonggaoAction;
  sourceRevision: string;
};

export type TonggaoClaimedJob = TonggaoJobInput & {
  attemptCount: number;
};

export type TonggaoAttemptCompletion = {
  jobId: string;
  attemptNumber: number;
  status: Exclude<TonggaoDeliveryStatus, 'pending' | 'sending'>;
  retryAt?: Date;
  safeCode: string;
  safeMessage: string;
  requestId?: string;
  durationMs: number;
};

const STATUSES = new Set<TonggaoDeliveryStatus>([
  'pending', 'sending', 'retry_wait', 'succeeded', 'failed', 'cancelled',
]);
const ACTIONS = new Set<TonggaoAction>(['upsert', 'face_update', 'cancel']);
const POPULATIONS = new Set<TonggaoPopulation>(['event_person', 'ticket']);

function boundedText(value: unknown, max: number) {
  return typeof value === 'string' ? value.trim().slice(0, max) : '';
}

function parsePermissionCodes(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const result: string[] = [];
  const seen = new Set<string>();
  for (const raw of value) {
    if (typeof raw !== 'string' || /[\u0000-\u001f\u007f]/.test(raw)) continue;
    const code = raw.trim().slice(0, 64);
    if (code && !seen.has(code)) {
      seen.add(code);
      result.push(code);
      if (result.length >= 50) break;
    }
  }
  return result;
}

export type NormalizedTonggaoEventConfigInput =
  | {
      ok: true;
      projectId: string;
      deliveryEnabled: boolean;
      ticketDeliveryEnabled: boolean;
      permissionCodes: string[];
    }
  | { ok: false; error: string };

export function normalizeTonggaoEventConfigInput(input: unknown): NormalizedTonggaoEventConfigInput {
  const body = input && typeof input === 'object' ? input as Record<string, unknown> : {};
  const rawProjectId = typeof body.projectId === 'string' ? body.projectId : '';
  if (/[\u0000-\u001f\u007f]/.test(rawProjectId)) return { ok: false, error: '同高 ProjectId 格式无效' };
  const projectId = rawProjectId.trim();
  if (projectId.length > 120) return { ok: false, error: '同高 ProjectId 过长' };
  const deliveryEnabled = body.deliveryEnabled === true;
  const ticketDeliveryEnabled = body.ticketDeliveryEnabled === true;
  if (deliveryEnabled && !projectId) return { ok: false, error: '开启门禁前必须填写同高 ProjectId' };
  return {
    ok: true,
    projectId,
    deliveryEnabled,
    ticketDeliveryEnabled,
    permissionCodes: parsePermissionCodes(body.permissionCodes),
  };
}

export type TonggaoDeliveryQuery = {
  eventId: string;
  population: TonggaoPopulation | '';
  action: TonggaoAction | '';
  status: TonggaoDeliveryStatus | '';
  page: number;
  pageSize: number;
};

export function normalizeTonggaoDeliveryQuery(input: unknown): TonggaoDeliveryQuery {
  const value = input && typeof input === 'object' ? input as Record<string, unknown> : {};
  const population = POPULATIONS.has(value.population as TonggaoPopulation)
    ? value.population as TonggaoPopulation
    : '';
  const action = ACTIONS.has(value.action as TonggaoAction) ? value.action as TonggaoAction : '';
  const status = STATUSES.has(value.status as TonggaoDeliveryStatus) ? value.status as TonggaoDeliveryStatus : '';
  const page = Math.max(1, Math.min(10_000, Math.trunc(Number(value.page) || 1)));
  const pageSize = Math.max(1, Math.min(100, Math.trunc(Number(value.pageSize) || 30)));
  return {
    eventId: boundedText(value.eventId, 191),
    population,
    action,
    status,
    page,
    pageSize,
  };
}

function parseJsonStringArray(value: unknown): string[] {
  if (Array.isArray(value)) return parsePermissionCodes(value);
  if (typeof value !== 'string') return [];
  try {
    return parsePermissionCodes(JSON.parse(value));
  } catch {
    return [];
  }
}

function eventConfigFromRow(row: any): TonggaoEventConfig {
  return {
    eventId: String(row.event_id || ''),
    projectId: String(row.project_id || ''),
    deliveryEnabled: Number(row.delivery_enabled) === 1 || row.delivery_enabled === true,
    ticketDeliveryEnabled: Number(row.ticket_delivery_enabled) === 1 || row.ticket_delivery_enabled === true,
    permissionCodes: parseJsonStringArray(row.permission_codes_json),
    revision: Math.max(0, Number(row.revision) || 0),
    ...(row.reconcile_requested_at ? { reconcileRequestedAt: new Date(row.reconcile_requested_at).toISOString() } : {}),
    ...(row.updated_at ? { updatedAt: new Date(row.updated_at).toISOString() } : {}),
  };
}

function jobFromRow(row: any): TonggaoClaimedJob {
  return {
    id: String(row.id || ''),
    eventId: String(row.event_id || ''),
    canonicalKey: String(row.canonical_key || ''),
    population: row.population === 'ticket' ? 'ticket' : 'event_person',
    sourceId: String(row.source_id || ''),
    providerCode: String(row.provider_code || ''),
    projectId: String(row.project_id || ''),
    action: row.action === 'cancel' ? 'cancel' : row.action === 'face_update' ? 'face_update' : 'upsert',
    sourceRevision: String(row.source_revision || ''),
    attemptCount: Math.max(0, Number(row.attempt_count) || 0),
  };
}

function placeholders(count: number) {
  return Array.from({ length: count }, () => '?').join(', ');
}

async function withDatabaseTransaction<T>(database: Database, callback: (connection: TransactionConnection) => Promise<T>) {
  if (!database.getConnection) throw new Error('Tonggao store requires transaction-capable database');
  const connection = await database.getConnection();
  await connection.beginTransaction();
  try {
    const result = await callback(connection);
    await connection.commit();
    return result;
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}

export function createTonggaoStore(database: Database) {
  return {
    async initialize() {
      await database.query(`
        CREATE TABLE IF NOT EXISTS tonggao_event_config (
          event_id VARCHAR(191) PRIMARY KEY,
          project_id VARCHAR(120) NOT NULL DEFAULT '',
          delivery_enabled TINYINT(1) NOT NULL DEFAULT 0,
          ticket_delivery_enabled TINYINT(1) NOT NULL DEFAULT 0,
          permission_codes_json JSON NOT NULL,
          revision INT UNSIGNED NOT NULL DEFAULT 1,
          reconcile_requested_at DATETIME(3) NULL,
          updated_by_user_id VARCHAR(191) NOT NULL DEFAULT '',
          created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
          updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
          INDEX idx_tonggao_reconcile (reconcile_requested_at)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
      `);
      await database.query(`
        CREATE TABLE IF NOT EXISTS tonggao_delivery_job (
          id CHAR(36) PRIMARY KEY,
          event_id VARCHAR(191) NOT NULL,
          canonical_key VARCHAR(255) NOT NULL,
          population VARCHAR(32) NOT NULL,
          source_id VARCHAR(191) NOT NULL,
          provider_code VARCHAR(80) NOT NULL,
          project_id VARCHAR(120) NOT NULL,
          action VARCHAR(24) NOT NULL,
          source_revision CHAR(64) NOT NULL,
          status VARCHAR(24) NOT NULL DEFAULT 'pending',
          attempt_count INT UNSIGNED NOT NULL DEFAULT 0,
          next_attempt_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
          claim_owner VARCHAR(191) NULL,
          claim_expires_at DATETIME(3) NULL,
          latest_safe_code VARCHAR(64) NOT NULL DEFAULT '',
          latest_safe_message VARCHAR(255) NOT NULL DEFAULT '',
          latest_request_id VARCHAR(191) NOT NULL DEFAULT '',
          started_at DATETIME(3) NULL,
          completed_at DATETIME(3) NULL,
          created_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
          updated_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
          UNIQUE KEY uq_tonggao_job_revision (event_id, canonical_key, action, source_revision),
          INDEX idx_tonggao_claim (status, next_attempt_at, claim_expires_at),
          INDEX idx_tonggao_event_status (event_id, status, population),
          INDEX idx_tonggao_current (event_id, canonical_key, project_id, created_at)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
      `);
      await database.query(`
        CREATE TABLE IF NOT EXISTS tonggao_delivery_attempt (
          id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
          job_id CHAR(36) NOT NULL,
          attempt_number INT UNSIGNED NOT NULL,
          outcome VARCHAR(24) NOT NULL,
          safe_code VARCHAR(64) NOT NULL DEFAULT '',
          safe_message VARCHAR(255) NOT NULL DEFAULT '',
          request_id VARCHAR(191) NOT NULL DEFAULT '',
          duration_ms INT UNSIGNED NOT NULL DEFAULT 0,
          created_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
          INDEX idx_tonggao_attempt_job (job_id, id),
          INDEX idx_tonggao_attempt_created (created_at)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
      `);
    },

    async getEventConfig(eventId: string): Promise<TonggaoEventConfig | null> {
      const [rows] = await database.query('SELECT * FROM tonggao_event_config WHERE event_id = ?', [eventId]);
      const row = Array.isArray(rows) ? rows[0] : null;
      return row ? eventConfigFromRow(row) : null;
    },

    async listEventConfigs(eventIds: string[]): Promise<TonggaoEventConfig[]> {
      const ids = [...new Set(eventIds.map(id => boundedText(id, 191)).filter(Boolean))].slice(0, 1000);
      if (!ids.length) return [];
      const [rows] = await database.query(
        `SELECT * FROM tonggao_event_config WHERE event_id IN (${placeholders(ids.length)})`,
        ids,
      );
      return (Array.isArray(rows) ? rows : []).map(eventConfigFromRow);
    },

    async saveEventConfig(input: {
      eventId: string;
      projectId: string;
      deliveryEnabled: boolean;
      ticketDeliveryEnabled: boolean;
      permissionCodes: string[];
      actorId: string;
      requestReconcile?: boolean;
    }) {
      await database.query(`
        INSERT INTO tonggao_event_config
          (event_id, project_id, delivery_enabled, ticket_delivery_enabled, permission_codes_json,
           revision, reconcile_requested_at, updated_by_user_id)
        VALUES (?, ?, ?, ?, CAST(? AS JSON), 1, ?, ?)
        ON DUPLICATE KEY UPDATE
          project_id = VALUES(project_id),
          delivery_enabled = VALUES(delivery_enabled),
          ticket_delivery_enabled = VALUES(ticket_delivery_enabled),
          permission_codes_json = VALUES(permission_codes_json),
          revision = revision + 1,
          reconcile_requested_at = COALESCE(VALUES(reconcile_requested_at), reconcile_requested_at),
          updated_by_user_id = VALUES(updated_by_user_id)
      `, [
        boundedText(input.eventId, 191),
        boundedText(input.projectId, 120),
        input.deliveryEnabled ? 1 : 0,
        input.ticketDeliveryEnabled ? 1 : 0,
        JSON.stringify(parsePermissionCodes(input.permissionCodes)),
        input.requestReconcile ? new Date() : null,
        boundedText(input.actorId, 191),
      ]);
      return this.getEventConfig(input.eventId);
    },

    async requestReconcile(eventId: string) {
      await database.query(
        'UPDATE tonggao_event_config SET reconcile_requested_at = CURRENT_TIMESTAMP(3) WHERE event_id = ?',
        [boundedText(eventId, 191)],
      );
    },

    async listReconcileRequests(limit = 20): Promise<TonggaoEventConfig[]> {
      const safeLimit = Math.max(1, Math.min(100, Math.trunc(limit)));
      const [rows] = await database.query(`
        SELECT * FROM tonggao_event_config
        WHERE reconcile_requested_at IS NOT NULL
        ORDER BY reconcile_requested_at ASC
        LIMIT ${safeLimit}
      `);
      return (Array.isArray(rows) ? rows : []).map(eventConfigFromRow);
    },

    async clearReconcileRequest(eventId: string, revision: number) {
      await database.query(
        'UPDATE tonggao_event_config SET reconcile_requested_at = NULL WHERE event_id = ? AND revision = ?',
        [boundedText(eventId, 191), Math.max(0, Math.trunc(revision))],
      );
    },

    async enqueue(connection: Queryable, jobs: TonggaoJobInput[]): Promise<number> {
      const validJobs = jobs.filter(job => (
        job.id && job.eventId && job.canonicalKey && job.sourceId && job.providerCode
        && job.projectId && ACTIONS.has(job.action) && POPULATIONS.has(job.population)
        && /^[a-f0-9]{64}$/i.test(job.sourceRevision)
      ));
      if (!validJobs.length) return 0;
      let affected = 0;
      for (let offset = 0; offset < validJobs.length; offset += 100) {
        const batch = validJobs.slice(offset, offset + 100);
        const values = batch.map(() => '(?, ?, ?, ?, ?, ?, ?, ?, ?, \'pending\', 0, CURRENT_TIMESTAMP(3))').join(', ');
        const params = batch.flatMap(job => [
          boundedText(job.id, 36), boundedText(job.eventId, 191), boundedText(job.canonicalKey, 255),
          job.population, boundedText(job.sourceId, 191), boundedText(job.providerCode, 80),
          boundedText(job.projectId, 120), job.action, job.sourceRevision.toLowerCase(),
        ]);
        const [result] = await connection.query(`
          INSERT INTO tonggao_delivery_job
            (id, event_id, canonical_key, population, source_id, provider_code, project_id,
             action, source_revision, status, attempt_count, next_attempt_at)
          VALUES ${values}
          ON DUPLICATE KEY UPDATE
            next_attempt_at = IF(status IN ('succeeded','failed','cancelled'), CURRENT_TIMESTAMP(3), next_attempt_at),
            attempt_count = IF(status IN ('succeeded','failed','cancelled'), 0, attempt_count),
            claim_owner = IF(status IN ('succeeded','failed','cancelled'), NULL, claim_owner),
            claim_expires_at = IF(status IN ('succeeded','failed','cancelled'), NULL, claim_expires_at),
            latest_safe_code = IF(status IN ('succeeded','failed','cancelled'), '', latest_safe_code),
            latest_safe_message = IF(status IN ('succeeded','failed','cancelled'), '', latest_safe_message),
            latest_request_id = IF(status IN ('succeeded','failed','cancelled'), '', latest_request_id),
            completed_at = IF(status IN ('succeeded','failed','cancelled'), NULL, completed_at),
            status = IF(status IN ('succeeded','failed','cancelled'), 'pending', status)
        `, params);
        affected += Math.min(batch.length, Math.max(0, Number(result?.affectedRows) || 0));
      }
      return affected;
    },

    async claimBatch(input: { owner: string; limit: number; now: Date }): Promise<TonggaoClaimedJob[]> {
      const limit = Math.max(1, Math.min(10, Math.trunc(input.limit)));
      const owner = boundedText(input.owner, 191);
      return withDatabaseTransaction(database, async connection => {
        await connection.query(`
          UPDATE tonggao_delivery_job
          SET status = 'retry_wait', claim_owner = NULL, claim_expires_at = NULL,
              next_attempt_at = CURRENT_TIMESTAMP(3)
          WHERE status = 'sending' AND claim_expires_at < CURRENT_TIMESTAMP(3)
        `);
        const [rows] = await connection.query(`
          SELECT j.id, j.event_id, j.canonical_key, j.population, j.source_id,
                 j.provider_code, j.project_id, j.action, j.source_revision, j.attempt_count
          FROM tonggao_delivery_job j
          LEFT JOIN tonggao_event_config c ON c.event_id = j.event_id
          WHERE j.status IN ('pending', 'retry_wait')
            AND j.next_attempt_at <= ?
            AND (j.claim_expires_at IS NULL OR j.claim_expires_at < ?)
            AND (j.action = 'cancel' OR c.delivery_enabled = 1)
            AND (j.action = 'cancel' OR j.population <> 'ticket' OR c.ticket_delivery_enabled = 1)
          ORDER BY j.next_attempt_at ASC, j.created_at ASC
          LIMIT ${limit}
          FOR UPDATE SKIP LOCKED
        `, [input.now, input.now]);
        const jobs = (Array.isArray(rows) ? rows : []).map(jobFromRow).filter(job => job.id);
        if (!jobs.length) return [];
        const ids = jobs.map(job => job.id);
        await connection.query(`
          UPDATE tonggao_delivery_job
          SET status = 'sending', claim_owner = ?, claim_expires_at = DATE_ADD(?, INTERVAL 2 MINUTE),
              started_at = COALESCE(started_at, CURRENT_TIMESTAMP(3))
          WHERE id IN (${placeholders(ids.length)})
        `, [owner, input.now, ...ids]);
        return jobs;
      });
    },

    async completeAttempt(input: TonggaoAttemptCompletion) {
      return withDatabaseTransaction(database, async connection => {
        const safeCode = boundedText(input.safeCode, 64);
        const safeMessage = boundedText(input.safeMessage, 255);
        const requestId = boundedText(input.requestId, 191);
        const durationMs = Math.max(0, Math.min(120_000, Math.trunc(input.durationMs)));
        await connection.query(`
          INSERT INTO tonggao_delivery_attempt
            (job_id, attempt_number, outcome, safe_code, safe_message, request_id, duration_ms)
          VALUES (?, ?, ?, ?, ?, ?, ?)
        `, [input.jobId, input.attemptNumber, input.status, safeCode, safeMessage, requestId, durationMs]);
        await connection.query(`
          UPDATE tonggao_delivery_job
          SET status = ?, attempt_count = ?, next_attempt_at = ?, claim_owner = NULL,
              claim_expires_at = NULL, latest_safe_code = ?, latest_safe_message = ?,
              latest_request_id = ?, completed_at = CASE WHEN ? IN ('succeeded','failed','cancelled')
                THEN CURRENT_TIMESTAMP(3) ELSE NULL END
          WHERE id = ?
        `, [
          input.status, input.attemptNumber, input.retryAt || new Date(), safeCode, safeMessage,
          requestId, input.status, input.jobId,
        ]);
      });
    },

    async listEventJobs(eventId: string): Promise<Array<TonggaoClaimedJob & { status: TonggaoDeliveryStatus; createdAt?: string; updatedAt?: string }>> {
      const [rows] = await database.query(`
        SELECT id, event_id, canonical_key, population, source_id, provider_code, project_id,
               action, source_revision, attempt_count, status, created_at, updated_at
        FROM tonggao_delivery_job
        WHERE event_id = ?
        ORDER BY updated_at DESC, created_at DESC
      `, [boundedText(eventId, 191)]);
      return (Array.isArray(rows) ? rows : []).map((row: any) => ({
        ...jobFromRow(row),
        status: STATUSES.has(row.status) ? row.status : 'failed',
        ...(row.created_at ? { createdAt: new Date(row.created_at).toISOString() } : {}),
        ...(row.updated_at ? { updatedAt: new Date(row.updated_at).toISOString() } : {}),
      }));
    },

    async cancelSuperseded(jobId: string, safeMessage = '任务已由较新的人员状态替代') {
      await database.query(`
        UPDATE tonggao_delivery_job
        SET status = 'cancelled', claim_owner = NULL, claim_expires_at = NULL,
            latest_safe_code = 'SUPERSEDED', latest_safe_message = ?, completed_at = CURRENT_TIMESTAMP(3)
        WHERE id = ? AND status = 'sending'
      `, [boundedText(safeMessage, 255), boundedText(jobId, 36)]);
    },

    async listDeliveries(rawQuery: unknown) {
      const query = normalizeTonggaoDeliveryQuery(rawQuery);
      const conditions: string[] = [];
      const params: unknown[] = [];
      if (query.eventId) { conditions.push('event_id = ?'); params.push(query.eventId); }
      if (query.population) { conditions.push('population = ?'); params.push(query.population); }
      if (query.action) { conditions.push('action = ?'); params.push(query.action); }
      if (query.status) { conditions.push('status = ?'); params.push(query.status); }
      const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
      const [countRows] = await database.query(`SELECT COUNT(*) AS total FROM tonggao_delivery_job ${where}`, params);
      const [rows] = await database.query(`
        SELECT id, event_id, canonical_key, population, source_id, provider_code, project_id,
               action, source_revision, status, attempt_count, latest_safe_code,
               latest_safe_message, latest_request_id, created_at, updated_at, completed_at
        FROM tonggao_delivery_job
        ${where}
        ORDER BY created_at DESC
        LIMIT ? OFFSET ?
      `, [...params, query.pageSize, (query.page - 1) * query.pageSize]);
      return {
        items: Array.isArray(rows) ? rows : [],
        total: Math.max(0, Number(Array.isArray(countRows) ? countRows[0]?.total : 0) || 0),
        page: query.page,
        pageSize: query.pageSize,
      };
    },

    async eventCounters(eventIds: string[]) {
      const ids = [...new Set(eventIds.map(id => boundedText(id, 191)).filter(Boolean))].slice(0, 1000);
      if (!ids.length) return {} as Record<string, Record<string, number>>;
      const [rows] = await database.query(`
        SELECT event_id, status, COUNT(*) AS count
        FROM tonggao_delivery_job
        WHERE event_id IN (${placeholders(ids.length)})
        GROUP BY event_id, status
      `, ids);
      const counters: Record<string, Record<string, number>> = {};
      for (const row of (Array.isArray(rows) ? rows : [])) {
        const eventId = String(row.event_id || '');
        if (!counters[eventId]) counters[eventId] = {};
        counters[eventId][String(row.status || 'unknown')] = Math.max(0, Number(row.count) || 0);
      }
      return counters;
    },

    async retryJobs(ids: string[], _actorId: string) {
      const unique = [...new Set(ids.map(id => boundedText(id, 36)).filter(Boolean))].slice(0, 100);
      if (!unique.length) return 0;
      const [result] = await database.query(`
        UPDATE tonggao_delivery_job
        SET status = 'pending', attempt_count = 0, next_attempt_at = CURRENT_TIMESTAMP(3),
            claim_owner = NULL, claim_expires_at = NULL, latest_safe_code = '',
            latest_safe_message = '', completed_at = NULL
        WHERE id IN (${placeholders(unique.length)}) AND status IN ('failed', 'cancelled')
      `, unique);
      return Math.max(0, Number(result?.affectedRows) || 0);
    },

    async cleanupAttempts(before: Date, limit = 1000) {
      const boundedLimit = Math.max(1, Math.min(5000, Math.trunc(limit)));
      const [result] = await database.query(`
        DELETE FROM tonggao_delivery_attempt
        WHERE created_at < ?
        ORDER BY id ASC
        LIMIT ${boundedLimit}
      `, [before]);
      return Math.max(0, Number(result?.affectedRows) || 0);
    },
  };
}

export type TonggaoStore = ReturnType<typeof createTonggaoStore>;
