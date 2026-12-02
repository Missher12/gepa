const allowedImageTypes: Record<string, { mimeType: string; extension: string }> = {
  png: { mimeType: 'image/png', extension: 'png' },
  jpeg: { mimeType: 'image/jpeg', extension: 'jpg' },
  jpg: { mimeType: 'image/jpeg', extension: 'jpg' },
  gif: { mimeType: 'image/gif', extension: 'gif' },
  webp: { mimeType: 'image/webp', extension: 'webp' },
};

export interface ImageDataPolicyOptions {
  maxBytes?: number;
  maxPixels?: number;
  maxDimension?: number;
}

export interface ParsedImageData {
  mimeType: string;
  extension: string;
  buffer: Buffer;
}

const DEFAULT_MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const DEFAULT_MAX_IMAGE_PIXELS = 20_000_000;
const DEFAULT_MAX_IMAGE_DIMENSION = 8192;

type ImageDimensions = { width: number; height: number };

function pngDimensions(buffer: Buffer): ImageDimensions | null {
  if (buffer.length < 24
    || !buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
    || buffer.toString('ascii', 12, 16) !== 'IHDR') return null;
  return { width: buffer.readUInt32BE(16), height: buffer.readUInt32BE(20) };
}

function gifDimensions(buffer: Buffer): ImageDimensions | null {
  if (buffer.length < 10 || !['GIF87a', 'GIF89a'].includes(buffer.toString('ascii', 0, 6))) return null;
  return { width: buffer.readUInt16LE(6), height: buffer.readUInt16LE(8) };
}

function jpegDimensions(buffer: Buffer): ImageDimensions | null {
  if (buffer.length < 4 || buffer[0] !== 0xff || buffer[1] !== 0xd8) return null;
  for (let offset = 2; offset + 8 < buffer.length;) {
    if (buffer[offset] !== 0xff) return null;
    while (buffer[offset] === 0xff) offset++;
    const marker = buffer[offset++];
    if (marker === 0xd9 || marker === 0xda) break;
    if (offset + 2 > buffer.length) return null;
    const segmentLength = buffer.readUInt16BE(offset);
    if (segmentLength < 2 || offset + segmentLength > buffer.length) return null;
    if ([0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf].includes(marker)) {
      if (segmentLength < 7) return null;
      return { width: buffer.readUInt16BE(offset + 5), height: buffer.readUInt16BE(offset + 3) };
    }
    offset += segmentLength;
  }
  return null;
}

function readUInt24LE(buffer: Buffer, offset: number): number {
  return buffer[offset] | (buffer[offset + 1] << 8) | (buffer[offset + 2] << 16);
}

function webpDimensions(buffer: Buffer): ImageDimensions | null {
  if (buffer.length < 20 || buffer.toString('ascii', 0, 4) !== 'RIFF' || buffer.toString('ascii', 8, 12) !== 'WEBP') return null;
  for (let offset = 12; offset + 8 <= buffer.length;) {
    const chunk = buffer.toString('ascii', offset, offset + 4);
    const chunkLength = buffer.readUInt32LE(offset + 4);
    const payload = offset + 8;
    if (payload + chunkLength > buffer.length) return null;
    if (chunk === 'VP8X' && chunkLength >= 10) {
      return { width: 1 + readUInt24LE(buffer, payload + 4), height: 1 + readUInt24LE(buffer, payload + 7) };
    }
    if (chunk === 'VP8 ' && chunkLength >= 10 && buffer[payload + 3] === 0x9d && buffer[payload + 4] === 0x01 && buffer[payload + 5] === 0x2a) {
      return { width: buffer.readUInt16LE(payload + 6) & 0x3fff, height: buffer.readUInt16LE(payload + 8) & 0x3fff };
    }
    if (chunk === 'VP8L' && chunkLength >= 5 && buffer[payload] === 0x2f) {
      return {
        width: 1 + (buffer[payload + 1] | ((buffer[payload + 2] & 0x3f) << 8)),
        height: 1 + ((buffer[payload + 2] >> 6) | (buffer[payload + 3] << 2) | ((buffer[payload + 4] & 0x0f) << 10)),
      };
    }
    offset = payload + chunkLength + (chunkLength % 2);
  }
  return null;
}

function imageDimensions(imageType: string, buffer: Buffer): ImageDimensions | null {
  if (imageType === 'png') return pngDimensions(buffer);
  if (imageType === 'gif') return gifDimensions(buffer);
  if (imageType === 'jpeg' || imageType === 'jpg') return jpegDimensions(buffer);
  if (imageType === 'webp') return webpDimensions(buffer);
  return null;
}

function hasSafeDimensions(dimensions: ImageDimensions, options: ImageDataPolicyOptions): boolean {
  const maxDimension = options.maxDimension ?? DEFAULT_MAX_IMAGE_DIMENSION;
  const maxPixels = options.maxPixels ?? DEFAULT_MAX_IMAGE_PIXELS;
  return Number.isInteger(dimensions.width) && Number.isInteger(dimensions.height)
    && dimensions.width > 0 && dimensions.height > 0
    && dimensions.width <= maxDimension && dimensions.height <= maxDimension
    && dimensions.width * dimensions.height <= maxPixels;
}

export function parseImageDataUrl(value: string, options: ImageDataPolicyOptions = {}): ParsedImageData | null {
  const match = value.match(/^data:image\/([a-zA-Z0-9+.-]+);base64,([A-Za-z0-9+/]+={0,2})$/);
  if (!match) return null;

  const imageType = match[1].toLowerCase();
  const allowed = allowedImageTypes[imageType];
  if (!allowed) return null;

  const base64 = match[2];
  if (base64.length % 4 !== 0) return null;

  const buffer = Buffer.from(base64, 'base64');
  if (buffer.length === 0 || buffer.length > (options.maxBytes ?? DEFAULT_MAX_IMAGE_BYTES)) return null;
  const dimensions = imageDimensions(imageType, buffer);
  if (!dimensions || !hasSafeDimensions(dimensions, options)) return null;

  return { ...allowed, buffer };
}

export function isAllowedImageDataUrl(value: string, options: ImageDataPolicyOptions = {}): boolean {
  return parseImageDataUrl(value, options) !== null;
}
