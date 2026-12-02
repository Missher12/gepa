import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';

describe('router security dependency contract', () => {
  const packageJson = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
  const routedSources = [
    './App.tsx',
    './components/Layout.tsx',
    './pages/Events.tsx',
    './pages/ExhibitorPortal.tsx',
    './pages/GuestPortal.tsx',
    './pages/Settings.tsx',
    './pages/SignInManagement.tsx',
    './pages/Tickets.tsx',
  ];

  it('uses the patched React Router v8 package and its supported React baseline', () => {
    assert.equal(packageJson.dependencies['react-router'], '8.3.0');
    assert.equal(packageJson.dependencies['react-router-dom'], undefined);
    assert.equal(packageJson.dependencies.react, '19.2.7');
    assert.equal(packageJson.dependencies['react-dom'], '19.2.7');
  });

  it('imports declarative router APIs from react-router after the v8 package consolidation', () => {
    for (const relativePath of routedSources) {
      const source = readFileSync(new URL(relativePath, import.meta.url), 'utf8');
      assert.doesNotMatch(source, /from ['"]react-router-dom['"]/, relativePath);
    }
  });
});
