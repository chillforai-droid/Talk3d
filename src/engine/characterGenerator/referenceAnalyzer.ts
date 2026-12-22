import {
  createDefaultCharacterSpec,
  type CharacterSpec,
  type GeneratorAnimalSpecies,
} from './types';

function rgbToHex(r: number, g: number, b: number): string {
  const clamp = (n: number) => Math.max(0, Math.min(255, Math.round(n)));
  return (
    '#' +
    [clamp(r), clamp(g), clamp(b)]
      .map((v) => v.toString(16).padStart(2, '0'))
      .join('')
      .toUpperCase()
  );
}

function sampleRegionAverage(
  ctx: CanvasRenderingContext2D,
  x0: number,
  y0: number,
  w: number,
  h: number
): string {
  const data = ctx.getImageData(
    Math.max(0, Math.floor(x0)),
    Math.max(0, Math.floor(y0)),
    Math.max(1, Math.floor(w)),
    Math.max(1, Math.floor(h))
  ).data;
  let r = 0;
  let g = 0;
  let b = 0;
  let n = 0;
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] < 40) continue; // Skip transparent backdrop
    r += data[i];
    g += data[i + 1];
    b += data[i + 2];
    n++;
  }
  if (n === 0) return '#94A3B8';
  return rgbToHex(r / n, g / n, b / n);
}

function guessSpeciesFromFilename(name: string): GeneratorAnimalSpecies | null {
  const lower = name.toLowerCase();
  if (/donkey|gadha|mule/.test(lower)) return 'donkey';
  if (/monkey|bandar|chimp/.test(lower)) return 'monkey';
  if (/panda/.test(lower)) return 'panda';
  if (/fox|lomdi/.test(lower)) return 'fox';
  if (/lion|sher/.test(lower)) return 'lion';
  if (/cat|billi|kitty/.test(lower)) return 'cat';
  if (/dog|kutta|puppy/.test(lower)) return 'dog';
  if (/cow|gaay|gau/.test(lower)) return 'cow';
  if (/goat|bakri|bakra/.test(lower)) return 'goat';
  return null;
}

/**
 * Analyzes an uploaded reference image using HTML5 Canvas pixel sampling
 * and converts extracted colors & hints into a real 3D procedural CharacterSpec.
 * NEVER renders the image as a flat plane or 2D billboard.
 */
export async function analyzeReferenceImageToSpec(
  file: File,
  preferredKind?: 'human' | 'animal'
): Promise<CharacterSpec> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Could not decode reference image.'));
      el.src = url;
    });

    const cw = 96;
    const ch = 96;
    const canvas = document.createElement('canvas');
    canvas.width = cw;
    canvas.height = ch;
    const ctx = canvas.getContext('2d')!;
    ctx.drawImage(img, 0, 0, cw, ch);

    const hairColor = sampleRegionAverage(ctx, cw * 0.3, ch * 0.08, cw * 0.4, ch * 0.14);
    const faceColor = sampleRegionAverage(ctx, cw * 0.32, ch * 0.24, cw * 0.36, ch * 0.2);
    const outfitColor = sampleRegionAverage(ctx, cw * 0.28, ch * 0.54, cw * 0.44, ch * 0.28);

    const guessedSpecies = guessSpeciesFromFilename(file.name);
    const kind = preferredKind ?? (guessedSpecies ? 'animal' : 'human');
    const isFemale = /girl|woman|female|lady|saree|siya|meera|princess/i.test(file.name);

    const base = createDefaultCharacterSpec(kind);
    const cleanName = file.name
      .replace(/\.[a-z0-9]+$/i, '')
      .replace(/[_-]+/g, ' ')
      .trim()
      .slice(0, 28);

    return {
      ...base,
      id: `gen-ref-${Date.now()}`,
      name: cleanName || base.name,
      kind,
      gender: isFemale ? 'female' : base.gender,
      species: guessedSpecies ?? base.species,
      skinTone: faceColor,
      furColor: faceColor,
      furSecondaryColor: outfitColor,
      hairColor,
      hairStyle: isFemale ? 'long-flowing' : 'short-styled',
      outfitStyle: isFemale ? 'saree' : 'hoodie',
      outfitColor,
      referenceNotes:
        `Palette extracted from "${file.name}" (hair ${hairColor}, face/fur ${faceColor}, outfit ${outfitColor}). ` +
        `Converted into a real rigged 3D TALK3D mesh—single-photo fine details are stylized procedurally.`,
    };
  } finally {
    URL.revokeObjectURL(url);
  }
}
