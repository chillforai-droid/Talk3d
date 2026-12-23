import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __notifDirname = path.dirname(fileURLToPath(import.meta.url));
const KOLKATA_TZ = 'Asia/Kolkata';
const GOOGLE_CERTS_URL =
  'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com';
const MAX_TOKENS_PER_USER = 5;
const REDIS_USERS_SET_KEY = 'talk3d:notif:users';
const REDIS_USER_PREFIX = 'talk3d:notif:user:';
const LOCAL_STORE_FILENAME = 'notifications.json';

export const MORNING_MESSAGES = [
  {
    id: 'm1',
    title: 'सुबह 6:00 AM — आज का वायरल 3D Reel आइडिया',
    body: 'Raja Rooster या Chintu Goat के साथ 15-सेकंड का मज़ेदार गुड मॉर्निंग डायलॉग बनाओ!',
    url: '/studio',
  },
  {
    id: 'm2',
    title: 'Good Morning Creator! Story Mode Ready',
    body: 'गाँव के चबूतरे और ट्रैक्टर के साथ आज की नई कार्टून कहानी रिकॉर्ड करो।',
    url: '/story',
  },
  {
    id: 'm3',
    title: 'नई सुबह, नया 3D Avatar!',
    body: 'अपनी कोई भी फोटो या कार्टून अपलोड करके सेकंडों में बोलता हुआ 3D मॉडल बनाओ।',
    url: '/image-to-3d',
  },
  {
    id: 'm4',
    title: 'सुबह का कॉमेडी डुएट चैलेंज',
    body: '2-Model Duet में दो जानवरों की मज़ेदार नोक-झोंक बनाकर Shorts पर डालो।',
    url: '/studio',
  },
];

export const EVENING_MESSAGES = [
  {
    id: 'e1',
    title: 'शाम 6:00 PM — प्राइम टाइम Reel का समय!',
    body: 'अभी 15-सेकंड का 3D डांस या डायलॉग वीडियो बनाओ — शाम को सबसे ज़्यादा व्यूज़ मिलते हैं।',
    url: '/motion-mimic',
  },
  {
    id: 'e2',
    title: 'Evening Story Time on TALK3D',
    body: 'AI Hindi Voice के साथ आज की मोरल या कॉमेडी 3D स्टोरी तैयार करो।',
    url: '/story',
  },
  {
    id: 'e3',
    title: 'आज का बोलता हुआ 3D Snake या Cat Try किया?',
    body: 'Studio खोलो, Voice Effect चुनो और तुरंत HD वीडियो प्रीव्यू देखो।',
    url: '/studio',
  },
  {
    id: 'e4',
    title: 'क्रिएटर रिमाइंडर: आज का Shorts बाकी है!',
    body: '5 मिनट में लिप-सिंक वीडियो बनाओ और Instagram Reels / YouTube Shorts पर शेयर करो।',
    url: '/studio',
  },
];

export function getKolkataHour(nowMs = Date.now()) {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: KOLKATA_TZ,
    hour: '2-digit',
    hour12: false,
  }).formatToParts(new Date(nowMs));
  const hourStr = parts.find((p) => p.type === 'hour')?.value || '0';
  return Number(hourStr) % 24;
}

export function getKolkataDayOfYear(nowMs = Date.now()) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: KOLKATA_TZ,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date(nowMs));
  const year = Number(parts.find((p) => p.type === 'year')?.value || '2026');
  const month = Number(parts.find((p) => p.type === 'month')?.value || '1');
  const day = Number(parts.find((p) => p.type === 'day')?.value || '1');
  const start = Date.UTC(year, 0, 1);
  const current = Date.UTC(year, month - 1, day);
  return Math.max(0, Math.floor((current - start) / 86400000));
}

export function pickDailyNotification(slot, nowMs = Date.now()) {
  const resolvedSlot = slot === 'morning' || slot === 'evening'
    ? slot
    : getKolkataHour(nowMs) < 12
      ? 'morning'
      : 'evening';
  const pool = resolvedSlot === 'morning' ? MORNING_MESSAGES : EVENING_MESSAGES;
  const idx = getKolkataDayOfYear(nowMs) % pool.length;
  return {
    slot: resolvedSlot,
    ...pool[idx],
  };
}

export function safeInternalUrl(rawUrl) {
  const val = String(rawUrl || '/').trim();
  if (!val.startsWith('/') || val.startsWith('//')) return '/';
  return val.slice(0, 120);
}

export function buildAbsoluteAppUrl(rawPath, env = process.env) {
  const safePath = safeInternalUrl(rawPath);
  const rawBase = String(env.APP_URL || '').trim().replace(/\/+$/, '');
  const base = rawBase.startsWith('https://') ? rawBase : 'https://www.talk3d.online';
  return `${base}${safePath}`;
}

export function isValidFcmToken(token) {
  if (typeof token !== 'string') return false;
  const trimmed = token.trim();
  if (trimmed.length < 20 || trimmed.length > 4096) return false;
  return /^[a-zA-Z0-9_:.\-]+$/.test(trimmed);
}

export function timingSafeSecretMatch(provided, expected) {
  const a = String(provided || '');
  const b = String(expected || '');
  if (!a || !b) return false;
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function loadFirebaseProjectId(env = process.env) {
  const explicit = String(env.FIREBASE_PROJECT_ID || '').trim();
  if (explicit) return explicit;
  const candidates = [
    path.resolve(process.cwd(), 'firebase-applet-config.json'),
    path.resolve(__notifDirname, 'firebase-applet-config.json'),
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
      // Ignore invalid config file
    }
  }
  return '';
}

let cachedCerts = { certs: null, expiresAtMs: 0 };

function decodeBase64Url(segment) {
  const normalized = String(segment || '').replace(/-/g, '+').replace(/_/g, '/');
  const pad = normalized.length % 4 === 0 ? '' : '='.repeat(4 - (normalized.length % 4));
  return Buffer.from(`${normalized}${pad}`, 'base64');
}

async function fetchGooglePublicCerts(forceRefresh = false) {
  const now = Date.now();
  if (!forceRefresh && cachedCerts.certs && now < cachedCerts.expiresAtMs) {
    return cachedCerts.certs;
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 4500);
  try {
    const res = await fetch(GOOGLE_CERTS_URL, { signal: controller.signal });
    if (!res.ok) throw new Error(`Google certs HTTP ${res.status}`);
    const certs = await res.json();
    const cc = String(res.headers.get('cache-control') || '');
    const match = /max-age=(\d+)/i.exec(cc);
    const maxAgeSec = match ? Math.max(60, Number(match[1])) : 3600;
    cachedCerts = { certs, expiresAtMs: now + maxAgeSec * 1000 };
    return certs;
  } finally {
    clearTimeout(timer);
  }
}

async function defaultVerifyIdToken(token, projectId) {
  if (!projectId) throw new Error('Firebase project ID is not configured.');
  const parts = String(token || '').split('.');
  if (parts.length !== 3) throw new Error('Malformed auth token.');
  const [headerB64, payloadB64, sigB64] = parts;
  const header = JSON.parse(decodeBase64Url(headerB64).toString('utf8'));
  const payload = JSON.parse(decodeBase64Url(payloadB64).toString('utf8'));
  if (!header || header.alg !== 'RS256' || typeof header.kid !== 'string' || !header.kid) {
    throw new Error('Unsupported auth token algorithm.');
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
  const sigValid = crypto.verify(
    'RSA-SHA256',
    Buffer.from(`${headerB64}.${payloadB64}`, 'utf8'),
    certPem,
    decodeBase64Url(sigB64)
  );
  if (!sigValid) throw new Error('Invalid Firebase auth token signature.');
  const nowSec = Math.floor(Date.now() / 1000);
  if (payload.aud !== projectId) throw new Error('Token audience mismatch.');
  if (payload.iss !== `https://securetoken.google.com/${projectId}`) {
    throw new Error('Token issuer mismatch.');
  }
  if (typeof payload.exp !== 'number' || payload.exp <= nowSec) {
    throw new Error('Auth token expired.');
  }
  if (typeof payload.iat !== 'number' || payload.iat > nowSec + 300) {
    throw new Error('Auth token issued in the future.');
  }
  const uid = String(payload.sub || payload.user_id || '').trim();
  if (!uid || uid.length > 128 || !/^[a-zA-Z0-9_-]+$/.test(uid)) {
    throw new Error('Invalid user subject.');
  }
  return { uid };
}

function createStore(options = {}) {
  const env = options.env || process.env;
  const redisUrl = String(env.UPSTASH_REDIS_REST_URL || env.KV_REST_API_URL || '').trim().replace(/\/+$/, '');
  const redisToken = String(env.UPSTASH_REDIS_REST_TOKEN || env.KV_REST_API_TOKEN || '').trim();

  if (redisUrl && redisToken && !options.localFilePath) {
    async function redisPipeline(commands) {
      const res = await fetch(`${redisUrl}/pipeline`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${redisToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(commands),
      });
      if (!res.ok) throw new Error(`Upstash Redis HTTP ${res.status}`);
      return res.json();
    }

    return {
      mode: 'upstash-redis',
      async getUserPref(uid) {
        const out = await redisPipeline([['GET', `${REDIS_USER_PREFIX}${uid}`]]);
        const raw = out?.[0]?.result;
        if (!raw) return null;
        try {
          return JSON.parse(raw);
        } catch {
          return null;
        }
      },
      async setUserPref(uid, record) {
        const commands = [['SET', `${REDIS_USER_PREFIX}${uid}`, JSON.stringify(record)]];
        if (record.enabled && record.tokens.length > 0) {
          commands.push(['SADD', REDIS_USERS_SET_KEY, uid]);
        } else {
          commands.push(['SREM', REDIS_USERS_SET_KEY, uid]);
        }
        await redisPipeline(commands);
      },
      async listSubscribedUsers() {
        const setOut = await redisPipeline([['SMEMBERS', REDIS_USERS_SET_KEY]]);
        const uids = Array.isArray(setOut?.[0]?.result) ? setOut[0].result : [];
        if (uids.length === 0) return [];
        const getCmds = uids.map((uid) => ['GET', `${REDIS_USER_PREFIX}${uid}`]);
        const rows = await redisPipeline(getCmds);
        const list = [];
        for (let i = 0; i < uids.length; i++) {
          const raw = rows?.[i]?.result;
          if (!raw) continue;
          try {
            const parsed = JSON.parse(raw);
            if (parsed && parsed.enabled && Array.isArray(parsed.tokens) && parsed.tokens.length > 0) {
              list.push({ uid: String(uids[i]), ...parsed });
            }
          } catch {
            // Skip corrupted row
          }
        }
        return list;
      },
    };
  }

  const dataDir = path.resolve(
    options.dataDir || env.TALK3D_DATA_DIR || path.resolve(process.cwd(), 'data')
  );
  const filePath = options.localFilePath || path.join(dataDir, LOCAL_STORE_FILENAME);

  function readAll() {
    try {
      if (!fs.existsSync(filePath)) return {};
      const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8'));
      return parsed && typeof parsed === 'object' ? parsed : {};
    } catch {
      return {};
    }
  }

  function writeAll(map) {
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    const tmp = `${filePath}.${process.pid}.${Date.now()}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(map, null, 2), { encoding: 'utf8', mode: 0o600 });
    fs.renameSync(tmp, filePath);
  }

  return {
    mode: 'local-file',
    async getUserPref(uid) {
      const all = readAll();
      return all[uid] || null;
    },
    async setUserPref(uid, record) {
      const all = readAll();
      all[uid] = record;
      writeAll(all);
    },
    async listSubscribedUsers() {
      const all = readAll();
      return Object.entries(all)
        .filter(([, rec]) => rec && rec.enabled && Array.isArray(rec.tokens) && rec.tokens.length > 0)
        .map(([uid, rec]) => ({ uid, ...rec }));
    },
  };
}

export function parseServiceAccountEnv(env = process.env) {
  const rawJson = String(env.FIREBASE_SERVICE_ACCOUNT_JSON || '').trim();
  const rawB64 = String(env.FIREBASE_SERVICE_ACCOUNT_BASE64 || '').trim();
  let candidate = '';
  if (rawJson) {
    candidate = rawJson;
  } else if (rawB64) {
    try {
      candidate = Buffer.from(rawB64, 'base64').toString('utf8').trim();
    } catch {
      return null;
    }
  } else {
    return null;
  }

  let parsed;
  try {
    parsed = JSON.parse(candidate);
  } catch {
    return null;
  }
  if (!parsed || typeof parsed !== 'object') return null;

  const projectId = String(parsed.project_id || parsed.projectId || '').trim();
  const clientEmail = String(parsed.client_email || parsed.clientEmail || '').trim();
  const rawKey = String(parsed.private_key || parsed.privateKey || '');
  const privateKey = rawKey.includes('\\n') ? rawKey.replace(/\\n/g, '\n') : rawKey;

  if (!projectId || !clientEmail || !privateKey.includes('BEGIN PRIVATE KEY')) {
    return null;
  }

  return {
    projectId,
    clientEmail,
    privateKey,
  };
}

async function defaultSendMulticast({ projectId, tokens, payload, env = process.env }) {
  const [{ getApps, initializeApp, cert, applicationDefault }, { getMessaging }] = await Promise.all([
    import('firebase-admin/app'),
    import('firebase-admin/messaging'),
  ]);
  const sa = parseServiceAccountEnv(env);
  const resolvedProjectId = sa?.projectId || projectId;
  const appName = sa
    ? `talk3d-fcm-sa-${resolvedProjectId}`
    : `talk3d-fcm-${resolvedProjectId}`;
  const existing = getApps().find((a) => a.name === appName);
  const app =
    existing ||
    initializeApp(
      {
        projectId: resolvedProjectId,
        credential: sa ? cert(sa) : applicationDefault(),
      },
      appName
    );
  const messaging = getMessaging(app);
  const safePath = safeInternalUrl(payload.url);
  const absoluteLink = buildAbsoluteAppUrl(safePath, env);
  return messaging.sendEachForMulticast({
    tokens,
    notification: {
      title: payload.title,
      body: payload.body,
    },
    data: {
      url: safePath,
      slot: String(payload.slot || 'daily'),
      messageId: String(payload.id || 'daily'),
    },
    webpush: {
      headers: {
        Urgency: 'high',
      },
      fcmOptions: {
        link: absoluteLink,
      },
      notification: {
        title: payload.title,
        body: payload.body,
        icon: '/favicon.svg',
        badge: '/favicon.svg',
        tag: `talk3d-daily-${payload.slot || 'daily'}`,
      },
    },
  });
}

function extractBearerToken(req) {
  const raw = String(req?.headers?.authorization || '').trim();
  const match = /^Bearer\s+(.+)$/i.exec(raw);
  return match ? match[1].trim() : '';
}

function extractCronSecret(req) {
  const bearer = extractBearerToken(req);
  if (bearer) return bearer;
  return String(req?.headers?.['x-cron-secret'] || '').trim();
}

export function createNotificationsEngine(options = {}) {
  const env = options.env || process.env;
  const projectId = options.projectId || loadFirebaseProjectId(env);
  const store = options.store || createStore({ ...options, env });
  const verifyIdToken = options.verifyIdToken || ((token) => defaultVerifyIdToken(token, projectId));
  const sendMulticast = options.sendMulticast || defaultSendMulticast;

  const testCooldownByUid = new Map();
  const TEST_COOLDOWN_MS = 30_000;

  function hasServerFcmCredentials() {
    if (typeof options.sendMulticast === 'function') return true;
    return Boolean(
      parseServiceAccountEnv(env) ||
        String(env.GOOGLE_APPLICATION_CREDENTIALS || '').trim() ||
        String(env.FIREBASE_ADMIN_ENABLED || '').trim() === 'true'
    );
  }

  async function requireAuthUid(req) {
    const token = extractBearerToken(req);
    if (!token) {
      const err = new Error('Sign in required to manage daily notifications.');
      err.status = 401;
      throw err;
    }
    try {
      const decoded = await verifyIdToken(token);
      if (!decoded || !decoded.uid) throw new Error('Missing user ID.');
      return String(decoded.uid);
    } catch {
      const err = new Error('Invalid or expired sign-in token.');
      err.status = 401;
      throw err;
    }
  }

  return {
    storageMode: store.mode,
    projectId,
    async getStatus(req) {
      const uid = await requireAuthUid(req);
      const pref = await store.getUserPref(uid);
      const tokenCount = Array.isArray(pref?.tokens) ? pref.tokens.length : 0;
      return {
        enabled: Boolean(pref?.enabled),
        hasToken: tokenCount > 0,
        deviceCount: tokenCount,
        updatedAtMs: typeof pref?.updatedAtMs === 'number' ? pref.updatedAtMs : null,
        fcmServerReady: hasServerFcmCredentials(),
        morningTimeIst: '06:00',
        eveningTimeIst: '18:00',
      };
    },
    async updatePreferences(req, body = {}) {
      const uid = await requireAuthUid(req);
      const enabled = Boolean(body.enabled);
      const existing = (await store.getUserPref(uid)) || {
        enabled: false,
        tokens: [],
        updatedAtMs: 0,
      };
      let tokens = Array.isArray(existing.tokens)
        ? existing.tokens.filter((t) => isValidFcmToken(t))
        : [];

      if (typeof body.removeToken === 'string' && body.removeToken.trim()) {
        const drop = body.removeToken.trim();
        tokens = tokens.filter((t) => t !== drop);
      }

      if (typeof body.token === 'string' && body.token.trim()) {
        const candidate = body.token.trim();
        if (!isValidFcmToken(candidate)) {
          const err = new Error('Invalid push notification token format.');
          err.status = 400;
          throw err;
        }
        tokens = [candidate, ...tokens.filter((t) => t !== candidate)].slice(0, MAX_TOKENS_PER_USER);
      }

      const nextRecord = {
        enabled,
        tokens: enabled ? tokens : body.clearTokens ? [] : tokens,
        updatedAtMs: Date.now(),
      };
      await store.setUserPref(uid, nextRecord);
      return {
        enabled: nextRecord.enabled,
        hasToken: nextRecord.tokens.length > 0,
        deviceCount: nextRecord.tokens.length,
        updatedAtMs: nextRecord.updatedAtMs,
        fcmServerReady: hasServerFcmCredentials(),
      };
    },
    async sendTestToUser(req) {
      const uid = await requireAuthUid(req);
      const now = Date.now();
      const lastSentAt = testCooldownByUid.get(uid) || 0;
      if (now - lastSentAt < TEST_COOLDOWN_MS) {
        const retrySec = Math.ceil((TEST_COOLDOWN_MS - (now - lastSentAt)) / 1000);
        return {
          status: 429,
          body: {
            ok: false,
            code: 'RATE_LIMITED',
            error: `Please wait ${retrySec}s before sending another test notification.`,
          },
        };
      }

      const pref = await store.getUserPref(uid);
      const tokens = Array.isArray(pref?.tokens)
        ? pref.tokens.filter((t) => isValidFcmToken(t))
        : [];
      if (tokens.length === 0) {
        return {
          status: 400,
          body: {
            ok: false,
            code: 'NO_DEVICE_TOKEN',
            error:
              'No device push token is registered yet. Make sure VITE_FIREBASE_VAPID_KEY is set and turn notifications OFF then ON again.',
          },
        };
      }

      if (!hasServerFcmCredentials()) {
        return {
          status: 503,
          body: {
            ok: false,
            code: 'FCM_ADMIN_NOT_CONFIGURED',
            error:
              'Server FCM sending is not configured yet (set FIREBASE_SERVICE_ACCOUNT_JSON, FIREBASE_SERVICE_ACCOUNT_BASE64, or GOOGLE_APPLICATION_CREDENTIALS on a user-owned Firebase project).',
          },
        };
      }

      testCooldownByUid.set(uid, now);
      const payload = {
        id: 'test',
        slot: 'test',
        title: 'TALK3D Test Notification',
        body: 'बधाई! आपके डिवाइस पर नोटिफिकेशन सही से आ रहे हैं।',
        url: '/dashboard',
      };
      let resp;
      try {
        resp = await sendMulticast({
          projectId,
          tokens,
          payload,
          env,
        });
      } catch (err) {
        const code = String(err?.code || 'unknown');
        return {
          status: 502,
          body: {
            ok: false,
            sent: 0,
            failed: tokens.length,
            pruned: 0,
            errorCodes: { [code]: tokens.length },
            code: 'FCM_DELIVERY_FAILED',
            error:
              code === 'app/invalid-credential'
                ? 'Push delivery failed (app/invalid-credential): set valid FIREBASE_SERVICE_ACCOUNT_JSON or FIREBASE_SERVICE_ACCOUNT_BASE64 in your hosting environment variables for your Firebase project.'
                : `Push delivery failed (${code}).`,
          },
        };
      }

      const sent = Number(resp?.successCount || 0);
      const failed = Number(resp?.failureCount || 0);
      const errorCodes = {};
      const deadSet = new Set();
      const responses = Array.isArray(resp?.responses) ? resp.responses : [];
      for (let j = 0; j < responses.length; j++) {
        const item = responses[j];
        if (!item?.success) {
          const code = String(item?.error?.code || 'unknown');
          errorCodes[code] = (errorCodes[code] || 0) + 1;
          if (
            code === 'messaging/registration-token-not-registered' ||
            code === 'messaging/invalid-registration-token'
          ) {
            deadSet.add(tokens[j]);
          }
        }
      }
      if (deadSet.size > 0 && pref) {
        const kept = tokens.filter((t) => !deadSet.has(t));
        await store.setUserPref(uid, {
          ...pref,
          tokens: kept,
          updatedAtMs: Date.now(),
        });
      }

      return {
        status: sent > 0 ? 200 : 502,
        body: {
          ok: sent > 0,
          sent,
          failed,
          pruned: deadSet.size,
          errorCodes,
          ...(sent === 0
            ? {
                code: 'FCM_DELIVERY_FAILED',
                error: errorCodes['app/invalid-credential']
                  ? 'Push delivery failed (app/invalid-credential): set valid FIREBASE_SERVICE_ACCOUNT_JSON or FIREBASE_SERVICE_ACCOUNT_BASE64 in your hosting environment variables for your Firebase project.'
                  : `Push delivery failed (${Object.keys(errorCodes).join(', ') || 'unknown'}).`,
              }
            : {}),
        },
      };
    },
    async dispatchDaily(req, { slot } = {}) {
      const expectedSecret = String(env.CRON_SECRET || '').trim();
      if (!expectedSecret) {
        return {
          status: 503,
          body: {
            ok: false,
            error: 'CRON_SECRET is not configured on the server.',
            code: 'CRON_SECRET_MISSING',
          },
        };
      }
      const providedSecret = extractCronSecret(req);
      if (!timingSafeSecretMatch(providedSecret, expectedSecret)) {
        return {
          status: 401,
          body: {
            ok: false,
            error: 'Unauthorized cron request.',
            code: 'INVALID_CRON_SECRET',
          },
        };
      }

      const payload = pickDailyNotification(slot);
      const subscribers = await store.listSubscribedUsers();
      const tokenOwners = [];
      for (const user of subscribers) {
        for (const token of user.tokens || []) {
          if (isValidFcmToken(token)) {
            tokenOwners.push({ uid: user.uid, token });
          }
        }
      }

      if (!hasServerFcmCredentials()) {
        return {
          status: 503,
          body: {
            ok: false,
            code: 'FCM_ADMIN_NOT_CONFIGURED',
            error:
              'Server FCM sending requires a user-owned Firebase project with Admin IAM credentials (FIREBASE_SERVICE_ACCOUNT_JSON, FIREBASE_SERVICE_ACCOUNT_BASE64, or GOOGLE_APPLICATION_CREDENTIALS).',
            slot: payload.slot,
            subscriberUsers: subscribers.length,
            attempted: tokenOwners.length,
            sent: 0,
            failed: 0,
          },
        };
      }

      if (tokenOwners.length === 0) {
        return {
          status: 200,
          body: {
            ok: true,
            slot: payload.slot,
            messageId: payload.id,
            subscriberUsers: subscribers.length,
            attempted: 0,
            sent: 0,
            failed: 0,
            pruned: 0,
          },
        };
      }

      let sent = 0;
      let failed = 0;
      const errorCodes = {};
      const deadByUser = new Map();
      const BATCH_SIZE = 500;

      for (let i = 0; i < tokenOwners.length; i += BATCH_SIZE) {
        const batch = tokenOwners.slice(i, i + BATCH_SIZE);
        const batchTokens = batch.map((x) => x.token);
        const resp = await sendMulticast({
          projectId,
          tokens: batchTokens,
          payload,
          env,
        });
        sent += Number(resp?.successCount || 0);
        failed += Number(resp?.failureCount || 0);

        const responses = Array.isArray(resp?.responses) ? resp.responses : [];
        for (let j = 0; j < responses.length; j++) {
          const item = responses[j];
          if (!item?.success) {
            const code = String(item?.error?.code || 'unknown');
            errorCodes[code] = (errorCodes[code] || 0) + 1;
            if (
              code === 'messaging/registration-token-not-registered' ||
              code === 'messaging/invalid-registration-token'
            ) {
              const owner = batch[j];
              if (!deadByUser.has(owner.uid)) deadByUser.set(owner.uid, new Set());
              deadByUser.get(owner.uid).add(owner.token);
            }
          }
        }
      }

      let pruned = 0;
      for (const [uid, deadSet] of deadByUser.entries()) {
        const existing = await store.getUserPref(uid);
        if (!existing) continue;
        const kept = (existing.tokens || []).filter((t) => !deadSet.has(t));
        pruned += (existing.tokens || []).length - kept.length;
        await store.setUserPref(uid, {
          ...existing,
          tokens: kept,
          updatedAtMs: Date.now(),
        });
      }

      if (failed > 0) {
        console.warn('[notifications] Daily push failures:', JSON.stringify(errorCodes));
      }

      return {
        status: 200,
        body: {
          ok: true,
          slot: payload.slot,
          messageId: payload.id,
          subscriberUsers: subscribers.length,
          attempted: tokenOwners.length,
          sent,
          failed,
          pruned,
          ...(failed > 0 ? { errorCodes } : {}),
        },
      };
    },
  };
}

export function registerNotificationRoutes(app, notificationsEngine, expressLib) {
  const jsonSmall = expressLib.json({ limit: '32kb' });

  app.get('/api/notifications/status', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    try {
      const data = await notificationsEngine.getStatus(req);
      res.status(200).json(data);
    } catch (err) {
      const status = Number(err?.status) || 500;
      res.status(status).json({
        error: status === 401 ? err.message : 'Could not load notification preferences.',
      });
    }
  });

  app.post('/api/notifications/preferences', jsonSmall, async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    try {
      const body = req.body && typeof req.body === 'object' ? req.body : {};
      const data = await notificationsEngine.updatePreferences(req, body);
      res.status(200).json(data);
    } catch (err) {
      const status = Number(err?.status) || 500;
      res.status(status).json({
        error: status < 500 ? err.message : 'Could not save notification preferences.',
      });
    }
  });

  app.post('/api/notifications/test', jsonSmall, async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    try {
      const result = await notificationsEngine.sendTestToUser(req);
      res.status(result.status).json(result.body);
    } catch (err) {
      const status = Number(err?.status) || 500;
      res.status(status).json({
        ok: false,
        error: status < 500 ? err.message : 'Could not send test notification.',
      });
    }
  });

  app.post('/api/cron/daily-notifications', jsonSmall, async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    try {
      const querySlot = typeof req.query?.slot === 'string' ? req.query.slot.trim().toLowerCase() : '';
      const bodySlot = typeof req.body?.slot === 'string' ? req.body.slot.trim().toLowerCase() : '';
      const slot = querySlot || bodySlot || undefined;
      const result = await notificationsEngine.dispatchDaily(req, { slot });
      res.status(result.status).json(result.body);
    } catch (err) {
      console.error(
        '[notifications] Cron dispatch error:',
        err instanceof Error ? err.message : String(err)
      );
      res.status(500).json({
        ok: false,
        error: 'Daily notification dispatch failed.',
      });
    }
  });
}
