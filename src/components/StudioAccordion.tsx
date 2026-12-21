import React from 'react';
import { ChevronDown } from 'lucide-react';

export interface StudioAccordionProps {
  icon: React.ReactNode;
  title: string;
  badge?: string;
  subtitle?: string;
  open: boolean;
  onToggle: () => void;
  accent?: 'default' | 'coral' | 'amber' | 'indigo';
  className?: string;
  bodyClassName?: string;
  headerRight?: React.ReactNode;
  children: React.ReactNode;
}

const ACCENT_BG: Record<NonNullable<StudioAccordionProps['accent']>, string> = {
  default: 'bg-slate-100 text-slate-800',
  coral: 'bg-[#FFF0EE] text-[#FF4D3D]',
  amber: 'bg-amber-50 text-amber-600',
  indigo: 'bg-indigo-50 text-indigo-600',
};

/**
 * Clean mobile-first collapsible accordion card with clear rotating arrow indicator.
 * Used throughout StudioView so every feature stays tidy until tapped open.
 */
export const StudioAccordion: React.FC<StudioAccordionProps> = ({
  icon,
  title,
  badge,
  subtitle,
  open,
  onToggle,
  accent = 'default',
  className = '',
  bodyClassName = '',
  headerRight,
  children,
}) => {
  return (
    <div
      className={`overflow-hidden rounded-2xl border border-slate-200 bg-white transition-shadow ${
        open ? 'shadow-[0_4px_18px_rgba(15,23,42,0.05)]' : ''
      } ${className}`}
    >
      <div className="flex items-center gap-2 pr-2">
        <button
          type="button"
          onClick={onToggle}
          aria-expanded={open}
          className="flex min-h-[52px] min-w-0 flex-1 items-center gap-2.5 px-3 py-2.5 text-left transition-colors hover:bg-slate-50/80 active:bg-slate-100/70 sm:px-4"
        >
          <span
            className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-xl ${ACCENT_BG[accent]}`}
          >
            {icon}
          </span>
          <span className="min-w-0 flex-1">
            <span className="flex items-center gap-2">
              <span className="truncate text-[13px] font-bold text-slate-900 sm:text-sm">
                {title}
              </span>
            </span>
            {subtitle && (
              <span className="mt-0.5 block truncate text-[11px] font-medium text-slate-500">
                {subtitle}
              </span>
            )}
          </span>
          {badge && (
            <span className="max-w-[116px] shrink-0 truncate rounded-lg border border-slate-200 bg-slate-50 px-2 py-0.5 text-[10px] font-bold text-slate-700">
              {badge}
            </span>
          )}
          <span
            className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-slate-200 bg-slate-50 text-slate-600 transition-transform duration-200 ${
              open ? 'rotate-180 bg-slate-900 border-slate-900 text-white' : ''
            }`}
            aria-hidden="true"
          >
            <ChevronDown className="h-4 w-4" />
          </span>
        </button>
        {headerRight && <div className="shrink-0">{headerRight}</div>}
      </div>

      {open && (
        <div
          className={`border-t border-slate-100 px-3 pt-3 pb-3.5 sm:px-4 sm:pb-4 ${bodyClassName}`}
        >
          {children}
        </div>
      )}
    </div>
  );
};
