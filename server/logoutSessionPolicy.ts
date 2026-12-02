import { nextSessionVersion } from './sessionVersionPolicy.js';

type SessionUser = {
  id?: unknown;
  sessionVersion?: unknown;
};

export function invalidateUserSession(users: SessionUser[], userId: string): boolean {
  const user = users.find((item) => String(item.id || '') === userId);
  if (!user) return false;
  user.sessionVersion = nextSessionVersion(user.sessionVersion);
  return true;
}
