import type { NextFunction, Request, RequestHandler, Response } from 'express';
import { hasAnyPermission, hasPermission, type PermissionSubject } from './permissionPolicy.js';
import {
  IdentityVerificationServiceError,
  type IdentityVerificationSubjectResult,
} from './identityVerificationService.js';
import { applySensitivePublicResponsePrivacy } from './sensitivePublicResponsePolicy.js';

const MAX_SUBJECTS = 50;

type VerificationService = {
  verifySubjects(input: {
    enabled: boolean;
    eventId: string;
    actorBinding: string;
    subjects: unknown;
  }): Promise<IdentityVerificationSubjectResult[]>;
};

type StateReader = () => Promise<any>;
type PrivacyWriter = (response: { setHeader(name: string, value: string): unknown }) => void;
type AuthenticatedUser = PermissionSubject & { userId?: unknown };

export type IdentityVerificationContext = 'exhibitor' | 'signee' | 'ticket' | 'ticket_import';

export function canRequestIdentityVerification(
  user: AuthenticatedUser | undefined,
  context: IdentityVerificationContext,
): boolean {
  if (context === 'exhibitor') return hasPermission(user, 'events');
  if (context === 'signee') return hasAnyPermission(user, ['events', 'sign_in', 'data_cleaning']);
  return hasPermission(user, 'tickets');
}

function parseContext(value: unknown): IdentityVerificationContext | null {
  return value === 'exhibitor' || value === 'signee' || value === 'ticket' || value === 'ticket_import'
    ? value
    : null;
}

function validateSubjects(subjects: unknown, response: Response): boolean {
  if (!Array.isArray(subjects) || subjects.length === 0 || subjects.length > MAX_SUBJECTS) {
    response.status(400).json({ error: `单次身份核验数量必须为 1–${MAX_SUBJECTS}` });
    return false;
  }
  return true;
}

function findEvent(state: any, eventId: string) {
  return (Array.isArray(state?.events) ? state.events : [])
    .find((event: any) => String(event?.id || '') === eventId);
}

function handleVerificationError(error: unknown, response: Response, next: NextFunction) {
  if (error instanceof IdentityVerificationServiceError) {
    response.status(error.status).json({ error: error.message });
    return;
  }
  const status = Number((error as any)?.status);
  if (Number.isInteger(status) && status >= 400 && status <= 599) {
    response.status(status).json({ error: String((error as any)?.message || '身份核验失败') });
    return;
  }
  next(error);
}

export function createAuthenticatedIdentityVerificationHandler(options: {
  readState: StateReader;
  service: VerificationService;
  applyResponsePrivacy?: PrivacyWriter;
}): RequestHandler {
  const applyPrivacy = options.applyResponsePrivacy || applySensitivePublicResponsePrivacy;
  return async (request: Request, response: Response, next: NextFunction) => {
    applyPrivacy(response);
    try {
      const user = (request as any).user as AuthenticatedUser | undefined;
      const context = parseContext(request.body?.context);
      if (!context) {
        response.status(400).json({ error: '身份核验场景无效' });
        return;
      }
      if (!canRequestIdentityVerification(user, context)) {
        response.status(403).json({ error: 'Forbidden: identity verification access required' });
        return;
      }
      const userId = String(user?.userId ?? '').trim();
      if (!userId) {
        response.status(401).json({ error: 'Unauthorized' });
        return;
      }
      if (!validateSubjects(request.body?.subjects, response)) return;
      const eventId = String(request.params.eventId || '');
      const state = await options.readState();
      const event = findEvent(state, eventId);
      if (!event) {
        response.status(404).json({ error: '活动不存在' });
        return;
      }
      const results = await options.service.verifySubjects({
        enabled: event.identityVerificationEnabled === true,
        eventId,
        actorBinding: `user:${userId}`,
        subjects: request.body.subjects,
      });
      response.json({ results });
    } catch (error) {
      handleVerificationError(error, response, next);
    }
  };
}

export function createExhibitorIdentityVerificationHandler(options: {
  readState: StateReader;
  service: VerificationService;
  authorizeExhibitorSession(input: {
    eventId: string;
    token: string;
    state: any;
  }): Promise<{ actorBinding: string } | null> | { actorBinding: string } | null;
  applyResponsePrivacy?: PrivacyWriter;
}): RequestHandler {
  const applyPrivacy = options.applyResponsePrivacy || applySensitivePublicResponsePrivacy;
  return async (request: Request, response: Response, next: NextFunction) => {
    applyPrivacy(response);
    try {
      if (!validateSubjects(request.body?.subjects, response)) return;
      const eventId = String(request.params.eventId || '');
      const state = await options.readState();
      const event = findEvent(state, eventId);
      if (!event) {
        response.status(404).json({ error: '活动不存在' });
        return;
      }
      const token = typeof request.body?.exhSessionToken === 'string'
        ? request.body.exhSessionToken
        : '';
      const authorization = token
        ? await options.authorizeExhibitorSession({ eventId, token, state })
        : null;
      if (!authorization?.actorBinding) {
        response.status(401).json({ error: '会话已失效，请重新输入商务密码' });
        return;
      }
      const results = await options.service.verifySubjects({
        enabled: event.identityVerificationEnabled === true,
        eventId,
        actorBinding: authorization.actorBinding,
        subjects: request.body.subjects,
      });
      response.json({ results });
    } catch (error) {
      handleVerificationError(error, response, next);
    }
  };
}
