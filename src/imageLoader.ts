const API_BASE = import.meta.env.VITE_API_BASE || '/api';
import { appendCacheKey } from './imageCachePolicy';

const MAX_CACHE_SIZE = 50;
const imageCache = new Map<string, string>();
const _cacheKeys: string[] = [];
const settingImageLoads = new Map<string, Promise<string>>();

export class TicketPhotoLoadError extends Error {
  constructor(message: string, public status: number) {
    super(message);
    this.name = 'TicketPhotoLoadError';
  }
}

function _cacheSet(key: string, url: string) {
  if (imageCache.has(key)) {
    const oldUrl = imageCache.get(key);
    if (oldUrl && oldUrl.startsWith('blob:')) URL.revokeObjectURL(oldUrl);
  }
  imageCache.set(key, url);
  _cacheKeys.splice(0, _cacheKeys.length, ...appendCacheKey(_cacheKeys, key));
  while (_cacheKeys.length > MAX_CACHE_SIZE) {
    const oldest = _cacheKeys.shift();
    if (oldest && imageCache.has(oldest)) {
      const oldUrl = imageCache.get(oldest);
      if (oldUrl && oldUrl.startsWith('blob:')) URL.revokeObjectURL(oldUrl);
      imageCache.delete(oldest);
    }
  }
}

function _cacheDelete(cacheKey: string) {
  const old = imageCache.get(cacheKey);
  if (old?.startsWith('blob:')) URL.revokeObjectURL(old);
  imageCache.delete(cacheKey);
  for (let index = _cacheKeys.length - 1; index >= 0; index--) {
    if (_cacheKeys[index] === cacheKey) _cacheKeys.splice(index, 1);
  }
}

export async function loadSettingImage(key: string): Promise<string> {
  const cacheKey = `setting:${key}`;
  if (imageCache.has(cacheKey)) return imageCache.get(cacheKey)!;
  const inFlight = settingImageLoads.get(cacheKey);
  if (inFlight) return inFlight;

  const load = (async () => {
    try {
      const res = await fetch(`${API_BASE}/images/settings/${key}`, { credentials: 'include' });
      if (!res.ok) return '';
      if (res.status === 204) return '';
      const contentType = (res.headers.get('content-type') || '').toLowerCase();
      if (!contentType.startsWith('image/')) return '';
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      _cacheSet(cacheKey, url);
      return url;
    } catch { return ''; }
    finally {
      settingImageLoads.delete(cacheKey);
    }
  })();
  settingImageLoads.set(cacheKey, load);
  return load;
}

export async function loadTicketPhoto(ticketId: string, proof?: { idNumber: string; verifyCode: string } | { ticketAccessToken: string }): Promise<string> {
  const cacheKey = `ticket:${ticketId}`;
  if (imageCache.has(cacheKey)) return imageCache.get(cacheKey)!;
  try {
    const res = await fetch(`${API_BASE}/images/tickets/${ticketId}/photo`, proof ? {
      method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(proof),
    } : { credentials: 'include' });
    if (res.status === 204) return '';
    if (!res.ok) {
      if (proof) throw new TicketPhotoLoadError('照片读取失败，请重新验证凭证', res.status);
      return '';
    }
    const contentType = (res.headers.get('content-type') || '').toLowerCase();
    if (!contentType.startsWith('image/')) return '';
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    _cacheSet(cacheKey, url);
    return url;
  } catch (error) {
    if (proof) {
      if (error instanceof TicketPhotoLoadError) throw error;
      throw new TicketPhotoLoadError('照片暂时无法读取，请稍后重试', 0);
    }
    return '';
  }
}

export function invalidateTicketPhotoCache(ticketId?: string) {
  if (ticketId) {
    _cacheDelete(`ticket:${ticketId}`);
    return;
  }
  for (const key of [..._cacheKeys]) {
    if (key.startsWith('ticket:')) _cacheDelete(key);
  }
}

// Invalidate cached images when settings change
export function invalidateSettingCache(key?: string) {
  if (key) {
    const cacheKey = 'setting:' + key;
    _cacheDelete(cacheKey);
  } else {
    const remainingKeys: string[] = [];
    for (const k of _cacheKeys) {
      if (k.startsWith('setting:')) {
        const old = imageCache.get(k);
        if (old && old.startsWith('blob:')) URL.revokeObjectURL(old);
        imageCache.delete(k);
      } else {
        remainingKeys.push(k);
      }
    }
    _cacheKeys.splice(0, _cacheKeys.length, ...remainingKeys);
  }
}
