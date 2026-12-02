import React, { useState } from 'react';
import { useNavigate } from 'react-router';
import { motion } from 'motion/react';
import { ArrowRight, Lock, Mail } from 'lucide-react';
import { systemSettings } from '../store';

const IOS_SPRING = { type: 'spring' as const, stiffness: 440, damping: 30, mass: 0.85 };
const HAPTIC_TAP = { scale: 0.968, transition: { type: 'spring' as const, stiffness: 540, damping: 28, mass: 0.65 } };

export default function Login() {
  const navigate = useNavigate();
  const [account, setAccount] = useState(systemSettings.adminEmail || 'admin@local');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    setSubmitting(true);
    setTimeout(() => {
      setSubmitting(false);
      navigate('/', { replace: true });
    }, 180);
  };

  return (
    <div className="relative min-h-screen w-full login-liquid-bg flex flex-col items-center justify-center p-5 overflow-hidden">
      {/* Subtle Curved Orbital Vector Hairlines matching Nixtio Ethereal Backdrop */}
      <svg
        className="pointer-events-none fixed inset-0 w-full h-full opacity-45 z-0"
        viewBox="0 0 1440 900"
        preserveAspectRatio="none"
        aria-hidden="true"
      >
        <path d="M-120 620 C 260 440, 480 860, 740 940" fill="none" stroke="rgba(124, 140, 237, 0.34)" strokeWidth="1.2" />
        <path d="M660 -40 C 760 280, 1180 420, 1520 260" fill="none" stroke="rgba(124, 140, 237, 0.28)" strokeWidth="1.2" />
      </svg>

      {/* Pure Flex Nixtio Luminous Frosted Authentication Card */}
      <motion.div
        initial={{ opacity: 0, y: 20, scale: 0.97 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={IOS_SPRING}
        className="relative z-10 w-full max-w-[420px] nixtio-inner-stage border border-white/85 shadow-[0_32px_72px_-24px_rgba(58,69,128,0.28)] rounded-[32px] p-7 sm:p-9 flex flex-col gap-6"
      >
        <div className="flex flex-col items-center gap-3 text-center">
          <div className="w-13 h-13 rounded-full nixtio-pill-dark text-white flex items-center justify-center font-extrabold text-xl">
            F
          </div>
          <div className="flex flex-col gap-1">
            <h1 className="text-[22px] font-bold tracking-tight text-[#11131D]">
              {systemSettings.systemName}
            </h1>
            <p className="text-xs font-medium text-[#737B94]">
              活动签到与实时核销运营中枢
            </p>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="flex flex-col gap-4">
          <label className="flex flex-col gap-1.5">
            <span className="text-xs font-semibold text-[#59607A] pl-1">账号</span>
            <div className="flex items-center gap-2.5 px-4 py-3 rounded-full bg-[#F8F9FE] focus-within:bg-white border border-[#E6E9F5] focus-within:border-[#7C8CED] transition-all">
              <Mail className="w-4 h-4 text-[#737B94] shrink-0" />
              <input
                type="text"
                value={account}
                onChange={(e) => setAccount(e.target.value)}
                placeholder="输入管理员账号"
                className="flex-1 min-w-0 bg-transparent text-sm text-[#11131D] outline-none placeholder:text-[#9BA3BC]"
              />
            </div>
          </label>

          <label className="flex flex-col gap-1.5">
            <span className="text-xs font-semibold text-[#59607A] pl-1">密码</span>
            <div className="flex items-center gap-2.5 px-4 py-3 rounded-full bg-[#F8F9FE] focus-within:bg-white border border-[#E6E9F5] focus-within:border-[#7C8CED] transition-all">
              <Lock className="w-4 h-4 text-[#737B94] shrink-0" />
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="免密模式可直接进入"
                className="flex-1 min-w-0 bg-transparent text-sm text-[#11131D] outline-none placeholder:text-[#9BA3BC]"
              />
            </div>
          </label>

          <motion.button
            type="submit"
            whileHover={{ y: -1 }}
            whileTap={HAPTIC_TAP}
            transition={IOS_SPRING}
            disabled={submitting}
            className="mt-2 w-full py-3.5 px-5 rounded-full nixtio-pill-dark text-white text-sm font-semibold flex items-center justify-center gap-2 cursor-pointer"
          >
            <span>{submitting ? '进入中...' : '进入工作台'}</span>
            <ArrowRight className="w-4 h-4" />
          </motion.button>
        </form>
      </motion.div>
    </div>
  );
}
