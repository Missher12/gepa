import type express from 'express';
import { applyAuthenticatedResponsePrivacy } from './authenticatedResponsePolicy.js';
import { projectTonggaoPeople } from './tonggaoPolicy.js';
import { normalizeTonggaoSecretUpdate, type TonggaoManagedSecrets } from './tonggaoManagedSecrets.js';
import { normalizeTonggaoEventConfigInput, type TonggaoEventConfig, type TonggaoStore } from './tonggaoStore.js';
import type { TonggaoService } from './tonggaoService.js';
import type { TonggaoAccessProvider } from './tonggaoProvider.js';

type SecretStore = {
  load(): Promise<TonggaoManagedSecrets | null>;
  save(values: TonggaoManagedSecrets): Promise<void>;
  clear(): Promise<void>;
};

type RouteDependencies = {
  requireAuth: express.RequestHandler;
  rateLimitWrite: express.RequestHandler;
  readState(): Promise<any>;
  secretStore: SecretStore;
  store: Pick<TonggaoStore,
    | 'listEventConfigs'
    | 'getEventConfig'
    | 'saveEventConfig'
    | 'eventCounters'
    | 'listDeliveries'
  >;
  service: Pick<TonggaoService, 'reconcileEvent' | 'retry'>;
  provider: Pick<TonggaoAccessProvider, 'testConnection'>;
  addAudit(action: string, detail: string, user?: string): void;
};

function requireSuperAdministrator(
  request: express.Request,
  response: express.Response,
  next: express.NextFunction,
) {
  if ((request as any).user?.role !== 'super_admin') {
    response.status(403).json({ error: 'Forbidden: super administrator required' });
    return;
  }
  applyAuthenticatedResponsePrivacy(response);
  next();
}

function actor(request: express.Request) {
  const user = (request as any).user || {};
  return {
    id: String(user.userId || '').slice(0, 191),
    label: String(user.username || user.userId || '超级管理员').slice(0, 100),
  };
}

function eventById(state: any, eventId: string) {
  return (Array.isArray(state?.events) ? state.events : [])
    .find((event: any) => String(event?.id || '') === eventId);
}

function maskedName(value: unknown) {
  const name = typeof value === 'string' ? value.trim() : '';
  if (!name) return '已删除或不可见人员';
  if (name.length === 1) return `${name}*`;
  return `${name.slice(0, 1)}${'*'.repeat(Math.min(3, name.length - 1))}`;
}

function subjectForJob(state: any, row: any) {
  const sourceId = String(row.source_id || '');
  if (row.population === 'ticket') {
    return (Array.isArray(state?.tickets) ? state.tickets : []).find((item: any) => String(item?.id || '') === sourceId);
  }
  if (String(row.canonical_key || '').startsWith('exhibitor:')) {
    const event = eventById(state, String(row.event_id || ''));
    return (Array.isArray(event?.exhibitors) ? event.exhibitors : [])
      .find((item: any) => String(item?.id || '') === sourceId);
  }
  return (Array.isArray(state?.signees) ? state.signees : [])
    .find((item: any) => String(item?.id || '') === sourceId);
}

function safeJobIds(value: unknown): string[] | null {
  if (!Array.isArray(value) || value.length < 1 || value.length > 100) return null;
  const ids = [...new Set(value.filter((item): item is string => (
    typeof item === 'string' && /^[A-Za-z0-9_-]{1,64}$/.test(item)
  )))];
  return ids.length === value.length ? ids : null;
}

export function registerTonggaoRoutes(app: express.Express, deps: RouteDependencies) {
  const readChain = [deps.requireAuth, requireSuperAdministrator];
  const writeChain = [deps.requireAuth, requireSuperAdministrator, deps.rateLimitWrite];

  async function configurationStatus() {
    const secrets = await deps.secretStore.load();
    return {
      provider: 'tonggao' as const,
      configured: Boolean(secrets?.appId && secrets.appSecret),
      credentialsConfigured: Boolean(secrets?.appId && secrets.appSecret),
      credentialsManaged: Boolean(secrets?.appId && secrets.appSecret),
    };
  }

  app.get('/api/tonggao/configuration', ...readChain, async (_request, response, next) => {
    try {
      response.json(await configurationStatus());
    } catch (error) {
      next(error);
    }
  });

  app.put('/api/tonggao/configuration', ...writeChain, async (request, response, next) => {
    try {
      const normalized = normalizeTonggaoSecretUpdate(request.body);
      if (normalized.ok === false) {
        response.status(400).json({ error: normalized.error });
        return;
      }
      await deps.secretStore.save({ appId: normalized.appId, appSecret: normalized.appSecret });
      const currentActor = actor(request);
      deps.addAudit('保存同高门禁凭证', '同高门禁凭证已在服务器加密保存', currentActor.label);
      response.json(await configurationStatus());
    } catch (_error) {
      response.status(503).json({ error: '同高门禁凭证保存失败，请稍后重试' });
    }
  });

  app.delete('/api/tonggao/configuration', ...writeChain, async (request, response) => {
    try {
      await deps.secretStore.clear();
      deps.addAudit('清除同高门禁凭证', '同高门禁凭证已从服务器安全存储中清除', actor(request).label);
      response.json(await configurationStatus());
    } catch {
      response.status(503).json({ error: '同高门禁凭证清除失败，请稍后重试' });
    }
  });

  app.post('/api/tonggao/configuration/test', ...writeChain, async (request, response, next) => {
    try {
      const result = await deps.provider.testConnection();
      deps.addAudit('检查同高门禁配置', result.ok ? '本地凭证检查通过，未发送人员数据' : result.safeCode, actor(request).label);
      response.status(result.ok ? 200 : 503).json(result);
    } catch (error) {
      next(error);
    }
  });

  app.get('/api/tonggao/events', ...readChain, async (_request, response, next) => {
    try {
      const state = await deps.readState();
      const events = Array.isArray(state?.events) ? state.events : [];
      const eventIds = events.map((event: any) => String(event?.id || '')).filter(Boolean);
      const [configs, counters] = await Promise.all([
        deps.store.listEventConfigs(eventIds),
        deps.store.eventCounters(eventIds),
      ]);
      const configMap = new Map(configs.map(config => [config.eventId, config]));
      response.json({
        events: events.map((event: any) => {
          const eventId = String(event?.id || '');
          const config = configMap.get(eventId) || {
            eventId,
            projectId: '',
            deliveryEnabled: false,
            ticketDeliveryEnabled: false,
            permissionCodes: [],
            revision: 0,
          } satisfies TonggaoEventConfig;
          const eligible = projectTonggaoPeople(state, {
            eventId,
            projectId: config.projectId || 'unconfigured',
            permissionCodes: config.permissionCodes,
            ticketDeliveryEnabled: config.ticketDeliveryEnabled,
            codeHmacKey: 'count-only-key-not-used-outside-response',
          }).length;
          return {
            id: eventId,
            title: String(event?.title || '未命名活动').slice(0, 120),
            date: String(event?.date || '').slice(0, 10),
            dateEnd: String(event?.dateEnd || '').slice(0, 10),
            projectId: config.projectId,
            deliveryEnabled: config.deliveryEnabled,
            ticketDeliveryEnabled: config.ticketDeliveryEnabled,
            permissionCodes: config.permissionCodes,
            eligible,
            counters: counters[eventId] || {},
            updatedAt: config.updatedAt,
          };
        }),
      });
    } catch (error) {
      next(error);
    }
  });

  app.put('/api/tonggao/events/:eventId', ...writeChain, async (request, response, next) => {
    try {
      const eventId = String(request.params.eventId || '');
      const state = await deps.readState();
      const event = eventById(state, eventId);
      if (!event) {
        response.status(404).json({ error: '活动不存在' });
        return;
      }
      const normalized = normalizeTonggaoEventConfigInput(request.body);
      if (normalized.ok === false) {
        response.status(400).json({ error: normalized.error });
        return;
      }
      if (normalized.deliveryEnabled && !(await configurationStatus()).configured) {
        response.status(503).json({ error: '请先配置同高 AppId 与 AppSecret' });
        return;
      }
      const previous = await deps.store.getEventConfig(eventId);
      const changed = !previous
        || previous.projectId !== normalized.projectId
        || previous.deliveryEnabled !== normalized.deliveryEnabled
        || previous.ticketDeliveryEnabled !== normalized.ticketDeliveryEnabled
        || JSON.stringify(previous.permissionCodes) !== JSON.stringify(normalized.permissionCodes);
      const currentActor = actor(request);
      const saved = changed
        ? await deps.store.saveEventConfig({
            eventId,
            projectId: normalized.projectId,
            deliveryEnabled: normalized.deliveryEnabled,
            ticketDeliveryEnabled: normalized.ticketDeliveryEnabled,
            permissionCodes: normalized.permissionCodes,
            actorId: currentActor.id,
            requestReconcile: true,
          })
        : previous;
      if (changed) {
        deps.addAudit(
          normalized.deliveryEnabled ? '开启活动门禁推送' : '保存活动门禁设置',
          `${String(event.title || '未命名活动').slice(0, 120)}（${eventId}），赠票${normalized.ticketDeliveryEnabled ? '开启' : '关闭'}`,
          currentActor.label,
        );
      }
      response.json({ event: saved });
    } catch (error) {
      next(error);
    }
  });

  app.post('/api/tonggao/events/:eventId/reconcile', ...writeChain, async (request, response, next) => {
    try {
      const eventId = String(request.params.eventId || '');
      if (!eventById(await deps.readState(), eventId)) {
        response.status(404).json({ error: '活动不存在' });
        return;
      }
      const result = await deps.service.reconcileEvent(eventId, {
        populations: Array.isArray(request.body?.populations)
          ? request.body.populations.filter((item: unknown) => item === 'event_person' || item === 'ticket').slice(0, 2)
          : undefined,
        canonicalKeys: Array.isArray(request.body?.canonicalKeys)
          ? request.body.canonicalKeys.filter((item: unknown): item is string => typeof item === 'string').slice(0, 100)
          : undefined,
        includeFailed: request.body?.includeFailed === true,
      });
      deps.addAudit('手动补推同高门禁', `${eventId}：新增 ${result.enqueued} 项`, actor(request).label);
      response.json({ ok: true, ...result });
    } catch (error) {
      next(error);
    }
  });

  app.get('/api/tonggao/deliveries', ...readChain, async (request, response, next) => {
    try {
      const [page, state] = await Promise.all([
        deps.store.listDeliveries(request.query),
        deps.readState(),
      ]);
      response.json({
        ...page,
        items: page.items.map((row: any) => {
          const subject = subjectForJob(state, row);
          return {
            id: String(row.id || ''),
            eventId: String(row.event_id || ''),
            population: row.population === 'ticket' ? 'ticket' : 'event_person',
            action: String(row.action || ''),
            status: String(row.status || ''),
            attemptCount: Math.max(0, Number(row.attempt_count) || 0),
            subjectLabel: maskedName(subject?.contactName || subject?.name),
            userCode: String(subject?.badgeNumber || subject?.ticketNumber || '').slice(0, 80),
            safeCode: String(row.latest_safe_code || '').slice(0, 64),
            safeMessage: String(row.latest_safe_message || '').slice(0, 255),
            requestId: String(row.latest_request_id || '').slice(0, 191),
            createdAt: row.created_at ? new Date(row.created_at).toISOString() : undefined,
            updatedAt: row.updated_at ? new Date(row.updated_at).toISOString() : undefined,
            completedAt: row.completed_at ? new Date(row.completed_at).toISOString() : undefined,
          };
        }),
      });
    } catch (error) {
      next(error);
    }
  });

  app.post('/api/tonggao/deliveries/retry', ...writeChain, async (request, response) => {
    const ids = safeJobIds(request.body?.ids);
    if (!ids) {
      response.status(400).json({ error: '重试任务数量必须为 1–100' });
      return;
    }
    const currentActor = actor(request);
    const retried = await deps.service.retry(ids, currentActor.id);
    deps.addAudit('重试同高门禁任务', `重新排队 ${retried} 项`, currentActor.label);
    response.json({ ok: true, retried });
  });

  app.post('/api/tonggao/deliveries/supplement', ...writeChain, async (request, response, next) => {
    try {
      const eventId = typeof request.body?.eventId === 'string' ? request.body.eventId.slice(0, 191) : '';
      if (!eventId || !eventById(await deps.readState(), eventId)) {
        response.status(404).json({ error: '活动不存在' });
        return;
      }
      const populations = Array.isArray(request.body?.populations)
        ? request.body.populations.filter((item: unknown) => item === 'event_person' || item === 'ticket').slice(0, 2)
        : undefined;
      const result = await deps.service.reconcileEvent(eventId, { populations, includeFailed: false });
      deps.addAudit('手动补推同高门禁', `${eventId}：新增 ${result.enqueued} 项`, actor(request).label);
      response.json({ ok: true, ...result });
    } catch (error) {
      next(error);
    }
  });
}
