import cors from 'cors';
import compression from 'compression';
import crypto from 'crypto';
import bcrypt from 'bcryptjs';
import { normalizeLoginInput } from './authInputPolicy.js';
import { isAllowedImageDataUrl } from './imageDataPolicy.js';
import { mergeSettingsImageReferences } from './settingsImageMergePolicy.js';
import { isValidIdentity, normalizeIdentity } from './identityPolicy.js';
import { eventBusinessDate } from './eventDatePolicy.js';
import { clientErrorResponse } from './errorResponsePolicy.js';

async function checkUserPassword(plaintext: string, stored: string | undefined | null): Promise<boolean> {
  if (!stored) return false;
  if (stored.startsWith('$2a$') || stored.startsWith('$2b$')) return bcrypt.compare(plaintext, stored);
  return stored === plaintext;
}
async function hashPassword(plaintext: string): Promise<string> { return bcrypt.hash(plaintext, 10); }

import dotenv from 'dotenv';
import cookieParser from 'cookie-parser';
import express from 'express';
import mysql from 'mysql2/promise';
import { hashInitialAdminPassword, verifyAdminPassword } from './adminPasswordPolicy.js';
import { findUserForToken, resolveAuthenticatedUser } from './authenticatedUserPolicy.js';
import {
  isAllowedAvatarReference,
  isAllowedStoredImageReference,
  isAllowedTicketPhotoReference,
  protectedTicketPhotoFilename,
  protectedTicketPhotoReference,
} from './imageReferencePolicy.js';
import { createAuditStore } from './auditStore.js';
import { ExhibitorSubmissionError, mergeExhibitorAttendees, validIdType, validPhone } from './exhibitorSubmission.js';
import { applySecurityHeaders, isInternalSettingsPreviewRequest } from './httpSecurity.js';
import { registerImageRoutes } from './imageRoutes.js';
import { createImageStorage } from './imageStorage.js';
import { persistUserAvatar } from './userAvatarStorage.js';
import { createOriginPolicy } from './originPolicy.js';
import {
  assertGuestTicketCanBeCreated,
  canCreateGuestTicket,
  createUniqueTicketNumber,
  GuestTicketCreationError,
} from './publicTicketPolicy.js';
import { createRateLimiter, normalizeRateLimitSetting, rateLimitKey, rateLimitSubjectKey } from './rateLimit.js';
import { sanitizeLogPath } from './requestLogPolicy.js';
import {
  canAccessOperationalTelemetry,
  canReadState,
  canWriteVerifyRecord,
  stateWritePermissions,
} from './stateAccessPolicy.js';
import { filterStateForRole } from './stateReadPolicy.js';
import { hasMatchingStateVersion, isStaleWrite, mergeAdminCollection, mergeScopedAdminCollection } from './stateMerge.js';
import { createWebServer } from './staticWeb.js';
import { nextSessionVersion, normalizeSessionVersion } from './sessionVersionPolicy.js';
import { canReadFullTicketStatus, canReadTicketStatus, hasTicketPhotoProof, mergeTicketPhoto } from './ticketPhotoPolicy.js';
import { ticketCooldownEndsAt } from './ticketCooldownPolicy.js';
import { createTicketQrToken, isCurrentTicketQrToken, ticketQrAutoRefreshEnabled, ticketQrRefreshTiming } from './ticketQrPolicy.js';
import { checkInTicket, reviseTicketEntry } from './ticketCheckinPolicy.js';
import { createGuestTicketAccessToken, guestTicketSessionMinutes, verifyGuestTicketAccessToken } from './guestTicketSessionPolicy.js';
import { requestIp } from './requestIpPolicy.js';
import { applyAuthenticatedResponsePrivacy } from './authenticatedResponsePolicy.js';
import { applySensitivePublicResponsePrivacy } from './sensitivePublicResponsePolicy.js';
import { invalidateUserSession } from './logoutSessionPolicy.js';
import { mergeTicketAccessVersion, normalizeTicketAccessVersion } from './ticketAccessVersionPolicy.js';
import { ensureTicketVerifyCode } from './ticketVerificationCodePolicy.js';
import { cascadeDeletedEventData } from './eventCascadePolicy.js';
import {
  hashBusinessPassword,
  isAesEncrypted,
  isBcryptHash,
  isBusinessPasswordMask,
  isRecoverableBusinessPassword,
  migrateBusinessPassword,
  normalizeIncomingBusinessPassword,
  redactBusinessPassword,
  verifyBusinessPassword,
} from './businessPasswordPolicy.js';
import { createRecoverableBusinessPasswordCipher } from './recoverableBusinessPassword.js';
import { summarizeRequestMetrics } from './requestMetricsPolicy.js';
import { effectivePermissions, hasAnyPermission, hasPermission } from './permissionPolicy.js';
import {
  orphanedProtectedPhotoFilenames,
  orphanedStoredImageFilenames,
} from './imageReferenceCleanupPolicy.js';
import {
  cleanupExpiredVerifyRecordsFromState,
  deleteVerifyRecordFromState,
  VerifyRecordCleanupError,
} from './verifyRecordCleanupService.js';
import {
  applyExhibitorOwnership,
  assertExhibitorDeletesAllowed,
  ExhibitorOwnershipError,
} from './exhibitorOwnershipPolicy.js';
import {
  ExhibitorImportError,
  prepareExhibitorImport,
} from './exhibitorImportPolicy.js';
import {
  deleteExhibitorsFromState,
  ExhibitorBulkDeleteError,
} from './exhibitorBulkDeletePolicy.js';
import { createTencentIdentityVerificationProvider } from './tencentIdentityVerificationProvider.js';
import { createDisabledIdentityVerificationProvider } from './identityVerificationProvider.js';
import { createIdentityVerificationService } from './identityVerificationService.js';
import {
  applyEventIdentityVerificationControl,
  createIdentityVerificationMetadataMatcher,
  enforceIdentityVerificationForStateWrite,
  identityVerificationMetadataFromReceipts,
} from './identityVerificationWritePolicy.js';
import {
  createAuthenticatedIdentityVerificationHandler,
  createExhibitorIdentityVerificationHandler,
} from './identityVerificationRoutes.js';
import { identityVerificationActorBindingForSession } from './identityVerificationReceipt.js';
import {
  canManageIdentityVerification,
  identityVerificationConfigurationStatus,
} from './identityVerificationConfiguration.js';
import {
  createIdentityVerificationSecretCipher,
  createIdentityVerificationSecretStore,
  generateIdentityVerificationReceiptSecret,
  identityVerificationSecretFailureCode,
  normalizeIdentityVerificationSecretUpdate,
  resolveIdentityVerificationSecrets,
  type IdentityVerificationManagedSecrets,
} from './identityVerificationManagedSecrets.js';
import {
  createTonggaoSecretCipher,
  createTonggaoSecretStore,
  type TonggaoManagedSecrets,
} from './tonggaoManagedSecrets.js';
import { createTonggaoStore } from './tonggaoStore.js';
import { createTonggaoAccessProvider } from './tonggaoProvider.js';
import { createTonggaoService } from './tonggaoService.js';
import { registerTonggaoRoutes } from './tonggaoRoutes.js';
import { registerTonggaoFaceRoutes, tonggaoFaceAssetUrl } from './tonggaoFaceRoutes.js';
import { tonggaoRelevantStateChanged } from './tonggaoPolicy.js';
import { repairMissingExhibitorBadgeNumbers } from '../shared/exhibitorBadgePolicy.js';

dotenv.config();

const businessPasswordEncryptionKey = process.env.BUSINESS_PASSWORD_ENCRYPTION_KEY || '';
const businessPasswordCipher = (() => {
  const key = businessPasswordEncryptionKey;
  if (!key) {
    if (process.env.NODE_ENV === 'production') {
      throw new Error('BUSINESS_PASSWORD_ENCRYPTION_KEY must be configured in production');
    }
    return null;
  }
  return createRecoverableBusinessPasswordCipher(key);
})();

const identityVerificationSecretCipher = businessPasswordEncryptionKey
  ? createIdentityVerificationSecretCipher(businessPasswordEncryptionKey)
  : null;

const tonggaoSecretCipher = businessPasswordEncryptionKey
  ? createTonggaoSecretCipher(businessPasswordEncryptionKey)
  : null;

function decryptStoredBusinessPassword(ciphertext: string): string | null {
  if (isRecoverableBusinessPassword(ciphertext)) return businessPasswordCipher?.decrypt(ciphertext) || null;
  return decryptText(ciphertext);
}

function encryptBusinessPassword(plaintext: string): string {
  if (!businessPasswordCipher) throw new Error('Business password encryption is not configured');
  return businessPasswordCipher.encrypt(plaintext);
}

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1); // Trust first proxy (openresty) for correct client IP
app.use(compression());
const port = Number(process.env.API_PORT || 60021);

const originPolicy = createOriginPolicy(process.env.CORS_ORIGIN);

app.use(cors((req, callback) => {
  const origin = req.headers.origin;
  callback(null, originPolicy.corsOptions(origin, req.headers.host));
}));
app.use((req, res, next) => {
  const origin = req.headers.origin;
  if (originPolicy.isAllowed(origin, req.headers.host)) {
    next();
    return;
  }
  res.status(403).json({ error: 'Forbidden origin' });
});
app.use(cookieParser());
app.use(express.json({ limit: '10mb' }));
app.use((req, res, next) => {
  applySecurityHeaders(res, {
    allowSameOriginFrame: isInternalSettingsPreviewRequest(req),
  });
  next();
});

// Handle CORS preflight for all API routes
app.options('/api/*', (req, res) => {
  const origin = req.headers.origin;
  if (origin && originPolicy.isAllowed(origin, req.headers.host)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Access-Control-Allow-Credentials', 'true');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type, X-Base-Version');
    res.setHeader('Access-Control-Max-Age', '86400');
    res.status(204).end();
    return;
  }
  res.status(204).end();
});

// --- API request logging ---
interface ApiLogEntry {
  id: string;
  method: string;
  path: string;
  status: number;
  duration: number;
  timestamp: string;
  reqSize: string;
  resSize: string;
}

const apiLogs: ApiLogEntry[] = [];
const MAX_LOGS = 500;

const MAX_AUDIT = 1000;
const auditStore = createAuditStore(MAX_AUDIT);
function addAudit(action: string, detail: string, user?: string) {
  auditStore.add({ id: `${Date.now()}-${crypto.randomBytes(4).toString('hex')}`, time: new Date().toISOString(), action, detail, user: user || '系统' });
  // Persist to database async (fire-and-forget)
  pool.query('INSERT INTO audit_log (action, detail, user, created_at) VALUES (?, ?, ?, NOW())', [action, detail, user || '系统']).catch((err: any) => { console.error('Audit log insert failed', err); });
}

app.use((req, res, next) => {
  const start = Date.now();
  const reqSize = req.headers['content-length'] ? `${(Number(req.headers['content-length']) / 1024).toFixed(1)} KB` : '0 KB';

  const originalEnd = res.end.bind(res);
  res.end = function (...args: any[]) {
    const duration = Date.now() - start;
    const resSizeHeader = res.getHeader('content-length');
    const resSize = resSizeHeader ? `${(Number(resSizeHeader) / 1024).toFixed(1)} KB` : '0 KB';

    apiLogs.unshift({
      id: `${Date.now()}-${crypto.randomBytes(4).toString('hex')}`,
      method: req.method,
      path: sanitizeLogPath(req.originalUrl || req.url),
      status: res.statusCode,
      duration,
      timestamp: new Date().toISOString(),
      reqSize,
      resSize,
    });
    if (apiLogs.length > MAX_LOGS) apiLogs.length = MAX_LOGS;

    return originalEnd(...args);
  } as typeof res.end;

  next();
});

async function warnDefaultPassword(users: any[]) {
  for (const u of users as any[]) {
    if (u.id === 'admin-1' && u.password) {
      const match = u.password.startsWith('$2b$') || u.password.startsWith('$2a$')
        ? await bcrypt.compare('password', u.password)
        : u.password === 'password';
      if (match) console.warn('⚠️  SECURITY: Default admin password still active. Change it in Settings → Users.');
      return;
    }
  }
}

const sessionSecret = (() => {
  const s = process.env.SESSION_SECRET;
  const isProduction = process.env.NODE_ENV === 'production';
  if (isProduction && (!s || s === 'password' || s.length < 32)) {
    console.error('FATAL: SESSION_SECRET must be at least 32 characters in production');
    process.exit(1);
  }
  if (s) return s;
  console.warn('⚠️  SECURITY: SESSION_SECRET not set. Tokens will be invalidated on restart.');
  return (process.env.ADMIN_PASSWORD && process.env.ADMIN_PASSWORD.length >= 16 ? process.env.ADMIN_PASSWORD : crypto.randomBytes(32).toString('base64url'));
})();

const identityVerificationEnvironmentSecrets: IdentityVerificationManagedSecrets = {
  secretId: process.env.TENCENTCLOUD_SECRET_ID || '',
  secretKey: process.env.TENCENTCLOUD_SECRET_KEY || '',
  receiptSecret: process.env.IDENTITY_VERIFICATION_RECEIPT_SECRET || '',
};
let identityVerificationManagedSecrets: IdentityVerificationManagedSecrets | null = null;
let resolvedIdentityVerificationSecrets = resolveIdentityVerificationSecrets({
  managed: identityVerificationManagedSecrets,
  environment: identityVerificationEnvironmentSecrets,
});
let identityVerificationServiceImplementation = createIdentityVerificationService({
  provider: createDisabledIdentityVerificationProvider(),
  receiptSecret: resolvedIdentityVerificationSecrets.receiptSecret,
});

function rebuildIdentityVerificationRuntime(managed: IdentityVerificationManagedSecrets | null) {
  identityVerificationManagedSecrets = managed;
  resolvedIdentityVerificationSecrets = resolveIdentityVerificationSecrets({
    managed,
    environment: identityVerificationEnvironmentSecrets,
  });
  const provider = createTencentIdentityVerificationProvider({
    secretId: resolvedIdentityVerificationSecrets.secretId,
    secretKey: resolvedIdentityVerificationSecrets.secretKey,
    region: process.env.TENCENTCLOUD_FACEID_REGION,
    endpoint: process.env.TENCENTCLOUD_FACEID_ENDPOINT,
  });
  identityVerificationServiceImplementation = createIdentityVerificationService({
    provider: resolvedIdentityVerificationSecrets.configured
      ? provider
      : createDisabledIdentityVerificationProvider(),
    receiptSecret: resolvedIdentityVerificationSecrets.receiptSecret,
  });
}

rebuildIdentityVerificationRuntime(null);

const identityVerificationService = {
  verifySubjects(input: Parameters<typeof identityVerificationServiceImplementation.verifySubjects>[0]) {
    return identityVerificationServiceImplementation.verifySubjects(input);
  },
};

function currentIdentityVerificationReceiptSecret(): string {
  return resolvedIdentityVerificationSecrets.receiptSecret;
}

function identityVerificationRuntimeConfigured(): boolean {
  return resolvedIdentityVerificationSecrets.configured;
}

function currentIdentityVerificationConfigurationStatus() {
  return identityVerificationConfigurationStatus({
    credentialsConfigured: Boolean(
      resolvedIdentityVerificationSecrets.secretId && resolvedIdentityVerificationSecrets.secretKey
    ),
    receiptSecretConfigured: Buffer.byteLength(resolvedIdentityVerificationSecrets.receiptSecret) >= 32,
    credentialsManaged: resolvedIdentityVerificationSecrets.credentialsManaged,
    receiptSecretManaged: resolvedIdentityVerificationSecrets.receiptSecretManaged,
  });
}

function getAesKey() { return crypto.createHash('sha256').update(sessionSecret).digest(); }
function decryptText(ciphertext: string): string | null {
  if (!ciphertext.startsWith('aes:')) return null;
  try {
    const parts = ciphertext.split(':');
    if (parts.length !== 4) return null;
    const iv = Buffer.from(parts[1], 'base64');
    const tag = Buffer.from(parts[2], 'base64');
    const decipher = crypto.createDecipheriv('aes-256-gcm', getAesKey(), iv);
    decipher.setAuthTag(tag);
    let dec = decipher.update(parts[3], 'base64', 'utf8');
    dec += decipher.final('utf8');
    return dec;
  } catch { return null; }
}
if (sessionSecret === 'password' || sessionSecret.length < 16) {
  console.warn('⚠️  SECURITY: SESSION_SECRET is weak or not set. Set a long random string via environment variable.');
}
if (process.env.NODE_ENV === 'production' && sessionSecret.length < 24) {
  console.warn('⚠️  SESSION_SECRET is too short (' + sessionSecret.length + ' chars). Use at least 24 characters in production.');
}

function sign(payload: string) {
  return crypto.createHmac('sha256', sessionSecret).update(payload).digest('base64url');
}

function computeVerifyCode(ticketId: string): string {
  return crypto.createHmac('sha256', sessionSecret).update('qr:' + ticketId).digest('hex').slice(0, 8);
}

function ticketQrRefreshSeconds(settings: any): number {
  return Math.max(Number(settings?.qrCodeRefreshInterval) || 10, 5);
}

function guestTicketAccessClaims(ticket: any, ticketAccessToken: unknown) {
  const claims = verifyGuestTicketAccessToken(sessionSecret, ticketAccessToken);
  if (!claims || claims.ticketId !== ticket?.id || claims.eventId !== ticket?.eventId
    || claims.accessVersion !== normalizeTicketAccessVersion(ticket?.accessVersion)) return null;
  return claims;
}

function isExpiryPassed(value: unknown, now = Date.now()) {
  if (typeof value !== 'string' || !value.trim()) return false;
  const text = value.trim();
  const normalized = /^\d{4}-\d{2}-\d{2}$/.test(text)
    ? `${text}T23:59:59.999+08:00`
    : /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(text) && !/(?:Z|[+-]\d{2}:?\d{2})$/.test(text)
      ? `${text}+08:00`
      : text;
  const expiry = new Date(normalized).getTime();
  return Number.isFinite(expiry) && expiry < now;
}

function createToken(username: string, role?: string, userId?: string, sessionVersion?: unknown) {
  const payload = Buffer.from(JSON.stringify({
    username,
    role: role || '',
    userId: userId || '',
    sv: normalizeSessionVersion(sessionVersion),
    exp: Date.now() + 1000 * 60 * 60 * 8, // 8 hours
  })).toString('base64url');
  return `${payload}.${sign(payload)}`;
}

type DecodedToken = { username: string; role?: string; userId?: string; sv?: unknown };

function verifyToken(token?: string): DecodedToken | false {
  if (!token || !token.includes('.')) return false;
  const [payload, signature] = token.split('.');
  const expected = sign(payload);
  const signatureBuffer = Buffer.from(signature);
  const expectedBuffer = Buffer.from(expected);
  if (signatureBuffer.length !== expectedBuffer.length) return false;
  if (!crypto.timingSafeEqual(signatureBuffer, expectedBuffer)) return false;
  try {
    const data = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    if (typeof data.exp !== 'number' || data.exp <= Date.now()) return false;
    if (typeof data.username !== 'string') return false;
    return { username: data.username, role: typeof data.role === 'string' ? data.role : '', userId: typeof data.userId === 'string' ? data.userId : '', sv: data.sv };
  } catch {
    return false;
  }
}

async function resolveAuthenticatedRequestUser(decoded: DecodedToken) {
  const state = await readState();
  const users = Array.isArray(state.users) ? state.users : [];
  const storedUser = resolveAuthenticatedUser(users, decoded);
  if (!storedUser) return false;
  return {
    username: storedUser.name || storedUser.phone || storedUser.email || decoded.username,
    role: storedUser.role || '',
    permissions: effectivePermissions({
      role: storedUser.role || '',
      permissions: storedUser.permissions,
    }),
    userId: storedUser.id !== undefined && storedUser.id !== null ? String(storedUser.id) : '',
    sv: normalizeSessionVersion(storedUser.sessionVersion),
  };
}

async function requireAuth(req: express.Request, res: express.Response, next: express.NextFunction) {
  const authHeader = req.headers.authorization?.replace(/^Bearer\s+/i, '');
  const cookieToken = req.cookies?.token;
  const token = authHeader || cookieToken;
  const decoded = verifyToken(token);
  if (!decoded) {
    res.status(401).json({ error: 'Unauthorized' });
    return;
  }
  try {
    const refreshed = await resolveAuthenticatedRequestUser(decoded);
    if (!refreshed) {
      res.status(401).json({ error: 'Unauthorized' });
      return;
    }
    (req as any).user = refreshed;
    applyAuthenticatedResponsePrivacy(res);
    next();
  } catch (err) {
    next(err);
  }
}

function rateLimitWrite(req: express.Request, res: express.Response, next: express.NextFunction) {
  const ip = ipFromReq(req);
  if (!checkRate(ip, cachedRateSettings.write, 60000, 'write')) { res.status(429).json({ error: "请求过于频繁" }); return; }
  next();
}

const IDENTITY_VERIFICATION_SUBJECT_LIMIT = 1_100;
const IDENTITY_VERIFICATION_SUBJECT_WINDOW_MS = 10 * 60_000;
function rateLimitIdentityVerificationSubjects(req: express.Request, res: express.Response, next: express.NextFunction) {
  const subjects = Array.isArray(req.body?.subjects) ? req.body.subjects : [];
  const weight = Math.max(1, Math.min(50, subjects.length));
  const ip = ipFromReq(req);
  const userId = String((req as any).user?.userId || '').trim();
  const actorKey = rateLimitSubjectKey(
    'identity-verification-actor',
    userId ? `user:${userId}` : `ip:${ip}`,
  );
  const ipKey = rateLimitSubjectKey('identity-verification-ip', ip);
  const now = Date.now();
  const actorAllowed = rateLimiter.check(
    actorKey,
    IDENTITY_VERIFICATION_SUBJECT_LIMIT,
    IDENTITY_VERIFICATION_SUBJECT_WINDOW_MS,
    now,
    weight,
  );
  const ipAllowed = rateLimiter.check(
    ipKey,
    IDENTITY_VERIFICATION_SUBJECT_LIMIT * 2,
    IDENTITY_VERIFICATION_SUBJECT_WINDOW_MS,
    now,
    weight,
  );
  if (!actorAllowed || !ipAllowed) {
    res.status(429).json({ error: '身份核验数量过多，请稍后再试' });
    return;
  }
  next();
}

function requireAdmin(req: express.Request, res: express.Response, next: express.NextFunction) {
  const user = (req as any).user;
  if (!user || !hasAnyPermission(user, ['settings', 'events', 'sign_in', 'tickets', 'data_cleaning'])) {
    res.status(403).json({ error: 'Forbidden: admin access required' });
    return;
  }
  next();
}

function requireIdentityVerificationManagement(req: express.Request, res: express.Response, next: express.NextFunction) {
  if (!canManageIdentityVerification((req as any).user)) {
    res.status(403).json({ error: 'Forbidden: super-administrator access required' });
    return;
  }
  next();
}

function requireStateRead(req: express.Request, res: express.Response, next: express.NextFunction) {
  if (!canReadState((req as any).user)) {
    res.status(403).json({ error: 'Forbidden: state read access required' });
    return;
  }
  next();
}

function requireTicketCheckIn(req: express.Request, res: express.Response, next: express.NextFunction) {
  const user = (req as any).user;
  if (!user || !hasAnyPermission(user, ['tickets', 'scan'])) {
    res.status(403).json({ error: 'Forbidden: ticket check-in access required' });
    return;
  }
  next();
}

function requireTicketEntryRevision(req: express.Request, res: express.Response, next: express.NextFunction) {
  if (!hasPermission((req as any).user, 'tickets')) {
    res.status(403).json({ error: 'Forbidden: ticket administration access required' });
    return;
  }
  next();
}

function requireUserManagement(req: express.Request, res: express.Response, next: express.NextFunction) {
  const user = (req as any).user;
  if (!user || !hasPermission(user, 'users')) {
    res.status(403).json({ error: 'Forbidden: user management access required' });
    return;
  }
  next();
}

function requireEventCredentialAccess(req: express.Request, res: express.Response, next: express.NextFunction) {
  if (!hasPermission((req as any).user, 'events')) {
    res.status(403).json({ error: 'Forbidden: event credential access required' });
    return;
  }
  next();
}

function requireEventManagement(req: express.Request, res: express.Response, next: express.NextFunction) {
  if (!hasPermission((req as any).user, 'events')) {
    res.status(403).json({ error: 'Forbidden: event management access required' });
    return;
  }
  next();
}

function requireOperationalTelemetry(req: express.Request, res: express.Response, next: express.NextFunction) {
  const user = (req as any).user;
  if (!canAccessOperationalTelemetry(user)) {
    res.status(403).json({ error: 'Forbidden: telemetry access required' });
    return;
  }
  next();
}

function safeUserProfile(user: any) {
  return {
    id: user?.id || '',
    name: user?.name || '',
    phone: user?.phone || '',
    email: user?.email || '',
    role: user?.role || '',
    roleLabel: user?.roleLabel || '',
    status: user?.status || '',
    permissions: Array.isArray(user?.permissions) ? user.permissions : [],
    avatar: user?.avatar || '',
  };
}

function findAuthenticatedUser(state: any, authUser: { username?: string; role?: string; userId?: string }) {
  const users = Array.isArray(state.users) ? state.users : [];
  return findUserForToken(users, authUser);
}

function cleanValue(value: unknown): unknown {
  if (Array.isArray(value)) return value.slice(0, 10000).map(cleanValue);
  if (value && typeof value === 'object') {
    const cleaned: Record<string, unknown> = {};
    for (const [key, item] of Object.entries(value)) {
      if (key === '__proto__' || key === 'constructor' || key === 'prototype') continue;
      cleaned[key] = cleanValue(item);
    }
    return cleaned;
  }
  if (typeof value === 'string') return value.length > 5000000 ? value.slice(0, 5000000) : value;
  return value;
}

function cleanArray(value: unknown) {
  return Array.isArray(value) ? value.slice(0, 10000).map(cleanValue) : [];
}

function cloneJson<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

// Merge-by-ID: incoming wins for same-ID items, server-only items preserved
function mergeById<T extends { id?: string }>(
  incoming: T[], existing: T[], mergeItem?: (inc: T, ex: T) => T
): T[] {
  if (!Array.isArray(incoming) || incoming.length === 0) return existing ?? [];
  if (!Array.isArray(existing) || existing.length === 0) return incoming;
  const existingMap = new Map(existing.filter(e => e.id).map(e => [e.id!, e]));
  const seenIds = new Set<string>();
  const result: T[] = [];
  for (const inc of incoming) {
    if (!inc.id) { result.push(inc); continue; }
    seenIds.add(inc.id);
    const ex = existingMap.get(inc.id);
    result.push(ex && mergeItem ? mergeItem(inc, ex) : inc);
  }
  // Preserve items only on server (added by other admins or public endpoints)
  for (const ex of existing) {
    if (ex.id && !seenIds.has(ex.id)) result.push(ex);
  }
  return result;
}

function mergeExhibitor(inc: any, ex: any): any {
  return {
    ...inc,
    contactName: inc.contactName || ex.contactName || '',
    phone: inc.phone || ex.phone || '',
    phoneCode: inc.phoneCode || ex.phoneCode || '',
    idType: inc.idType || ex.idType || 'idcard',
    idNumber: inc.idNumber || ex.idNumber || '',
    hasSubmitted: ex.hasSubmitted ?? inc.hasSubmitted ?? false,
  };
}

function mergeEvent(inc: any, ex: any): any {
  // Incoming exhibitors win for same-ID, but preserve server-only exhibitors
  // added by public endpoints (exhibitor-submit).
  const incomingExhs = Array.isArray(inc.exhibitors) ? inc.exhibitors : [];
  const existingExhs = Array.isArray(ex.exhibitors) ? ex.exhibitors : [];
  const existingMap = new Map(existingExhs.filter((e: any) => e.id).map((e: any) => [e.id, e]));
  const seenIds = new Set<string>();
  const mergedExhs = incomingExhs.map((e: any) => {
    if (e.id) seenIds.add(e.id);
    const existing = e.id ? existingMap.get(e.id) : undefined;
    return existing ? mergeExhibitor(e, existing) : e;
  });
  // Preserve exhibitors only on server (added by public endpoints)
  for (const exExh of existingExhs) {
    if (exExh.id && !seenIds.has(exExh.id)) mergedExhs.push(exExh);
  }
  return { ...inc, exhibitors: mergedExhs };
}

let stateCache: { data: any; version: number; json: string; ts: number } | null = null;
async function readState(): Promise<any> {
  if (stateCache && Date.now() - stateCache.ts < 10000) return stateCache.data;
  const [rows] = await pool.query<any[]>('SELECT data FROM app_state WHERE id = 1');
  const data = rows[0]?.data || defaultState;
  stateCache = { data, version: data._version || 0, json: '', ts: Date.now() };
  return data;
}

const lockedStateSnapshots = new WeakMap<mysql.PoolConnection, any>();

async function withTransaction<T>(fn: (conn: mysql.PoolConnection) => Promise<T>): Promise<T> {
  const conn = await pool.getConnection();
  await conn.beginTransaction();
  try {
    const result = await fn(conn);
    await conn.commit();
    return result;
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    lockedStateSnapshots.delete(conn);
    conn.release();
  }
}

async function readStateLocked(conn: mysql.PoolConnection) {
  const [rows] = await conn.query<any[]>('SELECT data FROM app_state WHERE id = 1 FOR UPDATE');
  const state = rows[0]?.data || defaultState;
  lockedStateSnapshots.set(conn, cloneJson(state));
  return state;
}

async function writeStateLocked(conn: mysql.PoolConnection, state: unknown) {
  const before = lockedStateSnapshots.get(conn);
  try {
    if (before && tonggaoRelevantStateChanged(before, state)) {
      await tonggaoService.reconcileStateChange(conn, before, state);
    }
    const s = state as any;
    s._version = (s._version || 0) + 1;
    await conn.query('REPLACE INTO app_state (id, data) VALUES (1, CAST(? AS JSON))', [JSON.stringify(cleanValue(s))]);
    stateCache = null; // Invalidate cache after write
  } finally {
    lockedStateSnapshots.delete(conn);
  }
}

function publicEvent(event: any) {
  return {
    id: event.id,
    title: event.title,
    date: event.date,
    dateEnd: event.dateEnd,
    timeZone: event.timeZone,
    time: event.time,
    location: event.location,
    identityVerificationEnabled: event.identityVerificationEnabled === true,
    exhibitors: [],
  };
}

function publicSettings(settings: any) {
  return {
    systemName: settings?.systemName || defaultState.settings.systemName,
    systemTitle: settings?.systemTitle || defaultState.settings.systemTitle,
    systemLogo: settings?.systemLogo || '',
    systemFavicon: settings?.systemFavicon || '',
    customDomain: settings?.customDomain || '',
    loginBackground: settings?.loginBackground ?? defaultState.settings.loginBackground,
    loginTitle: settings?.loginTitle || defaultState.settings.loginTitle,
    loginSubtitle: settings?.loginSubtitle || defaultState.settings.loginSubtitle,
    loginSystemName: settings?.loginSystemName || defaultState.settings.loginSystemName,
    loginOrgName: settings?.loginOrgName || defaultState.settings.loginOrgName,
    scanBackground: settings?.scanBackground || '',
    theme: settings?.theme || defaultState.settings.theme,
    primaryColor: settings?.primaryColor || defaultState.settings.primaryColor,
    portalBackground: settings?.portalBackground || '',
    portalTitle: settings?.portalTitle || defaultState.settings.portalTitle,
    portalSubtitle: settings?.portalSubtitle || defaultState.settings.portalSubtitle,
    portalLogo: settings?.portalLogo || '',
    portalCopyright: settings?.portalCopyright || defaultState.settings.portalCopyright,
    portalCardTitle: settings?.portalCardTitle || defaultState.settings.portalCardTitle,
    qrCodeRefreshInterval: ticketQrRefreshSeconds(settings),
    guestTicketSessionMinutes: guestTicketSessionMinutes(settings?.guestTicketSessionMinutes),
    reentryCooldown: settings?.reentryCooldown || 5,
    portalCardSubtitle: settings?.portalCardSubtitle || defaultState.settings.portalCardSubtitle,
    portalSystemAccess: settings?.portalSystemAccess || defaultState.settings.portalSystemAccess,
    guestPortalTitle: settings?.guestPortalTitle || defaultState.settings.guestPortalTitle,
    guestPortalSubtitle: settings?.guestPortalSubtitle || defaultState.settings.guestPortalSubtitle,
    guestPortalSystemAccess: settings?.guestPortalSystemAccess || defaultState.settings.guestPortalSystemAccess,
    guestPortalBackground: settings?.guestPortalBackground || '',
    loginPath: settings?.loginPath || defaultState.settings.loginPath,
    portalPath: settings?.portalPath || defaultState.settings.portalPath,
    guestPortalPath: settings?.guestPortalPath || defaultState.settings.guestPortalPath,
    ticketWatermark: settings?.ticketWatermark ?? defaultState.settings.ticketWatermark,
    autoRefreshQrCode: settings?.autoRefreshQrCode ?? defaultState.settings.autoRefreshQrCode,
  };
}

const defaultState = {
  settings: {
    systemName: 'FFACG',
    systemLogo: '',
    systemTitle: 'FFACG',
    systemFavicon: '',
    adminName: '超级管理员',
    adminEmail: 'admin@local',
    adminAvatar: 'https://i.pravatar.cc/150?img=11',
    adminPassword: '',
    theme: 'light',
    primaryColor: 'indigo',
    enableCustomUid: true,
    defaultMasking: false,
    allowDuplicateCheckIn: false,
    ticketWatermark: true,
    autoRefreshQrCode: true,
    qrCodeRefreshInterval: 10,
    guestTicketSessionMinutes: 60,
    allowSelfRegistration: false,
    scanBackground: '',
    portalBackground: '',
    portalTitle: '展商人员登记系统',
    portalSubtitle: '请填写准确的参会人员信息以便制证入场',
    portalLogo: '',
    portalCopyright: '© 2026 FFACG 版权所有',
    loginTitle: '系统入场凭证',
    loginSubtitle: '系统授权验证',
    loginSystemName: 'FFACG',
    loginOrgName: '主办方管理处',
    loginBackground: 'https://images.unsplash.com/photo-1557683311-eac922347aa1?q=80&w=2629&auto=format&fit=crop',
    portalCardTitle: '展商通道',
    portalCardSubtitle: '登记提报入口',
    portalSystemAccess: '证件登记后台',
    guestPortalTitle: 'VIP赠票通道',
    guestPortalSubtitle: '专属邀请凭证',
    guestPortalSystemAccess: '贵宾接待服务',
    guestPortalBackground: '',
    loginPath: '/login',
    portalPath: '/portal',
    guestPortalPath: '/guest-portal',
    customDomain: '',
    ticketPrefix: 'Z',
    signInPrefix: 'S',
    rateLimitLogin: 60,
    rateLimitPublic: 120,
    rateLimitWrite: 60,
    rateLimitLookup: 40,
  },
  events: [],
  signees: [],
  tickets: [],
  verifyRecords: [],
  users: [
    { id: 'admin-1', name: '超级管理员', phone: 'admin', email: 'admin@local', role: 'super_admin', roleLabel: '超级管理员', status: 'active', password: 'password', permissions: ['all'] },
  ],
};

const pool = mysql.createPool({
  host: process.env.DB_HOST || '127.0.0.1',
  port: Number(process.env.DB_PORT || 3306),
  user: process.env.DB_USER || 'fitool_db',
  password: (() => { const p = process.env.DB_PASSWORD; if (!p) { if (process.env.NODE_ENV === 'production') { console.error('FATAL: DB_PASSWORD environment variable must be set in production'); process.exit(1); } console.warn('⚠️  SECURITY: DB_PASSWORD is not set. Using an empty development password.'); } return p || ''; })(),
  database: process.env.DB_NAME || 'fitool_db',
  waitForConnections: true,
  connectionLimit: 10,
  charset: 'utf8mb4',
});

const identityVerificationSecretStore = identityVerificationSecretCipher
  ? createIdentityVerificationSecretStore(pool, identityVerificationSecretCipher)
  : null;

const unavailableTonggaoSecretStore = {
  async initialize() {},
  async load(): Promise<TonggaoManagedSecrets | null> { return null; },
  async save(_values: TonggaoManagedSecrets): Promise<void> {
    throw new Error('Tonggao credential encryption is not configured');
  },
  async clear(): Promise<void> {
    throw new Error('Tonggao credential encryption is not configured');
  },
};
const tonggaoSecretStore = tonggaoSecretCipher
  ? createTonggaoSecretStore(pool, tonggaoSecretCipher)
  : unavailableTonggaoSecretStore;
const tonggaoStore = createTonggaoStore(pool);
const tonggaoProvider = createTonggaoAccessProvider({
  credentials: () => tonggaoSecretStore.load(),
});
const tonggaoRuntimeRoot = businessPasswordEncryptionKey || sessionSecret;
const tonggaoCodeHmacKey = crypto.createHmac('sha256', tonggaoRuntimeRoot)
  .update('fitool:tonggao-code-secret:v1', 'utf8')
  .digest('base64url');
const tonggaoFaceTokenSecret = crypto.createHmac('sha256', tonggaoRuntimeRoot)
  .update('fitool:tonggao-face-secret:v1', 'utf8')
  .digest('base64url');
const tonggaoPublicOrigin = (() => {
  const candidate = process.env.PUBLIC_ORIGIN || 'https://ffacg.missher.cn';
  const parsed = new URL(candidate);
  if (parsed.protocol !== 'https:' || parsed.username || parsed.password || parsed.pathname !== '/') {
    throw new Error('PUBLIC_ORIGIN must be an HTTPS origin without credentials or a path');
  }
  return parsed.origin;
})();
const tonggaoService = createTonggaoService({
  readState,
  store: tonggaoStore,
  enqueueConnection: pool,
  provider: tonggaoProvider,
  codeHmacKey: tonggaoCodeHmacKey,
  faceUrlForPerson(job, person) {
    return tonggaoFaceAssetUrl({
      publicOrigin: tonggaoPublicOrigin,
      jobId: job.id,
      photoReference: person.photoReference,
      now: Date.now(),
      ttlMs: 5 * 60_000,
      secret: tonggaoFaceTokenSecret,
    });
  },
  onWorkerError() {
    console.error('Tonggao worker cycle failed');
  },
});

function bootstrapAdminPassword(): string {
  const password = process.env.ADMIN_PASSWORD;
  if (process.env.NODE_ENV === 'production' && (!password || password === 'password' || password.length < 12)) {
    throw new Error('ADMIN_PASSWORD must be at least 12 characters and must not use the default value');
  }
  return password || 'password';
}

async function initDb() {
  const adminPassword = bootstrapAdminPassword();
  await pool.query(`
    CREATE TABLE IF NOT EXISTS app_state (
      id TINYINT PRIMARY KEY,
      data JSON NOT NULL,
      updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);
  await pool.query(`
    CREATE TABLE IF NOT EXISTS audit_log (
      id INT AUTO_INCREMENT PRIMARY KEY,
      action VARCHAR(100) NOT NULL,
      detail TEXT,
      user VARCHAR(100),
      created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      INDEX idx_created (created_at)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);
  if (identityVerificationSecretStore) {
    await identityVerificationSecretStore.initialize();
    rebuildIdentityVerificationRuntime(await identityVerificationSecretStore.load());
  }
  await tonggaoSecretStore.initialize();
  await tonggaoStore.initialize();
  // Load persisted audit logs from DB
  try {
    const [auditRows] = await pool.query<any[]>('SELECT action, detail, user, created_at FROM audit_log ORDER BY id DESC LIMIT 1000');
    if (Array.isArray(auditRows) && auditRows.length > 0) {
      auditStore.load(auditRows.map((r: any) => ({
        id: `${Date.now()}-${crypto.randomBytes(4).toString('hex')}`,
        time: new Date(r.created_at).toISOString(),
        action: r.action,
        detail: r.detail || '',
        user: r.user || '系统',
      })));
    }
  } catch { /* audit_log table may not exist yet */ }

  // Merge default state with existing data (don't overwrite existing)
  const [existing] = await pool.query<any[]>('SELECT data FROM app_state WHERE id = 1');
  if (!existing[0]) {
    const initialState = cloneJson(defaultState);
    initialState.users[0].password = await hashInitialAdminPassword(adminPassword);
    await pool.query('INSERT INTO app_state (id, data) VALUES (1, CAST(? AS JSON))', [JSON.stringify(initialState)]);
  } else {
    // Ensure users array has default admin
    const data = existing[0].data;
    let stateDirty = false;
    if (!data.users || !Array.isArray(data.users)) data.users = [];
    const hasAdmin = data.users.some((u: any) => u.id === 'admin-1');
    if (!hasAdmin) {
      data.users.unshift({ ...defaultState.users[0], password: await hashInitialAdminPassword(adminPassword), sessionVersion: 0 });
      stateDirty = true;
    }
    for (const user of data.users as any[]) {
      if (user.password && !isBcryptHash(user.password)) {
        user.password = await bcrypt.hash(user.password, 10);
        stateDirty = true;
      }
      if (typeof user.avatar === 'string' && user.avatar.startsWith('data:')) {
        user.avatar = await persistUserAvatar(imageStorage, user.id, user.avatar);
        stateDirty = true;
      }
    }
    for (const event of (Array.isArray(data.events) ? data.events : []) as any[]) {
      if (event.businessPassword
        && !isBcryptHash(event.businessPassword)
        && !isBusinessPasswordMask(event.businessPassword)
        && !isRecoverableBusinessPassword(event.businessPassword)) {
        const plaintext = isAesEncrypted(event.businessPassword) ? decryptText(event.businessPassword) : event.businessPassword;
        if (plaintext) {
          event.businessPassword = await hashBusinessPassword(plaintext);
          stateDirty = true;
        }
      }
      for (const exhibitor of (Array.isArray(event.exhibitors) ? event.exhibitors : []) as any[]) {
        if (!exhibitor.password
          || isBcryptHash(exhibitor.password)
          || isBusinessPasswordMask(exhibitor.password)
          || isRecoverableBusinessPassword(exhibitor.password)) continue;
        const plaintext = isAesEncrypted(exhibitor.password) ? decryptText(exhibitor.password) : exhibitor.password;
        if (plaintext) {
          exhibitor.password = await hashBusinessPassword(plaintext);
          stateDirty = true;
        }
      }
    }
    // Migrate tickets without verifyCode
    let vcMigrated = false;
    const allTickets = Array.isArray(data.tickets) ? data.tickets : [];
    for (const t of allTickets as any[]) {
      if (t.id && !t.verifyCode) {
        t.verifyCode = computeVerifyCode(t.id);
        vcMigrated = true;
      }
      if (t.id && typeof t.photo === 'string' && t.photo.startsWith('data:') && isAllowedImageDataUrl(t.photo)) {
        t.photo = protectedTicketPhotoReference(await protectedTicketPhotoStorage.saveFile(String(t.id), t.photo));
        stateDirty = true;
      }
    }
    if (vcMigrated) {
      stateDirty = true;
    }

    const badgeRepair = repairMissingExhibitorBadgeNumbers(data.events, data.signees);
    if (badgeRepair.changed) {
      data.signees = badgeRepair.signees;
      data._version = (Number(data._version) || 0) + 1;
      stateDirty = true;
    }

    if (stateDirty) {
      await pool.query('UPDATE app_state SET data = CAST(? AS JSON) WHERE id = 1', [JSON.stringify(cleanValue(data))]);
      stateCache = null;
    }

    warnDefaultPassword(data.users);
  }
}

app.get('/api/health', async (_req, res) => {
  try {
    await pool.query('SELECT 1');
    res.json({ ok: true });
  } catch {
    res.status(503).json({ ok: false });
  }
});

app.get('/api/health-summary', requireAuth, requireOperationalTelemetry, (_req, res) => {
  res.json({
    ok: true,
    ...summarizeRequestMetrics(apiLogs, MAX_LOGS, process.uptime()),
  });
});

app.post('/api/audit', requireAuth, requireAdmin, (req, res) => {
  res.status(405).json({ error: 'Audit logs are server-owned' });
});

app.get('/api/audit', requireAuth, requireOperationalTelemetry, (_req, res) => {
  res.json(auditStore.list());
});

app.post('/api/events/:eventId/business-password/reveal', requireAuth, requireEventCredentialAccess, rateLimitWrite, async (req, res, next) => {
  try {
    const state = await readState();
    const event = (state.events || []).find((item: any) => item.id === req.params.eventId);
    const exhibitorId = typeof req.body?.exhibitorId === 'string' ? req.body.exhibitorId : '';
    const exhibitor = exhibitorId ? (event?.exhibitors || []).find((item: any) => item.id === exhibitorId) : undefined;
    const storedPassword = exhibitor ? exhibitor.password : event?.businessPassword;
    if (!event || (exhibitorId && !exhibitor)) {
      res.status(404).json({ error: 'Password target not found' });
      return;
    }
    if (!isRecoverableBusinessPassword(storedPassword)) {
      res.status(409).json({ code: 'PASSWORD_RESET_REQUIRED', error: '此历史密码不可恢复，请重新设置后再查看' });
      return;
    }
    const password = businessPasswordCipher?.decrypt(storedPassword);
    if (!password) {
      res.status(409).json({ code: 'PASSWORD_RESET_REQUIRED', error: '此历史密码不可恢复，请重新设置后再查看' });
      return;
    }
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('Pragma', 'no-cache');
    addAudit('查看商务密码', `${event.id}${exhibitor ? `/${exhibitor.id}` : ''}`, String((req as any).user?.username || 'unknown'));
    res.json({ password });
  } catch (err) {
    next(err);
  }
});

app.get('/api/logs', requireAuth, requireOperationalTelemetry, (_req, res) => {
  res.json(apiLogs);
});

function defaultRolePerms(role: string): string[] {
  return effectivePermissions(role);
}

// --- SSE (Server-Sent Events) for real-time push ---
const MAX_PENDING_SSE_TOKENS = 1000;
const MAX_SSE_CLIENTS = 500;
const MAX_SSE_CLIENTS_PER_USER = 5;
type PendingSseToken = { decoded: DecodedToken; expires: number; userKey: string };
const sseTokens = new Map<string, PendingSseToken>();
const sseTokenByUser = new Map<string, string>();

function sseUserKey(decoded: DecodedToken): string {
  return String(decoded.userId || decoded.username || '');
}

function deleteSseToken(token: string, entry = sseTokens.get(token)) {
  sseTokens.delete(token);
  if (entry && sseTokenByUser.get(entry.userKey) === token) sseTokenByUser.delete(entry.userKey);
}

setInterval(() => {
  const now = Date.now();
  for (const [token, entry] of sseTokens) {
    if (entry.expires < now) deleteSseToken(token, entry);
  }
}, 60000);

const exhSessions = new Map<string, { eventId: string; exhibitorId: string | null; expires: number; credentialHash: string }>();

function exhibitorCredentialHash(event: any, exhibitor: any): string {
  return crypto.createHash('sha256').update(String(exhibitor?.password || event?.businessPassword || '')).digest('hex');
}
setInterval(() => { const now = Date.now(); for (const [k, v] of exhSessions) { if (v.expires < now) exhSessions.delete(k); } }, 60000);

function authorizeIdentityVerificationExhibitorSession(input: {
  eventId: string;
  token: string;
  state: any;
}) {
  const session = exhSessions.get(input.token);
  const event = (Array.isArray(input.state?.events) ? input.state.events : [])
    .find((item: any) => String(item?.id || '') === input.eventId);
  const exhibitor = session?.exhibitorId && event
    ? event.exhibitors?.find((item: any) => String(item?.id || '') === String(session.exhibitorId))
    : null;
  const valid = !!session
    && session.eventId === input.eventId
    && session.expires > Date.now()
    && !!session.exhibitorId
    && !!exhibitor
    && !isExpiryPassed(exhibitor.passwordExpiry)
    && session.credentialHash === exhibitorCredentialHash(event, exhibitor);
  if (!valid) {
    exhSessions.delete(input.token);
    return null;
  }
  return {
    actorBinding: identityVerificationActorBindingForSession(
      input.token,
      currentIdentityVerificationReceiptSecret() || sessionSecret,
    ),
  };
}

app.post(
  '/api/events/:eventId/identity-verifications',
  requireAuth,
  rateLimitWrite,
  rateLimitIdentityVerificationSubjects,
  createAuthenticatedIdentityVerificationHandler({ readState, service: identityVerificationService }),
);
app.get(
  '/api/identity-verification/configuration',
  requireAuth,
  requireIdentityVerificationManagement,
  (_req, res) => {
    res.json(currentIdentityVerificationConfigurationStatus());
  },
);
app.put(
  '/api/identity-verification/configuration',
  requireAuth,
  requireIdentityVerificationManagement,
  rateLimitWrite,
  async (req, res) => {
    applyAuthenticatedResponsePrivacy(res);
    try {
      if (!identityVerificationSecretStore) {
        res.status(503).json({ error: '服务器密钥加密存储尚未配置' });
        return;
      }
      const update = normalizeIdentityVerificationSecretUpdate(req.body);
      if (update.ok === false) {
        res.status(400).json({ error: update.error });
        return;
      }
      if (update.rotateReceiptSecret) {
        const state = await readState();
        if ((state.events || []).some((event: any) => event.identityVerificationEnabled === true)) {
          res.status(409).json({ error: '轮换回执密钥前，请先关闭所有活动的身份核验' });
          return;
        }
      }

      const currentManaged = identityVerificationManagedSecrets || {
        secretId: '',
        secretKey: '',
        receiptSecret: '',
      };
      const needsInitialReceipt = Buffer.byteLength(resolvedIdentityVerificationSecrets.receiptSecret) < 32;
      const nextManaged: IdentityVerificationManagedSecrets = {
        secretId: update.secretId || currentManaged.secretId,
        secretKey: update.secretKey || currentManaged.secretKey,
        receiptSecret: update.rotateReceiptSecret || needsInitialReceipt
          ? generateIdentityVerificationReceiptSecret()
          : currentManaged.receiptSecret,
      };
      await identityVerificationSecretStore.save(nextManaged);
      rebuildIdentityVerificationRuntime(nextManaged);
      addAudit(
        update.rotateReceiptSecret ? '轮换身份核验回执密钥' : '更新身份核验腾讯云密钥',
        update.rotateReceiptSecret ? '已安全轮换服务端回执密钥' : '已安全更新服务端腾讯云密钥',
        String((req as any).user?.username || (req as any).user?.userId || '超级管理员'),
      );
      res.json(currentIdentityVerificationConfigurationStatus());
    } catch (error) {
      console.error('Identity verification secret update failed', {
        code: identityVerificationSecretFailureCode(error),
      });
      res.status(500).json({ error: '身份核验密钥保存失败，请稍后重试' });
    }
  },
);
app.delete(
  '/api/identity-verification/configuration',
  requireAuth,
  requireIdentityVerificationManagement,
  rateLimitWrite,
  async (req, res) => {
    applyAuthenticatedResponsePrivacy(res);
    try {
      if (!identityVerificationSecretStore) {
        res.status(503).json({ error: '服务器密钥加密存储尚未配置' });
        return;
      }
      const state = await readState();
      if ((state.events || []).some((event: any) => event.identityVerificationEnabled === true)) {
        res.status(409).json({ error: '清除密钥前，请先关闭所有活动的身份核验' });
        return;
      }
      await identityVerificationSecretStore.clear();
      rebuildIdentityVerificationRuntime(null);
      addAudit(
        '清除设置中心身份核验密钥',
        '已清除设置中心托管密钥；服务器环境变量仍可作为后备配置',
        String((req as any).user?.username || (req as any).user?.userId || '超级管理员'),
      );
      res.json(currentIdentityVerificationConfigurationStatus());
    } catch (error) {
      console.error('Identity verification secret clear failed', {
        code: identityVerificationSecretFailureCode(error),
      });
      res.status(500).json({ error: '身份核验密钥清除失败，请稍后重试' });
    }
  },
);
app.post(
  '/api/public/events/:eventId/exhibitor-identity-verifications',
  rateLimitWrite,
  rateLimitIdentityVerificationSubjects,
  createExhibitorIdentityVerificationHandler({
    readState,
    service: identityVerificationService,
    authorizeExhibitorSession: authorizeIdentityVerificationExhibitorSession,
  }),
);

type SseClient = { response: express.Response; userId: string };
const sseClients: Set<SseClient> = new Set();

function revokeSseClientsForUsers(userIds: Iterable<unknown>) {
  const revokedIds = new Set(Array.from(userIds, (id) => String(id || '')).filter(Boolean));
  if (revokedIds.size === 0) return;
  for (const client of sseClients) {
    if (!revokedIds.has(client.userId)) continue;
    sseClients.delete(client);
    try {
      client.response.write('event: session-revoked\ndata: {"reason":"credentials-changed"}\n\n');
      if (typeof (client.response as any).flush === 'function') (client.response as any).flush();
    } catch {}
    try { client.response.end(); } catch {}
  }
}

function broadcastSSE(event: string, data: any) {
  const payload = 'event: ' + event + '\ndata: ' + JSON.stringify(data) + '\n\n';
  for (const client of sseClients) {
    try { client.response.write(payload); if (typeof (client.response as any).flush === "function") (client.response as any).flush(); } catch { sseClients.delete(client); }
  }
}
function broadcastStateChange(source: string) {
  broadcastSSE('state-changed', { source, ts: Date.now() });
}

app.post('/api/sse-token', requireAuth, (req, res) => {
  const decoded = (req as any).user as DecodedToken;
  const userKey = sseUserKey(decoded);
  if (!userKey) {
    res.status(401).json({ error: 'Unauthorized' });
    return;
  }
  const previousToken = sseTokenByUser.get(userKey);
  if (previousToken) deleteSseToken(previousToken);
  if (sseTokens.size >= MAX_PENDING_SSE_TOKENS) {
    res.status(429).json({ error: 'Too many pending SSE connections' });
    return;
  }
  const token = crypto.randomBytes(24).toString('base64url');
  sseTokens.set(token, { decoded, userKey, expires: Date.now() + 30000 });
  sseTokenByUser.set(userKey, token);
  res.json({ token });
});

app.get('/api/sse', async (req, res, next) => {
  try {
  // Auth: accept short-lived SSE token via query param (main JWT never goes in URL)
  const queryToken = req.query.token as string | undefined;
  let user: any = null;
  if (queryToken) {
    const entry = sseTokens.get(queryToken);
    if (entry && entry.expires > Date.now()) {
      deleteSseToken(queryToken, entry);
      user = await resolveAuthenticatedRequestUser(entry.decoded);
    }
  }
  if (!user) {
    const authHeader = req.headers.authorization?.replace(/^Bearer\s+/i, '');
    const cookieToken = req.cookies?.token;
    const decoded = verifyToken(authHeader || cookieToken);
    if (decoded) user = await resolveAuthenticatedRequestUser(decoded);
  }
  if (!user) {
    res.status(401).json({ error: 'Unauthorized' });
    return;
  }
  const userId = String(user.userId || '');
  if (!userId) {
    res.status(401).json({ error: 'Unauthorized' });
    return;
  }
  const userConnections = [...sseClients].filter((client) => client.userId === userId).length;
  if (sseClients.size >= MAX_SSE_CLIENTS || userConnections >= MAX_SSE_CLIENTS_PER_USER) {
    res.status(429).json({ error: 'Too many SSE connections' });
    return;
  }
  (req as any).user = user;
  res.writeHead(200, {
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache',
    'Connection': 'keep-alive',
    'X-Accel-Buffering': 'no',
  });
  res.write('event: connected\ndata: {"ok":true}\n\n');
  const client = { response: res, userId: String(user.userId || '') };
  sseClients.add(client);
  req.on('close', () => { sseClients.delete(client); });
  } catch (err) {
    next(err);
  }
});

const IMG_DIR = '/app/data/images';
const imageStorage = createImageStorage(IMG_DIR);
const protectedTicketPhotoStorage = createImageStorage(`${IMG_DIR}/tickets`);

async function cleanupUnreferencedImages(before: unknown, after: unknown) {
  await Promise.allSettled([
    ...orphanedStoredImageFilenames(before, after).map(filename => imageStorage.remove(filename)),
    ...orphanedProtectedPhotoFilenames(before, after).map(filename => protectedTicketPhotoStorage.remove(filename)),
  ]);
}

function stripImagesFromSettings(settings: any): any {
  if (!settings) return settings;
  const imgKeys = ['systemLogo', 'systemFavicon', 'loginBackground', 'portalBackground', 'scanBackground', 'portalLogo', 'guestPortalBackground'];
  const s = { ...settings };
  for (const k of imgKeys) {
    if (s[k] && s[k].startsWith('data:')) {
      s[k] = ''; // strip, client will lazy-load via /api/images/settings/:key
    }
  }
  return s;
}

function stripImagesFromTickets(tickets: any[]): any[] {
  if (!Array.isArray(tickets)) return tickets;
  return tickets.map(t => ({ ...t, photo: (t.photo && t.photo.startsWith('data:')) ? '' : t.photo }));
}

// Simple rate limiter for login + public write endpoints
const rateLimiter = createRateLimiter({ maxEntries: 10_000 });
function checkRate(ip: string, limit = 10, windowMs = 60000, group = 'default'): boolean {
  return rateLimiter.check(rateLimitKey(group, ip), limit, windowMs);
}
function ipFromReq(req: express.Request): string {
  return requestIp(req);
}

// Cached rate limit settings (refreshed every 30s from DB settings)
let cachedRateSettings = { login: 60, public: 120, write: 60, lookup: 40 };
async function refreshRateSettings() {
  try {
    const s = ((await readState()).settings || {}) as any;
    cachedRateSettings = {
      login: normalizeRateLimitSetting(s.rateLimitLogin, 60, 5, 100),
      public: normalizeRateLimitSetting(s.rateLimitPublic, 120, 10, 500),
      write: normalizeRateLimitSetting(s.rateLimitWrite, 60, 10, 200),
      lookup: normalizeRateLimitSetting(s.rateLimitLookup, 40, 10, 200),
    };
  } catch {}
}
setInterval(() => { void refreshRateSettings(); }, 30000);
void refreshRateSettings();

// Prune stale rate tracker entries every minute + enforce max entries
setInterval(() => { rateLimiter.prune(); }, 60 * 1000);

app.post('/api/auth/login', async (req, res) => {
  const adminUser = process.env.ADMIN_USER || 'admin';
  const adminPassword = process.env.ADMIN_PASSWORD;
  if (!adminPassword) {
    if (process.env.NODE_ENV === 'production') {
      console.error('FATAL: ADMIN_PASSWORD environment variable must be set in production');
      process.exit(1);
    }
    console.warn('⚠️  SECURITY: Using default admin password. Set ADMIN_PASSWORD env var.');
  }
  const resolvedAdminPassword = adminPassword || 'password';
  const loginInput = normalizeLoginInput(req.body);
  if (!loginInput.ok) {
    res.status(400).json({ error: 'Invalid login request' });
    return;
  }
  const { username, password } = loginInput;
  const ip = ipFromReq(req);
  const ipRateKey = rateLimitKey('login', ip);
  const accountRateKey = rateLimitSubjectKey('login-account', username);
  const ipAllowed = rateLimiter.check(ipRateKey, cachedRateSettings.login, 60_000);
  const accountAllowed = rateLimiter.check(accountRateKey, 10, 5 * 60_000);
  if (!ipAllowed || !accountAllowed) {
    res.status(429).json({ error: '登录尝试过于频繁，请稍后再试' });
    return;
  }
  if (username === adminUser) {
    try {
      const state = await readState();
      const adminUserRecord = findAuthenticatedUser(state, { username: adminUser, role: 'super_admin', userId: 'admin-1' });
      const passwordMatches = await verifyAdminPassword({
        submittedPassword: password,
        storedPassword: adminUserRecord?.password,
        bootstrapPassword: resolvedAdminPassword,
      });
      if (passwordMatches) {
        rateLimiter.reset(ipRateKey);
        rateLimiter.reset(accountRateKey);
        let adminProfile: any = { id: 'admin-1', name: '超级管理员', email: '', avatar: '', role: 'super_admin', permissions: ['all'] };
        adminProfile = {
          ...adminProfile,
          ...(adminUserRecord ? safeUserProfile(adminUserRecord) : {}),
          email: adminUserRecord?.email || state.settings?.adminEmail || '',
          avatar: adminUserRecord?.avatar || state.settings?.adminAvatar || '',
        };
        const token = createToken(adminUser, 'super_admin', adminProfile.id || 'admin-1', adminUserRecord?.sessionVersion);
        res.cookie('token', token, { httpOnly: true, secure: (req.headers['x-forwarded-proto'] || '').includes('https'), sameSite: 'lax', maxAge: 8 * 60 * 60 * 1000, path: '/' });
        res.json({ ok: true, role: 'super_admin', name: adminProfile.name || '超级管理员', perms: ['dashboard','events','sign_in','tickets','scan','data_cleaning','settings','users','api_monitor','export'], id: adminProfile.id || 'admin-1', email: adminProfile.email || '', avatar: adminProfile.avatar || '' });
        addAudit('登录', '超级管理员 登录系统', '超级管理员');
        return;
      }
    } catch { /* fall through to the normal stored-user check */ }
  }
  // Check stored users
  try {
    const state = await readState();
    const users = Array.isArray(state.users) ? state.users : [];
    let found = users.find((u: any) =>
      (u.phone === username || u.name === username || u.email === username) && u.status === 'active'
    );
    if (found) {
      const pwOk = await checkUserPassword(password, found.password);
      if (!pwOk) { found = undefined; }
      else if (!isBcryptHash(found.password)) { found.password = await hashPassword(password); }
    }
    const user = found;
    if (!user) {
      res.status(401).json({ error: '用户名或密码错误' });
      return;
    }
    {
      rateLimiter.reset(ipRateKey);
      rateLimiter.reset(accountRateKey);
      const userPerms = Array.isArray(user.permissions) && user.permissions.length > 0 ? user.permissions : defaultRolePerms(user.role);
      const token = createToken(user.name || user.phone, user.role, user.id ? String(user.id) : '', user.sessionVersion);
      res.cookie('token', token, { httpOnly: true, secure: (req.headers['x-forwarded-proto'] || '').includes('https'), sameSite: 'lax', maxAge: 8 * 60 * 60 * 1000, path: '/' });
      res.json({ ok: true, role: user.role, name: user.name, perms: userPerms, id: user.id, email: user.email || '', avatar: user.avatar || '' });
      addAudit('登录', `${user.name || user.phone} 登录系统`, user.name || user.phone);
      return;
    }
  } catch { /* state read failed */ }
  res.status(401).json({ error: '用户名或密码错误' });
});

app.post('/api/auth/logout', requireAuth, async (req, res, next) => {
  const userId = String((req as any).user?.userId || '');
  if (!userId) {
    res.status(401).json({ error: 'Unauthorized' });
    return;
  }
  try {
    await withTransaction(async (conn) => {
      const state = await readStateLocked(conn);
      if (!invalidateUserSession(Array.isArray(state.users) ? state.users : [], userId)) {
        const err = new Error('Unauthorized') as Error & { status?: number };
        err.status = 401;
        throw err;
      }
      await writeStateLocked(conn, state);
    });
    revokeSseClientsForUsers([userId]);
    res.clearCookie('token', { path: '/' });
    res.json({ ok: true });
  } catch (err: any) {
    if (err?.status) {
      res.status(err.status).json({ error: err.message });
      return;
    }
    next(err);
  }
});

registerTonggaoRoutes(app, {
  requireAuth,
  rateLimitWrite,
  readState,
  secretStore: tonggaoSecretStore,
  store: tonggaoStore,
  service: tonggaoService,
  provider: tonggaoProvider,
  addAudit,
});

registerImageRoutes(app, {
  imageStorage,
  ticketPhotoStorage: protectedTicketPhotoStorage,
  readState,
  verifyToken,
  verifyGuestTicketAccess: (token) => verifyGuestTicketAccessToken(sessionSecret, token),
  resolveTokenAccess: async (decoded) => {
    const refreshed = await resolveAuthenticatedRequestUser(decoded);
    return refreshed || undefined;
  },
});

registerTonggaoFaceRoutes(app, {
  ticketPhotoStorage: protectedTicketPhotoStorage,
  tokenSecret: tonggaoFaceTokenSecret,
});

// Lightweight version check - avoids downloading full state
app.get('/api/state/version', requireAuth, async (_req, res) => {
  try {
    const state = await readState();
    res.json({ _version: state._version || 0 });
  } catch { res.status(500).json({ error: 'Server error' }); }
});

app.get('/api/state', requireAuth, requireStateRead, async (req, res, next) => {
  // Block direct browser navigation - only allow API calls from the app
  const fetchMode = req.headers['sec-fetch-mode'];
  if (fetchMode === 'navigate') { res.status(403).json({ error: 'Forbidden' }); return; }
  // ETag / 304 support
  const clientVersion = req.headers['if-none-match']?.replace(/"/g, '');
  try {
    const cachedState = await readState();
    const access = (req as any).user;
    const role = access?.role;
    const permissionKey = effectivePermissions(access).sort().join(',');
    const serverVersion = `${role || 'none'}:${permissionKey}:${cachedState._version || 0}`;
    if (clientVersion === serverVersion) { res.status(304).end(); return; }
    const state = cloneJson(cachedState);
    // Business passwords are reset-only and never leave the server in recoverable form.
    if (Array.isArray(state.events)) {
      for (const ev of (state.events as any[])) {
        ev.businessPassword = redactBusinessPassword(ev.businessPassword);
        if (Array.isArray(ev.exhibitors)) {
          for (const exh of ev.exhibitors as any[]) {
            exh.password = redactBusinessPassword(exh.password);
          }
        }
      }
    }
    // Do not send users to client via /api/state — use /api/users instead
    // Strip settings images (backgrounds/logos) and ticket photos — client lazy-loads them
    const { users, ...safeState } = state;
    safeState.settings = stripImagesFromSettings(safeState.settings);
    safeState.tickets = stripImagesFromTickets(safeState.tickets || []);
    const readableState = filterStateForRole(safeState, access);
    res.setHeader('ETag', '"' + serverVersion + '"');
    res.json(readableState);
  } catch (err) {
    next(err);
  }
});

app.get('/api/public-state', async (req, res, next) => {
  const ip = ipFromReq(req);
  if (!checkRate(ip, cachedRateSettings.public, 60000, 'public')) { res.status(429).json({ error: '请求过于频繁，请稍后再试' }); return; }
  try {
    const data = await readState();
    res.json({
      settings: stripImagesFromSettings(publicSettings(data.settings)),
      events: Array.isArray(data.events) ? data.events.map(publicEvent) : [],
      signees: [],
      tickets: [],
      verifyRecords: [],
    });
  } catch (err) {
    next(err);
  }
});

app.post('/api/public/validate-password', async (req, res, next) => {
  applySensitivePublicResponsePrivacy(res);
  const ip = ipFromReq(req);
  if (!checkRate(ip, cachedRateSettings.lookup, 60000, 'lookup')) { res.status(429).json({ error: '请求过于频繁，请稍后再试' }); return; }
  try {
    const { eventId, businessPassword, exhSessionToken, phone, idNumber } = req.body || {};
    // If session token provided, try to resume session instead of password validation
    if (exhSessionToken && !businessPassword) {
      const session = exhSessions.get(exhSessionToken);
      if (session && session.expires > Date.now() && session.eventId === eventId) {
        const state = await readState();
        const event2 = state.events?.find((evt: any) => evt.id === eventId);
        if (event2) {
          const refreshed = session.exhibitorId ? event2.exhibitors?.find((exh: any) => exh.id === session.exhibitorId) : null;
          const expiredPassword = isExpiryPassed(refreshed?.passwordExpiry);
          if ((session.exhibitorId && !refreshed) || expiredPassword || session.credentialHash !== exhibitorCredentialHash(event2, refreshed)) {
            exhSessions.delete(exhSessionToken);
            res.status(401).json({ error: '会话已失效，请重新输入商务密码' });
            return;
          }
          const signees2 = (state.signees || []).filter((s: any) => s.exhibitorId === session.exhibitorId);
          res.json({
            ok: true,
            exhibitor: refreshed ? {
              id: refreshed.id, name: refreshed.name, boothNumber: refreshed.boothNumber,
              contactName: refreshed.contactName, phone: refreshed.phone,
              phoneCode: refreshed.phoneCode,
              idType: refreshed.idType, idNumber: refreshed.idNumber,
              hasSubmitted: refreshed.hasSubmitted, maxAttendees: refreshed.maxAttendees,
            } : null,
            signees: signees2.map((s: any) => ({
              id: s.id, name: s.name, phone: s.phone,
              idType: s.idType, idNumber: s.idNumber, role: s.role, status: s.status,
            })),
            exhSessionToken,
          });
          return;
        }
      }
      // Session expired or invalid
      exhSessions.delete(exhSessionToken);
      res.status(401).json({ error: '会话已过期，请重新输入商务密码' });
      return;
    }
    if (!eventId || !businessPassword || !phone || !idNumber) {
      res.status(400).json({ error: '请填写商务密码、联系人手机号和证件编号' });
      return;
    }
    const state = await readState();
    const event = state.events?.find((evt: any) => evt.id === eventId);
    if (!event) {
      res.status(404).json({ error: '活动不存在' });
      return;
    }
    const now = new Date();
    const normalizedPhone = String(phone).trim();
    const normalizedIdNumber = String(idNumber).trim().toUpperCase();
    const candidates = ((Array.isArray(event.exhibitors) ? event.exhibitors : []) as any[]).filter((exh) =>
      exh.phone && exh.idNumber
      && String(exh.phone).trim() === normalizedPhone
      && String(exh.idNumber).trim().toUpperCase() === normalizedIdNumber,
    );
    if (candidates.length === 0) {
      res.status(401).json({ error: '联系人手机号或证件编号不匹配' });
      return;
    }
    let expiredExh: any = null;
    let matchedExh: any = null;
    for (const exh of candidates) {
      if (!(await verifyBusinessPassword(businessPassword, exh.password, decryptStoredBusinessPassword))) continue;
      if (isExpiryPassed(exh.passwordExpiry, now.getTime())) {
        if (!expiredExh) expiredExh = exh;
      } else {
        matchedExh = exh;
        break;
      }
    }
    if (expiredExh && !matchedExh) {
      res.status(401).json({ error: '该展商密码已过期，请联系主办方更新密码' });
      return;
    }
    if (matchedExh) {
      const migratedPassword = await migrateBusinessPassword({
        submittedPassword: businessPassword,
        storedPassword: matchedExh.password,
        decryptStored: decryptStoredBusinessPassword,
      });
      if (migratedPassword) {
        await withTransaction(async (conn) => {
          const lockedState = await readStateLocked(conn);
          const lockedEvent = lockedState.events?.find((item: any) => item.id === eventId);
          const lockedExhibitor = lockedEvent?.exhibitors?.find((item: any) => item.id === matchedExh.id);
          if (!lockedExhibitor || lockedExhibitor.password !== matchedExh.password) {
            const err = new Error('凭证已更新，请重新输入商务密码') as Error & { status?: number };
            err.status = 401;
            throw err;
          }
          lockedExhibitor.password = migratedPassword;
          await writeStateLocked(conn, lockedState);
        });
        matchedExh.password = migratedPassword;
      }
      // Issue session token (no password in localStorage)
      const sessionId = crypto.randomBytes(24).toString('base64url');
      exhSessions.set(sessionId, {
        eventId, exhibitorId: matchedExh.id, expires: Date.now() + 3600000,
        credentialHash: exhibitorCredentialHash(event, matchedExh),
      });
      const signees = (state.signees || []).filter((s: any) => s.exhibitorId === matchedExh?.id);
      res.json({
        ok: true,
        exhSessionToken: sessionId,
        exhibitor: matchedExh ? {
          id: matchedExh.id,
          name: matchedExh.name,
          boothNumber: matchedExh.boothNumber,
          contactName: matchedExh.contactName,
          phone: matchedExh.phone,
          phoneCode: matchedExh.phoneCode,
          idType: matchedExh.idType,
          idNumber: matchedExh.idNumber,
          hasSubmitted: matchedExh.hasSubmitted,
          maxAttendees: matchedExh.maxAttendees,
        } : null,
        signees: signees.map((s: any) => ({
          id: s.id,
          name: s.name,
          phone: s.phone,
          idType: s.idType,
          idNumber: s.idNumber,
          role: s.role,
          status: s.status,
        })),
      });
    } else {
      res.status(401).json({ error: '未找到匹配的展商，请使用主办方分配的展商密码和联系人信息' });
    }
  } catch (err: any) {
    if (err?.status) {
      res.status(err.status).json({ error: err.message });
      return;
    }
    next(err);
  }
});

app.post('/api/public/exhibitor-submit', async (req, res, next) => {
  applySensitivePublicResponsePrivacy(res);
  const ip = ipFromReq(req);
  if (!checkRate(ip, cachedRateSettings.lookup, 60000, 'lookup')) { res.status(429).json({ error: '请求过于频繁，请稍后再试' }); return; }
  try {
    await withTransaction(async (conn) => {
    const body = req.body || {};
    if (!body.eventId || typeof body.exhSessionToken !== 'string' || !body.exhSessionToken) {
      res.status(400).json({ error: 'Invalid request' });
      return;
    }

    const state = await readStateLocked(conn);
    const event = state.events?.find((evt: any) => evt.id === body.eventId);
    if (!event) {
      res.status(404).json({ error: 'Event not found' });
      return;
    }

    const session = exhSessions.get(body.exhSessionToken);
    const sessionExhibitor = session?.exhibitorId ? event.exhibitors?.find((exh: any) => exh.id === session.exhibitorId) : null;
    const sessionAuthorized = !!session && session.eventId === body.eventId && session.expires > Date.now()
      && !!session.exhibitorId && !!sessionExhibitor
      && !isExpiryPassed(sessionExhibitor?.passwordExpiry)
      && session.credentialHash === exhibitorCredentialHash(event, sessionExhibitor);
    if (!sessionAuthorized || !sessionExhibitor) {
      exhSessions.delete(body.exhSessionToken);
      res.status(401).json({ error: '会话已失效，请重新输入商务密码' }); return;
    }
    if (body.exhibitorId && body.exhibitorId !== sessionExhibitor.id) {
      res.status(403).json({ error: '当前会话无权操作该展商' }); return;
    }
    const exhibitor = sessionExhibitor;
    const receiptSecret = currentIdentityVerificationReceiptSecret();
    const matchPortalIdentityVerification = createIdentityVerificationMetadataMatcher({
      receipts: body.identityVerificationReceipts,
      receiptSecret,
      actorBinding: identityVerificationActorBindingForSession(
        body.exhSessionToken,
        receiptSecret || sessionSecret,
      ),
    });

    const { addedCount, addedSignees } = mergeExhibitorAttendees({
      state,
      event,
      exhibitor,
      attendees: body.attendees,
      createId: () => `usr-${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`,
      matchIdentityVerification: subject => matchPortalIdentityVerification(
        subject.eventId,
        subject.name,
        subject.idNumber,
      ),
    });

    exhibitor.hasSubmitted = true;
    await writeStateLocked(conn, state);
    broadcastStateChange('exhibitor-submit');
    addAudit('展商登记', `${exhibitor.name || exhibitor.boothNumber} 提交了 ${addedCount} 名参会人员`, exhibitor.contactName || exhibitor.name);
    res.json({ ok: true, addedCount, signees: addedSignees });
    });
  } catch (err) {
    if (err instanceof ExhibitorSubmissionError) {
      res.status(err.status).json({ error: err.message });
      return;
    }
    next(err);
  }
});

app.post('/api/public/lookup-ticket', async (req, res, next) => {
  applySensitivePublicResponsePrivacy(res);
  const ip = ipFromReq(req);
  if (!checkRate(ip, cachedRateSettings.lookup, 60000, 'lookup')) { res.status(429).json({ error: '请求过于频繁，请稍后再试' }); return; }
  try {
    const { eventId, name, phone, phoneCode, idType, idNumber } = req.body || {};
    if (!eventId || !name || !phone || !isValidIdentity(idType, idNumber)) {
      res.status(400).json({ error: '请填写完整信息' });
      return;
    }
    if (!validPhone(phone)) {
      res.status(400).json({ error: '手机号格式不正确' });
      return;
    }
    const state = await readState();
    const event = state.events?.find((evt: any) => evt.id === eventId);
    if (!event) { res.status(404).json({ error: '活动不存在' }); return; }
    const tickets = Array.isArray(state.tickets) ? state.tickets : [];
    const identity = normalizeIdentity(idType, idNumber)!;
    const ticket = tickets.find((t: any) =>
      t.eventId === eventId && t.name === String(name).trim() && t.phone === String(phone).trim() &&
      String(t.phoneCode || '+86') === String(phoneCode || '+86') &&
      normalizeIdentity(t.idType, t.idNumber)?.key === identity.key
    );
    if (!ticket) { res.status(404).json({ error: '未找到您的赠票信息，请确认信息是否正确或联系主办方' }); return; }
    // Server-side expiry check
    const today = eventBusinessDate(event);
    const tktEndDate = (ticket as any).entryDateEnd;
    // Multiple-entry: only expire if entryDateEnd is past
    // Single-entry: expire if entryDateEnd or entryDate is past
    const serversideExpired = tktEndDate ? today > tktEndDate : (ticket.entryMode === 'single' && ticket.entryDate && today > ticket.entryDate);
    const ticketAccessExpiresAt = Date.now() + guestTicketSessionMinutes(state.settings?.guestTicketSessionMinutes) * 60_000;
    res.json({
      ok: true,
      ticketAccessToken: createGuestTicketAccessToken(sessionSecret, {
        ticketId: ticket.id,
        eventId: ticket.eventId,
        expiresAt: ticketAccessExpiresAt,
        accessVersion: normalizeTicketAccessVersion(ticket.accessVersion),
      }),
      ticketAccessExpiresAt: ticketAccessExpiresAt,
      ticket: {
        id: ticket.id,
        ticketNumber: ticket.ticketNumber,
        eventId: ticket.eventId,
        name: ticket.name,
        phone: ticket.phone,
        idType: ticket.idType,
        idNumber: ticket.idNumber,
        entryMode: ticket.entryMode,
        entryDate: ticket.entryDate,
        entryDateEnd: (ticket as any).entryDateEnd || ticket.entryDate || '',
        status: ticket.status || 'pending',
        addedAt: ticket.addedAt,
        hasPhoto: !!ticket.photo,
        verifyCode: (ticket as any).verifyCode || '',
        expired: !!serversideExpired,
        lastScannedAt: (Array.isArray(state.verifyRecords) ? state.verifyRecords : []).find((r: any) => r.ticketId === ticket.id && r.status === 'success')?.time || null,
      },
    });
  } catch (err) { next(err); }
});

app.post('/api/public/ticket-qr', async (req, res, next) => {
  applySensitivePublicResponsePrivacy(res);
  const ip = ipFromReq(req);
  if (!checkRate(ip, cachedRateSettings.lookup, 60000, 'lookup')) { res.status(429).json({ error: '请求过于频繁，请稍后再试' }); return; }
  try {
    const { ticketId, name, phone, idNumber, verifyCode, ticketAccessToken } = req.body || {};
    if (!ticketId) {
      res.status(400).json({ error: '缺少身份验证信息' });
      return;
    }
    const state = await readState();
    const ticket = (Array.isArray(state.tickets) ? state.tickets : []).find((item: any) => item.id === ticketId);
    if (!ticket) {
      res.status(403).json({ error: '身份验证失败' });
      return;
    }
    const guestTicketAccess = guestTicketAccessClaims(ticket, ticketAccessToken);
    if ((!guestTicketAccess && (!name || !phone || !idNumber || !verifyCode))
      || (!guestTicketAccess && !canReadFullTicketStatus(ticket, { name, phone, idNumber, verifyCode }, false))) {
      res.status(403).json({ error: '身份验证失败' });
      return;
    }
    const refreshSeconds = ticketQrRefreshSeconds(state.settings);
    const autoRefreshQrCode = ticketQrAutoRefreshEnabled(state.settings);
    const now = Date.now();
    const timing = ticketQrRefreshTiming(now, refreshSeconds, autoRefreshQrCode);
    res.json({
      token: createTicketQrToken(sessionSecret, ticketId, now, refreshSeconds, autoRefreshQrCode),
      ...timing,
      verifyCode: ticket.verifyCode || '',
    });
  } catch (err) { next(err); }
});

app.post('/api/public/ticket-photo', async (req, res, next) => {
  applySensitivePublicResponsePrivacy(res);
  const ip = ipFromReq(req);
  if (!checkRate(ip, cachedRateSettings.lookup, 60000, 'lookup')) { res.status(429).json({ error: '请求过于频繁，请稍后再试' }); return; }
  const requestedTicketId = String(req.body?.ticketId || '').slice(0, 100);
  if (!checkRate(`${ip}:${requestedTicketId}`, 5, 60000, 'ticket-photo')) { res.status(429).json({ error: '照片更新过于频繁，请稍后再试' }); return; }
  try {
    let replacedPhotoFilename: string | null = null;
    let storedPhotoFilename: string | null = null;
    await withTransaction(async (conn) => {
    const { ticketId, photo, name, phone, idNumber, verifyCode, ticketAccessToken } = req.body || {};
    if (!ticketId || !photo || typeof photo !== 'string') { res.status(400).json({ error: '缺少参数' }); return; }
    if (!isAllowedImageDataUrl(photo)) { res.status(400).json({ error: '图片格式无效或过大' }); return; }
    const state = await readStateLocked(conn);
    const tickets = Array.isArray(state.tickets) ? state.tickets : [];
    const ticket = tickets.find((t: any) => t.id === ticketId);
    if (!ticket) { res.status(404).json({ error: '赠票不存在' }); return; }
    const guestTicketAccess = guestTicketAccessClaims(ticket, ticketAccessToken);
    if ((!guestTicketAccess && (!name || !phone || !idNumber || !verifyCode))
      || (!guestTicketAccess && (ticket.name !== name || ticket.phone !== phone || !hasTicketPhotoProof(ticket, { idNumber, verifyCode })))) {
      res.status(403).json({ error: '身份验证失败' }); return;
    }
      replacedPhotoFilename = protectedTicketPhotoFilename(ticket.photo);
      storedPhotoFilename = await protectedTicketPhotoStorage.saveFile(ticket.id, photo);
      const nextPhoto = protectedTicketPhotoReference(storedPhotoFilename);
      ticket.accessVersion = mergeTicketAccessVersion({ photo: nextPhoto }, ticket);
	    ticket.photo = nextPhoto;
	    await writeStateLocked(conn, state);

      const ticketAccessExpiresAt = guestTicketAccess?.expiresAt
        || Date.now() + guestTicketSessionMinutes(state.settings?.guestTicketSessionMinutes) * 60_000;
      res.locals.ticketPhotoAccess = {
        ticketAccessToken: createGuestTicketAccessToken(sessionSecret, {
          ticketId: ticket.id,
          eventId: ticket.eventId,
          expiresAt: ticketAccessExpiresAt,
          accessVersion: normalizeTicketAccessVersion(ticket.accessVersion),
        }),
        ticketAccessExpiresAt,
      };
	    });
    if (res.headersSent) return;
      if (replacedPhotoFilename && replacedPhotoFilename !== storedPhotoFilename) {
        await protectedTicketPhotoStorage.remove(replacedPhotoFilename);
      }
	    broadcastStateChange('ticket-photo');
	    res.json({ ok: true, ...res.locals.ticketPhotoAccess });
  } catch (err) { next(err); }
});

app.post('/api/public/ticket-status', async (req, res, next) => {
  applySensitivePublicResponsePrivacy(res);
  const ip = ipFromReq(req);
  if (!checkRate(ip, cachedRateSettings.lookup, 60000, 'lookup')) { res.status(429).json({ error: '请求过于频繁，请稍后再试' }); return; }
  try {
    const { ticketId, include, name, phone, idNumber, verifyCode, ticketAccessToken } = req.body || {};
    if (!ticketId) { res.status(400).json({ error: '缺少参数' }); return; }
    const state = await readState();
    const tickets = Array.isArray(state.tickets) ? state.tickets : [];
    const ticket = tickets.find((t: any) => t.id === ticketId);
    if (!ticket) { res.status(404).json({ error: '赠票不存在' }); return; }
    const guestTicketAccess = guestTicketAccessClaims(ticket, ticketAccessToken);
    // Full info requires ownership verification (or admin role)
    const authHeader = req.headers.authorization?.replace(/^Bearer\s+/i, '');
    const cookieToken = req.cookies?.token;
    const decoded = verifyToken(authHeader || cookieToken);
    const refreshedAuthUser = decoded ? await resolveAuthenticatedRequestUser(decoded) : false;
    const isAdminRole = !!refreshedAuthUser && hasAnyPermission(refreshedAuthUser, ['tickets', 'scan']);
    if (include === 'full') {
      // Verify QR code HMAC if provided
      const vc = (req.body || {}).vc;
      if (vc && (ticket as any).verifyCode && vc !== (ticket as any).verifyCode) {
        res.status(403).json({ error: '二维码验证失败', forged: true });
        return;
      }
      if (isAdminRole && !isCurrentTicketQrToken(sessionSecret, ticketId, (req.body || {}).qrToken, Date.now(), ticketQrRefreshSeconds(state.settings))) {
        res.status(403).json({ error: '二维码已过期或验证失败', forged: true });
        return;
      }
      // Server-side entry date check: block scanning before entry date
      const event = (Array.isArray(state.events) ? state.events : []).find((item: any) => item.id === ticket.eventId);
      const today = eventBusinessDate(event || {});
      const tktEntryDate = ticket.entryDate || '';
      const tktEndDate = (ticket as any).entryDateEnd;
      if (tktEntryDate && today < tktEntryDate) {
        res.status(403).json({ error: '未到入场时间', notYet: true, entryDate: tktEntryDate });
        return;
      }
      // Multi-entry: only expire past entryDateEnd; Single-entry: also expire past entryDate
      if (tktEndDate ? today > tktEndDate : (ticket.entryMode === 'single' && tktEntryDate && today > tktEntryDate)) {
        res.status(403).json({ error: '门票已过期', expired: true, entryDateEnd: tktEndDate || tktEntryDate });
        return;
      }
      if (!isAdminRole) {
        const proofCode = verifyCode || vc;
        if (!name || !phone || !idNumber || !proofCode) { res.status(400).json({ error: '缺少身份验证信息' }); return; }
        if (!canReadFullTicketStatus(ticket, { name, phone, idNumber, verifyCode: proofCode }, false)) {
          res.status(403).json({ error: '身份验证失败' });
          return;
        }
      }
      res.json({
        status: ticket.status || 'pending',
        id: ticket.id, name: ticket.name || '', phone: ticket.phone || '',
        idType: ticket.idType || 'idcard', idNumber: ticket.idNumber || '',
        ticketNumber: ticket.ticketNumber || '', photo: isAdminRole ? ticket.photo || '' : '',
        entryMode: ticket.entryMode || 'single', entryDate: ticket.entryDate || '', entryDateEnd: (ticket as any).entryDateEnd || ticket.entryDate || '',
        verifyCode: isAdminRole ? (ticket as any).verifyCode || '' : '',
        eventId: ticket.eventId || '',
      });
    } else {
      const hasStatusAccess = isAdminRole || !!guestTicketAccess || canReadTicketStatus(ticket, { idNumber, verifyCode }, false);
      if (!hasStatusAccess) {
        res.status(403).json({ error: '身份验证失败' });
        return;
      }
      // Include last scan time for multi-entry cooldown detection
      const vr = Array.isArray(state.verifyRecords) ? state.verifyRecords : [];
      const lastScan = vr.find((r: any) => r.ticketId === ticketId && r.status === 'success');
      res.json({
        status: ticket.status || 'pending',
        lastScannedAt: lastScan?.time || null,
        cooldownEndsAt: ticketCooldownEndsAt(ticket, vr, state.settings?.reentryCooldown),
  holder: guestTicketAccess ? {
    name: ticket.name || '',
    phone: ticket.phone || '',
    idType: ticket.idType || 'idcard',
    idNumber: ticket.idNumber || '',
  } : undefined,
      });
    }
  } catch (err) { next(err); }
});

app.post('/api/check-ins/tickets', requireAuth, requireTicketCheckIn, rateLimitWrite, async (req, res, next) => {
  try {
    let outcome: ReturnType<typeof checkInTicket> | undefined;
    await withTransaction(async (conn) => {
      const payload = req.body?.payload;
      if (!payload || typeof payload !== 'object' || payload.type !== 'vip_ticket' || typeof payload.id !== 'string') {
        const err = new Error('无效的赠票二维码') as Error & { status?: number };
        err.status = 400;
        throw err;
      }
      const state = await readStateLocked(conn);
      const ticket = (Array.isArray(state.tickets) ? state.tickets : []).find((item: any) => item.id === payload.id);
      if (!ticket) {
        const err = new Error('赠票不存在') as Error & { status?: number };
        err.status = 404;
        throw err;
      }
      const autoRefreshQrCode = ticketQrAutoRefreshEnabled(state.settings);
      if (typeof payload.vc !== 'string' || payload.vc !== ticket.verifyCode
        || !isCurrentTicketQrToken(sessionSecret, ticket.id, payload.qrToken, Date.now(), ticketQrRefreshSeconds(state.settings), autoRefreshQrCode)) {
        const err = new Error('二维码已过期或验证失败') as Error & { status?: number };
        err.status = 403;
        throw err;
      }
      if (req.body?.eventId && req.body.eventId !== ticket.eventId) {
        const err = new Error('活动与当前核销场次不一致') as Error & { status?: number };
        err.status = 409;
        throw err;
      }
      const event = (Array.isArray(state.events) ? state.events : []).find((item: any) => item.id === ticket.eventId);
      if (!event) {
        const err = new Error('活动不存在') as Error & { status?: number };
        err.status = 404;
        throw err;
      }
      outcome = checkInTicket({
        state,
        event,
        ticket,
        operator: (req as any).user?.username || '核销员',
        createId: () => `vrf-${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`,
      });
      await writeStateLocked(conn, state);
    });
    if (!outcome) throw new Error('Ticket check-in did not produce an outcome');
    broadcastStateChange('ticket-check-in');
    addAudit(outcome.record.status === 'success' ? '赠票核销' : '赠票核销拦截', `${outcome.record.ticketNumber || outcome.ticket.id}: ${outcome.record.type}`, outcome.record.operator || '核销员');
    res.json({ ok: outcome.record.status === 'success', record: outcome.record, ticket: { id: outcome.ticket.id, status: outcome.ticket.status } });
  } catch (err: any) {
    if (err?.status) {
      res.status(err.status).json({ error: err.message });
      return;
    }
    next(err);
  }
});

app.delete('/api/check-ins/records/:recordId', requireAuth, rateLimitWrite, async (req, res, next) => {
  try {
    const recordId = typeof req.params.recordId === 'string' ? req.params.recordId.trim() : '';
    if (!recordId || recordId.length > 128) {
      res.status(400).json({ error: '无效的核销记录编号' });
      return;
    }

    const user = (req as any).user;
    const permissions = Array.isArray(user?.permissions) ? user.permissions : [];
    let deletedRecord: any = null;
    let stateVersion = 0;
    await withTransaction(async (conn) => {
      const state = await readStateLocked(conn);
      deletedRecord = deleteVerifyRecordFromState(state, permissions, recordId);
      await writeStateLocked(conn, state);
      stateVersion = Number(state._version) || 0;
    });

    broadcastStateChange('verify-record-delete');
    const recordType = String(deletedRecord?.type || '未知类型').replace(/[\r\n\t]/g, ' ').slice(0, 80);
    const eventId = typeof deletedRecord?.eventId === 'string' ? deletedRecord.eventId.slice(0, 128) : '未关联活动';
    addAudit(
      '删除核销记录',
      `记录 ${recordId}; 类型 ${recordType}; 活动 ${eventId}`,
      String(user?.username || '管理员'),
    );
    res.json({ ok: true, deletedIds: [deletedRecord.id], deletedCount: 1, version: stateVersion });
  } catch (err) {
    if (err instanceof VerifyRecordCleanupError) {
      res.status(err.status).json({ error: err.message });
      return;
    }
    next(err);
  }
});

app.post('/api/check-ins/records/cleanup', requireAuth, rateLimitWrite, async (req, res, next) => {
  try {
    const rawEventId = req.body?.eventId;
    if (rawEventId !== undefined && rawEventId !== null && typeof rawEventId !== 'string') {
      res.status(400).json({ error: '无效的活动编号' });
      return;
    }
    const eventId = typeof rawEventId === 'string' && rawEventId.trim()
      ? rawEventId.trim()
      : undefined;
    if (eventId && eventId.length > 128) {
      res.status(400).json({ error: '无效的活动编号' });
      return;
    }

    const user = (req as any).user;
    const permissions = Array.isArray(user?.permissions) ? user.permissions : [];
    let outcome: ReturnType<typeof cleanupExpiredVerifyRecordsFromState> = {
      deletedIds: [],
      deletedRecords: [],
    };
    let stateVersion = 0;
    await withTransaction(async (conn) => {
      const state = await readStateLocked(conn);
      outcome = cleanupExpiredVerifyRecordsFromState(state, permissions, eventId);
      if (outcome.deletedIds.length > 0) {
        await writeStateLocked(conn, state);
      }
      stateVersion = Number(state._version) || 0;
    });

    if (outcome.deletedIds.length > 0) {
      broadcastStateChange('verify-record-cleanup');
      addAudit(
        '清理过期核销记录',
        `活动范围 ${eventId || '全部活动'}; 删除 ${outcome.deletedIds.length} 条`,
        String(user?.username || '管理员'),
      );
    }
    res.json({
      ok: true,
      deletedIds: outcome.deletedIds,
      deletedCount: outcome.deletedIds.length,
      version: stateVersion,
    });
  } catch (err) {
    if (err instanceof VerifyRecordCleanupError) {
      res.status(err.status).json({ error: err.message });
      return;
    }
    next(err);
  }
});

app.post('/api/tickets/:ticketId/entry-state', requireAuth, requireTicketEntryRevision, rateLimitWrite, async (req, res, next) => {
  try {
    const command = req.body?.command;
    if (command !== 'enter' && command !== 'revoke') {
      res.status(400).json({ error: '无效的入场操作' });
      return;
    }
    let outcome: ReturnType<typeof reviseTicketEntry> | undefined;
    await withTransaction(async (conn) => {
      const state = await readStateLocked(conn);
      const ticket = (Array.isArray(state.tickets) ? state.tickets : []).find((item: any) => item.id === req.params.ticketId);
      if (!ticket) {
        const err = new Error('赠票不存在') as Error & { status?: number };
        err.status = 404;
        throw err;
      }
      const event = (Array.isArray(state.events) ? state.events : []).find((item: any) => item.id === ticket.eventId);
      if (!event) {
        const err = new Error('活动不存在') as Error & { status?: number };
        err.status = 404;
        throw err;
      }
      outcome = reviseTicketEntry({
        state,
        event,
        ticket,
        operator: (req as any).user?.username || '票务管理员',
        createId: () => `vrf-${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`,
        command,
        reason: req.body?.reason,
      });
      await writeStateLocked(conn, state);
    });
    if (!outcome) throw new Error('Ticket entry command did not produce an outcome');
    broadcastStateChange('ticket-entry-command');
    addAudit('赠票人工入场操作', `${outcome.record.ticketNumber || outcome.ticket.id}: ${outcome.record.type}`, outcome.record.operator || '票务管理员');
    res.json({ ok: outcome.record.status === 'success', record: outcome.record, ticket: { id: outcome.ticket.id, status: outcome.ticket.status } });
  } catch (err: any) {
    if (err?.status) {
      res.status(err.status).json({ error: err.message });
      return;
    }
    next(err);
  }
});

app.post('/api/public/guest-ticket', async (req, res, next) => {
  applySensitivePublicResponsePrivacy(res);
  const ip = ipFromReq(req);
  if (!checkRate(ip, cachedRateSettings.lookup, 60000, 'lookup')) { res.status(429).json({ error: '请求过于频繁，请稍后再试' }); return; }
  try {
    const body = req.body || {};
    if (!body.eventId || !body.name || !validPhone(body.phone) || !isValidIdentity(body.idType, body.idNumber)) {
      res.status(400).json({ error: 'Invalid request' });
      return;
    }
    if (typeof body.photo === 'string' && !isAllowedImageDataUrl(body.photo)) {
      res.status(400).json({ error: '图片格式无效或过大' });
      return;
    }
    const identity = normalizeIdentity(body.idType, body.idNumber)!;
    const eventId = String(body.eventId);
    const ticketName = String(body.name).trim().slice(0, 100);
    const preflightState = await readState();
    const preflightEvent = (Array.isArray(preflightState.events) ? preflightState.events : [])
      .find((event: any) => String(event?.id || '') === eventId);
    if (!preflightEvent) {
      res.status(404).json({ error: 'Event not found' });
      return;
    }
    if (!canCreateGuestTicket(preflightState.settings)) {
      res.status(403).json({ error: 'Guest ticket registration is disabled' });
      return;
    }
    assertGuestTicketCanBeCreated(
      Array.isArray(preflightState.tickets) ? preflightState.tickets : [],
      eventId,
      identity.key,
    );

    const receiptSecret = currentIdentityVerificationReceiptSecret();
    const actorBinding = `public-guest:${crypto.createHmac('sha256', receiptSecret || sessionSecret)
      .update(`${ip}\u0000${eventId}`)
      .digest('hex')}`;
    let identityVerificationReceipts: string[] = [];
    if (preflightEvent.identityVerificationEnabled === true && identity.idType === 'idcard') {
      const [verification] = await identityVerificationService.verifySubjects({
        enabled: true,
        eventId,
        actorBinding,
        subjects: [{
          clientRef: 'guest-ticket',
          name: ticketName,
          idType: identity.idType,
          idNumber: identity.idNumber,
        }],
      });
      if (verification?.status !== 'verified' || !verification.receipt) {
        const error = verification?.outcome === 'mismatched'
          ? '姓名与身份证信息不一致，请检查后重试'
          : verification?.outcome === 'invalid_name'
            ? '姓名格式不正确，请检查后重试'
            : verification?.outcome === 'invalid_id'
              ? '身份证号码格式不正确，请检查后重试'
              : verification?.outcome === 'not_found'
                ? '未查询到对应身份信息，请联系工作人员'
                : '身份核验服务暂不可用，请联系管理员或稍后再试';
        res.status(verification?.status === 'unavailable' ? 503 : 409).json({ error });
        return;
      }
      identityVerificationReceipts = [verification.receipt];
    }

    let createdTicket: any;
    await withTransaction(async (conn) => {
      const state = await readStateLocked(conn);
      const event = (Array.isArray(state.events) ? state.events : [])
        .find((item: any) => String(item?.id || '') === eventId);
      if (!event) {
        const error = new Error('Event not found') as Error & { status?: number };
        error.status = 404;
        throw error;
      }
      if (!canCreateGuestTicket(state.settings)) {
        const error = new Error('Guest ticket registration is disabled') as Error & { status?: number };
        error.status = 403;
        throw error;
      }
      const tickets = Array.isArray(state.tickets) ? state.tickets : [];
      assertGuestTicketCanBeCreated(tickets, event.id, identity.key);
      const identityVerification = event.identityVerificationEnabled === true && identity.idType === 'idcard'
        ? identityVerificationMetadataFromReceipts({
            receipts: identityVerificationReceipts,
            receiptSecret,
            eventId,
            actorBinding,
            name: ticketName,
            idNumber: identity.idNumber,
          })
        : null;
      if (event.identityVerificationEnabled === true && identity.idType === 'idcard' && !identityVerification) {
        const error = new Error('身份核验配置已变更，请重新提交并完成身份核验') as Error & { status?: number };
        error.status = 409;
        throw error;
      }
      const id = `tkt-${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`;
      const storedPhoto = typeof body.photo === 'string' && body.photo
        ? protectedTicketPhotoReference(await protectedTicketPhotoStorage.saveFile(id, body.photo))
        : undefined;
      createdTicket = {
        id,
        ticketNumber: createUniqueTicketNumber(state.settings?.ticketPrefix, tickets.map((item: any) => item.ticketNumber)),
        eventId: event.id,
        name: ticketName,
        phone: String(body.phone).slice(0, 30),
        phoneCode: body.phoneCode || '',
        idNumber: identity.idNumber,
        idType: identity.idType,
        photo: storedPhoto,
        entryMode: 'multiple',
        entryDate: eventBusinessDate(event),
        entryDateEnd: event.dateEnd || event.date || eventBusinessDate(event),
        verifyCode: computeVerifyCode(id),
        accessVersion: 1,
        status: 'pending',
        addedAt: new Date().toISOString(),
        ...(identityVerification ? { identityVerification } : {}),
      };
      state.tickets = [createdTicket, ...tickets];
      await writeStateLocked(conn, state);
    });
    broadcastStateChange('guest-ticket');
    addAudit('新增赠票', `${ticketName}(${createdTicket.ticketNumber}) 多次入场`, ticketName);
    res.json({ id: createdTicket.id, ticketNumber: createdTicket.ticketNumber });
  } catch (err: any) {
    if (err instanceof GuestTicketCreationError) {
      res.status(err.status).json({ error: err.message });
      return;
    }
    if (err?.status) {
      res.status(err.status).json({ error: err.message });
      return;
    }
    next(err);
  }
});

app.get('/api/me', requireAuth, async (req, res, next) => {
  try {
    const state = await readState();
    const user = findAuthenticatedUser(state, (req as any).user || {});
    if (!user) {
      res.status(404).json({ error: 'User not found' });
      return;
    }
    res.json(safeUserProfile(user));
  } catch (err) { next(err); }
});

app.put('/api/me', requireAuth, rateLimitWrite, async (req, res, next) => {
  try {
    let profile: any;
    let revokeSession = false;
    let updatedUserId: unknown;
    let cleanupBefore: unknown;
    let cleanupAfter: unknown;
    await withTransaction(async (conn) => {
      const state = await readStateLocked(conn);
      cleanupBefore = cloneJson(state);
      const users = Array.isArray(state.users) ? state.users : [];
      const existing = findAuthenticatedUser(state, (req as any).user || {});
      const index = users.findIndex((u: any) => existing && String(u.id) === String(existing.id));
      if (!existing || index < 0) {
        const err = new Error('User not found') as Error & { status?: number };
        err.status = 404;
        throw err;
      }

      const body = req.body || {};
      const nextUser = { ...existing };
      if (typeof body.name === 'string') nextUser.name = body.name.trim().slice(0, 80);
      if (typeof body.email === 'string') nextUser.email = body.email.trim().slice(0, 120);
      if ('avatar' in body) {
        if (!isAllowedAvatarReference(body.avatar)) {
          const err = new Error('Invalid avatar image') as Error & { status?: number };
          err.status = 400;
          throw err;
        }
        nextUser.avatar = await persistUserAvatar(imageStorage, nextUser.id, body.avatar);
      }
      if (typeof body.password === 'string' && body.password.trim()) {
        if (body.password.trim().length > 256) {
          const err = new Error('Password is too long') as Error & { status?: number };
          err.status = 400;
          throw err;
        }
        nextUser.password = await hashPassword(body.password.trim());
        nextUser.sessionVersion = nextSessionVersion(existing.sessionVersion);
        revokeSession = true;
      }

      users[index] = nextUser;
      state.users = users;
      await writeStateLocked(conn, state);
      cleanupAfter = state;
      profile = safeUserProfile(nextUser);
      updatedUserId = nextUser.id;
      addAudit('更新个人资料', `${nextUser.name || nextUser.phone || nextUser.id} 更新个人资料`, String(nextUser.name || nextUser.phone || ''));
    });
    await cleanupUnreferencedImages(cleanupBefore, cleanupAfter);
    if (revokeSession) revokeSseClientsForUsers([updatedUserId]);
    broadcastStateChange('profile-save');
    res.json(profile);
  } catch (err: any) {
    if (err?.status) {
      res.status(err.status).json({ error: err.message });
      return;
    }
    next(err);
  }
});

app.get('/api/users', requireAuth, requireUserManagement, async (_req, res, next) => {
  try {
    const state = await readState();
    const users = Array.isArray(state.users) ? state.users : [];
    res.json(users.map((u: any) => { const { password, ...rest } = u; return rest; }));
  } catch (err) { next(err); }
});

app.put('/api/users', requireAuth, requireUserManagement, rateLimitWrite, async (req, res, next) => {
  try {
    const invalidatedUserIds = new Set<string>();
    let cleanupBefore: unknown;
    let cleanupAfter: unknown;
    await withTransaction(async (conn) => {
      const state = await readStateLocked(conn);
      cleanupBefore = cloneJson(state);
      const incoming = cleanArray(req.body?.users || state.users);
      const existing = Array.isArray(state.users) ? state.users : [];
      const primaryAdmin = (incoming as any[]).find((user) => user.id === 'admin-1');
      if (!primaryAdmin || primaryAdmin.role !== 'super_admin' || primaryAdmin.status !== 'active') {
        const err = new Error('Primary super administrator must remain active') as Error & { status?: number };
        err.status = 400;
        throw err;
      }
      for (const u of incoming as any[]) {
        const prev = existing.find((e: any) => e.id === u.id);
        if ('avatar' in u && !isAllowedAvatarReference(u.avatar)) {
          const err = new Error('Invalid avatar image') as Error & { status?: number };
          err.status = 400;
          throw err;
        }
        if ('avatar' in u) {
          u.avatar = await persistUserAvatar(imageStorage, u.id, u.avatar);
        }
        if (u.password !== undefined && typeof u.password !== 'string') {
          const err = new Error('Invalid password') as Error & { status?: number };
          err.status = 400;
          throw err;
        }
        const submittedPassword = typeof u.password === 'string' ? u.password.trim() : '';
        const submittedHash = submittedPassword.startsWith('$2b$') || submittedPassword.startsWith('$2a$');
        const identityChanged = !!prev && (
          ['name', 'phone', 'email', 'role', 'status'].some((key) => String(u[key] || '') !== String(prev[key] || ''))
          || JSON.stringify(effectivePermissions({ role: u.role, permissions: u.permissions }).sort())
            !== JSON.stringify(effectivePermissions({ role: prev.role, permissions: prev.permissions }).sort())
        );
        if (submittedPassword && !submittedHash) {
          if (submittedPassword.length > 256) {
            const err = new Error('Invalid password') as Error & { status?: number };
            err.status = 400;
            throw err;
          }
          u.password = await bcrypt.hash(submittedPassword, 10);
          u.sessionVersion = nextSessionVersion(prev?.sessionVersion);
        } else if (!submittedPassword) {
          if (prev?.password) {
            u.password = prev.password;
            u.sessionVersion = identityChanged ? nextSessionVersion(prev.sessionVersion) : normalizeSessionVersion(prev.sessionVersion);
          } else {
            // Don't set empty password - skip this user's password update
            delete u.password;
            u.sessionVersion = normalizeSessionVersion(u.sessionVersion);
          }
        } else if (submittedPassword === prev?.password) {
          u.sessionVersion = identityChanged ? nextSessionVersion(prev.sessionVersion) : normalizeSessionVersion(prev.sessionVersion);
        } else {
          u.sessionVersion = nextSessionVersion(prev?.sessionVersion);
        }
        if (!prev || normalizeSessionVersion(prev.sessionVersion) !== normalizeSessionVersion(u.sessionVersion)) {
          invalidatedUserIds.add(String(u.id || ''));
        }
      }
      const incomingIds = new Set((incoming as any[]).map((user) => String(user.id || '')));
      for (const user of existing as any[]) {
        if (!incomingIds.has(String(user.id || ''))) invalidatedUserIds.add(String(user.id || ''));
      }
      state.users = incoming;
      await writeStateLocked(conn, state);
      cleanupAfter = state;
    });
    await cleanupUnreferencedImages(cleanupBefore, cleanupAfter);
    revokeSseClientsForUsers(invalidatedUserIds);
    broadcastStateChange('admin-save');
    res.json({ ok: true });
  } catch (err: any) {
    if (err?.status) {
      res.status(err.status).json({ error: err.message });
      return;
    }
    next(err);
  }
});

app.post('/api/events/:eventId/exhibitors/import', requireAuth, requireEventManagement, rateLimitWrite, async (req, res, next) => {
  try {
    let addedCount = 0;
    let savedVersion = 0;
    let eventTitle = '';
    await withTransaction(async (conn) => {
      const state = await readStateLocked(conn);
      const matchImportedIdentityVerification = createIdentityVerificationMetadataMatcher({
        receipts: req.body?.identityVerificationReceipts,
        receiptSecret: currentIdentityVerificationReceiptSecret(),
        actorBinding: `user:${String((req as any).user?.userId || '')}`,
      });
      const { nextState, addedExhibitors } = prepareExhibitorImport({
        state,
        eventId: req.params.eventId,
        rows: req.body?.rows,
        actor: (req as any).user,
        nowIso: new Date().toISOString(),
        createExhibitorId: () => `exh-${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`,
        createSigneeId: () => `usr-${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`,
        matchIdentityVerification: subject => matchImportedIdentityVerification(
          subject.eventId,
          subject.name,
          subject.idNumber,
        ),
      });
      for (const exhibitor of addedExhibitors as any[]) {
        exhibitor.password = await normalizeIncomingBusinessPassword(
          exhibitor.password,
          undefined,
          encryptBusinessPassword,
        );
      }
      await writeStateLocked(conn, nextState);
      addedCount = addedExhibitors.length;
      savedVersion = Number(nextState._version || 0);
      eventTitle = String(nextState.events?.find((event: any) => event.id === req.params.eventId)?.title || req.params.eventId);
    });
    broadcastStateChange('exhibitor-import');
    addAudit('批量导入展商', `${eventTitle} 批量导入 ${addedCount} 个展商`, (req as any).user?.username);
    res.json({ ok: true, addedCount, _version: savedVersion });
  } catch (err) {
    if (err instanceof ExhibitorImportError) {
      res.status(err.status).json({ error: err.message, sourceRow: err.sourceRow, field: err.field });
      return;
    }
    next(err);
  }
});

app.post('/api/events/:eventId/exhibitors/bulk-delete', requireAuth, requireEventManagement, rateLimitWrite, async (req, res, next) => {
  try {
    let outcome!: ReturnType<typeof deleteExhibitorsFromState>;
    let eventTitle = '';
    await withTransaction(async (conn) => {
      const state = await readStateLocked(conn);
      outcome = deleteExhibitorsFromState({
        state,
        eventId: req.params.eventId,
        exhibitorIds: req.body?.exhibitorIds,
        actor: (req as any).user,
      });
      eventTitle = String(
        outcome.nextState.events?.find((event: any) => String(event.id) === String(req.params.eventId))?.title
          || req.params.eventId,
      );
      await writeStateLocked(conn, outcome.nextState);
    });
    broadcastStateChange('exhibitor-bulk-delete');
    addAudit(
      '批量删除展商',
      `${eventTitle} 删除 ${outcome.deletedExhibitorCount} 个展商、${outcome.deletedSigneeCount} 名登记人员、${outcome.deletedVerifyRecordCount} 条核验记录`,
      (req as any).user?.username,
    );
    res.json({
      ok: true,
      deletedExhibitorCount: outcome.deletedExhibitorCount,
      deletedSigneeCount: outcome.deletedSigneeCount,
      deletedVerifyRecordCount: outcome.deletedVerifyRecordCount,
      _version: Number(outcome.nextState._version || 0),
    });
  } catch (err) {
    if (err instanceof ExhibitorBulkDeleteError || err instanceof ExhibitorOwnershipError) {
      res.status(err.status).json({ error: err.message });
      return;
    }
    next(err);
  }
});

app.put('/api/state', requireAuth, requireAdmin, rateLimitWrite, async (req, res, next) => {
  try {
    let savedVersion = 0;
    let cleanupBefore: unknown;
    let cleanupAfter: unknown;
    let identityVerificationChanges: Array<{ id: string; title: string; enabled: boolean }> = [];
    await withTransaction(async (conn) => {
    const existing = await readStateLocked(conn);
    cleanupBefore = cloneJson(existing);
    const baseVersion = req.get('X-Base-Version');
    if (!hasMatchingStateVersion(baseVersion, existing._version)) {
      const err = new Error('数据已被其他操作更新，请刷新后重试') as Error & { status?: number };
      err.status = 409;
      throw err;
    }
    const staleWrite = isStaleWrite(req.body?._version, existing._version);
    const access = (req as any).user;
    const writePolicy = stateWritePermissions(access);

    const submittedEvents = cleanArray(req.body?.events);
    const incomingSignees = cleanArray(req.body?.signees);
    const incomingTickets = cleanArray(req.body?.tickets);
    const incomingVR = cleanArray(req.body?.verifyRecords);
    const hasEvents = req.body && 'events' in req.body && writePolicy.events;
    const hasSignees = req.body && 'signees' in req.body && writePolicy.signees;
    const hasTickets = req.body && 'tickets' in req.body && writePolicy.tickets;
    const hasVR = req.body && 'verifyRecords' in req.body && writePolicy.verifyRecords;
    const hasSettings = req.body && 'settings' in req.body && writePolicy.settings;
    const identityVerificationReceipts = req.body?._identityVerificationReceipts;
    const incomingEvents = hasEvents
      ? applyEventIdentityVerificationControl({
          incomingEvents: submittedEvents,
          existingEvents: existing.events,
          actor: access,
          providerConfigured: identityVerificationRuntimeConfigured(),
        })
      : submittedEvents;
    if (hasEvents) {
      identityVerificationChanges = (incomingEvents as any[]).flatMap((event: any) => {
        const previous = (Array.isArray(existing.events) ? existing.events : [])
          .find((item: any) => String(item?.id || '') === String(event?.id || ''));
        const before = previous?.identityVerificationEnabled === true;
        const enabled = event?.identityVerificationEnabled === true;
        if (before === enabled) return [];
        return [{
          id: String(event?.id || ''),
          title: String(event?.title || '未命名活动').slice(0, 120),
          enabled,
        }];
      });
    }

    // Preserve public-endpoint data before merge
    const arrSignees = Array.isArray(existing.signees) ? existing.signees : [];
    const arrTickets = Array.isArray(existing.tickets) ? existing.tickets : [];
    const arrEvents = Array.isArray(existing.events) ? existing.events : [];
    for (const inc of incomingSignees as any[]) {
      if ('photo' in inc && inc.photo !== null && !isAllowedTicketPhotoReference(inc.photo)) {
        const err = new Error('Invalid signee photo') as Error & { status?: number };
        err.status = 400;
        throw err;
      }
      const ex = arrSignees.find((e: any) => e.id === inc.id);
      if (ex) {
        if ((ex as any).photo && !inc.photo) (inc as any).photo = (ex as any).photo;
        if ((ex as any).phoneCode && !inc.phoneCode) (inc as any).phoneCode = (ex as any).phoneCode;
        if ((ex as any).verifyCode && !(inc as any).verifyCode) (inc as any).verifyCode = (ex as any).verifyCode;
      }
    }
    for (const inc of incomingTickets as any[]) {
      if ('photo' in inc && inc.photo !== null && !isAllowedTicketPhotoReference(inc.photo)) {
        const err = new Error('Invalid ticket photo') as Error & { status?: number };
        err.status = 400;
        throw err;
      }
      if (inc.id && typeof inc.photo === 'string' && inc.photo.startsWith('data:')) {
        inc.photo = protectedTicketPhotoReference(
          await protectedTicketPhotoStorage.saveFile(String(inc.id), inc.photo),
        );
      }
      const ex = arrTickets.find((e: any) => e.id === inc.id);
      ensureTicketVerifyCode(inc, ex, computeVerifyCode);
      if (ex) {
        if ((ex as any).photo && !inc.photo) (inc as any).photo = (ex as any).photo;
        if ((ex as any).entryDateEnd && !inc.entryDateEnd) (inc as any).entryDateEnd = (ex as any).entryDateEnd;
        if ((ex as any).phoneCode && !inc.phoneCode) (inc as any).phoneCode = (ex as any).phoneCode;
      }
    }

    const deleted = req.body?._deletedIds || {};
    function deletedIdsFor(key: string): Array<string | number> {
      const allowed = key === 'events' ? writePolicy.events
        : key === 'signees' ? writePolicy.signees
        : key === 'tickets' ? writePolicy.tickets
        : key === 'verifyRecords' ? writePolicy.verifyRecords
        : key === 'exhibitors' ? writePolicy.exhibitors
        : false;
      if (!allowed) return [];
      return Array.isArray(deleted[key]) ? deleted[key] : [];
    }
    function applyDeletes(arr: any[], key: string): any[] {
      const ids = new Set(deletedIdsFor(key).map(String));
      if (ids.size === 0) return arr;
      return arr.filter(item => !item.id || !ids.has(String(item.id)));
    }

    assertExhibitorDeletesAllowed(
      arrEvents,
      deletedIdsFor('exhibitors'),
      deletedIdsFor('events'),
      access,
    );

    // Pre-filter server arrays to remove deleted items before mergeById.
    // This prevents mergeById's preservation loop from re-adding deleted items.
    const arrEventsClean = applyDeletes(arrEvents, 'events');
    const arrSigneesClean = applyDeletes(arrSignees, 'signees');
    const arrTicketsFiltered = applyDeletes(arrTickets, 'tickets');
    const existingVerifyRecords = Array.isArray(existing.verifyRecords) ? existing.verifyRecords : [];

    // Events: admin incoming list is authoritative. Server-only events NOT in
    // the incoming list are dropped (deleted by admin from another session).
    const mergedEvents = hasEvents
      ? mergeAdminCollection<any>({
          incoming: incomingEvents as any[],
          existing: arrEventsClean,
          deletedIds: deletedIdsFor('events'),
          staleWrite: true,
          mergeExisting: (inc, ex) => mergeEvent(inc, ex),
        })
      : arrEventsClean;
    // Signees: admin incoming list is authoritative. Server-only signees NOT in
    // the incoming list are dropped (deleted by admin from another session).
    // mergeById preserves server-only items which prevents deletion.
    const mergedSignees = hasSignees
      ? mergeAdminCollection<any>({
          incoming: incomingSignees as any[],
          existing: arrSigneesClean,
          deletedIds: deletedIdsFor('signees'),
          staleWrite,
          mergeExisting: (inc, ex) => {
            inc.photo = mergeTicketPhoto(inc.photo, ex.photo);
            if (!inc.phoneCode && ex.phoneCode) inc.phoneCode = ex.phoneCode;
            return inc;
          },
        })
      : arrSigneesClean;
    // Tickets: admin incoming list is authoritative. Server-only tickets NOT in
    // the incoming list are dropped (deleted by admin from another session).
    // mergeById preserves server-only items which prevents deletion.
    const mergedTickets = hasTickets
      ? mergeAdminCollection<any>({
          incoming: incomingTickets as any[],
          existing: arrTicketsFiltered,
          deletedIds: deletedIdsFor('tickets'),
          staleWrite,
          mergeExisting: (inc, ex) => {
            inc.photo = mergeTicketPhoto(inc.photo, ex.photo);
            if (!inc.phoneCode && ex.phoneCode) inc.phoneCode = ex.phoneCode;
            if (!inc.verifyCode && ex.verifyCode) inc.verifyCode = ex.verifyCode;
            if (!inc.entryDateEnd && ex.entryDateEnd) inc.entryDateEnd = ex.entryDateEnd;
            inc.accessVersion = mergeTicketAccessVersion(inc, ex);
            return inc;
          },
        })
      : arrTicketsFiltered;
    const versionedTickets = (mergedTickets as any[]).map((ticket) => {
      const existingTicket = arrTicketsFiltered.find((item: any) => item.id && item.id === ticket.id);
      return {
        ...ticket,
        accessVersion: existingTicket
          ? normalizeTicketAccessVersion(ticket.accessVersion)
          : 1,
      };
    });
    const mergedVR = hasVR
      ? mergeScopedAdminCollection<any>({
          incoming: incomingVR as any[],
          existing: existingVerifyRecords,
          deletedIds: deletedIdsFor('verifyRecords'),
          staleWrite,
          isWritable: record => canWriteVerifyRecord(access, record),
        })
      : existingVerifyRecords;
    const cascadedEventData = cascadeDeletedEventData({
      signees: applyDeletes(mergedSignees, 'signees'),
      tickets: applyDeletes(versionedTickets, 'tickets'),
      verifyRecords: mergedVR,
    }, deletedIdsFor('events'));

    const ownedEvents = applyExhibitorOwnership((() => {
      const evts = applyDeletes(mergedEvents, 'events');
      const exhIds = new Set(deletedIdsFor('exhibitors').map(String));
      if (exhIds.size > 0) {
        for (const evt of evts as any[]) {
          if (Array.isArray(evt.exhibitors)) {
            evt.exhibitors = evt.exhibitors.filter((e: any) => !e.id || !exhIds.has(String(e.id)));
          }
        }
      }
      return evts;
    })(), arrEvents, access, new Date().toISOString());

    const state = {
      settings: await (async () => {
        const ex = existing.settings as any || {};
        const s = mergeSettingsImageReferences(cleanValue(hasSettings ? req.body.settings : existing.settings) as Record<string, unknown>, ex) as any;
        const imgKeys = ['systemLogo', 'systemFavicon', 'loginBackground', 'portalBackground', 'scanBackground', 'portalLogo', 'guestPortalBackground'];
        for (const k of imgKeys) {
          if (!(k in s) && ex[k]) s[k] = ex[k];
          else if (s[k] && s[k].startsWith('data:')) s[k] = await imageStorage.save(k, s[k]);
          else if (s[k] && !isAllowedStoredImageReference(s[k])) delete s[k];
        }
        return s;
      })(),
      events: ownedEvents,
      signees: cascadedEventData.signees,
      tickets: cascadedEventData.tickets,
      verifyRecords: cascadedEventData.verifyRecords,
      users: Array.isArray(existing.users) ? existing.users : defaultState.users,
      _version: (existing as any)._version || 0,
    };
    // Preserve unchanged values and encrypt every explicit business-password reset.
    if (Array.isArray(state.events)) {
      const existingEvents = Array.isArray(existing.events) ? existing.events : [];
      for (const ev of (state.events as any[])) {
        const exEv = existingEvents.find((e: any) => e.id === ev.id);
        ev.businessPassword = await normalizeIncomingBusinessPassword(ev.businessPassword, exEv?.businessPassword, encryptBusinessPassword);
        if (Array.isArray(ev.exhibitors)) {
          for (const exh of ev.exhibitors as any[]) {
            const exExh = exEv?.exhibitors?.find((e: any) => e.id === exh.id);
            exh.password = await normalizeIncomingBusinessPassword(exh.password, exExh?.password, encryptBusinessPassword);
          }
        }
      }
    }
    const verifiedState = enforceIdentityVerificationForStateWrite({
      existingState: existing,
      nextState: state,
      actorBinding: `user:${String(access.userId || '')}`,
      receiptSecret: currentIdentityVerificationReceiptSecret(),
      receipts: identityVerificationReceipts,
    });
    await writeStateLocked(conn, verifiedState);
    cleanupAfter = verifiedState;
    savedVersion = verifiedState._version;
    });
    await cleanupUnreferencedImages(cleanupBefore, cleanupAfter);
    for (const change of identityVerificationChanges) {
      addAudit(
        change.enabled ? '开启活动身份核验' : '关闭活动身份核验',
        `${change.title}（${change.id}）`,
        String((req as any).user?.username || (req as any).user?.userId || '超级管理员'),
      );
    }
    broadcastStateChange('admin-save');
    res.json({ ok: true, _version: savedVersion });
  } catch (err: any) {
    if (err?.status) {
      res.status(err.status).json({ error: err.message });
      return;
    }
    next(err);
  }
});

app.use((err: any, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  const response = clientErrorResponse(err);
  if (response.status >= 500) console.error(err);
  res.status(response.status).json({ error: response.error });
});

function startWebServer() {
  const webPort = Number(process.env.WEB_PORT || 60020);
  const web = createWebServer(app);
  web.listen(webPort, '0.0.0.0', () => {
    console.log(`Web listening on ${webPort}`);
  });
}

async function startServer() {
  try {
    await initDb();
    tonggaoService.start();
    app.listen(port, '0.0.0.0', () => {
      console.log(`API listening on ${port}`);
      startWebServer();
    });
  } catch (err) {
    console.error('Database initialization failed', err);
    process.exit(1);
  }
}

void startServer();
