import { access, mkdir, unlink, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { parseImageDataUrl } from './imageDataPolicy.js';

const mimeMap: Record<string, string> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  svg: 'image/svg+xml',
  webp: 'image/webp',
};

function safeImageName(name: string) {
  return name.replace(/[^a-zA-Z0-9_-]/g, '_').replace(/^_+/, '') || 'image';
}

export function createImageStorage(imageDir: string) {
  const allowedFilename = /^[a-zA-Z0-9_-]+\.(png|jpe?g|gif|webp)$/i;

  function filePath(filename: string) {
    if (!filename || !allowedFilename.test(filename)) return null;
    const baseDir = path.resolve(imageDir);
    const candidate = path.resolve(baseDir, filename);
    if (!candidate.startsWith(baseDir + path.sep)) return null;
    return candidate;
  }

  return {
    async saveFile(key: string, data: string) {
      const image = parseImageDataUrl(data);
      if (!image) throw new Error('Invalid image data URL');

      const contentVersion = createHash('sha256').update(image.buffer).digest('hex').slice(0, 16);
      const filename = `${safeImageName(key)}-${contentVersion}.${image.extension}`;
      await mkdir(imageDir, { recursive: true });
      await writeFile(path.join(imageDir, filename), image.buffer);
      return filename;
    },

    async save(key: string, data: string) {
      if (!data || !data.startsWith('data:')) return data;

      const filename = await this.saveFile(key, data);
      return `/api/images/${filename}`;
    },

    filePath,

    async exists(filename: string) {
      const candidate = filePath(filename);
      if (!candidate) return false;
      try {
        await access(candidate);
        return true;
      } catch {
        return false;
      }
    },

    async remove(filename: string) {
      const candidate = filePath(filename);
      if (!candidate) return false;
      try {
        await unlink(candidate);
        return true;
      } catch {
        return false;
      }
    },

    mimeType(filename: string) {
      const ext = filename.split('.').pop()?.toLowerCase() || '';
      return mimeMap[ext] || 'image/png';
    },
  };
}
