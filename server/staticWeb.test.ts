import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import http from 'node:http';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, it } from 'node:test';
import express from 'express';
import { createWebServer } from './staticWeb.js';

async function get(app: express.Express, requestPath: string) {
  const server = app.listen(0);
  await new Promise<void>((resolve) => server.once('listening', resolve));
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('No test server address');
  try {
    return await new Promise<{ status: number; headers: http.IncomingHttpHeaders }>((resolve, reject) => {
      http.get({ hostname: '127.0.0.1', port: address.port, path: requestPath }, (res) => {
        res.resume();
        res.on('end', () => resolve({ status: res.statusCode || 0, headers: res.headers }));
      }).on('error', reject);
    });
  } finally {
    await new Promise<void>((resolve, reject) => server.close((err) => err ? reject(err) : resolve()));
  }
}

describe('static web routes', () => {
  it('routes the browser favicon fallback to the configured image endpoint instead of SPA HTML', async () => {
    const distDir = await mkdtemp(path.join(tmpdir(), 'verify-static-web-'));
    try {
      await writeFile(path.join(distDir, 'index.html'), '<!doctype html><title>Verify</title>');
      const api = express();
      const web = createWebServer(api, { distDir });
      const res = await get(web, '/favicon.ico');
      assert.equal(res.status, 302);
      assert.equal(res.headers.location, '/api/images/settings/systemFavicon');
    } finally {
      await rm(distDir, { recursive: true, force: true });
    }
  });

  it('does not fall back to the SPA shell for the bare API root', async () => {
    const distDir = await mkdtemp(path.join(tmpdir(), 'verify-static-web-'));
    try {
      await writeFile(path.join(distDir, 'index.html'), '<!doctype html><title>Verify</title>');
      const api = express();
      const web = createWebServer(api, { distDir });
      const res = await get(web, '/api');
      assert.equal(res.status, 404);
    } finally {
      await rm(distDir, { recursive: true, force: true });
    }
  });
});
