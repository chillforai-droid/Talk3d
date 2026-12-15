import React from 'react';
import { Check } from 'lucide-react';
import { SUBSCRIPTION_PLANS } from '../config/appConfig';

interface PlansViewProps {
  currentPlan: 'free' | 'premium';
  exportCount: number;
  onStartCreating: () => void;
}

export const PlansView: React.FC<PlansViewProps> = ({
  currentPlan,
  exportCount,
  onStartCreating,
}) => {
  return (
    <div className="mx-auto w-full max-w-5xl px-4 pt-8 pb-24 sm:px-6 lg:px-8 lg:pb-14">
      <div className="max-w-2xl">
        <h1 className="text-2xl font-extrabold tracking-tight text-slate-900 sm:text-3xl">
          Creator Plans
        </h1>
        <p className="mt-2 text-sm leading-relaxed text-slate-600">
          Start creating 3D talking avatar videos for free with no mandatory sign-up. Subscription
          billing hooks are architecturally ready for future Studio Pro expansion.
        </p>
        <p className="mt-2 font-mono-tabular text-xs text-slate-500">
          Current tier: {currentPlan === 'premium' ? 'Studio Pro' : 'Free Creator'} · Total exports
          completed: {exportCount}
        </p>
      </div>

      <div className="mt-8 grid grid-cols-1 gap-6 md:grid-cols-2">
        {SUBSCRIPTION_PLANS.map((plan) => {
          const isCurrent = plan.id === currentPlan;
          return (
            <div
              key={plan.id}
              className={`flex flex-col justify-between rounded-2xl border bg-white p-6 ${
                plan.id === 'premium' ? 'border-slate-900' : 'border-slate-200'
              }`}
            >
              <div>
                <div className="flex items-baseline justify-between gap-2">
                  <h2 className="text-lg font-bold text-slate-900">{plan.name}</h2>
                  <span className="font-mono-tabular text-2xl font-extrabold text-slate-900">
                    {plan.priceMonthly}
                  </span>
                </div>
                <p className="mt-1 text-xs text-slate-500">
                  Max recording: {plan.maxRecordingSec}s · Daily exports:{' '}
                  {plan.dailyExportLimit >= 999 ? 'Unlimited' : plan.dailyExportLimit}
                </p>

                <ul className="mt-6 space-y-3 border-t border-slate-100 pt-5">
                  {plan.features.map((feat) => (
                    <li key={feat} className="flex items-start gap-2.5 text-sm text-slate-700">
                      <Check className="mt-0.5 h-4 w-4 shrink-0 text-[#FF4D3D]" />
                      <span>{feat}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="mt-8">
                {isCurrent ? (
                  <button
                    type="button"
                    onClick={onStartCreating}
                    className="min-h-[46px] w-full rounded-xl bg-[#FF4D3D] px-4 text-sm font-bold text-white hover:bg-[#EA3E2E]"
                  >
                    Active Plan · Open Studio
                  </button>
                ) : (
                  <div className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-center text-xs font-medium text-slate-600">
                    Billing integration ready — all core 3D export tools are unlocked in Free
                    Creator today.
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
