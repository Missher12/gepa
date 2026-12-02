import React, { useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { ArrowUpRight, BadgeCheck, ScanLine, Ticket } from 'lucide-react';
import type { CredentialPassPreview, TicketPassPreview } from '../utils/passPreview';
import DigitScroll from './DigitScroll';
import { cn } from '../utils/cn';

const IOS_SPRING = { type: 'spring' as const, stiffness: 460, damping: 32, mass: 0.8 };
const HAPTIC_TAP = { scale: 0.96, transition: { type: 'spring' as const, stiffness: 540, damping: 28, mass: 0.65 } };

interface PassDesignCardProps {
  ticketPreview: TicketPassPreview;
  credentialPreview: CredentialPassPreview;
  onOpenTickets: () => void;
  onOpenCredentials: () => void;
  onOpenScan: () => void;
}

function MiniQrMatrix() {
  const fill = '#11131D';
  const accent = '#525E75';
  return (
    <svg viewBox="0 0 44 44" className="w-10 h-10 shrink-0" aria-hidden="true">
      <rect x="2" y="2" width="12" height="12" rx="2" fill="none" stroke={fill} strokeWidth="2.4" />
      <rect x="5.5" y="5.5" width="5" height="5" rx="0.8" fill={accent} />
      <rect x="30" y="2" width="12" height="12" rx="2" fill="none" stroke={fill} strokeWidth="2.4" />
      <rect x="33.5" y="5.5" width="5" height="5" rx="0.8" fill={fill} />
      <rect x="2" y="30" width="12" height="12" rx="2" fill="none" stroke={fill} strokeWidth="2.4" />
      <rect x="5.5" y="33.5" width="5" height="5" rx="0.8" fill={fill} />
      <rect x="18" y="4" width="4" height="4" rx="0.8" fill={fill} />
      <rect x="23" y="9" width="4" height="4" rx="0.8" fill={accent} />
      <rect x="18" y="16" width="8" height="4" rx="0.8" fill={fill} />
      <rect x="4" y="18" width="4" height="8" rx="0.8" fill={fill} />
      <rect x="11" y="20" width="4" height="4" rx="0.8" fill={accent} />
      <rect x="19" y="24" width="4" height="6" rx="0.8" fill={fill} />
      <rect x="26" y="19" width="6" height="4" rx="0.8" fill={accent} />
      <rect x="36" y="18" width="5" height="5" rx="0.8" fill={fill} />
      <rect x="26" y="27" width="5" height="5" rx="0.8" fill={fill} />
      <rect x="34" y="28" width="7" height="4" rx="0.8" fill={accent} />
      <rect x="19" y="34" width="6" height="6" rx="1" fill={accent} />
      <rect x="29" y="35" width="4" height="5" rx="0.8" fill={fill} />
      <rect x="36" y="35" width="5" height="5" rx="0.8" fill={fill} />
    </svg>
  );
}

function MiniBarcode() {
  const bars = [2, 1, 3, 1, 2, 2, 1, 3, 1, 1, 2, 3, 1, 2, 1, 2, 3, 1, 2];
  let x = 0;
  return (
    <svg viewBox="0 0 68 20" className="w-16 h-5 shrink-0" aria-hidden="true">
      {bars.map((w, idx) => {
        const rect = (
          <rect
            key={idx}
            x={x}
            y="1"
            width={w * 1.4}
            height="18"
            rx="0.5"
            fill={idx % 5 === 0 ? '#525E75' : '#11131D'}
            opacity={idx % 3 === 0 ? 0.9 : 0.62}
          />
        );
        x += w * 1.4 + 1.5;
        return rect;
      })}
    </svg>
  );
}

export default function PassDesignCard({
  ticketPreview,
  credentialPreview,
  onOpenTickets,
  onOpenCredentials,
  onOpenScan,
}: PassDesignCardProps) {
  const [passMode, setPassMode] = useState<'ticket' | 'credential'>('ticket');

  return (
    <section className="nixtio-card rounded-[26px] p-4 sm:p-5 flex-1 flex flex-col justify-between min-h-[290px]">
      <div className="flex items-center justify-between gap-2 mb-3">
        <h2 className="text-[15px] font-bold text-[#11131D] truncate">票证视觉</h2>

        <div
          role="tablist"
          aria-label="票证样式切换"
          className="inline-flex items-center bg-[#F2F4FB] border border-[#E6E9F5] p-0.5 rounded-full shrink-0"
        >
          {([
            { id: 'ticket', label: 'VIP 门票', icon: Ticket },
            { id: 'credential', label: '参展证件', icon: BadgeCheck },
          ] as const).map((tab) => {
            const active = passMode === tab.id;
            return (
              <motion.button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                whileTap={HAPTIC_TAP}
                onClick={() => setPassMode(tab.id)}
                className={cn(
                  'relative inline-flex items-center gap-1 px-3 py-1 rounded-full text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap',
                  active ? 'text-white' : 'text-[#59607A] hover:text-[#11131D]',
                )}
              >
                {active && (
                  <motion.span
                    layoutId="passModeLens"
                    transition={IOS_SPRING}
                    className="absolute inset-0 rounded-full nixtio-pill-dark"
                  />
                )}
                <tab.icon className="w-3 h-3 relative z-10" />
                <span className="relative z-10">{tab.label}</span>
              </motion.button>
            );
          })}
        </div>
      </div>

      <div className="relative flex-1 flex items-center">
        <AnimatePresence mode="wait">
          {passMode === 'ticket' ? (
            <motion.div
              key="ticket-pass"
              initial={{ opacity: 0, y: 8, scale: 0.985 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -8, scale: 0.985 }}
              transition={IOS_SPRING}
              className="w-full relative pass-ticket-surface rounded-[20px] text-[#11131D] overflow-hidden flex flex-col"
            >
              <div className="relative px-4 pt-3.5 pb-2.5 flex flex-col">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <div className="w-7 h-7 rounded-xl bg-[#F1F3F7] border border-[#E2E6EE] text-[#4B5568] flex items-center justify-center shrink-0">
                      <Ticket className="w-3.5 h-3.5" />
                    </div>
                    <span className="text-[11px] font-bold tracking-[0.1em] text-[#11131D]">
                      VIP PASS
                    </span>
                  </div>
                  <span className="text-[11px] date-number font-medium text-[#737B94]">
                    {ticketPreview.eventDate}
                  </span>
                </div>

                <h3 className="mt-2 text-[14.5px] font-bold tracking-tight text-[#11131D] truncate">
                  {ticketPreview.eventTitle}
                </h3>

                <div className="mt-2 flex items-center justify-between gap-3 text-xs">
                  <div className="min-w-0 flex flex-col">
                    <span className="text-[10.5px] text-[#737B94]">持票人</span>
                    <span className="font-semibold text-[#11131D] truncate mt-0.5">{ticketPreview.holderName}</span>
                  </div>
                  <div className="text-right shrink-0 flex flex-col">
                    <span className="text-[10.5px] text-[#737B94]">通道</span>
                    <span className="font-medium text-[#373D54] mt-0.5">{ticketPreview.seatZone}</span>
                  </div>
                </div>
              </div>

              <div className="relative h-3.5 flex items-center">
                <span className="w-3.5 h-3.5 rounded-full bg-white border border-[#E6E9F5] -ml-[7px] shrink-0" />
                <div className="flex-1 border-t border-dashed border-[#CDD3E6] mx-1.5" />
                <span className="w-3.5 h-3.5 rounded-full bg-white border border-[#E6E9F5] -mr-[7px] shrink-0" />
              </div>

              <div className="relative px-4 pb-3 pt-1 flex items-center justify-between gap-3">
                <div className="min-w-0 flex flex-col">
                  <span className="text-[10px] text-[#737B94]">票号</span>
                  <span className="text-[14px] font-bold tracking-wide text-[#11131D] order-number mt-0.5">
                    {ticketPreview.ticketNumber}
                  </span>
                  <span className="text-[10.5px] text-[#4B5568] mt-0.5 font-semibold">
                    {ticketPreview.statusLabel}
                  </span>
                </div>
                <div className="p-1.5 rounded-xl bg-white border border-[#E6E9F5] shadow-xs">
                  <MiniQrMatrix />
                </div>
              </div>
            </motion.div>
          ) : (
            <motion.div
              key="credential-pass"
              initial={{ opacity: 0, y: 8, scale: 0.985 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -8, scale: 0.985 }}
              transition={IOS_SPRING}
              className="w-full relative pass-badge-surface rounded-[20px] overflow-hidden flex flex-col"
            >
              <div className="bg-gradient-to-r from-[#11131D] via-[#1B1F31] to-[#23283F] px-4 pt-2.5 pb-2.5 text-white relative flex flex-col">
                <div className="w-10 h-1.5 rounded-full bg-white/75 mx-auto mb-2 shadow-inner" />
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-bold tracking-[0.12em]">EXHIBITOR PASS</span>
                  <span className="text-[11px] font-medium text-[#FCE8CB]">
                    {credentialPreview.roleLabel}
                  </span>
                </div>
              </div>

              <div className="px-4 py-3 flex items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-10 h-10 rounded-2xl bg-[#F1F3F7] border border-[#E2E6EE] text-[#4B5568] font-bold text-base flex items-center justify-center shrink-0">
                    {credentialPreview.holderName.slice(0, 1)}
                  </div>
                  <div className="min-w-0 flex flex-col">
                    <span className="text-[15px] font-bold text-[#11131D] truncate">
                      {credentialPreview.holderName}
                    </span>
                    <span className="text-xs text-[#59607A] truncate mt-0.5">
                      {credentialPreview.companyName}
                    </span>
                  </div>
                </div>

                <div className="text-right shrink-0 pl-2.5 border-l border-[#E6E9F5] flex flex-col">
                  <span className="text-[10px] text-[#737B94]">展位</span>
                  <span className="text-[15px] font-bold text-[#11131D] order-number leading-tight mt-0.5">
                    {credentialPreview.boothNumber}
                  </span>
                </div>
              </div>

              <div className="px-4 py-2.5 bg-[#F8F9FE] border-t border-[#E6E9F5] flex items-center justify-between gap-2">
                <div className="min-w-0 flex flex-col">
                  <span className="text-[11px] font-bold text-[#11131D] order-number truncate">
                    {credentialPreview.badgeCode}
                  </span>
                  <span className="text-[10.5px] text-[#4B5568] font-semibold mt-0.5 truncate">
                    {credentialPreview.statusLabel} · {credentialPreview.eventTitle}
                  </span>
                </div>
                <MiniBarcode />
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      <div className="mt-3 pt-2.5 border-t border-[#F2F4FB] flex items-center justify-between gap-2">
        {passMode === 'ticket' ? (
          <div className="flex items-center gap-4 text-xs">
            <div className="flex items-center gap-1.5">
              <span className="text-[#737B94]">已发</span>
              <DigitScroll value={ticketPreview.totalCount} delay={0.14} className="font-bold text-[#11131D]" />
            </div>
            <div className="flex items-center gap-1.5">
              <span className="text-[#737B94]">待核销</span>
              <DigitScroll value={ticketPreview.pendingCount} delay={0.2} className="font-bold text-[#3F485C]" />
            </div>
          </div>
        ) : (
          <div className="flex items-center gap-4 text-xs">
            <div className="flex items-center gap-1.5">
              <span className="text-[#737B94]">已签</span>
              <DigitScroll value={credentialPreview.signedInCount} delay={0.14} className="font-bold text-[#11131D]" />
            </div>
            <div className="flex items-center gap-1.5">
              <span className="text-[#737B94]">展商</span>
              <DigitScroll value={credentialPreview.exhibitorCount} delay={0.2} className="font-bold text-[#3F485C]" />
            </div>
          </div>
        )}

        <div className="flex items-center gap-1.5">
          <motion.button
            type="button"
            whileTap={HAPTIC_TAP}
            onClick={passMode === 'ticket' ? onOpenTickets : onOpenCredentials}
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-[#F8F9FE] hover:bg-[#F2F4FB] border border-[#E6E9F5] text-xs font-semibold text-[#373D54] hover:text-[#11131D] transition-colors cursor-pointer whitespace-nowrap"
          >
            <span>{passMode === 'ticket' ? '管理门票' : '管理证件'}</span>
            <ArrowUpRight className="w-3.5 h-3.5" />
          </motion.button>
          <motion.button
            type="button"
            whileTap={HAPTIC_TAP}
            onClick={onOpenScan}
            aria-label="打开扫码核销"
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full nixtio-pill-dark text-xs font-semibold text-white transition-colors cursor-pointer whitespace-nowrap"
          >
            <ScanLine className="w-3.5 h-3.5" />
            <span>核销</span>
          </motion.button>
        </div>
      </div>
    </section>
  );
}
