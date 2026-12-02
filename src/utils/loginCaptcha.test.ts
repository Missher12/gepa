import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  generateDynamicLoginCode,
  generateLoginCaptchaCode,
  validateLoginAccount,
  verifyLoginCaptcha,
} from './loginCaptcha';

describe('login captcha and verification helpers', () => {
  it('generates unambiguous 4-character graphical captcha codes', () => {
    for (let i = 0; i < 20; i += 1) {
      const code = generateLoginCaptchaCode();
      assert.equal(code.length, 4);
      assert.match(code, /^[23456789ABCDEFGHJKLMNPQRSTUVWXYZ]{4}$/);
      assert.doesNotMatch(code, /[0O1I]/);
    }
  });

  it('verifies graphical captcha case-insensitively and rejects empty or wrong codes', () => {
    assert.equal(verifyLoginCaptcha('ab7k', 'AB7K'), true);
    assert.equal(verifyLoginCaptcha('  AB7K ', 'AB7K'), true);
    assert.equal(verifyLoginCaptcha('', 'AB7K'), false);
    assert.equal(verifyLoginCaptcha('AB7', 'AB7K'), false);
    assert.equal(verifyLoginCaptcha('ZZZZ', 'AB7K'), false);
  });

  it('generates 6-digit numeric dynamic codes and validates login accounts', () => {
    const code = generateDynamicLoginCode();
    assert.match(code, /^\d{6}$/);

    assert.equal(validateLoginAccount('admin@local', 'password').ok, true);
    assert.equal(validateLoginAccount('', 'password').ok, false);
    assert.equal(validateLoginAccount('13800138000', 'code').ok, true);
    assert.equal(validateLoginAccount('ops@ffacg.com', 'code').ok, true);
    assert.equal(validateLoginAccount('bad-contact', 'code').ok, false);
  });
});
