import React, { useEffect, useState } from 'react';
import {
  Check,
  Coins,
  CreditCard,
  Loader2,
  LogIn,
  ShieldCheck,
  AlertCircle,
  CheckCircle2,
  Clock,
  Receipt,
} from 'lucide-react';
import type {
  BillingPlanInfo,
  CreditWalletState,
  PaymentOrderRecord,
  PublicPlansResponse,
  SubscriptionRecord,
} from '../types/talk3d';
import {
  BillingApiError,
  createRazorpayOrder,
  fetchPublicPlans,
  fetchSubscriptionStatus,
  openRazorpayCheckout,
  verifyRazorpayPayment,
} from '../services/billingService';
import { CreditWalletCard } from './CreditWallet';

interface PlansViewProps {
  wallet: CreditWalletState | null;
  walletLoading?: boolean;
  walletError?: string | null;
  plansConfig: PublicPlansResponse | null;
  isSignedIn: boolean;
  userEmail?: string;
  userDisplayName?: string;
  onSignIn: () => Promise<void> | void;
  onWalletUpdated: (wallet: CreditWalletState) => void;
  onRefreshWallet: () => Promise<void>;
  onStartCreating: () => void;
}

const DEFAULT_PLANS: BillingPlanInfo[] = [
  {
    id: 'monthly',
    name: 'Monthly Plan',
    amountPaise: 29900,
    amountInr: 299,
    currency: 'INR',
    durationDays: 30,
    creditsAllowance: 1000,
    creditsPerCycle: 1000,
    creditResetDays: 30,
    billingCycle: 'monthly',
    renewalType: 'manual',
  },
  {
    id: 'yearly',
    name: 'Yearly Plan',
    amountPaise: 299900,
    amountInr: 2999,
    currency: 'INR',
    durationDays: 365,
    creditsAllowance: 1000,
    creditsPerCycle: 1000,
    creditResetDays: 30,
    billingCycle: 'yearly',
    renewalType: 'manual',
  },
];

export const PlansView: React.FC<PlansViewProps> = ({
  wallet,
  walletLoading = false,
  walletError = null,
  plansConfig,
  isSignedIn,
  userEmail,
  userDisplayName,
  onSignIn,
  onWalletUpdated,
  onRefreshWallet,
  onStartCreating,
}) => {
  const [localPlans, setLocalPlans] = useState<PublicPlansResponse | null>(plansConfig);
  const [plansLoadError, setPlansLoadError] = useState<string | null>(null);
  const [selectedCycle, setSelectedCycle] = useState<'monthly' | 'yearly'>('yearly');
  const [busyPlanId, setBusyPlanId] = useState<'monthly' | 'yearly' | null>(null);
  const [checkoutStage, setCheckoutStage] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [orders, setOrders] = useState<PaymentOrderRecord[]>([]);
  const [subscription, setSubscription] = useState<SubscriptionRecord | null>(
    wallet?.subscription ?? null
  );

  useEffect(() => {
    if (plansConfig) {
      setLocalPlans(plansConfig);
      setPlansLoadError(null);
    }
  }, [plansConfig]);

  useEffect(() => {
    let cancelled = false;
    void fetchPublicPlans()
      .then((res) => {
        if (cancelled) return;
        setLocalPlans(res);
        setPlansLoadError(null);
      })
      .catch((err) => {
        if (cancelled) return;
        if (!localPlans) {
          const msg =
            err instanceof BillingApiError || err instanceof Error
              ? err.message
              : 'बिलिंग जानकारी सर्वर से लोड नहीं हो सकी।';
          setPlansLoadError(msg);
        }
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!isSignedIn) {
      setOrders([]);
      return;
    }
    void fetchSubscriptionStatus()
      .then((res) => {
        if (res.subscription) setSubscription(res.subscription);
        if (Array.isArray(res.orders)) setOrders(res.orders);
        if (res.wallet) onWalletUpdated(res.wallet);
      })
      .catch(() => {});
  }, [isSignedIn, wallet?.planId]);

  const paidPlans = localPlans?.plans?.length ? localPlans.plans : DEFAULT_PLANS;
  const monthlyPlan = paidPlans.find((p) => p.id === 'monthly') ?? DEFAULT_PLANS[0];
  const yearlyPlan = paidPlans.find((p) => p.id === 'yearly') ?? DEFAULT_PLANS[1];
  const activePaidPlan = selectedCycle === 'yearly' ? yearlyPlan : monthlyPlan;
  const plansLoaded = Boolean(localPlans);
  const razorpayConfigured = localPlans?.razorpayConfigured ?? false;
  const razorpayMode = localPlans?.razorpayMode ?? 'unconfigured';
  const storagePersistent = localPlans?.storagePersistent !== false;

  const handleSubscribe = async (plan: BillingPlanInfo) => {
    setErrorMsg(null);
    setSuccessMsg(null);

    if (!isSignedIn) {
      setErrorMsg('प्लान लेने के लिए पहले Google से साइन-इन करें।');
      return;
    }

    setBusyPlanId(plan.id);
    setCheckoutStage('Razorpay ऑर्डर बन रहा है...');

    try {
      const order = await createRazorpayOrder(plan.id);
      setCheckoutStage('Razorpay पेमेंट पेज खुल रहा है...');

      await openRazorpayCheckout({
        order,
        prefill: {
          name: userDisplayName || undefined,
          email: userEmail || undefined,
        },
        onPaymentSuccess: async (paymentResp) => {
          setCheckoutStage('पेमेंट की जाँच हो रही है...');
          try {
            const verified = await verifyRazorpayPayment(paymentResp);
            onWalletUpdated(verified.wallet);
            setSubscription(verified.subscription);
            await onRefreshWallet();
            const subData = await fetchSubscriptionStatus().catch(() => null);
            if (subData?.orders) setOrders(subData.orders);

            setSuccessMsg(
              `${plan.id === 'yearly' ? 'सालाना प्लान' : 'मासिक प्लान'} चालू हो गया! आपके वॉलेट में ${verified.wallet.availableCredits.toLocaleString('en-IN')} क्रेडिट उपलब्ध हैं।`
            );
          } catch (err) {
            const msg =
              err instanceof BillingApiError
                ? err.message
                : 'पेमेंट की जाँच पूरी नहीं हो सकी। अगर पैसे कट गए हैं तो Razorpay webhook अपने-आप अपडेट कर देगा।';
            setErrorMsg(msg);
          } finally {
            setBusyPlanId(null);
            setCheckoutStage(null);
          }
        },
        onPaymentFailed: (message) => {
          setErrorMsg(message);
          setBusyPlanId(null);
          setCheckoutStage(null);
        },
        onDismiss: () => {
          setCheckoutStage(null);
          setBusyPlanId(null);
        },
      });
    } catch (err) {
      const msg =
        err instanceof BillingApiError || err instanceof Error
          ? err.message
          : 'Razorpay पेमेंट शुरू नहीं हो सका।';
      setErrorMsg(msg);
      setBusyPlanId(null);
      setCheckoutStage(null);
    }
  };

  const hasActivePaidSub =
    wallet?.accountTier === 'paid' &&
    subscription?.status === 'active' &&
    subscription.expiresAtMs > Date.now();

  // Only list features that are ACTUALLY gated to paid users in this codebase
  const paidFeatures = [
    activePaidPlan.id === 'yearly'
      ? '1,000 क्रेडिट शुरुआत में + हर 30 दिन में 1,000 क्रेडिट रीसेट (365 दिन तक)'
      : '1,000 क्रेडिट शुरुआत में (30 दिन की वैधता)',
    'बिना वॉटरमार्क वीडियो + अपना @Handle और लोगो लगाने की सुविधा',
    'पेड 3D कपड़े (Outfits) और पेड सीन बैकग्राउंड अनलॉक',
    'पेड हाथ के 3D टूल्स (फावड़ा, कुल्हाड़ी, झाड़ू, ताज आदि) और काम वाले एक्शन',
    'AI Text-to-Speech (TTS) आवाज़ सेवा का एक्सेस',
    'Image-to-3D से बना .GLB मॉडल डाउनलोड करने की सुविधा',
  ];

  return (
    <div className="mx-auto w-full max-w-4xl px-4 pt-6 pb-24 sm:px-6 lg:px-8 lg:pb-14">
      {/* Simple Mobile-First Hindi Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight text-slate-900 sm:text-3xl dark:text-white">
            TALK3D प्लान चुनें
          </h1>
          <p className="mt-1.5 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
            अपना पसंदीदा मासिक या सालाना प्लान चुनें। हर फेल या कैंसिल हुए जॉब के क्रेडिट अपने-आप वापस
            मिल जाते हैं।
          </p>
        </div>

        {razorpayMode === 'test' && (
          <div className="inline-flex w-fit items-center gap-1.5 rounded-xl border border-amber-200 bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-900 shrink-0 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
            <ShieldCheck className="h-4 w-4 text-amber-600" />
            Razorpay टेस्ट मोड
          </div>
        )}
        {razorpayMode === 'live' && (
          <div className="inline-flex w-fit items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-900 shrink-0 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-200">
            <ShieldCheck className="h-4 w-4 text-emerald-600" />
            Razorpay सुरक्षित पेमेंट
          </div>
        )}
      </div>

      {/* Live Wallet Summary */}
      <div className="mt-5">
        <CreditWalletCard
          wallet={wallet}
          loading={walletLoading}
          error={walletError}
          onRetry={() => void onRefreshWallet()}
          onUpgradeClick={onStartCreating}
          compact
        />
      </div>

      {!isSignedIn && (
        <div className="mt-4 flex flex-col items-start justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4 sm:flex-row sm:items-center dark:border-slate-800/80 dark:bg-[#131B31]">
          <div className="text-xs text-slate-600 dark:text-slate-300">
            <p className="font-bold text-slate-900 dark:text-white">
              प्लान खरीदने के लिए Google से साइन-इन करें
            </p>
            <p className="mt-0.5">
              साइन-इन के बाद आपका प्लान और क्रेडिट सीधे आपके अकाउंट से जुड़ जाएगा।
            </p>
          </div>
          <button
            type="button"
            onClick={() => void onSignIn()}
            className="inline-flex min-h-[42px] w-full items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 text-xs font-bold text-white hover:bg-slate-800 sm:w-auto shrink-0 dark:bg-[#7C3AED] dark:hover:bg-[#6D28D9]"
          >
            <LogIn className="h-3.5 w-3.5" />
            Google से साइन-इन करें
          </button>
        </div>
      )}

      {errorMsg && (
        <div className="mt-4 flex items-start gap-2.5 rounded-2xl border border-red-200 bg-red-50 p-4 text-xs text-red-900 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-200">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
          <div className="flex-1">{errorMsg}</div>
        </div>
      )}

      {successMsg && (
        <div className="mt-4 flex items-start gap-2.5 rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-xs text-emerald-950 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-100">
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
          <div className="flex-1 font-medium">{successMsg}</div>
        </div>
      )}

      {checkoutStage && (
        <div className="mt-4 flex items-center gap-2.5 rounded-2xl border border-slate-200 bg-white p-4 text-xs font-semibold text-slate-800 dark:border-slate-800/80 dark:bg-[#131B31] dark:text-slate-100">
          <Loader2 className="h-4 w-4 animate-spin text-[#FF4D3D]" />
          <span>{checkoutStage}</span>
        </div>
      )}

      {/* Mobile-First Monthly vs Yearly Selector Cards */}
      <div className="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-2">
        <button
          type="button"
          onClick={() => setSelectedCycle('monthly')}
          className={`flex flex-col items-start rounded-2xl border-2 p-4 text-left transition-all ${
            selectedCycle === 'monthly'
              ? 'border-[#7C3AED] bg-[#7C3AED]/5 shadow-sm dark:border-[#8B5CF6] dark:bg-[#7C3AED]/15'
              : 'border-slate-200 bg-white hover:border-slate-300 dark:border-slate-800 dark:bg-[#131B31]'
          }`}
        >
          <span className="text-xs font-bold text-slate-600 dark:text-slate-300">मासिक प्लान (Monthly)</span>
          <div className="mt-1 flex items-baseline gap-1">
            <span className="font-mono-tabular text-2xl font-extrabold text-slate-900 dark:text-white">
              ₹{monthlyPlan.amountInr.toLocaleString('en-IN')}
            </span>
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              / {monthlyPlan.durationDays} दिन
            </span>
          </div>
          <span className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
            1,000 क्रेडिट · 30 दिन की वैधता
          </span>
        </button>

        <button
          type="button"
          onClick={() => setSelectedCycle('yearly')}
          className={`relative flex flex-col items-start rounded-2xl border-2 p-4 text-left transition-all ${
            selectedCycle === 'yearly'
              ? 'border-[#FF4D3D] bg-[#FF4D3D]/5 shadow-sm dark:border-[#FF4D3D] dark:bg-[#FF4D3D]/10'
              : 'border-slate-200 bg-white hover:border-slate-300 dark:border-slate-800 dark:bg-[#131B31]'
          }`}
        >
          <span className="absolute top-3 right-3 rounded-lg bg-emerald-600 px-2 py-0.5 text-[11px] font-extrabold text-white">
            ₹589 बचाएँ
          </span>
          <span className="text-xs font-bold text-slate-600 dark:text-slate-300">सालाना प्लान (Yearly)</span>
          <div className="mt-1 flex items-baseline gap-1">
            <span className="font-mono-tabular text-2xl font-extrabold text-slate-900 dark:text-white">
              ₹{yearlyPlan.amountInr.toLocaleString('en-IN')}
            </span>
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              / {yearlyPlan.durationDays} दिन
            </span>
          </div>
          <span className="mt-1 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
            हर 30 दिन में 1,000 क्रेडिट · ₹589 बचाएँ
          </span>
        </button>
      </div>

      {/* Selected Paid Plan Details */}
      <div className="mt-5 rounded-2xl border-2 border-slate-900 bg-white p-5 sm:p-6 dark:border-slate-700 dark:bg-[#131B31]">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <h2 className="text-lg font-extrabold text-slate-900 sm:text-xl dark:text-white">
              {activePaidPlan.id === 'yearly' ? 'सालाना प्लान (Yearly)' : 'मासिक प्लान (Monthly)'}
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              {activePaidPlan.durationDays} दिन की वैधता · हर 30 दिन में 1,000 क्रेडिट
            </p>
          </div>
          <div className="text-right">
            <div className="flex items-baseline justify-end gap-1">
              <span className="font-mono-tabular text-2xl font-extrabold text-slate-900 dark:text-white">
                ₹{activePaidPlan.amountInr.toLocaleString('en-IN')}
              </span>
              <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                /{activePaidPlan.durationDays} दिन
              </span>
            </div>
            {activePaidPlan.id === 'yearly' && (
              <p className="text-xs font-extrabold text-emerald-700 dark:text-emerald-300">
                ₹589 बचाएँ
              </p>
            )}
          </div>
        </div>

        <ul className="mt-5 space-y-2.5 border-t border-slate-100 pt-4 dark:border-slate-800">
          {paidFeatures.map((feat) => (
            <li key={feat} className="flex items-start gap-2.5 text-sm text-slate-700 dark:text-slate-200">
              <Check className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
              <span>{feat}</span>
            </li>
          ))}
        </ul>

        <div className="mt-6 space-y-3">
          {hasActivePaidSub && wallet?.planId === activePaidPlan.id && (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-semibold text-emerald-900 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-200">
              आपका प्लान{' '}
              {new Date(subscription!.expiresAtMs).toLocaleDateString('en-IN', {
                day: 'numeric',
                month: 'short',
                year: 'numeric',
                timeZone: 'Asia/Kolkata',
              })}{' '}
              तक चालू है। रिन्यू करने पर वैधता {activePaidPlan.durationDays} दिन और बढ़ जाएगी।
            </div>
          )}

          {!plansLoaded && plansLoadError && (
            <div className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-900 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-200">
              बिलिंग सर्वर से कनेक्ट नहीं हो सका (<code>/api/plans</code>): {plansLoadError}
            </div>
          )}

          {plansLoaded && !storagePersistent && (
            <div className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-950 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-100">
              {localPlans?.storageError || 'पेमेंट स्टोरेज अभी सेट नहीं है।'}
            </div>
          )}

          {plansLoaded && !razorpayConfigured && (
            <div className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-950 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-100">
              इस सर्वर पर Razorpay अभी सेट नहीं है।
            </div>
          )}

          <button
            type="button"
            disabled={!plansLoaded || busyPlanId !== null || !razorpayConfigured || !storagePersistent}
            onClick={() => void handleSubscribe(activePaidPlan)}
            className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-[#FF4D3D] px-4 text-sm font-bold text-white transition-colors hover:bg-[#EA3E2E] disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-500"
          >
            {busyPlanId === activePaidPlan.id ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                पेमेंट चल रहा है...
              </>
            ) : (
              <>
                <CreditCard className="h-4 w-4" />
                ₹{activePaidPlan.amountInr.toLocaleString('en-IN')} पेमेंट करें (Razorpay)
              </>
            )}
          </button>

          <button
            type="button"
            onClick={onStartCreating}
            className="min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-4 text-xs font-bold text-slate-900 hover:bg-slate-50 dark:border-slate-700 dark:bg-[#0E1528] dark:text-white dark:hover:bg-[#18223D]"
          >
            अभी Studio खोलें
          </button>

          <p className="text-center text-[11px] text-slate-500 dark:text-slate-400">
            प्लान समाप्त होने पर आपके सेव किए गए मॉडल सुरक्षित रहते हैं और अकाउंट फ्री 100 क्रेडिट/दिन
            पर लौट आता है।
          </p>
        </div>
      </div>

      {/* Credit Rules & Recent Orders */}
      <div className="mt-6 grid grid-cols-1 gap-4 md:grid-cols-2">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 text-xs leading-relaxed text-slate-600 dark:border-slate-800/80 dark:bg-[#131B31] dark:text-slate-300">
          <h3 className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
            <Coins className="h-4 w-4 text-[#FF4D3D]" />
            क्रेडिट नियम और मदद
          </h3>
          <ul className="mt-3 space-y-2">
            <li>• <strong>वीडियो व Image-to-3D जॉब:</strong> हर जॉब में 20 क्रेडिट लगते हैं।</li>
            <li>
              • <strong>पेड क्रेडिट रीसेट:</strong> हर 30 दिन में 1,000 क्रेडिट फिर से मिलते हैं
              (बचे हुए क्रेडिट अगले महीने जुड़ते नहीं हैं)।
            </li>
            <li>• <strong>ऑटो रिफंड:</strong> फेल या कैंसिल जॉब के क्रेडिट तुरंत वापस मिलते हैं।</li>
            <li>
              • <strong>मदद / रिफंड संपर्क:</strong>{' '}
              <a
                href="mailto:chillforai@gmail.com"
                className="font-semibold text-[#FF4D3D] hover:underline"
              >
                chillforai@gmail.com
              </a>
              {' · '}
              <a
                href="tel:+919835410429"
                className="font-semibold text-[#FF4D3D] hover:underline"
              >
                +91 9835410429
              </a>
            </li>
          </ul>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800/80 dark:bg-[#131B31]">
          <h3 className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
            <Receipt className="h-4 w-4 text-slate-700 dark:text-slate-200" />
            पिछले पेमेंट ऑर्डर
          </h3>
          {!isSignedIn ? (
            <p className="mt-3 text-xs text-slate-500 dark:text-slate-400">
              अपने Razorpay ऑर्डर और रसीद देखने के लिए Google से साइन-इन करें।
            </p>
          ) : orders.length === 0 ? (
            <p className="mt-3 text-xs text-slate-500 dark:text-slate-400">
              अभी तक कोई ऑर्डर नहीं हुआ है।
            </p>
          ) : (
            <ul className="mt-3 divide-y divide-slate-100 text-xs dark:divide-slate-800">
              {orders.slice(0, 6).map((ord) => (
                <li key={ord.orderId} className="flex items-center justify-between gap-3 py-2.5">
                  <div className="min-w-0">
                    <p className="font-bold text-slate-900 dark:text-white">
                      {ord.planId === 'yearly' ? 'सालाना प्लान' : 'मासिक प्लान'} · ₹
                      {(ord.amountPaise / 100).toLocaleString('en-IN')}
                    </p>
                    <p className="truncate font-mono-tabular text-[11px] text-slate-500 dark:text-slate-400">
                      {ord.orderId} · <Clock className="inline h-3 w-3" />{' '}
                      {new Date(ord.createdAtMs).toLocaleDateString('en-IN', {
                        day: 'numeric',
                        month: 'short',
                        timeZone: 'Asia/Kolkata',
                      })}
                    </p>
                  </div>
                  <span
                    className={`shrink-0 rounded-md px-2 py-0.5 text-[11px] font-bold uppercase ${
                      ord.status === 'paid'
                        ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300'
                        : ord.status === 'failed'
                          ? 'bg-red-50 text-red-700 dark:bg-red-500/10 dark:text-red-300'
                          : 'bg-slate-100 text-slate-700 dark:bg-[#18223D] dark:text-slate-200'
                    }`}
                  >
                    {ord.status}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
};
