import crypto from 'node:crypto';
import {
  classifyTonggaoResult,
  type TonggaoClassifiedResult,
  type TonggaoHttpResult,
} from './tonggaoPolicy.js';
import type { TonggaoManagedSecrets } from './tonggaoManagedSecrets.js';

const TONGGAO_ORIGIN = 'https://data.tonggao.info';
const BADGE_PUSH_PATH = '/api/badge/push';
const FACE_UPDATE_PATH = '/api/badge/face/update';

export function tonggaoSignature(input: {
  appId: string;
  appSecret: string;
  timestamp: string;
  nonce: string;
}) {
  return crypto.createHash('md5')
    .update(`${input.appId}${input.appSecret}${input.timestamp}${input.nonce}`, 'utf8')
    .digest('hex');
}

export type TonggaoProviderResult = TonggaoClassifiedResult;

export interface TonggaoAccessProvider {
  pushBadges(records: Record<string, unknown>[]): Promise<TonggaoProviderResult>;
  updateFace(input: { code: string; face: string }): Promise<TonggaoProviderResult>;
  cancelBadges(records: Record<string, unknown>[]): Promise<TonggaoProviderResult>;
  testConnection(): Promise<TonggaoProviderResult>;
}

type ProviderOptions = {
  credentials: () => TonggaoManagedSecrets | null | Promise<TonggaoManagedSecrets | null>;
  fetchImpl?: typeof fetch;
  now?: () => number;
  nonce?: () => string;
  timeoutMs?: number;
  maxResponseBytes?: number;
};

export function createTonggaoAccessProvider(options: ProviderOptions): TonggaoAccessProvider {
  const fetchImpl = options.fetchImpl || fetch;
  const now = options.now || Date.now;
  const makeNonce = options.nonce || (() => crypto.randomBytes(18).toString('base64url'));
  const timeoutMs = Math.max(100, Math.min(30_000, Math.trunc(options.timeoutMs || 8_000)));
  const maxResponseBytes = Math.max(64, Math.min(1_048_576, Math.trunc(options.maxResponseBytes || 64 * 1024)));

  async function request(path: string, body: unknown, contentType: 'json' | 'form'): Promise<TonggaoProviderResult> {
    const credentials = await options.credentials();
    if (!credentials?.appId || !credentials.appSecret) {
      return {
        ok: false,
        retryable: false,
        safeCode: 'NOT_CONFIGURED',
        safeMessage: '同高凭证尚未配置',
      };
    }
    const timestamp = String(Math.floor(now() / 1000));
    const nonce = makeNonce();
    const headers: Record<string, string> = {
      Accept: 'application/json',
      appid: credentials.appId,
      timestamp,
      nonce,
      sign: tonggaoSignature({
        appId: credentials.appId,
        appSecret: credentials.appSecret,
        timestamp,
        nonce,
      }),
    };
    let requestBody: BodyInit;
    if (contentType === 'json') {
      headers['Content-Type'] = 'application/json';
      requestBody = JSON.stringify(body);
    } else {
      const form = new FormData();
      const values = body as { code: string; face: string };
      form.set('code', values.code);
      if (values.face) form.set('face', values.face);
      requestBody = form;
    }
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const response = await fetchImpl(`${TONGGAO_ORIGIN}${path}`, {
        method: 'POST',
        headers,
        body: requestBody,
        redirect: 'error',
        signal: controller.signal,
      });
      const raw = await response.text();
      if (Buffer.byteLength(raw, 'utf8') > maxResponseBytes) {
        return classifyTonggaoResult({ httpStatus: response.status, body: null, transportError: 'response_too_large' });
      }
      let parsed: unknown;
      try {
        parsed = JSON.parse(raw);
      } catch {
        return classifyTonggaoResult({ httpStatus: response.status, body: null, transportError: 'invalid_response' });
      }
      return classifyTonggaoResult({ httpStatus: response.status, body: parsed });
    } catch (error: any) {
      const transportError: TonggaoHttpResult['transportError'] = error?.name === 'AbortError'
        ? 'timeout'
        : 'connection';
      return classifyTonggaoResult({ httpStatus: 0, body: null, transportError });
    } finally {
      clearTimeout(timer);
    }
  }

  function validateBadgeRecords(records: Record<string, unknown>[]) {
    if (!Array.isArray(records) || records.length < 1 || records.length > 10) {
      throw new Error('Tonggao badge batch must contain 1-10 records');
    }
  }

  return {
    async pushBadges(records) {
      validateBadgeRecords(records);
      return request(BADGE_PUSH_PATH, records, 'json');
    },
    async updateFace(input) {
      const code = typeof input?.code === 'string' ? input.code.trim().slice(0, 80) : '';
      const face = typeof input?.face === 'string' ? input.face.trim().slice(0, 2048) : '';
      if (!code) throw new Error('Tonggao face update requires a provider code');
      return request(FACE_UPDATE_PATH, { code, face }, 'form');
    },
    async cancelBadges(records) {
      validateBadgeRecords(records);
      const cancellations = records.map(record => ({ ...record, Tags: ['Cancel'] }));
      return request(BADGE_PUSH_PATH, cancellations, 'json');
    },
    async testConnection() {
      const credentials = await options.credentials();
      if (!credentials?.appId || !credentials.appSecret) {
        return {
          ok: false,
          retryable: false,
          safeCode: 'NOT_CONFIGURED',
          safeMessage: '同高凭证尚未配置',
        };
      }
      return {
        ok: true,
        retryable: false,
        safeCode: 'LOCAL_READY',
        safeMessage: '凭证已安全保存；未发送人员数据',
      };
    },
  };
}
