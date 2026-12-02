import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const source = fs.readFileSync(path.join(here, 'index.ts'), 'utf8');

describe('settings preview security middleware', () => {
  it('derives the same-origin frame exception from the current request', () => {
    assert.match(source, /applySecurityHeaders\(res,\s*\{\s*allowSameOriginFrame:\s*isInternalSettingsPreviewRequest\(req\)/s);
  });
});
