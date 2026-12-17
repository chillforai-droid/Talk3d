import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import Razorpay from 'razorpay';

const __billingDirname = path.dirname(fileURLToPath(import.meta.url));

export const KOLKATA_TIME_ZONE = 'Asia/Kolkata';
export const CREDIT_COST_VIDEO = 20;
export const CREDIT_COST_IMAGE_TO_3D = 20;
export const FREE_DAILY_CREDITS = 100;
export const GUEST_MONTHLY_CREDITS = 100;
export const PAID_CYCLE_CREDITS = 1000;
export const BILLING_CYCLE_DAYS = 30;
export const BILLING_CYCLE_MS = BILLING_CYCLE_DAYS * 24 * 60 * 60 * 1000;
export const GUEST_COOKIE_NAME = 'talk3d_guest';

const VALID_ID_RE = /^[a-zA-Z0-9_-]{1,128}$/;

function loadFirebaseProjectId() {
  const candidates = [
    path.resolve(process.cwd(), 'firebase-applet-config.json'),
    path.resolve(__billingDirname, 'firebase-applet-config.json'),
  ];
  for (const cfgPath of candidates) {
    try {
      if (fs.existsSync(cfgPath)) {
        const parsed = JSON.parse(fs.readFileSync(cfgPath, 'utf8'));
        if (parsed && typeof parsed.projectId === 'string' && parsed.projectId.trim()) {
          return parsed.projectId.trim();
        }
      }
    } catch {
      // Non-fatal fallback
    }
  }
  return (process.env.FIREBASE_PROJECT_ID || '').trim();
}

let cachedAuthInstance = null;
function getFirebaseAdminAuth() {
  if (cachedAuthInstance) return cachedAuthInstance;
  const projectId = loadFirebaseProjectId();
  if (!projectId) return null;
  const appName = 'talk3d-billing';
  const existing = getApps().find((a) => a.name === appName);
  const app = existing || initializeApp({ projectId }, appName);
  cachedAuthInstance = getAuth(app);
  return cachedAuthInstance;
}

/**
 * Computes YYYY-MM-DD in Asia/Kolkata calendar time reliably across any server timezone.
 */
export function getKolkataDateKey(nowMs = Date.now()) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: KOLKATA_TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date(nowMs));
  const y = parts.find((p) => p.type === 'year')?.value ?? '1970';
  const m = parts.find((p) => p.type === 'month')?.value ?? '01';
  const d = parts.find((p) => p.type === 'day')?.value ?? '01';
  return `${y}-${m}-${d}`;
}

/**
 * Computes YYYY-MM in Asia/Kolkata calendar time.
 */
export function getKolkataMonthKey(nowMs = Date.now()) {
  return getKolkataDateKey(nowMs).slice(0, 7);
}

/**
 * Returns next midnight ISO timestamp in Asia/Kolkata (+05:30).
 */
export function getNextKolkataDailyResetIso(nowMs = Date.now()) {
  const today = getKolkataDateKey(nowMs);
  const [y, m, d] = today.split('-').map(Number);
  // IST is fixed UTC+05:30 with no DST
  const todayMidnightUtcMs = Date.UTC(y, m - 1, d, 0, 0, 0) - 330 * 60 * 1000;
  return new Date(todayMidnightUtcMs + 24 * 60 * 60 * 1000).toISOString();
}

/**
 * Returns 1st of next month 00:00:00 IST (+05:30) as ISO string.
 */
export function getNextKolkataMonthlyResetIso(nowMs = Date.now()) {
  const [y, m] = getKolkataMonthKey(nowMs).split('-').map(Number);
  const nextYear = m === 12 ? y + 1 : y;
  const nextMonth = m === 12 ? 1 : m + 1;
  const nextMonthUtcMs = Date.UTC(nextYear, nextMonth - 1, 1, 0, 0, 0) - 330 * 60 * 1000;
  return new Date(nextMonthUtcMs).toISOString();
}

export function getPaidPlanCatalog() {
  return {
    monthly: {
      id: 'monthly',
      name: 'Monthly Plan',
      amountPaise: 29900,
      amountInr: 299,
      currency: 'INR',
      durationDays: 30,
      creditsAllowance: PAID_CYCLE_CREDITS,
      creditsPerCycle: PAID_CYCLE_CREDITS,
      creditResetDays: BILLING_CYCLE_DAYS,
      billingCycle: 'monthly',
      renewalType: 'manual',
    },
    yearly: {
      id: 'yearly',
      name: 'Yearly Plan',
      amountPaise: 299900,
      amountInr: 2999,
      currency: 'INR',
      durationDays: 365,
      creditsAllowance: PAID_CYCLE_CREDITS,
      creditsPerCycle: PAID_CYCLE_CREDITS,
      creditResetDays: BILLING_CYCLE_DAYS,
      billingCycle: 'yearly',
      renewalType: 'manual',
    },
  };
}

export function verifyRazorpayPaymentSignature({
  orderId,
  paymentId,
  signature,
  keySecret,
}) {
  if (!orderId || !paymentId || !signature || !keySecret) return false;
  const expected = crypto
    .createHmac('sha256', keySecret)
    .update(`${orderId}|${paymentId}`)
    .digest('hex');
  const expectedBuf = Buffer.from(expected, 'utf8');
  const actualBuf = Buffer.from(String(signature).trim(), 'utf8');
  if (expectedBuf.length !== actualBuf.length) return false;
  return crypto.timingSafeEqual(expectedBuf, actualBuf);
}

export function verifyRazorpayWebhookSignature({
  rawBody,
  signature,
  webhookSecret,
}) {
  if (!rawBody || !signature || !webhookSecret) return false;
  const payloadBuf = Buffer.isBuffer(rawBody)
    ? rawBody
    : Buffer.from(String(rawBody), 'utf8');
  const expected = crypto
    .createHmac('sha256', webhookSecret)
    .update(payloadBuf)
    .digest('hex');
  const expectedBuf = Buffer.from(expected, 'utf8');
  const actualBuf = Buffer.from(String(signature).trim(), 'utf8');
  if (expectedBuf.length !== actualBuf.length) return false;
  return crypto.timingSafeEqual(expectedBuf, actualBuf);
}

function createEmptyLedger() {
  return {
    version: 1,
    meta: {},
    wallets: {},
    guestSessions: {},
    subscriptions: {},
    paymentOrders: {},
    generationJobs: {},
    transactions: [],
    processedWebhooks: {},
  };
}

export function parseCookieHeader(cookieHeader) {
  const out = {};
  if (!cookieHeader || typeof cookieHeader !== 'string') return out;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const k = part.slice(0, idx).trim();
    const v = part.slice(idx + 1).trim();
    if (!k) continue;
    try {
      out[k] = decodeURIComponent(v);
    } catch {
      out[k] = v;
    }
  }
  return out;
}

export class BillingError extends Error {
  constructor(status, code, message, extra = {}) {
    super(message);
    this.status = status;
    this.code = code;
    this.extra = extra;
  }
}

export function createBillingEngine(options = {}) {
  const env = options.env || process.env;
  let rawRedisUrl = (
    env.UPSTASH_REDIS_REST_URL ||
    env.KV_REST_API_URL ||
    ''
  )
    .trim()
    .replace(/\/+$/, '');
  if (rawRedisUrl && !/^https?:\/\//i.test(rawRedisUrl)) {
    rawRedisUrl = `https://${rawRedisUrl}`;
  }
  const redisUrl = rawRedisUrl;
  const redisToken = (
    env.UPSTASH_REDIS_REST_TOKEN ||
    env.KV_REST_API_TOKEN ||
    ''
  ).trim();
  const customRedisCmd = typeof options.redisCmd === 'function' ? options.redisCmd : null;
  const hasRedis = Boolean(customRedisCmd || (redisUrl && redisToken));
  const isVercel = Boolean((env.VERCEL || '').trim() || (env.VERCEL_ENV || '').trim());
  const redisPrefix =
    (env.TALK3D_REDIS_PREFIX || 'talk3d:billing:v1').trim() || 'talk3d:billing:v1';
  const storageMode = hasRedis
    ? 'upstash-redis'
    : isVercel
      ? 'ephemeral-tmp'
      : 'local-file';
  const storagePersistent = hasRedis || !isVercel;

  const dataDir =
    options.dataDir ||
    (isVercel && !env.TALK3D_DATA_DIR
      ? path.join('/tmp', 'talk3d-data')
      : path.resolve(process.cwd(), env.TALK3D_DATA_DIR || 'data'));
  const ledgerPath = path.join(dataDir, 'billing-ledger.json');
  const nowFn = typeof options.now === 'function' ? options.now : () => Date.now();
  const verifyIdTokenFn =
    options.verifyIdToken ||
    (async (token) => {
      const auth = getFirebaseAdminAuth();
      if (!auth) {
        throw new BillingError(
          503,
          'AUTH_NOT_CONFIGURED',
          'Firebase authentication verifier is unavailable on this server.'
        );
      }
      return auth.verifyIdToken(token);
    });

  async function execRedis(commandArgs) {
    if (customRedisCmd) {
      return customRedisCmd(commandArgs);
    }
    let res;
    try {
      // Upstash REST API accepts raw JSON array of command parts e.g. ["GET", "key"]
      res = await fetch(redisUrl, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${redisToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(commandArgs),
      });
    } catch (err) {
      throw new BillingError(
        503,
        'REDIS_UNAVAILABLE',
        'Could not reach Upstash Redis billing storage.',
        { detail: err instanceof Error ? err.message : String(err) }
      );
    }
    let parsed = null;
    try {
      parsed = await res.json();
    } catch {
      // Non-JSON response
    }
    if (!res.ok || (parsed && parsed.error)) {
      // Fallback try object payload format if array format rejected
      if (res.status === 400 && Array.isArray(commandArgs)) {
        try {
          const altRes = await fetch(redisUrl, {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${redisToken}`,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({ command: commandArgs }),
          });
          const altParsed = await altRes.json();
          if (altRes.ok && altParsed && !altParsed.error) {
            return altParsed.result;
          }
        } catch {
          // Ignore fallback error
        }
      }
      throw new BillingError(
        503,
        'REDIS_UNAVAILABLE',
        parsed?.error || `Upstash Redis error (HTTP ${res.status}).`
      );
    }
    return parsed ? parsed.result : null;
  }

  function parseLedgerPayload(raw) {
    if (!raw) return createEmptyLedger();
    try {
      const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
      return {
        ...createEmptyLedger(),
        ...(parsed && typeof parsed === 'object' ? parsed : {}),
      };
    } catch {
      return createEmptyLedger();
    }
  }

  function pruneLedgerForSave(ledger) {
    // Keep last 2000 transactions to prevent unbounded payload/file growth
    if (Array.isArray(ledger.transactions) && ledger.transactions.length > 2000) {
      ledger.transactions = ledger.transactions.slice(-2000);
    }
  }

  function ensureLedgerLoaded() {
    if (hasRedis) {
      return createEmptyLedger();
    }
    if (!fs.existsSync(dataDir)) {
      fs.mkdirSync(dataDir, { recursive: true });
    }
    if (!fs.existsSync(ledgerPath)) {
      return createEmptyLedger();
    }
    try {
      const raw = fs.readFileSync(ledgerPath, 'utf8');
      return parseLedgerPayload(raw);
    } catch {
      return createEmptyLedger();
    }
  }

  function saveLedgerAtomically(ledger) {
    if (!fs.existsSync(dataDir)) {
      fs.mkdirSync(dataDir, { recursive: true });
    }
    pruneLedgerForSave(ledger);
    const tmpPath = `${ledgerPath}.tmp-${process.pid}-${Date.now()}-${Math.random()
      .toString(36)
      .slice(2, 8)}`;
    fs.writeFileSync(tmpPath, JSON.stringify(ledger, null, 2), 'utf8');
    fs.renameSync(tmpPath, ledgerPath);
  }

  let ledgerCache = ensureLedgerLoaded();
  let lockChain = Promise.resolve();

  // Persist a stable guest cookie signing secret when env secrets are unset
  // so guest monthly balances survive cold starts & restarts instead of breaking mid-month.
  const envRuntimeSecret =
    (env.GUEST_SESSION_SECRET || '').trim() ||
    (env.RAZORPAY_KEY_SECRET || '').trim();
  let runtimeSecret = envRuntimeSecret || '';
  if (!runtimeSecret && !hasRedis) {
    if (!ledgerCache.meta || typeof ledgerCache.meta !== 'object') {
      ledgerCache.meta = {};
    }
    if (
      typeof ledgerCache.meta.guestSigningSecret === 'string' &&
      ledgerCache.meta.guestSigningSecret.length >= 32
    ) {
      runtimeSecret = ledgerCache.meta.guestSigningSecret;
    } else {
      runtimeSecret = crypto.randomBytes(32).toString('hex');
      ledgerCache.meta.guestSigningSecret = runtimeSecret;
      try {
        saveLedgerAtomically(ledgerCache);
      } catch {
        // Non-fatal in read-only edge cases
      }
    }
  }

  async function ensureRuntimeSecret() {
    if (runtimeSecret) return runtimeSecret;
    if (!hasRedis) {
      runtimeSecret = crypto.randomBytes(32).toString('hex');
      return runtimeSecret;
    }
    const secretKey = `${redisPrefix}:guest_secret`;
    const candidate = crypto.randomBytes(32).toString('hex');
    await execRedis(['SET', secretKey, candidate, 'NX']);
    const stored = await execRedis(['GET', secretKey]);
    runtimeSecret =
      typeof stored === 'string' && stored.length >= 32 ? stored : candidate;
    return runtimeSecret;
  }

  const REDIS_LEDGER_KEY = `${redisPrefix}:ledger`;
  const REDIS_LOCK_KEY = `${redisPrefix}:lock`;
  const REDIS_RELEASE_LUA =
    "if redis.call('get', KEYS[1]) == ARGV[1] then return redis.call('del', KEYS[1]) else return 0 end";

  async function acquireRedisLock() {
    const token = crypto.randomBytes(16).toString('hex');
    for (let attempt = 0; attempt < 80; attempt += 1) {
      const res = await execRedis(['SET', REDIS_LOCK_KEY, token, 'NX', 'PX', '8000']);
      if (res === 'OK') {
        return token;
      }
      const jitter = 20 + Math.floor(Math.random() * 45);
      await new Promise((r) => setTimeout(r, jitter));
    }
    throw new BillingError(
      503,
      'BILLING_BUSY',
      'Credit wallet is busy processing another request. Please retry in a second.'
    );
  }

  async function releaseRedisLock(token) {
    try {
      await execRedis(['EVAL', REDIS_RELEASE_LUA, '1', REDIS_LOCK_KEY, token]);
    } catch {
      // Lock auto-expires after 8000ms
    }
  }

  async function loadLedgerSnapshot() {
    if (!hasRedis) return ledgerCache;
    const raw = await execRedis(['GET', REDIS_LEDGER_KEY]);
    const parsed = parseLedgerPayload(raw);
    ledgerCache = parsed;
    return parsed;
  }

  function withTransaction(fn) {
    const run = lockChain.then(async () => {
      if (!hasRedis) {
        const res = await fn(ledgerCache);
        saveLedgerAtomically(ledgerCache);
        return res;
      }
      const lockToken = await acquireRedisLock();
      try {
        const freshRaw = await execRedis(['GET', REDIS_LEDGER_KEY]);
        const freshLedger = parseLedgerPayload(freshRaw);
        const res = await fn(freshLedger);
        pruneLedgerForSave(freshLedger);
        await execRedis(['SET', REDIS_LEDGER_KEY, JSON.stringify(freshLedger)]);
        ledgerCache = freshLedger;
        return res;
      } finally {
        await releaseRedisLock(lockToken);
      }
    });
    lockChain = run.catch(() => {});
    return run;
  }

  // Sliding/fixed window IP rate limiters for guest session minting & order creation
  const ipBuckets = new Map();
  async function checkRateLimit(bucketKey, ip, maxRequests, windowMs) {
    const safeIp = String(ip || 'unknown').slice(0, 64);
    const now = nowFn();
    if (hasRedis) {
      const windowBucket = Math.floor(now / windowMs);
      const rKey = `${redisPrefix}:rl:${bucketKey}:${safeIp}:${windowBucket}`;
      try {
        const count = Number(await execRedis(['INCR', rKey])) || 1;
        if (count === 1) {
          await execRedis(['EXPIRE', rKey, String(Math.max(1, Math.ceil(windowMs / 1000)))]);
        }
        if (count > maxRequests) {
          throw new BillingError(
            429,
            'RATE_LIMITED',
            'Too many requests from this network. Please wait a moment and try again.'
          );
        }
        return;
      } catch (err) {
        if (err instanceof BillingError && err.code === 'RATE_LIMITED') {
          throw err;
        }
        // Fail open on rate limit helper if Redis transient error occurs
      }
    }

    const key = `${bucketKey}:${safeIp}`;
    const list = (ipBuckets.get(key) || []).filter((t) => now - t < windowMs);
    if (list.length >= maxRequests) {
      throw new BillingError(
        429,
        'RATE_LIMITED',
        'Too many requests from this network. Please wait a moment and try again.'
      );
    }
    list.push(now);
    ipBuckets.set(key, list);
  }

  function getRazorpayCredentials() {
    const keyId = (env.RAZORPAY_KEY_ID || '').trim();
    const keySecret = (env.RAZORPAY_KEY_SECRET || '').trim();
    const webhookSecret = (env.RAZORPAY_WEBHOOK_SECRET || '').trim();
    return {
      keyId,
      keySecret,
      webhookSecret,
      configured: Boolean(keyId && keySecret),
      webhookConfigured: Boolean(webhookSecret),
      mode: keyId.startsWith('rzp_test_')
        ? 'test'
        : keyId.startsWith('rzp_live_')
          ? 'live'
          : 'unconfigured',
    };
  }

  function getRazorpayClient() {
    if (options.razorpayClient) return options.razorpayClient;
    const creds = getRazorpayCredentials();
    if (!creds.configured) {
      throw new BillingError(
        503,
        'RAZORPAY_NOT_CONFIGURED',
        'Razorpay Test Mode keys are not configured on the server yet. Set RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET in .env.'
      );
    }
    return new Razorpay({
      key_id: creds.keyId,
      key_secret: creds.keySecret,
    });
  }

  function signGuestId(guestId) {
    const secret = runtimeSecret || envRuntimeSecret || 'talk3d-fallback-guest-secret';
    const sig = crypto
      .createHmac('sha256', secret)
      .update(`guest:${guestId}`)
      .digest('hex');
    return `${guestId}.${sig}`;
  }

  function verifySignedGuestToken(token) {
    if (!token || typeof token !== 'string') return null;
    const dot = token.indexOf('.');
    if (dot <= 0) return null;
    const guestId = token.slice(0, dot);
    const sig = token.slice(dot + 1);
    if (!VALID_ID_RE.test(guestId)) return null;
    const secret = runtimeSecret || envRuntimeSecret;
    if (!secret) return null;
    const expected = crypto
      .createHmac('sha256', secret)
      .update(`guest:${guestId}`)
      .digest('hex');
    const a = Buffer.from(expected, 'utf8');
    const b = Buffer.from(sig, 'utf8');
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
    return guestId;
  }

  function extractSignedGuestId(req) {
    const cookies = parseCookieHeader(req.headers?.cookie);
    const fromCookie = verifySignedGuestToken(cookies[GUEST_COOKIE_NAME]);
    if (fromCookie) return fromCookie;
    const fromHeader = verifySignedGuestToken(req.headers?.['x-talk3d-guest-token']);
    return fromHeader || null;
  }

  function appendTransaction(ledger, tx) {
    ledger.transactions.push({
      id: `tx_${nowFn()}_${crypto.randomBytes(4).toString('hex')}`,
      createdAtMs: nowFn(),
      ...tx,
    });
  }

  function formatWalletView(wallet, sub, nowMs) {
    const isGuest = wallet.ownerType === 'guest';
    const isPaidActive =
      !isGuest && sub && sub.status === 'active' && nowMs < sub.expiresAtMs;
    const plans = getPaidPlanCatalog();
    const activePlan = isPaidActive ? plans[sub.planId] || null : null;

    let resetDescription = '';
    let nextResetAtIso = null;
    if (isGuest) {
      resetDescription = '100 free credits/month (resets 1st of month IST)';
      nextResetAtIso = getNextKolkataMonthlyResetIso(nowMs);
    } else if (isPaidActive) {
      if (sub.planId === 'yearly') {
        const cycleEndMs = Math.min(
          sub.currentCycleEndMs || sub.startedAtMs + BILLING_CYCLE_MS,
          sub.expiresAtMs
        );
        resetDescription =
          '1,000 credits every 30 days (no rollover · capped at subscription expiry)';
        nextResetAtIso = new Date(cycleEndMs).toISOString();
      } else {
        resetDescription = '1,000 credits per 30-day cycle (no rollover)';
        nextResetAtIso = new Date(sub.expiresAtMs).toISOString();
      }
    } else {
      resetDescription = '100 free credits/day (resets daily 12:00 AM IST)';
      nextResetAtIso = getNextKolkataDailyResetIso(nowMs);
    }

    return {
      walletId: wallet.walletId,
      ownerType: wallet.ownerType,
      uid: wallet.uid || null,
      guestId: wallet.guestId || null,
      accountTier: isGuest ? 'guest' : isPaidActive ? 'paid' : 'free',
      planId: isGuest ? 'guest' : isPaidActive ? sub.planId : 'free',
      planName: isGuest
        ? 'Guest Trial'
        : isPaidActive
          ? activePlan?.name || sub.planId
          : 'Free Creator',
      availableCredits: Math.max(0, Number(wallet.availableCredits) || 0),
      reservedCredits: Math.max(0, Number(wallet.reservedCredits) || 0),
      creditsUsedInPeriod: Math.max(0, Number(wallet.creditsUsedInPeriod) || 0),
      lifetimeUsedCredits: Math.max(0, Number(wallet.lifetimeUsedCredits) || 0),
      periodType: wallet.periodType,
      periodKey: wallet.periodKey,
      resetDescription,
      nextResetAtIso,
      costs: {
        videoGeneration: CREDIT_COST_VIDEO,
        imageTo3d: CREDIT_COST_IMAGE_TO_3D,
      },
      subscription: sub
        ? {
            planId: sub.planId,
            status: sub.status,
            startedAtMs: sub.startedAtMs,
            expiresAtMs: sub.expiresAtMs,
            currentCycleIndex: sub.currentCycleIndex ?? 0,
            currentCycleEndMs: sub.currentCycleEndMs ?? sub.expiresAtMs,
            renewalCount: sub.renewalCount ?? 0,
            renewalType: 'manual',
            lastPaymentId: sub.lastPaymentId || null,
            lastOrderId: sub.lastOrderId || null,
          }
        : null,
    };
  }

  function reconcileWalletState(ledger, actor, nowMs) {
    const todayKolkata = getKolkataDateKey(nowMs);
    const monthKolkata = getKolkataMonthKey(nowMs);

    if (actor.type === 'guest') {
      let gs = ledger.guestSessions[actor.guestId];
      if (!gs) {
        gs = {
          walletId: `guest_${actor.guestId}`,
          ownerType: 'guest',
          guestId: actor.guestId,
          uid: null,
          availableCredits: GUEST_MONTHLY_CREDITS,
          reservedCredits: 0,
          creditsUsedInPeriod: 0,
          lifetimeUsedCredits: 0,
          periodType: 'monthly',
          periodKey: monthKolkata,
          migratedToUid: null,
          createdAtMs: nowMs,
          updatedAtMs: nowMs,
        };
        ledger.guestSessions[actor.guestId] = gs;
        appendTransaction(ledger, {
          actorKey: `guest:${actor.guestId}`,
          type: 'guest_grant',
          amount: GUEST_MONTHLY_CREDITS,
          balanceAfter: gs.availableCredits,
          periodKey: monthKolkata,
          reason: 'Initial monthly guest credit allowance',
        });
      } else if (gs.migratedToUid) {
        // Migrated guest sessions do not grant new guest credits after account transfer
        gs.availableCredits = 0;
      } else if (gs.periodKey !== monthKolkata) {
        gs.availableCredits = GUEST_MONTHLY_CREDITS;
        gs.creditsUsedInPeriod = 0;
        gs.periodKey = monthKolkata;
        gs.updatedAtMs = nowMs;
        appendTransaction(ledger, {
          actorKey: `guest:${actor.guestId}`,
          type: 'monthly_reset',
          amount: GUEST_MONTHLY_CREDITS,
          balanceAfter: gs.availableCredits,
          periodKey: monthKolkata,
          reason: 'Asia/Kolkata monthly guest credit reset',
        });
      }
      return { wallet: gs, sub: null };
    }

    // Authenticated Firebase user wallet
    const uid = actor.uid;
    const sub = ledger.subscriptions[uid] || null;
    let wallet = ledger.wallets[uid];

    if (!wallet) {
      wallet = {
        walletId: `user_${uid}`,
        ownerType: 'user',
        uid,
        availableCredits: FREE_DAILY_CREDITS,
        reservedCredits: 0,
        creditsUsedInPeriod: 0,
        lifetimeUsedCredits: 0,
        periodType: 'daily',
        periodKey: todayKolkata,
        migratedGuestIds: [],
        createdAtMs: nowMs,
        updatedAtMs: nowMs,
      };
      ledger.wallets[uid] = wallet;
      appendTransaction(ledger, {
        actorKey: `user:${uid}`,
        uid,
        type: 'initial_grant',
        amount: FREE_DAILY_CREDITS,
        balanceAfter: wallet.availableCredits,
        periodKey: todayKolkata,
        reason: 'Initial daily free creator credits',
      });
    }

    if (sub && sub.status === 'active' && nowMs >= sub.expiresAtMs) {
      const forfeitedUnusedCredits = Math.max(0, Number(wallet.availableCredits) || 0);
      sub.status = 'expired';
      sub.expiredAtMs = nowMs;
      sub.updatedAtMs = nowMs;
      wallet.periodType = 'daily';
      wallet.periodKey = todayKolkata;
      wallet.availableCredits = FREE_DAILY_CREDITS;
      wallet.creditsUsedInPeriod = 0;
      wallet.updatedAtMs = nowMs;
      appendTransaction(ledger, {
        actorKey: `user:${uid}`,
        uid,
        planId: sub.planId,
        type: 'subscription_expired',
        amount: FREE_DAILY_CREDITS,
        forfeitedUnusedCredits,
        balanceAfter: wallet.availableCredits,
        periodKey: todayKolkata,
        reason: `Plan ${sub.planId} expired (${forfeitedUnusedCredits} unused paid credits expired); reverted to Free daily allowance`,
      });
    }

    const isPaidActive = Boolean(sub && sub.status === 'active' && nowMs < sub.expiresAtMs);
    if (isPaidActive) {
      // Yearly plan grants 1,000 credits every 30 days while active, capped strictly at expiresAtMs,
      // with zero rollover of unused credits and strict per-cycle idempotency.
      if (sub.planId === 'yearly') {
        const anchorMs = sub.cycleAnchorMs || sub.startedAtMs;
        const anchorKey = sub.anchorOrderId || sub.lastOrderId || String(anchorMs);
        const cycleIndex = Math.max(0, Math.floor((nowMs - anchorMs) / BILLING_CYCLE_MS));
        const cycleStartMs = anchorMs + cycleIndex * BILLING_CYCLE_MS;
        const cycleEndMs = Math.min(cycleStartMs + BILLING_CYCLE_MS, sub.expiresAtMs);

        if (cycleStartMs < sub.expiresAtMs) {
          if (!Array.isArray(sub.grantedCycleKeys)) sub.grantedCycleKeys = [];
          const cycleGrantKey = `yearly:${anchorKey}:cycle:${cycleIndex}`;
          if (!sub.grantedCycleKeys.includes(cycleGrantKey)) {
            const forfeitedUnusedCredits = Math.max(0, Number(wallet.availableCredits) || 0);
            wallet.availableCredits = PAID_CYCLE_CREDITS;
            wallet.creditsUsedInPeriod = 0;
            wallet.periodType = 'subscription';
            wallet.periodKey = cycleGrantKey;
            wallet.updatedAtMs = nowMs;

            sub.currentCycleIndex = cycleIndex;
            sub.currentCycleStartMs = cycleStartMs;
            sub.currentCycleEndMs = cycleEndMs;
            sub.grantedCycleKeys.push(cycleGrantKey);
            sub.updatedAtMs = nowMs;

            appendTransaction(ledger, {
              actorKey: `user:${uid}`,
              uid,
              planId: 'yearly',
              cycleIndex,
              cycleStartMs,
              cycleEndMs,
              type: 'subscription_cycle_reset',
              amount: PAID_CYCLE_CREDITS,
              forfeitedUnusedCredits,
              balanceAfter: wallet.availableCredits,
              periodKey: cycleGrantKey,
              reason: `Yearly 30-day cycle #${cycleIndex + 1} reset to 1,000 credits (no rollover)`,
            });
          }
        }
      }
    } else {
      wallet.periodType = 'daily';
      if (wallet.periodKey !== todayKolkata) {
        wallet.availableCredits = FREE_DAILY_CREDITS;
        wallet.creditsUsedInPeriod = 0;
        wallet.periodKey = todayKolkata;
        wallet.updatedAtMs = nowMs;
        appendTransaction(ledger, {
          actorKey: `user:${uid}`,
          uid,
          type: 'daily_reset',
          amount: FREE_DAILY_CREDITS,
          balanceAfter: wallet.availableCredits,
          periodKey: todayKolkata,
          reason: 'Asia/Kolkata daily free creator credit reset',
        });
      }
    }

    return { wallet, sub };
  }

  async function resolveActor(req, { mintGuestIfMissing = false } = {}) {
    await ensureRuntimeSecret();
    const authHeader = String(req.headers?.authorization || '');
    if (authHeader.startsWith('Bearer ')) {
      const token = authHeader.slice(7).trim();
      if (!token) {
        throw new BillingError(401, 'UNAUTHORIZED', 'Invalid authentication token.');
      }
      try {
        const decoded = await verifyIdTokenFn(token);
        if (!decoded || !decoded.uid || !VALID_ID_RE.test(decoded.uid)) {
          throw new BillingError(401, 'UNAUTHORIZED', 'Invalid Firebase user token.');
        }
        return {
          type: 'user',
          uid: decoded.uid,
          email: decoded.email || '',
          emailVerified: Boolean(decoded.email_verified),
          guestIdFromCookie: extractSignedGuestId(req),
          newlyMintedGuestToken: null,
        };
      } catch (err) {
        if (err instanceof BillingError) throw err;
        console.warn(
          '[billing] Firebase ID token verification failed:',
          err && typeof err === 'object' && 'code' in err ? err.code : String(err)
        );
        throw new BillingError(401, 'UNAUTHORIZED', 'Authentication session expired. Please sign in again.');
      }
    }

    const existingGuestId = extractSignedGuestId(req);
    if (existingGuestId) {
      return {
        type: 'guest',
        guestId: existingGuestId,
        newlyMintedGuestToken: null,
      };
    }

    if (!mintGuestIfMissing) {
      throw new BillingError(
        401,
        'SESSION_REQUIRED',
        'Valid user session or guest wallet session is required.'
      );
    }

    await checkRateLimit('guest_mint', req.ip, 120, 60 * 60 * 1000);
    const newGuestId = `g_${crypto.randomBytes(12).toString('hex')}`;
    const signedToken = signGuestId(newGuestId);
    return {
      type: 'guest',
      guestId: newGuestId,
      newlyMintedGuestToken: signedToken,
    };
  }

  function applyGuestMigrationInTx(ledger, uid, guestId, nowMs) {
    if (!guestId) return { migrated: false };
    const gs = ledger.guestSessions[guestId];
    const { wallet, sub } = reconcileWalletState(ledger, { type: 'user', uid }, nowMs);
    if (!gs) return { migrated: false, wallet, sub };

    if (gs.migratedToUid) {
      return {
        migrated: false,
        alreadyMigrated: true,
        wallet,
        sub,
      };
    }

    const isPaidActive = Boolean(sub && sub.status === 'active' && nowMs < sub.expiresAtMs);
    const guestUsed = Math.max(0, Number(gs.creditsUsedInPeriod) || 0);
    let transferredFromGuest = Math.max(0, Number(gs.availableCredits) || 0);

    // Prevent free credit duplication when migrating guest credits into a user's free daily pool
    if (!isPaidActive && guestUsed > 0) {
      const mergedUsed = Math.min(FREE_DAILY_CREDITS, (wallet.creditsUsedInPeriod || 0) + guestUsed);
      const cappedBalance = Math.max(0, FREE_DAILY_CREDITS - mergedUsed);
      wallet.creditsUsedInPeriod = mergedUsed;
      wallet.availableCredits = Math.min(wallet.availableCredits, cappedBalance);
      wallet.updatedAtMs = nowMs;
    }

    gs.migratedToUid = uid;
    gs.migratedAtMs = nowMs;
    gs.availableCredits = 0;
    gs.updatedAtMs = nowMs;

    if (!Array.isArray(wallet.migratedGuestIds)) wallet.migratedGuestIds = [];
    if (!wallet.migratedGuestIds.includes(guestId)) {
      wallet.migratedGuestIds.push(guestId);
    }

    appendTransaction(ledger, {
      actorKey: `user:${uid}`,
      uid,
      guestId,
      type: 'guest_migration',
      amount: 0,
      balanceAfter: wallet.availableCredits,
      periodKey: wallet.periodKey,
      reason: `Migrated guest session (${transferredFromGuest} remaining, ${guestUsed} used) without duplicating free allowance`,
    });

    return { migrated: true, transferredFromGuest, guestUsed, wallet, sub };
  }

  function fulfillPaidOrderInTx(ledger, { orderId, paymentId, signatureVerified, source }) {
    const nowMs = nowFn();
    const order = ledger.paymentOrders[orderId];
    if (!order) {
      throw new BillingError(404, 'ORDER_NOT_FOUND', 'Payment order not found.');
    }

    // Idempotent guard: already fulfilled orders never double-credit or re-extend
    if (order.status === 'paid') {
      const { wallet, sub } = reconcileWalletState(ledger, { type: 'user', uid: order.uid }, nowMs);
      return {
        alreadyProcessed: true,
        order,
        subscription: sub,
        wallet: formatWalletView(wallet, sub, nowMs),
      };
    }

    // First reconcile current wallet/subscription state (e.g. expire elapsed plans before fulfillment)
    const { wallet } = reconcileWalletState(ledger, { type: 'user', uid: order.uid }, nowMs);
    const plans = getPaidPlanCatalog();
    const plan = plans[order.planId];
    if (!plan) {
      throw new BillingError(400, 'INVALID_PLAN', 'Order plan configuration no longer exists.');
    }

    const durationMs = plan.durationDays * 24 * 60 * 60 * 1000;
    const existingSub = ledger.subscriptions[order.uid];
    const wasActiveRenewal = Boolean(
      existingSub && existingSub.status === 'active' && existingSub.expiresAtMs > nowMs
    );
    const baseTimeMs = wasActiveRenewal ? existingSub.expiresAtMs : nowMs;
    const nextExpiresAtMs = baseTimeMs + durationMs;

    order.status = 'paid';
    order.razorpayPaymentId = paymentId;
    order.signatureVerified = Boolean(signatureVerified);
    order.verifiedVia = source;
    order.paidAtMs = nowMs;
    order.updatedAtMs = nowMs;

    const existingKeys = Array.isArray(existingSub?.grantedCycleKeys)
      ? existingSub.grantedCycleKeys
      : [];
    const grantKey =
      plan.id === 'yearly' ? `yearly:${orderId}:cycle:0` : `monthly:order:${orderId}`;

    if (existingKeys.includes(grantKey)) {
      const subSnapshot = ledger.subscriptions[order.uid];
      return {
        alreadyProcessed: true,
        order,
        subscription: subSnapshot,
        wallet: formatWalletView(wallet, subSnapshot, nowMs),
      };
    }

    const cycleEndMs = Math.min(nowMs + BILLING_CYCLE_MS, nextExpiresAtMs);
    const nextSub = {
      uid: order.uid,
      planId: plan.id,
      status: 'active',
      startedAtMs: wasActiveRenewal ? existingSub.startedAtMs : nowMs,
      cycleAnchorMs: nowMs,
      anchorOrderId: orderId,
      expiresAtMs: nextExpiresAtMs,
      currentCycleIndex: 0,
      currentCycleStartMs: nowMs,
      currentCycleEndMs: cycleEndMs,
      renewalCount: wasActiveRenewal ? (existingSub.renewalCount || 0) + 1 : 0,
      grantedCycleKeys: [...existingKeys, grantKey],
      renewalType: 'manual',
      lastOrderId: orderId,
      lastPaymentId: paymentId,
      updatedAtMs: nowMs,
    };
    ledger.subscriptions[order.uid] = nextSub;

    // Reset allowance to exactly 1,000 credits (unused credits NEVER roll over)
    const forfeitedUnusedCredits = Math.max(0, Number(wallet.availableCredits) || 0);
    wallet.availableCredits = PAID_CYCLE_CREDITS;
    wallet.periodType = 'subscription';
    wallet.periodKey = grantKey;
    wallet.creditsUsedInPeriod = 0;
    wallet.updatedAtMs = nowMs;

    appendTransaction(ledger, {
      actorKey: `user:${order.uid}`,
      uid: order.uid,
      type: wasActiveRenewal ? 'subscription_renewal' : 'subscription_credit',
      amount: PAID_CYCLE_CREDITS,
      forfeitedUnusedCredits,
      balanceAfter: wallet.availableCredits,
      orderId,
      paymentId,
      planId: plan.id,
      cycleIndex: 0,
      cycleStartMs: nowMs,
      cycleEndMs,
      expiresAtMs: nextExpiresAtMs,
      periodKey: grantKey,
      reason: wasActiveRenewal
        ? `Renewed ${plan.name} (reset to 1,000 credits; extended ${plan.durationDays} days) via ${source}`
        : `Activated ${plan.name} (${plan.durationDays} days; 1,000 initial credits) via ${source}`,
    });

    return {
      alreadyProcessed: false,
      order,
      subscription: nextSub,
      wallet: formatWalletView(wallet, nextSub, nowMs),
    };
  }

  return {
    getPublicPlanConfig() {
      const creds = getRazorpayCredentials();
      const plans = getPaidPlanCatalog(env);
      return {
        razorpayConfigured: creds.configured,
        razorpayMode: creds.mode,
        keyId: creds.configured ? creds.keyId : null,
        currency: 'INR',
        storageMode,
        storagePersistent,
        isServerless: isVercel,
        costs: {
          videoGeneration: CREDIT_COST_VIDEO,
          imageTo3d: CREDIT_COST_IMAGE_TO_3D,
        },
        freeDailyCredits: FREE_DAILY_CREDITS,
        guestMonthlyCredits: GUEST_MONTHLY_CREDITS,
        plans: [plans.monthly, plans.yearly],
      };
    },

    async getWalletState(req) {
      const actor = await resolveActor(req, { mintGuestIfMissing: true });
      const result = await withTransaction((ledger) => {
        const nowMs = nowFn();
        if (actor.type === 'user' && actor.guestIdFromCookie) {
          applyGuestMigrationInTx(ledger, actor.uid, actor.guestIdFromCookie, nowMs);
        }
        // If an unauthenticated browser still carries an already-migrated guest cookie
        // from an earlier sign-in, rotate it cleanly to a fresh guest wallet.
        let effectiveActor = actor;
        if (
          actor.type === 'guest' &&
          !actor.newlyMintedGuestToken &&
          ledger.guestSessions[actor.guestId]?.migratedToUid
        ) {
          const freshGuestId = `g_${crypto.randomBytes(12).toString('hex')}`;
          effectiveActor = {
            type: 'guest',
            guestId: freshGuestId,
            newlyMintedGuestToken: signGuestId(freshGuestId),
          };
        }
        const { wallet, sub } = reconcileWalletState(ledger, effectiveActor, nowMs);
        const recentTx = ledger.transactions
          .filter((t) =>
            effectiveActor.type === 'user'
              ? t.uid === effectiveActor.uid
              : t.actorKey === `guest:${effectiveActor.guestId}`
          )
          .slice(-20)
          .reverse();
        return {
          wallet: formatWalletView(wallet, sub, nowMs),
          transactions: recentTx,
          guestToken:
            effectiveActor.type === 'guest'
              ? effectiveActor.newlyMintedGuestToken || signGuestId(effectiveActor.guestId)
              : null,
        };
      });
      return result;
    },

    async migrateGuestWallet(req) {
      const actor = await resolveActor(req, { mintGuestIfMissing: false });
      if (actor.type !== 'user') {
        throw new BillingError(401, 'UNAUTHORIZED', 'Sign in with Google to migrate guest credits.');
      }
      const guestToken =
        req.body?.guestToken || req.headers?.['x-talk3d-guest-token'] || null;
      const guestId = actor.guestIdFromCookie || verifySignedGuestToken(guestToken);
      return withTransaction((ledger) => {
        const nowMs = nowFn();
        const res = applyGuestMigrationInTx(ledger, actor.uid, guestId, nowMs);
        const { wallet, sub } = reconcileWalletState(ledger, actor, nowMs);
        return {
          migrated: Boolean(res.migrated),
          alreadyMigrated: Boolean(res.alreadyMigrated),
          wallet: formatWalletView(wallet, sub, nowMs),
        };
      });
    },

    async reserveGenerationCredits(req, { operation, idempotencyKey, metadata }) {
      const cost =
        operation === 'image_to_3d'
          ? CREDIT_COST_IMAGE_TO_3D
          : operation === 'video_generation'
            ? CREDIT_COST_VIDEO
            : null;
      if (!cost) {
        throw new BillingError(400, 'INVALID_OPERATION', 'Unsupported billable generation operation.');
      }

      const cleanKey = typeof idempotencyKey === 'string' ? idempotencyKey.trim() : '';
      if (!cleanKey || !VALID_ID_RE.test(cleanKey)) {
        throw new BillingError(
          400,
          'INVALID_IDEMPOTENCY_KEY',
          'A valid alphanumeric idempotency key is required.'
        );
      }

      const actor = await resolveActor(req, { mintGuestIfMissing: true });
      await checkRateLimit('reserve_credits', `${actor.type}:${req.ip}`, 60, 60 * 60 * 1000);

      const actorKey = actor.type === 'user' ? `user:${actor.uid}` : `guest:${actor.guestId}`;
      const lookupKey = `${actorKey}:${cleanKey}`;

      const res = await withTransaction((ledger) => {
        const nowMs = nowFn();
        if (actor.type === 'user' && actor.guestIdFromCookie) {
          applyGuestMigrationInTx(ledger, actor.uid, actor.guestIdFromCookie, nowMs);
        }
        const { wallet, sub } = reconcileWalletState(ledger, actor, nowMs);

        const existingJobId = Object.keys(ledger.generationJobs).find(
          (id) => ledger.generationJobs[id].lookupKey === lookupKey
        );
        if (existingJobId) {
          const existingJob = ledger.generationJobs[existingJobId];
          if (existingJob.status === 'reserved') {
            return {
              idempotent: true,
              job: existingJob,
              wallet: formatWalletView(wallet, sub, nowMs),
              guestToken:
                actor.type === 'guest'
                  ? actor.newlyMintedGuestToken || signGuestId(actor.guestId)
                  : null,
            };
          }
          throw new BillingError(
            409,
            'IDEMPOTENCY_KEY_USED',
            `This generation request was already ${existingJob.status}. Start a new action to generate again.`,
            { job: existingJob, wallet: formatWalletView(wallet, sub, nowMs) }
          );
        }

        if (wallet.availableCredits < cost) {
          throw new BillingError(
            402,
            'INSUFFICIENT_CREDITS',
            `You need ${cost} credits to complete this generation (available: ${wallet.availableCredits}). Upgrade a plan or wait for your next Asia/Kolkata reset.`,
            {
              requiredCredits: cost,
              availableCredits: wallet.availableCredits,
              wallet: formatWalletView(wallet, sub, nowMs),
            }
          );
        }

        const jobId = `job_${nowMs}_${crypto.randomBytes(5).toString('hex')}`;
        wallet.availableCredits -= cost;
        wallet.reservedCredits += cost;
        wallet.creditsUsedInPeriod += cost;
        wallet.updatedAtMs = nowMs;

        const job = {
          jobId,
          lookupKey,
          idempotencyKey: cleanKey,
          actorKey,
          ownerType: actor.type,
          uid: actor.type === 'user' ? actor.uid : null,
          guestId: actor.type === 'guest' ? actor.guestId : null,
          operation,
          cost,
          status: 'reserved',
          metadata: metadata && typeof metadata === 'object' ? metadata : {},
          createdAtMs: nowMs,
          updatedAtMs: nowMs,
        };
        ledger.generationJobs[jobId] = job;

        appendTransaction(ledger, {
          actorKey,
          uid: job.uid,
          guestId: job.guestId,
          jobId,
          idempotencyKey: cleanKey,
          type: 'reserve',
          operation,
          amount: -cost,
          balanceAfter: wallet.availableCredits,
          periodKey: wallet.periodKey,
          reason: `Reserved ${cost} credits for ${operation}`,
        });

        return {
          idempotent: false,
          job,
          wallet: formatWalletView(wallet, sub, nowMs),
          guestToken:
            actor.type === 'guest'
              ? actor.newlyMintedGuestToken || signGuestId(actor.guestId)
              : null,
        };
      });
      return res;
    },

    async commitGenerationJob(req, { jobId }) {
      if (!jobId || !VALID_ID_RE.test(String(jobId))) {
        throw new BillingError(400, 'INVALID_JOB_ID', 'Valid generation jobId is required.');
      }
      const actor = await resolveActor(req, { mintGuestIfMissing: false });
      const actorKey = actor.type === 'user' ? `user:${actor.uid}` : `guest:${actor.guestId}`;

      return withTransaction((ledger) => {
        const nowMs = nowFn();
        const job = ledger.generationJobs[jobId];
        if (!job) {
          throw new BillingError(404, 'JOB_NOT_FOUND', 'Credit reservation job not found.');
        }
        if (job.actorKey !== actorKey) {
          throw new BillingError(403, 'FORBIDDEN', 'You do not own this generation job.');
        }

        const { wallet, sub } = reconcileWalletState(ledger, actor, nowMs);
        if (job.status === 'completed') {
          return {
            idempotent: true,
            job,
            wallet: formatWalletView(wallet, sub, nowMs),
          };
        }
        if (job.status !== 'reserved') {
          throw new BillingError(
            409,
            'INVALID_JOB_STATE',
            `Cannot finalize job because its status is ${job.status}.`
          );
        }

        job.status = 'completed';
        job.completedAtMs = nowMs;
        job.updatedAtMs = nowMs;
        wallet.reservedCredits = Math.max(0, (wallet.reservedCredits || 0) - job.cost);
        wallet.lifetimeUsedCredits = (wallet.lifetimeUsedCredits || 0) + job.cost;
        wallet.updatedAtMs = nowMs;

        appendTransaction(ledger, {
          actorKey,
          uid: job.uid,
          guestId: job.guestId,
          jobId,
          type: 'commit',
          operation: job.operation,
          amount: 0,
          spentCredits: job.cost,
          balanceAfter: wallet.availableCredits,
          periodKey: wallet.periodKey,
          reason: `Finalized ${job.cost} credits for successful ${job.operation}`,
        });

        return {
          idempotent: false,
          job,
          wallet: formatWalletView(wallet, sub, nowMs),
        };
      });
    },

    async releaseGenerationJob(req, { jobId, reason = 'failed' }) {
      if (!jobId || !VALID_ID_RE.test(String(jobId))) {
        throw new BillingError(400, 'INVALID_JOB_ID', 'Valid generation jobId is required.');
      }
      const actor = await resolveActor(req, { mintGuestIfMissing: false });
      const actorKey = actor.type === 'user' ? `user:${actor.uid}` : `guest:${actor.guestId}`;

      return withTransaction((ledger) => {
        const nowMs = nowFn();
        const job = ledger.generationJobs[jobId];
        if (!job) {
          throw new BillingError(404, 'JOB_NOT_FOUND', 'Credit reservation job not found.');
        }
        if (job.actorKey !== actorKey) {
          throw new BillingError(403, 'FORBIDDEN', 'You do not own this generation job.');
        }

        const { wallet, sub } = reconcileWalletState(ledger, actor, nowMs);
        if (job.status === 'released') {
          return {
            idempotent: true,
            job,
            wallet: formatWalletView(wallet, sub, nowMs),
          };
        }
        if (job.status === 'completed') {
          throw new BillingError(
            409,
            'JOB_ALREADY_COMPLETED',
            'Completed generation jobs cannot be refunded automatically.'
          );
        }

        job.status = 'released';
        job.releaseReason = String(reason || 'failed').slice(0, 64);
        job.releasedAtMs = nowMs;
        job.updatedAtMs = nowMs;

        wallet.reservedCredits = Math.max(0, (wallet.reservedCredits || 0) - job.cost);
        wallet.availableCredits += job.cost;
        wallet.creditsUsedInPeriod = Math.max(0, (wallet.creditsUsedInPeriod || 0) - job.cost);
        wallet.updatedAtMs = nowMs;

        appendTransaction(ledger, {
          actorKey,
          uid: job.uid,
          guestId: job.guestId,
          jobId,
          type: 'refund',
          operation: job.operation,
          amount: job.cost,
          balanceAfter: wallet.availableCredits,
          periodKey: wallet.periodKey,
          reason: `Refunded ${job.cost} credits (${job.releaseReason})`,
        });

        return {
          idempotent: false,
          job,
          wallet: formatWalletView(wallet, sub, nowMs),
        };
      });
    },

    async createOrder(req, { planId }) {
      if (isVercel && !hasRedis) {
        throw new BillingError(
          503,
          'STORAGE_NOT_CONFIGURED',
          'Upstash Redis is not connected on Vercel yet. Add UPSTASH_REDIS_REST_URL and UPSTASH_REDIS_REST_TOKEN in Vercel Environment Variables before accepting payments.'
        );
      }

      const actor = await resolveActor(req, { mintGuestIfMissing: false });
      if (actor.type !== 'user') {
        throw new BillingError(
          401,
          'AUTH_REQUIRED',
          'Please sign in with Google before purchasing a Creator Pro plan.'
        );
      }
      await checkRateLimit('create_order', `${actor.uid}:${req.ip}`, 15, 60 * 60 * 1000);

      const plans = getPaidPlanCatalog(env);
      const plan = plans[planId];
      if (!plan) {
        throw new BillingError(
          400,
          'INVALID_PLAN',
          'Invalid plan selected. Allowed plans are "monthly" (₹299) or "yearly" (₹2,999).'
        );
      }

      const creds = getRazorpayCredentials();
      const rzp = getRazorpayClient();
      const nowMs = nowFn();
      const receipt = `t3d_${actor.uid.slice(0, 8)}_${nowMs}`;

      const rzpOrder = await rzp.orders.create({
        amount: plan.amountPaise,
        currency: 'INR',
        receipt,
        notes: {
          uid: actor.uid,
          planId: plan.id,
          product: 'TALK3D',
        },
      });

      if (!rzpOrder || !rzpOrder.id) {
        throw new BillingError(
          502,
          'RAZORPAY_ORDER_FAILED',
          'Razorpay did not return a valid order ID.'
        );
      }

      const orderRecord = await withTransaction((ledger) => {
        reconcileWalletState(ledger, actor, nowMs);
        const record = {
          orderId: rzpOrder.id,
          uid: actor.uid,
          email: actor.email || '',
          planId: plan.id,
          amountPaise: plan.amountPaise,
          currency: 'INR',
          receipt,
          status: 'created',
          mode: creds.mode,
          createdAtMs: nowMs,
          updatedAtMs: nowMs,
        };
        ledger.paymentOrders[rzpOrder.id] = record;
        return record;
      });

      return {
        orderId: orderRecord.orderId,
        amount: orderRecord.amountPaise,
        currency: orderRecord.currency,
        receipt: orderRecord.receipt,
        keyId: creds.keyId,
        mode: creds.mode,
        plan,
      };
    },

    async verifyPayment(req, { razorpay_order_id, razorpay_payment_id, razorpay_signature }) {
      const actor = await resolveActor(req, { mintGuestIfMissing: false });
      if (actor.type !== 'user') {
        throw new BillingError(401, 'AUTH_REQUIRED', 'Authentication required to verify payment.');
      }

      const orderId = String(razorpay_order_id || '').trim();
      const paymentId = String(razorpay_payment_id || '').trim();
      const signature = String(razorpay_signature || '').trim();
      if (!orderId || !paymentId || !signature) {
        throw new BillingError(
          400,
          'MISSING_PAYMENT_FIELDS',
          'Missing razorpay_order_id, razorpay_payment_id, or razorpay_signature.'
        );
      }

      const creds = getRazorpayCredentials();
      if (!creds.configured) {
        throw new BillingError(503, 'RAZORPAY_NOT_CONFIGURED', 'Razorpay secret is not configured.');
      }

      const snapshot = await loadLedgerSnapshot();
      const existingOrder = snapshot.paymentOrders[orderId];
      if (!existingOrder) {
        throw new BillingError(404, 'ORDER_NOT_FOUND', 'Payment order does not exist.');
      }
      if (existingOrder.uid !== actor.uid) {
        throw new BillingError(403, 'FORBIDDEN', 'Order does not belong to the signed-in user.');
      }

      const sigOk = verifyRazorpayPaymentSignature({
        orderId,
        paymentId,
        signature,
        keySecret: creds.keySecret,
      });

      if (!sigOk) {
        await withTransaction((ledger) => {
          const ord = ledger.paymentOrders[orderId];
          if (ord && ord.status !== 'paid') {
            ord.status = 'failed';
            ord.failureReason = 'Invalid Razorpay signature';
            ord.updatedAtMs = nowFn();
          }
        });
        throw new BillingError(
          400,
          'INVALID_SIGNATURE',
          'Payment signature verification failed. Your account was not upgraded.'
        );
      }

      // Confirm real payment state directly with Razorpay API
      const rzp = getRazorpayClient();
      let paymentEntity;
      try {
        paymentEntity = await rzp.payments.fetch(paymentId);
      } catch {
        throw new BillingError(
          502,
          'RAZORPAY_FETCH_FAILED',
          'Could not verify payment details with Razorpay gateway.'
        );
      }

      if (
        !paymentEntity ||
        paymentEntity.order_id !== orderId ||
        Number(paymentEntity.amount) !== existingOrder.amountPaise ||
        String(paymentEntity.currency || 'INR').toUpperCase() !== 'INR'
      ) {
        throw new BillingError(
          400,
          'PAYMENT_MISMATCH',
          'Payment amount or order mismatch detected during Razorpay verification.'
        );
      }

      if (paymentEntity.status === 'authorized') {
        try {
          paymentEntity = await rzp.payments.capture(
            paymentId,
            existingOrder.amountPaise,
            'INR'
          );
        } catch {
          throw new BillingError(
            502,
            'RAZORPAY_CAPTURE_FAILED',
            'Payment was authorized but capture failed. Check Razorpay dashboard.'
          );
        }
      }

      if (paymentEntity.status !== 'captured') {
        await withTransaction((ledger) => {
          const ord = ledger.paymentOrders[orderId];
          if (ord && ord.status !== 'paid') {
            ord.status = paymentEntity.status === 'failed' ? 'failed' : 'pending';
            ord.razorpayPaymentId = paymentId;
            ord.updatedAtMs = nowFn();
          }
        });
        throw new BillingError(
          400,
          'PAYMENT_NOT_CAPTURED',
          `Payment is currently "${paymentEntity.status}" and has not been captured yet.`
        );
      }

      const result = await withTransaction((ledger) =>
        fulfillPaidOrderInTx(ledger, {
          orderId,
          paymentId,
          signatureVerified: true,
          source: 'verify-payment',
        })
      );

      return {
        verified: true,
        alreadyProcessed: result.alreadyProcessed,
        subscription: result.subscription,
        wallet: result.wallet,
      };
    },

    async handleWebhook({ rawBody, signature, eventId }) {
      const creds = getRazorpayCredentials();
      if (!creds.webhookConfigured) {
        throw new BillingError(
          503,
          'WEBHOOK_SECRET_MISSING',
          'RAZORPAY_WEBHOOK_SECRET is not configured on this server.'
        );
      }

      const sigOk = verifyRazorpayWebhookSignature({
        rawBody,
        signature,
        webhookSecret: creds.webhookSecret,
      });
      if (!sigOk) {
        throw new BillingError(
          400,
          'INVALID_WEBHOOK_SIGNATURE',
          'Invalid Razorpay webhook signature.'
        );
      }

      let payload;
      try {
        payload = JSON.parse(Buffer.isBuffer(rawBody) ? rawBody.toString('utf8') : String(rawBody));
      } catch {
        throw new BillingError(400, 'INVALID_WEBHOOK_JSON', 'Malformed webhook JSON.');
      }

      const event = String(payload?.event || '');
      const paymentObj = payload?.payload?.payment?.entity || null;
      const orderObj = payload?.payload?.order?.entity || null;
      const refundObj = payload?.payload?.refund?.entity || null;

      const orderId = String(
        paymentObj?.order_id || orderObj?.id || ''
      ).trim();
      const paymentId = String(
        paymentObj?.id || refundObj?.payment_id || ''
      ).trim();

      const dedupKey = eventId
        ? `evt:${String(eventId).trim()}`
        : `comp:${event}:${paymentId || 'none'}:${orderId || 'none'}`;

      return withTransaction((ledger) => {
        const nowMs = nowFn();
        if (ledger.processedWebhooks[dedupKey]) {
          return { ok: true, duplicate: true, event };
        }

        let outcome = { ok: true, duplicate: false, event };

        if ((event === 'payment.captured' || event === 'order.paid') && orderId) {
          const order = ledger.paymentOrders[orderId];
          if (order) {
            const paidAmount = Number(
              paymentObj?.amount ?? orderObj?.amount_paid ?? order.amountPaise
            );
            const paidCurrency = String(
              paymentObj?.currency ?? orderObj?.currency ?? 'INR'
            ).toUpperCase();
            if (paidAmount !== order.amountPaise || paidCurrency !== 'INR') {
              outcome = { ok: false, ignored: true, reason: 'Amount/currency mismatch', event };
            } else {
              const fulfilled = fulfillPaidOrderInTx(ledger, {
                orderId,
                paymentId: paymentId || order.razorpayPaymentId || `wh_${nowMs}`,
                signatureVerified: true,
                source: `webhook:${event}`,
              });
              outcome.alreadyProcessed = fulfilled.alreadyProcessed;
              outcome.activated = !fulfilled.alreadyProcessed;
            }
          } else {
            outcome.ignored = true;
            outcome.reason = 'Unknown orderId';
          }
        } else if (event === 'payment.failed' && orderId) {
          const order = ledger.paymentOrders[orderId];
          if (order && order.status !== 'paid') {
            order.status = 'failed';
            order.razorpayPaymentId = paymentId || order.razorpayPaymentId;
            order.failureReason = String(
              paymentObj?.error_description || paymentObj?.error_reason || 'Payment failed'
            ).slice(0, 200);
            order.updatedAtMs = nowMs;
            outcome.markedFailed = true;
          }
        } else if (event === 'refund.processed' && paymentId) {
          const order = Object.values(ledger.paymentOrders).find(
            (o) => o.razorpayPaymentId === paymentId || (orderId && o.orderId === orderId)
          );
          if (order) {
            order.status = 'refunded';
            order.updatedAtMs = nowMs;
            const sub = ledger.subscriptions[order.uid];
            if (sub && sub.lastOrderId === order.orderId && sub.status !== 'cancelled') {
              const wallet = ledger.wallets[order.uid];
              const forfeitedPaidCredits = wallet
                ? Math.max(0, Number(wallet.availableCredits) || 0)
                : 0;
              sub.status = 'cancelled';
              sub.cancelledAtMs = nowMs;
              sub.updatedAtMs = nowMs;
              if (wallet) {
                const todayKolkata = getKolkataDateKey(nowMs);
                wallet.periodType = 'daily';
                wallet.periodKey = todayKolkata;
                wallet.availableCredits = FREE_DAILY_CREDITS;
                wallet.creditsUsedInPeriod = 0;
                wallet.updatedAtMs = nowMs;
                appendTransaction(ledger, {
                  actorKey: `user:${order.uid}`,
                  uid: order.uid,
                  orderId: order.orderId,
                  paymentId,
                  planId: sub.planId,
                  type: 'subscription_cancelled',
                  amount: FREE_DAILY_CREDITS,
                  forfeitedPaidCredits,
                  balanceAfter: wallet.availableCredits,
                  periodKey: todayKolkata,
                  reason: `Subscription cancelled/refunded (${forfeitedPaidCredits} paid credits forfeited); reverted to Free daily allowance`,
                });
              }
            }
            outcome.refundedOrderId = order.orderId;
          }
        }

        ledger.processedWebhooks[dedupKey] = {
          event,
          processedAtMs: nowMs,
        };

        return outcome;
      });
    },

    async getSubscriptionStatus(req) {
      const actor = await resolveActor(req, { mintGuestIfMissing: false });
      if (actor.type !== 'user') {
        return { subscription: null, orders: [] };
      }
      return withTransaction((ledger) => {
        const nowMs = nowFn();
        const { wallet, sub } = reconcileWalletState(ledger, actor, nowMs);
        const orders = Object.values(ledger.paymentOrders)
          .filter((o) => o.uid === actor.uid)
          .sort((a, b) => b.createdAtMs - a.createdAtMs)
          .slice(0, 15);
        return {
          wallet: formatWalletView(wallet, sub, nowMs),
          subscription: sub,
          orders,
        };
      });
    },
  };
}

function setGuestSessionCookie(req, res, guestToken) {
  if (!guestToken) return;
  const proto = String(req.headers?.['x-forwarded-proto'] || '').toLowerCase();
  const isHttps = Boolean(req.secure || proto.includes('https'));
  const attrs = isHttps
    ? `${GUEST_COOKIE_NAME}=${encodeURIComponent(guestToken)}; Path=/; Max-Age=31536000; HttpOnly; SameSite=None; Secure; Partitioned`
    : `${GUEST_COOKIE_NAME}=${encodeURIComponent(guestToken)}; Path=/; Max-Age=31536000; HttpOnly; SameSite=Lax`;
  res.setHeader('Set-Cookie', attrs);
}

function clearGuestSessionCookie(req, res) {
  const proto = String(req.headers?.['x-forwarded-proto'] || '').toLowerCase();
  const isHttps = Boolean(req.secure || proto.includes('https'));
  const attrs = isHttps
    ? `${GUEST_COOKIE_NAME}=; Path=/; Max-Age=0; HttpOnly; SameSite=None; Secure; Partitioned`
    : `${GUEST_COOKIE_NAME}=; Path=/; Max-Age=0; HttpOnly; SameSite=Lax`;
  res.setHeader('Set-Cookie', attrs);
}

function setNoStoreHeaders(res) {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
  res.setHeader('Pragma', 'no-cache');
}

function sendBillingError(res, err, fallbackMsg) {
  if (err instanceof BillingError) {
    res.status(err.status).json({
      error: err.message,
      code: err.code,
      ...err.extra,
    });
    return;
  }
  console.error('[billing] Unexpected error:', err instanceof Error ? err.message : String(err));
  res.status(500).json({ error: fallbackMsg || 'Billing request failed.' });
}

export function registerBillingRoutes(app, billing, expressLib) {
  const jsonSmall = expressLib.json({ limit: '256kb' });
  const rawWebhook = expressLib.raw({ type: 'application/json', limit: '1mb' });

  // Raw-body Razorpay webhook route MUST be registered before global express.json()
  app.post('/api/razorpay/webhook', rawWebhook, async (req, res) => {
    try {
      const signature = String(req.headers['x-razorpay-signature'] || '');
      const eventId = String(req.headers['x-razorpay-event-id'] || '');
      const rawBody = Buffer.isBuffer(req.body)
        ? req.body
        : Buffer.isBuffer(req.rawBody)
          ? req.rawBody
          : Buffer.from(typeof req.body === 'string' ? req.body : JSON.stringify(req.body || {}), 'utf8');
      const result = await billing.handleWebhook({ rawBody, signature, eventId });
      res.status(200).json(result);
    } catch (err) {
      sendBillingError(res, err, 'Webhook verification failed.');
    }
  });

  app.get('/api/plans', (_req, res) => {
    setNoStoreHeaders(res);
    res.json(billing.getPublicPlanConfig());
  });

  app.get('/api/wallet', async (req, res) => {
    setNoStoreHeaders(res);
    try {
      const data = await billing.getWalletState(req);
      if (data.guestToken) {
        setGuestSessionCookie(req, res, data.guestToken);
      }
      res.json(data);
    } catch (err) {
      sendBillingError(res, err, 'Could not load credit wallet.');
    }
  });

  app.post('/api/wallet/clear-guest-cookie', (req, res) => {
    setNoStoreHeaders(res);
    clearGuestSessionCookie(req, res);
    res.json({ cleared: true });
  });

  app.post('/api/wallet/migrate-guest', jsonSmall, async (req, res) => {
    setNoStoreHeaders(res);
    try {
      const data = await billing.migrateGuestWallet(req);
      res.json(data);
    } catch (err) {
      sendBillingError(res, err, 'Could not migrate guest credits.');
    }
  });

  app.post('/api/credits/reserve', jsonSmall, async (req, res) => {
    setNoStoreHeaders(res);
    try {
      const body = req.body && typeof req.body === 'object' ? req.body : {};
      const data = await billing.reserveGenerationCredits(req, {
        operation: body.operation,
        idempotencyKey: body.idempotencyKey,
        metadata: body.metadata,
      });
      if (data.guestToken) {
        setGuestSessionCookie(req, res, data.guestToken);
      }
      res.json(data);
    } catch (err) {
      sendBillingError(res, err, 'Could not reserve generation credits.');
    }
  });

  app.post('/api/credits/commit', jsonSmall, async (req, res) => {
    try {
      const body = req.body && typeof req.body === 'object' ? req.body : {};
      const data = await billing.commitGenerationJob(req, {
        jobId: body.jobId,
      });
      res.json(data);
    } catch (err) {
      sendBillingError(res, err, 'Could not finalize credit deduction.');
    }
  });

  app.post('/api/credits/release', jsonSmall, async (req, res) => {
    try {
      const body = req.body && typeof req.body === 'object' ? req.body : {};
      const data = await billing.releaseGenerationJob(req, {
        jobId: body.jobId,
        reason: body.reason,
      });
      res.json(data);
    } catch (err) {
      sendBillingError(res, err, 'Could not release reserved credits.');
    }
  });

  app.post('/api/create-order', jsonSmall, async (req, res) => {
    try {
      const body = req.body && typeof req.body === 'object' ? req.body : {};
      const data = await billing.createOrder(req, {
        planId: body.planId,
      });
      res.json(data);
    } catch (err) {
      sendBillingError(res, err, 'Could not create Razorpay order.');
    }
  });

  app.post('/api/verify-payment', jsonSmall, async (req, res) => {
    try {
      const body = req.body && typeof req.body === 'object' ? req.body : {};
      const data = await billing.verifyPayment(req, {
        razorpay_order_id: body.razorpay_order_id,
        razorpay_payment_id: body.razorpay_payment_id,
        razorpay_signature: body.razorpay_signature,
      });
      res.json(data);
    } catch (err) {
      sendBillingError(res, err, 'Could not verify Razorpay payment.');
    }
  });

  app.get('/api/subscription', async (req, res) => {
    setNoStoreHeaders(res);
    try {
      const data = await billing.getSubscriptionStatus(req);
      res.json(data);
    } catch (err) {
      sendBillingError(res, err, 'Could not load subscription status.');
    }
  });
}

