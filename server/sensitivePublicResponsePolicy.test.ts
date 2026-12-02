import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { describe, it } from 'node:test';
import { applySensitivePublicResponsePrivacy } from './sensitivePublicResponsePolicy.js';

describe('sensitive public response privacy policy', () => {
  it('prevents browser and intermediary caching', () => {
    const headers = new Map<string, string>();
    applySensitivePublicResponsePrivacy({
      setHeader(name: string, value: string) { headers.set(name, value); },
    });

    assert.equal(headers.get('Cache-Control'), 'private, no-store');
    assert.equal(headers.get('Pragma'), 'no-cache');
  });

  it('covers every public route that returns private identity or access data', async () => {
    const source = await readFile(new URL('./index.ts', import.meta.url), 'utf8');
    const routeBoundaries = [
      ["app.post('/api/public/validate-password'", "app.post('/api/public/exhibitor-submit'"],
      ["app.post('/api/public/exhibitor-submit'", "app.post('/api/public/lookup-ticket'"],
      ["app.post('/api/public/lookup-ticket'", "app.post('/api/public/ticket-qr'"],
      ["app.post('/api/public/ticket-qr'", "app.post('/api/public/ticket-photo'"],
      ["app.post('/api/public/ticket-photo'", "app.post('/api/public/ticket-status'"],
      ["app.post('/api/public/ticket-status'", "app.post('/api/check-ins/tickets'"],
      ["app.post('/api/public/guest-ticket'", "app.get('/api/me'"],
    ];

    for (const [startMarker, endMarker] of routeBoundaries) {
      const start = source.indexOf(startMarker);
      const end = source.indexOf(endMarker, start + startMarker.length);
      assert.notEqual(start, -1, `missing route: ${startMarker}`);
      assert.notEqual(end, -1, `missing route boundary: ${endMarker}`);
      assert.match(source.slice(start, end), /applySensitivePublicResponsePrivacy\(res\)/, startMarker);
    }
  });
});
