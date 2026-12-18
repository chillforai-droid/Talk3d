import { auth } from '../firebase';
import type {
  TtsHealthResponse,
  TtsSynthesizeRequest,
  TtsVoiceItem,
} from '../types/talk3d';

export const TTS_DEFAULT_MAX_TEXT_CHARS = 3000;
export const TTS_RATE_MIN = -30;
export const TTS_RATE_MAX = 30;
export const TTS_PITCH_MIN = -20;
export const TTS_PITCH_MAX = 20;
export const TTS_VOLUME_MIN = -20;
export const TTS_VOLUME_MAX = 20;

const CLIENT_SYNTHESIS_TIMEOUT_MS = 55_000;
const CLIENT_METADATA_TIMEOUT_MS = 12_000;

export type TtsErrorCode =
  | 'TTS_URL_NOT_CONFIGURED'
  | 'TTS_URL_INVALID'
  | 'TTS_HTTPS_REQUIRED'
  | 'UNAUTHORIZED'
  | 'PREMIUM_REQUIRED'
  | 'SUBSCRIPTION_EXPIRED'
  | 'EMPTY_TEXT'
  | 'INVALID_TEXT'
  | 'TEXT_TOO_LONG'
  | 'INVALID_VOICE'
  | 'TTS_BUSY'
  | 'RATE_LIMITED'
  | 'TTS_TIMEOUT'
  | 'TTS_PROVIDER_ERROR'
  | 'SERVICE_UNAVAILABLE'
  | 'NETWORK_ERROR'
  | 'INVALID_AUDIO_OUTPUT'
  | 'AUDIO_PLAYBACK_FAILED'
  | 'BAD_REQUEST';

export class TtsApiError extends Error {
  status: number;
  code: TtsErrorCode | string;

  constructor(status: number, code: TtsErrorCode | string, message: string) {
    super(message);
    this.name = 'TtsApiError';
    this.status = status;
    this.code = code;
  }
}

export interface TtsConfigStatus {
  configured: boolean;
  valid: boolean;
  baseUrl: string | null;
  errorCode: TtsErrorCode | null;
  errorMessage: string | null;
}

/**
 * Reads and validates VITE_TALK3D_TTS_API_URL without ever falling back to
 * any hardcoded HTTP server address. Production builds enforce HTTPS strictly.
 */
export function getTtsConfigStatus(): TtsConfigStatus {
  const raw = String(import.meta.env.VITE_TALK3D_TTS_API_URL || '').trim();
  if (!raw) {
    return {
      configured: false,
      valid: false,
      baseUrl: null,
      errorCode: 'TTS_URL_NOT_CONFIGURED',
      errorMessage:
        'Text-to-Speech backend URL is not configured yet. Set VITE_TALK3D_TTS_API_URL to your HTTPS HostStack TTS domain.',
    };
  }

  let parsed: URL;
  try {
    parsed = new URL(raw);
  } catch {
    return {
      configured: true,
      valid: false,
      baseUrl: null,
      errorCode: 'TTS_URL_INVALID',
      errorMessage: 'VITE_TALK3D_TTS_API_URL is not a valid URL.',
    };
  }

  const isLocalDevHost =
    parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1';
  const isProdContext =
    import.meta.env.PROD ||
    (typeof window !== 'undefined' && window.location.protocol === 'https:');

  if (parsed.protocol !== 'https:' && (isProdContext || !isLocalDevHost || parsed.protocol !== 'http:')) {
    return {
      configured: true,
      valid: false,
      baseUrl: null,
      errorCode: 'TTS_HTTPS_REQUIRED',
      errorMessage:
        'A secure HTTPS URL is required for VITE_TALK3D_TTS_API_URL in production.',
    };
  }

  return {
    configured: true,
    valid: true,
    baseUrl: parsed.origin + parsed.pathname.replace(/\/+$/, ''),
    errorCode: null,
    errorMessage: null,
  };
}

function resolveTtsBaseUrlOrThrow(): string {
  const status = getTtsConfigStatus();
  if (!status.valid || !status.baseUrl) {
    throw new TtsApiError(
      0,
      status.errorCode || 'TTS_URL_NOT_CONFIGURED',
      status.errorMessage || 'Text-to-Speech API URL is not configured.'
    );
  }
  return status.baseUrl;
}

async function getFirebaseBearerTokenOrThrow(forceRefresh = false): Promise<string> {
  const currentUser = auth?.currentUser;
  if (!currentUser) {
    throw new TtsApiError(
      401,
      'UNAUTHORIZED',
      'Please sign in with Google to use Premium Text-to-Speech.'
    );
  }
  try {
    const token = await currentUser.getIdToken(forceRefresh);
    if (!token) {
      throw new Error('Empty token');
    }
    return token;
  } catch {
    throw new TtsApiError(
      401,
      'UNAUTHORIZED',
      'Could not verify your sign-in session. Please sign in again.'
    );
  }
}

function mapBackendError(
  status: number,
  rawCode: unknown,
  rawError: unknown,
  subscriptionExpiredHint = false
): TtsApiError {
  const code = typeof rawCode === 'string' ? rawCode : '';
  const serverMsg = typeof rawError === 'string' ? rawError : '';

  if (status === 401 || code === 'UNAUTHORIZED') {
    return new TtsApiError(
      401,
      'UNAUTHORIZED',
      'Your sign-in session expired. Please sign in with Google again.'
    );
  }

  if (status === 403 || code === 'PREMIUM_REQUIRED') {
    if (subscriptionExpiredHint) {
      return new TtsApiError(
        403,
        'SUBSCRIPTION_EXPIRED',
        'Your Premium subscription has expired. Renew your Monthly (₹299) or Yearly (₹2,999) plan to unlock Text-to-Speech.'
      );
    }
    return new TtsApiError(
      403,
      'PREMIUM_REQUIRED',
      serverMsg ||
        'Text-to-Speech is included with an active TALK3D Premium subscription (Monthly ₹299 or Yearly ₹2,999).'
    );
  }

  if (status === 413 || code === 'TEXT_TOO_LONG') {
    return new TtsApiError(
      413,
      'TEXT_TOO_LONG',
      serverMsg || `Text exceeds the ${TTS_DEFAULT_MAX_TEXT_CHARS} character limit.`
    );
  }

  if (code === 'EMPTY_TEXT' || code === 'INVALID_TEXT' || code === 'INVALID_VOICE') {
    return new TtsApiError(status || 400, code, serverMsg || 'Invalid text or voice selection.');
  }

  if (status === 429) {
    if (code === 'TTS_BUSY') {
      return new TtsApiError(
        429,
        'TTS_BUSY',
        'The speech server is currently processing another request. Please wait a couple of seconds and retry.'
      );
    }
    return new TtsApiError(
      429,
      'RATE_LIMITED',
      serverMsg || 'Too many speech requests. Please wait a minute and try again.'
    );
  }

  if (status === 504 || code === 'TTS_TIMEOUT') {
    return new TtsApiError(
      504,
      'TTS_TIMEOUT',
      serverMsg || 'Speech generation timed out. Try shorter text and retry.'
    );
  }

  if (status === 502 || status === 503 || code === 'TTS_PROVIDER_ERROR') {
    return new TtsApiError(
      status || 503,
      code || 'SERVICE_UNAVAILABLE',
      serverMsg || 'Text-to-Speech service is temporarily unavailable. Please try again shortly.'
    );
  }

  return new TtsApiError(
    status || 400,
    code || 'BAD_REQUEST',
    serverMsg || `Speech request failed (HTTP ${status || 400}).`
  );
}

async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs: number
): Promise<Response> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, {
      ...init,
      mode: 'cors',
      credentials: 'omit',
      cache: 'no-store',
      signal: controller.signal,
    });
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw new TtsApiError(
        504,
        'TTS_TIMEOUT',
        'Speech server request timed out. Please try shorter text or retry shortly.'
      );
    }
    throw new TtsApiError(
      0,
      'NETWORK_ERROR',
      'Could not connect to the Text-to-Speech server. Check your internet connection or server HTTPS/CORS availability.'
    );
  } finally {
    window.clearTimeout(timer);
  }
}

async function parseErrorResponse(
  res: Response,
  subscriptionExpiredHint = false
): Promise<TtsApiError> {
  let parsed: Record<string, unknown> = {};
  try {
    const text = await res.text();
    if (text) {
      parsed = JSON.parse(text) as Record<string, unknown>;
    }
  } catch {
    // Non-JSON error body
  }
  return mapBackendError(res.status, parsed.code, parsed.error, subscriptionExpiredHint);
}

/**
 * Public GET /api/tts/health check.
 */
export async function fetchTtsHealth(): Promise<TtsHealthResponse> {
  const baseUrl = resolveTtsBaseUrlOrThrow();
  const res = await fetchWithTimeout(
    `${baseUrl}/api/tts/health`,
    { method: 'GET' },
    CLIENT_METADATA_TIMEOUT_MS
  );
  if (!res.ok) {
    throw await parseErrorResponse(res);
  }
  const data = (await res.json()) as Partial<TtsHealthResponse>;
  return {
    ok: Boolean(data.ok),
    service: String(data.service || 'talk3d-tts'),
    runtime: String(data.runtime || 'node'),
    ttsProvider: String(data.ttsProvider || 'edge-tts'),
    premiumGate: Boolean(data.premiumGate),
    maxTextChars: Number(data.maxTextChars) || TTS_DEFAULT_MAX_TEXT_CHARS,
    activeJobs: Number(data.activeJobs) || 0,
    maxConcurrent: Number(data.maxConcurrent) || 1,
  };
}

/**
 * Protected GET /api/tts/voices — requires Firebase ID token and active Premium subscription.
 */
export async function fetchTtsVoices(options?: {
  subscriptionExpiredHint?: boolean;
}): Promise<TtsVoiceItem[]> {
  const baseUrl = resolveTtsBaseUrlOrThrow();
  let token = await getFirebaseBearerTokenOrThrow(false);

  let res = await fetchWithTimeout(
    `${baseUrl}/api/tts/voices`,
    {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${token}`,
      },
    },
    CLIENT_METADATA_TIMEOUT_MS
  );

  if (res.status === 401 && auth?.currentUser) {
    token = await getFirebaseBearerTokenOrThrow(true);
    res = await fetchWithTimeout(
      `${baseUrl}/api/tts/voices`,
      {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${token}`,
        },
      },
      CLIENT_METADATA_TIMEOUT_MS
    );
  }

  if (!res.ok) {
    throw await parseErrorResponse(res, options?.subscriptionExpiredHint);
  }

  const data = (await res.json()) as { voices?: unknown };
  if (!Array.isArray(data?.voices)) {
    throw new TtsApiError(502, 'SERVICE_UNAVAILABLE', 'Unexpected voice list response from TTS server.');
  }

  return data.voices
    .filter((v): v is Record<string, unknown> => Boolean(v && typeof v === 'object'))
    .map((v) => ({
      id: String(v.id || ''),
      name: String(v.name || ''),
      language: String(v.language || ''),
      languageCode: String(v.languageCode || ''),
      gender: String(v.gender || ''),
    }))
    .filter((v) => Boolean(v.id && v.languageCode));
}

export function clampTtsParameters(
  params: TtsSynthesizeRequest,
  maxTextChars = TTS_DEFAULT_MAX_TEXT_CHARS
): TtsSynthesizeRequest {
  const clampInt = (val: number, min: number, max: number) =>
    Math.round(Math.max(min, Math.min(max, Number.isFinite(val) ? val : 0)));

  const text = String(params.text || '').trim();
  if (!text) {
    throw new TtsApiError(400, 'EMPTY_TEXT', 'Enter text to generate speech.');
  }
  if (/\u0000/.test(text)) {
    throw new TtsApiError(400, 'INVALID_TEXT', 'Text contains unsupported control characters.');
  }
  if (text.length > maxTextChars) {
    throw new TtsApiError(
      413,
      'TEXT_TOO_LONG',
      `Text exceeds the ${maxTextChars} character limit.`
    );
  }
  if (!params.voice || typeof params.voice !== 'string') {
    throw new TtsApiError(400, 'INVALID_VOICE', 'Please select a voice.');
  }

  return {
    text,
    voice: params.voice,
    rate: clampInt(params.rate, TTS_RATE_MIN, TTS_RATE_MAX),
    pitch: clampInt(params.pitch, TTS_PITCH_MIN, TTS_PITCH_MAX),
    volume: clampInt(params.volume, TTS_VOLUME_MIN, TTS_VOLUME_MAX),
  };
}

/**
 * Protected POST /api/tts/synthesize — returns binary MP3 audio Blob (audio/mpeg).
 */
export async function synthesizeTtsSpeech(
  params: TtsSynthesizeRequest,
  options?: {
    maxTextChars?: number;
    subscriptionExpiredHint?: boolean;
  }
): Promise<Blob> {
  const baseUrl = resolveTtsBaseUrlOrThrow();
  const payload = clampTtsParameters(
    params,
    options?.maxTextChars || TTS_DEFAULT_MAX_TEXT_CHARS
  );

  let token = await getFirebaseBearerTokenOrThrow(false);

  const sendRequest = (bearer: string) =>
    fetchWithTimeout(
      `${baseUrl}/api/tts/synthesize`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${bearer}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(payload),
      },
      CLIENT_SYNTHESIS_TIMEOUT_MS
    );

  let res = await sendRequest(token);

  if (res.status === 401 && auth?.currentUser) {
    token = await getFirebaseBearerTokenOrThrow(true);
    res = await sendRequest(token);
  }

  if (!res.ok) {
    throw await parseErrorResponse(res, options?.subscriptionExpiredHint);
  }

  const contentType = (res.headers.get('content-type') || '').toLowerCase();
  if (contentType && !contentType.includes('audio/mpeg') && !contentType.includes('audio/')) {
    throw new TtsApiError(
      502,
      'INVALID_AUDIO_OUTPUT',
      'Speech server did not return MP3 audio.'
    );
  }

  const rawBlob = await res.blob();
  if (!rawBlob || rawBlob.size === 0) {
    throw new TtsApiError(
      502,
      'INVALID_AUDIO_OUTPUT',
      'Speech server returned empty audio.'
    );
  }

  return rawBlob.type ? rawBlob : new Blob([rawBlob], { type: 'audio/mpeg' });
}
