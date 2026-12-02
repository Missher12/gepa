import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { describe, it } from 'node:test';

describe('settings image loading', () => {
  it('allows browser caching for content-addressed setting image responses', async () => {
    const source = await readFile(new URL('./imageLoader.ts', import.meta.url), 'utf8');
    const settingLoader = source.slice(source.indexOf('export async function loadSettingImage'), source.indexOf('export async function loadTicketPhoto'));

    assert.match(settingLoader, /credentials:\s*'include'/);
    assert.doesNotMatch(settingLoader, /cache:\s*'no-store'/);
  });

  it('shares an in-flight setting image request before creating a blob URL', async () => {
    const source = await readFile(new URL('./imageLoader.ts', import.meta.url), 'utf8');
    const settingLoader = source.slice(source.indexOf('export async function loadSettingImage'), source.indexOf('export async function loadTicketPhoto'));

    assert.match(source, /const settingImageLoads = new Map<string, Promise<string>>\(\);/);
    assert.match(settingLoader, /const inFlight = settingImageLoads\.get\(cacheKey\);/);
    assert.match(settingLoader, /if \(inFlight\) return inFlight;/);
    assert.match(settingLoader, /finally \{\s*settingImageLoads\.delete\(cacheKey\);\s*\}/);
  });
});
