import assert from 'node:assert/strict';
import http from 'node:http';
import { describe, it } from 'node:test';
import express from 'express';
import {
  createAuthenticatedIdentityVerificationHandler,
  createExhibitorIdentityVerificationHandler,
} from './identityVerificationRoutes.js';

const validSubject = {
  clientRef: 'row-1',
  name: '张三',
  idType: 'idcard',
  idNumber: '11010519491231002X',
};

async function post(app: express.Express, path: string, body: unknown) {
  const server = app.listen(0);
  await new Promise<void>((resolve) => server.once('listening', resolve));
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('No test server address');
  try {
    return await new Promise<{ status: number; headers: http.IncomingHttpHeaders; body: any }>((resolve, reject) => {
      const payload = JSON.stringify(body);
      const request = http.request({
        hostname: '127.0.0.1',
        port: address.port,
        path,
        method: 'POST',
        headers: { 'content-type': 'application/json', 'content-length': Buffer.byteLength(payload) },
      }, (response) => {
        const chunks: Buffer[] = [];
        response.on('data', chunk => chunks.push(Buffer.from(chunk)));
        response.on('end', () => {
          const raw = Buffer.concat(chunks).toString('utf8');
          resolve({
            status: response.statusCode || 0,
            headers: response.headers,
            body: raw ? JSON.parse(raw) : undefined,
          });
        });
      });
      request.on('error', reject);
      request.end(payload);
    });
  } finally {
    await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
  }
}

function authenticatedApp(options: {
  user: any;
  state?: any;
  verifySubjects: (input: any) => Promise<any[]>;
}) {
  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => {
    (req as any).user = options.user;
    next();
  });
  app.post('/api/events/:eventId/identity-verifications', createAuthenticatedIdentityVerificationHandler({
    readState: async () => options.state || {
      events: [{ id: 'evt-1', identityVerificationEnabled: true }],
    },
    service: { verifySubjects: options.verifySubjects },
  }));
  return app;
}

describe('authenticated identity verification route', () => {
  it('authorizes each workflow only through its matching permission', async () => {
    const cases = [
      { context: 'exhibitor', permissions: ['events'] },
      { context: 'signee', permissions: ['events'] },
      { context: 'signee', permissions: ['sign_in'] },
      { context: 'signee', permissions: ['data_cleaning'] },
      { context: 'ticket', permissions: ['tickets'] },
      { context: 'ticket_import', permissions: ['tickets'] },
    ];
    for (const item of cases) {
      let received: any;
      const response = await post(authenticatedApp({
        user: { userId: 'u-1', role: 'custom', permissions: item.permissions },
        verifySubjects: async input => {
          received = input;
          return [{ clientRef: 'row-1', status: 'verified', receipt: 'opaque' }];
        },
      }), '/api/events/evt-1/identity-verifications', {
        context: item.context,
        subjects: [validSubject],
      });
      assert.equal(response.status, 200, item.context);
      assert.equal(received.actorBinding, 'user:u-1');
      assert.equal(received.eventId, 'evt-1');
    }
  });

  it('rejects missing or mismatched permissions before service use', async () => {
    let calls = 0;
    const response = await post(authenticatedApp({
      user: { userId: 'scanner-1', role: 'scanner', permissions: ['scan'] },
      verifySubjects: async () => { calls += 1; return []; },
    }), '/api/events/evt-1/identity-verifications', {
      context: 'ticket',
      subjects: [validSubject],
    });
    assert.equal(response.status, 403);
    assert.equal(calls, 0);
  });

  it('returns 404 for unknown events and passes the latest disabled flag to the service', async () => {
    let calls = 0;
    const missing = await post(authenticatedApp({
      user: { userId: 'u-1', role: 'event_admin', permissions: ['events'] },
      state: { events: [] },
      verifySubjects: async () => { calls += 1; return []; },
    }), '/api/events/missing/identity-verifications', {
      context: 'exhibitor', subjects: [validSubject],
    });
    assert.equal(missing.status, 404);
    assert.equal(calls, 0);

    let enabled: unknown;
    const disabled = await post(authenticatedApp({
      user: { userId: 'u-1', role: 'event_admin', permissions: ['events'] },
      state: { events: [{ id: 'evt-1', identityVerificationEnabled: false }] },
      verifySubjects: async input => {
        enabled = input.enabled;
        return [{ clientRef: 'row-1', status: 'local_only' }];
      },
    }), '/api/events/evt-1/identity-verifications', {
      context: 'exhibitor', subjects: [validSubject],
    });
    assert.equal(disabled.status, 200);
    assert.equal(enabled, false);
    assert.deepEqual(disabled.body.results, [{ clientRef: 'row-1', status: 'local_only' }]);
  });

  it('rejects more than 50 subjects before service use', async () => {
    let calls = 0;
    const response = await post(authenticatedApp({
      user: { userId: 'u-1', role: 'event_admin', permissions: ['events'] },
      verifySubjects: async () => { calls += 1; return []; },
    }), '/api/events/evt-1/identity-verifications', {
      context: 'exhibitor',
      subjects: Array.from({ length: 51 }, (_, index) => ({ ...validSubject, clientRef: String(index) })),
    });
    assert.equal(response.status, 400);
    assert.equal(calls, 0);
  });
});

describe('exhibitor-session identity verification route', () => {
  function publicApp(options: {
    authorize: (input: any) => Promise<{ actorBinding: string } | null> | { actorBinding: string } | null;
    verifySubjects: (input: any) => Promise<any[]>;
  }) {
    const app = express();
    app.use(express.json());
    app.post('/api/public/events/:eventId/exhibitor-identity-verifications', createExhibitorIdentityVerificationHandler({
      readState: async () => ({ events: [{ id: 'evt-1', identityVerificationEnabled: true }] }),
      authorizeExhibitorSession: options.authorize,
      service: { verifySubjects: options.verifySubjects },
    }));
    return app;
  }

  it('binds valid sessions to their own event and prevents response caching', async () => {
    let authorizationInput: any;
    let serviceInput: any;
    const response = await post(publicApp({
      authorize: input => {
        authorizationInput = input;
        return { actorBinding: 'exhibitor-session:digest' };
      },
      verifySubjects: async input => {
        serviceInput = input;
        return [{ clientRef: 'row-1', status: 'verified', receipt: 'opaque' }];
      },
    }), '/api/public/events/evt-1/exhibitor-identity-verifications', {
      exhSessionToken: 'session-token', subjects: [validSubject],
    });
    assert.equal(response.status, 200);
    assert.equal(response.headers['cache-control'], 'private, no-store');
    assert.equal(response.headers.pragma, 'no-cache');
    assert.equal(authorizationInput.eventId, 'evt-1');
    assert.equal(authorizationInput.token, 'session-token');
    assert.equal(serviceInput.actorBinding, 'exhibitor-session:digest');
    assert.equal(serviceInput.eventId, 'evt-1');
  });

  it('returns 401 for an invalid or expired session before service use', async () => {
    let calls = 0;
    const response = await post(publicApp({
      authorize: () => null,
      verifySubjects: async () => { calls += 1; return []; },
    }), '/api/public/events/evt-1/exhibitor-identity-verifications', {
      exhSessionToken: 'expired', subjects: [validSubject],
    });
    assert.equal(response.status, 401);
    assert.equal(calls, 0);
  });
});
