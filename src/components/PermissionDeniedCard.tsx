import React from 'react';
import { Lock } from 'lucide-react';
import { motion } from 'motion/react';

export interface PermissionDeniedCardProps {
  moduleLabel: string;
  hint?: string;
}

export default function PermissionDeniedCard({
  moduleLabel,
  hint = '请在「设置 → 角色权限」中配置访问授权。',
}: PermissionDeniedCardProps) {
  return (
    <div className="w-full flex-1 min-h-[380px] flex items-center justify-center p-6">
      <motion.div
        initial={{ opacity: 0, y: 10, scale: 0.98 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ type: 'spring', stiffness: 440, damping: 32, mass: 0.85 }}
        className="nixtio-card w-full max-w-[380px] rounded-[28px] px-8 py-10 flex flex-col items-center text-center"
      >
        <div className="w-14 h-14 rounded-[18px] bg-[#FEF4E6] border border-[#F7E5C8] flex items-center justify-center mb-5 shadow-[0_8px_18px_-12px_rgba(180,83,9,0.28)]">
          <Lock className="w-6 h-6 text-[#B45309]" strokeWidth={2.1} />
        </div>
        <h2 className="text-[19px] font-bold tracking-tight text-[#11131D]">
          当前角色无「{moduleLabel}」权限
        </h2>
        <p className="mt-2.5 text-[13px] font-medium text-[#6B7280] leading-relaxed">
          {hint}
        </p>
      </motion.div>
    </div>
  );
}
