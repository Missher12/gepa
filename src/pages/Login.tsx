import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import { AnimatePresence, motion } from 'motion/react';
import {
  AlertCircle,
  ArrowRight,
  Check,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  Mail,
  RefreshCw,
  ShieldCheck,
  Smartphone,
} from 'lucide-react';
import { sendAudit } from '../api';
import { systemSettings } from '../store';
import { triggerHaptic } from '../utils/haptics';
import {
  generateDynamicLoginCode,
  generateLoginCaptchaCode,
  validateLoginAccount,
  verifyLoginCaptcha,
} from '../utils/loginCaptcha';

type LoginMode = 'password' | 'code';

const IOS_SPRING = { type: 'spring' as const, stiffness: 440, damping: 30, mass: 0.85 };
const HAPTIC_TAP = { scale: 0.968, transition: { type: 'spring' as const, stiffness: 540, damping: 28, mass: 0.65 } };
const REMEMBERED_ACCOUNT_KEY = 'ffacg_remembered_account';
const DYNAMIC_CODE_TTL_MS = 5 * 60 * 1000;

function drawCaptchaCanvas(canvas: HTMLCanvasElement, code: string) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const width = 122;
  const height = 46;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.round(width * dpr);
  canvas.height = Math.round(height * dpr);
  canvas.style.width = `${width}px`;
  canvas.style.height = `${height}px`;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

  // Translucent luminous Liquid Glass backdrop
  const bg = ctx.createLinearGradient(0, 0, width, height);
  bg.addColorStop(0, 'rgba(255, 255, 255, 0.72)');
  bg.addColorStop(0.55, 'rgba(236, 242, 255, 0.58)');
  bg.addColorStop(1, 'rgba(232, 238, 255, 0.75)');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, width, height);

  // Soft curved interference arcs
  const lineColors = [
    'rgba(99, 102, 241, 0.28)',
    'rgba(14, 165, 233, 0.25)',
    'rgba(139, 92, 246, 0.24)',
  ];
  for (let i = 0; i < 3; i += 1) {
    ctx.beginPath();
    ctx.strokeStyle = lineColors[i % lineColors.length];
    ctx.lineWidth = 1.25;
    const startY = 8 + Math.random() * (height - 16);
    const endY = 8 + Math.random() * (height - 16);
    ctx.moveTo(4, startY);
    ctx.bezierCurveTo(
      width * 0.32,
      Math.random() * height,
      width * 0.68,
      Math.random() * height,
      width - 4,
      endY,
    );
    ctx.stroke();
  }

  // Subtle ambient noise dots
  for (let i = 0; i < 24; i += 1) {
    ctx.fillStyle = `rgba(99, 102, 241, ${(0.12 + Math.random() * 0.16).toFixed(2)})`;
    ctx.beginPath();
    ctx.arc(
      6 + Math.random() * (width - 12),
      6 + Math.random() * (height - 12),
      0.8 + Math.random() * 1.1,
      0,
      Math.PI * 2,
    );
    ctx.fill();
  }

  // Render captcha characters in UI sans-serif font
  const palette = ['#1E293B', '#3730A3', '#0F4C81', '#4C1D95'];
  const slotWidth = (width - 18) / Math.max(code.length, 4);
  for (let i = 0; i < code.length; i += 1) {
    const ch = code[i];
    const x = 13 + slotWidth * i + slotWidth * 0.35;
    const y = height / 2 + (Math.random() * 6 - 3);
    const angle = (Math.random() - 0.5) * 0.44;
    const fontSize = 21 + Math.round(Math.random() * 3);

    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);
    ctx.font = `700 ${fontSize}px -apple-system, BlinkMacSystemFont, "PingFang SC", "Microsoft YaHei", Arial, sans-serif`;
    ctx.fillStyle = palette[i % palette.length];
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(ch, 0, 0);
    ctx.restore();
  }
}

export default function Login() {
  const navigate = useNavigate();
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const [mode, setMode] = useState<LoginMode>('password');
  const [account, setAccount] = useState(() => {
    try {
      const saved = localStorage.getItem(REMEMBERED_ACCOUNT_KEY);
      if (saved) return saved;
    } catch {
      // Ignore storage access restrictions
    }
    return systemSettings.adminEmail || 'admin@ffacg.cn';
  });
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [rememberAccount, setRememberAccount] = useState(() => {
    try {
      return Boolean(localStorage.getItem(REMEMBERED_ACCOUNT_KEY));
    } catch {
      return true;
    }
  });

  // Graphical captcha state (never leaked into DOM attributes)
  const [captchaCode, setCaptchaCode] = useState(() => generateLoginCaptchaCode(4));
  const [captchaInput, setCaptchaInput] = useState('');
  const [captchaRefreshCount, setCaptchaRefreshCount] = useState(0);

  // Dynamic 6-digit verification code state
  const [dynamicCodeInput, setDynamicCodeInput] = useState('');
  const [issuedDynamicCode, setIssuedDynamicCode] = useState<string | null>(null);
  const [issuedDynamicExpiry, setIssuedDynamicExpiry] = useState<number>(0);
  const [resendCooldown, setResendCooldown] = useState(0);

  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [deliveryNotice, setDeliveryNotice] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const refreshCaptcha = useCallback((clearInput = true) => {
    const next = generateLoginCaptchaCode(4);
    setCaptchaCode(next);
    setCaptchaRefreshCount((c) => c + 1);
    if (clearInput) {
      setCaptchaInput('');
    }
  }, []);

  useEffect(() => {
    if (canvasRef.current) {
      drawCaptchaCanvas(canvasRef.current, captchaCode);
    }
  }, [captchaCode, captchaRefreshCount, mode]);

  useEffect(() => {
    if (resendCooldown <= 0) return undefined;
    const timer = window.setInterval(() => {
      setResendCooldown((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [resendCooldown]);

  const handleModeSwitch = (nextMode: LoginMode) => {
    if (nextMode === mode) return;
    triggerHaptic('light');
    setMode(nextMode);
    setErrorMsg(null);
    setDeliveryNotice(null);
    refreshCaptcha(true);
  };

  const handleRequestDynamicCode = () => {
    triggerHaptic('light');
    setErrorMsg(null);

    if (resendCooldown > 0) return;

    const accountCheck = validateLoginAccount(account, 'code');
    if (!accountCheck.ok) {
      setErrorMsg(accountCheck.error || '请先输入有效的手机号或邮箱');
      return;
    }

    if (!verifyLoginCaptcha(captchaInput, captchaCode)) {
      setErrorMsg('请先正确输入图形验证码后再获取动态验证码');
      refreshCaptcha(true);
      return;
    }

    const code = generateDynamicLoginCode();
    setIssuedDynamicCode(code);
    setIssuedDynamicExpiry(Date.now() + DYNAMIC_CODE_TTL_MS);
    setResendCooldown(60);
    setDeliveryNotice(`动态验证码已发送至 ${account.trim()}，演示验证码：${code}（5 分钟内有效）`);
  };

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    if (submitting) return;

    triggerHaptic('medium');
    setErrorMsg(null);

    const accountCheck = validateLoginAccount(account, mode);
    if (!accountCheck.ok) {
      setErrorMsg(accountCheck.error || '请输入有效的登录账号');
      return;
    }

    if (mode === 'password') {
      if (!password.trim()) {
        setErrorMsg('请输入登录密码');
        return;
      }
      if (!verifyLoginCaptcha(captchaInput, captchaCode)) {
        setErrorMsg('图形验证码不正确，已为您刷新，请重新输入');
        refreshCaptcha(true);
        return;
      }
    } else {
      if (!issuedDynamicCode || Date.now() > issuedDynamicExpiry) {
        setErrorMsg('请先获取动态验证码或重新发送（验证码已过期）');
        return;
      }
      const normalizedDynamic = dynamicCodeInput.replace(/\s+/g, '');
      if (!/^\d{6}$/.test(normalizedDynamic) || normalizedDynamic !== issuedDynamicCode) {
        setErrorMsg('动态验证码不正确，请核对后重试');
        return;
      }
    }

    try {
      if (rememberAccount) {
        localStorage.setItem(REMEMBERED_ACCOUNT_KEY, account.trim());
      } else {
        localStorage.removeItem(REMEMBERED_ACCOUNT_KEY);
      }
    } catch {
      // Ignore storage access errors
    }

    setSubmitting(true);
    void sendAudit(
      '登录',
      `${account.trim()} 通过${mode === 'password' ? '密码 + 图形验证码' : '动态验证码'}登录管理台`,
    );

    window.setTimeout(() => {
      setSubmitting(false);
      navigate('/', { replace: true });
    }, 220);
  };

  return (
    <div className="relative min-h-screen w-full login-liquid-bg flex flex-col items-center justify-center p-4 sm:p-6 overflow-hidden">
      {/* Subtle Luminous Ambient Orbs & Curved Orbital Vector Hairlines */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed -top-24 -left-20 h-80 w-80 rounded-full bg-indigo-300/25 blur-3xl"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none fixed -bottom-28 -right-24 h-96 w-96 rounded-full bg-sky-300/25 blur-3xl"
      />
      <svg
        className="pointer-events-none fixed inset-0 w-full h-full opacity-45 z-0"
        viewBox="0 0 1440 900"
        preserveAspectRatio="none"
        aria-hidden="true"
      >
        <path d="M-120 620 C 260 440, 480 860, 740 940" fill="none" stroke="rgba(124, 140, 237, 0.34)" strokeWidth="1.2" />
        <path d="M660 -40 C 760 280, 1180 420, 1520 260" fill="none" stroke="rgba(124, 140, 237, 0.28)" strokeWidth="1.2" />
      </svg>

      {/* Unified Transparent Liquid Glass Authentication Card */}
      <motion.div
        initial={{ opacity: 0, y: 18, scale: 0.975 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={IOS_SPRING}
        className="relative z-10 w-full max-w-[448px] nixtio-card rounded-[32px] p-6 sm:p-8 flex flex-col gap-5"
      >
        {/* Brand Header */}
        <div className="flex flex-col items-center gap-3 text-center">
          {systemSettings.systemLogo ? (
            <div className="h-14 w-14 rounded-2xl liquid-icon-tile flex items-center justify-center p-2">
              <img
                src={systemSettings.systemLogo}
                alt={systemSettings.systemName}
                className="h-full w-full object-contain rounded-xl"
              />
            </div>
          ) : (
            <div className="h-14 w-14 rounded-2xl nixtio-pill-dark text-white flex items-center justify-center font-extrabold text-xl tracking-tight">
              F
            </div>
          )}
          <div className="flex flex-col gap-1">
            <h1 className="text-[22px] font-bold tracking-tight text-[#11131D]">
              {systemSettings.systemName}
            </h1>
            <p className="text-xs font-medium text-[#64708A]">
              活动签到与实时核销运营中枢
            </p>
          </div>
        </div>

        {/* Liquid Glass Segmented Mode Switcher */}
        <div
          role="tablist"
          aria-label="登录方式切换"
          className="liquid-glass-track p-1 rounded-full flex items-center gap-1"
        >
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'password'}
            onClick={() => handleModeSwitch('password')}
            className={`flex-1 py-2.5 px-3 rounded-full text-xs font-semibold transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
              mode === 'password'
                ? 'nixtio-pill-dark text-white shadow-sm'
                : 'text-[#59607A] hover:text-[#11131D] hover:bg-white/45'
            }`}
          >
            <Lock className="w-3.5 h-3.5" />
            <span>密码登录</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'code'}
            onClick={() => handleModeSwitch('code')}
            className={`flex-1 py-2.5 px-3 rounded-full text-xs font-semibold transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
              mode === 'code'
                ? 'nixtio-pill-dark text-white shadow-sm'
                : 'text-[#59607A] hover:text-[#11131D] hover:bg-white/45'
            }`}
          >
            <KeyRound className="w-3.5 h-3.5" />
            <span>验证码登录</span>
          </button>
        </div>

        {/* Inline Feedback Alerts */}
        <AnimatePresence mode="wait">
          {errorMsg && (
            <motion.div
              key="login-error"
              role="alert"
              initial={{ opacity: 0, y: -6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              transition={{ duration: 0.18 }}
              className="flex items-start gap-2.5 rounded-[18px] border border-rose-200/85 bg-rose-50/65 backdrop-blur-md px-3.5 py-2.5 text-xs font-medium text-rose-700"
            >
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-500" />
              <span className="leading-relaxed">{errorMsg}</span>
            </motion.div>
          )}
          {!errorMsg && deliveryNotice && (
            <motion.div
              key="login-delivery"
              role="status"
              initial={{ opacity: 0, y: -6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              transition={{ duration: 0.18 }}
              className="flex items-start gap-2.5 rounded-[18px] border border-emerald-200/85 bg-emerald-50/65 backdrop-blur-md px-3.5 py-2.5 text-xs font-medium text-emerald-800"
            >
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-600" />
              <span className="leading-relaxed stat-number">{deliveryNotice}</span>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Login Form */}
        <form onSubmit={handleSubmit} className="flex flex-col gap-4" noValidate>
          {/* Account Input */}
          <label className="flex flex-col gap-1.5">
            <span className="text-xs font-semibold text-[#4E566E] pl-1">
              {mode === 'code' ? '手机号 / 工作邮箱' : '管理员账号'}
            </span>
            <div className="liquid-glass-field flex items-center gap-2.5 px-3.5 py-2.5 rounded-[18px]">
              {mode === 'code' ? (
                <Smartphone className="w-4 h-4 text-[#6B7490] shrink-0" />
              ) : (
                <Mail className="w-4 h-4 text-[#6B7490] shrink-0" />
              )}
              <input
                type="text"
                name="account"
                autoComplete="username"
                value={account}
                onChange={(e) => {
                  setAccount(e.target.value);
                  if (errorMsg) setErrorMsg(null);
                }}
                placeholder={mode === 'code' ? '请输入 11 位手机号或工作邮箱' : '请输入管理员账号或工作邮箱'}
                className="flex-1 min-w-0 bg-transparent text-sm text-[#11131D] outline-none placeholder:text-[#8E96B0] phone-number"
              />
            </div>
          </label>

          {/* Password Field (Password Mode) */}
          {mode === 'password' && (
            <label className="flex flex-col gap-1.5">
              <span className="text-xs font-semibold text-[#4E566E] pl-1">登录密码</span>
              <div className="liquid-glass-field flex items-center gap-2.5 px-3.5 py-2.5 rounded-[18px]">
                <Lock className="w-4 h-4 text-[#6B7490] shrink-0" />
                <input
                  type={showPassword ? 'text' : 'password'}
                  name="password"
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => {
                    setPassword(e.target.value);
                    if (errorMsg) setErrorMsg(null);
                  }}
                  placeholder="请输入管理员密码"
                  className="flex-1 min-w-0 bg-transparent text-sm text-[#11131D] outline-none placeholder:text-[#8E96B0]"
                />
                <button
                  type="button"
                  onClick={() => {
                    triggerHaptic('light');
                    setShowPassword((prev) => !prev);
                  }}
                  aria-label={showPassword ? '隐藏密码' : '显示密码'}
                  className="p-1 rounded-lg text-[#6B7490] hover:text-[#11131D] hover:bg-white/55 transition-colors cursor-pointer"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </label>
          )}

          {/* Graphical Captcha Row (Both Modes — anti-bot gate) */}
          <div className="flex flex-col gap-1.5">
            <div className="flex items-center justify-between px-1">
              <span className="text-xs font-semibold text-[#4E566E]">图形验证码</span>
              <span className="text-[11px] text-[#7D86A1]">点击图片可更换</span>
            </div>
            <div className="flex items-stretch gap-2.5">
              <div className="liquid-glass-field flex-1 min-w-0 flex items-center gap-2 px-3.5 py-2.5 rounded-[18px]">
                <ShieldCheck className="w-4 h-4 text-[#6B7490] shrink-0" />
                <input
                  type="text"
                  name="captcha"
                  inputMode="text"
                  autoComplete="off"
                  spellCheck={false}
                  maxLength={4}
                  value={captchaInput}
                  onChange={(e) => {
                    setCaptchaInput(e.target.value.toUpperCase());
                    if (errorMsg) setErrorMsg(null);
                  }}
                  placeholder="输入 4 位字符"
                  className="flex-1 min-w-0 bg-transparent text-sm font-semibold tracking-[0.18em] uppercase text-[#11131D] outline-none placeholder:tracking-normal placeholder:font-normal placeholder:text-[#8E96B0] stat-number"
                />
              </div>

              <div className="liquid-subcard rounded-[18px] p-1 flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    triggerHaptic('light');
                    refreshCaptcha(true);
                  }}
                  aria-label="点击刷新图形验证码"
                  title="点击刷新图形验证码"
                  className="rounded-[13px] overflow-hidden border border-white/75 focus:outline-none focus:ring-2 focus:ring-indigo-400/50 cursor-pointer block"
                >
                  <canvas
                    ref={canvasRef}
                    data-testid="login-captcha-canvas"
                    width={122}
                    height={46}
                    className="block"
                  />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    triggerHaptic('light');
                    refreshCaptcha(true);
                  }}
                  aria-label="刷新图形验证码"
                  title="刷新图形验证码"
                  className="h-9 w-8 rounded-[12px] flex items-center justify-center text-[#5A647E] hover:text-[#11131D] hover:bg-white/60 transition-colors cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          </div>

          {/* Dynamic 6-Digit Code Row (Verification Code Mode) */}
          {mode === 'code' && (
            <div className="flex flex-col gap-1.5">
              <span className="text-xs font-semibold text-[#4E566E] pl-1">动态验证码</span>
              <div className="flex items-stretch gap-2.5">
                <div className="liquid-glass-field flex-1 min-w-0 flex items-center gap-2 px-3.5 py-2.5 rounded-[18px]">
                  <KeyRound className="w-4 h-4 text-[#6B7490] shrink-0" />
                  <input
                    type="text"
                    name="dynamicCode"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    maxLength={6}
                    value={dynamicCodeInput}
                    onChange={(e) => {
                      const digits = e.target.value.replace(/\D/g, '').slice(0, 6);
                      setDynamicCodeInput(digits);
                      if (errorMsg) setErrorMsg(null);
                    }}
                    placeholder="输入 6 位数字验证码"
                    className="flex-1 min-w-0 bg-transparent text-sm font-semibold tracking-[0.2em] text-[#11131D] outline-none placeholder:tracking-normal placeholder:font-normal placeholder:text-[#8E96B0] stat-number"
                  />
                </div>
                <motion.button
                  type="button"
                  whileTap={HAPTIC_TAP}
                  onClick={handleRequestDynamicCode}
                  disabled={resendCooldown > 0}
                  className="shrink-0 px-4 rounded-[18px] liquid-glass-chip text-xs font-semibold text-[#11131D] hover:bg-white/80 disabled:opacity-60 disabled:cursor-not-allowed transition-all cursor-pointer stat-number"
                >
                  {resendCooldown > 0 ? `${resendCooldown}s 后重发` : '获取验证码'}
                </motion.button>
              </div>
            </div>
          )}

          {/* Remember Account & Security Status Row */}
          <div className="flex items-center justify-between gap-2 px-1 pt-0.5">
            <button
              type="button"
              role="checkbox"
              aria-checked={rememberAccount}
              onClick={() => {
                triggerHaptic('light');
                setRememberAccount((prev) => !prev);
              }}
              className="inline-flex items-center gap-2 text-xs font-medium text-[#55607A] hover:text-[#11131D] transition-colors cursor-pointer"
            >
              <span
                className={`h-4 w-4 rounded-[6px] border flex items-center justify-center transition-all ${
                  rememberAccount
                    ? 'bg-[#11131D] border-[#11131D] text-white'
                    : 'bg-white/60 border-slate-300/90 text-transparent'
                }`}
              >
                <Check className="w-3 h-3 stroke-[2.6]" />
              </span>
              <span>记住登录账号</span>
            </button>

            <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[#6B7490]">
              <ShieldCheck className="w-3.5 h-3.5 text-indigo-500" />
              <span>人机验证已开启</span>
            </span>
          </div>

          {/* Primary Submit Action */}
          <motion.button
            type="submit"
            whileHover={{ y: -1 }}
            whileTap={HAPTIC_TAP}
            transition={IOS_SPRING}
            disabled={submitting}
            className="mt-1 w-full py-3.5 px-5 rounded-full nixtio-pill-dark text-white text-sm font-semibold flex items-center justify-center gap-2 cursor-pointer disabled:opacity-65"
          >
            <span>{submitting ? '正在验证并进入...' : '安全登录工作台'}</span>
            <ArrowRight className="w-4 h-4" />
          </motion.button>
        </form>

        {/* Subtle Footer Notice */}
        <div className="pt-2 border-t border-white/65 flex items-center justify-center">
          <p className="text-[11px] font-medium text-[#737B94] text-center">
            仅限授权管理员访问 · 图形校验与动态会话保护
          </p>
        </div>
      </motion.div>
    </div>
  );
}
