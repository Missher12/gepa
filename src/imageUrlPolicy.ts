const imageKeys = [
  'systemLogo',
  'systemFavicon',
  'loginBackground',
  'portalBackground',
  'scanBackground',
  'portalLogo',
  'guestPortalBackground',
] as const;

const imageLabels: Record<(typeof imageKeys)[number], string> = {
  systemLogo: '系统 Logo',
  systemFavicon: '网页图标',
  loginBackground: '登录页背景',
  portalBackground: '展商通行证背景',
  scanBackground: '扫码核销背景',
  portalLogo: 'Portal Logo',
  guestPortalBackground: '活动赠票通背景',
};

const maxImageBytes = 5 * 1024 * 1024;
const localStoredImagePattern = /^\/api\/images\/[a-zA-Z0-9_-]+\.(png|jpe?g|gif|webp)$/i;
const dataImagePattern = /^data:image\/(png|jpe?g|gif|webp);base64,([A-Za-z0-9+/]+={0,2})$/i;

export function isAllowedSettingsImageSource(value: unknown): boolean {
  if (value === undefined || value === null || value === '') return true;
  if (typeof value !== 'string') return false;
  const trimmed = value.trim();
  if (!trimmed) return true;
  if (localStoredImagePattern.test(trimmed)) return true;
  if (trimmed.startsWith('https://')) return true;
  const dataMatch = trimmed.match(dataImagePattern);
  if (!dataMatch) return false;
  try {
    const byteLength = atob(dataMatch[2]).length;
    return byteLength <= maxImageBytes;
  } catch {
    return false;
  }
}

export function validateSettingsImageFields(settings: Record<string, unknown>): { ok: true } | { ok: false; key: string; label: string } {
  for (const key of imageKeys) {
    if (!isAllowedSettingsImageSource(settings[key])) {
      return { ok: false, key, label: imageLabels[key] };
    }
  }
  return { ok: true };
}

export function stripUnsafeSettingsImages<T extends Record<string, unknown>>(settings: T): T {
  const next = { ...settings };
  for (const key of imageKeys) {
    if (!isAllowedSettingsImageSource(next[key])) {
      delete next[key];
    }
  }
  return next;
}
