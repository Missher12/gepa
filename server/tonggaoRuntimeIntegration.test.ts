import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';

const server = readFileSync(new URL('./index.ts', import.meta.url), 'utf8');
const compose = readFileSync(new URL('../docker-compose.yml', import.meta.url), 'utf8');
const envExample = readFileSync(new URL('../.env.example', import.meta.url), 'utf8');

describe('Tonggao runtime integration', () => {
  it('initializes encrypted stores before starting the worker', () => {
    assert.match(server, /createTonggaoSecretCipher/);
    assert.match(server, /createTonggaoSecretStore/);
    assert.match(server, /createTonggaoStore/);
    assert.match(server, /await tonggaoSecretStore\.initialize\(\)/);
    assert.match(server, /await tonggaoStore\.initialize\(\)/);
    assert.match(server, /await initDb\(\);[\s\S]*tonggaoService\.start\(\);[\s\S]*app\.listen/);
  });

  it('registers protected face assets and super-administrator APIs', () => {
    assert.match(server, /registerTonggaoFaceRoutes\(app,/);
    assert.match(server, /ticketPhotoStorage: protectedTicketPhotoStorage/);
    assert.match(server, /registerTonggaoRoutes\(app,/);
    assert.match(server, /secretStore: tonggaoSecretStore/);
    assert.match(server, /service: tonggaoService/);
  });

  it('generates face URLs from a fixed public HTTPS origin and a derived secret', () => {
    assert.match(server, /PUBLIC_ORIGIN/);
    assert.match(server, /tonggaoFaceAssetUrl\(/);
    assert.match(server, /faceUrlForPerson/);
    assert.match(server, /fitool:tonggao-face-secret:v1/);
    assert.match(compose, /PUBLIC_ORIGIN: \$\{PUBLIC_ORIGIN:-https:\/\/ffacg\.missher\.cn\}/);
    assert.match(envExample, /^PUBLIC_ORIGIN=https:\/\/ffacg\.missher\.cn$/m);
  });

  it('captures the locked pre-write state and enqueues without network inside the transaction', () => {
    assert.match(server, /lockedStateSnapshots\.set\(conn, cloneJson\(state\)\)/);
    assert.match(server, /tonggaoRelevantStateChanged\(before, state\)/);
    assert.match(server, /await tonggaoService\.reconcileStateChange\(conn, before, state\)/);
    assert.match(server, /await tonggaoService\.reconcileStateChange[\s\S]*REPLACE INTO app_state/);
    assert.match(server, /lockedStateSnapshots\.delete\(conn\)/);
  });
});
