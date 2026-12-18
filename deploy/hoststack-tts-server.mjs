import 'dotenv/config';
import express from 'express';
import crypto from 'node:crypto';
import fsSync from 'node:fs';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

const billingModuleUrl = fsSync.existsSync(new URL('./server-billing.mjs', import.meta.url))
  ? './server-billing.mjs'
  : '../server-billing.mjs';
const { createBillingEngine } = await import(billingModuleUrl);

// Supported voices are deliberately allow-listed; clients cannot request arbitrary voice IDs.
export const TTS_VOICES = [
  { id: 'hi-IN-MadhurNeural', name: 'Madhur', language: 'Hindi', languageCode: 'hi-IN', gender: 'Male' },
  { id: 'hi-IN-SwaraNeural', name: 'Swara', language: 'Hindi', languageCode: 'hi-IN', gender: 'Female' },
  { id: 'en-IN-PrabhatNeural', name: 'Prabhat', language: 'English (India)', languageCode: 'en-IN', gender: 'Male' },
  { id: 'en-IN-NeerjaNeural', name: 'Neerja', language: 'English (India)', languageCode: 'en-IN', gender: 'Female' },
  { id: 'en-US-GuyNeural', name: 'Guy', language: 'English (US)', languageCode: 'en-US', gender: 'Male' },
  { id: 'en-US-AriaNeural', name: 'Aria', language: 'English (US)', languageCode: 'en-US', gender: 'Female' },
  { id: 'en-GB-RyanNeural', name: 'Ryan', language: 'English (UK)', languageCode: 'en-GB', gender: 'Male' },
  { id: 'en-GB-SoniaNeural', name: 'Sonia', language: 'English (UK)', languageCode: 'en-GB', gender: 'Female' },
  { id: 'bn-IN-BashkarNeural', name: 'Bashkar', language: 'Bengali', languageCode: 'bn-IN', gender: 'Male' },
  { id: 'bn-IN-TanishaaNeural', name: 'Tanishaa', language: 'Bengali', languageCode: 'bn-IN', gender: 'Female' },
  { id: 'ta-IN-ValluvarNeural', name: 'Valluvar', language: 'Tamil', languageCode: 'ta-IN', gender: 'Male' },
  { id: 'ta-IN-PallaviNeural', name: 'Pallavi', language: 'Tamil', languageCode: 'ta-IN', gender: 'Female' },
  { id: 'te-IN-MohanNeural', name: 'Mohan', language: 'Telugu', languageCode: 'te-IN', gender: 'Male' },
  { id: 'te-IN-ShrutiNeural', name: 'Shruti', language: 'Telugu', languageCode: 'te-IN', gender: 'Female' },
  { id: 'mr-IN-ManoharNeural', name: 'Manohar', language: 'Marathi', languageCode: 'mr-IN', gender: 'Male' },
  { id: 'mr-IN-AarohiNeural', name: 'Aarohi', language: 'Marathi', languageCode: 'mr-IN', gender: 'Female' },
  { id: 'gu-IN-NiranjanNeural', name: 'Niranjan', language: 'Gujarati', languageCode: 'gu-IN', gender: 'Male' },
  { id: 'gu-IN-DhwaniNeural', name: 'Dhwani', language: 'Gujarati', languageCode: 'gu-IN', gender: 'Female' },
  { id: 'ur-PK-AsadNeural', name: 'Asad', language: 'Urdu', languageCode: 'ur-PK', gender: 'Male' },
  { id: 'ur-PK-UzmaNeural', name: 'Uzma', language: 'Urdu', languageCode: 'ur-PK', gender: 'Female' },
];

const voiceMap = new Map(TTS_VOICES.map((v) => [v.id, v]));

async function defaultSynthesizeToFile({ voice, text, ratePercent, pitchHz, volumePercent, timeoutMs, audioPath }) {
  const { EdgeTTS } = await import('node-edge-tts');
  const engine = new EdgeTTS({
    voice: voice.id,
    lang: voice.languageCode,
    outputFormat: 'audio-24khz-96kbitrate-mono-mp3',
    saveSubtitles: true,
    rate: ratePercent,
    pitch: pitchHz,
    volume: volumePercent,
    timeout: timeoutMs,
  });
  await engine.ttsPromise(text, audioPath);
}

export function createTtsApp(options = {}) {
  const env = options.env || process.env;
  const MAX_TEXT_CHARS = Math.max(
    100,
    Math.min(5000, Number(env.TTS_MAX_TEXT_CHARS) || 3000)
  );
  const MAX_CONCURRENT = Math.max(1, Math.min(2, Number(env.TTS_MAX_CONCURRENT) || 1));
  const REQUEST_TIMEOUT_MS = Math.max(
    15000,
    Math.min(90000, Number(env.TTS_TIMEOUT_MS) || 45000)
  );
  const ALLOWED_ORIGINS = (
    env.TTS_ALLOWED_ORIGINS || 'https://talk3d.online,https://www.talk3d.online'
  )
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

  const billing =
    options.billingEngine ||
    createBillingEngine({
      env: {
        ...env,
        TALK3D_REQUIRE_REDIS: env.TALK3D_REQUIRE_REDIS || '1',
      },
    });
  const synthesizeToFile = options.synthesizeToFile || defaultSynthesizeToFile;

  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);

  let activeJobs = 0;
  const ipWindows = new Map();

  app.use((req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Cache-Control', 'no-store');
    const origin = req.headers.origin;
    if (origin && ALLOWED_ORIGINS.includes(origin)) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type');
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
      res.setHeader(
        'Access-Control-Expose-Headers',
        'Content-Type, X-TALK3D-Job-Id, X-TALK3D-Voice'
      );
    }
    if (req.method === 'OPTIONS') return res.sendStatus(204);
    next();
  });

  app.use(express.json({ limit: '64kb', strict: true }));

  function getClientIp(req) {
    return String(req.ip || req.socket?.remoteAddress || 'unknown').slice(0, 100);
  }

  function applyIpLimit(req, res) {
    const now = Date.now();
    const key = getClientIp(req);
    const current = ipWindows.get(key);
    if (!current || now - current.startedAt > 60_000) {
      ipWindows.set(key, { startedAt: now, count: 1 });
      return true;
    }
    if (current.count >= 20) {
      res
        .status(429)
        .json({ error: 'Too many requests. Please wait a minute.', code: 'RATE_LIMITED' });
      return false;
    }
    current.count += 1;
    return true;
  }

  const cleanupTimer = setInterval(() => {
    const cutoff = Date.now() - 120_000;
    for (const [ip, v] of ipWindows) {
      if (v.startedAt < cutoff) ipWindows.delete(ip);
    }
    if (ipWindows.size > 5000) ipWindows.clear();
  }, 60_000);
  if (typeof cleanupTimer.unref === 'function') {
    cleanupTimer.unref();
  }

  function sendAuthError(res, err, requestId) {
    const status = Number(err?.status) || (err?.code === 'UNAUTHORIZED' ? 401 : 503);
    const code = typeof err?.code === 'string' ? err.code : 'AUTH_OR_BILLING_ERROR';
    const message =
      status === 401
        ? 'Please sign in again.'
        : 'Could not verify your Premium subscription. Please try again.';
    res.status(status).json({ error: message, code, requestId });
  }

  async function requirePremium(req, res, next) {
    const requestId = crypto.randomBytes(4).toString('hex');
    const authHeader = String(req.headers.authorization || '');
    const hasBearer = /^Bearer\s+\S+/i.test(authHeader.trim());
    console.log(`[PREMIUM] req=${requestId} check started; bearer=${hasBearer}`);

    try {
      if (!hasBearer) {
        console.log(`[PREMIUM] req=${requestId} denied: missing bearer token`);
        res.status(401).json({
          error: 'Sign in to use Premium Text-to-Speech.',
          code: 'UNAUTHORIZED',
          requestId,
        });
        return;
      }

      // Read-only lookup directly on partitioned Redis key `${prefix}:sub:user:${uid}`
      // Zero wallet mutations, zero credit deductions, zero guest minting.
      const verification = await billing.verifyActiveSubscription(req);
      console.log(
        `[PREMIUM] req=${requestId} lookup complete found=${verification.found} status=${verification.status} plan=${verification.planId || 'none'} active=${verification.active}`
      );

      if (!verification.active) {
        const isExpired = verification.status === 'expired';
        console.log(`[PREMIUM] req=${requestId} denied: ${verification.reason}`);
        res.status(403).json({
          error: isExpired
            ? 'Your TALK3D Premium subscription has expired. Renew your Monthly or Yearly plan to continue.'
            : 'Text-to-Speech is included with an active TALK3D Premium subscription.',
          code: isExpired ? 'SUBSCRIPTION_EXPIRED' : 'PREMIUM_REQUIRED',
          requestId,
        });
        return;
      }

      req.talk3dPremium = {
        uid: verification.uid,
        planId: verification.planId,
        expiresAtMs: verification.expiresAtMs,
        requestId,
      };
      next();
    } catch (err) {
      console.warn(
        `[PREMIUM] req=${requestId} verification error code=${err?.code || 'UNKNOWN'} status=${err?.status || 500}`
      );
      sendAuthError(res, err, requestId);
    }
  }

  app.get('/api/tts/health', (_req, res) => {
    const planConfig = billing.getPublicPlanConfig();
    res.json({
      ok: true,
      service: 'talk3d-tts',
      runtime: 'node',
      ttsProvider: 'edge-tts',
      premiumGate: true,
      maxTextChars: MAX_TEXT_CHARS,
      activeJobs,
      maxConcurrent: MAX_CONCURRENT,
      storageConfigured: planConfig.storageMode === 'upstash-redis',
    });
  });

  app.get('/api/tts/voices', requirePremium, (_req, res) => {
    res.json({ voices: TTS_VOICES });
  });

  app.post('/api/tts/synthesize', requirePremium, async (req, res) => {
    if (!applyIpLimit(req, res)) return;
    if (activeJobs >= MAX_CONCURRENT) {
      res.status(429).json({
        error: 'TTS server is busy. Please retry shortly.',
        code: 'TTS_BUSY',
      });
      return;
    }

    const text = typeof req.body?.text === 'string' ? req.body.text.trim() : '';
    const voiceId = typeof req.body?.voice === 'string' ? req.body.voice : '';
    if (!text) {
      return res.status(400).json({ error: 'Enter text to generate speech.', code: 'EMPTY_TEXT' });
    }
    if (text.length > MAX_TEXT_CHARS) {
      return res.status(413).json({
        error: `Text exceeds the ${MAX_TEXT_CHARS} character limit.`,
        code: 'TEXT_TOO_LONG',
      });
    }
    if (/\u0000/.test(text)) {
      return res
        .status(400)
        .json({ error: 'Text contains unsupported control characters.', code: 'INVALID_TEXT' });
    }

    const voice = voiceMap.get(voiceId);
    if (!voice) {
      return res.status(400).json({ error: 'Selected voice is not supported.', code: 'INVALID_VOICE' });
    }

    const clamp = (v, min, max, fallback) => {
      const n = Number(v);
      return Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : fallback;
    };
    const rate = Math.round(clamp(req.body?.rate, -30, 30, 0));
    const pitch = Math.round(clamp(req.body?.pitch, -20, 20, 0));
    const volume = Math.round(clamp(req.body?.volume, -20, 20, 0));
    const toPercent = (n) => `${n >= 0 ? '+' : ''}${n}%`;

    const jobId = crypto.randomUUID();
    const audioPath = path.join(os.tmpdir(), `talk3d-tts-${jobId}.mp3`);
    const subtitlePath = path.join(os.tmpdir(), `talk3d-tts-${jobId}.json`);
    activeJobs += 1;
    let timeout;

    try {
      await Promise.race([
        synthesizeToFile({
          voice,
          text,
          ratePercent: toPercent(rate),
          pitchHz: `${pitch >= 0 ? '+' : ''}${pitch * 5}Hz`,
          volumePercent: toPercent(volume),
          timeoutMs: REQUEST_TIMEOUT_MS,
          audioPath,
        }),
        new Promise((_, reject) => {
          timeout = setTimeout(
            () => reject(new Error('TTS_TIMEOUT')),
            REQUEST_TIMEOUT_MS + 3000
          );
        }),
      ]);

      const audio = await fs.readFile(audioPath);
      if (!audio.length || audio.length > 12 * 1024 * 1024) {
        throw new Error('INVALID_AUDIO_OUTPUT');
      }

      let subtitles = [];
      try {
        subtitles = JSON.parse(await fs.readFile(subtitlePath, 'utf8'));
      } catch {
        // Optional subtitles
      }

      res.status(200);
      res.setHeader('Content-Type', 'audio/mpeg');
      res.setHeader('Content-Length', String(audio.length));
      res.setHeader('Content-Disposition', `inline; filename="talk3d-${jobId}.mp3"`);
      res.setHeader('X-TALK3D-Job-Id', jobId);
      res.setHeader('X-TALK3D-Voice', voice.id);
      if (subtitles.length) {
        res.setHeader(
          'X-TALK3D-Subtitles',
          Buffer.from(JSON.stringify(subtitles)).toString('base64')
        );
      }
      res.end(audio);
    } catch (err) {
      const timedOut = String(err?.message || '').includes('TIMEOUT');
      console.error(
        '[tts] synthesis failed:',
        timedOut ? 'timeout' : err?.message || 'unknown error'
      );
      if (!res.headersSent) {
        res.status(timedOut ? 504 : 502).json({
          error: timedOut
            ? 'Speech generation timed out. Try shorter text.'
            : 'Speech generation failed. Please try again.',
          code: timedOut ? 'TTS_TIMEOUT' : 'TTS_PROVIDER_ERROR',
        });
      }
    } finally {
      clearTimeout(timeout);
      activeJobs = Math.max(0, activeJobs - 1);
      await Promise.allSettled([fs.unlink(audioPath), fs.unlink(subtitlePath)]);
    }
  });

  app.use((err, _req, res, _next) => {
    console.error('[server] request error:', err?.type || err?.message || 'unknown');
    if (res.headersSent) return;
    res.status(err?.status === 413 ? 413 : 400).json({ error: 'Invalid request.', code: 'BAD_REQUEST' });
  });

  return { app, billing, requestTimeoutMs: REQUEST_TIMEOUT_MS };
}

if (process.env.TALK3D_TTS_NO_AUTOSTART !== '1') {
  const PORT = Number(process.env.SERVER_PORT || process.env.PORT) || 25570;
  const HOST = '0.0.0.0';
  const { app, billing, requestTimeoutMs } = createTtsApp();
  const planConfig = billing.getPublicPlanConfig();

  const server = app.listen(PORT, HOST, () => {
    console.log(`[talk3d-tts] listening on ${HOST}:${PORT}`);
    console.log(
      `[talk3d-tts] premium subscription gate enabled; storageMode=${planConfig.storageMode}; Redis prefix=${process.env.TALK3D_REDIS_PREFIX || 'talk3d:billing:v1'}`
    );
    if (planConfig.storageMode !== 'upstash-redis') {
      console.error(
        '[talk3d-tts] WARNING: UPSTASH_REDIS_REST_URL / UPSTASH_REDIS_REST_TOKEN missing! Premium checks will return 503.'
      );
    }
  });

  server.requestTimeout = requestTimeoutMs + 10000;
  server.headersTimeout = 15000;
  server.keepAliveTimeout = 5000;

  function shutdown(signal) {
    console.log(`[talk3d-tts] ${signal}: shutting down`);
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(1), 10000).unref();
  }
  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}
