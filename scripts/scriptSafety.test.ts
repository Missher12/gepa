import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { chmodSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

function readScript(name: string) {
  return readFileSync(new URL(`./${name}`, import.meta.url), 'utf8');
}

describe('deployment safety scripts', () => {
  it('backup script uses safe mysqldump and retention cleanup', () => {
    const script = readScript('backup.sh');
    assert.match(script, /--no-tablespaces/);
    assert.match(script, /--single-transaction/);
    assert.match(script, /--quick/);
    assert.match(script, /BACKUP_RETENTION_DAYS/);
    assert.match(script, /chmod 700/);
    assert.doesNotMatch(script, /\.\s+"\$PROJECT_DIR\/\.env"/);
    assert.match(script, /--exclude="\$PROJECT_NAME\/\.env"/);
    assert.match(script, /redact_secrets/);
  });

  it('deploy script backs up before rebuilding and verifies the live app', () => {
    const script = readScript('deploy.sh');
    assert.match(script, /scripts\/backup\.sh/);
    assert.match(script, /mktemp -d/);
    assert.match(script, /--exclude='\.\/\.env'/);
    assert.doesNotMatch(script, /-v "\$PWD":\/app/);
    assert.match(script, /-v "\$VALIDATION_PROJECT":\/app/);
    assert.match(script, /npm ci --ignore-scripts/);
    assert.match(script, /npm test/);
    assert.match(script, /npm run lint/);
    assert.match(script, /npm run build:all/);
    assert.match(script, /docker compose up -d --build/);
    assert.match(script, /60020\/api\/health/);
    assert.match(script, /60021\/api\/health/);
  });

  it('backup script parses env values without executing shell code', () => {
    const root = join(tmpdir(), `verify-script-test-${Date.now()}`);
    const project = join(root, 'Verify');
    const backup = join(root, 'backup');
    const bin = join(root, 'bin');
    const marker = join(root, 'pwned');
    mkdirSync(project, { recursive: true });
    mkdirSync(backup, { recursive: true });
    mkdirSync(bin, { recursive: true });
    writeFileSync(join(project, '.env'), [
      'DB_NAME=fitool_db',
      'DB_USER=fitool_db',
      `DB_PASSWORD=$(touch ${marker})`,
      '',
    ].join('\n'));
    writeFileSync(join(project, 'placeholder.txt'), 'ok');
    writeFileSync(join(bin, 'docker'), [
      '#!/bin/sh',
      'case "$1" in',
      '  ps) echo mysql-test ;;',
      '  exec) echo dump ;;',
      '  inspect) echo "[{\\"Config\\":{\\"Env\\":[\\"DB_PASSWORD=secret\\"]}}]" ;;',
      '  logs) echo logs ;;',
      '  compose) echo "SESSION_SECRET=secret" ;;',
      'esac',
      '',
    ].join('\n'));
    chmodSync(join(bin, 'docker'), 0o755);

    execFileSync('sh', [fileURLToPath(new URL('./backup.sh', import.meta.url)), backup], {
      env: { ...process.env, PATH: `${bin}:${process.env.PATH}`, PROJECT_DIR: project, BACKUP_ROOT: root, SKIP_IMAGE_BACKUP: '1' },
    });

    assert.throws(() => readFileSync(marker));
    const sourceList = execFileSync('tar', ['-tzf', join(backup, 'verify-source.tar.gz')], { encoding: 'utf8' });
    assert.doesNotMatch(sourceList, /\/\.env$/);
    const inspect = readFileSync(join(backup, 'fitool-verify.inspect.json'), 'utf8');
    assert.doesNotMatch(inspect, /DB_PASSWORD=secret/);
    const compose = readFileSync(join(backup, 'docker-compose.rendered.yml'), 'utf8');
    assert.doesNotMatch(compose, /SESSION_SECRET=secret/);
  });

  it('backup script rejects a database name that could escape the backup directory', () => {
    const script = readScript('backup.sh');
    assert.match(script, /DB_NAME contains unsafe characters/);
    assert.match(script, /\*\[!A-Za-z0-9_\]\*/);
    assert.match(script, /dump_file="\$BACKUP_DIR\/\$DB_NAME\.sql"/);
  });

  it('backup script fails closed when database dumping is not explicitly skipped', () => {
    const root = join(tmpdir(), `verify-script-test-${Date.now()}`);
    const project = join(root, 'Verify');
    const backup = join(root, 'backup');
    const bin = join(root, 'bin');
    mkdirSync(project, { recursive: true });
    mkdirSync(backup, { recursive: true });
    mkdirSync(bin, { recursive: true });
    writeFileSync(join(project, '.env'), [
      'DB_NAME=fitool_db',
      'DB_USER=fitool_db',
      'DB_PASSWORD=secret',
      '',
    ].join('\n'));
    writeFileSync(join(project, 'placeholder.txt'), 'ok');
    writeFileSync(join(bin, 'docker'), [
      '#!/bin/sh',
      'case "$1" in',
      '  ps) exit 0 ;;',
      '  inspect) echo "[]" ;;',
      '  logs) echo logs ;;',
      '  compose) echo "ok" ;;',
      'esac',
      '',
    ].join('\n'));
    chmodSync(join(bin, 'docker'), 0o755);

    assert.throws(() => execFileSync('sh', [fileURLToPath(new URL('./backup.sh', import.meta.url)), backup], {
      env: { ...process.env, PATH: `${bin}:${process.env.PATH}`, PROJECT_DIR: project, BACKUP_ROOT: root, SKIP_IMAGE_BACKUP: '1' },
    }));
  });

  it('backup script archives image data and redacts logs', () => {
    const root = join(tmpdir(), `verify-script-test-${Date.now()}`);
    const project = join(root, 'Verify');
    const backup = join(root, 'backup');
    const images = join(project, 'data', 'images');
    const bin = join(root, 'bin');
    mkdirSync(project, { recursive: true });
    mkdirSync(backup, { recursive: true });
    mkdirSync(images, { recursive: true });
    mkdirSync(bin, { recursive: true });
    writeFileSync(join(project, '.env'), [
      'DB_NAME=fitool_db',
      'DB_USER=fitool_db',
      'DB_PASSWORD=secret',
      '',
    ].join('\n'));
    writeFileSync(join(project, 'placeholder.txt'), 'ok');
    writeFileSync(join(images, 'avatar.png'), 'image');
    writeFileSync(join(bin, 'docker'), [
      '#!/bin/sh',
      'case "$1" in',
      '  ps) echo mysql-test ;;',
      '  exec) echo dump ;;',
      '  inspect) echo "[{\\"Config\\":{\\"Env\\":[\\"DB_PASSWORD=secret\\"]}}]" ;;',
      '  logs) echo "token=secret DB_PASSWORD=secret 13800138000" ;;',
      '  compose) echo "SESSION_SECRET=secret" ;;',
      'esac',
      '',
    ].join('\n'));
    chmodSync(join(bin, 'docker'), 0o755);

    execFileSync('sh', [fileURLToPath(new URL('./backup.sh', import.meta.url)), backup], {
      env: { ...process.env, PATH: `${bin}:${process.env.PATH}`, PROJECT_DIR: project, BACKUP_ROOT: root, IMAGE_DATA_DIR: images },
    });

    const imageList = execFileSync('tar', ['-tzf', join(backup, 'verify-images.tar.gz')], { encoding: 'utf8' });
    assert.match(imageList, /avatar\.png/);
    const sourceList = execFileSync('tar', ['-tzf', join(backup, 'verify-source.tar.gz')], { encoding: 'utf8' });
    assert.doesNotMatch(sourceList, /Verify\/data\/images\/avatar\.png/);
    readFileSync(join(backup, 'fitool_db.sql.gz'));
    const logs = readFileSync(join(backup, 'fitool-verify.logs.txt'), 'utf8');
    assert.doesNotMatch(logs, /token=secret/);
    assert.doesNotMatch(logs, /DB_PASSWORD=secret/);
    assert.doesNotMatch(logs, /13800138000/);
  });

  it('Docker runtime drops root privileges', () => {
    const dockerfile = readFileSync(new URL('../Dockerfile', import.meta.url), 'utf8');
    assert.match(dockerfile, /USER node/);
    assert.match(dockerfile, /COPY --chown=node:node/);
  });

  it('Docker dependency installs do not run package lifecycle scripts', () => {
    const dockerfile = readFileSync(new URL('../Dockerfile', import.meta.url), 'utf8');
    assert.match(dockerfile, /RUN npm ci --ignore-scripts/);
    assert.match(dockerfile, /RUN npm ci --omit=dev --ignore-scripts/);
  });

  it('production dependencies exclude the unused generative AI SDK', () => {
    const packageJson = readFileSync(new URL('../package.json', import.meta.url), 'utf8');
    assert.doesNotMatch(packageJson, /@google\/genai/);
  });

  it('compose persists images and limits the container runtime', () => {
    const compose = readFileSync(new URL('../docker-compose.yml', import.meta.url), 'utf8');
    const dockerignore = readFileSync(new URL('../.dockerignore', import.meta.url), 'utf8');
    assert.match(compose, /\$\{IMAGE_DATA_DIR:-\/opt\/Verify\/data\/images\}:\/app\/data\/images/);
    assert.match(dockerignore, /^data\/images\/$/m);
    assert.match(compose, /cap_drop:\s*\n\s*-\s*ALL/);
    assert.match(compose, /no-new-privileges:true/);
    assert.match(compose, /read_only: true/);
    assert.match(compose, /pids_limit:/);
    assert.match(compose, /mem_limit:/);
    assert.match(compose, /cpus:/);
    assert.match(compose, /stop_grace_period: 30s/);
    assert.match(compose, /max-size: "10m"/);
    assert.match(compose, /max-file: "5"/);
  });

  it('connects to MySQL by service name on the shared 1Panel network', () => {
    const compose = readFileSync(new URL('../docker-compose.yml', import.meta.url), 'utf8');

    assert.match(compose, /DB_HOST: \$\{DB_HOST:-mysql\}/);
    assert.match(compose, /networks:\s*\n\s*-\s*default\s*\n\s*-\s*1panel-network/);
    assert.match(compose, /1panel-network:\s*\n\s*external: true/);
  });

  it('requires a dedicated recoverable business-password encryption key', () => {
    const compose = readFileSync(new URL('../docker-compose.yml', import.meta.url), 'utf8');
    const example = readFileSync(new URL('../.env.example', import.meta.url), 'utf8');

    assert.match(compose, /BUSINESS_PASSWORD_ENCRYPTION_KEY: \$\{BUSINESS_PASSWORD_ENCRYPTION_KEY:\?BUSINESS_PASSWORD_ENCRYPTION_KEY must be set\}/);
    assert.match(example, /^BUSINESS_PASSWORD_ENCRYPTION_KEY=replace-with-a-32-byte-base64url-secret$/m);
  });

  it('deploy script prepares image data directory and safely extracts validation archives', () => {
    const script = readScript('deploy.sh');
    assert.match(script, /IMAGE_DATA_DIR=\$\{IMAGE_DATA_DIR:-\/opt\/Verify\/data\/images\}/);
    assert.match(script, /chown 1000:1000 "\$IMAGE_DATA_DIR"/);
    assert.match(script, /--exclude='\.\/data\/images'/);
    assert.match(script, /safe_extract_project\(\)/);
    assert.match(script, /tar -tf/);
    assert.match(script, /Unsafe archive path/);
  });

  it('disables direct client audit log writes', () => {
    const server = readFileSync(new URL('../server/index.ts', import.meta.url), 'utf8');
    assert.match(server, /app\.post\('\/api\/audit'/);
    assert.match(server, /status\(405\)/);
    assert.doesNotMatch(server, /const \{ action, detail \} = req\.body/);
  });

  it('keeps telemetry restricted and caps JSON bodies tightly', () => {
    const server = readFileSync(new URL('../server/index.ts', import.meta.url), 'utf8');
    assert.match(server, /function requireOperationalTelemetry/);
    assert.match(server, /app\.get\('\/api\/health-summary', requireAuth, requireOperationalTelemetry/);
    assert.match(server, /app\.get\('\/api\/logs', requireAuth, requireOperationalTelemetry/);
    assert.match(server, /app\.get\('\/api\/audit', requireAuth, requireOperationalTelemetry/);
    assert.match(server, /app\.get\('\/api\/users', requireAuth, requireUserManagement/);
    assert.doesNotMatch(server, /express\.json\(\{ limit: '25mb' \}\)/);
    assert.match(server, /express\.json\(\{ limit: '10mb' \}\)/);
  });

  it('compresses large API responses before sending them over the network', () => {
    const server = readFileSync(new URL('../server/index.ts', import.meta.url), 'utf8');
    const packageJson = readFileSync(new URL('../package.json', import.meta.url), 'utf8');

    assert.match(server, /import compression from 'compression';/);
    assert.match(server, /app\.use\(compression\(\)\);/);
    assert.match(packageJson, /"compression":/);
  });

  it('does not keep hard-coded database passwords in server defaults', () => {
    const server = readFileSync(new URL('../server/index.ts', import.meta.url), 'utf8');
    assert.doesNotMatch(server, /AsfjdhZQwhiW3RjH/);
    assert.match(server, /return p \|\| ''/);
  });

  it('hashes the bootstrap administrator password before initializing fresh state', () => {
    const server = readFileSync(new URL('../server/index.ts', import.meta.url), 'utf8');

    assert.match(server, /const initialState = cloneJson\(defaultState\);/);
    assert.match(server, /const adminPassword = bootstrapAdminPassword\(\);/);
    assert.match(server, /initialState\.users\[0\]\.password = await hashInitialAdminPassword\(adminPassword\);/);
    assert.doesNotMatch(server, /JSON\.stringify\(defaultState\)\]\);/);
  });

  it('does not overwrite an administrator password saved after initial setup', () => {
    const server = readFileSync(new URL('../server/index.ts', import.meta.url), 'utf8');

    assert.doesNotMatch(server, /replaceDefaultAdminPassword/);
  });

  it('initializes the database before opening public API ports', () => {
    const server = readFileSync(new URL('../server/index.ts', import.meta.url), 'utf8');
    assert.match(server, /async function startServer\(\) \{[\s\S]*await initDb\(\);[\s\S]*app\.listen\(port/);
    assert.doesNotMatch(server, /app\.listen\(port[\s\S]*initDb\(\)\.catch/);
  });

  it('uses database readiness and rejects weak production session secrets', () => {
    const server = readFileSync(new URL('../server/index.ts', import.meta.url), 'utf8');
    assert.match(server, /app\.get\('\/api\/health', async \(_req, res\) =>/);
    assert.match(server, /await pool\.query\('SELECT 1'\)/);
    assert.match(server, /res\.status\(503\)\.json\(\{ ok: false \}\)/);
    assert.match(server, /SESSION_SECRET must be at least 32 characters in production/);
  });

  it('bounds SSE handoff tokens and revokes streams after account invalidation', () => {
    const server = readFileSync(new URL('../server/index.ts', import.meta.url), 'utf8');
    assert.match(server, /const MAX_PENDING_SSE_TOKENS = 1000;/);
    assert.match(server, /const sseTokenByUser = new Map<string, string>\(\);/);
    assert.match(server, /sseTokenByUser\.set\(userKey, token\);/);
    assert.match(server, /function revokeSseClientsForUsers\(userIds: Iterable<unknown>\)/);
    assert.match(server, /revokeSseClientsForUsers\(\[updatedUserId\]\);/);
    assert.match(server, /revokeSseClientsForUsers\(invalidatedUserIds\);/);
  });

  it('binds each SSE stream to the authenticated user id and caps concurrent streams', () => {
    const server = readFileSync(new URL('../server/index.ts', import.meta.url), 'utf8');
    assert.match(server, /const MAX_SSE_CLIENTS = 500;/);
    assert.match(server, /const MAX_SSE_CLIENTS_PER_USER = 5;/);
    assert.match(server, /userId: String\(user\.userId \|\| ''\)/);
  });

  it('keeps private certificates out of the Docker build context', () => {
    const dockerignore = readFileSync(new URL('../.dockerignore', import.meta.url), 'utf8');
    assert.match(dockerignore, /^certs\/$/m);
  });

  it('keeps private certificates out of source-control defaults', () => {
    const gitignore = readFileSync(new URL('../.gitignore', import.meta.url), 'utf8');
    assert.match(gitignore, /^certs\/$/m);
  });

  it('does not bake an unprefixed server API key into the browser bundle', () => {
    const viteConfig = readFileSync(new URL('../vite.config.ts', import.meta.url), 'utf8');
    assert.doesNotMatch(viteConfig, /GEMINI_API_KEY/);
    assert.doesNotMatch(viteConfig, /loadEnv\(/);
  });

  it('keeps an event timezone in the public event contract', () => {
    const server = readFileSync(new URL('../server/index.ts', import.meta.url), 'utf8');
    assert.match(server, /timeZone: event\.timeZone/);
  });

  it('does not send a second ticket photo response after validation errors', () => {
    const server = readFileSync(new URL('../server/index.ts', import.meta.url), 'utf8');
    assert.match(server, /app\.post\('\/api\/public\/ticket-photo'/);
    assert.match(server, /if \(res\.headersSent\) return;[\s\S]*broadcastStateChange\('ticket-photo'\)/);
  });

  it('keeps public ticket-photo proof out of URLs and disables its cache', () => {
    const loader = readFileSync(new URL('../src/imageLoader.ts', import.meta.url), 'utf8');
    const routes = readFileSync(new URL('../server/imageRoutes.ts', import.meta.url), 'utf8');
    assert.match(loader, /method: 'POST', credentials: 'include'/);
    assert.doesNotMatch(loader, /URLSearchParams\(\{ idNumber/);
    assert.match(routes, /verifyGuestTicketAccess\?\.\(proof\.ticketAccessToken\)/);
    assert.doesNotMatch(routes, /hasTicketPhotoProof|hasPublicProof/);
    assert.match(routes, /Cache-Control', 'private, no-store'/);
  });

  it('settings save UI does not report success after backend save failure', () => {
    const settingsPage = readFileSync(new URL('../src/pages/Settings.tsx', import.meta.url), 'utf8');
    assert.doesNotMatch(settingsPage, /await saveNow\(\)\.catch\(\(\) => toast\.error/);
    assert.match(settingsPage, /try\s*{[\s\S]*await saveNow\(\);[\s\S]*}\s*catch\s*(?:\([^)]*\))?\s*{[\s\S]*toast\.error\('后端保存失败，请检查 API 服务'\);[\s\S]*return;[\s\S]*}/);
    assert.match(settingsPage, /toast\.success\('配置已保存'\)/);
    assert.match(settingsPage, /if \(previousSettings\.theme === 'light'\)[\s\S]*document\.body\.classList\.add\('theme-light'\)[\s\S]*document\.body\.classList\.remove\('theme-light'\)/);
  });

  it('explicit saves join the shared in-flight request without polling', () => {
    const api = readFileSync(new URL('../src/api.ts', import.meta.url), 'utf8');
    const saveNow = api.match(/export async function saveNow\(\)[\s\S]*?\n\}/)?.[0] || '';

    assert.doesNotMatch(saveNow, /if \(saving\) return;/);
    assert.doesNotMatch(saveNow, /while \(saving/);
    assert.match(saveNow, /await flushSharedSave\(\);/);
  });

  it('shows a global conflict warning instead of silently retrying a stale save', () => {
    const app = readFileSync(new URL('../src/App.tsx', import.meta.url), 'utf8');
    const api = readFileSync(new URL('../src/api.ts', import.meta.url), 'utf8');
    assert.match(api, /new CustomEvent\('save-conflict'/);
    assert.match(app, /addEventListener\('save-conflict', handleSaveConflict\)/);
    assert.match(app, /toast\.error\('其他管理员已更新数据，当前修改尚未保存。请处理完当前内容后刷新页面。'/);
  });

  it('cross-tab state refresh goes through the guarded shared remote-state applier', () => {
    const api = readFileSync(new URL('../src/api.ts', import.meta.url), 'utf8');
    const channelHandler = api.match(/if \(bc\) \{[\s\S]*?\n\}/)?.[0] || '';

    assert.match(channelHandler, /handleSyncMessage/);
    assert.match(api, /function applyRemoteState[\s\S]*mergeWithPendingLocals\(state\.signees/);
    assert.match(api, /async function refreshState[\s\S]*canApplyRemoteState/);
  });

  it('requires a matching state version and never writes directly from a redacted cache', () => {
    const server = readFileSync(new URL('../server/index.ts', import.meta.url), 'utf8');
    const api = readFileSync(new URL('../src/api.ts', import.meta.url), 'utf8');
    assert.match(server, /if \(!hasMatchingStateVersion\(baseVersion, existing\._version\)\) \{/);
    assert.match(api, /let canPersistServerState = false;/);
    assert.match(api, /if \(!canPersistServerState\) return;/);
    assert.match(api, /if \(!canPersistServerState\) throw new Error\('尚未从服务器加载完整数据，暂不能保存'\);/);
  });

  it('public portals do not persist guest or exhibitor PII in browser storage', () => {
    const exhibitorPortal = readFileSync(new URL('../src/pages/ExhibitorPortal.tsx', import.meta.url), 'utf8');
    const guestPortal = readFileSync(new URL('../src/pages/GuestPortal.tsx', import.meta.url), 'utf8');
    assert.doesNotMatch(exhibitorPortal, /localStorage\.(setItem|getItem|removeItem)\((PORTAL_KEY|AUTH_KEY)/);
    assert.doesNotMatch(exhibitorPortal, /PORTAL_KEY/);
    assert.match(exhibitorPortal, /sessionStorage\.getItem\(AUTH_KEY/);
    assert.match(exhibitorPortal, /JSON\.stringify\(\{ _ts: Date\.now\(\), exhSessionToken/);
    assert.doesNotMatch(exhibitorPortal, /existingAttendees: result\.signees/);
    assert.doesNotMatch(guestPortal, /localStorage\.(setItem|getItem|removeItem)\(CACHE_KEY/);
    assert.doesNotMatch(guestPortal, /CACHE_KEY/);
  });

  it('requires exhibitor identity proof and lets a verified exhibitor session submit once restored', () => {
    const server = readFileSync(new URL('../server/index.ts', import.meta.url), 'utf8');
    const publicApi = readFileSync(new URL('../src/publicApi.ts', import.meta.url), 'utf8');
    const portal = readFileSync(new URL('../src/pages/ExhibitorPortal.tsx', import.meta.url), 'utf8');
    assert.match(server, /if \(!eventId \|\| !businessPassword \|\| !phone \|\| !idNumber\)/);
    assert.match(server, /const candidates = .*event\.exhibitors[\s\S]*String\(exh\.phone\).*normalizedPhone[\s\S]*String\(exh\.idNumber\).*normalizedIdNumber/);
    assert.match(server, /exhSessionToken/);
    assert.match(publicApi, /exhSessionToken\?: string;/);
    assert.match(portal, /exhSessionToken: exhSessionToken \|\| undefined/);
  });

  it('sends only structured dynamic ticket QR payloads to the server-side check-in command', () => {
    const scan = readFileSync(new URL('../src/pages/Scan.tsx', import.meta.url), 'utf8');
    assert.match(scan, /parsedPayload\.type !== 'vip_ticket'/);
    assert.match(scan, /'\/check-ins\/tickets'/);
    assert.match(scan, /body: JSON\.stringify\(\{ payload: parsedPayload, eventId: selectedEventIdRef\.current/);
    assert.doesNotMatch(scan, /saveNow\(\)/);
  });

  it('does not render a scannable guest QR before its rotating server token exists', () => {
    const guestPortal = readFileSync(new URL('../src/pages/GuestPortal.tsx', import.meta.url), 'utf8');
    assert.match(guestPortal, /\{qrToken \? <QRCodeSVG value=\{qrPayload\}/);
    assert.match(guestPortal, /正在生成动态凭证/);
    assert.doesNotMatch(guestPortal, /catch \{\s*setQrToken\(''\);\s*\}/);
  });

  it('keeps a verified guest QR credential available while the ticket is still pending', () => {
    const guestPortal = readFileSync(new URL('../src/pages/GuestPortal.tsx', import.meta.url), 'utf8');
    const server = readFileSync(new URL('../server/index.ts', import.meta.url), 'utf8');
    const pollStatus = guestPortal.match(/const pollStatus = useCallback\([\s\S]*?\n  \}, \[ticketId,[\s\S]*?\]\);/);
    assert.ok(pollStatus);
    assert.doesNotMatch(pollStatus[0], /setVerifyCode\(''\)/);
    assert.match(guestPortal, /businessDate\(event\?\.timeZone\)/);
    assert.match(server, /const today = eventBusinessDate\(event \|\| \{\}\);/);
    assert.match(server, /isValidIdentity\(body\.idType, body\.idNumber\)/);
  });

  it('renders the configured portal logo through the protected settings image loader', () => {
    const exhibitorPortal = readFileSync(new URL('../src/pages/ExhibitorPortal.tsx', import.meta.url), 'utf8');
    assert.match(exhibitorPortal, /const imageKey = systemSettings\.portalLogo \? 'portalLogo' : 'systemLogo';/);
    assert.match(exhibitorPortal, /loadSettingImage\(imageKey\)/);
    assert.match(exhibitorPortal, /systemSettings\.portalLogo \|\| systemSettings\.systemLogo/);
    assert.match(exhibitorPortal, /portalLogoUrl/);
  });

  it('guards deep links with the same permissions used to filter navigation', () => {
    const app = readFileSync(new URL('../src/App.tsx', import.meta.url), 'utf8');
    assert.match(app, /function PermissionRoute\(\{ permission, permissions: requiredPermissions \}/);
    assert.match(app, /getUserPerms\(\)/);
    assert.match(app, /<PermissionRoute permission="tickets" \/>/);
    assert.match(app, /<PermissionRoute permission="scan" \/>/);
    assert.match(app, /<PermissionRoute permissions=\{\['settings', 'users', 'api_monitor'\]\} \/>/);
  });

  it('exhibitor portal attendee editor keeps growth inside a fixed scroll area with outside labels', () => {
    const exhibitorPortal = readFileSync(new URL('../src/pages/ExhibitorPortal.tsx', import.meta.url), 'utf8');

    assert.match(exhibitorPortal, /data-testid="attendee-form-scroll"/);
    assert.match(exhibitorPortal, /data-testid="attendee-form-scroll"[\s\S]*max-h-\[360px\][\s\S]*overflow-y-auto/);
    for (const label of ['姓名', '手机号', '证件类型', '证件号码', '人员类型']) {
      assert.match(exhibitorPortal, new RegExp(`<label[^>]*>${label}</label>`));
    }
    assert.doesNotMatch(exhibitorPortal, /placeholder="角色 \(如: 随行人员\)"/);
  });

  it('exhibitor CSV import requires confirmation before retaining only the rows that fit', () => {
    const exhibitorPortal = readFileSync(new URL('../src/pages/ExhibitorPortal.tsx', import.meta.url), 'utf8');
    const importHandler = exhibitorPortal.match(/const handleFileUpload[\s\S]*?\n  \};/)?.[0] || '';

    assert.match(importHandler, /planAttendeeImport\(imported, maxAttendees - existingAttendees\.length\)/);
    assert.match(importHandler, /if \(plan\.requiresConfirmation\) \{\s*setPendingImport\(plan\);\s*return;/);
    assert.match(exhibitorPortal, /导入人数超过剩余名额/);
    assert.match(exhibitorPortal, /仅导入前 \{pendingImport\.accepted\.length\} 人/);
  });

  it('exhibitor portal entrance heading flows into the form without a nested panel', () => {
    const exhibitorPortal = readFileSync(new URL('../src/pages/ExhibitorPortal.tsx', import.meta.url), 'utf8');
    const heading = exhibitorPortal.match(/<header data-testid="portal-entry-heading" className="([^"]+)">[\s\S]*?<\/header>/);

    assert.ok(heading, 'expected a semantic portal entry heading');
    assert.doesNotMatch(heading[1], /(?:^|\s)(?:border\S*|bg-\S+|rounded\S*|shadow\S*)/);
    assert.doesNotMatch(heading[0], /tracking-tight/);
    assert.match(heading[0], /systemSettings\.portalCardTitle/);
    assert.match(heading[0], /systemSettings\.portalCardSubtitle/);
  });

  it('exhibitor portal submit flow does not turn user-controlled portal fields into file paths', () => {
    const exhibitorPortal = readFileSync(new URL('../src/pages/ExhibitorPortal.tsx', import.meta.url), 'utf8');
    const publicApi = readFileSync(new URL('../src/publicApi.ts', import.meta.url), 'utf8');
    const server = readFileSync(new URL('../server/index.ts', import.meta.url), 'utf8');
    const submitRoute = server.match(/app\.post\('\/api\/public\/exhibitor-submit'[\s\S]*?\n\}\);/)?.[0] || '';

    assert.match(publicApi, /request<\{ ok: true; addedCount: number; signees: Partial<Signee>\[\] \}>\('\/public\/exhibitor-submit'/);
    assert.doesNotMatch(publicApi, /submitExhibitorPortal[\s\S]*`\$\{[^`]+eventId/);
    assert.doesNotMatch(exhibitorPortal, /path\.(join|resolve)|sendFile|writeFile|readFile/);
    assert.doesNotMatch(submitRoute, /path\.(join|resolve)|sendFile|writeFile|readFile|express\.static/);
    assert.match(submitRoute, /mergeExhibitorAttendees\(/);
    assert.match(submitRoute, /writeStateLocked\(conn, state\)/);
    assert.match(submitRoute, /res\.json\(\{ ok: true, addedCount, signees: addedSignees \}\)/);
  });

  it('public state strips large data images from settings responses', () => {
    const server = readFileSync(new URL('../server/index.ts', import.meta.url), 'utf8');
    const publicSettings = server.slice(server.indexOf('function publicSettings'), server.indexOf('const defaultState'));

    assert.match(server, /settings: stripImagesFromSettings\(publicSettings\(data\.settings\)\)/);
    assert.doesNotMatch(server, /settings: publicSettings\(data\.settings\)/);
    assert.doesNotMatch(publicSettings, /rateLimit(?:Login|Public|Write|Lookup)/);
  });

  it('public event shells do not expose exhibitor rosters before password verification', () => {
    const server = readFileSync(new URL('../server/index.ts', import.meta.url), 'utf8');
    const cachePolicy = readFileSync(new URL('../src/cachePrivacyPolicy.ts', import.meta.url), 'utf8');

    assert.match(server, /function publicEvent\(event: any\)[\s\S]*exhibitors: \[\]/);
    assert.match(cachePolicy, /function publicEvent\(event: any\)[\s\S]*exhibitors: \[\]/);
    assert.doesNotMatch(server, /exhibitors: Array\.isArray\(event\.exhibitors\)[\s\S]*maxAttendees: exh\.maxAttendees/);
  });

  it('auth exposes a current-user profile endpoint without returning passwords', () => {
    const server = readFileSync(new URL('../server/index.ts', import.meta.url), 'utf8');
    const meRoutes = server.slice(server.indexOf("app.get('/api/me'"), server.indexOf("app.get('/api/users'"));
    assert.match(server, /function safeUserProfile/);
    assert.match(server, /app\.get\('\/api\/me', requireAuth/);
    assert.match(server, /app\.put\('\/api\/me', requireAuth, rateLimitWrite/);
    assert.match(server, /avatar:\s*user\.avatar \|\| ''/);
    assert.match(server, /email:\s*user\.email \|\| ''/);
    assert.match(server, /res\.json\(\{ ok: true, role: user\.role, name: user\.name, perms: userPerms, id: user\.id, email: user\.email \|\| '', avatar: user\.avatar \|\| '' \}\)/);
    assert.doesNotMatch(server, /res\.json\(\{ ok: true, token,/);
    assert.doesNotMatch(meRoutes, /res\.json\([^)]*password/s);
  });

  it('authenticated requests refresh stored user role before authorization', () => {
    const server = readFileSync(new URL('../server/index.ts', import.meta.url), 'utf8');

    assert.match(server, /async function resolveAuthenticatedRequestUser\(decoded: DecodedToken\)/);
    assert.doesNotMatch(server, /decoded\.username === adminUser && decoded\.role === 'super_admin'/);
    assert.match(server, /const storedUser = resolveAuthenticatedUser\(users, decoded\);/);
    assert.match(server, /if \(!storedUser\) return false;/);
    assert.match(server, /role: storedUser\.role \|\| '',/);
    assert.match(server, /const refreshed = await resolveAuthenticatedRequestUser\(decoded\);/);
    assert.match(server, /\(req as any\)\.user = refreshed;/);
  });

  it('public ticket full-status admin bypass refreshes stored ticket permissions', () => {
    const server = readFileSync(new URL('../server/index.ts', import.meta.url), 'utf8');

    assert.match(server, /const decoded = verifyToken\(authHeader \|\| cookieToken\);[\s\S]*const refreshedAuthUser = decoded \? await resolveAuthenticatedRequestUser\(decoded\) : false;[\s\S]*const isAdminRole = !!refreshedAuthUser && hasAnyPermission\(refreshedAuthUser, \['tickets', 'scan'\]\);/);
    assert.doesNotMatch(server, /const isAdminRole = decoded && canReadTicketPhotoRole\(decoded\.role\);/);
  });

  it('SSE cookie fallback also refreshes the stored user before connecting', () => {
    const server = readFileSync(new URL('../server/index.ts', import.meta.url), 'utf8');

    assert.match(server, /const decoded = verifyToken\(authHeader \|\| cookieToken\);[\s\S]*if \(decoded\) user = await resolveAuthenticatedRequestUser\(decoded\);/);
    assert.doesNotMatch(server, /if \(decoded\) user = decoded;/);
  });

  it('header profile uses the current logged-in user instead of global admin settings', () => {
    const layout = readFileSync(new URL('../src/components/Layout.tsx', import.meta.url), 'utf8');
    assert.match(layout, /function readStoredProfile/);
    assert.match(layout, /localStorage\.getItem\('userAvatar'\)/);
    assert.match(layout, /localStorage\.getItem\('userEmail'\)/);
    assert.doesNotMatch(layout, /useState\(systemSettings\.adminAvatar\)/);
    assert.doesNotMatch(layout, /setAdminAvatar\(systemSettings\.adminAvatar\)/);
    assert.match(layout, /await apiLogout\(\);\s*navigate\(systemSettings\.loginPath\);/);
  });

  it('header transient panels do not block each other', () => {
    const layout = readFileSync(new URL('../src/components/Layout.tsx', import.meta.url), 'utf8');
    assert.match(layout, /showSearchDropdown \|\| showMobileMenu \|\| showNotifications/);
    assert.match(layout, /setShowNotifications\(false\);[\s\S]*setShowSearchDropdown\(value\.trim\(\)\.length > 0\)/);
    assert.match(layout, /setShowSearchDropdown\(false\);[\s\S]*setShowNotifications\(!showNotifications\)/);
    assert.match(layout, /showNotifications \? 'bg-slate-200 z-\[130\]'/);
  });

  it('header closes stale transient panels when navigating or opening another panel', () => {
    const layout = readFileSync(new URL('../src/components/Layout.tsx', import.meta.url), 'utf8');
    assert.match(layout, /setShowMobileMenu\(false\);\s*setShowSearchDropdown\(false\);\s*setShowNotifications\(false\);/);
    assert.match(layout, /setShowSearchDropdown\(false\);\s*setShowNotifications\(false\);\s*setShowMobileMenu\(!showMobileMenu\)/);
    assert.match(layout, /setShowSearchDropdown\(false\);\s*setShowMobileMenu\(false\);\s*setShowNotifications\(!showNotifications\)/);
    assert.match(layout, /onFocus=\{\(\) => \{ if \(searchQuery\.trim\(\)\) \{ setShowNotifications\(false\); setShowSearchDropdown\(true\); \} \}\}/);
  });

  it('profile modal saves the current user through the self profile API only', () => {
    const profileModal = readFileSync(new URL('../src/components/ProfileModal.tsx', import.meta.url), 'utf8');
    assert.match(profileModal, /fetchMe/);
    assert.match(profileModal, /saveMe/);
    assert.doesNotMatch(profileModal, /fetchUsers/);
    assert.doesNotMatch(profileModal, /saveUsers/);
    assert.doesNotMatch(profileModal, /systemSettings\.adminAvatar\s*=/);
    assert.match(profileModal, /import toast from 'react-hot-toast'/);
    assert.match(profileModal, /const \[saving, setSaving\] = useState\(false\)/);
    assert.match(profileModal, /toast\.error\('保存个人资料失败，请稍后重试'\)/);
    assert.match(profileModal, /disabled=\{loading \|\| saving\}/);
  });

  it('member avatar editing is component-state scoped and cannot reuse stale window data', () => {
    const settingsPage = readFileSync(new URL('../src/pages/Settings.tsx', import.meta.url), 'utf8');
    assert.match(settingsPage, /const \[userAvatarDraft, setUserAvatarDraft\] = useState/);
    assert.doesNotMatch(settingsPage, /__userAvatarData/);
    assert.doesNotMatch(settingsPage, /document\.getElementById\('avatar_preview'\)/);
    assert.match(settingsPage, /avatar: userAvatarDraft \|\| newUsers\[index\]\.avatar \|\| ''/);
  });

  it('member management refreshes the header profile when editing the current user', () => {
    const api = readFileSync(new URL('../src/api.ts', import.meta.url), 'utf8');
    const settingsPage = readFileSync(new URL('../src/pages/Settings.tsx', import.meta.url), 'utf8');
    assert.match(api, /export function storeUserProfile/);
    assert.match(api, /storeUserProfile\(result\)/);
    assert.match(api, /storeUserProfile\(saved\)/);
    assert.match(settingsPage, /storeUserProfile/);
    assert.match(settingsPage, /String\(user\.id\) === localStorage\.getItem\('userId'\)/);
    assert.match(settingsPage, /updatedCurrentUser = updatedUser/);
    assert.match(settingsPage, /if \(updatedCurrentUser\) syncCurrentUserProfile\(updatedCurrentUser\);/);
  });

  it('member management only reports success after user saves persist', () => {
    const settingsPage = readFileSync(new URL('../src/pages/Settings.tsx', import.meta.url), 'utf8');
    assert.match(settingsPage, /const persistUsers = async \(newUsers: any\[\]\) =>/);
    assert.match(settingsPage, /const previousUsers = users;/);
    assert.match(settingsPage, /await saveUsers\(newUsers\);/);
    assert.match(settingsPage, /setUsers\(previousUsers\);[\s\S]*toast\.error\('保存用户失败'\);[\s\S]*return false;/);
    assert.doesNotMatch(settingsPage, /persistUsers\(filtered\);\s*toast\.success\('删除成功'\)/);
    assert.match(settingsPage, /if \(await persistUsers\(filtered\)\) {\s*toast\.success\('删除成功'\);/);
    assert.match(settingsPage, /const persisted = await persistUsers\(newUsers\);\s*if \(!persisted\) return;/);
    assert.match(settingsPage, /if \(updatedCurrentUser\) syncCurrentUserProfile\(updatedCurrentUser\);/);
  });

  it('custom member permissions remain authoritative on the server', () => {
    const settingsPage = readFileSync(new URL('../src/pages/Settings.tsx', import.meta.url), 'utf8');
    const server = readFileSync(new URL('../server/index.ts', import.meta.url), 'utf8');

    assert.match(settingsPage, /function resolveRoleFromPermissions\(role: string, perms: string\[\]\)/);
    assert.match(settingsPage, /if \(role !== '__custom__'\) return role;/);
    assert.match(settingsPage, /permissions: perms/);
    assert.match(server, /permissions: effectivePermissions\(\{/);
    assert.match(server, /hasPermission\(user, 'users'\)/);
    assert.match(server, /stateWritePermissions\(access\)/);
    assert.doesNotMatch(server, /user\.role !== 'super_admin'/);
  });

  it('scan command failures are visible to the operator', () => {
    const scanPage = readFileSync(new URL('../src/pages/Scan.tsx', import.meta.url), 'utf8');
    const ticketsPage = readFileSync(new URL('../src/pages/Tickets.tsx', import.meta.url), 'utf8');
    assert.match(scanPage, /import toast from 'react-hot-toast'/);
    assert.match(scanPage, /import \{[^}]*request[^}]*\} from '\.\.\/api'/);
    assert.match(scanPage, /'\/check-ins\/tickets'/);
    assert.match(scanPage, /applyTicketCheckInResult\(result\.record, result\.ticket\)/);
    assert.doesNotMatch(scanPage, /verifyRecordsData\.unshift\(result\.record\)/);
    assert.match(ticketsPage, /applyTicketCheckInResult\(result\.record, result\.ticket\)/);
    assert.doesNotMatch(ticketsPage, /verifyRecordsData\.unshift\(result\.record\)/);
    assert.match(scanPage, /toast\.error\(error\?\.message \|\| '核销失败，请刷新二维码后重试'\)/);
  });

  it('admin mutation pages rollback local state and pending delete markers on save failure', () => {
    const api = readFileSync(new URL('../src/api.ts', import.meta.url), 'utf8');
    const eventsPage = readFileSync(new URL('../src/pages/Events.tsx', import.meta.url), 'utf8');
    const ticketsPage = readFileSync(new URL('../src/pages/Tickets.tsx', import.meta.url), 'utf8');
    const signInPage = readFileSync(new URL('../src/pages/SignInManagement.tsx', import.meta.url), 'utf8');

    assert.match(api, /export function snapshotDeletedIds\(\)/);
    assert.match(api, /export function restoreDeletedIds\(snapshot: Record<string, string\[\]>\)/);

    for (const page of [eventsPage, ticketsPage, signInPage]) {
      assert.match(page, /snapshotDeletedIds/);
      assert.match(page, /restoreDeletedIds/);
      assert.match(page, /const deletedSnapshot = snapshotDeletedIds\(\);/);
      assert.match(page, /restoreDeletedIds\(deletedSnapshot\);/);
      assert.match(page, /toast\.error\('保存失败，请检查网络'\)/);
    }

    assert.match(eventsPage, /finally\s*{\s*setSubmitting\(false\);/);
    assert.match(ticketsPage, /catch\s*{\s*ticketsData\.splice\(0, ticketsData\.length, \.\.\.prevTickets\);[\s\S]*toast\.error\('保存失败，请检查网络'\);/);
    assert.match(signInPage, /catch\s*{\s*signeesData\.splice\(0, signeesData\.length, \.\.\.prevSignees\);[\s\S]*toast\.error\('保存失败，请检查网络'\);/);
  });

  it('branding image uploads preserve newer title and settings edits', () => {
    const settingsPage = readFileSync(new URL('../src/pages/Settings.tsx', import.meta.url), 'utf8');

    assert.match(settingsPage, /const handleSettingsImageUpload = async/);
    assert.match(settingsPage, /prepareImageUpload\(file, \{ preserveTransparency: true \}\)/);
    assert.match(settingsPage, /setSettings\(current\s*=>\s*\(\{\s*\.\.\.current, \[key\]: image/);
    assert.match(settingsPage, /handleSettingsImageUpload\(event, 'systemLogo'\)/);
    assert.match(settingsPage, /handleSettingsImageUpload\(event, 'systemFavicon'\)/);
    assert.doesNotMatch(settingsPage, /new FileReader\(\)/);
  });

  it('async attendee and ticket photo uploads preserve newer form edits', () => {
    const signInPage = readFileSync(new URL('../src/pages/SignInManagement.tsx', import.meta.url), 'utf8');
    const ticketsPage = readFileSync(new URL('../src/pages/Tickets.tsx', import.meta.url), 'utf8');

    assert.doesNotMatch(signInPage, /setNewUser\(\{\.\.\.newUser, photo:/);
    assert.match(signInPage, /setNewUser\(current\s*=>\s*\(\{\s*\.\.\.current,\s*photo\s*\}\)\)/);
    assert.match(signInPage, /\.\.\.\(newUser\.photo \? \{ photo: newUser\.photo \} : \{\}\)/);
    assert.doesNotMatch(ticketsPage, /setNewTicket\(\{\.\.\.newTicket, photo:/);
    assert.doesNotMatch(ticketsPage, /setEditForm\(\{\.\.\.editForm, photo:/);
    assert.match(ticketsPage, /setNewTicket\(current\s*=>\s*\(\{\s*\.\.\.current,\s*photo\s*\}\)\)/);
    assert.match(ticketsPage, /setEditForm\(current\s*=>\s*\(\{\s*\.\.\.current,\s*photo\s*\}\s+as any\)\)/);
    for (const page of [signInPage, ticketsPage]) {
      assert.match(page, /prepareImageUpload\(file\)/);
      assert.doesNotMatch(page, /new FileReader\(\)/);
    }
  });

  it('ticket photo refreshes cannot reuse stale blobs or persist browser-only URLs', () => {
    const imageLoader = readFileSync(new URL('../src/imageLoader.ts', import.meta.url), 'utf8');
    const ticketsPage = readFileSync(new URL('../src/pages/Tickets.tsx', import.meta.url), 'utf8');
    const scanPage = readFileSync(new URL('../src/pages/Scan.tsx', import.meta.url), 'utf8');
    const server = readFileSync(new URL('../server/index.ts', import.meta.url), 'utf8');

    assert.match(imageLoader, /export function invalidateTicketPhotoCache\(ticketId\?: string\)/);
    assert.match(ticketsPage, /invalidateTicketPhotoCache/);
    assert.match(scanPage, /invalidateTicketPhotoCache/);
    assert.doesNotMatch(ticketsPage, /photo:\s*photoUrls\[t\.id\]\s*\|\|/);
    assert.doesNotMatch(ticketsPage, /photoUrls\[t\.id\]\s*\|\|\s*t\.photo/);
    assert.doesNotMatch(ticketsPage, /photo:\s*t\.photo \|\| ''/);
    assert.match(ticketsPage, /editPhotoMode === 'delete'\s*\? null/);
    assert.equal((server.match(/mergeTicketPhoto\(inc\.photo, ex\.photo\)/g) || []).length, 2);
  });

  it('settings live refresh preserves an unsaved local draft', () => {
    const settingsPage = readFileSync(new URL('../src/pages/Settings.tsx', import.meta.url), 'utf8');

    assert.doesNotMatch(settingsPage, /const sync = \(\) => setSettings\(\{ \.\.\.systemSettings \}\)/);
    assert.match(settingsPage, /settingsBaselineRef/);
    assert.match(settingsPage, /reconcileSettingsDraft/);
  });

  it('ticket photo cache invalidation is limited to remote photo-capable updates', () => {
    const api = readFileSync(new URL('../src/api.ts', import.meta.url), 'utf8');
    const liveRefresh = readFileSync(new URL('../src/utils/liveRefresh.ts', import.meta.url), 'utf8');
    const ticketsPage = readFileSync(new URL('../src/pages/Tickets.tsx', import.meta.url), 'utf8');
    const scanPage = readFileSync(new URL('../src/pages/Scan.tsx', import.meta.url), 'utf8');

    assert.match(api, /new CustomEvent\('system-settings-changed', \{ detail: \{ source/);
    assert.match(liveRefresh, /export function shouldRefreshTicketPhotos/);
    assert.match(ticketsPage, /useLiveRefresh\(\(event\) => \{[\s\S]*shouldRefreshTicketPhotos\(event\)/);
    assert.match(scanPage, /useLiveRefresh\(\(event\) => \{[\s\S]*shouldRefreshTicketPhotos\(event\)/);
  });

  it('guest ticket restoration uses an expiring token and refetches the protected photo', () => {
    const guestPortal = readFileSync(new URL('../src/pages/GuestPortal.tsx', import.meta.url), 'utf8');
    const publicApi = readFileSync(new URL('../src/publicApi.ts', import.meta.url), 'utf8');
    const imageLoader = readFileSync(new URL('../src/imageLoader.ts', import.meta.url), 'utf8');

    assert.match(guestPortal, /readGuestTicketSession\(eventId/);
    assert.match(guestPortal, /storeGuestTicketSession/);
    assert.match(guestPortal, /clearGuestTicketSession\(eventId/);
    assert.match(guestPortal, /loadTicketPhoto\(ticketId, \{ ticketAccessToken/);
    assert.match(guestPortal, /fetchTicketQr\(\{ ticketId, ticketAccessToken \}\)/);
    assert.match(guestPortal, /checkTicketStatus\(ticketId, \{ ticketAccessToken \}\)/);
    assert.doesNotMatch(guestPortal, /localStorage\.setItem/);
    assert.match(publicApi, /ticketAccessToken/);
    assert.match(imageLoader, /ticketAccessToken/);
  });
});
