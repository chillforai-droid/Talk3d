import express from 'express';
import {
  buildCanonicalRobotsTxt,
  buildCanonicalSitemapXml,
  loadSeoManifest,
} from '../seo-prerender.mjs';
import {
  createBillingEngine,
  registerBillingRoutes,
} from '../server-billing.mjs';
import {
  createNotificationsEngine,
  registerNotificationRoutes,
} from '../server-notifications.mjs';
import {
  createModelsCatalogEngine,
  registerModelCatalogRoutes,
} from '../server-models.mjs';

const MAX_AUDIO_BASE64_CHARS = 5.5 * 1024 * 1024;
const MAX_IMAGE_BASE64_CHARS = 5.5 * 1024 * 1024;

let seoManifest = null;
try {
  seoManifest = loadSeoManifest();
} catch {
  seoManifest = null;
}

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);

app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  next();
});

const billingEngine = createBillingEngine();
const notificationsEngine = createNotificationsEngine();
const modelsCatalogEngine = createModelsCatalogEngine();

// Mount Razorpay raw-body webhook, billing/credit routes, daily FCM notification routes, and GitHub model catalog BEFORE global express.json()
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

const transcribeJsonParser = express.json({ limit: '6mb' });
const imageTo3dJsonParser = express.json({ limit: '6mb' });

let cachedAiClient = null;
let cachedApiKey = '';

async function getGeminiClient() {
  const key = (process.env.GEMINI_API_KEY || '').trim();
  if (!key) return null;
  if (!cachedAiClient || cachedApiKey !== key) {
    const { GoogleGenAI } = await import('@google/genai');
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

app.get(['/api', '/api/health'], async (_req, res) => {
  try {
    const planConfig = billingEngine.getPublicPlanConfig();
    const storageHealth = await billingEngine.checkStorageHealth();
    const ok = Boolean(storageHealth.ok);
    res.setHeader('Cache-Control', 'no-store');
    res.status(ok ? 200 : 503).json({
      ok,
      runtime: 'vercel-serverless',
      environment: process.env.VERCEL_ENV || process.env.NODE_ENV || 'production',
      storageMode: planConfig.storageMode,
      storagePersistent: planConfig.storagePersistent,
      storageHealthy: Boolean(storageHealth.ok),
      storageLatencyMs:
        typeof storageHealth.latencyMs === 'number' ? storageHealth.latencyMs : null,
      storageError: storageHealth.error || null,
      transcriptionConfigured: Boolean((process.env.GEMINI_API_KEY || '').trim()),
      razorpayConfigured: Boolean(planConfig.razorpayConfigured),
      razorpayMode: planConfig.razorpayMode,
      webhookConfigured: Boolean(planConfig.webhookConfigured),
    });
  } catch (err) {
    res.setHeader('Cache-Control', 'no-store');
    res.status(503).json({
      ok: false,
      runtime: 'vercel-serverless',
      error: err instanceof Error ? err.message : 'Health check failed.',
    });
  }
});

app.get(['/sitemap.xml', '/sitemap_index.xml'], (_req, res) => {
  const manifest = seoManifest || loadSeoManifest();
  const xml = buildCanonicalSitemapXml(manifest);
  res
    .status(200)
    .setHeader('Content-Type', 'application/xml; charset=utf-8')
    .setHeader('Cache-Control', 'public, max-age=3600')
    .send(xml);
});

app.get('/robots.txt', (_req, res) => {
  const manifest = seoManifest || loadSeoManifest();
  const body = buildCanonicalRobotsTxt(manifest);
  res
    .status(200)
    .setHeader('Content-Type', 'text/plain; charset=utf-8')
    .setHeader('Cache-Control', 'public, max-age=3600')
    .send(body);
});

app.post('/api/transcribe', transcribeJsonParser, async (req, res) => {
  const ai = await getGeminiClient().catch(() => null);
  if (!ai) {
    res.status(503).json({
      error:
        'Server transcription key is not configured. Use live microphone captioning or edit subtitles manually.',
    });
    return;
  }

  const body = req.body && typeof req.body === 'object' ? req.body : {};
  let audioBase64 = typeof body.audioBase64 === 'string' ? body.audioBase64.trim() : '';

  if (!audioBase64) {
    res.status(400).json({ error: 'Missing recorded audio payload.' });
    return;
  }

  if (audioBase64.length > MAX_AUDIO_BASE64_CHARS) {
    audioBase64 = '';
    res.status(413).json({
      error: 'Audio file is too large for serverless transcription (max ~4 MB).',
    });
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
  const duration =
    Number.isFinite(rawDuration) && rawDuration > 0 ? Math.min(180, rawDuration) : 10;

  try {
    const { Type } = await import('@google/genai');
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

    audioBase64 = '';
    body.audioBase64 = undefined;

    const raw = (response.text ?? '').trim();
    let parsed = {};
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
      transcript:
        typeof parsed.transcript === 'string' ? parsed.transcript.trim().slice(0, 5000) : '',
      detectedLanguage:
        typeof parsed.detectedLanguage === 'string' ? parsed.detectedLanguage : 'unknown',
      segments,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Audio transcription failed.';
    console.error('[api/transcribe] Error:', message);
    res.status(502).json({
      error: 'Audio transcription request failed. You can still edit subtitles manually.',
    });
  }
});

app.post('/api/image-to-3d', imageTo3dJsonParser, async (req, res) => {
  const ai = await getGeminiClient().catch(() => null);
  if (!ai) {
    res.status(503).json({
      error: 'AI vision rigging key is not configured on this server. Using local canvas auto-rigging.',
    });
    return;
  }

  const body = req.body && typeof req.body === 'object' ? req.body : {};
  let imageBase64 = typeof body.imageBase64 === 'string' ? body.imageBase64.trim() : '';

  if (!imageBase64) {
    res.status(400).json({ error: 'Missing uploaded image payload.' });
    return;
  }

  if (imageBase64.length > MAX_IMAGE_BASE64_CHARS) {
    imageBase64 = '';
    res.status(413).json({ error: 'Uploaded image is too large (max ~4 MB on serverless).' });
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

  const abortController = new AbortController();
  let clientClosed = false;
  res.on('close', () => {
    if (!res.writableEnded) {
      clientClosed = true;
      abortController.abort();
    }
  });
  const timeoutHandle = setTimeout(() => abortController.abort(), 15_000);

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
              `  * "animal": if the main subject is ANY real or cartoon animal, pet, farm animal, wildlife, bird, or frog. Set species="animal" and pick the closest animalArchetype from ONLY: rooster, hen, goat, parrot, mouse, cat, cow, dog, monkey, lion, elephant, frog. If the animal is a completely different creature (e.g. shark, snake, bear, fish, dinosaur, eagle, unicorn), ALSO set useOriginalCutout=true.\n` +
              `  * "object": if the main subject is ANY non-human non-animal thing (car, bike, toy, doll, plush, robot, food, fruit, vegetable, product, logo, tree, plant, building, cartoon mascot, abstract item). Set species="animal", useOriginalCutout=true, and set objectLabel to a short 1-3 word name.\n` +
              `STEP 2 — COORDINATES (0.0 to 1.0 floats, top-left origin):\n` +
              `- subjectBox: tight box around the main subject only (exclude walls/background).\n` +
              `- headBox: VERY TIGHT bounding box ONLY around the bare face (forehead hairline to chin tip, left cheek to right cheek; for animal/object, around its head/face/front center).\n` +
              `- mouthSplitY: vertical position INSIDE headBox (0.58 to 0.85) right between upper & lower lips/beak/jaw.\n` +
              `- eyeY: vertical position INSIDE headBox (0.28 to 0.52) at eye pupils.\n` +
              `STEP 3 — COLORS, GENDER, HAIR, BODY & OUTFIT (CRITICAL FOR HUMANS):\n` +
              `- Extract exact #RRGGBB hex colors ONLY from the subject's skin/fur/surface, hair, beard, outfit top, secondary outfit stripe/trim, accent, pants, eyes, lips, headwear, and shoes.\n` +
              `- GENDER ACCURACY: Detect "female" or "male" strictly from facial structure, hairstyle, bindi, lipstick, makeup, jewelry, earrings, or clothing (saree, lehenga, salwar/kurti, dress, blouse, frock -> "female"). If "female" without an unmistakable beard/moustache, ALWAYS set beardStyle="none", hasBeard=false, hasMoustache=false, feminine hairPreset, soft jawSquareness (0.10-0.28), browThickness (0.68-0.90).\n` +
              `- REAL 3D OUTFIT MATCH: Set detectedRealOutfitId to the closest match from ONLY: default, kurta-pajama, saree-drape, lehenga-choli, sherwani, denim-hoodie, business-suit, police-uniform, doctor-coat, sports-jersey, farmer-dhoti.\n` +
              `- FACIAL & BODY LIKENESS: faceShape, hairPreset, beardStyle, jawSquareness, browThickness, noseWidth, noseLength, lipFullness, eyeScale, eyeTilt, hasGlasses, hasMoustache, hasBeard, outfitType, outfitPattern, sleeveStyle, headwear, bodyBuild, proportions, hairStyle, defaultReaction, clean name, and 1-sentence summary.`,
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

    const parsed = JSON.parse(rawText);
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
  }
});

app.use('/api', (_req, res) => {
  res.status(404).json({ error: 'API endpoint not found.' });
});

app.use((err, _req, res, _next) => {
  if (err && (err.type === 'entity.too.large' || err.status === 413)) {
    res.status(413).json({ error: 'Request payload is too large.' });
    return;
  }
  if (err && err.type === 'entity.parse.failed') {
    res.status(400).json({ error: 'Invalid JSON request payload.' });
    return;
  }
  console.error('[api/index] Unhandled middleware error:', err?.message || String(err));
  if (!res.headersSent) {
    res.status(500).json({ error: 'Internal server error.' });
  }
});

export function createVercelApp() {
  return app;
}

export default function handler(req, res) {
  try {
    return app(req, res);
  } catch (err) {
    console.error('[api/index] Fatal handler error:', err instanceof Error ? err.message : String(err));
    if (!res.headersSent) {
      res.statusCode = 500;
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.end(JSON.stringify({ ok: false, error: 'Serverless API handler error.' }));
    }
  }
}
