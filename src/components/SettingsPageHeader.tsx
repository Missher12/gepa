import type { ReactNode } from 'react';
import { cn } from '../utils/cn';

type SettingsPageHeaderProps = {
  icon: ReactNode;
  title: string;
  description: string;
  actions?: ReactNode;
  className?: string;
  iconClassName?: string;
};

export const settingsPrimaryButtonClass = 'inline-flex min-h-11 max-w-full items-center justify-center gap-2 rounded-full nixtio-pill-dark px-5 text-sm font-semibold text-white transition-transform active:scale-95 disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer';
export const settingsSecondaryButtonClass = 'inline-flex min-h-11 max-w-full items-center justify-center gap-2 rounded-full border border-[#E2E6EE] bg-white px-4 text-xs font-semibold text-[#3F485C] shadow-xs transition-colors hover:bg-[#F4F6FA] hover:text-[#1A1F2C] disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer';
export const settingsDangerButtonClass = 'inline-flex min-h-11 max-w-full items-center justify-center gap-2 rounded-full border border-rose-200 bg-rose-50 px-4 text-xs font-semibold text-rose-700 transition-colors hover:bg-rose-100 disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer';

export default function SettingsPageHeader({
  icon,
  title,
  description,
  actions,
  className,
  iconClassName,
}: SettingsPageHeaderProps) {
  return (
    <div
      data-settings-page-header
      className={cn(
        'nixtio-card flex min-w-0 flex-col gap-4 rounded-[26px] border border-slate-200 bg-white p-4 sm:px-5 sm:py-4 sm:flex-row sm:items-center sm:justify-between',
        className,
      )}
    >
      <div className="flex min-w-0 items-center gap-3">
        <div className={cn('flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-[#F1F3F7] border border-[#E5E8F0] text-[#4B5568]', iconClassName)}>
          {icon}
        </div>
        <div className="min-w-0">
          <h2 className="text-base font-bold leading-tight tracking-tight text-[#1A1F2C]">{title}</h2>
          <p className="mt-1 text-xs font-medium leading-relaxed text-[#7A8296]">{description}</p>
        </div>
      </div>
      {actions && (
        <div data-settings-actions className="flex w-full min-w-0 flex-wrap items-center justify-center gap-2 sm:w-auto sm:shrink-0 sm:justify-end">
          {actions}
        </div>
      )}
    </div>
  );
}
