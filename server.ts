import 'dotenv/config';
import express, { type NextFunction, type Request, type Response } from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI, Type } from '@google/genai';
import {
  buildCanonicalRobotsTxt,
  buildCanonicalSitemapXml,
  loadSeoManifest,
  renderRouteHtml,
  resolveRouteRecord,
} from './seo-prerender.mjs';
import {
  createBillingEngine,
  registerBillingRoutes,
} from './server-billing.mjs';
import {
  createNotificationsEngine,
  registerNotificationRoutes,
} from './server-notifications.mjs';
import {
  createModelsCatalogEngine,
  registerModelCatalogRoutes,
} from './server-models.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const seoManifest = loadSeoManifest();

const IS_PROD = process.env.NODE_ENV === 'production';
const ENVIRONMENT = process.env.NODE_ENV || 'development';
const PORT = Number(process.env.PORT) || (IS_PROD ? 25570 : 3000);
const HOST = '0.0.0.0';
const DIST_DIR = path.resolve(__dirname, 'dist');
const DIST_INDEX = path.join(DIST_DIR, 'index.html');
const MAX_CONCURRENT_TRANSCRIPTIONS = Math.max(
  1,
  Math.min(4, Number(process.env.MAX_CONCURRENT_TRANSCRIPTIONS) || 2)
);
const MAX_AUDIO_BASE64_CHARS = 14 * 1024 * 1024; // ~10.5 MB raw audio
const MAX_IMAGE_BASE64_CHARS = 7 * 1024 * 1024; // ~5 MB raw image

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);

// Basic protective response headers
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  next();
});

const billingEngine = createBillingEngine();
const notificationsEngine = createNotificationsEngine();
const modelsCatalogEngine = createModelsCatalogEngine();
// Mount Razorpay webhook (raw body), credit wallet / payment routes, notifications, and GitHub model catalog BEFORE global JSON parser
registerBillingRoutes(app, billingEngine, express);
registerNotificationRoutes(app, notificationsEngine, express);
registerModelCatalogRoutes(app, modelsCatalogEngine);

// Keep global JSON limit small for low-RAM production safety
app.use((req, res, next) => {
  if (
    req.path === '/api/transcribe' ||
    req.path === '/api/image-to-3d' ||
    req.path === '/api/razorpay/webhook' ||
    req.path === '/api/notifications/preferences' ||
    req.path === '/api/notifications/test' ||
    req.path === '/api/cron/daily-notifications'
  ) {
    next();
    return;
  }
  express.json({ limit: '1mb' })(req, res, next);
});

const transcribeJsonParser = express.json({ limit: '16mb' });
const imageTo3dJsonParser = express.json({ limit: '8mb' });

let activeTranscriptions = 0;
let activeImageTo3d = 0;
let cachedAiClient: GoogleGenAI | null = null;
let cachedApiKey = '';

function getGeminiClient(): GoogleGenAI | null {
  const key = (process.env.GEMINI_API_KEY || '').trim();
  if (!key) return null;
  if (!cachedAiClient || cachedApiKey !== key) {
    cachedApiKey = key;
    cachedAiClient = new GoogleGenAI({
      apiKey: key,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
  }
  return cachedAiClient;
}

function isFrontendReady(): boolean {
  if (!IS_PROD) return true;
  try {
    return fs.existsSync(DIST_INDEX) && fs.statSync(DIST_INDEX).isFile();
  } catch {
    return false;
  }
}

// Diagnostic health check (never exposes secrets)
app.get('/api/health', async (_req, res) => {
  const planConfig = billingEngine.getPublicPlanConfig() as {
    storageMode: string;
    storagePersistent: boolean;
    razorpayConfigured: boolean;
    razorpayMode: string;
    webhookConfigured: boolean;
  };
  const storageHealth = await (billingEngine as { checkStorageHealth: () => Promise<{ ok: boolean; latencyMs?: number; error?: string | null }> }).checkStorageHealth();
  res.setHeader('Cache-Control', 'no-store');
  res.status(storageHealth.ok ? 200 : 503).json({
    ok: Boolean(storageHealth.ok),
    runtime: 'node-express',
    environment: ENVIRONMENT,
    frontendReady: isFrontendReady(),
    storageMode: planConfig.storageMode,
    storagePersistent: planConfig.storagePersistent,
    storageHealthy: Boolean(storageHealth.ok),
    storageLatencyMs: typeof storageHealth.latencyMs === 'number' ? storageHealth.latencyMs : null,
    storageError: storageHealth.error || null,
    transcriptionConfigured: Boolean((process.env.GEMINI_API_KEY || '').trim()),
    razorpayConfigured: Boolean(planConfig.razorpayConfigured),
    razorpayMode: planConfig.razorpayMode,
    webhookConfigured: Boolean(planConfig.webhookConfigured),
    port: PORT,
    uptimeSec: Math.round(process.uptime()),
  });
});

// Always serve canonical production sitemap and robots.txt (never expose dev/preview/IP hosts)
app.get(['/sitemap.xml', '/sitemap_index.xml'], (_req, res) => {
  const xml = buildCanonicalSitemapXml(seoManifest);
  res
    .status(200)
    .setHeader('Content-Type', 'application/xml; charset=utf-8')
    .setHeader('Cache-Control', 'public, max-age=3600')
    .send(xml);
});

app.get('/robots.txt', (_req, res) => {
  const body = buildCanonicalRobotsTxt(seoManifest);
  res
    .status(200)
    .setHeader('Content-Type', 'text/plain; charset=utf-8')
    .setHeader('Cache-Control', 'public, max-age=3600')
    .send(body);
});

// Server-side automatic subtitle transcription for Hindi, English & multilingual voice recordings
app.post('/api/transcribe', transcribeJsonParser, async (req, res) => {
  if (activeTranscriptions >= MAX_CONCURRENT_TRANSCRIPTIONS) {
    res.status(429).json({
      error: 'Transcription service is busy processing another recording. Please retry in a few seconds.',
    });
    return;
  }

  const ai = getGeminiClient();
  if (!ai) {
    res.status(503).json({
      error:
        'Server transcription key is not configured. Use live microphone captioning or edit subtitles manually.',
    });
    return;
  }

  const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
  let audioBase64 = typeof body.audioBase64 === 'string' ? body.audioBase64.trim() : '';

  if (!audioBase64) {
    res.status(400).json({ error: 'Missing recorded audio payload.' });
    return;
  }

  if (audioBase64.length > MAX_AUDIO_BASE64_CHARS) {
    audioBase64 = '';
    res.status(413).json({ error: 'Audio file is too large for transcription (max ~10 MB).' });
    return;
  }

  const rawMime = typeof body.mimeType === 'string' ? body.mimeType : '';
  const safeMime = /^audio\/[a-zA-Z0-9.+-]+(;.*)?$/.test(rawMime)
    ? rawMime.split(';')[0]
    : 'audio/webm';

  const language = body.language === 'hi' || body.language === 'en' ? body.language : 'auto';
  const langHint =
    language === 'hi'
      ? 'Hindi (Devanagari script if Hindi is spoken, or Hinglish/English exactly as spoken)'
      : language === 'en'
        ? 'English'
        : 'Auto-detect language (Hindi, English, or any spoken language; transcribe in the exact language spoken)';

  const rawDuration = Number(body.durationSec);
  const duration = Number.isFinite(rawDuration) && rawDuration > 0 ? Math.min(180, rawDuration) : 10;

  activeTranscriptions += 1;
  try {
    const response = await ai.models.generateContent({
      model: 'gemini-3.5-transcribe',
      contents: {
        parts: [
          {
            inlineData: {
              mimeType: safeMime,
              data: audioBase64,
            },
          },
          {
            text:
              `Transcribe ONLY the exact words spoken in this ${duration.toFixed(1)}-second voice recording. ` +
              `Language preference: ${langHint}. ` +
              `Do NOT invent, guess, or add words if there is silence or unintelligible noise. If no speech is heard, return an empty transcript and empty segments array. ` +
              `Split the speech into short, readable subtitle segments (max 6-8 words per segment) with accurate startSec and endSec timestamps within [0, ${duration.toFixed(2)}].`,
          },
        ],
      },
      config: {
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            transcript: {
              type: Type.STRING,
              description: 'Exact verbatim transcript of spoken words only.',
            },
            detectedLanguage: {
              type: Type.STRING,
              description: 'ISO language code such as en, hi, or unknown.',
            },
            segments: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  startSec: { type: Type.NUMBER },
                  endSec: { type: Type.NUMBER },
                  text: { type: Type.STRING },
                },
                required: ['startSec', 'endSec', 'text'],
              },
            },
          },
          required: ['transcript', 'segments'],
        },
      },
    });

    // Release large base64 reference promptly
    audioBase64 = '';
    body.audioBase64 = undefined;

    const raw = (response.text ?? '').trim();
    let parsed: {
      transcript?: string;
      detectedLanguage?: string;
      segments?: Array<{ startSec: number; endSec: number; text: string }>;
    } = {};

    try {
      parsed = JSON.parse(raw);
    } catch {
      parsed = {
        transcript: raw,
        detectedLanguage: 'unknown',
        segments: raw ? [{ startSec: 0, endSec: duration, text: raw }] : [],
      };
    }

    const segments = Array.isArray(parsed.segments)
      ? parsed.segments
          .filter((s) => s && typeof s.text === 'string' && s.text.trim().length > 0)
          .slice(0, 200)
          .map((s) => ({
            startSec: Math.max(0, Math.min(duration, Number(s.startSec) || 0)),
            endSec: Math.max(0, Math.min(duration, Number(s.endSec) || duration)),
            text: s.text.trim().slice(0, 300),
          }))
      : [];

    res.json({
      transcript: typeof parsed.transcript === 'string' ? parsed.transcript.trim().slice(0, 5000) : '',
      detectedLanguage: typeof parsed.detectedLanguage === 'string' ? parsed.detectedLanguage : 'unknown',
      segments,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Audio transcription failed.';
    console.error('[api/transcribe] Error:', message);
    res.status(502).json({
      error: 'Audio transcription request failed. You can still edit subtitles manually.',
    });
  } finally {
    activeTranscriptions = Math.max(0, activeTranscriptions - 1);
  }
});

// Server-side Image-to-3D character skeleton, face split & material analysis via Gemini 4 Interactions API
app.post('/api/image-to-3d', imageTo3dJsonParser, async (req, res) => {
  if (activeImageTo3d >= 2) {
    res.status(429).json({
      error: '3D auto-rigging service is busy analyzing another image. Please retry in a few seconds.',
    });
    return;
  }

  const ai = getGeminiClient();
  if (!ai) {
    res.status(503).json({
      error: 'AI vision rigging key is not configured on this server. Using local canvas auto-rigging.',
    });
    return;
  }

  const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
  let imageBase64 = typeof body.imageBase64 === 'string' ? body.imageBase64.trim() : '';

  if (!imageBase64) {
    res.status(400).json({ error: 'Missing uploaded image payload.' });
    return;
  }

  if (imageBase64.length > MAX_IMAGE_BASE64_CHARS) {
    imageBase64 = '';
    res.status(413).json({ error: 'Uploaded image is too large (max 5 MB).' });
    return;
  }

  const rawMime = typeof body.mimeType === 'string' ? body.mimeType.trim().toLowerCase() : '';
  const allowedMimes = new Set(['image/png', 'image/jpeg', 'image/jpg', 'image/webp']);
  if (rawMime && !allowedMimes.has(rawMime)) {
    res.status(400).json({ error: 'Unsupported image format. Please upload PNG, JPEG, or WebP.' });
    return;
  }
  const safeMime = rawMime === 'image/jpg' ? 'image/jpeg' : rawMime || 'image/png';

  const hintName =
    typeof body.hintName === 'string' && body.hintName.trim()
      ? body.hintName.trim().slice(0, 48)
      : 'Character';

  activeImageTo3d += 1;
  const abortController = new AbortController();
  let clientClosed = false;
  res.on('close', () => {
    if (!res.writableEnded) {
      clientClosed = true;
      abortController.abort();
    }
  });
  const timeoutHandle = setTimeout(() => abortController.abort(), 40_000);
  try {
    const interaction = await ai.interactions.create(
      {
        model: 'gemini-3.5-flash-lite',
        input: [
          {
            type: 'image',
            mime_type: safeMime,
            data: imageBase64,
          },
          {
            type: 'text',
            text:
              `Carefully classify and analyze the main subject in this image (hint name: "${hintName}") for accurate 3D character reconstruction.\n` +
              `STEP 1 — SUBJECT CLASSIFICATION (MOST IMPORTANT! NEVER turn animals or objects into humans!):\n` +
              `- Set subjectKind to:\n` +
              `  * "human": ONLY if the main subject is a real human person or human-like avatar/boy/girl/man/woman.\n` +
              `  * "animal": if the main subject is ANY real or cartoon animal, pet, farm animal, wildlife, bird, frog, or snake/reptile. Set species="animal" and pick the closest animalArchetype from ONLY: rooster, hen, goat, parrot, mouse, cat, cow, dog, monkey, lion, elephant, frog, snake. For snakes, cobras, pythons, vipers, or serpents, ALWAYS pick animalArchetype="snake" and set useOriginalCutout=false (extract body/scale color into skinColor and belly/snout color into outfitColor). If the animal is a completely different creature (e.g. shark, bear, fish, dinosaur, eagle, unicorn), ALSO set useOriginalCutout=true so we animate its exact photo instead of a mismatched rig.\n` +
              `  * "object": if the main subject is ANY non-human non-animal thing (car, bike, toy, doll, plush, robot, food, fruit, vegetable, product, logo, tree, plant, building, cartoon mascot, abstract item). Set species="animal", useOriginalCutout=true, and set objectLabel to a short 1-3 word name.\n` +
              `STEP 2 — COORDINATES (0.0 to 1.0 floats, top-left origin):\n` +
              `- subjectBox: tight box around the main subject only (exclude walls/background).\n` +
              `- headBox: VERY TIGHT bounding box ONLY around the bare face (forehead hairline to chin tip, left cheek to right cheek; for animal/object, around its head/face/front center). Exclude background, shirt, hair top, and hat.\n` +
              `- mouthSplitY: vertical position INSIDE headBox (0.58 to 0.85) right between upper & lower lips/beak/jaw.\n` +
              `- eyeY: vertical position INSIDE headBox (0.28 to 0.52) at eye pupils.\n` +
              `STEP 3 — COLORS, GENDER, HAIR, BODY & OUTFIT (CRITICAL FOR HUMANS):\n` +
              `- Extract exact #RRGGBB hex colors ONLY from the subject's skin/fur/surface, hair, beard, outfit top, secondary outfit stripe/trim, accent, pants, eyes, lips, headwear, and shoes.\n` +
              `- GENDER ACCURACY: Detect "female" or "male" strictly from facial structure, hairstyle, bindi, lipstick, makeup, jewelry, earrings, or clothing (saree, lehenga, salwar/kurti, dress, blouse, frock -> "female"). If "female" without an unmistakable beard/moustache, ALWAYS set beardStyle="none", hasBeard=false, hasMoustache=false, feminine hairPreset (long_wavy, long_straight, bob, bun, ponytail, curly), soft jawSquareness (0.10-0.28), browThickness (0.68-0.90).\n` +
              `- REAL 3D OUTFIT MATCH: Set detectedRealOutfitId to the closest match from ONLY: default, kurta-pajama, saree-drape, lehenga-choli, sherwani, denim-hoodie, business-suit, police-uniform, doctor-coat, sports-jersey, farmer-dhoti (use "default" for plain t-shirt, shirt, jacket, casual dress, or non-human).\n` +
              `- FACIAL & BODY LIKENESS: faceShape (oval/round/square/heart/long), hairPreset, beardStyle, jawSquareness (0-1), browThickness (0.65-1.45), noseWidth (0.8-1.3), noseLength (0.8-1.25), lipFullness (0.75-1.4), eyeScale (0.85-1.22), eyeTilt (-0.2 to 0.25), hasGlasses, hasMoustache, hasBeard, outfitType, outfitPattern, sleeveStyle, headwear, bodyBuild (slim/average/athletic/broad), proportions (headScale 0.84-1.08, torsoWidth 0.78-1.30, torsoHeight 0.85-1.22, limbThickness 0.78-1.28), hairStyle, defaultReaction, clean name, and 1-sentence summary.`,
          },
        ],
        system_instruction:
          'You are a strict computer vision classifier and 3D character reconstruction specialist. Never misclassify animals or objects as humans. Respond only with clean JSON matching the requested schema.',
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              name: { type: 'string' },
              subjectKind: { type: 'string', enum: ['human', 'animal', 'object'] },
              objectLabel: { type: 'string' },
              useOriginalCutout: { type: 'boolean' },
              species: { type: 'string', enum: ['human', 'animal'] },
              gender: { type: 'string', enum: ['female', 'male'] },
              animalArchetype: {
                type: 'string',
                enum: [
                  'rooster',
                  'hen',
                  'goat',
                  'parrot',
                  'mouse',
                  'cat',
                  'cow',
                  'dog',
                  'monkey',
                  'lion',
                  'elephant',
                  'frog',
                  'snake',
                  'other',
                ],
              },
              detectedRealOutfitId: {
                type: 'string',
                enum: [
                  'default',
                  'kurta-pajama',
                  'saree-drape',
                  'lehenga-choli',
                  'sherwani',
                  'denim-hoodie',
                  'business-suit',
                  'police-uniform',
                  'doctor-coat',
                  'sports-jersey',
                  'farmer-dhoti',
                ],
              },
              subjectX: { type: 'number' },
              subjectY: { type: 'number' },
              subjectW: { type: 'number' },
              subjectH: { type: 'number' },
              headX: { type: 'number' },
              headY: { type: 'number' },
              headW: { type: 'number' },
              headH: { type: 'number' },
              mouthSplitY: { type: 'number' },
              eyeY: { type: 'number' },
              faceShape: { type: 'string', enum: ['oval', 'round', 'square', 'heart', 'long'] },
              hairPreset: {
                type: 'string',
                enum: [
                  'short_side_part',
                  'quiff',
                  'buzz',
                  'curly',
                  'long_straight',
                  'long_wavy',
                  'bob',
                  'bun',
                  'ponytail',
                  'bald',
                ],
              },
              beardStyle: {
                type: 'string',
                enum: ['none', 'stubble', 'short_beard', 'full_beard', 'goatee'],
              },
              jawSquareness: { type: 'number' },
              browThickness: { type: 'number' },
              noseWidth: { type: 'number' },
              noseLength: { type: 'number' },
              lipFullness: { type: 'number' },
              eyeScale: { type: 'number' },
              eyeTilt: { type: 'number' },
              headScale: { type: 'number' },
              torsoWidth: { type: 'number' },
              torsoHeight: { type: 'number' },
              limbThickness: { type: 'number' },
              skinColor: { type: 'string' },
              hairColor: { type: 'string' },
              beardColor: { type: 'string' },
              outfitColor: { type: 'string' },
              outfitSecondaryColor: { type: 'string' },
              outfitAccent: { type: 'string' },
              pantsColor: { type: 'string' },
              eyeColor: { type: 'string' },
              cheekColor: { type: 'string' },
              shoeColor: { type: 'string' },
              headwearColor: { type: 'string' },
              lipColor: { type: 'string' },
              outfitType: {
                type: 'string',
                enum: ['tshirt', 'hoodie', 'shirt', 'jacket', 'dress', 'suit', 'sportswear', 'kurta'],
              },
              outfitPattern: {
                type: 'string',
                enum: ['solid', 'horizontal_stripes', 'vertical_stripes', 'plaid', 'denim', 'colorblock'],
              },
              sleeveStyle: { type: 'string', enum: ['short', 'long', 'sleeveless'] },
              headwear: {
                type: 'string',
                enum: ['none', 'cap', 'beanie', 'hat', 'helmet', 'hood', 'crown'],
              },
              bodyBuild: {
                type: 'string',
                enum: ['slim', 'average', 'athletic', 'broad'],
              },
              hairStyle: { type: 'string', enum: ['short', 'long', 'bun', 'spiky', 'bald'] },
              hasGlasses: { type: 'boolean' },
              hasMoustache: { type: 'boolean' },
              hasBeard: { type: 'boolean' },
              defaultReaction: {
                type: 'string',
                enum: ['funny', 'sad', 'laughing', 'crying', 'angry', 'love', 'shocked', 'scared', 'party', 'sleepy'],
              },
              summary: { type: 'string' },
            },
            required: [
              'name',
              'subjectKind',
              'species',
              'gender',
              'subjectX',
              'subjectY',
              'subjectW',
              'subjectH',
              'headX',
              'headY',
              'headW',
              'headH',
              'mouthSplitY',
              'eyeY',
              'skinColor',
              'outfitColor',
              'hairColor',
            ],
          },
        },
      },
      { signal: abortController.signal }
    );

    imageBase64 = '';
    body.imageBase64 = undefined;

    const rawText = (interaction.output_text ?? '').trim();
    if (!rawText) {
      throw new Error('Empty vision response from Gemini.');
    }

    const parsed = JSON.parse(rawText) as Record<string, unknown>;
    if (!clientClosed && !res.headersSent) {
      res.json({ rigSpec: parsed });
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Image-to-3D AI analysis failed.';
    if (clientClosed || res.headersSent || res.writableEnded) {
      return;
    }
    const isAbortOrTimeout =
      abortController.signal.aborted ||
      (err instanceof Error && err.name === 'AbortError') ||
      /abort|timed?\s*out/i.test(message);

    if (isAbortOrTimeout) {
      console.warn('[api/image-to-3d] Timed out or cancelled, falling back to on-device rigging.');
      res.status(200).json({
        rigSpec: null,
        timedOut: true,
        notice: 'AI Vision took too long — created 3D rig using fast on-device portrait & outfit analyzer.',
      });
    } else {
      console.warn('[api/image-to-3d] Fallback:', message);
      res.status(200).json({
        rigSpec: null,
        notice: 'AI image analysis busy — created 3D rig using fast on-device analyzer.',
      });
    }
  } finally {
    clearTimeout(timeoutHandle);
    activeImageTo3d = Math.max(0, activeImageTo3d - 1);
  }
});

// Unmatched /api routes always return clean JSON 404
app.use('/api', (_req, res) => {
  res.status(404).json({ error: 'API endpoint not found.' });
});

function renderMissingFrontendHtml(): string {
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>TALK3D — Production Build Missing</title>
  <style>
    body{margin:0;font-family:system-ui,-apple-system,sans-serif;background:#0f172a;color:#f8fafc;display:flex;min-height:100vh;align-items:center;justify-content:center;padding:24px}
    .card{max-width:540px;background:#1e293b;border:1px solid #334155;border-radius:16px;padding:28px;line-height:1.6}
    h1{margin:0 0 12px;font-size:20px;color:#fb7185}
    code{background:#0f172a;padding:2px 6px;border-radius:6px;font-size:13px;color:#38bdf8}
    p{margin:8px 0;color:#cbd5e1;font-size:14px}
  </style>
</head>
<body>
  <div class="card">
    <h1>TALK3D Frontend Build Not Found</h1>
    <p>The Express backend is running normally, but <code>dist/index.html</code> is missing on this server.</p>
    <p>Build the frontend in GitHub Actions (never on a 1 GB RAM server) and upload the generated <code>dist/</code> folder.</p>
    <p>Check backend status at <code>/api/health</code>.</p>
  </div>
</body>
</html>`;
}

async function startServer() {
  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'custom',
    });
    app.use(vite.middlewares);

    // Serve crawler-ready route-specific HTML with accurate 200 / 404 HTTP status codes
    app.get('*', async (req, res, next) => {
      try {
        const hasFileExtension = /\.[a-zA-Z0-9]{1,8}$/.test(req.path);
        if (hasFileExtension && req.path !== '/index.html') {
          res.status(404).type('text/plain').send('Asset not found.');
          return;
        }
        const rawTemplate = fs.readFileSync(path.resolve(__dirname, 'index.html'), 'utf8');
        const routePath = req.path === '/index.html' ? '/' : req.path;
        const rendered = renderRouteHtml(rawTemplate, routePath, seoManifest);
        const transformedHtml = await vite.transformIndexHtml(req.originalUrl, rendered.html);

        if (rendered.route?.robots?.includes('noindex')) {
          res.setHeader('X-Robots-Tag', rendered.route.robots);
        }
        res.setHeader('Cache-Control', 'no-cache');
        res.status(rendered.status).type('text/html; charset=utf-8').send(transformedHtml);
      } catch (err) {
        next(err);
      }
    });
  } else {
    app.use(
      '/assets',
      express.static(path.join(DIST_DIR, 'assets'), {
        maxAge: '1y',
        immutable: true,
        fallthrough: true,
      })
    );
    app.use(
      express.static(DIST_DIR, {
        index: false,
        redirect: false,
        maxAge: '1h',
        fallthrough: true,
      })
    );
    app.get('*', (req, res) => {
      const hasFileExtension = /\.[a-zA-Z0-9]{1,8}$/.test(req.path);
      if (hasFileExtension && req.path !== '/index.html') {
        res.status(404).type('text/plain').send('Asset not found.');
        return;
      }
      if (!isFrontendReady()) {
        if (req.accepts(['html', 'json']) === 'json') {
          res.status(503).json({
            ok: false,
            error: 'Frontend production build (dist/index.html) is missing on this server.',
          });
          return;
        }
        res.status(503).type('text/html').send(renderMissingFrontendHtml());
        return;
      }

      const routePath = req.path === '/index.html' ? '/' : req.path;
      const resolved = resolveRouteRecord(routePath, seoManifest);
      if (resolved.route?.robots?.includes('noindex')) {
        res.setHeader('X-Robots-Tag', resolved.route.robots);
      }
      res.setHeader('Cache-Control', 'no-cache');

      if (resolved.isNotFound) {
        const notFoundFile = path.join(DIST_DIR, '404.html');
        if (fs.existsSync(notFoundFile)) {
          res.status(404).sendFile(notFoundFile);
          return;
        }
        const baseTemplate = fs.readFileSync(DIST_INDEX, 'utf8');
        const rendered = renderRouteHtml(baseTemplate, routePath, seoManifest);
        res.status(404).type('text/html; charset=utf-8').send(rendered.html);
        return;
      }

      const targetFile =
        resolved.route.path === '/'
          ? DIST_INDEX
          : path.join(DIST_DIR, resolved.route.path.replace(/^\/+/, ''), 'index.html');

      if (fs.existsSync(targetFile)) {
        res.status(200).sendFile(targetFile);
        return;
      }

      const baseTemplate = fs.readFileSync(DIST_INDEX, 'utf8');
      const rendered = renderRouteHtml(baseTemplate, routePath, seoManifest);
      res.status(rendered.status).type('text/html; charset=utf-8').send(rendered.html);
    });
  }

  // Express error handling middleware
  app.use((err: { type?: string; status?: number; message?: string }, _req: Request, res: Response, _next: NextFunction) => {
    if (err && (err.type === 'entity.too.large' || err.status === 413)) {
      res.status(413).json({ error: 'Request payload is too large.' });
      return;
    }
    if (err && err.type === 'entity.parse.failed') {
      res.status(400).json({ error: 'Invalid JSON request payload.' });
      return;
    }
    console.error('[server] Unhandled middleware error:', err?.message || String(err));
    if (!res.headersSent) {
      res.status(500).json({ error: 'Internal server error.' });
    }
  });

  const server = app.listen(PORT, HOST, () => {
    console.log(
      `TALK3D server listening on http://${HOST}:${PORT} (env=${ENVIRONMENT}, frontendReady=${isFrontendReady()})`
    );
  });

  server.keepAliveTimeout = 65_000;
  server.headersTimeout = 66_000;

  let shuttingDown = false;
  const gracefulShutdown = (signal: string) => {
    if (shuttingDown) return;
    shuttingDown = true;
    console.log(`[TALK3D] Received ${signal}. Closing server gracefully...`);
    server.close(() => {
      process.exit(0);
    });
    setTimeout(() => process.exit(1), 10_000).unref();
  };

  process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
  process.on('SIGINT', () => gracefulShutdown('SIGINT'));
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
