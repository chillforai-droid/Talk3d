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

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);

// Basic protective response headers
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  next();
});

// Keep global JSON limit small for low-RAM production safety
app.use((req, res, next) => {
  if (req.path === '/api/transcribe') {
    next();
    return;
  }
  express.json({ limit: '1mb' })(req, res, next);
});

const transcribeJsonParser = express.json({ limit: '16mb' });

let activeTranscriptions = 0;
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
app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    environment: ENVIRONMENT,
    frontendReady: isFrontendReady(),
    transcriptionConfigured: Boolean((process.env.GEMINI_API_KEY || '').trim()),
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
