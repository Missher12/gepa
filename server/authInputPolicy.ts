type LoginInput =
  | { ok: true; username: string; password: string }
  | { ok: false };

export function normalizeLoginInput(body: unknown): LoginInput {
  if (!body || typeof body !== 'object') return { ok: false };
  const source = body as Record<string, unknown>;
  if (typeof source.username !== 'string' || typeof source.password !== 'string') {
    return { ok: false };
  }

  const username = source.username.trim();
  const password = source.password;
  if (!username || !password || username.length > 256 || password.length > 256) {
    return { ok: false };
  }

  return { ok: true, username, password };
}
