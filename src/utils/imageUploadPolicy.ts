const MAX_SOURCE_BYTES = 20 * 1024 * 1024;
const MAX_OUTPUT_BYTES = 4 * 1024 * 1024;
const MAX_OUTPUT_DIMENSION = 4096;
const MAX_OUTPUT_PIXELS = 16_000_000;

export type ImageUploadFailure = 'unsupported' | 'too-large' | 'unreadable' | 'processing';

export class ImageUploadError extends Error {
  constructor(public readonly reason: ImageUploadFailure) {
    super(imageUploadErrorMessage(reason));
  }
}

export function shouldNormalizeImageUpload(mimeType: string): boolean {
  return mimeType.toLowerCase().startsWith('image/') && mimeType.toLowerCase() !== 'image/svg+xml';
}

export function imageUploadErrorMessage(reason: ImageUploadFailure): string {
  if (reason === 'unsupported') return '请选择 JPG、PNG、WebP 或 HEIC 格式的照片';
  if (reason === 'too-large') return '图片文件不能超过 20MB';
  if (reason === 'unreadable') return '无法读取这张照片，请更换一张 JPG、PNG、WebP 或 HEIC 照片';
  return '照片处理失败，请更换一张清晰正面照后重试';
}

export function imageUploadRequestErrorMessage(error: unknown): string {
  return error instanceof Error && error.message ? error.message : '照片上传失败，请检查照片后重试';
}

function loadImage(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const image = new Image();
    image.onload = () => {
      URL.revokeObjectURL(url);
      resolve(image);
    };
    image.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new ImageUploadError('unreadable'));
    };
    image.src = url;
  });
}

function outputDimensions(width: number, height: number) {
  const byDimension = Math.min(1, MAX_OUTPUT_DIMENSION / Math.max(width, height));
  const byPixels = Math.min(1, Math.sqrt(MAX_OUTPUT_PIXELS / (width * height)));
  const scale = Math.min(byDimension, byPixels);
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

function canvasBlob(canvas: HTMLCanvasElement, quality: number, mimeType: 'image/jpeg' | 'image/png'): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => blob ? resolve(blob) : reject(new ImageUploadError('processing')), mimeType, quality);
  });
}

function blobDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => typeof reader.result === 'string' ? resolve(reader.result) : reject(new ImageUploadError('processing'));
    reader.onerror = () => reject(new ImageUploadError('processing'));
    reader.readAsDataURL(blob);
  });
}

export async function prepareImageUpload(
  file: File,
  options: { preserveTransparency?: boolean } = {},
): Promise<string> {
  if (!shouldNormalizeImageUpload(file.type)) throw new ImageUploadError('unsupported');
  if (file.size > MAX_SOURCE_BYTES) throw new ImageUploadError('too-large');

  const image = await loadImage(file);
  const base = outputDimensions(image.naturalWidth || image.width, image.naturalHeight || image.height);
  if (!base.width || !base.height) throw new ImageUploadError('unreadable');

  const canvas = document.createElement('canvas');
  const context = canvas.getContext('2d');
  if (!context) throw new ImageUploadError('processing');

  let width = base.width;
  let height = base.height;
  const outputMimeType = options.preserveTransparency ? 'image/png' : 'image/jpeg';
  for (const quality of [0.86, 0.78, 0.7, 0.62]) {
    canvas.width = width;
    canvas.height = height;
    context.drawImage(image, 0, 0, width, height);
    const blob = await canvasBlob(canvas, quality, outputMimeType);
    if (blob.size <= MAX_OUTPUT_BYTES) return blobDataUrl(blob);
    width = Math.max(1, Math.round(width * 0.8));
    height = Math.max(1, Math.round(height * 0.8));
  }
  throw new ImageUploadError('processing');
}
