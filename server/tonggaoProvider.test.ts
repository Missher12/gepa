import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { describe, it } from 'node:test';
import { createTonggaoAccessProvider, tonggaoSignature } from './tonggaoProvider.js';

function jsonResponse(status: number, value: unknown) {
  return {
    status,
    async text() { return JSON.stringify(value); },
  } as Response;
}

describe('Tonggao provider adapter', () => {
  it('uses the vendor signature field order exactly', () => {
    assert.equal(
      tonggaoSignature({ appId: 'fixture-app', appSecret: 'fixture-secret', timestamp: '1', nonce: 'n' }),
      crypto.createHash('md5').update('fixture-appfixture-secret1n').digest('hex'),
    );
  });

  it('posts no more than ten badges to the fixed HTTPS endpoint without redirects', async () => {
    const requests: Array<{ url: string; init: RequestInit }> = [];
    const provider = createTonggaoAccessProvider({
      credentials: () => ({ appId: 'fixture-app', appSecret: 'fixture-secret' }),
      now: () => 1_700_000_000_000,
      nonce: () => 'fixture-nonce',
      fetchImpl: async (url, init) => {
        requests.push({ url: String(url), init: init || {} });
        return jsonResponse(200, { succ: true, code: 0, requestid: 'request-1', data: '成功' });
      },
    });
    const records = [{ Code: 'V1one', ProjectId: 'A001', Name: '张三' }];
    assert.deepEqual(await provider.pushBadges(records), {
      ok: true,
      retryable: false,
      safeCode: 'OK',
      safeMessage: '成功',
      requestId: 'request-1',
    });
    assert.equal(requests[0].url, 'https://data.tonggao.info/api/badge/push');
    assert.equal(requests[0].init.method, 'POST');
    assert.equal(requests[0].init.redirect, 'error');
    assert.equal((requests[0].init.headers as Record<string, string>).appid, 'fixture-app');
    assert.equal((requests[0].init.headers as Record<string, string>).timestamp, '1700000000');
    assert.equal((requests[0].init.headers as Record<string, string>).nonce, 'fixture-nonce');
    assert.equal(JSON.parse(String(requests[0].init.body)).length, 1);

    await assert.rejects(() => provider.pushBadges(Array.from({ length: 11 }, (_, i) => ({ Code: `V1${i}` }))));
    assert.equal(requests.length, 1);
  });

  it('classifies HTTP 200 business failures and never returns raw provider text', async () => {
    const provider = createTonggaoAccessProvider({
      credentials: () => ({ appId: 'fixture-app', appSecret: 'fixture-secret' }),
      fetchImpl: async () => jsonResponse(200, {
        succ: false,
        code: 12,
        msg: 'raw private provider detail',
        requestid: 'request-2',
      }),
    });
    const result = await provider.pushBadges([{ Code: 'V1one' }]);
    assert.equal(result.ok, false);
    assert.equal(result.retryable, false);
    assert.equal(JSON.stringify(result).includes('raw private'), false);
    assert.equal(result.requestId, 'request-2');
  });

  it('marks timeout and oversized responses retryable without leaking secrets', async () => {
    const timeoutProvider = createTonggaoAccessProvider({
      credentials: () => ({ appId: 'fixture-app', appSecret: 'fixture-secret' }),
      timeoutMs: 5,
      fetchImpl: async (_url, init) => new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => reject(Object.assign(new Error('fixture-secret'), { name: 'AbortError' })));
      }),
    });
    const timeout = await timeoutProvider.pushBadges([{ Code: 'V1one' }]);
    assert.equal(timeout.retryable, true);
    assert.equal(JSON.stringify(timeout).includes('fixture-secret'), false);

    const oversizedProvider = createTonggaoAccessProvider({
      credentials: () => ({ appId: 'fixture-app', appSecret: 'fixture-secret' }),
      maxResponseBytes: 64,
      fetchImpl: async () => ({ status: 200, async text() { return 'x'.repeat(65); } }) as Response,
    });
    assert.equal((await oversizedProvider.pushBadges([{ Code: 'V1one' }])).safeCode, 'RESPONSE_TOO_LARGE');
  });

  it('creates cancellation markers and keeps connection tests network-free', async () => {
    let calls = 0;
    const provider = createTonggaoAccessProvider({
      credentials: () => ({ appId: 'fixture-app', appSecret: 'fixture-secret' }),
      fetchImpl: async (_url, init) => {
        calls += 1;
        const body = JSON.parse(String(init?.body));
        assert.deepEqual(body[0].Tags, ['Cancel']);
        return jsonResponse(200, { succ: true, code: 0, data: '成功' });
      },
    });
    await provider.cancelBadges([{ Code: 'V1one', ProjectId: 'A001' }]);
    assert.equal(calls, 1);
    assert.deepEqual(await provider.testConnection(), {
      ok: true,
      retryable: false,
      safeCode: 'LOCAL_READY',
      safeMessage: '凭证已安全保存；未发送人员数据',
    });
    assert.equal(calls, 1);
  });
});
