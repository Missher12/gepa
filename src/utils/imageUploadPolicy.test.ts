import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { imageUploadErrorMessage, imageUploadRequestErrorMessage, shouldNormalizeImageUpload } from './imageUploadPolicy.ts';

describe('image upload policy', () => {
  it('normalizes all browser image uploads before they reach the strict server image policy', () => {
    assert.equal(shouldNormalizeImageUpload('image/jpeg'), true);
    assert.equal(shouldNormalizeImageUpload('image/heic'), true);
    assert.equal(shouldNormalizeImageUpload('image/png'), true);
    assert.equal(shouldNormalizeImageUpload('application/pdf'), false);
  });

  it('explains unsupported or unreadable image uploads without asking users to retry blindly', () => {
    assert.equal(imageUploadErrorMessage('unsupported'), '请选择 JPG、PNG、WebP 或 HEIC 格式的照片');
    assert.equal(imageUploadErrorMessage('unreadable'), '无法读取这张照片，请更换一张 JPG、PNG、WebP 或 HEIC 照片');
  });

  it('keeps the server rejection reason visible when an upload request fails', () => {
    assert.equal(imageUploadRequestErrorMessage(new Error('身份验证失败')), '身份验证失败');
    assert.equal(imageUploadRequestErrorMessage(null), '照片上传失败，请检查照片后重试');
  });
});
