import crypto from 'node:crypto';
import type express from 'express';
import { protectedTicketPhotoFilename } from './imageReferencePolicy.js';
import type { createImageStorage } from './imageStorage.js';

type ImageStorage = ReturnType<typeof createImageStorage>;

type FaceClaims = {
  jobId: string;
  image: string;
  expiresAt: number;
};

function encodeClaims(claims: FaceClaims) {
  return Buffer.from(JSON.stringify({
    v: 1,
    aud: 'tonggao-face',
    jid: claims.jobId,
    img: claims.image,
    exp: claims.expiresAt,
  }), 'utf8').toString('base64url');
}

function tokenSignature(payload: string, secret: string) {
  return crypto.createHmac('sha256', secret)
    .update('fitool:tonggao-face-token:v1\0', 'utf8')
    .update(payload, 'utf8')
    .digest('base64url');
}

function validJobId(value: unknown): value is string {
  return typeof value === 'string' && /^[A-Za-z0-9_-]{1,64}$/.test(value);
}

function validImage(value: unknown): value is string {
  return typeof value === 'string'
    && protectedTicketPhotoFilename(`protected-ticket-photo:${value}`) === value;
}

export function createTonggaoFaceToken(claims: FaceClaims, secret: string) {
  if (Buffer.byteLength(secret) < 32 || !validJobId(claims.jobId) || !validImage(claims.image)) {
    throw new Error('Invalid Tonggao face token input');
  }
  if (!Number.isSafeInteger(claims.expiresAt) || claims.expiresAt <= 0) {
    throw new Error('Invalid Tonggao face token expiry');
  }
  const payload = encodeClaims(claims);
  return `tgf1.${payload}.${tokenSignature(payload, secret)}`;
}

export function verifyTonggaoFaceToken(
  token: unknown,
  expected: { jobId: string; image: string; now: number },
  secret: string,
): FaceClaims | null {
  if (typeof token !== 'string' || Buffer.byteLength(token) > 2048 || Buffer.byteLength(secret) < 32) return null;
  const [prefix, payload, signature, ...rest] = token.split('.');
  if (prefix !== 'tgf1' || rest.length || !payload || !signature) return null;
  const expectedSignature = tokenSignature(payload, secret);
  const left = Buffer.from(signature);
  const right = Buffer.from(expectedSignature);
  if (left.length !== right.length || !crypto.timingSafeEqual(left, right)) return null;
  try {
    const decoded = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    if (decoded?.v !== 1 || decoded?.aud !== 'tonggao-face') return null;
    if (!validJobId(decoded.jid) || !validImage(decoded.img)) return null;
    if (!Number.isSafeInteger(decoded.exp) || decoded.exp <= expected.now) return null;
    if (decoded.jid !== expected.jobId || decoded.img !== expected.image) return null;
    return { jobId: decoded.jid, image: decoded.img, expiresAt: decoded.exp };
  } catch {
    return null;
  }
}

export function tonggaoFaceAssetUrl(input: {
  publicOrigin: string;
  jobId: string;
  photoReference: unknown;
  now: number;
  ttlMs: number;
  secret: string;
}): string | null {
  const filename = protectedTicketPhotoFilename(input.photoReference);
  if (!filename || !validJobId(input.jobId)) return null;
  let origin: URL;
  try {
    origin = new URL(input.publicOrigin);
  } catch {
    return null;
  }
  if (origin.protocol !== 'https:' || origin.username || origin.password || origin.pathname !== '/') return null;
  const ttlMs = Math.max(30_000, Math.min(10 * 60_000, Math.trunc(input.ttlMs)));
  const token = createTonggaoFaceToken({
    jobId: input.jobId,
    image: filename,
    expiresAt: input.now + ttlMs,
  }, input.secret);
  const url = new URL(`/api/provider-assets/tonggao/${encodeURIComponent(input.jobId)}/${encodeURIComponent(filename)}`, origin);
  url.searchParams.set('token', token);
  return url.toString();
}

export function registerTonggaoFaceRoutes(app: express.Express, options: {
  ticketPhotoStorage: ImageStorage;
  tokenSecret: string;
  now?: () => number;
}) {
  const now = options.now || Date.now;
  async function handler(request: express.Request, response: express.Response, next: express.NextFunction) {
    try {
      const jobId = request.params.jobId;
      const filename = request.params.filename;
      const token = typeof request.query.token === 'string' ? request.query.token : '';
      if (!validJobId(jobId) || !validImage(filename)
        || !verifyTonggaoFaceToken(token, { jobId, image: filename, now: now() }, options.tokenSecret)) {
        response.status(404).end();
        return;
      }
      const imagePath = options.ticketPhotoStorage.filePath(filename);
      if (!imagePath || !(await options.ticketPhotoStorage.exists(filename))) {
        response.status(404).end();
        return;
      }
      response.setHeader('Content-Type', options.ticketPhotoStorage.mimeType(filename));
      response.setHeader('Cache-Control', 'private, no-store');
      response.setHeader('X-Content-Type-Options', 'nosniff');
      response.sendFile(imagePath);
    } catch (error) {
      next(error);
    }
  }

  app.get('/api/provider-assets/tonggao/:jobId/:filename', handler);
  app.head('/api/provider-assets/tonggao/:jobId/:filename', handler);
}
