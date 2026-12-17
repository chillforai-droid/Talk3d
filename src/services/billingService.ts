import { auth } from '../firebase';
import type {
  CreateOrderResponse,
  CreditOperationType,
  CreditTransactionItem,
  CreditWalletState,
  PaymentOrderRecord,
  PublicPlansResponse,
  ReserveCreditsResult,
  SubscriptionRecord,
  VerifyPaymentResponse,
} from '../types/talk3d';

const GUEST_TOKEN_STORAGE_KEY = 'talk3d_guest_session_token';

function readStoredGuestToken(): string | null {
  try {
    const fromLocal = window.localStorage.getItem(GUEST_TOKEN_STORAGE_KEY);
    if (fromLocal) return fromLocal;
    const fromSession = window.sessionStorage.getItem(GUEST_TOKEN_STORAGE_KEY);
    if (fromSession) {
      try {
        window.localStorage.setItem(GUEST_TOKEN_STORAGE_KEY, fromSession);
      } catch {
        // Ignore quota errors
      }
      return fromSession;
    }
    return null;
  } catch {
    try {
      return window.sessionStorage.getItem(GUEST_TOKEN_STORAGE_KEY);
    } catch {
      return null;
    }
  }
}

function writeStoredGuestToken(token: string | null | undefined): void {
  if (!token) return;
  try {
    window.localStorage.setItem(GUEST_TOKEN_STORAGE_KEY, token);
  } catch {
    // Non-fatal in private browsing
  }
  try {
    window.sessionStorage.setItem(GUEST_TOKEN_STORAGE_KEY, token);
  } catch {
    // Non-fatal in private browsing
  }
}

export async function clearGuestSession(): Promise<void> {
  try {
    window.localStorage.removeItem(GUEST_TOKEN_STORAGE_KEY);
  } catch {
    // Non-fatal
  }
  try {
    window.sessionStorage.removeItem(GUEST_TOKEN_STORAGE_KEY);
  } catch {
    // Non-fatal
  }
  try {
    await fetch('/api/wallet/clear-guest-cookie', {
      method: 'POST',
      credentials: 'include',
    });
  } catch {
    // Non-fatal if offline
  }
}

export class BillingApiError extends Error {
  status: number;
  code: string;
  wallet?: CreditWalletState;
  availableCredits?: number;
  requiredCredits?: number;

  constructor(
    status: number,
    code: string,
    message: string,
    extra: {
      wallet?: CreditWalletState;
      availableCredits?: number;
      requiredCredits?: number;
    } = {}
  ) {
    super(message);
    this.name = 'BillingApiError';
    this.status = status;
    this.code = code;
    this.wallet = extra.wallet;
    this.availableCredits = extra.availableCredits;
    this.requiredCredits = extra.requiredCredits;
  }
}

async function buildAuthHeaders(
  extra: Record<string, string> = {},
  forceRefreshToken = false
): Promise<Record<string, string>> {
  const headers: Record<string, string> = { ...extra };
  const guestToken = readStoredGuestToken();
  if (guestToken) {
    headers['x-talk3d-guest-token'] = guestToken;
  }
  const currentUser = auth?.currentUser;
  if (currentUser) {
    try {
      const idToken = await currentUser.getIdToken(forceRefreshToken);
      if (idToken) {
        headers.Authorization = `Bearer ${idToken}`;
      }
    } catch {
      // Let backend reject unauthenticated protected calls cleanly
    }
  }
  return headers;
}

async function requestJson<T>(
  url: string,
  init: RequestInit = {},
  canRetryAuth = true
): Promise<T> {
  const headers = await buildAuthHeaders(
    (init.headers as Record<string, string> | undefined) || {},
    false
  );
  let res = await fetch(url, {
    ...init,
    credentials: 'include',
    cache: 'no-store',
    headers,
  });

  if (res.status === 401 && canRetryAuth && auth?.currentUser) {
    const refreshedHeaders = await buildAuthHeaders(
      (init.headers as Record<string, string> | undefined) || {},
      true
    );
    res = await fetch(url, {
      ...init,
      credentials: 'include',
      cache: 'no-store',
      headers: refreshedHeaders,
    });
  }

  const text = await res.text();
  let data: Record<string, unknown> = {};
  try {
    data = text ? (JSON.parse(text) as Record<string, unknown>) : {};
  } catch {
    if (!res.ok) {
      throw new BillingApiError(
        res.status,
        'HTTP_ERROR',
        `Request failed with status ${res.status}.`
      );
    }
    throw new BillingApiError(502, 'INVALID_RESPONSE', 'Unexpected non-JSON server response.');
  }

  if (typeof data.guestToken === 'string' && data.guestToken) {
    writeStoredGuestToken(data.guestToken);
  }

  if (!res.ok) {
    throw new BillingApiError(
      res.status,
      typeof data.code === 'string' ? data.code : 'BILLING_ERROR',
      typeof data.error === 'string' ? data.error : 'Billing request failed.',
      {
        wallet: data.wallet as CreditWalletState | undefined,
        availableCredits:
          typeof data.availableCredits === 'number' ? data.availableCredits : undefined,
        requiredCredits:
          typeof data.requiredCredits === 'number' ? data.requiredCredits : undefined,
      }
    );
  }

  return data as unknown as T;
}

export async function fetchPublicPlans(): Promise<PublicPlansResponse> {
  return requestJson<PublicPlansResponse>('/api/plans', { method: 'GET' });
}

export async function fetchWalletState(): Promise<{
  wallet: CreditWalletState;
  transactions: CreditTransactionItem[];
  guestToken: string | null;
}> {
  return requestJson('/api/wallet', { method: 'GET' });
}

export async function migrateGuestWalletToUser(): Promise<{
  migrated: boolean;
  alreadyMigrated: boolean;
  wallet: CreditWalletState;
}> {
  const guestToken = readStoredGuestToken();
  return requestJson('/api/wallet/migrate-guest', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ guestToken }),
  });
}

export function buildIdempotencyKey(prefix: string): string {
  const cleanPrefix = prefix.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 24) || 'gen';
  const rand = Math.random().toString(36).slice(2, 10);
  return `${cleanPrefix}_${Date.now()}_${rand}`;
}

export async function reserveCredits(
  operation: CreditOperationType,
  idempotencyKey: string,
  metadata: Record<string, unknown> = {}
): Promise<ReserveCreditsResult> {
  return requestJson<ReserveCreditsResult>('/api/credits/reserve', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ operation, idempotencyKey, metadata }),
  });
}

export async function commitCredits(jobId: string): Promise<{
  idempotent: boolean;
  wallet: CreditWalletState;
}> {
  return requestJson('/api/credits/commit', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ jobId }),
  });
}

export async function releaseCredits(
  jobId: string,
  reason = 'failed'
): Promise<{
  idempotent: boolean;
  wallet: CreditWalletState;
}> {
  return requestJson('/api/credits/release', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ jobId, reason }),
  });
}

export async function createRazorpayOrder(
  planId: 'monthly' | 'yearly'
): Promise<CreateOrderResponse> {
  return requestJson<CreateOrderResponse>('/api/create-order', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ planId }),
  });
}

export async function verifyRazorpayPayment(payload: {
  razorpay_order_id: string;
  razorpay_payment_id: string;
  razorpay_signature: string;
}): Promise<VerifyPaymentResponse> {
  return requestJson<VerifyPaymentResponse>('/api/verify-payment', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
}

export async function fetchSubscriptionStatus(): Promise<{
  wallet?: CreditWalletState;
  subscription: SubscriptionRecord | null;
  orders: PaymentOrderRecord[];
}> {
  return requestJson('/api/subscription', { method: 'GET' });
}

interface RazorpayCheckoutInstance {
  open: () => void;
  on: (event: string, cb: (response: unknown) => void) => void;
}

declare global {
  interface Window {
    Razorpay?: new (options: Record<string, unknown>) => RazorpayCheckoutInstance;
  }
}

let razorpayScriptPromise: Promise<void> | null = null;

export function loadRazorpayCheckoutScript(): Promise<void> {
  if (typeof window === 'undefined') {
    return Promise.reject(new Error('Razorpay checkout requires a browser environment.'));
  }
  if (window.Razorpay) {
    return Promise.resolve();
  }
  if (razorpayScriptPromise) {
    return razorpayScriptPromise;
  }
  razorpayScriptPromise = new Promise<void>((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>(
      'script[src="https://checkout.razorpay.com/v1/checkout.js"]'
    );
    if (existing) {
      existing.addEventListener('load', () => resolve(), { once: true });
      existing.addEventListener(
        'error',
        () => {
          razorpayScriptPromise = null;
          reject(new Error('Failed to load Razorpay Checkout script.'));
        },
        { once: true }
      );
      return;
    }

    const script = document.createElement('script');
    script.src = 'https://checkout.razorpay.com/v1/checkout.js';
    script.async = true;
    script.onload = () => resolve();
    script.onerror = () => {
      razorpayScriptPromise = null;
      reject(new Error('Unable to load Razorpay Checkout. Please check your connection.'));
    };
    document.head.appendChild(script);
  });
  return razorpayScriptPromise;
}

export interface OpenRazorpayCheckoutParams {
  order: CreateOrderResponse;
  prefill?: {
    name?: string;
    email?: string;
  };
  onPaymentSuccess: (response: {
    razorpay_order_id: string;
    razorpay_payment_id: string;
    razorpay_signature: string;
  }) => Promise<void> | void;
  onPaymentFailed?: (message: string) => void;
  onDismiss?: () => void;
}

export async function openRazorpayCheckout({
  order,
  prefill,
  onPaymentSuccess,
  onPaymentFailed,
  onDismiss,
}: OpenRazorpayCheckoutParams): Promise<void> {
  await loadRazorpayCheckoutScript();
  const RazorpayCtor = window.Razorpay;
  if (!RazorpayCtor) {
    throw new Error('Razorpay Checkout SDK did not initialize.');
  }

  let handledTerminal = false;
  const rzp = new RazorpayCtor({
    key: order.keyId,
    amount: order.amount,
    currency: order.currency,
    name: 'TALK3D',
    description: `${order.plan.name} (${order.plan.durationDays} days)`,
    order_id: order.orderId,
    prefill: {
      name: prefill?.name || '',
      email: prefill?.email || '',
    },
    notes: {
      planId: order.plan.id,
      receipt: order.receipt,
    },
    theme: {
      color: '#FF4D3D',
    },
    modal: {
      confirm_close: true,
      ondismiss: () => {
        if (!handledTerminal) {
          onDismiss?.();
        }
      },
    },
    handler: (resp: {
      razorpay_order_id: string;
      razorpay_payment_id: string;
      razorpay_signature: string;
    }) => {
      handledTerminal = true;
      void onPaymentSuccess(resp);
    },
  });

  rzp.on('payment.failed', (errObj: unknown) => {
    handledTerminal = true;
    const err =
      errObj && typeof errObj === 'object'
        ? (errObj as { error?: { description?: string; reason?: string } })
        : {};
    const msg =
      err.error?.description ||
      err.error?.reason ||
      'Payment could not be completed. No charge was finalized.';
    onPaymentFailed?.(msg);
  });

  rzp.open();
}
