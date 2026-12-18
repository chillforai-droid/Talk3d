import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import express from 'express';
import {
  BILLING_CYCLE_MS,
  createBillingEngine,
  getKolkataDateKey,
  getKolkataMonthKey,
  PAID_CYCLE_CREDITS,
  registerBillingRoutes,
} from '../server-billing.mjs';

const TEST_KEY_ID = 'rzp_test_talk3d_mock';
const TEST_KEY_SECRET = 'rzp_test_secret_1234567890abcdef';
const TEST_WEBHOOK_SECRET = 'whsec_talk3d_mock_9876543210';
const TEST_GUEST_SECRET = 'guest_secret_talk3d_test_key';
const ONE_DAY_MS = 24 * 60 * 60 * 1000;

function signPayment({ orderId, paymentId, keySecret = TEST_KEY_SECRET }) {
  return crypto
    .createHmac('sha256', keySecret)
    .update(`${orderId}|${paymentId}`)
    .digest('hex');
}

function signWebhook(rawBody, secret = TEST_WEBHOOK_SECRET) {
  return crypto.createHmac('sha256', secret).update(rawBody).digest('hex');
}

async function createTestHarness(initialNowMs = Date.parse('2026-12-16T10:00:00+05:30')) {
  let currentNowMs = initialNowMs;
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'talk3d-billing-test-'));

  let orderCounter = 0;
  const mockOrders = new Map();
  const mockPayments = new Map();

  const mockRazorpayClient = {
    orders: {
      async create(params) {
        orderCounter += 1;
        const id = `order_test_${orderCounter}`;
        const ord = { id, ...params, status: 'created' };
        mockOrders.set(id, ord);
        return ord;
      },
    },
    payments: {
      async fetch(paymentId) {
        const found = mockPayments.get(paymentId);
        if (!found) {
          throw new Error(`Mock payment ${paymentId} not found`);
        }
        return { ...found };
      },
      async capture(paymentId, amount, currency) {
        const found = mockPayments.get(paymentId);
        if (!found) throw new Error('Payment not found');
        found.status = 'captured';
        found.amount = amount;
        found.currency = currency;
        return { ...found };
      },
    },
  };

  const billing = createBillingEngine({
    dataDir: tmpDir,
    now: () => currentNowMs,
    env: {
      RAZORPAY_KEY_ID: TEST_KEY_ID,
      RAZORPAY_KEY_SECRET: TEST_KEY_SECRET,
      RAZORPAY_WEBHOOK_SECRET: TEST_WEBHOOK_SECRET,
      GUEST_SESSION_SECRET: TEST_GUEST_SECRET,
    },
    razorpayClient: mockRazorpayClient,
    verifyIdToken: async (token) => {
      if (!token.startsWith('valid-user-')) {
        throw new Error('Invalid token');
      }
      const uid = token.slice('valid-user-'.length);
      return {
        uid,
        email: `${uid}@example.com`,
        email_verified: true,
      };
    },
  });

  const app = express();
  registerBillingRoutes(app, billing, express);
  app.use(express.json());

  const server = await new Promise((resolve) => {
    const srv = app.listen(0, '127.0.0.1', () => resolve(srv));
  });
  const addr = server.address();
  const baseUrl = `http://127.0.0.1:${addr.port}`;

  async function api(routePath, { method = 'GET', token, guestToken, cookie, body, rawBody, headers = {} } = {}) {
    const reqHeaders = { ...headers };
    if (token) reqHeaders.Authorization = `Bearer ${token}`;
    if (guestToken) reqHeaders['x-talk3d-guest-token'] = guestToken;
    if (cookie) reqHeaders.Cookie = cookie;

    let payloadBody = undefined;
    if (rawBody !== undefined) {
      payloadBody = rawBody;
      if (!reqHeaders['Content-Type']) reqHeaders['Content-Type'] = 'application/json';
    } else if (body !== undefined) {
      payloadBody = JSON.stringify(body);
      if (!reqHeaders['Content-Type']) reqHeaders['Content-Type'] = 'application/json';
    }

    const res = await fetch(`${baseUrl}${routePath}`, {
      method,
      headers: reqHeaders,
      body: payloadBody,
    });
    const text = await res.text();
    let json = {};
    try {
      json = text ? JSON.parse(text) : {};
    } catch {
      json = { raw: text };
    }
    return {
      status: res.status,
      json,
      setCookie: res.headers.get('set-cookie') || '',
    };
  }

  return {
    baseUrl,
    api,
    mockOrders,
    mockPayments,
    setNowMs(nextMs) {
      currentNowMs = nextMs;
    },
    getNowMs() {
      return currentNowMs;
    },
    async cleanup() {
      await new Promise((resolve) => server.close(resolve));
      fs.rmSync(tmpDir, { recursive: true, force: true });
    },
  };
}

// =========================================================================
// PART A: RAZORPAY & PAID CREDIT POLICY TESTS
// =========================================================================

test('Razorpay Scenario 1: Order creation requires Firebase authentication', async () => {
  const h = await createTestHarness();
  try {
    const res = await h.api('/api/create-order', {
      method: 'POST',
      body: { planId: 'monthly' },
    });
    assert.equal(res.status, 401);
  } finally {
    await h.cleanup();
  }
});

test('Razorpay Scenario 2: Server enforces ₹299 (29900p) Monthly & ₹2,999 (299900p) Yearly with 1,000-credit cycle allowance', async () => {
  const h = await createTestHarness();
  try {
    const monthly = await h.api('/api/create-order', {
      method: 'POST',
      token: 'valid-user-u_price',
      body: { planId: 'monthly', amount: 100, price: 1 },
    });
    assert.equal(monthly.status, 200);
    assert.equal(monthly.json.amount, 29900);
    assert.equal(monthly.json.currency, 'INR');
    assert.equal(monthly.json.plan.creditsAllowance, 1000);
    assert.equal(monthly.json.plan.durationDays, 30);

    const yearly = await h.api('/api/create-order', {
      method: 'POST',
      token: 'valid-user-u_price',
      body: { planId: 'yearly', amount: 500 },
    });
    assert.equal(yearly.status, 200);
    assert.equal(yearly.json.amount, 299900);
    assert.equal(yearly.json.currency, 'INR');
    assert.equal(yearly.json.plan.creditsAllowance, 1000);
    assert.equal(yearly.json.plan.durationDays, 365);
  } finally {
    await h.cleanup();
  }
});

test('Razorpay Scenario 3: Invalid plan ID is rejected with 400', async () => {
  const h = await createTestHarness();
  try {
    const res = await h.api('/api/create-order', {
      method: 'POST',
      token: 'valid-user-u_badplan',
      body: { planId: 'lifetime_free' },
    });
    assert.equal(res.status, 400);
    assert.equal(res.json.code, 'INVALID_PLAN');
  } finally {
    await h.cleanup();
  }
});

test('Razorpay Scenario 4 & 6: Valid signature activates Monthly plan with exact 1,000 credits, duplicate verify is idempotent', async () => {
  const h = await createTestHarness();
  try {
    const ordRes = await h.api('/api/create-order', {
      method: 'POST',
      token: 'valid-user-u_valid',
      body: { planId: 'monthly' },
    });
    const orderId = ordRes.json.orderId;
    const paymentId = 'pay_test_valid_1';
    h.mockPayments.set(paymentId, {
      id: paymentId,
      order_id: orderId,
      amount: 29900,
      currency: 'INR',
      status: 'captured',
    });

    const sig = signPayment({ orderId, paymentId });
    const verify1 = await h.api('/api/verify-payment', {
      method: 'POST',
      token: 'valid-user-u_valid',
      body: {
        razorpay_order_id: orderId,
        razorpay_payment_id: paymentId,
        razorpay_signature: sig,
      },
    });
    assert.equal(verify1.status, 200);
    assert.equal(verify1.json.verified, true);
    assert.equal(verify1.json.alreadyProcessed, false);
    assert.equal(verify1.json.subscription.planId, 'monthly');
    assert.equal(verify1.json.subscription.status, 'active');
    assert.equal(verify1.json.wallet.availableCredits, PAID_CYCLE_CREDITS);
    assert.equal(verify1.json.wallet.availableCredits, 1000);
    assert.equal(verify1.json.wallet.accountTier, 'paid');

    // Duplicate verification callback must NOT double-credit or re-extend expiry
    const expiryAfterFirst = verify1.json.subscription.expiresAtMs;
    const verify2 = await h.api('/api/verify-payment', {
      method: 'POST',
      token: 'valid-user-u_valid',
      body: {
        razorpay_order_id: orderId,
        razorpay_payment_id: paymentId,
        razorpay_signature: sig,
      },
    });
    assert.equal(verify2.status, 200);
    assert.equal(verify2.json.alreadyProcessed, true);
    assert.equal(verify2.json.wallet.availableCredits, 1000);
    assert.equal(verify2.json.subscription.expiresAtMs, expiryAfterFirst);
  } finally {
    await h.cleanup();
  }
});

test('Monthly Renewal Policy: Renewal resets credits to exact 1,000 (unused credits do NOT roll over) and extends 30 days', async () => {
  const t0 = Date.parse('2026-12-01T10:00:00+05:30');
  const h = await createTestHarness(t0);
  try {
    const token = 'valid-user-u_monthly_ren';

    // Activation Order 1
    const ord1 = await h.api('/api/create-order', {
      method: 'POST',
      token,
      body: { planId: 'monthly' },
    });
    h.mockPayments.set('pay_m_1', {
      id: 'pay_m_1',
      order_id: ord1.json.orderId,
      amount: 29900,
      currency: 'INR',
      status: 'captured',
    });
    await h.api('/api/verify-payment', {
      method: 'POST',
      token,
      body: {
        razorpay_order_id: ord1.json.orderId,
        razorpay_payment_id: 'pay_m_1',
        razorpay_signature: signPayment({ orderId: ord1.json.orderId, paymentId: 'pay_m_1' }),
      },
    });

    // Spend 60 credits -> 940 remaining
    for (let i = 1; i <= 3; i++) {
      const r = await h.api('/api/credits/reserve', {
        method: 'POST',
        token,
        body: { operation: 'video_generation', idempotencyKey: `m_use_${i}` },
      });
      await h.api('/api/credits/commit', {
        method: 'POST',
        token,
        body: { jobId: r.json.job.jobId },
      });
    }
    const mid = await h.api('/api/wallet', { token });
    assert.equal(mid.json.wallet.availableCredits, 940);

    // Renew at Day 29 before expiry (unused 940 MUST NOT roll over!)
    h.setNowMs(t0 + 29 * ONE_DAY_MS);
    const ord2 = await h.api('/api/create-order', {
      method: 'POST',
      token,
      body: { planId: 'monthly' },
    });
    h.mockPayments.set('pay_m_2', {
      id: 'pay_m_2',
      order_id: ord2.json.orderId,
      amount: 29900,
      currency: 'INR',
      status: 'captured',
    });
    const ren = await h.api('/api/verify-payment', {
      method: 'POST',
      token,
      body: {
        razorpay_order_id: ord2.json.orderId,
        razorpay_payment_id: 'pay_m_2',
        razorpay_signature: signPayment({ orderId: ord2.json.orderId, paymentId: 'pay_m_2' }),
      },
    });
    assert.equal(ren.status, 200);
    // Must be exactly 1,000, NOT 1,940
    assert.equal(ren.json.wallet.availableCredits, 1000);
    assert.equal(ren.json.subscription.renewalCount, 1);
    assert.equal(ren.json.subscription.expiresAtMs, t0 + 60 * ONE_DAY_MS);

    // Advancing past Day 35 within renewed term must NOT grant an extra unpaid monthly cycle
    h.setNowMs(t0 + 35 * ONE_DAY_MS);
    const check = await h.api('/api/wallet', { token });
    assert.equal(check.json.wallet.availableCredits, 1000);

    // Auditable ledger must contain both subscription_credit and subscription_renewal with forfeitedUnusedCredits: 940
    const renewalTx = check.json.transactions.find((t) => t.type === 'subscription_renewal');
    assert.ok(renewalTx);
    assert.equal(renewalTx.amount, 1000);
    assert.equal(renewalTx.forfeitedUnusedCredits, 940);
  } finally {
    await h.cleanup();
  }
});

test('Yearly 30-Day Cycle Policy: Grants 1,000 (not 12,000) upfront, resets every 30d with no rollover, caps at 365d expiry, stops after expiry', async () => {
  const t0 = Date.parse('2026-01-01T10:00:00+05:30');
  const h = await createTestHarness(t0);
  try {
    const token = 'valid-user-u_yearly_sched';
    const ordRes = await h.api('/api/create-order', {
      method: 'POST',
      token,
      body: { planId: 'yearly' },
    });
    const orderId = ordRes.json.orderId;
    const paymentId = 'pay_yr_sched_1';
    h.mockPayments.set(paymentId, {
      id: paymentId,
      order_id: orderId,
      amount: 299900,
      currency: 'INR',
      status: 'captured',
    });

    // Activation at Day 0 -> EXACTLY 1,000 credits (NOT 12,000!)
    const act = await h.api('/api/verify-payment', {
      method: 'POST',
      token,
      body: {
        razorpay_order_id: orderId,
        razorpay_payment_id: paymentId,
        razorpay_signature: signPayment({ orderId, paymentId }),
      },
    });
    assert.equal(act.status, 200);
    assert.equal(act.json.wallet.planId, 'yearly');
    assert.equal(act.json.wallet.availableCredits, 1000);
    assert.equal(act.json.subscription.expiresAtMs, t0 + 365 * ONE_DAY_MS);

    // Spend 40 credits in Cycle 0 -> 960 remaining
    for (let i = 1; i <= 2; i++) {
      const r = await h.api('/api/credits/reserve', {
        method: 'POST',
        token,
        body: { operation: 'image_to_3d', idempotencyKey: `yr_c0_${i}` },
      });
      await h.api('/api/credits/commit', {
        method: 'POST',
        token,
        body: { jobId: r.json.job.jobId },
      });
    }

    // Check at Day 15 -> still in Cycle 0, stays 960 (idempotent, no duplicate cycle grant)
    h.setNowMs(t0 + 15 * ONE_DAY_MS);
    const d15 = await h.api('/api/wallet', { token });
    assert.equal(d15.json.wallet.availableCredits, 960);

    // Advance to Day 30 -> enters Cycle 1, resets to EXACT 1,000 (960 unused do NOT roll over!)
    h.setNowMs(t0 + 30 * ONE_DAY_MS);
    const d30a = await h.api('/api/wallet', { token });
    assert.equal(d30a.json.wallet.availableCredits, 1000);
    assert.equal(d30a.json.wallet.subscription.currentCycleIndex, 1);

    // Spend 20 on Day 31 -> 980; refresh later on Day 32 -> stays 980 (never grants twice for Cycle 1)
    const r31 = await h.api('/api/credits/reserve', {
      method: 'POST',
      token,
      body: { operation: 'video_generation', idempotencyKey: 'yr_c1_use' },
    });
    await h.api('/api/credits/commit', {
      method: 'POST',
      token,
      body: { jobId: r31.json.job.jobId },
    });
    h.setNowMs(t0 + 32 * ONE_DAY_MS);
    const d32 = await h.api('/api/wallet', { token });
    assert.equal(d32.json.wallet.availableCredits, 980);

    // Advance to Day 360 (Cycle 12, 5 days before 365-day expiry): grants 1,000 capped strictly at expiresAtMs
    h.setNowMs(t0 + 360 * ONE_DAY_MS);
    const d360 = await h.api('/api/wallet', { token });
    assert.equal(d360.json.wallet.availableCredits, 1000);
    assert.equal(d360.json.wallet.subscription.currentCycleIndex, 12);
    assert.equal(
      d360.json.wallet.subscription.currentCycleEndMs,
      d360.json.wallet.subscription.expiresAtMs
    );

    // Advance to exact Day 365 expiry -> paid access ends immediately, reverts to Free 100/day IST
    h.setNowMs(t0 + 365 * ONE_DAY_MS);
    const d365 = await h.api('/api/wallet', { token });
    assert.equal(d365.json.wallet.accountTier, 'free');
    assert.equal(d365.json.wallet.availableCredits, 100);
    assert.equal(d365.json.wallet.subscription.status, 'expired');

    // Advance well past expiry (Day 395) -> still Free 100/day, NEVER grants future 1,000 cycles
    h.setNowMs(t0 + 395 * ONE_DAY_MS);
    const d395 = await h.api('/api/wallet', { token });
    assert.equal(d395.json.wallet.accountTier, 'free');
    assert.equal(d395.json.wallet.availableCredits, 100);
  } finally {
    await h.cleanup();
  }
});

test('Cancelled/Refunded Yearly subscription forfeits paid credits and never grants future 30-day cycles', async () => {
  const t0 = Date.parse('2026-02-01T10:00:00+05:30');
  const h = await createTestHarness(t0);
  try {
    const token = 'valid-user-u_cancel_yr';
    const ordRes = await h.api('/api/create-order', {
      method: 'POST',
      token,
      body: { planId: 'yearly' },
    });
    const orderId = ordRes.json.orderId;
    const paymentId = 'pay_yr_refund_1';
    h.mockPayments.set(paymentId, {
      id: paymentId,
      order_id: orderId,
      amount: 299900,
      currency: 'INR',
      status: 'captured',
    });

    await h.api('/api/verify-payment', {
      method: 'POST',
      token,
      body: {
        razorpay_order_id: orderId,
        razorpay_payment_id: paymentId,
        razorpay_signature: signPayment({ orderId, paymentId }),
      },
    });

    // Refund / cancel at Day 10 via Razorpay webhook
    h.setNowMs(t0 + 10 * ONE_DAY_MS);
    const refundBody = JSON.stringify({
      event: 'refund.processed',
      payload: {
        refund: { entity: { id: 'rfnd_1', payment_id: paymentId } },
      },
    });
    const rfRes = await h.api('/api/razorpay/webhook', {
      method: 'POST',
      rawBody: refundBody,
      headers: {
        'x-razorpay-signature': signWebhook(refundBody),
        'x-razorpay-event-id': 'evt_rfnd_1',
      },
    });
    assert.equal(rfRes.status, 200);

    const w10 = await h.api('/api/wallet', { token });
    assert.equal(w10.json.wallet.accountTier, 'free');
    assert.equal(w10.json.wallet.availableCredits, 100);
    assert.equal(w10.json.wallet.subscription.status, 'cancelled');

    // Advance to Day 30 & Day 60 -> MUST NEVER grant future 1,000-credit cycles
    h.setNowMs(t0 + 35 * ONE_DAY_MS);
    const w35 = await h.api('/api/wallet', { token });
    assert.equal(w35.json.wallet.accountTier, 'free');
    assert.equal(w35.json.wallet.availableCredits, 100);
  } finally {
    await h.cleanup();
  }
});

test('Razorpay Scenario 5: Invalid/forged HMAC signature fails and does NOT activate plan', async () => {
  const h = await createTestHarness();
  try {
    const ordRes = await h.api('/api/create-order', {
      method: 'POST',
      token: 'valid-user-u_forged',
      body: { planId: 'monthly' },
    });
    const orderId = ordRes.json.orderId;

    const verify = await h.api('/api/verify-payment', {
      method: 'POST',
      token: 'valid-user-u_forged',
      body: {
        razorpay_order_id: orderId,
        razorpay_payment_id: 'pay_forged_1',
        razorpay_signature: '0'.repeat(64),
      },
    });
    assert.equal(verify.status, 400);
    assert.equal(verify.json.code, 'INVALID_SIGNATURE');

    const wallet = await h.api('/api/wallet', { token: 'valid-user-u_forged' });
    assert.equal(wallet.json.wallet.accountTier, 'free');
    assert.equal(wallet.json.wallet.availableCredits, 100);
  } finally {
    await h.cleanup();
  }
});

test('Razorpay Scenario 7, 8 & 9: Webhook valid activation (1,000 cr), invalid signature rejection, and duplicate delivery idempotency', async () => {
  const h = await createTestHarness();
  try {
    const ordRes = await h.api('/api/create-order', {
      method: 'POST',
      token: 'valid-user-u_wh',
      body: { planId: 'yearly' },
    });
    const orderId = ordRes.json.orderId;
    const rawBody = JSON.stringify({
      event: 'payment.captured',
      payload: {
        payment: {
          entity: {
            id: 'pay_wh_100',
            order_id: orderId,
            amount: 299900,
            currency: 'INR',
            status: 'captured',
          },
        },
      },
    });

    // Invalid webhook signature rejected
    const badWh = await h.api('/api/razorpay/webhook', {
      method: 'POST',
      rawBody,
      headers: {
        'x-razorpay-signature': 'tampered_sig',
        'x-razorpay-event-id': 'evt_bad_1',
      },
    });
    assert.equal(badWh.status, 400);
    assert.equal(badWh.json.code, 'INVALID_WEBHOOK_SIGNATURE');

    // Valid webhook activates Yearly plan + exact 1,000 initial credits (NOT 12,000!)
    const validSig = signWebhook(rawBody);
    const goodWh = await h.api('/api/razorpay/webhook', {
      method: 'POST',
      rawBody,
      headers: {
        'x-razorpay-signature': validSig,
        'x-razorpay-event-id': 'evt_wh_good_1',
      },
    });
    assert.equal(goodWh.status, 200);
    assert.equal(goodWh.json.activated, true);

    const wallet1 = await h.api('/api/wallet', { token: 'valid-user-u_wh' });
    assert.equal(wallet1.json.wallet.planId, 'yearly');
    assert.equal(wallet1.json.wallet.availableCredits, 1000);

    // Duplicate webhook delivery ignored idempotently
    const dupWh = await h.api('/api/razorpay/webhook', {
      method: 'POST',
      rawBody,
      headers: {
        'x-razorpay-signature': validSig,
        'x-razorpay-event-id': 'evt_wh_good_1',
      },
    });
    assert.equal(dupWh.status, 200);
    assert.equal(dupWh.json.duplicate, true);

    const wallet2 = await h.api('/api/wallet', { token: 'valid-user-u_wh' });
    assert.equal(wallet2.json.wallet.availableCredits, 1000);
  } finally {
    await h.cleanup();
  }
});

test('Razorpay Scenario 10: Out-of-order webhook before verify-payment fulfills exactly once', async () => {
  const h = await createTestHarness();
  try {
    const ordRes = await h.api('/api/create-order', {
      method: 'POST',
      token: 'valid-user-u_ooo',
      body: { planId: 'monthly' },
    });
    const orderId = ordRes.json.orderId;
    const paymentId = 'pay_ooo_1';
    h.mockPayments.set(paymentId, {
      id: paymentId,
      order_id: orderId,
      amount: 29900,
      currency: 'INR',
      status: 'captured',
    });

    const rawBody = JSON.stringify({
      event: 'order.paid',
      payload: {
        payment: {
          entity: { id: paymentId, order_id: orderId, amount: 29900, currency: 'INR' },
        },
      },
    });

    const wh = await h.api('/api/razorpay/webhook', {
      method: 'POST',
      rawBody,
      headers: {
        'x-razorpay-signature': signWebhook(rawBody),
        'x-razorpay-event-id': 'evt_ooo_1',
      },
    });
    assert.equal(wh.status, 200);
    assert.equal(wh.json.activated, true);

    const verifyLater = await h.api('/api/verify-payment', {
      method: 'POST',
      token: 'valid-user-u_ooo',
      body: {
        razorpay_order_id: orderId,
        razorpay_payment_id: paymentId,
        razorpay_signature: signPayment({ orderId, paymentId }),
      },
    });
    assert.equal(verifyLater.status, 200);
    assert.equal(verifyLater.json.alreadyProcessed, true);
    assert.equal(verifyLater.json.wallet.availableCredits, 1000);
  } finally {
    await h.cleanup();
  }
});

test('Razorpay Scenario 11: Pending & payment.failed events never activate subscription', async () => {
  const h = await createTestHarness();
  try {
    const ordRes = await h.api('/api/create-order', {
      method: 'POST',
      token: 'valid-user-u_fail',
      body: { planId: 'monthly' },
    });
    const orderId = ordRes.json.orderId;
    const paymentId = 'pay_failed_1';

    const failBody = JSON.stringify({
      event: 'payment.failed',
      payload: {
        payment: {
          entity: {
            id: paymentId,
            order_id: orderId,
            amount: 29900,
            currency: 'INR',
            status: 'failed',
            error_description: 'Insufficient funds',
          },
        },
      },
    });
    const wh = await h.api('/api/razorpay/webhook', {
      method: 'POST',
      rawBody: failBody,
      headers: {
        'x-razorpay-signature': signWebhook(failBody),
        'x-razorpay-event-id': 'evt_fail_1',
      },
    });
    assert.equal(wh.status, 200);
    assert.equal(wh.json.markedFailed, true);

    h.mockPayments.set(paymentId, {
      id: paymentId,
      order_id: orderId,
      amount: 29900,
      currency: 'INR',
      status: 'failed',
    });
    const verify = await h.api('/api/verify-payment', {
      method: 'POST',
      token: 'valid-user-u_fail',
      body: {
        razorpay_order_id: orderId,
        razorpay_payment_id: paymentId,
        razorpay_signature: signPayment({ orderId, paymentId }),
      },
    });
    assert.equal(verify.status, 400);
    assert.equal(verify.json.code, 'PAYMENT_NOT_CAPTURED');

    const wallet = await h.api('/api/wallet', { token: 'valid-user-u_fail' });
    assert.equal(wallet.json.wallet.accountTier, 'free');
    assert.equal(wallet.json.wallet.availableCredits, 100);
  } finally {
    await h.cleanup();
  }
});

test('Razorpay Scenario 12: Monthly plan survives daily IST rollovers inside 30d and reverts to Free 100/day on expiry', async () => {
  const startMs = Date.parse('2026-12-16T22:00:00+05:30');
  const h = await createTestHarness(startMs);
  try {
    const ordRes = await h.api('/api/create-order', {
      method: 'POST',
      token: 'valid-user-u_exp',
      body: { planId: 'monthly' },
    });
    const orderId = ordRes.json.orderId;
    const paymentId = 'pay_exp_1';
    h.mockPayments.set(paymentId, {
      id: paymentId,
      order_id: orderId,
      amount: 29900,
      currency: 'INR',
      status: 'captured',
    });

    await h.api('/api/verify-payment', {
      method: 'POST',
      token: 'valid-user-u_exp',
      body: {
        razorpay_order_id: orderId,
        razorpay_payment_id: paymentId,
        razorpay_signature: signPayment({ orderId, paymentId }),
      },
    });

    // Advance 3 days across IST midnights -> still active, retains 1,000 paid credits
    h.setNowMs(startMs + 3 * ONE_DAY_MS);
    const midSub = await h.api('/api/wallet', { token: 'valid-user-u_exp' });
    assert.equal(midSub.json.wallet.accountTier, 'paid');
    assert.equal(midSub.json.wallet.availableCredits, 1000);

    // Advance 31 days past 30-day expiry -> cleanly reverts to Free 100/day
    h.setNowMs(startMs + 31 * ONE_DAY_MS);
    const expiredSub = await h.api('/api/wallet', { token: 'valid-user-u_exp' });
    assert.equal(expiredSub.json.wallet.accountTier, 'free');
    assert.equal(expiredSub.json.wallet.planId, 'free');
    assert.equal(expiredSub.json.wallet.availableCredits, 100);
    assert.equal(expiredSub.json.wallet.subscription.status, 'expired');
  } finally {
    await h.cleanup();
  }
});

// =========================================================================
// PART B: CREDIT SYSTEM TESTS (FREE, GUEST, DEDUCTIONS, CONCURRENCY, MIGRATION)
// =========================================================================

test('Credit Scenarios 1, 2 & 3: Free user gets 100 cr, keeps balance on refresh, resets across Asia/Kolkata midnight', async () => {
  const beforeMidnightIst = Date.parse('2026-12-16T23:50:00+05:30');
  const h = await createTestHarness(beforeMidnightIst);
  try {
    assert.equal(getKolkataDateKey(beforeMidnightIst), '2026-12-16');

    const w1 = await h.api('/api/wallet', { token: 'valid-user-u_daily' });
    assert.equal(w1.status, 200);
    assert.equal(w1.json.wallet.availableCredits, 100);

    const res1 = await h.api('/api/credits/reserve', {
      method: 'POST',
      token: 'valid-user-u_daily',
      body: { operation: 'video_generation', idempotencyKey: 'vid_day1' },
    });
    assert.equal(res1.status, 200);
    await h.api('/api/credits/commit', {
      method: 'POST',
      token: 'valid-user-u_daily',
      body: { jobId: res1.json.job.jobId },
    });

    h.setNowMs(Date.parse('2026-12-16T23:55:00+05:30'));
    const w2 = await h.api('/api/wallet', { token: 'valid-user-u_daily' });
    assert.equal(w2.json.wallet.availableCredits, 80);

    const afterMidnightIst = Date.parse('2026-12-17T00:02:00+05:30');
    assert.equal(getKolkataDateKey(afterMidnightIst), '2026-12-17');
    h.setNowMs(afterMidnightIst);
    const w3 = await h.api('/api/wallet', { token: 'valid-user-u_daily' });
    assert.equal(w3.json.wallet.availableCredits, 100);
    assert.equal(w3.json.wallet.periodKey, '2026-12-17');
  } finally {
    await h.cleanup();
  }
});

test('Credit Scenarios 4, 5 & 6: Guest gets 100 monthly credits, keeps balance in same month, resets across Asia/Kolkata month', async () => {
  const decEndIst = Date.parse('2026-12-31T23:50:00+05:30');
  const h = await createTestHarness(decEndIst);
  try {
    assert.equal(getKolkataMonthKey(decEndIst), '2026-12');

    const g1 = await h.api('/api/wallet');
    assert.equal(g1.status, 200);
    assert.equal(g1.json.wallet.accountTier, 'guest');
    assert.equal(g1.json.wallet.availableCredits, 100);
    const guestToken = g1.json.guestToken;
    assert.ok(guestToken);
    assert.ok(g1.setCookie.includes('talk3d_guest='));

    const r1 = await h.api('/api/credits/reserve', {
      method: 'POST',
      guestToken,
      body: { operation: 'image_to_3d', idempotencyKey: 'g_img_1' },
    });
    await h.api('/api/credits/commit', {
      method: 'POST',
      guestToken,
      body: { jobId: r1.json.job.jobId },
    });

    h.setNowMs(Date.parse('2026-12-31T23:58:00+05:30'));
    const g2 = await h.api('/api/wallet', { guestToken });
    assert.equal(g2.json.wallet.availableCredits, 80);

    h.setNowMs(Date.parse('2027-01-01T00:05:00+05:30'));
    const g3 = await h.api('/api/wallet', { guestToken });
    assert.equal(g3.json.wallet.availableCredits, 100);
    assert.equal(g3.json.wallet.periodKey, '2027-01');
  } finally {
    await h.cleanup();
  }
});

test('Credit Scenarios 7, 8 & 9: Video (-20), Image-to-3D (-20), and failed/cancelled release (+20 refund)', async () => {
  const h = await createTestHarness();
  try {
    const token = 'valid-user-u_gen';
    await h.api('/api/wallet', { token });

    const vid = await h.api('/api/credits/reserve', {
      method: 'POST',
      token,
      body: { operation: 'video_generation', idempotencyKey: 'vid_ok' },
    });
    assert.equal(vid.json.wallet.availableCredits, 80);
    assert.equal(vid.json.wallet.reservedCredits, 20);
    const vidCommit = await h.api('/api/credits/commit', {
      method: 'POST',
      token,
      body: { jobId: vid.json.job.jobId },
    });
    assert.equal(vidCommit.json.wallet.availableCredits, 80);
    assert.equal(vidCommit.json.wallet.reservedCredits, 0);

    const i3d = await h.api('/api/credits/reserve', {
      method: 'POST',
      token,
      body: { operation: 'image_to_3d', idempotencyKey: 'i3d_ok' },
    });
    assert.equal(i3d.json.wallet.availableCredits, 60);
    const i3dCommit = await h.api('/api/credits/commit', {
      method: 'POST',
      token,
      body: { jobId: i3d.json.job.jobId },
    });
    assert.equal(i3dCommit.json.wallet.availableCredits, 60);
    assert.equal(i3dCommit.json.wallet.lifetimeUsedCredits, 40);

    const cancelled = await h.api('/api/credits/reserve', {
      method: 'POST',
      token,
      body: { operation: 'video_generation', idempotencyKey: 'vid_cancel' },
    });
    assert.equal(cancelled.json.wallet.availableCredits, 40);
    const released = await h.api('/api/credits/release', {
      method: 'POST',
      token,
      body: { jobId: cancelled.json.job.jobId, reason: 'cancelled' },
    });
    assert.equal(released.status, 200);
    assert.equal(released.json.wallet.availableCredits, 60);
    assert.equal(released.json.wallet.reservedCredits, 0);
  } finally {
    await h.cleanup();
  }
});

test('Credit Scenario 10: Duplicate idempotencyKey prevents double deduction and blocks replay after commit', async () => {
  const h = await createTestHarness();
  try {
    const token = 'valid-user-u_idem';
    await h.api('/api/wallet', { token });

    const r1 = await h.api('/api/credits/reserve', {
      method: 'POST',
      token,
      body: { operation: 'video_generation', idempotencyKey: 'same_key_123' },
    });
    assert.equal(r1.status, 200);
    assert.equal(r1.json.wallet.availableCredits, 80);

    const r2 = await h.api('/api/credits/reserve', {
      method: 'POST',
      token,
      body: { operation: 'video_generation', idempotencyKey: 'same_key_123' },
    });
    assert.equal(r2.status, 200);
    assert.equal(r2.json.idempotent, true);
    assert.equal(r2.json.job.jobId, r1.json.job.jobId);
    assert.equal(r2.json.wallet.availableCredits, 80);

    await h.api('/api/credits/commit', {
      method: 'POST',
      token,
      body: { jobId: r1.json.job.jobId },
    });

    const r3 = await h.api('/api/credits/reserve', {
      method: 'POST',
      token,
      body: { operation: 'video_generation', idempotencyKey: 'same_key_123' },
    });
    assert.equal(r3.status, 409);
    assert.equal(r3.json.code, 'IDEMPOTENCY_KEY_USED');
  } finally {
    await h.cleanup();
  }
});

test('Credit Scenario 11: Concurrent requests when balance is 20 allow ONLY ONE and reject the second with 402 (never negative)', async () => {
  const h = await createTestHarness();
  try {
    const token = 'valid-user-u_race';
    await h.api('/api/wallet', { token });

    for (let i = 1; i <= 4; i++) {
      const r = await h.api('/api/credits/reserve', {
        method: 'POST',
        token,
        body: { operation: 'video_generation', idempotencyKey: `burn_${i}` },
      });
      await h.api('/api/credits/commit', {
        method: 'POST',
        token,
        body: { jobId: r.json.job.jobId },
      });
    }

    const [c1, c2] = await Promise.all([
      h.api('/api/credits/reserve', {
        method: 'POST',
        token,
        body: { operation: 'video_generation', idempotencyKey: 'race_a' },
      }),
      h.api('/api/credits/reserve', {
        method: 'POST',
        token,
        body: { operation: 'image_to_3d', idempotencyKey: 'race_b' },
      }),
    ]);

    const statuses = [c1.status, c2.status].sort();
    assert.deepEqual(statuses, [200, 402]);

    const finalWallet = await h.api('/api/wallet', { token });
    assert.equal(finalWallet.json.wallet.availableCredits, 0);
  } finally {
    await h.cleanup();
  }
});

test('Credit Scenario 12: Guest uses 40 credits (60 left) -> signs in & migrates without duplicating free allowance', async () => {
  const h = await createTestHarness();
  try {
    const gw = await h.api('/api/wallet');
    const guestToken = gw.json.guestToken;
    assert.equal(gw.json.wallet.availableCredits, 100);

    for (let i = 1; i <= 2; i++) {
      const r = await h.api('/api/credits/reserve', {
        method: 'POST',
        guestToken,
        body: { operation: 'video_generation', idempotencyKey: `guest_spend_${i}` },
      });
      await h.api('/api/credits/commit', {
        method: 'POST',
        guestToken,
        body: { jobId: r.json.job.jobId },
      });
    }

    const gwAfterSpend = await h.api('/api/wallet', { guestToken });
    assert.equal(gwAfterSpend.json.wallet.availableCredits, 60);

    const userToken = 'valid-user-u_migrated';
    const mig1 = await h.api('/api/wallet/migrate-guest', {
      method: 'POST',
      token: userToken,
      guestToken,
    });
    assert.equal(mig1.status, 200);
    assert.equal(mig1.json.migrated, true);
    assert.equal(mig1.json.wallet.availableCredits, 60);
    assert.equal(mig1.json.wallet.creditsUsedInPeriod, 40);

    const mig2 = await h.api('/api/wallet/migrate-guest', {
      method: 'POST',
      token: userToken,
      guestToken,
    });
    assert.equal(mig2.status, 200);
    assert.equal(mig2.json.migrated, false);
    assert.equal(mig2.json.wallet.availableCredits, 60);

    // Unauthenticated /api/wallet carrying an already-migrated guest token rotates cleanly to a fresh guest session (100 cr/month)
    const afterSignOut = await h.api('/api/wallet', { guestToken });
    assert.equal(afterSignOut.status, 200);
    assert.equal(afterSignOut.json.wallet.accountTier, 'guest');
    assert.equal(afterSignOut.json.wallet.availableCredits, 100);
    assert.notEqual(afterSignOut.json.guestToken, guestToken);

    // Clear-guest-cookie endpoint returns cleared: true and expires cookie
    const cleared = await h.api('/api/wallet/clear-guest-cookie', { method: 'POST' });
    assert.equal(cleared.status, 200);
    assert.equal(cleared.json.cleared, true);
    assert.ok(cleared.setCookie.includes('Max-Age=0'));
  } finally {
    await h.cleanup();
  }
});

test('Guest monthly 100-credit session survives server restart even when env secrets are unset', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'talk3d-guest-restart-'));
  try {
    // Server instance 1 (no env secrets configured)
    const b1 = createBillingEngine({ dataDir: tmpDir, env: {} });
    const app1 = express();
    registerBillingRoutes(app1, b1, express);
    const s1 = await new Promise((resolve) => {
      const srv = app1.listen(0, '127.0.0.1', () => resolve(srv));
    });
    const base1 = `http://127.0.0.1:${s1.address().port}`;
    const w1Res = await fetch(`${base1}/api/wallet`);
    const w1 = await w1Res.json();
    assert.equal(w1.wallet.availableCredits, 100);
    const guestToken = w1.guestToken;
    assert.ok(guestToken);

    const res1 = await fetch(`${base1}/api/credits/reserve`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-talk3d-guest-token': guestToken,
      },
      body: JSON.stringify({ operation: 'video_generation', idempotencyKey: 'restart_vid_1' }),
    });
    const res1Json = await res1.json();
    assert.equal(res1Json.wallet.availableCredits, 80);
    await new Promise((r) => s1.close(r));

    // Server instance 2 (restarted with empty env secrets on same dataDir)
    const b2 = createBillingEngine({ dataDir: tmpDir, env: {} });
    const app2 = express();
    registerBillingRoutes(app2, b2, express);
    const s2 = await new Promise((resolve) => {
      const srv = app2.listen(0, '127.0.0.1', () => resolve(srv));
    });
    const base2 = `http://127.0.0.1:${s2.address().port}`;

    // Commit in-flight job across restart succeeds without 401 SESSION_REQUIRED
    const commit2 = await fetch(`${base2}/api/credits/commit`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-talk3d-guest-token': guestToken,
      },
      body: JSON.stringify({ jobId: res1Json.job.jobId }),
    });
    assert.equal(commit2.status, 200);
    const commit2Json = await commit2.json();
    assert.equal(commit2Json.wallet.availableCredits, 80);
    assert.equal(commit2Json.wallet.guestId, w1.wallet.guestId);
    await new Promise((r) => s2.close(r));
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

// =========================================================================
// PART C: VERCEL SERVERLESS + UPSTASH REDIS PERSISTENCE & LOCKING TESTS
// =========================================================================

async function startMockUpstashRestServer(expectedToken = 'upstash_test_token') {
  const store = new Map();
  const expiries = new Map();
  const stats = { requests: 0 };
  const state = { forceHttp500: false };

  function purgeIfExpired(key) {
    const exp = expiries.get(key);
    if (exp && Date.now() >= exp) {
      store.delete(key);
      expiries.delete(key);
    }
  }

  function runCommand(cmd) {
    const op = String(cmd[0] || '').toUpperCase();
    if (op === 'PING') {
      return 'PONG';
    }
    if (op === 'GET') {
      const key = String(cmd[1]);
      purgeIfExpired(key);
      const val = store.get(key);
      return val !== undefined ? val : null;
    }
    if (op === 'SET') {
      const key = String(cmd[1]);
      const val = String(cmd[2]);
      const rest = cmd.slice(3).map((x) => String(x).toUpperCase());
      const hasNx = rest.includes('NX');
      const pxIdx = rest.indexOf('PX');
      const exIdx = rest.indexOf('EX');
      purgeIfExpired(key);
      if (hasNx && store.has(key)) {
        return null;
      }
      store.set(key, val);
      if (pxIdx >= 0 && cmd[3 + pxIdx + 1]) {
        expiries.set(key, Date.now() + Number(cmd[3 + pxIdx + 1]));
      } else if (exIdx >= 0 && cmd[3 + exIdx + 1]) {
        expiries.set(key, Date.now() + Number(cmd[3 + exIdx + 1]) * 1000);
      } else {
        expiries.delete(key);
      }
      return 'OK';
    }
    if (op === 'DEL') {
      let deleted = 0;
      for (const k of cmd.slice(1)) {
        const key = String(k);
        if (store.delete(key)) deleted += 1;
        expiries.delete(key);
      }
      return deleted;
    }
    if (op === 'LPUSH') {
      const key = String(cmd[1]);
      purgeIfExpired(key);
      const existing = Array.isArray(store.get(key)) ? store.get(key) : [];
      const values = cmd.slice(2).map((x) => String(x));
      const next = [...values.reverse(), ...existing];
      store.set(key, next);
      return next.length;
    }
    if (op === 'LTRIM') {
      const key = String(cmd[1]);
      purgeIfExpired(key);
      const existing = Array.isArray(store.get(key)) ? store.get(key) : [];
      const start = Number(cmd[2]) || 0;
      const stop = Number(cmd[3]);
      const end = stop < 0 ? existing.length + stop + 1 : stop + 1;
      store.set(key, existing.slice(Math.max(0, start), end));
      return 'OK';
    }
    if (op === 'LRANGE') {
      const key = String(cmd[1]);
      purgeIfExpired(key);
      const existing = Array.isArray(store.get(key)) ? store.get(key) : [];
      const start = Number(cmd[2]) || 0;
      const stop = Number(cmd[3]);
      const end = stop < 0 ? existing.length + stop + 1 : stop + 1;
      return existing.slice(Math.max(0, start), end);
    }
    if (op === 'INCR') {
      const key = String(cmd[1]);
      purgeIfExpired(key);
      const next = (Number(store.get(key)) || 0) + 1;
      store.set(key, String(next));
      return next;
    }
    if (op === 'EXPIRE') {
      const key = String(cmd[1]);
      const sec = Number(cmd[2]) || 1;
      if (store.has(key)) {
        expiries.set(key, Date.now() + sec * 1000);
        return 1;
      }
      return 0;
    }
    if (op === 'EVAL') {
      // Compare-and-delete lock Lua script: KEYS[1]=cmd[3], ARGV[1]=cmd[4]
      const key = String(cmd[3]);
      const expected = String(cmd[4]);
      purgeIfExpired(key);
      if (store.get(key) === expected) {
        store.delete(key);
        expiries.delete(key);
        return 1;
      }
      return 0;
    }
    throw new Error(`Unsupported mock Redis op: ${op}`);
  }

  const app = express();
  app.use(express.json());
  app.post('/', (req, res) => {
    stats.requests += 1;
    if (state.forceHttp500) {
      res.status(500).json({ error: 'Simulated Redis outage' });
      return;
    }
    if (req.headers.authorization !== `Bearer ${expectedToken}`) {
      res.status(401).json({ error: 'Unauthorized mock Upstash token' });
      return;
    }
    try {
      const result = runCommand(req.body);
      res.json({ result });
    } catch (err) {
      res.status(400).json({ error: err.message });
    }
  });

  const server = await new Promise((resolve) => {
    const srv = app.listen(0, '127.0.0.1', () => resolve(srv));
  });
  return {
    url: `http://127.0.0.1:${server.address().port}`,
    token: expectedToken,
    store,
    stats,
    state,
    async close() {
      await new Promise((r) => server.close(r));
    },
  };
}

test('Vercel Upstash Redis Mode: Partitioned keys, cross-instance Razorpay checkout, webhook deduplication, cold guest secret & distributed race lock', async () => {
  const redis = await startMockUpstashRestServer();
  const mockOrders = new Map();
  const mockPayments = new Map();
  let orderCounter = 0;

  const sharedMockRazorpay = {
    orders: {
      async create(params) {
        orderCounter += 1;
        const id = `order_vercel_${orderCounter}`;
        const ord = { id, ...params, status: 'created' };
        mockOrders.set(id, ord);
        return ord;
      },
    },
    payments: {
      async fetch(paymentId) {
        return { ...mockPayments.get(paymentId) };
      },
      async capture(paymentId, amount, currency) {
        const found = mockPayments.get(paymentId);
        found.status = 'captured';
        found.amount = amount;
        found.currency = currency;
        return { ...found };
      },
    },
  };

  function makeLambdaBilling() {
    return createBillingEngine({
      env: {
        VERCEL: '1',
        UPSTASH_REDIS_REST_URL: redis.url,
        UPSTASH_REDIS_REST_TOKEN: redis.token,
        RAZORPAY_KEY_ID: TEST_KEY_ID,
        RAZORPAY_KEY_SECRET: TEST_KEY_SECRET,
        RAZORPAY_WEBHOOK_SECRET: TEST_WEBHOOK_SECRET,
      },
      razorpayClient: sharedMockRazorpay,
      verifyIdToken: async (token) => ({
        uid: token.slice('valid-user-'.length),
        email: 'creator@example.com',
        email_verified: true,
      }),
    });
  }

  async function mountLambda(billing) {
    const app = express();
    registerBillingRoutes(app, billing, express);
    const srv = await new Promise((resolve) => {
      const s = app.listen(0, '127.0.0.1', () => resolve(s));
    });
    return {
      url: `http://127.0.0.1:${srv.address().port}`,
      close: () => new Promise((r) => srv.close(r)),
    };
  }

  const lambda1 = await mountLambda(makeLambdaBilling());
  const lambda2 = await mountLambda(makeLambdaBilling());

  try {
    // 1. /api/plans reports upstash-redis + storagePersistent: true + webhookConfigured
    const plansRes = await fetch(`${lambda1.url}/api/plans`).then((r) => r.json());
    assert.equal(plansRes.storageMode, 'upstash-redis');
    assert.equal(plansRes.storagePersistent, true);
    assert.equal(plansRes.isServerless, true);
    assert.equal(plansRes.webhookConfigured, true);

    // 2. Order created on Lambda 1 -> verified on completely separate cold Lambda 2
    const userToken = 'valid-user-u_vercel_1';
    const ordRes = await fetch(`${lambda1.url}/api/create-order`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${userToken}`,
      },
      body: JSON.stringify({ planId: 'monthly' }),
    });
    assert.equal(ordRes.status, 200);
    const ordJson = await ordRes.json();

    const payId = 'pay_vercel_1';
    mockPayments.set(payId, {
      id: payId,
      order_id: ordJson.orderId,
      amount: 29900,
      currency: 'INR',
      status: 'captured',
    });

    const verRes = await fetch(`${lambda2.url}/api/verify-payment`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${userToken}`,
      },
      body: JSON.stringify({
        razorpay_order_id: ordJson.orderId,
        razorpay_payment_id: payId,
        razorpay_signature: signPayment({ orderId: ordJson.orderId, paymentId: payId }),
      }),
    });
    assert.equal(verRes.status, 200);
    const verJson = await verRes.json();
    assert.equal(verJson.wallet.availableCredits, 1000);
    assert.equal(verJson.wallet.planId, 'monthly');

    // Verify partitioned Redis keys exist and NO monolithic ledger key is written
    assert.equal(redis.store.has('talk3d:billing:v1:ledger'), false);
    assert.ok(redis.store.has('talk3d:billing:v1:wallet:user:u_vercel_1'));
    assert.ok(redis.store.has('talk3d:billing:v1:sub:user:u_vercel_1'));
    assert.ok(redis.store.has(`talk3d:billing:v1:order:${ordJson.orderId}`));
    assert.ok(redis.store.has(`talk3d:billing:v1:pay_order:${payId}`));
    assert.ok(redis.store.has('talk3d:billing:v1:tx:actor:user:u_vercel_1'));

    // Cross-instance duplicate webhook delivery deduplication + refund cancellation
    const whBody = JSON.stringify({
      event: 'order.paid',
      payload: {
        order: { entity: { id: ordJson.orderId, amount_paid: 29900, currency: 'INR' } },
        payment: { entity: { id: payId, order_id: ordJson.orderId, amount: 29900, currency: 'INR' } },
      },
    });
    const whSig = crypto.createHmac('sha256', TEST_WEBHOOK_SECRET).update(whBody).digest('hex');
    const wh1 = await fetch(`${lambda1.url}/api/razorpay/webhook`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-razorpay-signature': whSig,
        'x-razorpay-event-id': 'evt_vercel_dup_1',
      },
      body: whBody,
    });
    assert.equal(wh1.status, 200);
    const wh1Json = await wh1.json();
    assert.equal(wh1Json.alreadyProcessed, true);

    const wh2 = await fetch(`${lambda2.url}/api/razorpay/webhook`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-razorpay-signature': whSig,
        'x-razorpay-event-id': 'evt_vercel_dup_1',
      },
      body: whBody,
    });
    assert.equal(wh2.status, 200);
    assert.equal((await wh2.json()).duplicate, true);
    assert.ok(redis.store.has('talk3d:billing:v1:webhook:evt:evt_vercel_dup_1'));

    // 3. Distributed race lock across Lambda 1 & Lambda 2 on a 20-credit free user
    const raceToken = 'valid-user-u_vercel_race';
    await fetch(`${lambda1.url}/api/wallet`, {
      headers: { Authorization: `Bearer ${raceToken}` },
    });
    for (let i = 1; i <= 4; i++) {
      const r = await fetch(`${lambda1.url}/api/credits/reserve`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${raceToken}`,
        },
        body: JSON.stringify({ operation: 'video_generation', idempotencyKey: `vr_${i}` }),
      }).then((x) => x.json());
      await fetch(`${lambda2.url}/api/credits/commit`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${raceToken}`,
        },
        body: JSON.stringify({ jobId: r.job.jobId }),
      });
    }

    const [rA, rB] = await Promise.all([
      fetch(`${lambda1.url}/api/credits/reserve`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${raceToken}`,
        },
        body: JSON.stringify({ operation: 'video_generation', idempotencyKey: 'vr_race_a' }),
      }),
      fetch(`${lambda2.url}/api/credits/reserve`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${raceToken}`,
        },
        body: JSON.stringify({ operation: 'image_to_3d', idempotencyKey: 'vr_race_b' }),
      }),
    ]);
    assert.deepEqual([rA.status, rB.status].sort(), [200, 402]);

    const raceFinal = await fetch(`${lambda2.url}/api/wallet`, {
      headers: { Authorization: `Bearer ${raceToken}` },
    }).then((x) => x.json());
    assert.equal(raceFinal.wallet.availableCredits, 0);

    // 4. Guest session without GUEST_SESSION_SECRET persists across cold Redis lambdas
    const anonBilling1 = createBillingEngine({
      env: {
        VERCEL: '1',
        UPSTASH_REDIS_REST_URL: redis.url,
        UPSTASH_REDIS_REST_TOKEN: redis.token,
        TALK3D_REDIS_PREFIX: 'talk3d:guest_cold_test',
      },
    });
    const anonBilling2 = createBillingEngine({
      env: {
        VERCEL: '1',
        UPSTASH_REDIS_REST_URL: redis.url,
        UPSTASH_REDIS_REST_TOKEN: redis.token,
        TALK3D_REDIS_PREFIX: 'talk3d:guest_cold_test',
      },
    });
    const anonSrv1 = await mountLambda(anonBilling1);
    const anonSrv2 = await mountLambda(anonBilling2);
    try {
      const gw1 = await fetch(`${anonSrv1.url}/api/wallet`).then((r) => r.json());
      assert.equal(gw1.wallet.availableCredits, 100);
      const res2 = await fetch(`${anonSrv2.url}/api/credits/reserve`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-talk3d-guest-token': gw1.guestToken,
        },
        body: JSON.stringify({ operation: 'video_generation', idempotencyKey: 'cold_g_1' }),
      });
      assert.equal(res2.status, 200);
      const res2Json = await res2.json();
      assert.equal(res2Json.wallet.availableCredits, 80);
      assert.ok(redis.store.has('talk3d:guest_cold_test:guest_secret'));
    } finally {
      await anonSrv1.close();
      await anonSrv2.close();
    }

    // 5. Outage safety: when Redis goes down, billing mutations return 503 REDIS_UNAVAILABLE without leaking secrets
    const healthOk = await makeLambdaBilling().checkStorageHealth();
    assert.equal(healthOk.ok, true);
    assert.equal(healthOk.storageMode, 'upstash-redis');

    redis.state.forceHttp500 = true;
    const healthDown = await makeLambdaBilling().checkStorageHealth();
    assert.equal(healthDown.ok, false);
    assert.ok(!String(healthDown.error || '').includes(redis.token));

    const outageWallet = await fetch(`${lambda1.url}/api/wallet`, {
      headers: { Authorization: `Bearer ${userToken}` },
    });
    assert.equal(outageWallet.status, 503);
    const outageJson = await outageWallet.json();
    assert.equal(outageJson.code, 'REDIS_UNAVAILABLE');
  } finally {
    await lambda1.close();
    await lambda2.close();
    await redis.close();
  }
});

test('Vercel Strict Redis Enforcement: Never falls back to /tmp and returns 503 REDIS_NOT_CONFIGURED on billing/credit mutations', async () => {
  const billing = createBillingEngine({
    env: {
      VERCEL: '1',
      RAZORPAY_KEY_ID: TEST_KEY_ID,
      RAZORPAY_KEY_SECRET: TEST_KEY_SECRET,
      RAZORPAY_WEBHOOK_SECRET: TEST_WEBHOOK_SECRET,
    },
    verifyIdToken: async () => ({ uid: 'u_no_redis', email: 'u@example.com', email_verified: true }),
  });

  const app = express();
  registerBillingRoutes(app, billing, express);
  const srv = await new Promise((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  const baseUrl = `http://127.0.0.1:${srv.address().port}`;

  try {
    const plans = await fetch(`${baseUrl}/api/plans`).then((r) => r.json());
    assert.equal(plans.storageMode, 'unconfigured');
    assert.equal(plans.storagePersistent, false);
    assert.equal(plans.isServerless, true);
    assert.ok(plans.storageError && plans.storageError.includes('UPSTASH_REDIS_REST_URL'));

    const health = await billing.checkStorageHealth();
    assert.equal(health.ok, false);
    assert.equal(health.storageMode, 'unconfigured');

    const walletRes = await fetch(`${baseUrl}/api/wallet`);
    assert.equal(walletRes.status, 503);
    assert.equal((await walletRes.json()).code, 'REDIS_NOT_CONFIGURED');

    const reserveRes = await fetch(`${baseUrl}/api/credits/reserve`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ operation: 'video_generation', idempotencyKey: 'no_redis_1' }),
    });
    assert.equal(reserveRes.status, 503);
    assert.equal((await reserveRes.json()).code, 'REDIS_NOT_CONFIGURED');

    const ordRes = await fetch(`${baseUrl}/api/create-order`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer valid-user-u_no_redis',
      },
      body: JSON.stringify({ planId: 'monthly' }),
    });
    assert.equal(ordRes.status, 503);
    assert.equal((await ordRes.json()).code, 'REDIS_NOT_CONFIGURED');

    const whRes = await fetch(`${baseUrl}/api/razorpay/webhook`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-razorpay-signature': 'deadbeef',
      },
      body: '{}',
    });
    assert.equal(whRes.status, 503);
    assert.equal((await whRes.json()).code, 'REDIS_NOT_CONFIGURED');
  } finally {
    await new Promise((r) => srv.close(r));
  }
});

test('Vercel api/index.mjs entrypoint mounts handler, /api/health, plans, sitemap, robots, and JSON 404 cleanly', async () => {
  const { default: vercelHandler, createVercelApp } = await import('../api/index.mjs');
  assert.equal(typeof vercelHandler, 'function');
  assert.equal(typeof createVercelApp, 'function');

  const srv = http.createServer((req, res) => vercelHandler(req, res));
  await new Promise((resolve) => {
    srv.listen(0, '127.0.0.1', () => resolve());
  });
  const baseUrl = `http://127.0.0.1:${srv.address().port}`;

  try {
    const healthRes = await fetch(`${baseUrl}/api/health`);
    const health = await healthRes.json();
    assert.equal(typeof health.ok, 'boolean');
    assert.equal(health.runtime, 'vercel-serverless');
    assert.ok('storageMode' in health);
    assert.ok('storagePersistent' in health);
    assert.ok('razorpayConfigured' in health);
    assert.ok('webhookConfigured' in health);

    const apiRoot = await fetch(`${baseUrl}/api`).then((r) => r.json());
    assert.equal(apiRoot.runtime, 'vercel-serverless');

    const plans = await fetch(`${baseUrl}/api/plans`).then((r) => r.json());
    assert.equal(plans.plans.length, 2);

    const sitemap = await fetch(`${baseUrl}/sitemap.xml`);
    assert.equal(sitemap.status, 200);
    assert.ok((await sitemap.text()).includes('<urlset'));

    const robots = await fetch(`${baseUrl}/robots.txt`);
    assert.equal(robots.status, 200);
    assert.ok((await robots.text()).includes('Sitemap:'));

    const notFound = await fetch(`${baseUrl}/api/does-not-exist`);
    assert.equal(notFound.status, 404);
    assert.equal((await notFound.json()).error, 'API endpoint not found.');
  } finally {
    await new Promise((r) => srv.close(r));
  }
});

test('Razorpay Live Mode detection, quoted env trimming, and diagnostic order error forwarding', async () => {
  const failingMockRazorpay = {
    orders: {
      async create() {
        throw {
          statusCode: 401,
          error: {
            code: 'BAD_REQUEST_ERROR',
            description: 'Authentication failed',
          },
        };
      },
    },
    payments: {
      async fetch() {
        throw new Error('not used');
      },
      async capture() {
        throw new Error('not used');
      },
    },
  };

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'talk3d-rzp-live-'));
  const billing = createBillingEngine({
    dataDir: tmpDir,
    env: {
      RAZORPAY_KEY_ID: ' "rzp_live_1234567890abcd" ',
      RAZORPAY_KEY_SECRET: "'live_secret_1234567890'",
      RAZORPAY_WEBHOOK_SECRET: 'whsec_live_12345',
    },
    razorpayClient: failingMockRazorpay,
    verifyIdToken: async () => ({
      uid: 'u_live_diag',
      email: 'creator@example.com',
      email_verified: true,
    }),
  });

  const app = express();
  registerBillingRoutes(app, billing, express);
  const srv = await new Promise((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  const baseUrl = `http://127.0.0.1:${srv.address().port}`;

  try {
    const plans = await fetch(`${baseUrl}/api/plans`).then((r) => r.json());
    assert.equal(plans.razorpayConfigured, true);
    assert.equal(plans.razorpayMode, 'live');
    assert.equal(plans.keyId, 'rzp_live_1234567890abcd');

    const ordRes = await fetch(`${baseUrl}/api/create-order`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer valid-live-token',
      },
      body: JSON.stringify({ planId: 'monthly' }),
    });
    assert.equal(ordRes.status, 502);
    const ordJson = await ordRes.json();
    assert.equal(ordJson.code, 'RAZORPAY_AUTH_FAILED');
    assert.ok(ordJson.error.includes('Razorpay Live authentication failed'));
    assert.ok(ordJson.error.includes('Authentication failed'));
  } finally {
    await new Promise((r) => srv.close(r));
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('HostStack TTS Premium Gate: Shared Upstash Redis partitioned key lookup, UID verification, expiry blocking, and zero wallet/credit mutation', async () => {
  process.env.TALK3D_TTS_NO_AUTOSTART = '1';
  const { createTtsApp } = await import('../deploy/hoststack-tts-server.mjs');
  const redis = await startMockUpstashRestServer();
  const mockOrders = new Map();
  const mockPayments = new Map();
  let orderCounter = 0;
  let currentNowMs = Date.UTC(2026, 11, 18, 9, 0, 0); // 18 Dec 2026

  const sharedMockRazorpay = {
    orders: {
      async create(params) {
        orderCounter += 1;
        const id = `order_live_tts_${orderCounter}`;
        const ord = { id, ...params, status: 'created' };
        mockOrders.set(id, ord);
        return ord;
      },
    },
    payments: {
      async fetch(paymentId) {
        return { ...mockPayments.get(paymentId) };
      },
      async capture(paymentId, amount, currency) {
        const found = mockPayments.get(paymentId);
        found.status = 'captured';
        found.amount = amount;
        found.currency = currency;
        return { ...found };
      },
    },
  };

  const vercelBilling = createBillingEngine({
    env: {
      VERCEL: '1',
      UPSTASH_REDIS_REST_URL: redis.url,
      UPSTASH_REDIS_REST_TOKEN: redis.token,
      TALK3D_REDIS_PREFIX: 'talk3d:billing:v1',
      RAZORPAY_KEY_ID: TEST_KEY_ID,
      RAZORPAY_KEY_SECRET: TEST_KEY_SECRET,
      RAZORPAY_WEBHOOK_SECRET: TEST_WEBHOOK_SECRET,
    },
    razorpayClient: sharedMockRazorpay,
    now: () => currentNowMs,
    verifyIdToken: async (token) => {
      if (!token.startsWith('valid-user-')) {
        throw new Error('Invalid token');
      }
      return {
        uid: token.slice('valid-user-'.length),
        email: 'creator@talk3d.online',
        email_verified: true,
      };
    },
  });

  const vercelApp = express();
  registerBillingRoutes(vercelApp, vercelBilling, express);
  const vercelSrv = await new Promise((resolve) => {
    const s = vercelApp.listen(0, '127.0.0.1', () => resolve(s));
  });
  const vercelUrl = `http://127.0.0.1:${vercelSrv.address().port}`;

  // HostStack TTS billing + server (NO Razorpay keys, reads shared Upstash Redis)
  const redisWriteOpsDuringTts = [];
  const hoststackBilling = createBillingEngine({
    env: {
      UPSTASH_REDIS_REST_URL: redis.url,
      UPSTASH_REDIS_REST_TOKEN: redis.token,
      TALK3D_REDIS_PREFIX: 'talk3d:billing:v1',
      TALK3D_REQUIRE_REDIS: '1',
      FIREBASE_PROJECT_ID: 'gen-lang-client-0570200099',
    },
    now: () => currentNowMs,
    redisCmd: async (cmdArgs) => {
      const op = String(cmdArgs?.[0] || '').toUpperCase();
      if (op !== 'GET' && op !== 'PING') {
        redisWriteOpsDuringTts.push(op);
      }
      const res = await fetch(redis.url, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${redis.token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(cmdArgs),
      });
      const json = await res.json();
      if (!res.ok || json.error) throw new Error(json.error || 'Redis error');
      return json.result;
    },
    verifyIdToken: async (token) => {
      if (!token.startsWith('valid-user-')) {
        throw new Error('Invalid token');
      }
      return {
        uid: token.slice('valid-user-'.length),
        email: 'creator@talk3d.online',
        email_verified: true,
      };
    },
  });

  const fakeMp3Bytes = Buffer.from([0x49, 0x44, 0x33, 0x03, 0x00, 0x00, 0x00, 0x00, 0x00, 0x0f, 0xff, 0xfb]);
  const { app: ttsApp } = createTtsApp({
    billingEngine: hoststackBilling,
    env: {
      TALK3D_REDIS_PREFIX: 'talk3d:billing:v1',
      TTS_ALLOWED_ORIGINS: 'https://talk3d.online,https://www.talk3d.online',
    },
    synthesizeToFile: async ({ audioPath }) => {
      await fs.promises.writeFile(audioPath, fakeMp3Bytes);
    },
  });
  const ttsSrv = await new Promise((resolve) => {
    const s = ttsApp.listen(0, '127.0.0.1', () => resolve(s));
  });
  const ttsUrl = `http://127.0.0.1:${ttsSrv.address().port}`;

  try {
    // 1. Activate Monthly ₹299 plan on Vercel (writes partitioned key talk3d:billing:v1:sub:user:u_paid_monthly)
    const monthlyToken = 'valid-user-u_paid_monthly';
    const ordRes = await fetch(`${vercelUrl}/api/create-order`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${monthlyToken}` },
      body: JSON.stringify({ planId: 'monthly' }),
    });
    assert.equal(ordRes.status, 200);
    const ordJson = await ordRes.json();
    const payId = 'pay_live_monthly_1';
    mockPayments.set(payId, {
      id: payId,
      order_id: ordJson.orderId,
      amount: 29900,
      currency: 'INR',
      status: 'captured',
    });
    const verRes = await fetch(`${vercelUrl}/api/verify-payment`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${monthlyToken}` },
      body: JSON.stringify({
        razorpay_order_id: ordJson.orderId,
        razorpay_payment_id: payId,
        razorpay_signature: signPayment({ orderId: ordJson.orderId, paymentId: payId }),
      }),
    });
    assert.equal(verRes.status, 200);

    // Spend 60 credits (3 jobs x 20 cr) -> wallet balance becomes 940 credits
    for (let i = 1; i <= 3; i++) {
      const r = await fetch(`${vercelUrl}/api/credits/reserve`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${monthlyToken}` },
        body: JSON.stringify({ operation: 'video_generation', idempotencyKey: `tts_pre_${i}` }),
      }).then((x) => x.json());
      await fetch(`${vercelUrl}/api/credits/commit`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${monthlyToken}` },
        body: JSON.stringify({ jobId: r.job.jobId }),
      });
    }

    assert.equal(redis.store.has('talk3d:billing:v1:ledger'), false);
    const walletBeforeTts = JSON.parse(redis.store.get('talk3d:billing:v1:wallet:user:u_paid_monthly'));
    assert.equal(walletBeforeTts.availableCredits, 940);

    // 2. HostStack /api/tts/health check
    const healthRes = await fetch(`${ttsUrl}/api/tts/health`);
    assert.equal(healthRes.status, 200);
    const healthJson = await healthRes.json();
    assert.equal(healthJson.ok, true);
    assert.equal(healthJson.storageConfigured, true);

    // 3. Unauthenticated & invalid Bearer tokens rejected with 401
    const noAuthRes = await fetch(`${ttsUrl}/api/tts/voices`);
    assert.equal(noAuthRes.status, 401);
    const badAuthRes = await fetch(`${ttsUrl}/api/tts/voices`, {
      headers: { Authorization: 'Bearer bad-token' },
    });
    assert.equal(badAuthRes.status, 401);

    // 4. Active Monthly subscriber allowed on /api/tts/voices and /api/tts/synthesize (0 credits deducted!)
    const voicesRes = await fetch(`${ttsUrl}/api/tts/voices`, {
      headers: {
        Origin: 'https://talk3d.online',
        Authorization: `Bearer ${monthlyToken}`,
      },
    });
    assert.equal(voicesRes.status, 200);
    assert.equal(voicesRes.headers.get('access-control-allow-origin'), 'https://talk3d.online');
    const voicesJson = await voicesRes.json();
    assert.ok(Array.isArray(voicesJson.voices) && voicesJson.voices.length >= 20);

    const synthRes = await fetch(`${ttsUrl}/api/tts/synthesize`, {
      method: 'POST',
      headers: {
        Origin: 'https://talk3d.online',
        'Content-Type': 'application/json',
        Authorization: `Bearer ${monthlyToken}`,
      },
      body: JSON.stringify({
        text: 'नमस्कार, TALK3D में आपका स्वागत है।',
        voice: 'hi-IN-MadhurNeural',
        rate: 0,
        pitch: 0,
        volume: 0,
      }),
    });
    assert.equal(synthRes.status, 200);
    assert.equal(synthRes.headers.get('content-type'), 'audio/mpeg');
    const audioOut = Buffer.from(await synthRes.arrayBuffer());
    assert.deepEqual(audioOut, fakeMp3Bytes);

    // Confirm ZERO credits deducted and ZERO Redis writes made by HostStack TTS!
    const walletAfterTts = JSON.parse(redis.store.get('talk3d:billing:v1:wallet:user:u_paid_monthly'));
    assert.equal(walletAfterTts.availableCredits, 940);
    assert.deepEqual(redisWriteOpsDuringTts, []);

    // 5. Yearly active subscriber allowed
    const yearlyToken = 'valid-user-u_paid_yearly';
    const yOrd = await fetch(`${vercelUrl}/api/create-order`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${yearlyToken}` },
      body: JSON.stringify({ planId: 'yearly' }),
    }).then((r) => r.json());
    const yPayId = 'pay_live_yearly_1';
    mockPayments.set(yPayId, {
      id: yPayId,
      order_id: yOrd.orderId,
      amount: 299900,
      currency: 'INR',
      status: 'captured',
    });
    await fetch(`${vercelUrl}/api/verify-payment`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${yearlyToken}` },
      body: JSON.stringify({
        razorpay_order_id: yOrd.orderId,
        razorpay_payment_id: yPayId,
        razorpay_signature: signPayment({ orderId: yOrd.orderId, paymentId: yPayId }),
      }),
    });
    const yearlyVoices = await fetch(`${ttsUrl}/api/tts/voices`, {
      headers: { Authorization: `Bearer ${yearlyToken}` },
    });
    assert.equal(yearlyVoices.status, 200);

    // 6. Free user blocked with 403 PREMIUM_REQUIRED
    const freeToken = 'valid-user-u_free_only';
    await fetch(`${vercelUrl}/api/wallet`, {
      headers: { Authorization: `Bearer ${freeToken}` },
    });
    const freeVoices = await fetch(`${ttsUrl}/api/tts/voices`, {
      headers: { Authorization: `Bearer ${freeToken}` },
    });
    assert.equal(freeVoices.status, 403);
    assert.equal((await freeVoices.json()).code, 'PREMIUM_REQUIRED');

    // 7. Forged/mismatched sub.uid blocked with 403 PREMIUM_REQUIRED
    const stolenSub = JSON.parse(redis.store.get('talk3d:billing:v1:sub:user:u_paid_monthly'));
    redis.store.set(
      'talk3d:billing:v1:sub:user:u_imposter',
      JSON.stringify({ ...stolenSub, uid: 'u_paid_monthly' })
    );
    const imposterVoices = await fetch(`${ttsUrl}/api/tts/voices`, {
      headers: { Authorization: 'Bearer valid-user-u_imposter' },
    });
    assert.equal(imposterVoices.status, 403);
    assert.equal((await imposterVoices.json()).code, 'PREMIUM_REQUIRED');

    // 8. Expired subscription blocked with 403 SUBSCRIPTION_EXPIRED (and Redis sub untouched)
    const subBeforeExpiry = redis.store.get('talk3d:billing:v1:sub:user:u_paid_monthly');
    currentNowMs += 31 * 24 * 60 * 60 * 1000; // advance past 30-day Monthly expiry
    const expiredVoices = await fetch(`${ttsUrl}/api/tts/voices`, {
      headers: { Authorization: `Bearer ${monthlyToken}` },
    });
    assert.equal(expiredVoices.status, 403);
    assert.equal((await expiredVoices.json()).code, 'SUBSCRIPTION_EXPIRED');
    const expiredSynth = await fetch(`${ttsUrl}/api/tts/synthesize`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${monthlyToken}`,
      },
      body: JSON.stringify({ text: 'Hello', voice: 'hi-IN-MadhurNeural' }),
    });
    assert.equal(expiredSynth.status, 403);
    assert.equal(redis.store.get('talk3d:billing:v1:sub:user:u_paid_monthly'), subBeforeExpiry);
    assert.deepEqual(redisWriteOpsDuringTts, []);

    // 9. Missing Redis config under TALK3D_REQUIRE_REDIS returns 503 instead of empty local fallback
    const misconfiguredBilling = createBillingEngine({
      env: { TALK3D_REQUIRE_REDIS: '1', FIREBASE_PROJECT_ID: 'gen-lang-client-0570200099' },
      verifyIdToken: async () => ({ uid: 'u_paid_monthly', email: 'a@b.com', email_verified: true }),
    });
    await assert.rejects(
      () => misconfiguredBilling.verifyActiveSubscription({ headers: { authorization: 'Bearer x' } }),
      (err) => err && err.status === 503 && err.code === 'REDIS_NOT_CONFIGURED'
    );
  } finally {
    delete process.env.TALK3D_TTS_NO_AUTOSTART;
    await new Promise((r) => vercelSrv.close(r));
    await new Promise((r) => ttsSrv.close(r));
    await redis.close();
  }
});


