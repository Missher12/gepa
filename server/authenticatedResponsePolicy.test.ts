import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { applyAuthenticatedResponsePrivacy } from './authenticatedResponsePolicy.js';

describe('authenticated response privacy policy', () => {
  it('prevents browser and intermediary caching of authenticated API data', () => {
    const headers = new Map<string, string>();
    applyAuthenticatedResponsePrivacy({ setHeader(name: string, value: string) { headers.set(name, value); } });

    assert.equal(headers.get('Cache-Control'), 'private, no-store');
    assert.equal(headers.get('Pragma'), 'no-cache');
  });
});
