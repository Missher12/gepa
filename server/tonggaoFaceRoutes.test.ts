import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import http from 'node:http';
import express from 'express';
import { after, before, describe, it } from 'node:test';
import {
  createTonggaoFaceToken,
  registerTonggaoFaceRoutes,
  tonggaoFaceAssetUrl,
  verifyTonggaoFaceToken,
} from './tonggaoFaceRoutes.js';
import { createImageStorage } from './imageStorage.js';

const secret = 'fixture-face-token-secret'.padEnd(48, 'x');

describe('Tonggao face asset route', () => {
  it('binds a token to one job, image, audience, and expiry', () => {
    const token = createTonggaoFaceToken({
      jobId: 'job-1', image: 'ticket-1-0123456789abcdef.webp', expiresAt: 100_000,
    }, secret);
    assert.deepEqual(verifyTonggaoFaceToken(token, {
      jobId: 'job-1', image: 'ticket-1-0123456789abcdef.webp', now: 99_999,
    }, secret), {
      jobId: 'job-1', image: 'ticket-1-0123456789abcdef.webp', expiresAt: 100_000,
    });
    assert.equal(verifyTonggaoFaceToken(token, {
      jobId: 'job-2', image: 'ticket-1-0123456789abcdef.webp', now: 99_999,
    }, secret), null);
    assert.equal(verifyTonggaoFaceToken(token, {
      jobId: 'job-1', image: 'ticket-1-0123456789abcdef.webp', now: 100_000,
    }, secret), null);
    assert.equal(verifyTonggaoFaceToken(`${token}x`, {
      jobId: 'job-1', image: 'ticket-1-0123456789abcdef.webp', now: 99_999,
    }, secret), null);
  });

  it('creates a fixed-origin URL only for protected photo references', () => {
    const url = tonggaoFaceAssetUrl({
      publicOrigin: 'https://ffacg.missher.cn',
      jobId: 'job-1',
      photoReference: 'protected-ticket-photo:ticket-1-0123456789abcdef.webp',
      now: 10_000,
      ttlMs: 300_000,
      secret,
    });
    assert.match(url || '', /^https:\/\/ffacg\.missher\.cn\/api\/provider-assets\/tonggao\/job-1\/ticket-1-0123456789abcdef\.webp\?token=/);
    assert.equal(tonggaoFaceAssetUrl({
      publicOrigin: 'https://evil.example', jobId: 'job-1', photoReference: '../private', now: 1, ttlMs: 1, secret,
    }), null);
  });

  describe('HTTP behavior', () => {
    let directory = '';
    let base = '';
    let server: http.Server;
    const filename = 'ticket-1-0123456789abcdef.webp';

    before(async () => {
      directory = await mkdtemp(path.join(tmpdir(), 'tonggao-face-'));
      await writeFile(path.join(directory, filename), Buffer.from([0x52, 0x49, 0x46, 0x46]));
      const app = express();
      registerTonggaoFaceRoutes(app, {
        ticketPhotoStorage: createImageStorage(directory),
        tokenSecret: secret,
        now: () => 10_000,
      });
      server = app.listen(0, '127.0.0.1');
      await new Promise<void>(resolve => server.once('listening', resolve));
      const address = server.address();
      if (!address || typeof address === 'string') throw new Error('test server unavailable');
      base = `http://127.0.0.1:${address.port}`;
    });

    after(async () => {
      await new Promise<void>(resolve => server.close(() => resolve()));
      await rm(directory, { recursive: true, force: true });
    });

    it('serves only the exact signed image with private no-store headers', async () => {
      const token = createTonggaoFaceToken({ jobId: 'job-1', image: filename, expiresAt: 20_000 }, secret);
      const response = await fetch(`${base}/api/provider-assets/tonggao/job-1/${filename}?token=${encodeURIComponent(token)}`);
      assert.equal(response.status, 200);
      assert.equal(response.headers.get('cache-control'), 'private, no-store');
      assert.equal(response.headers.get('x-content-type-options'), 'nosniff');
      assert.equal(response.headers.get('content-type'), 'image/webp');

      assert.equal((await fetch(`${base}/api/provider-assets/tonggao/job-2/${filename}?token=${encodeURIComponent(token)}`)).status, 404);
      assert.equal((await fetch(`${base}/api/provider-assets/tonggao/job-1/${filename}`)).status, 404);
      assert.equal((await fetch(`${base}/api/provider-assets/tonggao/job-1/not-valid.svg?token=${encodeURIComponent(token)}`)).status, 404);
    });

    it('supports HEAD without returning the image body', async () => {
      const token = createTonggaoFaceToken({ jobId: 'job-1', image: filename, expiresAt: 20_000 }, secret);
      const response = await fetch(`${base}/api/provider-assets/tonggao/job-1/${filename}?token=${encodeURIComponent(token)}`, { method: 'HEAD' });
      assert.equal(response.status, 200);
      assert.equal((await response.arrayBuffer()).byteLength, 0);
    });
  });
});
