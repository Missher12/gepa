import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { isAllowedImageDataUrl, parseImageDataUrl } from './imageDataPolicy.js';

describe('image data policy', () => {
  const png1x1 = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/ScL9WQAAAABJRU5ErkJggg==';

  it('accepts a real raster container with safe dimensions', () => {
    const png = parseImageDataUrl(`data:image/png;base64,${png1x1}`);
    assert.equal(png?.mimeType, 'image/png');
    assert.equal(png?.extension, 'png');
  });

  it('rejects svg and non-image data URLs', () => {
    assert.equal(isAllowedImageDataUrl('data:image/svg+xml;base64,PHN2Zy8+'), false);
    assert.equal(isAllowedImageDataUrl('data:text/html;base64,PGgxPmhpPC9oMT4='), false);
  });

  it('rejects malformed base64 payloads', () => {
    assert.equal(isAllowedImageDataUrl('data:image/png;base64,not valid base64'), false);
    assert.equal(isAllowedImageDataUrl('data:image/png,abc'), false);
  });

  it('rejects payloads that only pretend to be an image', () => {
    assert.equal(isAllowedImageDataUrl('data:image/png;base64,aGVsbG8='), false);
    assert.equal(isAllowedImageDataUrl('data:image/png;base64,PGgxPmhpPC9oMT4='), false);
    assert.equal(isAllowedImageDataUrl(`data:image/jpeg;base64,${png1x1}`), false);
  });

  it('rejects images whose declared canvas is too large', () => {
    const oversized = Buffer.concat([
      Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
      Buffer.from([0x00, 0x00, 0x00, 0x0d]),
      Buffer.from('IHDR'),
      Buffer.from([0x00, 0x00, 0x27, 0x10, 0x00, 0x00, 0x27, 0x10]),
    ]).toString('base64');
    assert.equal(isAllowedImageDataUrl(`data:image/png;base64,${oversized}`), false);
  });

  it('rejects decoded images over the configured limit', () => {
    assert.equal(isAllowedImageDataUrl(`data:image/png;base64,${png1x1}`, { maxBytes: 5 }), false);
    assert.equal(isAllowedImageDataUrl(`data:image/png;base64,${png1x1}`, { maxBytes: 100 }), true);
  });
});
