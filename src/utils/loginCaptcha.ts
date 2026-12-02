const CAPTCHA_ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';

function randomInt(max: number): number {
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    const buf = new Uint32Array(1);
    crypto.getRandomValues(buf);
    return buf[0] % max;
  }
  return Math.floor(Math.random() * max);
}

/**
 * Generates a readable 4-character anti-bot graphical captcha excluding ambiguous glyphs (0/O/1/I).
 */
export function generateLoginCaptchaCode(length = 4): string {
  const safeLen = Math.max(4, Math.min(6, Math.floor(length)));
  let result = '';
  for (let i = 0; i < safeLen; i += 1) {
    result += CAPTCHA_ALPHABET.charAt(randomInt(CAPTCHA_ALPHABET.length));
  }
  return result;
}

/**
 * Verifies user captcha input case-insensitively without allowing empty bypasses.
 */
export function verifyLoginCaptcha(input: string, expected: string): boolean {
  const a = String(input || '').trim().toUpperCase();
  const b = String(expected || '').trim().toUpperCase();
  if (!a || !b || a.length !== b.length) return false;
  return a === b;
}

/**
 * Generates a 6-digit dynamic verification code for SMS/Email login mode.
 */
export function generateDynamicLoginCode(): string {
  const digits = [];
  for (let i = 0; i < 6; i += 1) {
    digits.push(String(randomInt(10)));
  }
  return digits.join('');
}

export function validateLoginAccount(
  account: string,
  mode: 'password' | 'code',
): { ok: boolean; error?: string } {
  const trimmed = String(account || '').trim();
  if (!trimmed) {
    return {
      ok: false,
      error: mode === 'code' ? '请输入手机号或工作邮箱' : '请输入管理员账号或邮箱',
    };
  }
  if (mode === 'code') {
    const isPhone = /^1\d{10}$/.test(trimmed);
    const isEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed);
    if (!isPhone && !isEmail) {
      return { ok: false, error: '请输入有效的 11 位手机号或邮箱地址' };
    }
  }
  return { ok: true };
}
