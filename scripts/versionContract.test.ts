import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';

function readProjectFile(name: string) {
  return readFileSync(new URL(`../${name}`, import.meta.url), 'utf8');
}

describe('release version contract', () => {
  it('keeps VERSION, npm metadata, README, and history aligned', () => {
    const version = readProjectFile('VERSION').trim();
    const packageJson = JSON.parse(readProjectFile('package.json')) as { version: string };
    const packageLock = JSON.parse(readProjectFile('package-lock.json')) as {
      version: string;
      packages: Record<string, { version?: string }>;
    };
    const readme = readProjectFile('README.md');
    const history = readProjectFile('VERSION_HISTORY.md');

    assert.match(version, /^\d+\.\d+$/);
    assert.equal(packageJson.version, `${version}.0`);
    assert.equal(packageLock.version, `${version}.0`);
    assert.equal(packageLock.packages['']?.version, `${version}.0`);
    assert.ok(readme.includes('当前版本：`V' + version + '`'));
    assert.ok(history.includes('| V' + version + ' |'));
  });
});
