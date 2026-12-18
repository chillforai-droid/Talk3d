import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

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
const GUEST_TTL_SEC = 90 * 24 * 60 * 60;
const WEBHOOK_DEDUP_TTL_SEC = 90 * 24 * 60 * 60;
const JOB_TTL_SEC = 90 * 24 * 60 * 60;
const MAX_REDIS_TX_PER_ACTOR = 200;
const MAX_REDIS_ORDERS_PER_USER = 50;
const GOOGLE_CERTS_URL =
  'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com';

function loadFirebaseProjectId(env = process.env) {
  const explicitEnvId = (env?.FIREBASE_PROJECT_ID || '').trim();
  if (explicitEnvId) {
    return explicitEnvId;
  }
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

const cachedAuthInstances = new Map();
let firebaseAdminUnavailable = false;

async function getFirebaseAdminAuth(projectId) {
  if (firebaseAdminUnavailable) return null;
  if (!projectId) return null;
  if (cachedAuthInstances.has(projectId)) {
    return cachedAuthInstances.get(projectId);
  }
  try {
    const [{ getApps, initializeApp }, { getAuth }] = await Promise.all([
      import('firebase-admin/app'),
      import('firebase-admin/auth'),
    ]);
    const appName = `talk3d-billing-${projectId}`;
    const existing = getApps().find((a) => a.name === appName);
    const app = existing || initializeApp({ projectId }, appName);
    const authInstance = getAuth(app);
    cachedAuthInstances.set(projectId, authInstance);
    return authInstance;
  } catch (err) {
    firebaseAdminUnavailable = true;
    console.warn(
      '[billing] firebase-admin dynamic load skipped, using native Google X.509 RSA verifier:',
      err instanceof Error ? err.message : String(err)
    );
    return null;
  }
}

let cachedGoogleCerts = { certs: null, expiresAtMs: 0 };

function decodeBase64Url(segment) {
  const normalized = String(segment || '').replace(/-/g, '+').replace(/_/g, '/');
  const pad = normalized.length % 4 === 0 ? '' : '='.repeat(4 - (normalized.length % 4));
  return Buffer.from(`${normalized}${pad}`, 'base64');
}

async function fetchGooglePublicCerts(forceRefresh = false) {
  const now = Date.now();
  if (!forceRefresh && cachedGoogleCerts.certs && now < cachedGoogleCerts.expiresAtMs) {
    return cachedGoogleCerts.certs;
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 4500);
  try {
    const res = await fetch(GOOGLE_CERTS_URL, { signal: controller.signal });
    if (!res.ok) {
      throw new Error(`Google certs HTTP ${res.status}`);
    }
    const certs = await res.json();
    const cc = String(res.headers.get('cache-control') || '');
    const match = /max-age=(\d+)/i.exec(cc);
    const maxAgeSec = match ? Math.max(60, Number(match[1])) : 3600;
    cachedGoogleCerts = {
      certs,
      expiresAtMs: now + maxAgeSec * 1000,
    };
    return certs;
  } finally {
    clearTimeout(timer);
  }
}

async function verifyFirebaseIdTokenWithCrypto(token, projectId) {
  const parts = String(token || '').split('.');
  if (parts.length !== 3) {
    throw new Error('Malformed JWT.');
  }
  const [headerB64, payloadB64, sigB64] = parts;
  const header = JSON.parse(decodeBase64Url(headerB64).toString('utf8'));
  const payload = JSON.parse(decodeBase64Url(payloadB64).toString('utf8'));

  if (!header || header.alg !== 'RS256' || typeof header.kid !== 'string' || !header.kid) {
    throw new Error('Unsupported JWT algorithm or missing kid.');
  }

  let certs = await fetchGooglePublicCerts(false);
  let certPem = certs?.[header.kid];
  if (!certPem) {
    certs = await fetchGooglePublicCerts(true);
    certPem = certs?.[header.kid];
  }
  if (!certPem || typeof certPem !== 'string') {
    throw new Error('Unknown Firebase signing key.');
  }

  const signingInput = Buffer.from(`${headerB64}.${payloadB64}`, 'utf8');
  const signature = decodeBase64Url(sigB64);
  const sigValid = crypto.verify('RSA-SHA256', signingInput, certPem, signature);
  if (!sigValid) {
    throw new Error('Invalid Firebase ID token signature.');
  }

  const nowSec = Math.floor(Date.now() / 1000);
  if (payload.aud !== projectId) {
    throw new Error('Token audience mismatch.');
  }
  if (payload.iss !== `https://securetoken.google.com/${projectId}`) {
    throw new Error('Token issuer mismatch.');
  }
  if (typeof payload.exp !== 'number' || payload.exp <= nowSec) {
    throw new Error('Firebase ID token expired.');
  }
  if (typeof payload.iat !== 'number' || payload.iat > nowSec + 300) {
    throw new Error('Firebase ID token issued in the future.');
  }
  if (typeof payload.auth_time === 'number' && payload.auth_time > nowSec + 300) {
    throw new Error('Firebase auth_time is in the future.');
  }
  const uid = String(payload.sub || payload.user_id || '').trim();
  if (!uid || uid.length > 128) {
    throw new Error('Missing Firebase user subject.');
  }

  return {
    uid,
    email: typeof payload.email === 'string' ? payload.email : '',
    email_verified: Boolean(payload.email_verified),
  };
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

function safeJsonParse(raw, fallback = null) {
  if (raw === null || raw === undefined || raw === '') return fallback;
  if (typeof raw === 'object') return raw;
  try {
    return JSON.parse(String(raw));
  } catch {
    return fallback;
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
  const requireRedisFlag = String(env.TALK3D_REQUIRE_REDIS || '').trim() === '1';
  const requirePersistentRedis = (isVercel || requireRedisFlag) && !hasRedis;
  const redisPrefix =
    (env.TALK3D_REDIS_PREFIX || 'talk3d:billing:v1').trim() || 'talk3d:billing:v1';
  const storageMode = hasRedis
    ? 'upstash-redis'
    : isVercel || requireRedisFlag
      ? 'unconfigured'
      : 'local-file';
  const storagePersistent = hasRedis || (!isVercel && !requireRedisFlag);
  const storageErrorReason = requirePersistentRedis
    ? 'UPSTASH_REDIS_REST_URL and UPSTASH_REDIS_REST_TOKEN are not configured on this server.'
    : null;

  const dataDir =
    options.dataDir ||
    (!isVercel && !requireRedisFlag
      ? path.resolve(process.cwd(), env.TALK3D_DATA_DIR || 'data')
      : null);
  const ledgerPath = dataDir ? path.join(dataDir, 'billing-ledger.json') : null;
  const nowFn = typeof options.now === 'function' ? options.now : () => Date.now();
  const verifyIdTokenFn =
    options.verifyIdToken ||
    (async (token) => {
      const projectId = loadFirebaseProjectId(env);
      if (!projectId) {
        throw new BillingError(
          503,
          'AUTH_NOT_CONFIGURED',
          'Firebase authentication project ID is not configured on this server.'
        );
      }
      const auth = await getFirebaseAdminAuth(projectId);
      if (auth) {
        return auth.verifyIdToken(token);
      }
      return verifyFirebaseIdTokenWithCrypto(token, projectId);
    });

  function assertStorageReady() {
    if (requirePersistentRedis) {
      throw new BillingError(
        503,
        'REDIS_NOT_CONFIGURED',
        'Persistent billing storage (Upstash Redis) is not configured in Vercel Environment Variables. Add UPSTASH_REDIS_REST_URL and UPSTASH_REDIS_REST_TOKEN and redeploy.'
      );
    }
  }

  async function execRedis(commandArgs) {
    if (customRedisCmd) {
      return customRedisCmd(commandArgs);
    }
    if (!redisUrl || !redisToken) {
      throw new BillingError(
        503,
        'REDIS_NOT_CONFIGURED',
        'Upstash Redis credentials are missing.'
      );
    }
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 4500);
    let res;
    try {
      res = await fetch(redisUrl, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${redisToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(commandArgs),
        signal: controller.signal,
      });
    } catch (err) {
      const isTimeout = err instanceof Error && err.name === 'AbortError';
      throw new BillingError(
        503,
        'REDIS_UNAVAILABLE',
        isTimeout
          ? 'Upstash Redis request timed out.'
          : 'Could not reach Upstash Redis billing storage.'
      );
    } finally {
      clearTimeout(timeout);
    }

    let parsed = null;
    try {
      parsed = await res.json();
    } catch {
      // Non-JSON response
    }

    if (!res.ok || (parsed && parsed.error)) {
      if (res.status === 400 && Array.isArray(commandArgs)) {
        const altController = new AbortController();
        const altTimeout = setTimeout(() => altController.abort(), 4500);
        try {
          const altRes = await fetch(redisUrl, {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${redisToken}`,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({ command: commandArgs }),
            signal: altController.signal,
          });
          const altParsed = await altRes.json();
          if (altRes.ok && altParsed && !altParsed.error) {
            return altParsed.result;
          }
        } catch {
          // Ignore fallback error
        } finally {
          clearTimeout(altTimeout);
        }
      }
      throw new BillingError(
        503,
        'REDIS_UNAVAILABLE',
        parsed?.error
          ? 'Upstash Redis storage rejected the command.'
          : `Upstash Redis error (HTTP ${res.status}).`
      );
    }
    return parsed ? parsed.result : null;
  }

  // Partitioned Upstash Redis keys (no monolithic single-key ledger)
  const keys = {
    guestSecret: () => `${redisPrefix}:guest_secret`,
    userWallet: (uid) => `${redisPrefix}:wallet:user:${uid}`,
    guestWallet: (guestId) => `${redisPrefix}:guest:${guestId}`,
    userSub: (uid) => `${redisPrefix}:sub:user:${uid}`,
    order: (orderId) => `${redisPrefix}:order:${orderId}`,
    userOrders: (uid) => `${redisPrefix}:orders:user:${uid}`,
    paymentOrderIndex: (paymentId) => `${redisPrefix}:pay_order:${paymentId}`,
    job: (jobId) => `${redisPrefix}:job:${jobId}`,
    idemp: (actorKey, cleanKey) => `${redisPrefix}:idemp:${actorKey}:${cleanKey}`,
    actorTx: (actorKey) => `${redisPrefix}:tx:actor:${actorKey}`,
    webhook: (dedupKey) => `${redisPrefix}:webhook:${dedupKey}`,
    lock: (scope) => `${redisPrefix}:lock:${scope}`,
  };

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
    if (Array.isArray(ledger.transactions) && ledger.transactions.length > 2000) {
      ledger.transactions = ledger.transactions.slice(-2000);
    }
  }

  function ensureLocalLedgerLoaded() {
    if (hasRedis || requirePersistentRedis || !dataDir || !ledgerPath) {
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

  function saveLocalLedgerAtomically(ledger) {
    if (!dataDir || !ledgerPath) return;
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

  let localLedgerCache = ensureLocalLedgerLoaded();
  let localLockChain = Promise.resolve();

  const envRuntimeSecret =
    (env.GUEST_SESSION_SECRET || '').trim() ||
    (env.RAZORPAY_KEY_SECRET || '').trim();
  let runtimeSecret = envRuntimeSecret || '';
  if (!runtimeSecret && !hasRedis && !requirePersistentRedis) {
    if (!localLedgerCache.meta || typeof localLedgerCache.meta !== 'object') {
      localLedgerCache.meta = {};
    }
    if (
      typeof localLedgerCache.meta.guestSigningSecret === 'string' &&
      localLedgerCache.meta.guestSigningSecret.length >= 32
    ) {
      runtimeSecret = localLedgerCache.meta.guestSigningSecret;
    } else {
      runtimeSecret = crypto.randomBytes(32).toString('hex');
      localLedgerCache.meta.guestSigningSecret = runtimeSecret;
      try {
        saveLocalLedgerAtomically(localLedgerCache);
      } catch {
        // Non-fatal in read-only local setups
      }
    }
  }

  async function ensureRuntimeSecret() {
    assertStorageReady();
    if (runtimeSecret) return runtimeSecret;
    if (!hasRedis) {
      runtimeSecret = crypto.randomBytes(32).toString('hex');
      return runtimeSecret;
    }
    const secretKey = keys.guestSecret();
    const candidate = crypto.randomBytes(32).toString('hex');
    await execRedis(['SET', secretKey, candidate, 'NX']);
    const stored = await execRedis(['GET', secretKey]);
    runtimeSecret =
      typeof stored === 'string' && stored.length >= 32 ? stored : candidate;
    return runtimeSecret;
  }

  const REDIS_RELEASE_LUA =
    "if redis.call('get', KEYS[1]) == ARGV[1] then return redis.call('del', KEYS[1]) else return 0 end";

  async function acquireRedisLock(scope) {
    const lockKey = keys.lock(scope);
    const token = crypto.randomBytes(16).toString('hex');
    for (let attempt = 0; attempt < 80; attempt += 1) {
      const res = await execRedis(['SET', lockKey, token, 'NX', 'PX', '8000']);
      if (res === 'OK') {
        return { lockKey, token };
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

  async function releaseRedisLock(handle) {
    if (!handle) return;
    try {
      await execRedis(['EVAL', REDIS_RELEASE_LUA, '1', handle.lockKey, handle.token]);
    } catch {
      // Lock auto-expires after 8000ms
    }
  }

  async function withRedisLocks(scopes, fn) {
    assertStorageReady();
    const uniqueScopes = [...new Set(scopes.filter(Boolean))];
    const handles = [];
    try {
      for (const scope of uniqueScopes) {
        handles.push(await acquireRedisLock(scope));
      }
      return await fn();
    } finally {
      for (let i = handles.length - 1; i >= 0; i -= 1) {
        await releaseRedisLock(handles[i]);
      }
    }
  }

  function withLocalTransaction(fn) {
    assertStorageReady();
    const run = localLockChain.then(async () => {
      const res = await fn(localLedgerCache);
      saveLocalLedgerAtomically(localLedgerCache);
      return res;
    });
    localLockChain = run.catch(() => {});
    return run;
  }

  // Sliding/fixed window IP rate limiters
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

  function cleanEnvValue(raw) {
    let val = String(raw || '').trim();
    if (
      (val.startsWith('"') && val.endsWith('"') && val.length >= 2) ||
      (val.startsWith("'") && val.endsWith("'") && val.length >= 2)
    ) {
      val = val.slice(1, -1).trim();
    }
    return val;
  }

  function getRazorpayCredentials() {
    const keyId = cleanEnvValue(env.RAZORPAY_KEY_ID);
    const keySecret = cleanEnvValue(env.RAZORPAY_KEY_SECRET);
    const webhookSecret = cleanEnvValue(env.RAZORPAY_WEBHOOK_SECRET);
    const mode = keyId.startsWith('rzp_test_')
      ? 'test'
      : keyId.startsWith('rzp_live_')
        ? 'live'
        : 'unconfigured';
    return {
      keyId,
      keySecret,
      webhookSecret,
      configured: Boolean(keyId && keySecret && mode !== 'unconfigured'),
      hasAnyKeys: Boolean(keyId && keySecret),
      webhookConfigured: Boolean(webhookSecret),
      mode,
    };
  }

  function extractRazorpayErrorMessage(err) {
    if (!err) return 'Unknown Razorpay API error.';
    if (typeof err === 'string') return err;
    if (typeof err === 'object') {
      const apiErr = err.error && typeof err.error === 'object' ? err.error : null;
      const desc =
        (apiErr && typeof apiErr.description === 'string' && apiErr.description.trim()) ||
        (apiErr && typeof apiErr.reason === 'string' && apiErr.reason.trim()) ||
        (typeof err.description === 'string' && err.description.trim()) ||
        (err instanceof Error && err.message ? err.message.trim() : '');
      if (desc) return desc;
    }
    return 'Razorpay gateway rejected the request.';
  }

  async function callRazorpayRestApi(creds, method, endpointPath, payload = null) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8500);
    const authHeader = `Basic ${Buffer.from(`${creds.keyId}:${creds.keySecret}`).toString('base64')}`;
    try {
      const res = await fetch(`https://api.razorpay.com/v1${endpointPath}`, {
        method,
        headers: {
          Authorization: authHeader,
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        ...(payload ? { body: JSON.stringify(payload) } : {}),
        signal: controller.signal,
      });
      const text = await res.text();
      let parsed = null;
      try {
        parsed = text ? JSON.parse(text) : null;
      } catch {
        parsed = null;
      }
      if (!res.ok) {
        const apiErr = parsed && typeof parsed.error === 'object' ? parsed.error : null;
        throw {
          statusCode: res.status,
          error: apiErr || {
            description: text ? text.slice(0, 200) : `Razorpay HTTP ${res.status}`,
          },
        };
      }
      return parsed;
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') {
        throw {
          statusCode: 504,
          error: { description: 'Razorpay API request timed out. Please retry.' },
        };
      }
      throw err;
    } finally {
      clearTimeout(timer);
    }
  }

  async function getRazorpayClient() {
    if (options.razorpayClient) return options.razorpayClient;
    const creds = getRazorpayCredentials();
    if (!creds.hasAnyKeys) {
      throw new BillingError(
        503,
        'RAZORPAY_NOT_CONFIGURED',
        'Razorpay keys are not configured on this server yet. Set RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET in server environment variables.'
      );
    }
    if (creds.mode === 'unconfigured') {
      throw new BillingError(
        503,
        'RAZORPAY_INVALID_KEY_FORMAT',
        'RAZORPAY_KEY_ID must start with "rzp_test_" or "rzp_live_". Check your Vercel Environment Variables and redeploy.'
      );
    }
    return {
      orders: {
        create: (data) => callRazorpayRestApi(creds, 'POST', '/orders', data),
      },
      payments: {
        fetch: (paymentId) =>
          callRazorpayRestApi(creds, 'GET', `/payments/${encodeURIComponent(paymentId)}`),
        capture: (paymentId, amount, currency = 'INR') =>
          callRazorpayRestApi(
            creds,
            'POST',
            `/payments/${encodeURIComponent(paymentId)}/capture`,
            { amount, currency }
          ),
      },
    };
  }

  function signGuestId(guestId) {
    const secret = runtimeSecret || envRuntimeSecret;
    if (!secret) {
      throw new BillingError(
        503,
        'SESSION_SECRET_UNAVAILABLE',
        'Guest session signing secret is unavailable.'
      );
    }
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

  function createTxRecord(tx) {
    return {
      id: `tx_${nowFn()}_${crypto.randomBytes(4).toString('hex')}`,
      createdAtMs: nowFn(),
      ...tx,
    };
  }

  async function pushRedisTx(actorKey, tx) {
    const listKey = keys.actorTx(actorKey);
    await execRedis(['LPUSH', listKey, JSON.stringify(tx)]);
    await execRedis(['LTRIM', listKey, '0', String(MAX_REDIS_TX_PER_ACTOR - 1)]);
  }

  async function readRedisTx(actorKey, count = 20) {
    const rawList = await execRedis([
      'LRANGE',
      keys.actorTx(actorKey),
      '0',
      String(Math.max(0, count - 1)),
    ]);
    if (!Array.isArray(rawList)) return [];
    return rawList.map((item) => safeJsonParse(item)).filter(Boolean);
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

  // Pure state-reconciler that operates on loaded wallet & sub objects and returns
  // mutated flags + new transaction records (shared by both Redis and local-file modes!)
  function reconcileGuestRecord(existingGuest, guestId, nowMs) {
    const monthKolkata = getKolkataMonthKey(nowMs);
    let gs = existingGuest ? { ...existingGuest } : null;
    let dirty = false;
    const txs = [];

    if (!gs) {
      gs = {
        walletId: `guest_${guestId}`,
        ownerType: 'guest',
        guestId,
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
      dirty = true;
      txs.push(
        createTxRecord({
          actorKey: `guest:${guestId}`,
          type: 'guest_grant',
          amount: GUEST_MONTHLY_CREDITS,
          balanceAfter: gs.availableCredits,
          periodKey: monthKolkata,
          reason: 'Initial monthly guest credit allowance',
        })
      );
    } else if (gs.migratedToUid) {
      if (gs.availableCredits !== 0) {
        gs.availableCredits = 0;
        dirty = true;
      }
    } else if (gs.periodKey !== monthKolkata) {
      gs.availableCredits = GUEST_MONTHLY_CREDITS;
      gs.creditsUsedInPeriod = 0;
      gs.periodKey = monthKolkata;
      gs.updatedAtMs = nowMs;
      dirty = true;
      txs.push(
        createTxRecord({
          actorKey: `guest:${guestId}`,
          type: 'monthly_reset',
          amount: GUEST_MONTHLY_CREDITS,
          balanceAfter: gs.availableCredits,
          periodKey: monthKolkata,
          reason: 'Asia/Kolkata monthly guest credit reset',
        })
      );
    }

    return { wallet: gs, sub: null, dirty, txs };
  }

  function reconcileUserRecord(existingWallet, existingSub, uid, nowMs) {
    const todayKolkata = getKolkataDateKey(nowMs);
    let wallet = existingWallet ? { ...existingWallet } : null;
    const sub = existingSub ? { ...existingSub } : null;
    let walletDirty = false;
    let subDirty = false;
    const txs = [];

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
      walletDirty = true;
      txs.push(
        createTxRecord({
          actorKey: `user:${uid}`,
          uid,
          type: 'initial_grant',
          amount: FREE_DAILY_CREDITS,
          balanceAfter: wallet.availableCredits,
          periodKey: todayKolkata,
          reason: 'Initial daily free creator credits',
        })
      );
    }

    if (sub && sub.status === 'active' && nowMs >= sub.expiresAtMs) {
      const forfeitedUnusedCredits = Math.max(0, Number(wallet.availableCredits) || 0);
      sub.status = 'expired';
      sub.expiredAtMs = nowMs;
      sub.updatedAtMs = nowMs;
      subDirty = true;

      wallet.periodType = 'daily';
      wallet.periodKey = todayKolkata;
      wallet.availableCredits = FREE_DAILY_CREDITS;
      wallet.creditsUsedInPeriod = 0;
      wallet.updatedAtMs = nowMs;
      walletDirty = true;

      txs.push(
        createTxRecord({
          actorKey: `user:${uid}`,
          uid,
          planId: sub.planId,
          type: 'subscription_expired',
          amount: FREE_DAILY_CREDITS,
          forfeitedUnusedCredits,
          balanceAfter: wallet.availableCredits,
          periodKey: todayKolkata,
          reason: `Plan ${sub.planId} expired (${forfeitedUnusedCredits} unused paid credits expired); reverted to Free daily allowance`,
        })
      );
    }

    const isPaidActive = Boolean(sub && sub.status === 'active' && nowMs < sub.expiresAtMs);
    if (isPaidActive) {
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
            walletDirty = true;

            sub.currentCycleIndex = cycleIndex;
            sub.currentCycleStartMs = cycleStartMs;
            sub.currentCycleEndMs = cycleEndMs;
            sub.grantedCycleKeys = [...sub.grantedCycleKeys, cycleGrantKey];
            sub.updatedAtMs = nowMs;
            subDirty = true;

            txs.push(
              createTxRecord({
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
              })
            );
          }
        }
      }
    } else {
      if (wallet.periodType !== 'daily') {
        wallet.periodType = 'daily';
        walletDirty = true;
      }
      if (wallet.periodKey !== todayKolkata) {
        wallet.availableCredits = FREE_DAILY_CREDITS;
        wallet.creditsUsedInPeriod = 0;
        wallet.periodKey = todayKolkata;
        wallet.updatedAtMs = nowMs;
        walletDirty = true;

        txs.push(
          createTxRecord({
            actorKey: `user:${uid}`,
            uid,
            type: 'daily_reset',
            amount: FREE_DAILY_CREDITS,
            balanceAfter: wallet.availableCredits,
            periodKey: todayKolkata,
            reason: 'Asia/Kolkata daily free creator credit reset',
          })
        );
      }
    }

    return { wallet, sub, walletDirty, subDirty, txs };
  }

  function applyGuestMigrationRecords(wallet, sub, guestRecord, uid, guestId, nowMs) {
    if (!guestRecord) return { migrated: false, wallet, sub, walletDirty: false, guestDirty: false, txs: [] };
    if (guestRecord.migratedToUid) {
      return {
        migrated: false,
        alreadyMigrated: true,
        wallet,
        sub,
        walletDirty: false,
        guestDirty: false,
        txs: [],
      };
    }

    const nextWallet = { ...wallet };
    const nextGuest = { ...guestRecord };
    const isPaidActive = Boolean(sub && sub.status === 'active' && nowMs < sub.expiresAtMs);
    const guestUsed = Math.max(0, Number(nextGuest.creditsUsedInPeriod) || 0);
    const transferredFromGuest = Math.max(0, Number(nextGuest.availableCredits) || 0);

    if (!isPaidActive && guestUsed > 0) {
      const mergedUsed = Math.min(FREE_DAILY_CREDITS, (nextWallet.creditsUsedInPeriod || 0) + guestUsed);
      const cappedBalance = Math.max(0, FREE_DAILY_CREDITS - mergedUsed);
      nextWallet.creditsUsedInPeriod = mergedUsed;
      nextWallet.availableCredits = Math.min(nextWallet.availableCredits, cappedBalance);
      nextWallet.updatedAtMs = nowMs;
    }

    nextGuest.migratedToUid = uid;
    nextGuest.migratedAtMs = nowMs;
    nextGuest.availableCredits = 0;
    nextGuest.updatedAtMs = nowMs;

    const migratedList = Array.isArray(nextWallet.migratedGuestIds)
      ? [...nextWallet.migratedGuestIds]
      : [];
    if (!migratedList.includes(guestId)) {
      migratedList.push(guestId);
    }
    nextWallet.migratedGuestIds = migratedList;

    const tx = createTxRecord({
      actorKey: `user:${uid}`,
      uid,
      guestId,
      type: 'guest_migration',
      amount: 0,
      balanceAfter: nextWallet.availableCredits,
      periodKey: nextWallet.periodKey,
      reason: `Migrated guest session (${transferredFromGuest} remaining, ${guestUsed} used) without duplicating free allowance`,
    });

    return {
      migrated: true,
      transferredFromGuest,
      guestUsed,
      wallet: nextWallet,
      guest: nextGuest,
      sub,
      walletDirty: true,
      guestDirty: true,
      txs: [tx],
    };
  }

  function applyOrderFulfillmentRecords({ order, wallet, existingSub, paymentId, signatureVerified, source, nowMs }) {
    if (!order) {
      throw new BillingError(404, 'ORDER_NOT_FOUND', 'Payment order not found.');
    }
    if (order.status === 'paid') {
      return {
        alreadyProcessed: true,
        order,
        subscription: existingSub,
        wallet,
        txs: [],
      };
    }

    const plans = getPaidPlanCatalog();
    const plan = plans[order.planId];
    if (!plan) {
      throw new BillingError(400, 'INVALID_PLAN', 'Order plan configuration no longer exists.');
    }

    const durationMs = plan.durationDays * 24 * 60 * 60 * 1000;
    const wasActiveRenewal = Boolean(
      existingSub && existingSub.status === 'active' && existingSub.expiresAtMs > nowMs
    );
    const baseTimeMs = wasActiveRenewal ? existingSub.expiresAtMs : nowMs;
    const nextExpiresAtMs = baseTimeMs + durationMs;

    const nextOrder = {
      ...order,
      status: 'paid',
      razorpayPaymentId: paymentId,
      signatureVerified: Boolean(signatureVerified),
      verifiedVia: source,
      paidAtMs: nowMs,
      updatedAtMs: nowMs,
    };

    const existingKeys = Array.isArray(existingSub?.grantedCycleKeys)
      ? existingSub.grantedCycleKeys
      : [];
    const grantKey =
      plan.id === 'yearly' ? `yearly:${order.orderId}:cycle:0` : `monthly:order:${order.orderId}`;

    if (existingKeys.includes(grantKey)) {
      return {
        alreadyProcessed: true,
        order: nextOrder,
        subscription: existingSub,
        wallet,
        txs: [],
      };
    }

    const cycleEndMs = Math.min(nowMs + BILLING_CYCLE_MS, nextExpiresAtMs);
    const nextSub = {
      uid: order.uid,
      planId: plan.id,
      status: 'active',
      startedAtMs: wasActiveRenewal ? existingSub.startedAtMs : nowMs,
      cycleAnchorMs: nowMs,
      anchorOrderId: order.orderId,
      expiresAtMs: nextExpiresAtMs,
      currentCycleIndex: 0,
      currentCycleStartMs: nowMs,
      currentCycleEndMs: cycleEndMs,
      renewalCount: wasActiveRenewal ? (existingSub.renewalCount || 0) + 1 : 0,
      grantedCycleKeys: [...existingKeys, grantKey],
      renewalType: 'manual',
      lastOrderId: order.orderId,
      lastPaymentId: paymentId,
      updatedAtMs: nowMs,
    };

    const nextWallet = { ...wallet };
    const forfeitedUnusedCredits = Math.max(0, Number(nextWallet.availableCredits) || 0);
    nextWallet.availableCredits = PAID_CYCLE_CREDITS;
    nextWallet.periodType = 'subscription';
    nextWallet.periodKey = grantKey;
    nextWallet.creditsUsedInPeriod = 0;
    nextWallet.updatedAtMs = nowMs;

    const tx = createTxRecord({
      actorKey: `user:${order.uid}`,
      uid: order.uid,
      type: wasActiveRenewal ? 'subscription_renewal' : 'subscription_credit',
      amount: PAID_CYCLE_CREDITS,
      forfeitedUnusedCredits,
      balanceAfter: nextWallet.availableCredits,
      orderId: order.orderId,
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
      order: nextOrder,
      subscription: nextSub,
      wallet: nextWallet,
      txs: [tx],
    };
  }

  // Redis partitioned helpers
  async function loadRedisUserState(uid, nowMs) {
    const [rawWallet, rawSub] = await Promise.all([
      execRedis(['GET', keys.userWallet(uid)]),
      execRedis(['GET', keys.userSub(uid)]),
    ]);
    return reconcileUserRecord(safeJsonParse(rawWallet), safeJsonParse(rawSub), uid, nowMs);
  }

  async function saveRedisUserState(uid, wallet, sub, walletDirty, subDirty, txs) {
    if (walletDirty && wallet) {
      await execRedis(['SET', keys.userWallet(uid), JSON.stringify(wallet)]);
    }
    if (subDirty && sub) {
      await execRedis(['SET', keys.userSub(uid), JSON.stringify(sub)]);
    }
    for (const tx of txs) {
      await pushRedisTx(`user:${uid}`, tx);
    }
  }

  async function loadRedisGuestState(guestId, nowMs) {
    const rawGuest = await execRedis(['GET', keys.guestWallet(guestId)]);
    return reconcileGuestRecord(safeJsonParse(rawGuest), guestId, nowMs);
  }

  async function saveRedisGuestState(guestId, wallet, dirty, txs) {
    if (dirty && wallet) {
      await execRedis([
        'SET',
        keys.guestWallet(guestId),
        JSON.stringify(wallet),
        'EX',
        String(GUEST_TTL_SEC),
      ]);
    }
    for (const tx of txs) {
      await pushRedisTx(`guest:${guestId}`, tx);
    }
  }

  function appendLocalTransactions(ledger, txs) {
    for (const tx of txs) {
      ledger.transactions.push(tx);
    }
  }

  function reconcileLocalState(ledger, actor, nowMs) {
    if (actor.type === 'guest') {
      const res = reconcileGuestRecord(ledger.guestSessions[actor.guestId], actor.guestId, nowMs);
      ledger.guestSessions[actor.guestId] = res.wallet;
      appendLocalTransactions(ledger, res.txs);
      return { wallet: res.wallet, sub: null };
    }
    const uid = actor.uid;
    const res = reconcileUserRecord(ledger.wallets[uid], ledger.subscriptions[uid], uid, nowMs);
    ledger.wallets[uid] = res.wallet;
    if (res.sub) ledger.subscriptions[uid] = res.sub;
    appendLocalTransactions(ledger, res.txs);
    return { wallet: res.wallet, sub: res.sub };
  }

  function applyLocalGuestMigration(ledger, uid, guestId, nowMs) {
    if (!guestId) return { migrated: false };
    const gs = ledger.guestSessions[guestId];
    const { wallet, sub } = reconcileLocalState(ledger, { type: 'user', uid }, nowMs);
    const mig = applyGuestMigrationRecords(wallet, sub, gs, uid, guestId, nowMs);
    if (mig.walletDirty) ledger.wallets[uid] = mig.wallet;
    if (mig.guestDirty && mig.guest) ledger.guestSessions[guestId] = mig.guest;
    appendLocalTransactions(ledger, mig.txs);
    return mig;
  }

  async function verifyFirebaseBearerRequest(req) {
    const authHeader = String(req?.headers?.authorization || '');
    const match = /^Bearer\s+(.+)$/i.exec(authHeader.trim());
    const token = match ? match[1].trim() : '';
    if (!token) {
      throw new BillingError(
        401,
        'UNAUTHORIZED',
        'Sign in to use Premium Text-to-Speech.'
      );
    }
    try {
      const decoded = await verifyIdTokenFn(token);
      if (!decoded || !decoded.uid || !VALID_ID_RE.test(decoded.uid)) {
        throw new BillingError(401, 'UNAUTHORIZED', 'Invalid Firebase user token.');
      }
      return {
        uid: decoded.uid,
        email: decoded.email || '',
        emailVerified: Boolean(decoded.email_verified),
      };
    } catch (err) {
      if (err instanceof BillingError) throw err;
      console.warn(
        '[billing] Firebase ID token verification failed:',
        err && typeof err === 'object' && 'code' in err ? err.code : String(err)
      );
      throw new BillingError(
        401,
        'UNAUTHORIZED',
        'Authentication session expired. Please sign in again.'
      );
    }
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

  return {
    getPublicPlanConfig() {
      const creds = getRazorpayCredentials();
      const plans = getPaidPlanCatalog(env);
      return {
        razorpayConfigured: creds.configured,
        razorpayMode: creds.mode,
        webhookConfigured: creds.webhookConfigured,
        keyId: creds.configured ? creds.keyId : null,
        currency: 'INR',
        storageMode,
        storagePersistent,
        storageError: storageErrorReason,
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

    async checkStorageHealth() {
      if (requirePersistentRedis) {
        return {
          ok: false,
          storageMode,
          storagePersistent: false,
          error: storageErrorReason,
        };
      }
      if (!hasRedis) {
        try {
          if (dataDir && !fs.existsSync(dataDir)) {
            fs.mkdirSync(dataDir, { recursive: true });
          }
          return {
            ok: true,
            storageMode,
            storagePersistent: true,
          };
        } catch (err) {
          return {
            ok: false,
            storageMode,
            storagePersistent: false,
            error: err instanceof Error ? err.message : 'Local billing data directory is not writable.',
          };
        }
      }
      const started = Date.now();
      try {
        const pong = await execRedis(['PING']);
        const latencyMs = Math.max(0, Date.now() - started);
        if (String(pong || '').toUpperCase() !== 'PONG') {
          return {
            ok: false,
            storageMode,
            storagePersistent: true,
            latencyMs,
            error: 'Unexpected PING response from Upstash Redis.',
          };
        }
        return {
          ok: true,
          storageMode,
          storagePersistent: true,
          latencyMs,
        };
      } catch (err) {
        return {
          ok: false,
          storageMode,
          storagePersistent: true,
          latencyMs: Math.max(0, Date.now() - started),
          error: err instanceof Error ? err.message : 'Upstash Redis connection check failed.',
        };
      }
    },

    async getWalletState(req) {
      const actor = await resolveActor(req, { mintGuestIfMissing: true });

      if (!hasRedis) {
        return withLocalTransaction((ledger) => {
          const nowMs = nowFn();
          if (actor.type === 'user' && actor.guestIdFromCookie) {
            applyLocalGuestMigration(ledger, actor.uid, actor.guestIdFromCookie, nowMs);
          }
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
          const { wallet, sub } = reconcileLocalState(ledger, effectiveActor, nowMs);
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
      }

      if (actor.type === 'guest') {
        return withRedisLocks([`actor:guest:${actor.guestId}`], async () => {
          const nowMs = nowFn();
          let effectiveActor = actor;
          const initialGuest = await execRedis(['GET', keys.guestWallet(actor.guestId)]);
          const parsedInitial = safeJsonParse(initialGuest);
          if (!actor.newlyMintedGuestToken && parsedInitial?.migratedToUid) {
            const freshGuestId = `g_${crypto.randomBytes(12).toString('hex')}`;
            effectiveActor = {
              type: 'guest',
              guestId: freshGuestId,
              newlyMintedGuestToken: signGuestId(freshGuestId),
            };
            const rec = reconcileGuestRecord(null, freshGuestId, nowMs);
            await saveRedisGuestState(freshGuestId, rec.wallet, rec.dirty, rec.txs);
            const recentTx = await readRedisTx(`guest:${freshGuestId}`, 20);
            return {
              wallet: formatWalletView(rec.wallet, null, nowMs),
              transactions: recentTx,
              guestToken: effectiveActor.newlyMintedGuestToken,
            };
          }
          const rec = reconcileGuestRecord(parsedInitial, actor.guestId, nowMs);
          await saveRedisGuestState(actor.guestId, rec.wallet, rec.dirty, rec.txs);
          const recentTx = await readRedisTx(`guest:${actor.guestId}`, 20);
          return {
            wallet: formatWalletView(rec.wallet, null, nowMs),
            transactions: recentTx,
            guestToken: actor.newlyMintedGuestToken || signGuestId(actor.guestId),
          };
        });
      }

      const scopes = [`actor:user:${actor.uid}`];
      if (actor.guestIdFromCookie) scopes.push(`actor:guest:${actor.guestIdFromCookie}`);

      return withRedisLocks(scopes, async () => {
        const nowMs = nowFn();
        let { wallet, sub, walletDirty, subDirty, txs } = await loadRedisUserState(actor.uid, nowMs);
        if (actor.guestIdFromCookie) {
          const rawGuest = await execRedis(['GET', keys.guestWallet(actor.guestIdFromCookie)]);
          const parsedGuest = safeJsonParse(rawGuest);
          const mig = applyGuestMigrationRecords(
            wallet,
            sub,
            parsedGuest,
            actor.uid,
            actor.guestIdFromCookie,
            nowMs
          );
          if (mig.walletDirty) {
            wallet = mig.wallet;
            walletDirty = true;
          }
          if (mig.guestDirty && mig.guest) {
            await saveRedisGuestState(actor.guestIdFromCookie, mig.guest, true, []);
          }
          txs = [...txs, ...mig.txs];
        }
        await saveRedisUserState(actor.uid, wallet, sub, walletDirty, subDirty, txs);
        const recentTx = await readRedisTx(`user:${actor.uid}`, 20);
        return {
          wallet: formatWalletView(wallet, sub, nowMs),
          transactions: recentTx,
          guestToken: null,
        };
      });
    },

    async migrateGuestWallet(req) {
      const actor = await resolveActor(req, { mintGuestIfMissing: false });
      if (actor.type !== 'user') {
        throw new BillingError(401, 'UNAUTHORIZED', 'Sign in with Google to migrate guest credits.');
      }
      const guestToken =
        req.body?.guestToken || req.headers?.['x-talk3d-guest-token'] || null;
      const guestId = actor.guestIdFromCookie || verifySignedGuestToken(guestToken);

      if (!hasRedis) {
        return withLocalTransaction((ledger) => {
          const nowMs = nowFn();
          const res = applyLocalGuestMigration(ledger, actor.uid, guestId, nowMs);
          const { wallet, sub } = reconcileLocalState(ledger, actor, nowMs);
          return {
            migrated: Boolean(res.migrated),
            alreadyMigrated: Boolean(res.alreadyMigrated),
            wallet: formatWalletView(wallet, sub, nowMs),
          };
        });
      }

      const scopes = [`actor:user:${actor.uid}`];
      if (guestId) scopes.push(`actor:guest:${guestId}`);

      return withRedisLocks(scopes, async () => {
        const nowMs = nowFn();
        let { wallet, sub, walletDirty, subDirty, txs } = await loadRedisUserState(actor.uid, nowMs);
        let migrated = false;
        let alreadyMigrated = false;

        if (guestId) {
          const rawGuest = await execRedis(['GET', keys.guestWallet(guestId)]);
          const parsedGuest = safeJsonParse(rawGuest);
          const mig = applyGuestMigrationRecords(wallet, sub, parsedGuest, actor.uid, guestId, nowMs);
          migrated = Boolean(mig.migrated);
          alreadyMigrated = Boolean(mig.alreadyMigrated);
          if (mig.walletDirty) {
            wallet = mig.wallet;
            walletDirty = true;
          }
          if (mig.guestDirty && mig.guest) {
            await saveRedisGuestState(guestId, mig.guest, true, []);
          }
          txs = [...txs, ...mig.txs];
        }

        await saveRedisUserState(actor.uid, wallet, sub, walletDirty, subDirty, txs);
        return {
          migrated,
          alreadyMigrated,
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
      const guestTokenOut =
        actor.type === 'guest'
          ? actor.newlyMintedGuestToken || signGuestId(actor.guestId)
          : null;

      if (!hasRedis) {
        return withLocalTransaction((ledger) => {
          const nowMs = nowFn();
          if (actor.type === 'user' && actor.guestIdFromCookie) {
            applyLocalGuestMigration(ledger, actor.uid, actor.guestIdFromCookie, nowMs);
          }
          const { wallet, sub } = reconcileLocalState(ledger, actor, nowMs);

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
                guestToken: guestTokenOut,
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
          ledger.transactions.push(
            createTxRecord({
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
            })
          );

          return {
            idempotent: false,
            job,
            wallet: formatWalletView(wallet, sub, nowMs),
            guestToken: guestTokenOut,
          };
        });
      }

      const scopes = [`actor:${actorKey}`];
      if (actor.type === 'user' && actor.guestIdFromCookie) {
        scopes.push(`actor:guest:${actor.guestIdFromCookie}`);
      }

      return withRedisLocks(scopes, async () => {
        const nowMs = nowFn();
        let wallet;
        let sub = null;
        let walletDirty = false;
        let subDirty = false;
        let txs = [];

        if (actor.type === 'user') {
          const loaded = await loadRedisUserState(actor.uid, nowMs);
          wallet = loaded.wallet;
          sub = loaded.sub;
          walletDirty = loaded.walletDirty;
          subDirty = loaded.subDirty;
          txs = loaded.txs;

          if (actor.guestIdFromCookie) {
            const rawGuest = await execRedis(['GET', keys.guestWallet(actor.guestIdFromCookie)]);
            const mig = applyGuestMigrationRecords(
              wallet,
              sub,
              safeJsonParse(rawGuest),
              actor.uid,
              actor.guestIdFromCookie,
              nowMs
            );
            if (mig.walletDirty) {
              wallet = mig.wallet;
              walletDirty = true;
            }
            if (mig.guestDirty && mig.guest) {
              await saveRedisGuestState(actor.guestIdFromCookie, mig.guest, true, []);
            }
            txs = [...txs, ...mig.txs];
          }
        } else {
          const loaded = await loadRedisGuestState(actor.guestId, nowMs);
          wallet = loaded.wallet;
          walletDirty = loaded.dirty;
          txs = loaded.txs;
        }

        const existingJobId = await execRedis(['GET', keys.idemp(actorKey, cleanKey)]);
        if (existingJobId) {
          const existingJob = safeJsonParse(await execRedis(['GET', keys.job(existingJobId)]));
          if (existingJob) {
            if (existingJob.status === 'reserved') {
              if (actor.type === 'user') {
                await saveRedisUserState(actor.uid, wallet, sub, walletDirty, subDirty, txs);
              } else {
                await saveRedisGuestState(actor.guestId, wallet, walletDirty, txs);
              }
              return {
                idempotent: true,
                job: existingJob,
                wallet: formatWalletView(wallet, sub, nowMs),
                guestToken: guestTokenOut,
              };
            }
            throw new BillingError(
              409,
              'IDEMPOTENCY_KEY_USED',
              `This generation request was already ${existingJob.status}. Start a new action to generate again.`,
              { job: existingJob, wallet: formatWalletView(wallet, sub, nowMs) }
            );
          }
        }

        if (wallet.availableCredits < cost) {
          if (actor.type === 'user') {
            await saveRedisUserState(actor.uid, wallet, sub, walletDirty, subDirty, txs);
          } else {
            await saveRedisGuestState(actor.guestId, wallet, walletDirty, txs);
          }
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
        walletDirty = true;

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

        txs.push(
          createTxRecord({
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
          })
        );

        await execRedis(['SET', keys.job(jobId), JSON.stringify(job), 'EX', String(JOB_TTL_SEC)]);
        await execRedis([
          'SET',
          keys.idemp(actorKey, cleanKey),
          jobId,
          'EX',
          String(JOB_TTL_SEC),
        ]);
        if (actor.type === 'user') {
          await saveRedisUserState(actor.uid, wallet, sub, walletDirty, subDirty, txs);
        } else {
          await saveRedisGuestState(actor.guestId, wallet, walletDirty, txs);
        }

        return {
          idempotent: false,
          job,
          wallet: formatWalletView(wallet, sub, nowMs),
          guestToken: guestTokenOut,
        };
      });
    },

    async commitGenerationJob(req, { jobId }) {
      if (!jobId || !VALID_ID_RE.test(String(jobId))) {
        throw new BillingError(400, 'INVALID_JOB_ID', 'Valid generation jobId is required.');
      }
      const actor = await resolveActor(req, { mintGuestIfMissing: false });
      const actorKey = actor.type === 'user' ? `user:${actor.uid}` : `guest:${actor.guestId}`;

      if (!hasRedis) {
        return withLocalTransaction((ledger) => {
          const nowMs = nowFn();
          const job = ledger.generationJobs[jobId];
          if (!job) {
            throw new BillingError(404, 'JOB_NOT_FOUND', 'Credit reservation job not found.');
          }
          if (job.actorKey !== actorKey) {
            throw new BillingError(403, 'FORBIDDEN', 'You do not own this generation job.');
          }

          const { wallet, sub } = reconcileLocalState(ledger, actor, nowMs);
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

          ledger.transactions.push(
            createTxRecord({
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
            })
          );

          return {
            idempotent: false,
            job,
            wallet: formatWalletView(wallet, sub, nowMs),
          };
        });
      }

      return withRedisLocks([`actor:${actorKey}`], async () => {
        const nowMs = nowFn();
        const job = safeJsonParse(await execRedis(['GET', keys.job(jobId)]));
        if (!job) {
          throw new BillingError(404, 'JOB_NOT_FOUND', 'Credit reservation job not found.');
        }
        if (job.actorKey !== actorKey) {
          throw new BillingError(403, 'FORBIDDEN', 'You do not own this generation job.');
        }

        let wallet;
        let sub = null;
        let walletDirty = false;
        let subDirty = false;
        let txs = [];

        if (actor.type === 'user') {
          const loaded = await loadRedisUserState(actor.uid, nowMs);
          wallet = loaded.wallet;
          sub = loaded.sub;
          walletDirty = loaded.walletDirty;
          subDirty = loaded.subDirty;
          txs = loaded.txs;
        } else {
          const loaded = await loadRedisGuestState(actor.guestId, nowMs);
          wallet = loaded.wallet;
          walletDirty = loaded.dirty;
          txs = loaded.txs;
        }

        if (job.status === 'completed') {
          if (actor.type === 'user') {
            await saveRedisUserState(actor.uid, wallet, sub, walletDirty, subDirty, txs);
          } else {
            await saveRedisGuestState(actor.guestId, wallet, walletDirty, txs);
          }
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
        walletDirty = true;

        txs.push(
          createTxRecord({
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
          })
        );

        await execRedis(['SET', keys.job(jobId), JSON.stringify(job), 'EX', String(JOB_TTL_SEC)]);
        if (actor.type === 'user') {
          await saveRedisUserState(actor.uid, wallet, sub, walletDirty, subDirty, txs);
        } else {
          await saveRedisGuestState(actor.guestId, wallet, walletDirty, txs);
        }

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

      if (!hasRedis) {
        return withLocalTransaction((ledger) => {
          const nowMs = nowFn();
          const job = ledger.generationJobs[jobId];
          if (!job) {
            throw new BillingError(404, 'JOB_NOT_FOUND', 'Credit reservation job not found.');
          }
          if (job.actorKey !== actorKey) {
            throw new BillingError(403, 'FORBIDDEN', 'You do not own this generation job.');
          }

          const { wallet, sub } = reconcileLocalState(ledger, actor, nowMs);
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

          ledger.transactions.push(
            createTxRecord({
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
            })
          );

          return {
            idempotent: false,
            job,
            wallet: formatWalletView(wallet, sub, nowMs),
          };
        });
      }

      return withRedisLocks([`actor:${actorKey}`], async () => {
        const nowMs = nowFn();
        const job = safeJsonParse(await execRedis(['GET', keys.job(jobId)]));
        if (!job) {
          throw new BillingError(404, 'JOB_NOT_FOUND', 'Credit reservation job not found.');
        }
        if (job.actorKey !== actorKey) {
          throw new BillingError(403, 'FORBIDDEN', 'You do not own this generation job.');
        }

        let wallet;
        let sub = null;
        let walletDirty = false;
        let subDirty = false;
        let txs = [];

        if (actor.type === 'user') {
          const loaded = await loadRedisUserState(actor.uid, nowMs);
          wallet = loaded.wallet;
          sub = loaded.sub;
          walletDirty = loaded.walletDirty;
          subDirty = loaded.subDirty;
          txs = loaded.txs;
        } else {
          const loaded = await loadRedisGuestState(actor.guestId, nowMs);
          wallet = loaded.wallet;
          walletDirty = loaded.dirty;
          txs = loaded.txs;
        }

        if (job.status === 'released') {
          if (actor.type === 'user') {
            await saveRedisUserState(actor.uid, wallet, sub, walletDirty, subDirty, txs);
          } else {
            await saveRedisGuestState(actor.guestId, wallet, walletDirty, txs);
          }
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
        walletDirty = true;

        txs.push(
          createTxRecord({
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
          })
        );

        await execRedis(['SET', keys.job(jobId), JSON.stringify(job), 'EX', String(JOB_TTL_SEC)]);
        if (actor.type === 'user') {
          await saveRedisUserState(actor.uid, wallet, sub, walletDirty, subDirty, txs);
        } else {
          await saveRedisGuestState(actor.guestId, wallet, walletDirty, txs);
        }

        return {
          idempotent: false,
          job,
          wallet: formatWalletView(wallet, sub, nowMs),
        };
      });
    },

    async createOrder(req, { planId }) {
      assertStorageReady();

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
      const rzp = await getRazorpayClient();
      const nowMs = nowFn();
      const uidPart = actor.uid.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 8) || 'user';
      const receipt = `t3d_${uidPart}_${nowMs}`;

      let rzpOrder;
      try {
        rzpOrder = await rzp.orders.create({
          amount: plan.amountPaise,
          currency: 'INR',
          receipt,
          notes: {
            uid: actor.uid,
            planId: plan.id,
            product: 'TALK3D',
          },
        });
      } catch (err) {
        if (err instanceof BillingError) throw err;
        const statusCode =
          err && typeof err === 'object' && 'statusCode' in err ? Number(err.statusCode) : 502;
        const desc = extractRazorpayErrorMessage(err);
        console.error('[billing] Razorpay orders.create error:', {
          mode: creds.mode,
          statusCode,
          desc,
        });
        if (statusCode === 401 || /authentication failed/i.test(desc)) {
          throw new BillingError(
            502,
            'RAZORPAY_AUTH_FAILED',
            `Razorpay ${creds.mode === 'live' ? 'Live' : 'Test'} authentication failed (${desc}). Make sure RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET match the same active Razorpay mode and redeploy Vercel.`
          );
        }
        throw new BillingError(
          statusCode >= 400 && statusCode < 500 ? 400 : 502,
          'RAZORPAY_ORDER_FAILED',
          `Razorpay could not create the order (${desc}).`
        );
      }

      if (!rzpOrder || !rzpOrder.id) {
        throw new BillingError(
          502,
          'RAZORPAY_ORDER_FAILED',
          'Razorpay did not return a valid order ID.'
        );
      }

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

      if (!hasRedis) {
        await withLocalTransaction((ledger) => {
          reconcileLocalState(ledger, actor, nowMs);
          ledger.paymentOrders[rzpOrder.id] = record;
        });
      } else {
        await withRedisLocks([`actor:user:${actor.uid}`], async () => {
          const { wallet, sub, walletDirty, subDirty, txs } = await loadRedisUserState(actor.uid, nowMs);
          await execRedis(['SET', keys.order(record.orderId), JSON.stringify(record)]);
          await execRedis(['LPUSH', keys.userOrders(actor.uid), record.orderId]);
          await execRedis([
            'LTRIM',
            keys.userOrders(actor.uid),
            '0',
            String(MAX_REDIS_ORDERS_PER_USER - 1),
          ]);
          await saveRedisUserState(actor.uid, wallet, sub, walletDirty, subDirty, txs);
        });
      }

      return {
        orderId: record.orderId,
        amount: record.amountPaise,
        currency: record.currency,
        receipt: record.receipt,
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

      const existingOrder = hasRedis
        ? safeJsonParse(await execRedis(['GET', keys.order(orderId)]))
        : localLedgerCache.paymentOrders[orderId];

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
        if (!hasRedis) {
          await withLocalTransaction((ledger) => {
            const ord = ledger.paymentOrders[orderId];
            if (ord && ord.status !== 'paid') {
              ord.status = 'failed';
              ord.failureReason = 'Invalid Razorpay signature';
              ord.updatedAtMs = nowFn();
            }
          });
        } else {
          await withRedisLocks([`actor:user:${actor.uid}`], async () => {
            const ord = safeJsonParse(await execRedis(['GET', keys.order(orderId)]));
            if (ord && ord.status !== 'paid') {
              ord.status = 'failed';
              ord.failureReason = 'Invalid Razorpay signature';
              ord.updatedAtMs = nowFn();
              await execRedis(['SET', keys.order(orderId), JSON.stringify(ord)]);
            }
          });
        }
        throw new BillingError(
          400,
          'INVALID_SIGNATURE',
          'Payment signature verification failed. Your account was not upgraded.'
        );
      }

      const rzp = await getRazorpayClient();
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
        if (!hasRedis) {
          await withLocalTransaction((ledger) => {
            const ord = ledger.paymentOrders[orderId];
            if (ord && ord.status !== 'paid') {
              ord.status = paymentEntity.status === 'failed' ? 'failed' : 'pending';
              ord.razorpayPaymentId = paymentId;
              ord.updatedAtMs = nowFn();
            }
          });
        } else {
          await withRedisLocks([`actor:user:${actor.uid}`], async () => {
            const ord = safeJsonParse(await execRedis(['GET', keys.order(orderId)]));
            if (ord && ord.status !== 'paid') {
              ord.status = paymentEntity.status === 'failed' ? 'failed' : 'pending';
              ord.razorpayPaymentId = paymentId;
              ord.updatedAtMs = nowFn();
              await execRedis(['SET', keys.order(orderId), JSON.stringify(ord)]);
              await execRedis(['SET', keys.paymentOrderIndex(paymentId), orderId]);
            }
          });
        }
        throw new BillingError(
          400,
          'PAYMENT_NOT_CAPTURED',
          `Payment is currently "${paymentEntity.status}" and has not been captured yet.`
        );
      }

      if (!hasRedis) {
        const result = await withLocalTransaction((ledger) => {
          const nowMs = nowFn();
          const ord = ledger.paymentOrders[orderId];
          const { wallet, sub } = reconcileLocalState(ledger, { type: 'user', uid: ord.uid }, nowMs);
          const ful = applyOrderFulfillmentRecords({
            order: ord,
            wallet,
            existingSub: sub,
            paymentId,
            signatureVerified: true,
            source: 'verify-payment',
            nowMs,
          });
          ledger.paymentOrders[orderId] = ful.order;
          ledger.subscriptions[ord.uid] = ful.subscription;
          ledger.wallets[ord.uid] = ful.wallet;
          appendLocalTransactions(ledger, ful.txs);
          return {
            alreadyProcessed: ful.alreadyProcessed,
            subscription: ful.subscription,
            wallet: formatWalletView(ful.wallet, ful.subscription, nowMs),
          };
        });
        return {
          verified: true,
          alreadyProcessed: result.alreadyProcessed,
          subscription: result.subscription,
          wallet: result.wallet,
        };
      }

      const result = await withRedisLocks([`actor:user:${actor.uid}`], async () => {
        const nowMs = nowFn();
        const ord = safeJsonParse(await execRedis(['GET', keys.order(orderId)]));
        const rec = await loadRedisUserState(actor.uid, nowMs);
        const ful = applyOrderFulfillmentRecords({
          order: ord,
          wallet: rec.wallet,
          existingSub: rec.sub,
          paymentId,
          signatureVerified: true,
          source: 'verify-payment',
          nowMs,
        });

        await execRedis(['SET', keys.order(orderId), JSON.stringify(ful.order)]);
        await execRedis(['SET', keys.paymentOrderIndex(paymentId), orderId]);
        await saveRedisUserState(
          actor.uid,
          ful.wallet,
          ful.subscription,
          true,
          true,
          [...rec.txs, ...ful.txs]
        );
        return {
          alreadyProcessed: ful.alreadyProcessed,
          subscription: ful.subscription,
          wallet: formatWalletView(ful.wallet, ful.subscription, nowMs),
        };
      });

      return {
        verified: true,
        alreadyProcessed: result.alreadyProcessed,
        subscription: result.subscription,
        wallet: result.wallet,
      };
    },

    async handleWebhook({ rawBody, signature, eventId }) {
      assertStorageReady();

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

      let orderId = String(paymentObj?.order_id || orderObj?.id || '').trim();
      const paymentId = String(paymentObj?.id || refundObj?.payment_id || '').trim();

      const dedupKey = eventId
        ? `evt:${String(eventId).trim()}`
        : `comp:${event}:${paymentId || 'none'}:${orderId || 'none'}`;

      if (!hasRedis) {
        return withLocalTransaction((ledger) => {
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
                const { wallet, sub } = reconcileLocalState(
                  ledger,
                  { type: 'user', uid: order.uid },
                  nowMs
                );
                const ful = applyOrderFulfillmentRecords({
                  order,
                  wallet,
                  existingSub: sub,
                  paymentId: paymentId || order.razorpayPaymentId || `wh_${nowMs}`,
                  signatureVerified: true,
                  source: `webhook:${event}`,
                  nowMs,
                });
                ledger.paymentOrders[orderId] = ful.order;
                ledger.subscriptions[order.uid] = ful.subscription;
                ledger.wallets[order.uid] = ful.wallet;
                appendLocalTransactions(ledger, ful.txs);
                outcome.alreadyProcessed = ful.alreadyProcessed;
                outcome.activated = !ful.alreadyProcessed;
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
                  ledger.transactions.push(
                    createTxRecord({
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
                    })
                  );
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
      }

      // Atomic cross-instance webhook deduplication using Redis SET NX
      const nowMs = nowFn();
      const whKey = keys.webhook(dedupKey);
      const claim = await execRedis([
        'SET',
        whKey,
        JSON.stringify({ event, processedAtMs: nowMs }),
        'NX',
        'EX',
        String(WEBHOOK_DEDUP_TTL_SEC),
      ]);
      if (claim !== 'OK') {
        return { ok: true, duplicate: true, event };
      }

      try {
        if (!orderId && event === 'refund.processed' && paymentId) {
          const indexedOrderId = await execRedis(['GET', keys.paymentOrderIndex(paymentId)]);
          if (typeof indexedOrderId === 'string' && indexedOrderId.trim()) {
            orderId = indexedOrderId.trim();
          }
        }

        const initialOrder = orderId
          ? safeJsonParse(await execRedis(['GET', keys.order(orderId)]))
          : null;

        if (!initialOrder) {
          return {
            ok: true,
            duplicate: false,
            event,
            ...(event === 'payment.captured' || event === 'order.paid'
              ? { ignored: true, reason: 'Unknown orderId' }
              : {}),
          };
        }

        return await withRedisLocks([`actor:user:${initialOrder.uid}`], async () => {
          const txNowMs = nowFn();
          const order = safeJsonParse(await execRedis(['GET', keys.order(orderId)])) || initialOrder;
          let outcome = { ok: true, duplicate: false, event };

          if (event === 'payment.captured' || event === 'order.paid') {
            const paidAmount = Number(
              paymentObj?.amount ?? orderObj?.amount_paid ?? order.amountPaise
            );
            const paidCurrency = String(
              paymentObj?.currency ?? orderObj?.currency ?? 'INR'
            ).toUpperCase();
            if (paidAmount !== order.amountPaise || paidCurrency !== 'INR') {
              outcome = { ok: false, ignored: true, reason: 'Amount/currency mismatch', event };
            } else {
              const rec = await loadRedisUserState(order.uid, txNowMs);
              const resolvedPaymentId = paymentId || order.razorpayPaymentId || `wh_${txNowMs}`;
              const ful = applyOrderFulfillmentRecords({
                order,
                wallet: rec.wallet,
                existingSub: rec.sub,
                paymentId: resolvedPaymentId,
                signatureVerified: true,
                source: `webhook:${event}`,
                nowMs: txNowMs,
              });
              await execRedis(['SET', keys.order(orderId), JSON.stringify(ful.order)]);
              await execRedis(['SET', keys.paymentOrderIndex(resolvedPaymentId), orderId]);
              await saveRedisUserState(
                order.uid,
                ful.wallet,
                ful.subscription,
                true,
                true,
                [...rec.txs, ...ful.txs]
              );
              outcome.alreadyProcessed = ful.alreadyProcessed;
              outcome.activated = !ful.alreadyProcessed;
            }
          } else if (event === 'payment.failed') {
            if (order.status !== 'paid') {
              order.status = 'failed';
              order.razorpayPaymentId = paymentId || order.razorpayPaymentId;
              order.failureReason = String(
                paymentObj?.error_description || paymentObj?.error_reason || 'Payment failed'
              ).slice(0, 200);
              order.updatedAtMs = txNowMs;
              await execRedis(['SET', keys.order(orderId), JSON.stringify(order)]);
              if (order.razorpayPaymentId) {
                await execRedis(['SET', keys.paymentOrderIndex(order.razorpayPaymentId), orderId]);
              }
              outcome.markedFailed = true;
            }
          } else if (event === 'refund.processed') {
            order.status = 'refunded';
            order.updatedAtMs = txNowMs;
            await execRedis(['SET', keys.order(orderId), JSON.stringify(order)]);

            const rec = await loadRedisUserState(order.uid, txNowMs);
            if (rec.sub && rec.sub.lastOrderId === order.orderId && rec.sub.status !== 'cancelled') {
              const forfeitedPaidCredits = Math.max(0, Number(rec.wallet.availableCredits) || 0);
              rec.sub.status = 'cancelled';
              rec.sub.cancelledAtMs = txNowMs;
              rec.sub.updatedAtMs = txNowMs;

              const todayKolkata = getKolkataDateKey(txNowMs);
              rec.wallet.periodType = 'daily';
              rec.wallet.periodKey = todayKolkata;
              rec.wallet.availableCredits = FREE_DAILY_CREDITS;
              rec.wallet.creditsUsedInPeriod = 0;
              rec.wallet.updatedAtMs = txNowMs;

              const cancelTx = createTxRecord({
                actorKey: `user:${order.uid}`,
                uid: order.uid,
                orderId: order.orderId,
                paymentId,
                planId: rec.sub.planId,
                type: 'subscription_cancelled',
                amount: FREE_DAILY_CREDITS,
                forfeitedPaidCredits,
                balanceAfter: rec.wallet.availableCredits,
                periodKey: todayKolkata,
                reason: `Subscription cancelled/refunded (${forfeitedPaidCredits} paid credits forfeited); reverted to Free daily allowance`,
              });

              await saveRedisUserState(
                order.uid,
                rec.wallet,
                rec.sub,
                true,
                true,
                [...rec.txs, cancelTx]
              );
            } else {
              await saveRedisUserState(
                order.uid,
                rec.wallet,
                rec.sub,
                rec.walletDirty,
                rec.subDirty,
                rec.txs
              );
            }
            outcome.refundedOrderId = order.orderId;
          }

          return outcome;
        });
      } catch (err) {
        if (err instanceof BillingError && (err.code === 'REDIS_UNAVAILABLE' || err.code === 'BILLING_BUSY')) {
          await execRedis(['DEL', whKey]).catch(() => {});
        }
        throw err;
      }
    },

    async getSubscriptionStatus(req) {
      const actor = await resolveActor(req, { mintGuestIfMissing: false });
      if (actor.type !== 'user') {
        return { subscription: null, orders: [] };
      }

      if (!hasRedis) {
        return withLocalTransaction((ledger) => {
          const nowMs = nowFn();
          const { wallet, sub } = reconcileLocalState(ledger, actor, nowMs);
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
      }

      return withRedisLocks([`actor:user:${actor.uid}`], async () => {
        const nowMs = nowFn();
        const { wallet, sub, walletDirty, subDirty, txs } = await loadRedisUserState(actor.uid, nowMs);
        await saveRedisUserState(actor.uid, wallet, sub, walletDirty, subDirty, txs);

        const rawOrderIds = await execRedis(['LRANGE', keys.userOrders(actor.uid), '0', '14']);
        const orderIds = Array.isArray(rawOrderIds)
          ? [...new Set(rawOrderIds.filter((id) => typeof id === 'string' && id.trim()))]
          : [];
        const orders = (
          await Promise.all(
            orderIds.map(async (id) => safeJsonParse(await execRedis(['GET', keys.order(id)])))
          )
        )
          .filter(Boolean)
          .sort((a, b) => b.createdAtMs - a.createdAtMs);

        return {
          wallet: formatWalletView(wallet, sub, nowMs),
          subscription: sub,
          orders,
        };
      });
    },

    /**
     * Read-only Premium subscription verification for external microservices (e.g. HostStack TTS).
     * Never mints guest sessions, never acquires wallet locks, never deducts credits,
     * and never mutates Redis wallet or subscription records.
     */
    async verifyActiveSubscription(req) {
      const user = await verifyFirebaseBearerRequest(req);
      assertStorageReady();
      const nowMs = nowFn();

      let sub = null;
      if (hasRedis) {
        const rawSub = await execRedis(['GET', keys.userSub(user.uid)]);
        sub = safeJsonParse(rawSub);
      } else {
        const diskLedger = ensureLocalLedgerLoaded();
        sub =
          (diskLedger.subscriptions && diskLedger.subscriptions[user.uid]) ||
          (localLedgerCache.subscriptions && localLedgerCache.subscriptions[user.uid]) ||
          null;
      }

      if (!sub || typeof sub !== 'object') {
        return {
          active: false,
          found: false,
          uid: user.uid,
          planId: null,
          status: 'none',
          expiresAtMs: null,
          expiresAtIso: null,
          reason: 'no_subscription',
        };
      }

      const subUid = typeof sub.uid === 'string' ? sub.uid.trim() : '';
      if (!subUid || subUid !== user.uid) {
        return {
          active: false,
          found: false,
          uid: user.uid,
          planId: null,
          status: 'uid_mismatch',
          expiresAtMs: null,
          expiresAtIso: null,
          reason: 'uid_mismatch',
        };
      }

      const planId = typeof sub.planId === 'string' ? sub.planId : '';
      const isSupportedPaidPlan = planId === 'monthly' || planId === 'yearly';
      const expiresAtMs = Number(sub.expiresAtMs);
      const hasValidExpiry = Number.isFinite(expiresAtMs) && expiresAtMs > 0;
      const rawStatus = typeof sub.status === 'string' ? sub.status : 'none';

      let status = rawStatus;
      let active = false;
      let reason = 'inactive_status';

      if (rawStatus === 'cancelled') {
        status = 'cancelled';
        reason = 'cancelled';
      } else if (rawStatus === 'expired' || !hasValidExpiry || expiresAtMs <= nowMs) {
        status = 'expired';
        reason = 'expired';
      } else if (rawStatus !== 'active') {
        reason = 'inactive_status';
      } else if (!isSupportedPaidPlan) {
        reason = 'unsupported_plan';
      } else {
        status = 'active';
        active = true;
        reason = 'active';
      }

      return {
        active,
        found: true,
        uid: user.uid,
        planId: isSupportedPaidPlan ? planId : null,
        status,
        expiresAtMs: hasValidExpiry ? expiresAtMs : null,
        expiresAtIso: hasValidExpiry ? new Date(expiresAtMs).toISOString() : null,
        reason,
      };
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
  const rawWebhook = expressLib.raw({
    type: ['application/json', 'application/*+json', 'text/plain'],
    limit: '1mb',
  });

  // Raw-body Razorpay webhook route MUST be registered before global express.json()
  app.post('/api/razorpay/webhook', rawWebhook, async (req, res) => {
    try {
      const signature = String(req.headers['x-razorpay-signature'] || '');
      const eventId = String(req.headers['x-razorpay-event-id'] || '');
      const rawBody = Buffer.isBuffer(req.body)
        ? req.body
        : Buffer.isBuffer(req.rawBody)
          ? req.rawBody
          : typeof req.body === 'string'
            ? Buffer.from(req.body, 'utf8')
            : Buffer.from(JSON.stringify(req.body || {}), 'utf8');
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
