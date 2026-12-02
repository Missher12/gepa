import { isAllowedImageDataUrl } from './imageDataPolicy.js';

const localImagePath = /^\/api\/images\/[a-zA-Z0-9_-]+\.(png|jpe?g|gif|webp)$/i;
const protectedTicketPhotoPath = /^protected-ticket-photo:([a-zA-Z0-9_-]+-[a-f0-9]{16}\.(?:png|jpe?g|gif|webp))$/i;

export function protectedTicketPhotoFilename(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  return protectedTicketPhotoPath.exec(value)?.[1] || null;
}

export function protectedTicketPhotoReference(filename: string): string {
  const reference = `protected-ticket-photo:${filename}`;
  if (!protectedTicketPhotoFilename(reference)) throw new Error('Invalid protected ticket photo filename');
  return reference;
}

function isCredentialFreeHttpsUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && !!url.hostname && !url.username && !url.password;
  } catch {
    return false;
  }
}

function isAllowedImageReference(value: unknown, options: { data: boolean; local: boolean; remote: boolean }): boolean {
  if (value === undefined || value === null || value === '') return true;
  if (typeof value !== 'string') return false;
  const trimmed = value.trim();
  if (!trimmed) return true;
  if (options.data && isAllowedImageDataUrl(trimmed)) return true;
  if (options.local && localImagePath.test(trimmed)) return true;
  return options.remote && isCredentialFreeHttpsUrl(trimmed);
}

export function isAllowedAvatarReference(value: unknown): boolean {
  return isAllowedImageReference(value, { data: true, local: true, remote: true });
}

export function isAllowedStoredImageReference(value: unknown): boolean {
  return isAllowedImageReference(value, { data: true, local: true, remote: true });
}

export function isAllowedTicketPhotoReference(value: unknown): boolean {
  if (value === undefined || value === null || value === '') return true;
  return typeof value === 'string' && (isAllowedImageDataUrl(value) || !!protectedTicketPhotoFilename(value));
}
