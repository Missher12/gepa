import type express from 'express';
import { parseImageDataUrl } from './imageDataPolicy.js';
import { isAllowedStoredImageReference, protectedTicketPhotoFilename } from './imageReferencePolicy.js';
import type { createImageStorage } from './imageStorage.js';
import { canReadTicketPhotoRole } from './ticketPhotoPolicy.js';
import { normalizeTicketAccessVersion } from './ticketAccessVersionPolicy.js';
import { hasAnyPermission, type PermissionSubject } from './permissionPolicy.js';

const settingsImageKeys = [
  'systemLogo',
  'systemFavicon',
  'loginBackground',
  'portalBackground',
  'scanBackground',
  'portalLogo',
  'guestPortalBackground',
];

type ImageStorage = ReturnType<typeof createImageStorage>;

function isContentAddressedImageFilename(filename: string): boolean {
  return /^[a-zA-Z0-9_-]+-[a-f0-9]{16}\.(png|jpe?g|gif|webp)$/i.test(filename);
}

interface ImageRouteDependencies {
  imageStorage: ImageStorage;
  ticketPhotoStorage?: ImageStorage;
  readState: () => Promise<any>;
  verifyToken?: (token?: string) => { username: string; role?: string; userId?: string } | false;
  resolveTokenRole?: (decoded: { username: string; role?: string; userId?: string }) => Promise<string | undefined> | string | undefined;
  resolveTokenAccess?: (decoded: { username: string; role?: string; userId?: string }) => Promise<PermissionSubject | undefined> | PermissionSubject | undefined;
  verifyGuestTicketAccess?: (token: unknown) => { ticketId: string; eventId: string; expiresAt: number; accessVersion: number } | null;
}

function dataImageResponse(data: string) {
  const image = parseImageDataUrl(data);
  if (!image) return null;
  return { contentType: image.mimeType, body: image.buffer };
}

function safeImageRedirectTarget(value: string): string | null {
  return isAllowedStoredImageReference(value) ? value : null;
}

export function registerImageRoutes(app: express.Express, deps: ImageRouteDependencies) {
  const {
    imageStorage,
    ticketPhotoStorage,
    readState,
    verifyToken,
    resolveTokenRole,
    resolveTokenAccess,
    verifyGuestTicketAccess,
  } = deps;

  async function imageRouteAccess(req: express.Request): Promise<PermissionSubject | undefined> {
    const authHeader = req.headers.authorization?.replace(/^Bearer\s+/i, '');
    const cookieToken = (req as any).cookies?.token;
    const decoded = verifyToken?.(authHeader || cookieToken);
    if (!decoded) return undefined;
    if (resolveTokenAccess) return await resolveTokenAccess(decoded);
    if (resolveTokenRole) return await resolveTokenRole(decoded);
    return decoded.role;
  }

  app.get('/api/images/:filename', async (req, res, next) => {
    try {
      const filename = req.params.filename;
      const imagePath = imageStorage.filePath(filename);
      if (!imagePath || !(await imageStorage.exists(filename))) {
        res.status(404).end();
        return;
      }
      res.setHeader('Content-Type', imageStorage.mimeType(filename));
      res.setHeader(
        'Cache-Control',
        isContentAddressedImageFilename(filename)
          ? 'public, max-age=31536000, immutable'
          : 'no-cache, must-revalidate',
      );
      res.sendFile(imagePath);
    } catch (err) {
      next(err);
    }
  });

  app.get('/api/images/settings/:key', async (req, res, next) => {
    try {
      const key = req.params.key;
      if (!settingsImageKeys.includes(key)) {
        res.status(404).end();
        return;
      }

      const state = await readState();
      const val = state.settings?.[key];
      if (!val) {
        res.status(204).end();
        return;
      }

      if (val.startsWith('data:')) {
        const image = dataImageResponse(val);
        if (!image) {
          res.status(400).end();
          return;
        }
        res.setHeader('Content-Type', image.contentType);
        res.setHeader('Cache-Control', 'private, max-age=60');
        res.send(image.body);
        return;
      }

      const redirectTarget = safeImageRedirectTarget(val);
      if (!redirectTarget) {
        res.status(400).end();
        return;
      }
      res.setHeader('Cache-Control', 'no-cache');
      res.redirect(redirectTarget);
    } catch (err) {
      next(err);
    }
  });

  async function ticketPhotoRoute(req: express.Request, res: express.Response, next: express.NextFunction) {
    try {
      const tid = req.params.id;
      const state = await readState();
      const ticket = (state.tickets || []).find((item: any) => item.id === tid);
      if (!ticket || !ticket.photo) {
        res.status(204).end();
        return;
      }
      const access = await imageRouteAccess(req);
      const hasAdminRead = typeof access === 'string'
        ? canReadTicketPhotoRole(access)
        : hasAnyPermission(access, ['tickets', 'scan']);
      const proof = req.method === 'POST' ? req.body || {} : {};
      const claims = verifyGuestTicketAccess?.(proof.ticketAccessToken);
      const hasGuestTicketAccess = !!claims
        && claims.ticketId === ticket.id
        && claims.eventId === ticket.eventId
        && claims.accessVersion === normalizeTicketAccessVersion(ticket.accessVersion);
      if (!hasAdminRead && !hasGuestTicketAccess) {
        res.status(403).end();
        return;
      }

      const filename = protectedTicketPhotoFilename(ticket.photo);
      if (filename) {
        if (!ticketPhotoStorage) {
          res.status(404).end();
          return;
        }
        const imagePath = ticketPhotoStorage.filePath(filename);
        if (!imagePath || !(await ticketPhotoStorage.exists(filename))) {
          res.status(404).end();
          return;
        }
        res.setHeader('Content-Type', ticketPhotoStorage.mimeType(filename));
        res.setHeader('Cache-Control', 'private, no-store');
        res.sendFile(imagePath);
        return;
      }

      if (ticket.photo.startsWith('data:')) {
        const image = dataImageResponse(ticket.photo);
        if (!image) {
          res.status(400).end();
          return;
        }
        res.setHeader('Content-Type', image.contentType);
        res.setHeader('Cache-Control', 'private, no-store');
        res.send(image.body);
        return;
      }

      res.status(400).end();
    } catch (err) {
      next(err);
    }
  }

  app.get('/api/images/tickets/:id/photo', ticketPhotoRoute);
  app.post('/api/images/tickets/:id/photo', ticketPhotoRoute);
}
