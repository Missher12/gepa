import assert from 'node:assert/strict';
import { mkdir, writeFile, mkdtemp, rm } from 'node:fs/promises';
import http from 'node:http';
import { tmpdir } from 'node:os';
import path from 'node:path';
import express from 'express';
import { afterEach, describe, it } from 'node:test';
import { createImageStorage } from './imageStorage.js';
import { protectedTicketPhotoReference } from './imageReferencePolicy.js';
import { registerImageRoutes } from './imageRoutes.js';

const pngData = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/ScL9WQAAAABJRU5ErkJggg==';
const pngBody = Buffer.from(pngData.split(',')[1], 'base64');

async function get(app: express.Express, requestPath: string) {
  const server = app.listen(0);
  await new Promise<void>((resolve) => server.once('listening', resolve));
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('No test server address');
  try {
    return await new Promise<{ status: number; headers: http.IncomingHttpHeaders; body: Buffer }>((resolve, reject) => {
      http.get({ hostname: '127.0.0.1', port: address.port, path: requestPath }, (res) => {
        const chunks: Buffer[] = [];
        res.on('data', (chunk) => chunks.push(Buffer.from(chunk)));
        res.on('end', () => resolve({ status: res.statusCode || 0, headers: res.headers, body: Buffer.concat(chunks) }));
      }).on('error', reject);
    });
  } finally {
    await new Promise<void>((resolve, reject) => server.close((err) => err ? reject(err) : resolve()));
  }
}

async function getWithHeaders(app: express.Express, requestPath: string, headers: Record<string, string>) {
  const server = app.listen(0);
  await new Promise<void>((resolve) => server.once('listening', resolve));
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('No test server address');
  try {
    return await new Promise<{ status: number; headers: http.IncomingHttpHeaders; body: Buffer }>((resolve, reject) => {
      http.get({ hostname: '127.0.0.1', port: address.port, path: requestPath, headers }, (res) => {
        const chunks: Buffer[] = [];
        res.on('data', (chunk) => chunks.push(Buffer.from(chunk)));
        res.on('end', () => resolve({ status: res.statusCode || 0, headers: res.headers, body: Buffer.concat(chunks) }));
      }).on('error', reject);
    });
  } finally {
    await new Promise<void>((resolve, reject) => server.close((err) => err ? reject(err) : resolve()));
  }
}

async function post(app: express.Express, requestPath: string, body: unknown) {
  const server = app.listen(0);
  await new Promise<void>((resolve) => server.once('listening', resolve));
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('No test server address');
  try {
    return await new Promise<{ status: number; headers: http.IncomingHttpHeaders; body: Buffer }>((resolve, reject) => {
      const payload = JSON.stringify(body);
      const req = http.request({
        hostname: '127.0.0.1', port: address.port, path: requestPath, method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(payload) },
      }, (res) => {
        const chunks: Buffer[] = [];
        res.on('data', (chunk) => chunks.push(Buffer.from(chunk)));
        res.on('end', () => resolve({ status: res.statusCode || 0, headers: res.headers, body: Buffer.concat(chunks) }));
      });
      req.on('error', reject);
      req.end(payload);
    });
  } finally {
    await new Promise<void>((resolve, reject) => server.close((err) => err ? reject(err) : resolve()));
  }
}

describe('image routes', () => {
  let cleanupDirs: string[] = [];

  afterEach(async () => {
    await Promise.all(cleanupDirs.map((dir) => rm(dir, { recursive: true, force: true })));
    cleanupDirs = [];
  });

  it('caches content-addressed stored image files immutably', async () => {
    const dir = await mkdtemp(path.join(tmpdir(), 'verify-image-routes-'));
    cleanupDirs.push(dir);
    await writeFile(path.join(dir, 'logo-0123456789abcdef.png'), 'hello');

    const app = express();
    registerImageRoutes(app, {
      imageStorage: createImageStorage(dir),
      readState: async () => ({}),
    });

    const res = await get(app, '/api/images/logo-0123456789abcdef.png');
    assert.equal(res.status, 200);
    assert.equal(res.headers['content-type'], 'image/png');
    assert.equal(res.headers['cache-control'], 'public, max-age=31536000, immutable');
    assert.equal(res.body.toString('utf8'), 'hello');
  });

  it('revalidates legacy stored image filenames so replacements are not hidden by cache', async () => {
    const dir = await mkdtemp(path.join(tmpdir(), 'verify-image-routes-'));
    cleanupDirs.push(dir);
    await writeFile(path.join(dir, 'systemLogo.png'), 'hello');

    const app = express();
    registerImageRoutes(app, {
      imageStorage: createImageStorage(dir),
      readState: async () => ({}),
    });

    const res = await get(app, '/api/images/systemLogo.png');
    assert.equal(res.status, 200);
    assert.equal(res.headers['cache-control'], 'no-cache, must-revalidate');
  });

  it('does not expose protected ticket storage through the generic image route', async () => {
    const dir = await mkdtemp(path.join(tmpdir(), 'verify-image-routes-'));
    cleanupDirs.push(dir);
    const ticketDir = path.join(dir, 'tickets');
    await mkdir(ticketDir, { recursive: true });
    await writeFile(path.join(ticketDir, 'ticket-0123456789abcdef.png'), 'private');

    const app = express();
    registerImageRoutes(app, {
      imageStorage: createImageStorage(dir),
      ticketPhotoStorage: createImageStorage(ticketDir),
      readState: async () => ({}),
    });

    const res = await get(app, '/api/images/ticket-0123456789abcdef.png');
    assert.equal(res.status, 404);
  });

  it('serves settings data images and rejects unknown setting keys', async () => {
    const app = express();
    registerImageRoutes(app, {
      imageStorage: createImageStorage('/tmp/unused'),
      readState: async () => ({ settings: { loginBackground: pngData } }),
    });

    const ok = await get(app, '/api/images/settings/loginBackground');
    assert.equal(ok.status, 200);
    assert.equal(ok.headers['content-type'], 'image/png');
    assert.equal(ok.headers['cache-control'], 'private, max-age=60');
    assert.deepEqual(ok.body, pngBody);

    const missing = await get(app, '/api/images/settings/adminPassword');
    assert.equal(missing.status, 404);
  });

  it('rejects unsafe settings data image formats', async () => {
    const app = express();
    registerImageRoutes(app, {
      imageStorage: createImageStorage('/tmp/unused'),
      readState: async () => ({ settings: { loginBackground: 'data:image/svg+xml;base64,PHN2Zy8+' } }),
    });

    const res = await get(app, '/api/images/settings/loginBackground');
    assert.equal(res.status, 400);
  });

  it('redirects settings image URLs', async () => {
    const app = express();
    registerImageRoutes(app, {
      imageStorage: createImageStorage('/tmp/unused'),
      readState: async () => ({ settings: { portalLogo: 'https://example.com/logo.png' } }),
    });

    const res = await get(app, '/api/images/settings/portalLogo');
    assert.equal(res.status, 302);
    assert.equal(res.headers['cache-control'], 'no-cache');
    assert.equal(res.headers.location, 'https://example.com/logo.png');
  });

  it('rejects unsafe settings image redirects', async () => {
    const app = express();
    registerImageRoutes(app, {
      imageStorage: createImageStorage('/tmp/unused'),
      readState: async () => ({ settings: { portalLogo: 'javascript:alert(1)' } }),
    });

    const js = await get(app, '/api/images/settings/portalLogo');
    assert.equal(js.status, 400);

    const protocolRelative = express();
    registerImageRoutes(protocolRelative, {
      imageStorage: createImageStorage('/tmp/unused'),
      readState: async () => ({ settings: { portalLogo: '//evil.example/logo.png' } }),
    });
    const protocolRelativeRes = await get(protocolRelative, '/api/images/settings/portalLogo');
    assert.equal(protocolRelativeRes.status, 400);

    const insecure = express();
    registerImageRoutes(insecure, {
      imageStorage: createImageStorage('/tmp/unused'),
      readState: async () => ({ settings: { portalLogo: 'http://example.com/logo.png' } }),
    });
    const insecureRes = await get(insecure, '/api/images/settings/portalLogo');
    assert.equal(insecureRes.status, 400);
  });

  it('rejects app page paths as settings image redirects', async () => {
    const app = express();
    registerImageRoutes(app, {
      imageStorage: createImageStorage('/tmp/unused'),
      readState: async () => ({ settings: { portalLogo: '/login' } }),
    });

    const res = await get(app, '/api/images/settings/portalLogo');
    assert.equal(res.status, 400);
  });

  it('rejects nested and encoded local settings image redirects', async () => {
    for (const value of ['/api/images/../../login', '/api/images/%2e%2e/%2e%2e/login', '/api/images/settings/loginBackground']) {
      const app = express();
      registerImageRoutes(app, {
        imageStorage: createImageStorage('/tmp/unused'),
        readState: async () => ({ settings: { portalLogo: value } }),
      });

      const res = await get(app, '/api/images/settings/portalLogo');
      assert.equal(res.status, 400);
    }
  });

  it('forwards settings image load errors to error middleware', async () => {
    const app = express();
    registerImageRoutes(app, {
      imageStorage: createImageStorage('/tmp/unused'),
      readState: async () => { throw new Error('state failed'); },
    });
    app.use((_err: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
      res.status(500).json({ error: 'handled' });
    });

    const res = await get(app, '/api/images/settings/portalLogo');
    assert.equal(res.status, 500);
  });

  it('serves ticket data photos and returns 204 when no photo exists', async () => {
    const app = express();
    app.use(express.json());
    registerImageRoutes(app, {
      imageStorage: createImageStorage('/tmp/unused'),
      readState: async () => ({ tickets: [{ id: 't1', eventId: 'e1', accessVersion: 1, idNumber: 'ID123', verifyCode: 'vc', photo: pngData }] }),
      verifyGuestTicketAccess: (token) => token === 'session-token'
        ? { ticketId: 't1', eventId: 'e1', expiresAt: Date.now() + 60_000, accessVersion: 1 }
        : null,
    });

    const denied = await get(app, '/api/images/tickets/t1/photo');
    assert.equal(denied.status, 403);

    const getWithProof = await get(app, '/api/images/tickets/t1/photo?idNumber=ID123&vc=vc');
    assert.equal(getWithProof.status, 403);

    const fixedProofDenied = await post(app, '/api/images/tickets/t1/photo', { idNumber: 'ID123', verifyCode: 'vc' });
    assert.equal(fixedProofDenied.status, 403);

    const ok = await post(app, '/api/images/tickets/t1/photo', { ticketAccessToken: 'session-token' });
    assert.equal(ok.status, 200);
    assert.equal(ok.headers['content-type'], 'image/png');
    assert.deepEqual(ok.body, pngBody);
    assert.equal(ok.headers['cache-control'], 'private, no-store');

    const empty = await get(app, '/api/images/tickets/t2/photo');
    assert.equal(empty.status, 204);
  });

  it('serves authorized protected ticket-photo files with no-store caching', async () => {
    const dir = await mkdtemp(path.join(tmpdir(), 'verify-ticket-photo-routes-'));
    cleanupDirs.push(dir);
    const ticketStorage = createImageStorage(dir);
    const filename = await ticketStorage.saveFile('ticket', pngData);
    const app = express();
    app.use(express.json());
    registerImageRoutes(app, {
      imageStorage: createImageStorage(path.join(dir, 'public')),
      ticketPhotoStorage: ticketStorage,
      readState: async () => ({ tickets: [{ id: 't1', eventId: 'e1', accessVersion: 1, photo: protectedTicketPhotoReference(filename) }] }),
      verifyGuestTicketAccess: (token) => token === 'session-token'
        ? { ticketId: 't1', eventId: 'e1', expiresAt: Date.now() + 60_000, accessVersion: 1 }
        : null,
    });

    const denied = await get(app, '/api/images/tickets/t1/photo');
    assert.equal(denied.status, 403);

    const ok = await post(app, '/api/images/tickets/t1/photo', { ticketAccessToken: 'session-token' });
    assert.equal(ok.status, 200);
    assert.equal(ok.headers['content-type'], 'image/png');
    assert.equal(ok.headers['cache-control'], 'private, no-store');
    assert.deepEqual(ok.body, pngBody);
  });

  it('rejects unsafe ticket photo redirects', async () => {
    const app = express();
    app.use(express.json());
    registerImageRoutes(app, {
      imageStorage: createImageStorage('/tmp/unused'),
      readState: async () => ({ tickets: [{ id: 't1', eventId: 'e1', accessVersion: 1, photo: 'javascript:alert(1)' }] }),
      verifyGuestTicketAccess: () => ({ ticketId: 't1', eventId: 'e1', expiresAt: Date.now() + 60_000, accessVersion: 1 }),
    });

    const res = await post(app, '/api/images/tickets/t1/photo', { ticketAccessToken: 'session-token' });
    assert.equal(res.status, 400);
  });

  it('rejects unsafe ticket photo data image formats', async () => {
    const app = express();
    app.use(express.json());
    registerImageRoutes(app, {
      imageStorage: createImageStorage('/tmp/unused'),
      readState: async () => ({ tickets: [{ id: 't1', eventId: 'e1', accessVersion: 1, photo: 'data:image/svg+xml;base64,PHN2Zy8+' }] }),
      verifyGuestTicketAccess: () => ({ ticketId: 't1', eventId: 'e1', expiresAt: Date.now() + 60_000, accessVersion: 1 }),
    });

    const res = await post(app, '/api/images/tickets/t1/photo', { ticketAccessToken: 'session-token' });
    assert.equal(res.status, 400);
  });

  it('allows ticket photo reads for authenticated ticket administrators', async () => {
    const app = express();
    registerImageRoutes(app, {
      imageStorage: createImageStorage('/tmp/unused'),
      readState: async () => ({ tickets: [{ id: 't1', photo: pngData }] }),
      verifyToken: (token) => token === 'admin-token' ? { username: 'ticket', role: 'ticket_admin' } : false,
    });

    const res = await getWithHeaders(app, '/api/images/tickets/t1/photo', { Authorization: 'Bearer admin-token' });
    assert.equal(res.status, 200);
    assert.deepEqual(res.body, pngBody);
  });

  it('allows only the matching short-lived guest session to read a ticket photo', async () => {
    const app = express();
    app.use(express.json());
    registerImageRoutes(app, {
      imageStorage: createImageStorage('/tmp/unused'),
      readState: async () => ({ tickets: [{ id: 't1', eventId: 'event-1', accessVersion: 2, photo: pngData }] }),
      verifyGuestTicketAccess: (token) => token === 'session-token'
        ? { ticketId: 't1', eventId: 'event-1', expiresAt: Date.now() + 60_000, accessVersion: 2 }
        : token === 'stale-session-token'
          ? { ticketId: 't1', eventId: 'event-1', expiresAt: Date.now() + 60_000, accessVersion: 1 }
        : null,
    });

    const ok = await post(app, '/api/images/tickets/t1/photo', { ticketAccessToken: 'session-token' });
    assert.equal(ok.status, 200);
    const denied = await post(app, '/api/images/tickets/t1/photo', { ticketAccessToken: 'wrong-ticket' });
    assert.equal(denied.status, 403);
    const stale = await post(app, '/api/images/tickets/t1/photo', { ticketAccessToken: 'stale-session-token' });
    assert.equal(stale.status, 403);
  });

  it('uses the refreshed scanner role for authenticated ticket photo reads', async () => {
    const app = express();
    registerImageRoutes(app, {
      imageStorage: createImageStorage('/tmp/unused'),
      readState: async () => ({ tickets: [{ id: 't1', photo: pngData }] }),
      verifyToken: (token) => token === 'old-admin-token' ? { username: 'ticket', role: 'ticket_admin', userId: 'u1' } : false,
      resolveTokenRole: async () => 'scanner',
    });

    const res = await getWithHeaders(app, '/api/images/tickets/t1/photo', { Authorization: 'Bearer old-admin-token' });
    assert.equal(res.status, 200);
  });

  it('does not trust an elevated role when refreshed permissions exclude ticket photos', async () => {
    const app = express();
    registerImageRoutes(app, {
      imageStorage: createImageStorage('/tmp/unused'),
      readState: async () => ({ tickets: [{ id: 't1', photo: pngData }] }),
      verifyToken: (token) => token === 'custom-token' ? { username: 'custom', role: 'super_admin', userId: 'u2' } : false,
      resolveTokenAccess: async () => ({ role: 'super_admin', permissions: ['settings'] }),
    });

    const res = await getWithHeaders(app, '/api/images/tickets/t1/photo', { Authorization: 'Bearer custom-token' });
    assert.equal(res.status, 403);
  });
});
