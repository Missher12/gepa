export interface OriginPolicy {
  allowedOrigins: string[];
  isAllowed(origin: string | undefined, host: string | undefined): boolean;
  corsOptions(origin: string | undefined, host: string | undefined): { origin: boolean | string; credentials?: boolean };
}

function parseAllowedOrigins(raw: string | undefined): string[] {
  return (raw || '')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);
}

function hostFromOrigin(origin: string): string | null {
  try {
    return new URL(origin).host;
  } catch {
    return null;
  }
}

export function createOriginPolicy(rawCorsOrigin: string | undefined): OriginPolicy {
  const allowedOrigins = parseAllowedOrigins(rawCorsOrigin);

  function isAllowed(origin: string | undefined, host: string | undefined): boolean {
    if (!origin) return true;
    if (allowedOrigins.includes(origin)) return true;
    if (allowedOrigins.length > 0 || !host) return false;

    const originHost = hostFromOrigin(origin);
    return originHost === host;
  }

  return {
    allowedOrigins,
    isAllowed,
    corsOptions(origin: string | undefined, host: string | undefined) {
      if (!origin) return { origin: true };
      if (isAllowed(origin, host)) return { origin, credentials: true };
      return { origin: false };
    },
  };
}
