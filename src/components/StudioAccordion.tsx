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
  /** When true, renders as a clean flat section inside a tabbed panel (no nested card border or toggle). */
  flat?: boolean;
  children: React.ReactNode;
}

const ACCENT_BG: Record<NonNullable<StudioAccordionProps['accent']>, string> = {
  default: 'bg-slate-100 text-slate-800 dark:bg-slate-800 dark:text-slate-200',
  coral: 'bg-[#7C3AED]/12 text-[#7C3AED] dark:bg-[#8B5CF6]/20 dark:text-[#C4B5FD]',
  amber: 'bg-amber-50 text-amber-600 dark:bg-amber-500/15 dark:text-amber-400',
  indigo: 'bg-indigo-50 text-indigo-600 dark:bg-indigo-500/15 dark:text-indigo-400',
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
  flat = false,
  children,
}) => {
  if (flat) {
    return (
      <section className={`space-y-3 ${className}`}>
        <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-100 dark:border-slate-800/80">
          <div className="flex min-w-0 items-center gap-2.5">
            <span
              className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg ${ACCENT_BG[accent]}`}
            >
              {icon}
            </span>
            <div className="min-w-0">
              <h3 className="truncate text-[13px] font-bold text-slate-900 dark:text-white">
                {title}
              </h3>
              {subtitle && (
                <p className="truncate text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  {subtitle}
                </p>
              )}
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            {badge && (
              <span className="max-w-[116px] truncate text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                {badge}
              </span>
            )}
            {headerRight}
          </div>
        </div>
        <div className={bodyClassName}>{children}</div>
      </section>
    );
  }

  return (
    <div
      className={`overflow-hidden rounded-2xl border border-slate-200 bg-white transition-shadow dark:border-slate-800/80 dark:bg-[#131B31] ${
        open ? 'shadow-[0_4px_18px_rgba(15,23,42,0.06)] dark:shadow-[0_8px_24px_rgba(0,0,0,0.3)]' : ''
      } ${className}`}
    >
      <div className="flex items-center gap-2 pr-2">
        <button
          type="button"
          onClick={onToggle}
          aria-expanded={open}
          className="flex min-h-[52px] min-w-0 flex-1 items-center gap-2.5 px-3 py-2.5 text-left transition-colors hover:bg-slate-50/80 active:bg-slate-100/70 sm:px-4 dark:hover:bg-slate-800/40"
        >
          <span
            className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-xl ${ACCENT_BG[accent]}`}
          >
            {icon}
          </span>
          <span className="min-w-0 flex-1">
            <span className="flex items-center gap-2">
              <span className="truncate text-[13px] font-bold text-slate-900 sm:text-sm dark:text-white">
                {title}
              </span>
            </span>
            {subtitle && (
              <span className="mt-0.5 block truncate text-[11px] font-medium text-slate-500 dark:text-slate-400">
                {subtitle}
              </span>
            )}
          </span>
          {badge && (
            <span className="max-w-[116px] shrink-0 truncate rounded-lg border border-slate-200 bg-slate-50 px-2 py-0.5 text-[10px] font-bold text-slate-700 dark:border-slate-700 dark:bg-[#0E1528] dark:text-slate-300">
              {badge}
            </span>
          )}
          <span
            className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-slate-200 bg-slate-50 text-slate-600 transition-transform duration-200 dark:border-slate-700 dark:bg-[#0E1528] dark:text-slate-300 ${
              open ? 'rotate-180 bg-[#7C3AED] border-[#7C3AED] text-white dark:bg-[#7C3AED] dark:border-[#7C3AED]' : ''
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
          className={`border-t border-slate-100 px-3 pt-3 pb-3.5 sm:px-4 sm:pb-4 dark:border-slate-800 ${bodyClassName}`}
        >
          {children}
        </div>
      )}
    </div>
  );
};
