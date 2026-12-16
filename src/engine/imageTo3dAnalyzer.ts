import type {
  AnimalArchetype,
  CustomRigModel,
  CustomRigPalette,
  CustomRigProportions,
  CustomRigTraits,
  ImageTo3DRigMode,
  NormalizedBox,
  ReactionType,
} from '../types/talk3d';

// Synchronous cache of decoded cutout HTMLImageElements so Three.js builds crisp textures immediately
const decodedCutoutCache = new Map<string, HTMLImageElement>();

export function getCachedCutoutImage(dataUrl: string): HTMLImageElement | null {
  return decodedCutoutCache.get(dataUrl) ?? null;
}

export async function preloadCutoutImage(dataUrl: string): Promise<HTMLImageElement> {
  const existing = decodedCutoutCache.get(dataUrl);
  if (existing && existing.complete && existing.naturalWidth > 0) {
    return existing;
  }
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      decodedCutoutCache.set(dataUrl, img);
      resolve(img);
    };
    img.onerror = () => reject(new Error('Could not decode character cutout image.'));
    img.src = dataUrl;
  });
}

function clamp(n: number, min: number, max: number): number {
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : min;
}

function normalizeHex(raw: unknown, fallback: string): string {
  if (typeof raw !== 'string') return fallback;
  const s = raw.trim();
  if (/^#[0-9a-fA-F]{6}$/.test(s)) return s.toUpperCase();
  if (/^[0-9a-fA-F]{6}$/.test(s)) return `#${s.toUpperCase()}`;
  return fallback;
}

function rgbToHex(r: number, g: number, b: number): string {
  const toH = (v: number) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0');
  return `#${toH(r)}${toH(g)}${toH(b)}`.toUpperCase();
}

function normalizeBox(
  x: unknown,
  y: unknown,
  w: unknown,
  h: unknown,
  fallback: NormalizedBox
): NormalizedBox {
  const nx = clamp(Number(x), 0, 0.9);
  const ny = clamp(Number(y), 0, 0.9);
  const nw = clamp(Number(w), 0.1, 1 - nx);
  const nh = clamp(Number(h), 0.1, 1 - ny);
  if (!Number.isFinite(Number(x)) || !Number.isFinite(Number(w))) return fallback;
  return { x: nx, y: ny, w: nw, h: nh };
}

/**
 * Loads an uploaded image File into a normalized max-512px PNG data URL
 * so storage, upload, and Three.js textures stay fast on all mobile devices.
 */
export async function normalizeUploadedImageFile(
  file: File
): Promise<{ dataUrl: string; width: number; height: number; canvas: HTMLCanvasElement }> {
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Could not read uploaded image file.'));
      el.src = objectUrl;
    });

    const maxDim = 512;
    const scale = Math.min(1, maxDim / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
    const width = Math.max(64, Math.round((img.naturalWidth || 256) * scale));
    const height = Math.max(64, Math.round((img.naturalHeight || 256) * scale));

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D context unavailable.');
    ctx.drawImage(img, 0, 0, width, height);

    const dataUrl = canvas.toDataURL('image/png');
    return { dataUrl, width, height, canvas };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

/**
 * Border-connected flood-fill background remover with soft edge alpha feathering.
 * Preserves interior light/dark colors inside the character (eyes, white shirt, teeth)
 * while cleanly removing uniform studio/photo backdrops and computing tight subject bounds.
 */
export async function extractCutoutFromOriginal(
  originalDataUrl: string,
  removeBg: boolean,
  tolerance: number
): Promise<{ cutoutDataUrl: string; detectedSubjectBox: NormalizedBox }> {
  const img = await preloadCutoutImage(originalDataUrl);
  const w = img.naturalWidth || 256;
  const h = img.naturalHeight || 256;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    return { cutoutDataUrl: originalDataUrl, detectedSubjectBox: { x: 0.1, y: 0.05, w: 0.8, h: 0.9 } };
  }
  ctx.drawImage(img, 0, 0, w, h);

  if (!removeBg) {
    const url = canvas.toDataURL('image/png');
    await preloadCutoutImage(url);
    return { cutoutDataUrl: url, detectedSubjectBox: { x: 0.08, y: 0.05, w: 0.84, h: 0.9 } };
  }

  const imageData = ctx.getImageData(0, 0, w, h);
  const data = imageData.data;

  // Check if the uploaded PNG already has meaningful alpha transparency
  let transparentEdgeCount = 0;
  for (let x = 0; x < w; x += 4) {
    if (data[x * 4 + 3] < 32) transparentEdgeCount++;
  }
  const hasNativeAlpha = transparentEdgeCount > w / 16;

  if (!hasNativeAlpha) {
    // Sample average background RGB along top & side corners
    const cornerSamples: Array<[number, number, number]> = [];
    const samplePx = (px: number, py: number) => {
      const idx = (py * w + px) * 4;
      cornerSamples.push([data[idx], data[idx + 1], data[idx + 2]]);
    };
    for (let i = 0; i < 6; i++) {
      const x = Math.min(w - 1, Math.round((i / 5) * (w - 1)));
      samplePx(x, 1);
      samplePx(x, Math.min(h - 1, 4));
    }
    for (let y = 0; y < Math.floor(h * 0.4); y += Math.max(1, Math.floor(h / 12))) {
      samplePx(1, y);
      samplePx(w - 2, y);
    }

    // Use median-like cluster from top-left / top-right corners as reference backdrop
    const bgR = Math.round(cornerSamples.reduce((s, c) => s + c[0], 0) / cornerSamples.length);
    const bgG = Math.round(cornerSamples.reduce((s, c) => s + c[1], 0) / cornerSamples.length);
    const bgB = Math.round(cornerSamples.reduce((s, c) => s + c[2], 0) / cornerSamples.length);

    const maxDist = clamp(tolerance, 8, 95) * 2.15;
    const softDist = maxDist * 1.25;
    const total = w * h;
    const visited = new Uint8Array(total);
    const queue = new Int32Array(total);
    let head = 0;
    let tail = 0;

    const pushSeed = (px: number, py: number) => {
      const idx = py * w + px;
      if (visited[idx]) return;
      visited[idx] = 1;
      queue[tail++] = idx;
    };

    for (let x = 0; x < w; x++) {
      pushSeed(x, 0);
      pushSeed(x, h - 1);
    }
    for (let y = 0; y < h; y++) {
      pushSeed(0, y);
      pushSeed(w - 1, y);
    }

    while (head < tail) {
      const idx = queue[head++];
      const p4 = idx * 4;
      const dr = data[p4] - bgR;
      const dg = data[p4 + 1] - bgG;
      const db = data[p4 + 2] - bgB;
      const dist = Math.sqrt(dr * dr + dg * dg + db * db);

      if (dist <= maxDist) {
        data[p4 + 3] = 0;
        const x = idx % w;
        const y = (idx - x) / w;
        if (x > 0 && !visited[idx - 1]) {
          visited[idx - 1] = 1;
          queue[tail++] = idx - 1;
        }
        if (x < w - 1 && !visited[idx + 1]) {
          visited[idx + 1] = 1;
          queue[tail++] = idx + 1;
        }
        if (y > 0 && !visited[idx - w]) {
          visited[idx - w] = 1;
          queue[tail++] = idx - w;
        }
        if (y < h - 1 && !visited[idx + w]) {
          visited[idx + w] = 1;
          queue[tail++] = idx + w;
        }
      } else if (dist <= softDist) {
        const feather = (dist - maxDist) / Math.max(1, softDist - maxDist);
        data[p4 + 3] = Math.round(data[p4 + 3] * feather);
      }
    }

    ctx.putImageData(imageData, 0, 0);
  }

  // Compute tight bounding box of remaining opaque foreground pixels
  let minX = w;
  let minY = h;
  let maxX = 0;
  let maxY = 0;
  let opaqueCount = 0;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (data[(y * w + x) * 4 + 3] > 36) {
        if (x < minX) minX = x;
        if (y < minY) minY = y;
        if (x > maxX) maxX = x;
        if (y > maxY) maxY = y;
        opaqueCount++;
      }
    }
  }

  // Guard against over-aggressive flood fill wiping the whole image
  const detectedSubjectBox: NormalizedBox =
    opaqueCount > totalPixelsThreshold(w, h)
      ? {
          x: clamp(minX / w, 0, 0.75),
          y: clamp(minY / h, 0, 0.75),
          w: clamp((maxX - minX + 1) / w, 0.15, 1),
          h: clamp((maxY - minY + 1) / h, 0.2, 1),
        }
      : { x: 0.08, y: 0.05, w: 0.84, h: 0.9 };

  const cutoutDataUrl = canvas.toDataURL('image/png');
  await preloadCutoutImage(cutoutDataUrl);
  return { cutoutDataUrl, detectedSubjectBox };
}

function totalPixelsThreshold(w: number, h: number): number {
  return w * h * 0.04;
}

function sampleRegionAverageHex(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  box: NormalizedBox,
  fallback: string
): string {
  const sx = Math.max(0, Math.floor(box.x * w));
  const sy = Math.max(0, Math.floor(box.y * h));
  const sw = Math.max(2, Math.min(w - sx, Math.floor(box.w * w)));
  const sh = Math.max(2, Math.min(h - sy, Math.floor(box.h * h)));
  const d = ctx.getImageData(sx, sy, sw, sh).data;
  let r = 0;
  let g = 0;
  let b = 0;
  let count = 0;
  for (let i = 0; i < d.length; i += 16) {
    if (d[i + 3] > 60) {
      r += d[i];
      g += d[i + 1];
      b += d[i + 2];
      count++;
    }
  }
  if (count === 0) return fallback;
  return rgbToHex(r / count, g / count, b / count);
}

const VALID_REACTIONS = new Set<ReactionType>([
  'funny',
  'sad',
  'laughing',
  'crying',
  'angry',
  'love',
  'shocked',
  'scared',
  'party',
  'sleepy',
]);

const VALID_ANIMAL_ARCHETYPES = new Set<AnimalArchetype>([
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
]);

export interface ImageTo3DConvertResult {
  model: CustomRigModel;
  notice: string | null;
}

/**
 * Full pipeline:
 * 1. Normalizes uploaded image (<=512px)
 * 2. Performs smart border flood-fill background cutout
 * 3. Calls server `/api/image-to-3d` (Gemini 4 Vision) for exact head/mouth/body bounds, colors & traits
 * 4. Falls back gracefully to deterministic local canvas palette + proportion estimation if offline/unconfigured
 */
export async function convertImageToRigged3DModel(
  file: File,
  options?: {
    customName?: string;
    preferredMode?: ImageTo3DRigMode;
    removeBackground?: boolean;
    bgTolerance?: number;
  }
): Promise<ImageTo3DConvertResult> {
  const removeBackground = options?.removeBackground ?? true;
  const bgTolerance = clamp(options?.bgTolerance ?? 32, 8, 80);
  const mode: ImageTo3DRigMode = options?.preferredMode ?? 'photo-3d';

  const { dataUrl: originalImageDataUrl, width, height, canvas } =
    await normalizeUploadedImageFile(file);
  const { cutoutDataUrl, detectedSubjectBox } = await extractCutoutFromOriginal(
    originalImageDataUrl,
    removeBackground,
    bgTolerance
  );

  // Local canvas palette fallback computed immediately from cutout
  const cutImg = await preloadCutoutImage(cutoutDataUrl);
  const sampleCanvas = document.createElement('canvas');
  sampleCanvas.width = width;
  sampleCanvas.height = height;
  const sCtx = sampleCanvas.getContext('2d')!;
  sCtx.drawImage(cutImg, 0, 0, width, height);

  const fallbackHeadBox: NormalizedBox = {
    x: detectedSubjectBox.x + detectedSubjectBox.w * 0.16,
    y: detectedSubjectBox.y + detectedSubjectBox.h * 0.02,
    w: detectedSubjectBox.w * 0.68,
    h: detectedSubjectBox.h * 0.42,
  };
  const fallbackPalette: CustomRigPalette = {
    hairColor: sampleRegionAverageHex(
      sCtx,
      width,
      height,
      { x: fallbackHeadBox.x + 0.1, y: fallbackHeadBox.y, w: fallbackHeadBox.w * 0.6, h: fallbackHeadBox.h * 0.25 },
      '#1E293B'
    ),
    skinColor: sampleRegionAverageHex(
      sCtx,
      width,
      height,
      {
        x: fallbackHeadBox.x + fallbackHeadBox.w * 0.25,
        y: fallbackHeadBox.y + fallbackHeadBox.h * 0.3,
        w: fallbackHeadBox.w * 0.5,
        h: fallbackHeadBox.h * 0.4,
      },
      '#F3C6A5'
    ),
    outfitColor: sampleRegionAverageHex(
      sCtx,
      width,
      height,
      {
        x: detectedSubjectBox.x + detectedSubjectBox.w * 0.2,
        y: detectedSubjectBox.y + detectedSubjectBox.h * 0.45,
        w: detectedSubjectBox.w * 0.6,
        h: detectedSubjectBox.h * 0.28,
      },
      '#2563EB'
    ),
    outfitAccent: '#FF4D3D',
    pantsColor: sampleRegionAverageHex(
      sCtx,
      width,
      height,
      {
        x: detectedSubjectBox.x + detectedSubjectBox.w * 0.22,
        y: detectedSubjectBox.y + detectedSubjectBox.h * 0.72,
        w: detectedSubjectBox.w * 0.56,
        h: detectedSubjectBox.h * 0.2,
      },
      '#1E293B'
    ),
    eyeColor: '#1E293B',
    cheekColor: '#FB7185',
    shoeColor: '#111827',
  };

  const baseName =
    options?.customName?.trim() ||
    file.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').slice(0, 28) ||
    'My 3D Avatar';

  let analysisSource: 'ai-vision' | 'local-canvas' = 'local-canvas';
  let notice: string | null = null;
  let aiSpec: Record<string, unknown> | null = null;

  const controller = new AbortController();
  const fetchTimeout = window.setTimeout(() => controller.abort(), 14_000);
  try {
    // Send lightweight JPEG/PNG base64 to server AI rig analyzer
    const jpegBase64 = canvas.toDataURL('image/jpeg', 0.88).split(',')[1] || '';
    const resp = await fetch('/api/image-to-3d', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: controller.signal,
      body: JSON.stringify({
        imageBase64: jpegBase64,
        mimeType: 'image/jpeg',
        hintName: baseName,
      }),
    });
    const json = (await resp.json().catch(() => ({}))) as {
      rigSpec?: Record<string, unknown>;
      error?: string;
    };
    if (resp.ok && json.rigSpec) {
      aiSpec = json.rigSpec;
      analysisSource = 'ai-vision';
    } else if (json.error) {
      notice = json.error;
    }
  } catch {
    notice = 'AI server timed out or offline — created 3D rig using fast on-device image analyzer.';
  } finally {
    window.clearTimeout(fetchTimeout);
  }

  const subjectBox = aiSpec
    ? normalizeBox(aiSpec.subjectX, aiSpec.subjectY, aiSpec.subjectW, aiSpec.subjectH, detectedSubjectBox)
    : detectedSubjectBox;

  const headBox = aiSpec
    ? normalizeBox(aiSpec.headX, aiSpec.headY, aiSpec.headW, aiSpec.headH, fallbackHeadBox)
    : fallbackHeadBox;

  const mouthSplitY = aiSpec ? clamp(Number(aiSpec.mouthSplitY), 0.45, 0.88) : 0.67;
  const eyeY = aiSpec ? clamp(Number(aiSpec.eyeY), 0.22, 0.6) : 0.42;

  const species: 'human' | 'animal' = aiSpec?.species === 'animal' ? 'animal' : 'human';
  const rawAnimal = typeof aiSpec?.animalArchetype === 'string' ? aiSpec.animalArchetype.toLowerCase() : '';
  const animalArchetype = VALID_ANIMAL_ARCHETYPES.has(rawAnimal as AnimalArchetype)
    ? (rawAnimal as AnimalArchetype)
    : undefined;

  const rawReaction = typeof aiSpec?.defaultReaction === 'string' ? aiSpec.defaultReaction : 'funny';
  const defaultReaction: ReactionType = VALID_REACTIONS.has(rawReaction as ReactionType)
    ? (rawReaction as ReactionType)
    : 'funny';

  const rawHair = typeof aiSpec?.hairStyle === 'string' ? aiSpec.hairStyle : 'short';
  const hairStyle: CustomRigTraits['hairStyle'] =
    rawHair === 'long' || rawHair === 'bun' || rawHair === 'spiky' || rawHair === 'bald'
      ? rawHair
      : 'short';

  const palette: CustomRigPalette = {
    skinColor: normalizeHex(aiSpec?.skinColor, fallbackPalette.skinColor),
    hairColor: normalizeHex(aiSpec?.hairColor, fallbackPalette.hairColor),
    outfitColor: normalizeHex(aiSpec?.outfitColor, fallbackPalette.outfitColor),
    outfitAccent: normalizeHex(aiSpec?.outfitAccent, fallbackPalette.outfitAccent),
    pantsColor: normalizeHex(aiSpec?.pantsColor, fallbackPalette.pantsColor),
    eyeColor: normalizeHex(aiSpec?.eyeColor, fallbackPalette.eyeColor),
    cheekColor: normalizeHex(aiSpec?.cheekColor, fallbackPalette.cheekColor),
    shoeColor: normalizeHex(aiSpec?.shoeColor, fallbackPalette.shoeColor),
  };

  const proportions: CustomRigProportions = {
    headScale: clamp(Number(aiSpec?.headScale ?? 1.04), 0.72, 1.4),
    torsoWidth: clamp(Number(aiSpec?.torsoWidth ?? 1.0), 0.75, 1.35),
    torsoHeight: clamp(Number(aiSpec?.torsoHeight ?? 1.0), 0.8, 1.25),
    limbThickness: clamp(Number(aiSpec?.limbThickness ?? 1.0), 0.75, 1.35),
  };

  const traits: CustomRigTraits = {
    hairStyle,
    hasGlasses: Boolean(aiSpec?.hasGlasses),
    hasMoustache: Boolean(aiSpec?.hasMoustache),
    hasBeard: Boolean(aiSpec?.hasBeard),
    defaultReaction,
    animalArchetype,
  };

  const modelName =
    options?.customName?.trim() ||
    (typeof aiSpec?.name === 'string' && aiSpec.name.trim() ? aiSpec.name.trim().slice(0, 32) : baseName);

  const model: CustomRigModel = {
    id: `img3d-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    name: modelName,
    createdAtMs: Date.now(),
    mode,
    species,
    cutoutImageDataUrl: cutoutDataUrl,
    originalImageDataUrl,
    bgRemovalEnabled: removeBackground,
    bgTolerance,
    subjectBox,
    headBox,
    mouthSplitY,
    eyeY,
    proportions,
    palette,
    traits,
    analysisSource,
    analysisSummary:
      typeof aiSpec?.summary === 'string' && aiSpec.summary.trim()
        ? aiSpec.summary.trim().slice(0, 140)
        : 'Auto-rigged from your image — ready to Walk, Run, Dance, Jump & Lip-Sync!',
  };

  return { model, notice };
}
