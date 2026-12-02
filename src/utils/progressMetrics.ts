export type ProgressKind = 'registration' | 'avatar';
export type ProgressTone = 'empty' | 'medium' | 'high' | 'complete';

export interface LiquidProgressMetric {
  current: number;
  total: number;
  percent: number;
  tone: ProgressTone;
  gradientClass: string;
  dotClass: string;
  textClass: string;
  statusLabel: string;
}

export function computeProgressMetrics(
  rawCurrent: number,
  rawTotal: number,
  kind: ProgressKind,
): LiquidProgressMetric {
  const total = Math.max(0, Math.floor(Number.isFinite(rawTotal) ? rawTotal : 0));
  const current = Math.max(0, Math.floor(Number.isFinite(rawCurrent) ? rawCurrent : 0));
  const percent = total > 0 ? Math.min(100, Math.max(0, Math.round((current / total) * 100))) : 0;

  let tone: ProgressTone = 'empty';
  if (percent >= 100 && total > 0) {
    tone = 'complete';
  } else if (percent >= 50) {
    tone = 'high';
  } else if (percent > 0) {
    tone = 'medium';
  }

  if (kind === 'avatar') {
    const map: Record<ProgressTone, Pick<LiquidProgressMetric, 'gradientClass' | 'dotClass' | 'textClass' | 'statusLabel'>> = {
      complete: {
        gradientClass: 'from-[#2DD4BF] via-[#14B8A6] to-[#0D9488]',
        dotClass: 'bg-[#14B8A6]',
        textClass: 'text-[#0F766E]',
        statusLabel: '已完成',
      },
      high: {
        gradientClass: 'from-[#38BDF8] via-[#0EA5E9] to-[#0284C7]',
        dotClass: 'bg-[#0EA5E9]',
        textClass: 'text-[#0369A1]',
        statusLabel: '待补齐',
      },
      medium: {
        gradientClass: 'from-[#A78BFA] via-[#8B5CF6] to-[#7C3AED]',
        dotClass: 'bg-[#8B5CF6]',
        textClass: 'text-[#6D28D9]',
        statusLabel: '采集中',
      },
      empty: {
        gradientClass: 'from-[#CBD5E1] to-[#94A3B8]',
        dotClass: 'bg-[#94A3B8]',
        textClass: 'text-[#64748B]',
        statusLabel: '待上传',
      },
    };
    return { current, total, percent, tone, ...map[tone] };
  }

  const map: Record<ProgressTone, Pick<LiquidProgressMetric, 'gradientClass' | 'dotClass' | 'textClass' | 'statusLabel'>> = {
    complete: {
      gradientClass: 'from-[#34D399] via-[#10B981] to-[#059669]',
      dotClass: 'bg-[#10B981]',
      textClass: 'text-[#047857]',
      statusLabel: '已满额',
    },
    high: {
      gradientClass: 'from-[#60A5FA] via-[#3B82F6] to-[#2563EB]',
      dotClass: 'bg-[#3B82F6]',
      textClass: 'text-[#1D4ED8]',
      statusLabel: '推进中',
    },
    medium: {
      gradientClass: 'from-[#FBBF24] via-[#F59E0B] to-[#D97706]',
      dotClass: 'bg-[#F59E0B]',
      textClass: 'text-[#B45309]',
      statusLabel: '待补充',
    },
    empty: {
      gradientClass: 'from-[#CBD5E1] to-[#94A3B8]',
      dotClass: 'bg-[#94A3B8]',
      textClass: 'text-[#64748B]',
      statusLabel: '未登记',
    },
  };
  return { current, total, percent, tone, ...map[tone] };
}
