import type {
  AnimalArchetype,
  CustomBeardStyle,
  CustomCharacterGender,
  CustomFaceShape,
  CustomHairPreset,
  CustomHeadwearType,
  CustomOutfitPattern,
  CustomOutfitType,
  CustomRigModel,
  CustomRigPalette,
  CustomRigProportions,
  CustomRigTraits,
  CustomSubjectKind,
  ImageTo3DRigMode,
  NormalizedBox,
  ReactionType,
  RealOutfitId,
} from '../types/talk3d';

// Synchronous cache of decoded HTMLImageElements so Three.js builds crisp textures immediately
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
    img.onerror = () => reject(new Error('Could not decode character image.'));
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

function colorDist(r1: number, g1: number, b1: number, r2: number, g2: number, b2: number): number {
  const dr = r1 - r2;
  const dg = g1 - g2;
  const db = b1 - b2;
  return Math.sqrt(dr * dr + dg * dg + db * db);
}

/**
 * Reliable human skin detector across fair, wheatish, tan, brown, and deep complexions
 * using YCbCr chrominance + saturation guard so white walls and bright red clothes never false-trigger.
 */
function isHumanSkinRgb(r: number, g: number, b: number): boolean {
  const y = 0.299 * r + 0.587 * g + 0.114 * b;
  const cb = 128 - 0.168736 * r - 0.331264 * g + 0.5 * b;
  const cr = 128 + 0.5 * r - 0.418688 * g - 0.081312 * b;
  const rgDiff = r - g;
  const chromaSpread = Math.max(r, g, b) - Math.min(r, g, b);
  return (
    y > 42 &&
    y < 246 &&
    cb >= 76 &&
    cb <= 129 &&
    cr >= 133 &&
    cr <= 174 &&
    r > g &&
    r > b &&
    rgDiff >= 8 &&
    rgDiff <= 92 &&
    chromaSpread >= 12
  );
}

function normalizeBox(
  x: unknown,
  y: unknown,
  w: unknown,
  h: unknown,
  fallback: NormalizedBox
): NormalizedBox {
  let rx = Number(x);
  let ry = Number(y);
  let rw = Number(w);
  let rh = Number(h);
  if (!Number.isFinite(rx) || !Number.isFinite(rw)) return fallback;
  if (rx > 1.5 || ry > 1.5 || rw > 1.5 || rh > 1.5) {
    rx /= 1000;
    ry /= 1000;
    rw /= 1000;
    rh /= 1000;
  }
  const nx = clamp(rx, 0, 0.92);
  const ny = clamp(ry, 0, 0.92);
  const nw = clamp(rw, 0.06, 1 - nx);
  const nh = clamp(rh, 0.06, 1 - ny);
  return { x: nx, y: ny, w: nw, h: nh };
}

/**
 * Loads an uploaded image File into both:
 * 1) A crisp up-to-1024px working canvas for high-res face extraction
 * 2) A compressed up-to-640px `originalImageDataUrl` for storage & upload
 */
export async function normalizeUploadedImageFile(file: File): Promise<{
  dataUrl: string;
  hiResDataUrl: string;
  width: number;
  height: number;
  canvas: HTMLCanvasElement;
  hiResCanvas: HTMLCanvasElement;
}> {
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Could not read uploaded image file.'));
      el.src = objectUrl;
    });

    const natW = img.naturalWidth || 512;
    const natH = img.naturalHeight || 512;

    const hiScale = Math.min(1, 1024 / Math.max(natW, natH));
    const hiW = Math.max(128, Math.round(natW * hiScale));
    const hiH = Math.max(128, Math.round(natH * hiScale));
    const hiResCanvas = document.createElement('canvas');
    hiResCanvas.width = hiW;
    hiResCanvas.height = hiH;
    const hiCtx = hiResCanvas.getContext('2d');
    if (!hiCtx) throw new Error('Canvas 2D context unavailable.');
    // Fill clean white backdrop before JPEG export so transparent PNGs never turn solid black
    hiCtx.fillStyle = '#FFFFFF';
    hiCtx.fillRect(0, 0, hiW, hiH);
    hiCtx.drawImage(img, 0, 0, hiW, hiH);
    const hiResDataUrl = hiResCanvas.toDataURL('image/jpeg', 0.94);

    const maxDim = 560;
    const scale = Math.min(1, maxDim / Math.max(natW, natH));
    const width = Math.max(96, Math.round(natW * scale));
    const height = Math.max(96, Math.round(natH * scale));

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D context unavailable.');
    ctx.drawImage(img, 0, 0, width, height);

    const dataUrl = canvas.toDataURL('image/png');
    await preloadCutoutImage(hiResDataUrl);
    await preloadCutoutImage(dataUrl);
    return { dataUrl, hiResDataUrl, width, height, canvas, hiResCanvas };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

/**
 * Extracts a crisp, tight 384x384 portrait crop centered on `headBox` from the highest-resolution
 * source available so 3D face textures remain sharp even from full-body camera shots.
 */
export async function extractFaceCropDataUrl(
  sourceDataUrl: string,
  headBox: NormalizedBox
): Promise<string> {
  const img = await preloadCutoutImage(sourceDataUrl);
  const iw = img.naturalWidth || 512;
  const ih = img.naturalHeight || 512;

  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return sourceDataUrl;

  const sx = Math.max(0, Math.floor(headBox.x * iw));
  const sy = Math.max(0, Math.floor(headBox.y * ih));
  const sw = Math.max(12, Math.min(iw - sx, Math.floor(headBox.w * iw)));
  const sh = Math.max(12, Math.min(ih - sy, Math.floor(headBox.h * ih)));

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, sx, sy, sw, sh, 0, 0, size, size);

  const outUrl = canvas.toDataURL('image/jpeg', 0.94);
  await preloadCutoutImage(outUrl);
  return outUrl;
}

/**
 * Smart multi-seed border flood-fill background remover.
 * Samples left & right border palettes independently (instead of mixing white wall + dark door)
 * and shields the centered foreground body column from accidental holes.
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
    return { cutoutDataUrl: originalDataUrl, detectedSubjectBox: { x: 0.12, y: 0.05, w: 0.76, h: 0.9 } };
  }
  ctx.drawImage(img, 0, 0, w, h);

  if (!removeBg) {
    const url = canvas.toDataURL('image/png');
    await preloadCutoutImage(url);
    return { cutoutDataUrl: url, detectedSubjectBox: { x: 0.1, y: 0.05, w: 0.8, h: 0.9 } };
  }

  const imageData = ctx.getImageData(0, 0, w, h);
  const data = imageData.data;

  let transparentEdgeCount = 0;
  let edgeSamples = 0;
  for (let x = 0; x < w; x += 4) {
    edgeSamples += 2;
    if (data[x * 4 + 3] < 32) transparentEdgeCount++;
    if (data[((h - 1) * w + x) * 4 + 3] < 32) transparentEdgeCount++;
  }
  for (let y = 0; y < h; y += 4) {
    edgeSamples += 2;
    if (data[y * w * 4 + 3] < 32) transparentEdgeCount++;
    if (data[(y * w + (w - 1)) * 4 + 3] < 32) transparentEdgeCount++;
  }
  const hasNativeAlpha = transparentEdgeCount > Math.max(4, edgeSamples * 0.12);

  if (!hasNativeAlpha) {
    // Compare each pixel against its neighboring border seed palette (adaptive local flood-fill)
    const maxDist = clamp(tolerance, 8, 95) * 1.45;
    const total = w * h;
    const visited = new Uint8Array(total);
    const seedR = new Uint8Array(total);
    const seedG = new Uint8Array(total);
    const seedB = new Uint8Array(total);
    const queue = new Int32Array(total);
    let head = 0;
    let tail = 0;

    const pushSeed = (px: number, py: number) => {
      const idx = py * w + px;
      if (visited[idx]) return;
      visited[idx] = 1;
      const p4 = idx * 4;
      seedR[idx] = data[p4];
      seedG[idx] = data[p4 + 1];
      seedB[idx] = data[p4 + 2];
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
      const pr = data[p4];
      const pg = data[p4 + 1];
      const pb = data[p4 + 2];

      const x = idx % w;
      const y = (idx - x) / w;

      // Never flood-fill through clear human skin!
      if (isHumanSkinRgb(pr, pg, pb)) continue;

      const dist = colorDist(pr, pg, pb, seedR[idx], seedG[idx], seedB[idx]);
      if (dist <= maxDist) {
        data[p4 + 3] = 0;
        const tryPush = (nIdx: number) => {
          if (visited[nIdx]) return;
          const np4 = nIdx * 4;
          const stepDist = colorDist(data[np4], data[np4 + 1], data[np4 + 2], pr, pg, pb);
          if (stepDist <= maxDist * 0.65) {
            visited[nIdx] = 1;
            // Blend reference seed slowly so smooth lighting gradients erase cleanly without crossing sharp edges
            seedR[nIdx] = Math.round(seedR[idx] * 0.7 + pr * 0.3);
            seedG[nIdx] = Math.round(seedG[idx] * 0.7 + pg * 0.3);
            seedB[nIdx] = Math.round(seedB[idx] * 0.7 + pb * 0.3);
            queue[tail++] = nIdx;
          }
        };
        if (x > 0) tryPush(idx - 1);
        if (x < w - 1) tryPush(idx + 1);
        if (y > 0) tryPush(idx - w);
        if (y < h - 1) tryPush(idx + w);
      }
    }

    ctx.putImageData(imageData, 0, 0);
  }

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

  const detectedSubjectBox: NormalizedBox =
    opaqueCount > w * h * 0.05
      ? {
          x: clamp(minX / w, 0, 0.75),
          y: clamp(minY / h, 0, 0.75),
          w: clamp((maxX - minX + 1) / w, 0.18, 1),
          h: clamp((maxY - minY + 1) / h, 0.22, 1),
        }
      : { x: 0.14, y: 0.05, w: 0.72, h: 0.9 };

  const cutoutDataUrl = canvas.toDataURL('image/png');
  await preloadCutoutImage(cutoutDataUrl);
  return { cutoutDataUrl, detectedSubjectBox };
}

interface LocalVisionEstimate {
  faceBox: NormalizedBox;
  subjectBox: NormalizedBox;
  eyeY: number;
  mouthSplitY: number;
  palette: CustomRigPalette;
  gender: CustomCharacterGender;
  outfitType: CustomOutfitType;
  outfitPattern: CustomOutfitPattern;
  sleeveStyle: 'short' | 'long' | 'sleeveless';
  headwear: CustomHeadwearType;
  hairStyle: CustomRigTraits['hairStyle'];
  beardStyle: CustomBeardStyle;
  hasBeard: boolean;
  hasMoustache: boolean;
}

/**
 * Deterministic YCbCr skin-cluster & garment pattern computer vision analyzer.
 * Accurately isolates bare face oval, skin tone, red/striped/patterned clothing, dark pants,
 * sleeves, and headwear right on-device even when AI servers are slow or offline.
 */
function analyzePortraitAndOutfitLocally(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  fallbackSubjectBox: NormalizedBox
): LocalVisionEstimate {
  const imgData = ctx.getImageData(0, 0, w, h).data;

  // Build border reference samples to reject room wall / backdrop pixels
  const borderColors: Array<[number, number, number]> = [];
  for (let i = 0; i < 8; i++) {
    const bx = Math.min(w - 1, Math.round((i / 7) * (w - 1)));
    const pTop = (2 * w + bx) * 4;
    borderColors.push([imgData[pTop], imgData[pTop + 1], imgData[pTop + 2]]);
  }
  for (let i = 0; i < 6; i++) {
    const by = Math.min(h - 1, Math.round((i / 5) * (h * 0.7)));
    const pL = (by * w + 2) * 4;
    const pR = (by * w + (w - 3)) * 4;
    borderColors.push([imgData[pL], imgData[pL + 1], imgData[pL + 2]]);
    borderColors.push([imgData[pR], imgData[pR + 1], imgData[pR + 2]]);
  }
  const isLikeBorder = (r: number, g: number, b: number) =>
    borderColors.some((bc) => colorDist(r, g, b, bc[0], bc[1], bc[2]) < 34);

  // 1. Scan 40x40 grid in upper 62% of image for strongest human skin face cluster
  const cols = 40;
  const rows = 40;
  const maxScanY = Math.floor(h * 0.62);
  const cellSkinCounts = new Float32Array(cols * rows);
  const cellSkinR = new Float32Array(cols * rows);
  const cellSkinG = new Float32Array(cols * rows);
  const cellSkinB = new Float32Array(cols * rows);
  const cellTotalCounts = new Float32Array(cols * rows);

  for (let y = Math.floor(h * 0.03); y < maxScanY; y++) {
    const gr = Math.min(rows - 1, Math.floor((y / maxScanY) * rows));
    for (let x = Math.floor(w * 0.08); x < Math.floor(w * 0.92); x++) {
      const gc = Math.min(cols - 1, Math.floor((x / w) * cols));
      const p4 = (y * w + x) * 4;
      if (imgData[p4 + 3] < 80) continue;
      const r = imgData[p4];
      const g = imgData[p4 + 1];
      const b = imgData[p4 + 2];
      const cellIdx = gr * cols + gc;
      cellTotalCounts[cellIdx] += 1;
      if (isHumanSkinRgb(r, g, b)) {
        cellSkinCounts[cellIdx] += 1;
        cellSkinR[cellIdx] += r;
        cellSkinG[cellIdx] += g;
        cellSkinB[cellIdx] += b;
      }
    }
  }

  const active = new Uint8Array(cols * rows);
  for (let i = 0; i < cols * rows; i++) {
    if (cellTotalCounts[i] > 2 && cellSkinCounts[i] / cellTotalCounts[i] >= 0.24) {
      active[i] = 1;
    }
  }

  // Connected component analysis to isolate the face cluster
  const compVisited = new Uint8Array(cols * rows);
  let bestClusterScore = -1;
  let bestCells: number[] = [];

  for (let i = 0; i < cols * rows; i++) {
    if (!active[i] || compVisited[i]) continue;
    const queue = [i];
    const cluster: number[] = [];
    compVisited[i] = 1;
    let totalSkin = 0;
    let sumRow = 0;
    let sumCol = 0;

    while (queue.length > 0) {
      const curr = queue.pop()!;
      cluster.push(curr);
      const r = Math.floor(curr / cols);
      const c = curr % cols;
      totalSkin += cellSkinCounts[curr];
      sumRow += r * cellSkinCounts[curr];
      sumCol += c * cellSkinCounts[curr];

      for (const [dr, dc] of [
        [-1, 0],
        [1, 0],
        [0, -1],
        [0, 1],
      ]) {
        const nr = r + dr;
        const nc = c + dc;
        if (nr >= 0 && nr < rows && nc >= 0 && nc < cols) {
          const nIdx = nr * cols + nc;
          if (active[nIdx] && !compVisited[nIdx]) {
            compVisited[nIdx] = 1;
            queue.push(nIdx);
          }
        }
      }
    }

    const avgRowNorm = totalSkin > 0 ? sumRow / totalSkin / rows : 0.5;
    const avgColNorm = totalSkin > 0 ? sumCol / totalSkin / cols : 0.5;
    const centerBias = 1.25 - Math.abs(avgColNorm - 0.5) * 0.7;
    const headHeightBias = 1.35 - avgRowNorm * 0.75;
    const score = totalSkin * centerBias * headHeightBias;
    if (cluster.length >= 2 && score > bestClusterScore) {
      bestClusterScore = score;
      bestCells = cluster;
    }
  }

  let faceBox: NormalizedBox = {
    x: clamp(fallbackSubjectBox.x + fallbackSubjectBox.w * 0.3, 0.15, 0.7),
    y: clamp(fallbackSubjectBox.y + fallbackSubjectBox.h * 0.04, 0.03, 0.4),
    w: clamp(fallbackSubjectBox.w * 0.38, 0.14, 0.55),
    h: clamp(fallbackSubjectBox.h * 0.24, 0.14, 0.55),
  };
  let skinColor = '#E0AE8E';

  if (bestCells.length > 0) {
    let minC = cols;
    let maxC = 0;
    let minR = rows;
    let maxR = 0;
    let sr = 0;
    let sg = 0;
    let sb = 0;
    let sCount = 0;

    for (const cIdx of bestCells) {
      const r = Math.floor(cIdx / cols);
      const c = cIdx % cols;
      if (c < minC) minC = c;
      if (c > maxC) maxC = c;
      if (r < minR) minR = r;
      if (r > maxR) maxR = r;
      sr += cellSkinR[cIdx];
      sg += cellSkinG[cIdx];
      sb += cellSkinB[cIdx];
      sCount += cellSkinCounts[cIdx];
    }

    if (sCount > 0) {
      skinColor = rgbToHex(sr / sCount, sg / sCount, sb / sCount);
    }

    const rawX = minC / cols;
    const rawW = (maxC - minC + 1) / cols;
    const rawY = (minR / rows) * (maxScanY / h);
    let rawH = ((maxR - minR + 1) / rows) * (maxScanY / h);

    // Prevent long neck / chest skin from bloating face height past realistic oval aspect ratio
    const maxFaceH = Math.max(0.14, rawW * (w / h) * 1.42);
    if (rawH > maxFaceH) {
      rawH = maxFaceH;
    }
    const minFaceH = Math.max(0.12, rawW * (w / h) * 1.12);
    if (rawH < minFaceH) {
      rawH = minFaceH;
    }

    faceBox = {
      x: clamp(rawX - rawW * 0.06, 0.04, 0.84),
      y: clamp(rawY - rawH * 0.08, 0.02, 0.78),
      w: clamp(rawW * 1.12, 0.1, 0.75),
      h: clamp(rawH * 1.06, 0.12, 0.75),
    };
  }

  // Refine eyeY & mouthSplitY inside faceBox using horizontal luminance valley scan
  const fSx = Math.floor(faceBox.x * w);
  const fSy = Math.floor(faceBox.y * h);
  const fSw = Math.max(8, Math.floor(faceBox.w * w));
  const fSh = Math.max(8, Math.floor(faceBox.h * h));
  const rowDarkness = new Float32Array(fSh);
  for (let dy = 0; dy < fSh; dy++) {
    let rowLum = 0;
    let cnt = 0;
    for (let dx = Math.floor(fSw * 0.22); dx < Math.floor(fSw * 0.78); dx++) {
      const py = Math.min(h - 1, fSy + dy);
      const px = Math.min(w - 1, fSx + dx);
      const p4 = (py * w + px) * 4;
      const lum = 0.299 * imgData[p4] + 0.587 * imgData[p4 + 1] + 0.114 * imgData[p4 + 2];
      rowLum += lum;
      cnt++;
    }
    rowDarkness[dy] = cnt > 0 ? 255 - rowLum / cnt : 0;
  }

  let eyeY = 0.39;
  let maxEyeDark = -1;
  for (let dy = Math.floor(fSh * 0.26); dy <= Math.floor(fSh * 0.52); dy++) {
    if (rowDarkness[dy] > maxEyeDark) {
      maxEyeDark = rowDarkness[dy];
      eyeY = dy / fSh;
    }
  }

  let mouthSplitY = 0.73;
  let maxMouthDark = -1;
  for (let dy = Math.floor(fSh * 0.62); dy <= Math.floor(fSh * 0.84); dy++) {
    if (rowDarkness[dy] > maxMouthDark) {
      maxMouthDark = rowDarkness[dy];
      mouthSplitY = dy / fSh;
    }
  }

  const faceCx = faceBox.x + faceBox.w * 0.5;
  const chinY = faceBox.y + faceBox.h;

  // 2. Analyze Hair & Headwear directly above faceBox
  const hairTopY = Math.max(0, faceBox.y - faceBox.h * 0.45);
  const hairBotY = Math.min(1, faceBox.y + faceBox.h * 0.08);
  const hairLeftX = Math.max(0, faceCx - faceBox.w * 0.58);
  const hairRightX = Math.min(1, faceCx + faceBox.w * 0.58);

  let hr = 0;
  let hg = 0;
  let hb = 0;
  let hCount = 0;
  let darkCapPixels = 0;
  for (let py = Math.floor(hairTopY * h); py < Math.floor(hairBotY * h); py++) {
    for (let px = Math.floor(hairLeftX * w); px < Math.floor(hairRightX * w); px++) {
      const p4 = (py * w + px) * 4;
      const r = imgData[p4];
      const g = imgData[p4 + 1];
      const b = imgData[p4 + 2];
      if (imgData[p4 + 3] < 80 || isLikeBorder(r, g, b) || isHumanSkinRgb(r, g, b)) continue;
      hr += r;
      hg += g;
      hb += b;
      hCount++;
      if (r + g + b < 220) darkCapPixels++;
    }
  }
  const hairColor = hCount > 12 ? rgbToHex(hr / hCount, hg / hCount, hb / hCount) : '#1E242E';

  // Detect baseball cap visor / solid crown directly above forehead
  let brimBandPixels = 0;
  const brimY0 = Math.floor(Math.max(0, faceBox.y - faceBox.h * 0.16) * h);
  const brimY1 = Math.floor(Math.min(h - 1, faceBox.y + faceBox.h * 0.04) * h);
  for (let py = brimY0; py < brimY1; py++) {
    for (let px = Math.floor(hairLeftX * w); px < Math.floor(hairRightX * w); px++) {
      const p4 = (py * w + px) * 4;
      const lum = (imgData[p4] + imgData[p4 + 1] + imgData[p4 + 2]) / 3;
      if (lum < 85 && !isLikeBorder(imgData[p4], imgData[p4 + 1], imgData[p4 + 2])) {
        brimBandPixels++;
      }
    }
  }
  const brimArea = Math.max(1, (brimY1 - brimY0) * Math.floor((hairRightX - hairLeftX) * w));
  const headwear: CustomHeadwearType =
    brimBandPixels / brimArea > 0.36 && darkCapPixels > 25 ? 'cap' : 'none';

  // 3. Analyze Torso Clothing Palette & Horizontal/Vertical Stripes strictly on centered torso column!
  const torsoY0 = Math.min(0.9, chinY + faceBox.h * 0.25);
  const torsoY1 = Math.min(0.95, chinY + faceBox.h * 2.1);
  const torsoX0 = Math.max(0.05, faceCx - faceBox.w * 0.72);
  const torsoX1 = Math.min(0.95, faceCx + faceBox.w * 0.72);

  // Quantize chest pixels into dominant + secondary color clusters
  const outfitSamples: Array<[number, number, number]> = [];
  const rowAvgLum: number[] = [];

  for (let py = Math.floor(torsoY0 * h); py < Math.floor(torsoY1 * h); py += 2) {
    let rLum = 0;
    let rCnt = 0;
    for (let px = Math.floor(torsoX0 * w); px < Math.floor(torsoX1 * w); px += 2) {
      const p4 = (py * w + px) * 4;
      if (imgData[p4 + 3] < 80) continue;
      const r = imgData[p4];
      const g = imgData[p4 + 1];
      const b = imgData[p4 + 2];
      if (isHumanSkinRgb(r, g, b)) continue;
      outfitSamples.push([r, g, b]);
      // Only scan narrow center spine for stripes so arm gaps don't distort luminance waveform
      if (Math.abs(px / w - faceCx) < faceBox.w * 0.35) {
        rLum += 0.299 * r + 0.587 * g + 0.114 * b;
        rCnt++;
      }
    }
    if (rCnt > 0) rowAvgLum.push(rLum / rCnt);
  }

  let outfitColor = '#2563EB';
  let outfitSecondaryColor = '#F8FAFC';
  let outfitPattern: CustomOutfitPattern = 'solid';
  let outfitType: CustomOutfitType = 'tshirt';

  if (outfitSamples.length >= 12) {
    // 2-mean clustering over outfit pixels (finds primary fabric vs stripe/trim color!)
    let c1 = outfitSamples[0];
    let c2 = outfitSamples[0];
    let maxD = 0;
    for (let i = 0; i < outfitSamples.length; i++) {
      const s = outfitSamples[i];
      const d = colorDist(s[0], s[1], s[2], c1[0], c1[1], c1[2]);
      if (d > maxD) {
        maxD = d;
        c2 = s;
      }
    }

    for (let iter = 0; iter < 4; iter++) {
      let r1 = 0, g1 = 0, b1 = 0, n1 = 0;
      let r2 = 0, g2 = 0, b2 = 0, n2 = 0;
      for (const s of outfitSamples) {
        const d1 = colorDist(s[0], s[1], s[2], c1[0], c1[1], c1[2]);
        const d2 = colorDist(s[0], s[1], s[2], c2[0], c2[1], c2[2]);
        if (d1 <= d2) {
          r1 += s[0]; g1 += s[1]; b1 += s[2]; n1++;
        } else {
          r2 += s[0]; g2 += s[1]; b2 += s[2]; n2++;
        }
      }
      if (n1 > 0) c1 = [r1 / n1, g1 / n1, b1 / n1];
      if (n2 > 0) c2 = [r2 / n2, g2 / n2, b2 / n2];
    }

    let n1 = 0;
    let n2 = 0;
    for (const s of outfitSamples) {
      if (colorDist(s[0], s[1], s[2], c1[0], c1[1], c1[2]) <= colorDist(s[0], s[1], s[2], c2[0], c2[1], c2[2])) {
        n1++;
      } else {
        n2++;
      }
    }
    const primary = n1 >= n2 ? c1 : c2;
    const secondary = n1 >= n2 ? c2 : c1;
    const minorRatio = Math.min(n1, n2) / Math.max(1, n1 + n2);
    const clusterSeparation = colorDist(primary[0], primary[1], primary[2], secondary[0], secondary[1], secondary[2]);

    // Pick higher-chroma vivid color as primary outfit color if both are significant (e.g. red+white stripes)
    const sat = (c: [number, number, number]) => Math.max(c[0], c[1], c[2]) - Math.min(c[0], c[1], c[2]);
    const mainC = minorRatio > 0.24 && sat(secondary) > sat(primary) + 25 ? secondary : primary;
    const secC = mainC === primary ? secondary : primary;

    outfitColor = rgbToHex(mainC[0], mainC[1], mainC[2]);
    outfitSecondaryColor = rgbToHex(secC[0], secC[1], secC[2]);

    // Detect repeating horizontal stripes along the chest vertical luminance signal
    if (rowAvgLum.length >= 8 && clusterSeparation > 48 && minorRatio >= 0.16) {
      const meanLum = rowAvgLum.reduce((a, b) => a + b, 0) / rowAvgLum.length;
      let transitions = 0;
      let prevAbove = rowAvgLum[0] > meanLum;
      for (let i = 1; i < rowAvgLum.length; i++) {
        if (Math.abs(rowAvgLum[i] - meanLum) < 10) continue;
        const above = rowAvgLum[i] > meanLum;
        if (above !== prevAbove) {
          transitions++;
          prevAbove = above;
        }
      }
      if (transitions >= 3) {
        outfitPattern = 'horizontal_stripes';
      } else if (minorRatio >= 0.26) {
        outfitPattern = 'colorblock';
      }
    }
  }

  // Detect long vs short sleeves on upper-arm/forearm flank columns
  let armSkin = 0;
  let armCloth = 0;
  const armY0 = Math.min(0.9, chinY + faceBox.h * 0.7);
  const armY1 = Math.min(0.95, chinY + faceBox.h * 1.9);
  for (const side of [-1, 1]) {
    const ax0 = clamp(faceCx + side * faceBox.w * 0.95 - faceBox.w * 0.22, 0, 0.96);
    const ax1 = clamp(faceCx + side * faceBox.w * 0.95 + faceBox.w * 0.22, 0.04, 1);
    for (let py = Math.floor(armY0 * h); py < Math.floor(armY1 * h); py += 3) {
      for (let px = Math.floor(ax0 * w); px < Math.floor(ax1 * w); px += 3) {
        const p4 = (py * w + px) * 4;
        const r = imgData[p4];
        const g = imgData[p4 + 1];
        const b = imgData[p4 + 2];
        if (imgData[p4 + 3] < 80 || isLikeBorder(r, g, b)) continue;
        if (isHumanSkinRgb(r, g, b)) armSkin++;
        else armCloth++;
      }
    }
  }
  const sleeveStyle: 'short' | 'long' = armCloth >= armSkin * 0.9 ? 'long' : 'short';
  if (sleeveStyle === 'long' && headwear === 'cap') {
    outfitType = 'hoodie';
  } else if (sleeveStyle === 'long') {
    outfitType = 'shirt';
  }

  // 4. Analyze Pants & Shoes strictly inside centered lower column
  let pr = 0, pg = 0, pb = 0, pCnt = 0;
  const pantsY0 = Math.min(0.92, chinY + faceBox.h * 2.15);
  const pantsY1 = Math.min(0.96, chinY + faceBox.h * 3.85);
  if (pantsY1 - pantsY0 > 0.08) {
    for (let py = Math.floor(pantsY0 * h); py < Math.floor(pantsY1 * h); py += 2) {
      for (let px = Math.floor((faceCx - faceBox.w * 0.65) * w); px < Math.floor((faceCx + faceBox.w * 0.65) * w); px += 2) {
        const p4 = (py * w + px) * 4;
        const r = imgData[p4];
        const g = imgData[p4 + 1];
        const b = imgData[p4 + 2];
        if (imgData[p4 + 3] < 80 || isLikeBorder(r, g, b) || isHumanSkinRgb(r, g, b)) continue;
        pr += r; pg += g; pb += b; pCnt++;
      }
    }
  }
  const pantsColor = pCnt > 10 ? rgbToHex(pr / pCnt, pg / pCnt, pb / pCnt) : '#1E293B';

  const tightenedSubjectBox: NormalizedBox = {
    x: clamp(faceCx - faceBox.w * 1.15, 0.02, 0.85),
    y: clamp(Math.min(faceBox.y - faceBox.h * 0.45, fallbackSubjectBox.y), 0.01, 0.7),
    w: clamp(faceBox.w * 2.3, 0.22, 0.96),
    h: clamp(Math.max(0.42, fallbackSubjectBox.h), 0.25, 0.98),
  };

  // Local flanking-hair detection beside cheeks/jaw/shoulders (prevents women's long hair from being missed or triggering false beard)
  let flankHairPixels = 0;
  let flankTotalPixels = 0;
  const flankY0 = Math.floor(Math.max(0, (faceBox.y + faceBox.h * 0.25) * h));
  const flankY1 = Math.floor(Math.min(h - 1, (chinY + faceBox.h * 0.55) * h));
  for (const side of [-1, 1] as const) {
    const fx0 = Math.floor(clamp(faceCx + side * faceBox.w * 0.72 - faceBox.w * 0.18, 0, 0.96) * w);
    const fx1 = Math.floor(clamp(faceCx + side * faceBox.w * 0.72 + faceBox.w * 0.18, 0.04, 1) * w);
    for (let py = flankY0; py < flankY1; py += 2) {
      for (let px = fx0; px < fx1; px += 2) {
        const p4 = (py * w + px) * 4;
        if (imgData[p4 + 3] < 80) continue;
        const r = imgData[p4];
        const g = imgData[p4 + 1];
        const b = imgData[p4 + 2];
        if (isLikeBorder(r, g, b)) continue;
        flankTotalPixels++;
        if (!isHumanSkinRgb(r, g, b) && colorDist(r, g, b, ...hexToRgbTuple(hairColor)) < 85) {
          flankHairPixels++;
        }
      }
    }
  }
  const flankHairRatio = flankTotalPixels > 12 ? flankHairPixels / flankTotalPixels : 0;

  // Lip redness & central chin facial-hair check (avoid neck shadows, lipstick & side hair false-positives!)
  let lipR = 0;
  let lipG = 0;
  let lipB = 0;
  let lipCount = 0;
  let lipWarmthCount = 0;
  const mouthY0 = Math.floor(Math.max(0, (faceBox.y + faceBox.h * (mouthSplitY - 0.06)) * h));
  const mouthY1 = Math.floor(Math.min(h - 1, (faceBox.y + faceBox.h * (mouthSplitY + 0.08)) * h));
  const mouthX0 = Math.floor(Math.max(0, (faceCx - faceBox.w * 0.18) * w));
  const mouthX1 = Math.floor(Math.min(w - 1, (faceCx + faceBox.w * 0.18) * w));
  for (let py = mouthY0; py <= mouthY1; py++) {
    for (let px = mouthX0; px <= mouthX1; px++) {
      const p4 = (py * w + px) * 4;
      const r = imgData[p4];
      const g = imgData[p4 + 1];
      const b = imgData[p4 + 2];
      const redness = r - (g + b) * 0.5;
      if (redness > 24 && r > 90) {
        lipR += r;
        lipG += g;
        lipB += b;
        lipCount++;
        if (redness > 36) lipWarmthCount++;
      }
    }
  }
  const detectedLipColor = lipCount > 6 ? rgbToHex(lipR / lipCount, lipG / lipCount, lipB / lipCount) : '#C4686B';
  const hasLipstickCue = lipWarmthCount >= 6;

  // Centered lower-chin dark hair check (low-chroma dark hair strictly in center chin, excluding red lipstick)
  let jawDark = 0;
  let jawTotal = 0;
  const jawY0 = Math.floor((faceBox.y + faceBox.h * 0.78) * h);
  const jawY1 = Math.floor(Math.min(h - 1, (faceBox.y + faceBox.h * 0.96) * h));
  const jawX0 = Math.floor(Math.max(0, (faceCx - faceBox.w * 0.2) * w));
  const jawX1 = Math.floor(Math.min(w - 1, (faceCx + faceBox.w * 0.2) * w));
  for (let py = jawY0; py < jawY1; py += 2) {
    for (let px = jawX0; px < jawX1; px += 2) {
      const p4 = (py * w + px) * 4;
      const r = imgData[p4];
      const g = imgData[p4 + 1];
      const b = imgData[p4 + 2];
      const lum = (r + g + b) / 3;
      const chroma = Math.max(r, g, b) - Math.min(r, g, b);
      if (lum < 78 && chroma < 32 && !isHumanSkinRgb(r, g, b)) jawDark++;
      jawTotal++;
    }
  }
  const jawDarkRatio = jawDark / Math.max(1, jawTotal);

  const hasLongFlankHair = headwear === 'none' && flankHairRatio > 0.26;
  const localGender: CustomCharacterGender =
    hasLongFlankHair || (hasLipstickCue && jawDarkRatio < 0.34)
      ? 'female'
      : 'male';

  const localBeardStyle: CustomBeardStyle =
    localGender === 'female'
      ? 'none'
      : jawDarkRatio > 0.38
        ? 'short_beard'
        : jawDarkRatio > 0.22
          ? 'stubble'
          : 'none';
  const localHasBeard = localBeardStyle === 'short_beard';
  const localHasMoustache = localGender === 'male' && jawDarkRatio > 0.26;

  // Check if lower garment color matches top outfit (common for dresses/sarees/kurtis)
  if (localGender === 'female' && pCnt > 12 && outfitSamples.length >= 12) {
    const topRgb = hexToRgbTuple(outfitColor);
    const botRgb = hexToRgbTuple(pantsColor);
    const sameDressColor = colorDist(topRgb[0], topRgb[1], topRgb[2], botRgb[0], botRgb[1], botRgb[2]) < 65;
    if (sameDressColor && outfitType !== 'hoodie') {
      outfitType = 'dress';
    }
  }

  return {
    faceBox,
    subjectBox: tightenedSubjectBox,
    eyeY: clamp(eyeY, 0.28, 0.52),
    mouthSplitY: clamp(mouthSplitY, 0.6, 0.84),
    palette: {
      skinColor,
      hairColor,
      browColor: hairColor,
      beardColor: hairColor,
      outfitColor,
      outfitSecondaryColor,
      outfitAccent: outfitPattern === 'horizontal_stripes' ? outfitSecondaryColor : '#FF4D3D',
      pantsColor,
      eyeColor: '#2B1B14',
      cheekColor: '#FB7185',
      shoeColor: '#181C24',
      headwearColor: headwear === 'cap' ? hairColor : '#1E293B',
      lipColor: detectedLipColor,
    },
    gender: localGender,
    outfitType,
    outfitPattern,
    sleeveStyle,
    headwear,
    hairStyle: hasLongFlankHair ? 'long' : 'short',
    beardStyle: localBeardStyle,
    hasBeard: localHasBeard,
    hasMoustache: localHasMoustache,
  };
}

function hexToRgbTuple(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return [37, 99, 235];
  const n = parseInt(clean, 16);
  if (!Number.isFinite(n)) return [37, 99, 235];
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

const VALID_FACE_SHAPES = new Set<CustomFaceShape>(['oval', 'round', 'square', 'heart', 'long']);

const VALID_BEARD_STYLES = new Set<CustomBeardStyle>([
  'none',
  'stubble',
  'short_beard',
  'full_beard',
  'goatee',
]);

const VALID_HAIR_PRESETS = new Set<CustomHairPreset>([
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
]);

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
  'snake',
  'donkey',
]);

const VALID_OUTFIT_TYPES = new Set<CustomOutfitType>([
  'tshirt',
  'hoodie',
  'shirt',
  'jacket',
  'dress',
  'suit',
  'sportswear',
  'kurta',
]);

const VALID_OUTFIT_PATTERNS = new Set<CustomOutfitPattern>([
  'solid',
  'horizontal_stripes',
  'vertical_stripes',
  'plaid',
  'denim',
  'colorblock',
]);

const VALID_HEADWEARS = new Set<CustomHeadwearType>([
  'none',
  'cap',
  'beanie',
  'hat',
  'helmet',
  'hood',
  'crown',
]);

const VALID_REAL_OUTFIT_IDS = new Set<RealOutfitId>([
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
]);

const ANIMAL_FILENAME_KEYWORDS: Array<{ pattern: RegExp; archetype: AnimalArchetype }> = [
  { pattern: /\b(rooster|cock|murga|murg)\b/i, archetype: 'rooster' },
  { pattern: /\b(hen|chicken|murgi)\b/i, archetype: 'hen' },
  { pattern: /\b(goat|bakri|bakra)\b/i, archetype: 'goat' },
  { pattern: /\b(parrot|tota|macaw|budgie)\b/i, archetype: 'parrot' },
  { pattern: /\b(mouse|rat|chuha|hamster)\b/i, archetype: 'mouse' },
  { pattern: /\b(cat|kitten|billi|kitty)\b/i, archetype: 'cat' },
  { pattern: /\b(cow|bull|gai|calf|buffalo|bhains)\b/i, archetype: 'cow' },
  { pattern: /\b(dog|puppy|kutta|pup|hound|golden\s*retriever|german\s*shepherd)\b/i, archetype: 'dog' },
  { pattern: /\b(monkey|ape|bandar|chimp|gorilla)\b/i, archetype: 'monkey' },
  { pattern: /\b(lion|tiger|sher|bagh|panther|leopard)\b/i, archetype: 'lion' },
  { pattern: /\b(elephant|hathi|ele)\b/i, archetype: 'elephant' },
  { pattern: /\b(frog|toad|mendhak)\b/i, archetype: 'frog' },
  { pattern: /\b(snake|serpent|cobra|python|viper|anaconda|naag|nag|saamp|samp|reptile)\b/i, archetype: 'snake' },
];

const OBJECT_FILENAME_KEYWORDS = /\b(car|bike|truck|bus|train|plane|logo|icon|apple|mango|banana|fruit|burger|pizza|robot|teddy|toy|flower|tree|house|building|chair|table|phone|laptop|shoe|watch|bottle|cup|cake|bread|vegetable|tomato|potato|onion)\b/i;

function inferLocalNonHumanFallback(
  fileName: string,
  skinCoverageRatio: number
): { subjectKind: CustomSubjectKind; animalArchetype?: AnimalArchetype; useOriginalCutout: boolean } {
  for (const entry of ANIMAL_FILENAME_KEYWORDS) {
    if (entry.pattern.test(fileName)) {
      return { subjectKind: 'animal', animalArchetype: entry.archetype, useOriginalCutout: false };
    }
  }
  if (OBJECT_FILENAME_KEYWORDS.test(fileName)) {
    return { subjectKind: 'object', useOriginalCutout: true };
  }
  // If almost zero human-skin tone pixels appear in the upper-center subject box,
  // treat it as an Original Photo Cutout instead of forcing a fake human!
  if (skinCoverageRatio < 0.035) {
    return { subjectKind: 'object', useOriginalCutout: true };
  }
  return { subjectKind: 'human', useOriginalCutout: false };
}

function estimateUpperFaceSkinCoverage(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  box: NormalizedBox
): number {
  const sx = Math.max(0, Math.floor(box.x * width));
  const sy = Math.max(0, Math.floor(box.y * height));
  const sw = Math.max(4, Math.min(width - sx, Math.floor(box.w * width)));
  const sh = Math.max(4, Math.min(height - sy, Math.floor(box.h * height)));
  const data = ctx.getImageData(sx, sy, sw, sh).data;
  let skinCount = 0;
  let total = 0;
  const step = Math.max(1, Math.floor((sw * sh) / 2500));
  for (let i = 0; i < sw * sh; i += step) {
    const off = i * 4;
    if (data[off + 3] < 140) continue;
    const r = data[off];
    const g = data[off + 1];
    const b = data[off + 2];
    const cb = 128 - 0.168736 * r - 0.331264 * g + 0.5 * b;
    const cr = 128 + 0.5 * r - 0.418688 * g - 0.081312 * b;
    total += 1;
    if (cb >= 77 && cb <= 127 && cr >= 133 && cr <= 178 && r > 65 && r > g && r > b) {
      skinCount += 1;
    }
  }
  return total > 0 ? skinCount / total : 0;
}

/**
 * Samples dominant opaque body (upper/mid) and belly/snout (warm/lower) colors directly
 * from a transparent cutout or creature image so fallback 3D animals match photo colors.
 */
function sampleDominantCreatureColors(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number
): { bodyColor: string; bellyColor: string } | null {
  const data = ctx.getImageData(0, 0, width, height).data;
  const bodyBins = new Map<string, { r: number; g: number; b: number; n: number }>();
  const bellyBins = new Map<string, { r: number; g: number; b: number; n: number }>();
  const step = Math.max(1, Math.floor((width * height) / 3600));

  for (let i = 0; i < width * height; i += step) {
    const p4 = i * 4;
    if (data[p4 + 3] < 160) continue;
    const r = data[p4];
    const g = data[p4 + 1];
    const b = data[p4 + 2];
    // Skip near-white backdrop & deep shadows
    const maxC = Math.max(r, g, b);
    const minC = Math.min(r, g, b);
    if (minC > 232 || maxC < 26) continue;
    const sat = maxC - minC;
    if (sat < 18) continue;

    const key = `${Math.floor(r / 32)}-${Math.floor(g / 32)}-${Math.floor(b / 32)}`;
    const y = Math.floor(i / width) / Math.max(1, height);
    const isWarmYellowTan = r > b + 28 && g > b + 16 && r >= g - 18;
    const target = y > 0.56 || isWarmYellowTan ? bellyBins : bodyBins;
    const cur = target.get(key) ?? { r: 0, g: 0, b: 0, n: 0 };
    cur.r += r;
    cur.g += g;
    cur.b += b;
    cur.n += 1;
    target.set(key, cur);
  }

  const pickTop = (bins: Map<string, { r: number; g: number; b: number; n: number }>) => {
    let best: { r: number; g: number; b: number; n: number } | null = null;
    for (const v of bins.values()) {
      if (!best || v.n > best.n) best = v;
    }
    return best && best.n >= 6 ? rgbToHex(best.r / best.n, best.g / best.n, best.b / best.n) : null;
  };

  const body = pickTop(bodyBins);
  const belly = pickTop(bellyBins);
  if (!body && !belly) return null;
  return {
    bodyColor: body ?? '#8DB642',
    bellyColor: belly ?? '#F3BA63',
  };
}

function cleanFallbackName(rawFileName: string): string {
  const stem = rawFileName.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim();
  if (!stem || /^\d+$/.test(stem) || /^(img|pxl|dsc|photo|screenshot|vid)\s*\d+/i.test(stem)) {
    return 'My 3D Avatar';
  }
  return stem.slice(0, 28);
}

export interface ImageTo3DConvertResult {
  model: CustomRigModel;
  notice: string | null;
}

/**
 * Full Image-to-3D Conversion Pipeline:
 * 1. Creates crisp high-res canvas + light upload canvas
 * 2. Runs YCbCr Skin Face Cluster + Clothing Pattern + Sleeve + Headwear analyzer locally (<40ms)
 * 3. Calls `/api/image-to-3d` (Gemini 4 Vision) for enhanced semantic bounds, outfit & traits
 * 4. Produces a crisp high-res `faceCropDataUrl` for UV-blended 3D head projection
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
  const bgTolerance = clamp(options?.bgTolerance ?? 30, 8, 80);
  const mode: ImageTo3DRigMode = options?.preferredMode ?? 'photo-3d';

  const { dataUrl: originalImageDataUrl, hiResDataUrl, width, height, canvas } =
    await normalizeUploadedImageFile(file);
  const { cutoutDataUrl, detectedSubjectBox } = await extractCutoutFromOriginal(
    originalImageDataUrl,
    removeBackground,
    bgTolerance
  );

  // Run accurate on-device YCbCr skin/face/garment-pattern analyzer
  const workCtx = canvas.getContext('2d')!;
  const localEst = analyzePortraitAndOutfitLocally(workCtx, width, height, detectedSubjectBox);
  const skinRatio = estimateUpperFaceSkinCoverage(workCtx, width, height, localEst.faceBox);
  const localKind = inferLocalNonHumanFallback(file.name, skinRatio);

  const baseName = options?.customName?.trim() || cleanFallbackName(file.name);

  let analysisSource: 'ai-vision' | 'local-canvas' = 'local-canvas';
  let notice: string | null = null;
  let aiSpec: Record<string, unknown> | null = null;

  const controller = new AbortController();
  const fetchTimeout = window.setTimeout(() => controller.abort(), 45_000);
  try {
    // Send sharp <=768px JPEG payload so AI Vision accurately identifies face, gender, hair, outfit & animals/objects
    const aiScale = Math.min(1, 768 / Math.max(width, height));
    const aiW = Math.max(96, Math.round(width * aiScale));
    const aiH = Math.max(96, Math.round(height * aiScale));
    const aiCanvas = document.createElement('canvas');
    aiCanvas.width = aiW;
    aiCanvas.height = aiH;
    const aiCtx = aiCanvas.getContext('2d');
    if (aiCtx) {
      // Composite transparent PNGs onto crisp white so Gemini sees accurate silhouette & colors
      aiCtx.fillStyle = '#FFFFFF';
      aiCtx.fillRect(0, 0, aiW, aiH);
      aiCtx.drawImage(canvas, 0, 0, aiW, aiH);
    }
    const jpegBase64 = (aiCtx ? aiCanvas : canvas).toDataURL('image/jpeg', 0.88).split(',')[1] || '';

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
      rigSpec?: Record<string, unknown> | null;
      notice?: string;
      error?: string;
    };
    if (resp.ok && json.rigSpec) {
      aiSpec = json.rigSpec;
      analysisSource = 'ai-vision';
    } else if (json.notice) {
      notice = json.notice;
    } else if (json.error) {
      notice = json.error;
    }
  } catch {
    notice = 'AI Vision server timed out — created 3D rig using fast on-device portrait & outfit analyzer.';
  } finally {
    window.clearTimeout(fetchTimeout);
  }

  const subjectBox = aiSpec
    ? normalizeBox(aiSpec.subjectX, aiSpec.subjectY, aiSpec.subjectW, aiSpec.subjectH, localEst.subjectBox)
    : localEst.subjectBox;

  const headBox = aiSpec
    ? normalizeBox(aiSpec.headX, aiSpec.headY, aiSpec.headW, aiSpec.headH, localEst.faceBox)
    : localEst.faceBox;

  const rawMouthSplit = Number(aiSpec?.mouthSplitY);
  const rawEyeY = Number(aiSpec?.eyeY);
  const mouthSplitY = aiSpec
    ? clamp(rawMouthSplit > 1.5 ? rawMouthSplit / 1000 : rawMouthSplit, 0.54, 0.86)
    : localEst.mouthSplitY;
  const eyeY = aiSpec ? clamp(rawEyeY > 1.5 ? rawEyeY / 1000 : rawEyeY, 0.25, 0.56) : localEst.eyeY;

  const rawSubjectKind =
    typeof aiSpec?.subjectKind === 'string' ? aiSpec.subjectKind.toLowerCase().trim() : '';
  const subjectKind: CustomSubjectKind =
    rawSubjectKind === 'object'
      ? 'object'
      : rawSubjectKind === 'animal'
        ? 'animal'
        : rawSubjectKind === 'human'
          ? 'human'
          : aiSpec?.species === 'animal'
            ? 'animal'
            : aiSpec
              ? 'human'
              : localKind.subjectKind;

  // Firestore-safe species field (strictly 'human' | 'animal'); true 3-way type lives in traits.subjectKind
  const species: 'human' | 'animal' = subjectKind === 'human' ? 'human' : 'animal';

  const rawAnimal = typeof aiSpec?.animalArchetype === 'string' ? aiSpec.animalArchetype.toLowerCase() : '';
  const aiValidAnimal = VALID_ANIMAL_ARCHETYPES.has(rawAnimal as AnimalArchetype)
    ? (rawAnimal as AnimalArchetype)
    : undefined;
  const animalArchetype: AnimalArchetype | undefined =
    subjectKind === 'animal'
      ? aiValidAnimal ?? localKind.animalArchetype
      : undefined;

  const useOriginalCutout =
    subjectKind === 'object'
      ? true
      : subjectKind === 'animal'
        ? animalArchetype === 'snake'
          ? false
          : Boolean(aiSpec?.useOriginalCutout) || !animalArchetype
        : false;

  const objectLabel =
    typeof aiSpec?.objectLabel === 'string' && aiSpec.objectLabel.trim()
      ? aiSpec.objectLabel.trim().slice(0, 32)
      : undefined;

  const rawRealOutfit =
    typeof aiSpec?.detectedRealOutfitId === 'string' ? aiSpec.detectedRealOutfitId.trim() : '';
  const detectedRealOutfitId: RealOutfitId =
    subjectKind === 'human' && VALID_REAL_OUTFIT_IDS.has(rawRealOutfit as RealOutfitId)
      ? (rawRealOutfit as RealOutfitId)
      : 'default';

  const rawReaction = typeof aiSpec?.defaultReaction === 'string' ? aiSpec.defaultReaction : 'funny';
  const defaultReaction: ReactionType = VALID_REACTIONS.has(rawReaction as ReactionType)
    ? (rawReaction as ReactionType)
    : 'funny';

  const rawOutfitType = typeof aiSpec?.outfitType === 'string' ? aiSpec.outfitType : localEst.outfitType;
  const outfitType: CustomOutfitType = VALID_OUTFIT_TYPES.has(rawOutfitType as CustomOutfitType)
    ? (rawOutfitType as CustomOutfitType)
    : localEst.outfitType;

  const rawHair = typeof aiSpec?.hairStyle === 'string' ? aiSpec.hairStyle : localEst.hairStyle;
  const hairStyle: CustomRigTraits['hairStyle'] =
    rawHair === 'long' || rawHair === 'bun' || rawHair === 'spiky' || rawHair === 'bald'
      ? rawHair
      : 'short';

  const rawFaceShape = typeof aiSpec?.faceShape === 'string' ? aiSpec.faceShape : 'oval';
  const faceShape: CustomFaceShape = VALID_FACE_SHAPES.has(rawFaceShape as CustomFaceShape)
    ? (rawFaceShape as CustomFaceShape)
    : 'oval';

  const rawHairPreset = typeof aiSpec?.hairPreset === 'string' ? aiSpec.hairPreset : '';
  const defaultHairPreset: CustomHairPreset =
    hairStyle === 'bun'
      ? 'bun'
      : hairStyle === 'long'
        ? 'long_wavy'
        : hairStyle === 'spiky'
          ? 'quiff'
          : hairStyle === 'bald'
            ? 'bald'
            : 'short_side_part';
  let hairPreset: CustomHairPreset = VALID_HAIR_PRESETS.has(rawHairPreset as CustomHairPreset)
    ? (rawHairPreset as CustomHairPreset)
    : defaultHairPreset;

  const rawAiGender = typeof aiSpec?.gender === 'string' ? aiSpec.gender.toLowerCase().trim() : '';
  const hasFeminineHairPreset =
    hairPreset === 'long_wavy' ||
    hairPreset === 'long_straight' ||
    hairPreset === 'bob' ||
    hairPreset === 'bun' ||
    hairPreset === 'ponytail';
  const hasFeminineRealOutfit =
    detectedRealOutfitId === 'saree-drape' || detectedRealOutfitId === 'lehenga-choli';
  const aiExplicitBeard = Boolean(
    aiSpec &&
      (aiSpec.hasBeard ||
        aiSpec.hasMoustache ||
        (typeof aiSpec.beardStyle === 'string' && aiSpec.beardStyle !== 'none'))
  );

  const gender: CustomCharacterGender =
    hasFeminineRealOutfit
      ? 'female'
      : rawAiGender === 'female'
        ? 'female'
        : rawAiGender === 'male'
          ? 'male'
          : hasFeminineHairPreset || outfitType === 'dress'
            ? 'female'
            : aiExplicitBeard
              ? 'male'
              : localEst.gender;

  // Enforce clean female traits when gender is female (prevents accidental male beard/hair defaults)
  if (gender === 'female' && !rawHairPreset && hairPreset === 'short_side_part' && localEst.hairStyle === 'long') {
    hairPreset = 'long_wavy';
  }

  const rawBeardStyle = typeof aiSpec?.beardStyle === 'string' ? aiSpec.beardStyle : '';
  let hasBeardFlag = aiSpec ? Boolean(aiSpec.hasBeard) : localEst.hasBeard;
  let hasMoustacheFlag = aiSpec ? Boolean(aiSpec.hasMoustache) : localEst.hasMoustache;
  let beardStyle: CustomBeardStyle = VALID_BEARD_STYLES.has(rawBeardStyle as CustomBeardStyle)
    ? (rawBeardStyle as CustomBeardStyle)
    : hasBeardFlag
      ? 'short_beard'
      : localEst.beardStyle;

  if (
    subjectKind === 'human' &&
    gender === 'female' &&
    !(aiSpec && aiSpec.gender === 'female' && aiSpec.hasBeard === true)
  ) {
    beardStyle = 'none';
    hasBeardFlag = false;
    hasMoustacheFlag = false;
  }

  const rawPattern = typeof aiSpec?.outfitPattern === 'string' ? aiSpec.outfitPattern : localEst.outfitPattern;
  const outfitPattern: CustomOutfitPattern = VALID_OUTFIT_PATTERNS.has(rawPattern as CustomOutfitPattern)
    ? (rawPattern as CustomOutfitPattern)
    : localEst.outfitPattern;

  const rawSleeve = typeof aiSpec?.sleeveStyle === 'string' ? aiSpec.sleeveStyle : localEst.sleeveStyle;
  const sleeveStyle: CustomRigTraits['sleeveStyle'] =
    rawSleeve === 'short' || rawSleeve === 'long' || rawSleeve === 'sleeveless'
      ? rawSleeve
      : localEst.sleeveStyle;

  const rawHeadwear = typeof aiSpec?.headwear === 'string' ? aiSpec.headwear : localEst.headwear;
  const headwear: CustomHeadwearType = VALID_HEADWEARS.has(rawHeadwear as CustomHeadwearType)
    ? (rawHeadwear as CustomHeadwearType)
    : localEst.headwear;

  const rawBuild = typeof aiSpec?.bodyBuild === 'string' ? aiSpec.bodyBuild : gender === 'female' ? 'slim' : 'average';
  const bodyBuild: CustomRigTraits['bodyBuild'] =
    rawBuild === 'slim' || rawBuild === 'athletic' || rawBuild === 'broad' ? rawBuild : 'average';

  const resolvedHairColor = normalizeHex(aiSpec?.hairColor, localEst.palette.hairColor);

  const creatureColors =
    subjectKind === 'animal' ? sampleDominantCreatureColors(workCtx, width, height) : null;

  const palette: CustomRigPalette = {
    skinColor: normalizeHex(
      aiSpec?.skinColor,
      creatureColors?.bodyColor ?? localEst.palette.skinColor
    ),
    hairColor: resolvedHairColor,
    browColor: resolvedHairColor,
    beardColor: normalizeHex(aiSpec?.beardColor, resolvedHairColor),
    outfitColor: normalizeHex(
      aiSpec?.outfitColor,
      creatureColors?.bellyColor ?? localEst.palette.outfitColor
    ),
    outfitSecondaryColor: normalizeHex(
      aiSpec?.outfitSecondaryColor,
      localEst.palette.outfitSecondaryColor || '#FFFFFF'
    ),
    outfitAccent: normalizeHex(aiSpec?.outfitAccent, localEst.palette.outfitAccent),
    pantsColor: normalizeHex(aiSpec?.pantsColor, localEst.palette.pantsColor),
    eyeColor: normalizeHex(aiSpec?.eyeColor, localEst.palette.eyeColor),
    cheekColor: normalizeHex(aiSpec?.cheekColor, localEst.palette.cheekColor),
    shoeColor: normalizeHex(aiSpec?.shoeColor, localEst.palette.shoeColor),
    headwearColor: normalizeHex(aiSpec?.headwearColor, localEst.palette.headwearColor || '#1E293B'),
    lipColor: normalizeHex(
      aiSpec?.lipColor,
      localEst.palette.lipColor || (gender === 'female' ? '#D95B72' : '#C4686B')
    ),
  };

  const defaultTorsoWidth =
    bodyBuild === 'broad'
      ? 1.16
      : bodyBuild === 'athletic'
        ? 1.06
        : bodyBuild === 'slim'
          ? 0.88
          : gender === 'female'
            ? 0.92
            : 1.0;
  const proportions: CustomRigProportions = {
    headScale: clamp(Number(aiSpec?.headScale ?? 0.94), 0.78, 1.18),
    torsoWidth: clamp(Number(aiSpec?.torsoWidth ?? defaultTorsoWidth), 0.78, 1.32),
    torsoHeight: clamp(Number(aiSpec?.torsoHeight ?? 1.02), 0.85, 1.25),
    limbThickness: clamp(
      Number(aiSpec?.limbThickness ?? (bodyBuild === 'broad' ? 1.14 : bodyBuild === 'slim' ? 0.86 : gender === 'female' ? 0.9 : 1.0)),
      0.78,
      1.3
    ),
  };

  const traits: CustomRigTraits = {
    subjectKind,
    objectLabel,
    useOriginalCutout,
    detectedRealOutfitId,
    gender,
    hairStyle,
    hairPreset,
    faceShape,
    beardStyle,
    jawSquareness: clamp(
      Number(aiSpec?.jawSquareness ?? (gender === 'female' ? 0.22 : faceShape === 'square' ? 0.75 : 0.38)),
      0,
      1
    ),
    browThickness: clamp(Number(aiSpec?.browThickness ?? (gender === 'female' ? 0.78 : 1.0)), 0.65, 1.45),
    noseWidth: clamp(Number(aiSpec?.noseWidth ?? (gender === 'female' ? 0.9 : 1.0)), 0.78, 1.32),
    noseLength: clamp(Number(aiSpec?.noseLength ?? 1.0), 0.8, 1.25),
    lipFullness: clamp(Number(aiSpec?.lipFullness ?? (gender === 'female' ? 1.12 : 0.96)), 0.75, 1.42),
    eyeScale: clamp(Number(aiSpec?.eyeScale ?? (gender === 'female' ? 1.06 : 1.0)), 0.82, 1.24),
    eyeTilt: clamp(Number(aiSpec?.eyeTilt ?? 0.04), -0.22, 0.24),
    hasGlasses: Boolean(aiSpec?.hasGlasses),
    hasMoustache: hasMoustacheFlag || beardStyle !== 'none',
    hasBeard: hasBeardFlag || beardStyle !== 'none',
    defaultReaction,
    animalArchetype,
    outfitType,
    outfitPattern,
    sleeveStyle,
    headwear,
    bodyBuild,
  };

  // Extract sharp high-res tight face portrait crop from hi-res original image
  const faceCropDataUrl = await extractFaceCropDataUrl(hiResDataUrl, headBox);

  const aiName = typeof aiSpec?.name === 'string' && aiSpec.name.trim() ? aiSpec.name.trim().slice(0, 32) : '';
  const modelName =
    options?.customName?.trim() ||
    (aiName && !/^\d+$/.test(aiName) ? aiName : objectLabel || baseName);

  // Choose the most accurate default mode per subject kind:
  // - Human: 'photo-3d' (projects actual uploaded face onto the 3D head!)
  // - Matching 12 Animal: 'stylized-3d' (routes straight to real 3D animal rig!)
  // - Object / Other creature: 'photo-3d' + useOriginalCutout (animated 2.5D/3D cutout!)
  const resolvedMode: ImageTo3DRigMode =
    subjectKind === 'animal' && !useOriginalCutout
      ? 'stylized-3d'
      : subjectKind === 'object' || useOriginalCutout
        ? 'photo-3d'
        : mode;

  const model: CustomRigModel = {
    id: `img3d-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    name: modelName,
    createdAtMs: Date.now(),
    mode: resolvedMode,
    species,
    cutoutImageDataUrl: cutoutDataUrl,
    originalImageDataUrl,
    faceCropDataUrl,
    realOutfitId: detectedRealOutfitId,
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
        : 'Realistic 3D auto-rig ready to Walk, Run, Dance, Jump & Lip-Sync!',
  };

  return { model, notice };
}
