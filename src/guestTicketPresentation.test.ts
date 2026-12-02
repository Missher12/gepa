import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';

describe('guest ticket presentation', () => {
  it('keeps the mobile credential compact, retains the rainbow QR border, and locks on detectable capture-adjacent events', () => {
    const page = readFileSync(new URL('./pages/GuestPortal.tsx', import.meta.url), 'utf8');

    assert.match(page, /const \[screenshotShielded, setScreenshotShielded\] = useState\(false\);/);
    assert.match(page, /window\.addEventListener\('blur', onWindowBlur\);/);
    assert.match(page, /window\.addEventListener\('pagehide', showShield\);/);
    assert.match(page, /document\.addEventListener\('visibilitychange', onVisibility\);/);
    assert.match(page, /const key = e\.key\.toLowerCase\(\);/);
    assert.match(page, /e\.metaKey && e\.shiftKey && \(key === '4' \|\| key === '5' \|\| key === 's'\)/);
    assert.match(page, /screenshotShielded && \(/);
    assert.doesNotMatch(page, /document\.getElementById\('screenshot-shield'\)/);
    assert.match(page, /max-w-\[430px\]/);
    assert.match(page, /bg-\[conic-gradient\(from_0deg,theme\(colors\.indigo\.400\),theme\(colors\.emerald\.400\),theme\(colors\.amber\.400\),theme\(colors\.rose\.400\),theme\(colors\.indigo\.400\)\)\]/);
  });

  it('does not keep polling when dynamic ticket refresh is disabled', () => {
    const page = readFileSync(new URL('./pages/GuestPortal.tsx', import.meta.url), 'utf8');

    assert.match(page, /const qrAutoRefreshEnabled = systemSettings\.autoRefreshQrCode !== false;/);
    assert.match(page, /!qrAutoRefreshEnabled \|\| !qrRefreshAt/);
    assert.match(page, /动态码 \$\{qrSecondsRemaining\}s/);
    assert.match(page, /已关闭自动刷新/);
  });

  it('continuously refreshes from a server-provided relative delay and retries transient failures', () => {
    const page = readFileSync(new URL('./pages/GuestPortal.tsx', import.meta.url), 'utf8');
    const publicApi = readFileSync(new URL('./publicApi.ts', import.meta.url), 'utf8');
    const refreshStart = page.indexOf('// QR refresh is server-issued');
    const refreshEnd = page.indexOf('const cooldownActive', refreshStart);
    const refreshPolicy = page.slice(refreshStart, refreshEnd);

    assert.match(page, /const \[qrExpiresAt, setQrExpiresAt\] = useState\(0\);/);
    assert.match(page, /const \[qrRefreshAt, setQrRefreshAt\] = useState\(0\);/);
    assert.match(page, /const \[qrSecondsRemaining, setQrSecondsRemaining\] = useState\(0\);/);
    assert.match(page, /setQrExpiresAt\(result\.expiresAt \|\| 0\);/);
    assert.match(page, /result\.refreshAfterMs === null \? 0 : Math\.max\(result\.refreshAfterMs, 250\)/);
    assert.match(page, /setQrRefreshAt\(Date\.now\(\) \+ refreshAfterMs\);/);
    assert.match(page, /setQrRefreshAt\(Date\.now\(\) \+ 2_000\);/);
    assert.match(refreshPolicy, /qrRefreshAt - Date\.now\(\)/);
    assert.doesNotMatch(refreshPolicy, /!qrExpiresAt/);
    assert.match(refreshPolicy, /window\.setTimeout/);
    assert.doesNotMatch(refreshPolicy, /setInterval/);
    assert.doesNotMatch(refreshPolicy, /- 1_500/);
    assert.match(publicApi, /expiresAt: number \| null/);
    assert.match(publicApi, /refreshAfterMs: number \| null/);
  });

  it('renders a sparse low-opacity live watermark without obscuring the scannable QR code', () => {
    const page = readFileSync(new URL('./pages/GuestPortal.tsx', import.meta.url), 'utf8');

    assert.match(page, /const ticketWatermarkPrimary = /);
    assert.match(page, /const ticketWatermarkSecondary = `LIVE · \$\{watermarkClock\}`/);
    assert.match(page, /pointer-events-none select-none overflow-hidden z-20/);
    assert.match(page, /Array\.from\(\{ length: 5 \}\)/);
    assert.match(page, /rounded-full border border-\[#0f6cbd\]\/30/);
    assert.match(page, /opacity: 0\.075/);
    assert.match(page, /truncate text-\[10px\]/);
    assert.doesNotMatch(page, /grid grid-cols-2/);
    assert.doesNotMatch(page, /Array\.from\(\{ length: 30 \}\)/);
    assert.doesNotMatch(page, /font-black text-\[15px\]/);
    assert.match(page, /relative z-30 text-center/);
  });

  it('keeps the shield black until a fresh QR is fetched and stamps live time without shortening the captcha', () => {
    const page = readFileSync(new URL('./pages/GuestPortal.tsx', import.meta.url), 'utf8');

    assert.match(page, /const CAPTCHA_TTL_SECONDS = 30;/);
    assert.match(page, /setCountdown\(CAPTCHA_TTL_SECONDS\);/);
    assert.match(page, /const \[shieldRestoring, setShieldRestoring\] = useState\(false\);/);
    assert.match(page, /const \[watermarkClock, setWatermarkClock\] = useState/);
    assert.match(page, /setQrToken\(''\);\s+setQrExpiresAt\(0\);\s+setQrRefreshAt\(0\);\s+setScreenshotShielded\(true\);/);
    assert.match(page, /const restoreShieldedCredential = useCallback\(async \(\) => \{/);
    assert.match(page, /const restored = await refreshTicketQr\(\);/);
    assert.match(page, /if \(restored\) setScreenshotShielded\(false\);/);
    assert.match(page, /重新获取动态二维码/);
    assert.match(page, /ticketWatermarkSecondary = .*watermarkClock/);
  });
});
