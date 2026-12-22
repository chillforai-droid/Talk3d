import React from 'react';
import { Coins, Crown, ArrowUpRight, AlertTriangle, Clock } from 'lucide-react';
import type { CreditTransactionItem, CreditWalletState } from '../types/talk3d';

interface CreditWalletChipProps {
  wallet: CreditWalletState | null;
  loading?: boolean;
  onClick: () => void;
}

export const CreditWalletChip: React.FC<CreditWalletChipProps> = ({
  wallet,
  loading = false,
  onClick,
}) => {
  const isPaid = wallet?.accountTier === 'paid';
  const lowBalance = wallet ? wallet.availableCredits < 20 : false;

  return (
    <button
      type="button"
      onClick={onClick}
      title="View Credit Wallet & Plans"
      className={`inline-flex min-h-[36px] sm:min-h-[38px] items-center gap-1 sm:gap-1.5 rounded-xl border px-2 sm:px-2.5 text-[11px] sm:text-xs font-bold transition-colors whitespace-nowrap shrink-0 ${
        isPaid
          ? 'border-amber-300 bg-amber-50 text-amber-900 hover:bg-amber-100 dark:border-amber-500/40 dark:bg-amber-500/15 dark:text-amber-300 dark:hover:bg-amber-500/25'
          : lowBalance
            ? 'border-red-200 bg-red-50 text-red-700 hover:bg-red-100 dark:border-red-500/40 dark:bg-red-500/15 dark:text-red-300 dark:hover:bg-red-500/25'
            : 'border-slate-200 bg-slate-50 text-slate-800 hover:bg-slate-100 dark:border-slate-700/80 dark:bg-[#131B31] dark:text-slate-100 dark:hover:bg-[#18223D]'
      }`}
    >
      {isPaid ? (
        <Crown className="h-3.5 w-3.5 text-amber-500 shrink-0" />
      ) : (
        <Coins className="h-3.5 w-3.5 text-[#7C3AED] dark:text-[#A78BFA] shrink-0" />
      )}
      <span className="font-mono-tabular">
        {loading && !wallet ? (
          '...'
        ) : wallet ? (
          <>
            {wallet.availableCredits}
            <span className="hidden sm:inline"> cr</span>
          </>
        ) : (
          'Credits'
        )}
      </span>
    </button>
  );
};

interface CreditWalletCardProps {
  wallet: CreditWalletState | null;
  transactions?: CreditTransactionItem[];
  loading?: boolean;
  error?: string | null;
  onRetry?: () => void;
  onUpgradeClick: () => void;
  compact?: boolean;
}

export const CreditWalletCard: React.FC<CreditWalletCardProps> = ({
  wallet,
  transactions = [],
  loading = false,
  error = null,
  onRetry,
  onUpgradeClick,
  compact = false,
}) => {
  if (!wallet) {
    return (
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4 text-xs text-slate-600 dark:border-slate-800/80 dark:bg-[#131B31] dark:text-slate-300">
        <span>
          {loading ? 'Loading credit wallet...' : error || 'Credit wallet could not be loaded.'}
        </span>
        {!loading && onRetry && (
          <button
            type="button"
            onClick={onRetry}
            className="inline-flex min-h-[34px] items-center rounded-lg bg-slate-900 px-3 text-xs font-bold text-white hover:bg-slate-800"
          >
            Retry
          </button>
        )}
      </div>
    );
  }

  const isPaid = wallet.accountTier === 'paid';
  const subExpiryLabel =
    wallet.subscription && wallet.subscription.status === 'active'
      ? new Date(wallet.subscription.expiresAtMs).toLocaleDateString('en-IN', {
          day: 'numeric',
          month: 'short',
          year: 'numeric',
          timeZone: 'Asia/Kolkata',
        })
      : null;

  const nextCycleResetLabel =
    isPaid && wallet.planId === 'yearly' && wallet.subscription?.currentCycleEndMs
      ? new Date(wallet.subscription.currentCycleEndMs).toLocaleDateString('en-IN', {
          day: 'numeric',
          month: 'short',
          year: 'numeric',
          timeZone: 'Asia/Kolkata',
        })
      : null;

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 dark:border-slate-800/80 dark:bg-[#131B31]">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <Coins className="h-4 w-4 text-[#7C3AED] dark:text-[#A78BFA]" />
            <span className="text-xs font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              {wallet.planName}
            </span>
          </div>
          <div className="mt-1.5 flex items-baseline gap-2">
            <span className="font-mono-tabular text-2xl font-extrabold text-slate-900 sm:text-3xl dark:text-white">
              {wallet.availableCredits.toLocaleString('en-IN')}
            </span>
            <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">credits available</span>
            {wallet.reservedCredits > 0 && (
              <span className="font-mono-tabular text-[11px] font-medium text-amber-700 dark:text-amber-400">
                ({wallet.reservedCredits} in progress)
              </span>
            )}
          </div>
        </div>

        <button
          type="button"
          onClick={onUpgradeClick}
          className="t3d-btn-primary inline-flex min-h-[38px] items-center gap-1.5 rounded-xl px-3.5 text-xs font-bold whitespace-nowrap shrink-0"
        >
          <span>{isPaid ? 'Manage Plan' : 'Upgrade Plan'}</span>
          <ArrowUpRight className="h-3.5 w-3.5" />
        </button>
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-slate-100 pt-3 text-xs text-slate-600 dark:border-slate-800 dark:text-slate-400">
        <span className="inline-flex items-center gap-1.5">
          <Clock className="h-3.5 w-3.5 text-slate-400" />
          {isPaid && subExpiryLabel
            ? nextCycleResetLabel && wallet.planId === 'yearly'
              ? `1,000 cr/30d (next reset ${nextCycleResetLabel} IST · expires ${subExpiryLabel} IST)`
              : `1,000 cr/30d · active until ${subExpiryLabel} IST`
            : wallet.resetDescription}
        </span>
        <span className="font-mono-tabular text-slate-500 dark:text-slate-400">
          Video: {wallet.costs.videoGeneration} cr · Image-to-3D: {wallet.costs.imageTo3d} cr
        </span>
      </div>

      {!compact && transactions.length > 0 && (
        <div className="mt-4 border-t border-slate-100 pt-3 dark:border-slate-800">
          <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            Recent Credit Activity
          </p>
          <ul className="mt-2 divide-y divide-slate-100 dark:divide-slate-800">
            {transactions.slice(0, 6).map((tx) => (
              <li
                key={tx.id}
                className="flex items-center justify-between gap-3 py-2 text-xs"
              >
                <div className="min-w-0">
                  <p className="truncate font-medium text-slate-800 dark:text-slate-200">{tx.reason}</p>
                  <p className="text-[11px] text-slate-400 dark:text-slate-500">
                    {new Date(tx.createdAtMs).toLocaleString('en-IN', {
                      day: 'numeric',
                      month: 'short',
                      hour: '2-digit',
                      minute: '2-digit',
                      timeZone: 'Asia/Kolkata',
                    })}{' '}
                    IST
                  </p>
                </div>
                <span
                  className={`font-mono-tabular shrink-0 font-bold ${
                    tx.amount > 0
                      ? 'text-emerald-700'
                      : tx.amount < 0
                        ? 'text-slate-900'
                        : 'text-slate-500'
                  }`}
                >
                  {tx.amount > 0 ? `+${tx.amount}` : tx.amount}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
};

interface InsufficientCreditsNoticeProps {
  availableCredits: number;
  requiredCredits: number;
  resetDescription?: string;
  onUpgrade: () => void;
}

export const InsufficientCreditsNotice: React.FC<InsufficientCreditsNoticeProps> = ({
  availableCredits,
  requiredCredits,
  resetDescription,
  onUpgrade,
}) => (
  <div className="rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-xs text-amber-950 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-100">
    <div className="flex items-start gap-2.5">
      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
      <div className="min-w-0 flex-1">
        <p className="font-bold">
          Insufficient credits ({availableCredits} available, {requiredCredits} required)
        </p>
        <p className="mt-1 text-amber-900 dark:text-amber-200/90">
          {resetDescription ||
            'Each HD Video export or Image-to-3D conversion uses 20 credits under an active Creator Subscription.'}
        </p>
        <button
          type="button"
          onClick={onUpgrade}
          className="t3d-btn-primary mt-2.5 inline-flex min-h-[34px] items-center gap-1.5 rounded-lg px-3 text-xs font-bold"
        >
          Manage Subscription (from ₹299)
          <ArrowUpRight className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  </div>
);
