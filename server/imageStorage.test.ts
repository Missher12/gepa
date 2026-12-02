import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, it } from 'node:test';
import { createImageStorage } from './imageStorage.js';

describe('image storage', () => {
  const pngData = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/ScL9WQAAAABJRU5ErkJggg==';
  const replacementPngData = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Y9PJDwAAAAASUVORK5CYII=';

  it('saves base64 image data under an immutable content-versioned safe filename', async () => {
    const dir = await mkdtemp(path.join(tmpdir(), 'verify-images-'));
    try {
      const storage = createImageStorage(dir);
      const url = await storage.save('../portal logo', pngData);

      assert.match(url, /^\/api\/images\/portal_logo-[a-f0-9]{16}\.png$/);
      const filename = url.split('/').pop()!;
      const written = await readFile(path.join(dir, filename));
      assert.deepEqual(written, Buffer.from(pngData.split(',')[1], 'base64'));

      const changed = await storage.save('../portal logo', replacementPngData);
      assert.notEqual(changed, url);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it('saves protected image files with a safe content-addressed filename', async () => {
    const dir = await mkdtemp(path.join(tmpdir(), 'verify-ticket-images-'));
    try {
      const storage = createImageStorage(dir);
      const filename = await storage.saveFile('../ticket photo', pngData);

      assert.match(filename, /^ticket_photo-[a-f0-9]{16}\.png$/);
      assert.equal(filename.includes('/'), false);
      assert.deepEqual(await readFile(path.join(dir, filename)), pngBody(pngData));
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it('removes only validated image filenames', async () => {
    const dir = await mkdtemp(path.join(tmpdir(), 'verify-ticket-images-'));
    try {
      const storage = createImageStorage(dir);
      const filename = await storage.saveFile('ticket', pngData);
      assert.equal(await storage.remove(filename), true);
      assert.equal(await storage.exists(filename), false);
      assert.equal(await storage.remove('../secret.png'), false);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it('passes through external URLs and empty values without writing', async () => {
    const dir = await mkdtemp(path.join(tmpdir(), 'verify-images-'));
    try {
      const storage = createImageStorage(dir);
      assert.equal(await storage.save('logo', 'https://example.com/logo.png'), 'https://example.com/logo.png');
      assert.equal(await storage.save('logo', ''), '');
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it('rejects unsafe data image formats', async () => {
    const dir = await mkdtemp(path.join(tmpdir(), 'verify-images-'));
    try {
      const storage = createImageStorage(dir);
      await assert.rejects(
        () => storage.save('logo', 'data:image/svg+xml;base64,PHN2Zy8+'),
        /Invalid image data URL/,
      );
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it('rejects non-data values when saving a protected image file', async () => {
    const dir = await mkdtemp(path.join(tmpdir(), 'verify-images-'));
    try {
      const storage = createImageStorage(dir);
      await assert.rejects(() => storage.saveFile('ticket', 'https://example.com/photo.png'), /Invalid image data URL/);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it('rejects unsafe image filenames before sendFile', () => {
    const storage = createImageStorage('/app/data/images');
    assert.equal(storage.filePath('../secret'), null);
    assert.equal(storage.filePath('/etc/passwd'), null);
    assert.equal(storage.filePath('subdir/logo.png'), null);
    assert.equal(storage.filePath('logo%2Fsecret.png'), null);
    assert.equal(storage.filePath('logo.png\u0000.jpg'), null);
    assert.equal(storage.filePath('logo.svg'), null);
    assert.equal(storage.filePath('logo.php'), null);
    assert.equal(storage.filePath(''), null);
    assert.equal(storage.filePath('logo.png'), '/app/data/images/logo.png');
  });

  it('maps known extensions to response MIME types', () => {
    const storage = createImageStorage('/app/data/images');
    assert.equal(storage.mimeType('logo.webp'), 'image/webp');
    assert.equal(storage.mimeType('logo.svg'), 'image/svg+xml');
    assert.equal(storage.mimeType('logo.unknown'), 'image/png');
  });
});

function pngBody(data: string): Buffer {
  return Buffer.from(data.split(',')[1], 'base64');
}
