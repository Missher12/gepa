import { isCurrentSessionVersion } from './sessionVersionPolicy.js';

type TokenIdentity = {
  username?: unknown;
  role?: unknown;
  userId?: unknown;
  sv?: unknown;
};

type StoredUser = {
  [key: string]: any;
  id?: unknown;
  name?: unknown;
  phone?: unknown;
  email?: unknown;
  status?: unknown;
  sessionVersion?: unknown;
};

export function findUserForToken<T extends StoredUser>(users: T[], token: TokenIdentity): T | undefined {
  if (typeof token.userId === 'string' && token.userId) {
    return users.find((user) => String(user.id) === token.userId);
  }
  if (typeof token.username !== 'string' || !token.username) return undefined;
  return users.find((user) => user.name === token.username || user.phone === token.username || user.email === token.username);
}

export function resolveAuthenticatedUser<T extends StoredUser>(users: T[], token: TokenIdentity): T | false {
  const user = findUserForToken(users, token);
  if (!user || user.status !== 'active') return false;
  return isCurrentSessionVersion(token.sv, user.sessionVersion) ? user : false;
}
