import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import * as THREE from 'three';
import * as BufferGeometryUtils from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';

// ---------------------------------------------------------------------------
// Minimal Node.js Canvas / PNG / FileReader Shims for Three.js GLTFExporter
// ---------------------------------------------------------------------------
const CRC_TABLE = new Uint32Array(256);
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) {
    c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  }
  CRC_TABLE[n] = c >>> 0;
}
function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}
function pngChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}
function encodeRgbaToPng(rgba, width, height, flipY = false) {
  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    const srcY = flipY ? height - 1 - y : y;
    const rowStart = y * (stride + 1);
    raw[rowStart] = 0; // filter type 0 (None)
    for (let x = 0; x < stride; x++) {
      raw[rowStart + 1 + x] = rgba[srcY * stride + x];
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;
  const idat = zlib.deflateSync(raw, { level: 6 });
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', idat),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

function installNodeGltfShims() {
  if (typeof globalThis.ImageData === 'undefined') {
    globalThis.ImageData = class ImageData {
      constructor(data, width, height) {
        this.data = data;
        this.width = width;
        this.height = height;
      }
    };
  }
  if (typeof globalThis.FileReader === 'undefined') {
    globalThis.FileReader = class FileReader {
      constructor() {
        this.result = null;
        this.onloadend = null;
        this.onload = null;
        this.onerror = null;
      }
      readAsArrayBuffer(blob) {
        blob
          .arrayBuffer()
          .then((buf) => {
            this.result = buf;
            if (this.onload) this.onload({ target: this });
            if (this.onloadend) this.onloadend({ target: this });
          })
          .catch((err) => {
            if (this.onerror) this.onerror(err);
          });
      }
      readAsDataURL(blob) {
        blob
          .arrayBuffer()
          .then((buf) => {
            const b64 = Buffer.from(buf).toString('base64');
            this.result = `data:${blob.type || 'application/octet-stream'};base64,${b64}`;
            if (this.onload) this.onload({ target: this });
            if (this.onloadend) this.onloadend({ target: this });
          })
          .catch((err) => {
            if (this.onerror) this.onerror(err);
          });
      }
    };
  }
  if (typeof globalThis.document === 'undefined') {
    globalThis.document = {
      createElement(tag) {
        if (tag !== 'canvas') return {};
        const canvas = {
          width: 256,
          height: 256,
          _pixels: null,
          _flipY: false,
          getContext() {
            return {
              translate() {},
              scale(_sx, sy) {
                if (sy < 0) canvas._flipY = true;
              },
              putImageData(imgData) {
                canvas._pixels = imgData.data;
                canvas.width = imgData.width;
                canvas.height = imgData.height;
              },
              drawImage() {},
            };
          },
          toBlob(cb, mimeType = 'image/png') {
            const rgba =
              canvas._pixels || new Uint8ClampedArray(canvas.width * canvas.height * 4).fill(255);
            const png = encodeRgbaToPng(rgba, canvas.width, canvas.height, canvas._flipY);
            cb(new Blob([png], { type: mimeType }));
          },
        };
        return canvas;
      },
    };
  }
}

// ---------------------------------------------------------------------------
// Pure Pixel Rasterizer Helpers for Rich PBR Procedural DataTextures
// ---------------------------------------------------------------------------
function hexToRgb(hex) {
  const c = new THREE.Color(hex);
  return [
    Math.round(THREE.MathUtils.clamp(c.r, 0, 1) * 255),
    Math.round(THREE.MathUtils.clamp(c.g, 0, 1) * 255),
    Math.round(THREE.MathUtils.clamp(c.b, 0, 1) * 255),
  ];
}

function makeTexture(size, painter) {
  const data = new Uint8Array(size * size * 4);
  painter(data, size);
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.needsUpdate = true;
  return tex;
}

function setPixel(data, size, x, y, r, g, b, a = 255) {
  if (x < 0 || y < 0 || x >= size || y >= size) return;
  const idx = (y * size + x) * 4;
  data[idx] = r;
  data[idx + 1] = g;
  data[idx + 2] = b;
  data[idx + 3] = a;
}

function blendPixel(data, size, x, y, r, g, b, alpha) {
  if (x < 0 || y < 0 || x >= size || y >= size) return;
  const idx = (y * size + x) * 4;
  const inv = 1 - alpha;
  data[idx] = Math.round(data[idx] * inv + r * alpha);
  data[idx + 1] = Math.round(data[idx + 1] * inv + g * alpha);
  data[idx + 2] = Math.round(data[idx + 2] * inv + b * alpha);
  data[idx + 3] = 255;
}

function drawCircle(data, size, cx, cy, rad, rgb, alpha = 1) {
  const r2 = rad * rad;
  const minX = Math.max(0, Math.floor(cx - rad));
  const maxX = Math.min(size - 1, Math.ceil(cx + rad));
  const minY = Math.max(0, Math.floor(cy - rad));
  const maxY = Math.min(size - 1, Math.ceil(cy + rad));
  for (let y = minY; y <= maxY; y++) {
    for (let x = minX; x <= maxX; x++) {
      const d2 = (x - cx) * (x - cx) + (y - cy) * (y - cy);
      if (d2 <= r2) {
        blendPixel(data, size, x, y, rgb[0], rgb[1], rgb[2], alpha);
      }
    }
  }
}

function createSkinDataTexture(skinHex, cheekHex, isElder = false) {
  const base = hexToRgb(skinHex);
  const cheek = hexToRgb(cheekHex);
  return makeTexture(256, (data, size) => {
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const nx = (x / size - 0.5) * 2;
        const ny = (y / size - 0.5) * 2;
        const dCenter = Math.hypot(nx, ny);
        const warm = Math.max(0, 1 - dCenter) * 0.12;
        const grain = ((x * 73 + y * 137) % 11 - 5) * 0.6;
        const r = THREE.MathUtils.clamp(base[0] * (1 - warm) + cheek[0] * warm + grain, 0, 255);
        const g = THREE.MathUtils.clamp(base[1] * (1 - warm) + cheek[1] * warm + grain, 0, 255);
        const b = THREE.MathUtils.clamp(base[2] * (1 - warm) + cheek[2] * warm + grain, 0, 255);
        setPixel(data, size, x, y, r, g, b);
      }
    }
    if (isElder) {
      for (let l = 0; l < 4; l++) {
        const ly = Math.round(size * (0.24 + l * 0.04));
        for (let x = Math.round(size * 0.25); x < Math.round(size * 0.75); x++) {
          blendPixel(data, size, x, ly, 120, 75, 58, 0.16);
        }
      }
    }
  });
}

function createIrisDataTexture(eyeHex) {
  const iris = hexToRgb(eyeHex);
  return makeTexture(256, (data, size) => {
    const cx = size / 2;
    const cy = size / 2;
    const maxR = size / 2;
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const dx = x - cx;
        const dy = y - cy;
        const dist = Math.hypot(dx, dy) / maxR;
        const angle = Math.atan2(dy, dx);
        if (dist < 0.36) {
          setPixel(data, size, x, y, 10, 12, 18);
        } else if (dist < 0.88) {
          const fiber = 0.88 + 0.18 * Math.sin(angle * 36);
          const ring = dist > 0.78 ? 0.55 : 1.0;
          const lowerGlow = dy > 0 ? (dy / maxR) * 0.25 : 0;
          setPixel(
            data,
            size,
            x,
            y,
            THREE.MathUtils.clamp(iris[0] * fiber * ring + 255 * lowerGlow, 0, 255),
            THREE.MathUtils.clamp(iris[1] * fiber * ring + 235 * lowerGlow, 0, 255),
            THREE.MathUtils.clamp(iris[2] * fiber * ring + 210 * lowerGlow, 0, 255)
          );
        } else {
          setPixel(data, size, x, y, 14, 18, 28);
        }
      }
    }
    // Glossy specular catchlights baked into iris edge for crisp read in any viewer
    drawCircle(data, size, cx + maxR * 0.24, cy - maxR * 0.24, maxR * 0.14, [255, 255, 255], 0.92);
    drawCircle(data, size, cx - maxR * 0.22, cy + maxR * 0.22, maxR * 0.06, [255, 255, 255], 0.75);
  });
}

function createHairDataTexture(hairHex, isWhite = false) {
  const base = hexToRgb(hairHex);
  return makeTexture(256, (data, size) => {
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const wave = Math.sin((x + Math.sin(y * 0.06) * 4) * 0.65);
        const delta = isWhite ? wave * 18 : wave * 12;
        setPixel(
          data,
          size,
          x,
          y,
          THREE.MathUtils.clamp(base[0] + delta, 0, 255),
          THREE.MathUtils.clamp(base[1] + delta, 0, 255),
          THREE.MathUtils.clamp(base[2] + delta, 0, 255)
        );
      }
    }
  });
}

function createOutfitTexture(spec) {
  const base = hexToRgb(spec.outfitColor);
  const accent = hexToRgb(spec.outfitAccent);
  return makeTexture(256, (data, size) => {
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        let r = base[0];
        let g = base[1];
        let b = base[2];
        if (spec.textureStyle === 'denim') {
          const twill = ((x + y) % 4 === 0 ? 10 : -7) + ((x * 13 + y * 29) % 7 - 3);
          r += twill;
          g += twill;
          b += twill + 4;
        } else if (spec.textureStyle === 'pink-embroidered') {
          const silk = Math.sin(y * 0.2) * 5;
          r += silk;
          g += silk;
          b += silk;
        } else if (spec.textureStyle === 'floral') {
          r += ((x + y) % 8) - 4;
          g += ((x + y) % 8) - 4;
          b += ((x + y) % 8) - 4;
        } else if (spec.textureStyle === 'kurta-shawl') {
          const weave = (x % 4 === 0 || y % 4 === 0) ? -6 : 4;
          r += weave;
          g += weave;
          b += weave;
        } else if (spec.textureStyle === 'leather') {
          const pebble = ((x * 37 ^ y * 59) % 13) - 6;
          r += pebble;
          g += pebble;
          b += pebble;
        }
        setPixel(
          data,
          size,
          x,
          y,
          THREE.MathUtils.clamp(r, 0, 255),
          THREE.MathUtils.clamp(g, 0, 255),
          THREE.MathUtils.clamp(b, 0, 255)
        );
      }
    }
    if (spec.textureStyle === 'pink-embroidered') {
      // Delicate white & gold Indian floral motif dots and diamonds
      for (let gy = 20; gy < size; gy += 36) {
        for (let gx = 20; gx < size; gx += 36) {
          const ox = ((gy / 36) % 2) * 18;
          const cx = (gx + ox) % size;
          drawCircle(data, size, cx, gy, 3.5, [255, 248, 250], 0.85);
          for (let p = 0; p < 5; p++) {
            const a = (p / 5) * Math.PI * 2;
            drawCircle(data, size, cx + Math.cos(a) * 6, gy + Math.sin(a) * 6, 2.2, [252, 211, 77], 0.72);
          }
        }
      }
    } else if (spec.textureStyle === 'floral') {
      const palette = [
        [239, 68, 68],
        [14, 165, 233],
        [250, 204, 21],
        [236, 72, 153],
        [34, 197, 94],
      ];
      let idx = 0;
      for (let gy = 18; gy < size; gy += 38) {
        for (let gx = 18; gx < size; gx += 38) {
          const ox = ((gy / 38) % 2) * 16;
          const cx = (gx + ox) % size;
          const col = palette[idx++ % palette.length];
          for (let p = 0; p < 5; p++) {
            const a = (p / 5) * Math.PI * 2;
            drawCircle(data, size, cx + Math.cos(a) * 7, gy + Math.sin(a) * 7, 4.5, col, 0.9);
          }
          drawCircle(data, size, cx, gy, 3.2, [254, 240, 138], 0.95);
          drawCircle(data, size, cx + 10, gy + 9, 3, [22, 163, 74], 0.85);
        }
      }
    } else if (spec.textureStyle === 'denim') {
      // Golden orange denim seam stitching stripes
      for (let y = 0; y < size; y += 6) {
        if (y % 12 < 6) {
          setPixel(data, size, 12, y, accent[0], accent[1], accent[2]);
          setPixel(data, size, 13, y, accent[0], accent[1], accent[2]);
        }
      }
    }
  });
}

function createShawlPatternTexture() {
  return makeTexture(256, (data, size) => {
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        // Cream center with intricate traditional crimson borders
        const borderBand = x < 44 || x > size - 44 || (x > 54 && x < 70) || (x > size - 70 && x < size - 54);
        if (borderBand) {
          const motif = ((x + y) % 16 < 4) || ((x - y + 256) % 16 < 4);
          if (motif) {
            setPixel(data, size, x, y, 245, 232, 205);
          } else {
            setPixel(data, size, x, y, 168, 36, 44);
          }
        } else {
          const weave = (x + y) % 6 === 0 ? -6 : 4;
          setPixel(data, size, x, y, 238 + weave, 224 + weave, 198 + weave);
        }
      }
    }
  });
}

function createHeadbandStripeTexture() {
  return makeTexture(128, (data, size) => {
    for (let y = 0; y < size; y++) {
      const band = y / size;
      let col = [220, 38, 38]; // Red
      if (band > 0.34 && band < 0.66) col = [248, 250, 252]; // White
      else if (band >= 0.66) col = [29, 78, 216]; // Blue
      for (let x = 0; x < size; x++) {
        setPixel(data, size, x, y, col[0], col[1], col[2]);
      }
    }
  });
}

// ---------------------------------------------------------------------------
// 5 Character Reference Specifications
// ---------------------------------------------------------------------------
export const FIVE_CHARACTER_SPECS = [
  {
    id: 'aarav',
    name: 'Aarav',
    role: 'Friendly Boy',
    filename: 'aarav.glb',
    gender: 'male',
    isElder: false,
    skinColor: '#F3C29F',
    cheekColor: '#F48B84',
    hairColor: '#261812',
    eyeColor: '#5B321C',
    lipColor: '#C96D68',
    outfitColor: '#1D54A6', // Denim jacket blue
    innerShirtColor: '#F8FAFC', // White hoodie
    outfitAccent: '#E09F3E', // Denim stitch / brass buttons
    pantsColor: '#1E3A5F',
    shoeColor: '#F1F5F9',
    textureStyle: 'denim',
    bodyBuild: 'youth',
    hairVariant: 'voluminous-swept',
    facialHair: 'none',
    expressionDefault: 'friendly-smile',
    accessories: ['white-hoodie', 'denim-jacket'],
  },
  {
    id: 'siya',
    name: 'Siya',
    role: 'Expressive Girl',
    filename: 'siya.glb',
    gender: 'female',
    isElder: false,
    skinColor: '#F6C8AE',
    cheekColor: '#FB7185',
    hairColor: '#1B1114',
    eyeColor: '#4D2918',
    lipColor: '#D64B6C',
    outfitColor: '#EC4899', // Pink Indian embroidered outfit
    innerShirtColor: '#F472B6',
    outfitAccent: '#FDE68A',
    pantsColor: '#BE185D',
    shoeColor: '#D97706',
    textureStyle: 'pink-embroidered',
    bodyBuild: 'slim',
    hairVariant: 'long-wavy',
    facialHair: 'none',
    expressionDefault: 'warm-smile',
    accessories: ['red-bindi', 'gold-jhumkas', 'gold-pendant', 'pink-dupatta'],
  },
  {
    id: 'bablu',
    name: 'Bablu',
    role: 'Comedy King',
    filename: 'bablu.glb',
    gender: 'male',
    isElder: false,
    skinColor: '#ECA87F',
    cheekColor: '#F47B6A',
    hairColor: '#1C1917',
    eyeColor: '#3F2312',
    lipColor: '#C46460',
    outfitColor: '#FFFBEB', // Colorful floral overshirt base
    innerShirtColor: '#FACC15', // Yellow inner T-shirt
    outfitAccent: '#EF4444',
    pantsColor: '#334155',
    shoeColor: '#EA580C',
    textureStyle: 'floral',
    bodyBuild: 'comedy-stocky',
    hairVariant: 'curly-afro',
    facialHair: 'curved-moustache',
    expressionDefault: 'playful-grin',
    accessories: ['striped-headband', 'floral-shirt', 'yellow-tee', 'neck-cord'],
  },
  {
    id: 'dadaji',
    name: 'Dadaji',
    role: 'Wise Mentor',
    filename: 'dadaji.glb',
    gender: 'male',
    isElder: true,
    skinColor: '#E5B293',
    cheekColor: '#DB8A7A',
    hairColor: '#E5E7EB',
    eyeColor: '#452719',
    lipColor: '#BA7670',
    outfitColor: '#F5EFE2', // Cream kurta
    innerShirtColor: '#F5EFE2',
    outfitAccent: '#B91C1C', // Red-cream shawl
    pantsColor: '#F3EAD8',
    shoeColor: '#78350F',
    textureStyle: 'kurta-shawl',
    bodyBuild: 'elder',
    hairVariant: 'swept-white',
    facialHair: 'white-beard-moustache',
    expressionDefault: 'wise-warmth',
    accessories: ['round-glasses', 'traditional-shawl'],
  },
  {
    id: 'rudra',
    name: 'Rudra',
    role: 'Attitude Boy',
    filename: 'rudra.glb',
    gender: 'male',
    isElder: false,
    skinColor: '#E6AE8C',
    cheekColor: '#D67C74',
    hairColor: '#161418',
    eyeColor: '#3B2114',
    lipColor: '#B56B67',
    outfitColor: '#18181B', // Black leather jacket
    innerShirtColor: '#0B0B0E', // Black tee
    outfitAccent: '#CBD5E1', // Silver hardware & Om pendant
    pantsColor: '#111827',
    shoeColor: '#09090B',
    textureStyle: 'leather',
    bodyBuild: 'athletic',
    hairVariant: 'styled-tousled',
    facialHair: 'stubble-beard-moustache',
    expressionDefault: 'confident-smirk',
    accessories: ['leather-jacket', 'om-pendant'],
  },
];

// ---------------------------------------------------------------------------
// Geometry Tagging & Skinning Helpers
// ---------------------------------------------------------------------------
const BONE_NAMES = [
  'Hips',          // 0
  'Spine',         // 1
  'Chest',         // 2
  'Neck',          // 3
  'Head',          // 4
  'Jaw',           // 5
  'LeftEye',       // 6
  'RightEye',      // 7
  'LeftShoulder',  // 8
  'LeftUpperArm',  // 9
  'LeftForearm',   // 10
  'LeftHand',      // 11
  'RightShoulder', // 12
  'RightUpperArm', // 13
  'RightForearm',  // 14
  'RightHand',     // 15
  'LeftUpperLeg',  // 16
  'LeftLowerLeg',  // 17
  'LeftFoot',      // 18
  'RightUpperLeg', // 19
  'RightLowerLeg', // 20
  'RightFoot',     // 21
];

const BONE_INDEX = Object.fromEntries(BONE_NAMES.map((n, i) => [n, i]));

export const MORPH_TARGET_NAMES = [
  'jawOpen',
  'mouthClose',
  'mouthSmile',
  'mouthFrown',
  'viseme_aa',
  'viseme_E',
  'viseme_I',
  'viseme_O',
  'viseme_U',
  'viseme_FF',
  'viseme_PP',
  'eyeBlinkLeft',
  'eyeBlinkRight',
  'eyeLookIn',
  'eyeLookOut',
  'browInnerUp',
  'browDownLeft',
  'browDownRight',
  'exprHappy',
  'exprSad',
  'exprAngry',
  'exprSurprise',
];

function createBoneHierarchy(spec) {
  const bones = {};
  const addBone = (name, parent, x, y, z) => {
    const b = new THREE.Bone();
    b.name = name;
    b.position.set(x, y, z);
    if (parent) parent.add(b);
    bones[name] = b;
    return b;
  };

  const hipY = 0.88;
  const isSlim = spec.bodyBuild === 'slim' || spec.bodyBuild === 'youth';
  const shoulderHalf = isSlim ? 0.21 : spec.bodyBuild === 'comedy-stocky' ? 0.27 : 0.245;

  const hips = addBone('Hips', null, 0, hipY, 0);
  const spine = addBone('Spine', hips, 0, 0.14, 0);
  const chest = addBone('Chest', spine, 0, 0.22, 0);
  const neck = addBone('Neck', chest, 0, 0.24, 0);
  const head = addBone('Head', neck, 0, 0.22, 0.01);
  addBone('Jaw', head, 0, -0.06, 0.08);
  addBone('LeftEye', head, -0.075, 0.055, 0.192);
  addBone('RightEye', head, 0.075, 0.055, 0.192);

  const lSh = addBone('LeftShoulder', chest, -shoulderHalf * 0.55, 0.18, 0);
  const lUA = addBone('LeftUpperArm', lSh, -shoulderHalf * 0.45, 0, 0);
  const lFA = addBone('LeftForearm', lUA, -0.03, -0.25, 0);
  addBone('LeftHand', lFA, -0.01, -0.24, 0.02);

  const rSh = addBone('RightShoulder', chest, shoulderHalf * 0.55, 0.18, 0);
  const rUA = addBone('RightUpperArm', rSh, shoulderHalf * 0.45, 0, 0);
  const rFA = addBone('RightForearm', rUA, 0.03, -0.25, 0);
  addBone('RightHand', rFA, 0.01, -0.24, 0.02);

  const hipX = isSlim ? 0.105 : 0.125;
  const lUL = addBone('LeftUpperLeg', hips, -hipX, -0.04, 0);
  const lLL = addBone('LeftLowerLeg', lUL, 0, -0.4, 0);
  addBone('LeftFoot', lLL, 0, -0.4, 0.04);

  const rUL = addBone('RightUpperLeg', hips, hipX, -0.04, 0);
  const rLL = addBone('RightLowerLeg', rUL, 0, -0.4, 0);
  addBone('RightFoot', rLL, 0, -0.4, 0.04);

  hips.updateMatrixWorld(true);
  const boneList = BONE_NAMES.map((name) => bones[name]);
  const skeleton = new THREE.Skeleton(boneList);
  return { hips, bones, boneList, skeleton };
}

function attachSkinAttributes(geo, primaryBone, secondaryBone = null, primaryWeight = 1.0) {
  const g = geo.clone();
  if (!g.index) {
    const posCount = g.attributes.position.count;
    const idx = posCount > 65535 ? new Uint32Array(posCount) : new Uint16Array(posCount);
    for (let i = 0; i < posCount; i++) idx[i] = i;
    g.setIndex(new THREE.BufferAttribute(idx, 1));
  }
  if (!g.attributes.normal) g.computeVertexNormals();
  g.normalizeNormals();
  if (!g.attributes.uv) {
    const count = g.attributes.position.count;
    g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(count * 2), 2));
  }
  const count = g.attributes.position.count;
  const skinIndices = new Uint16Array(count * 4);
  const skinWeights = new Float32Array(count * 4);
  const b0 = BONE_INDEX[primaryBone] ?? 0;
  const b1 = secondaryBone ? (BONE_INDEX[secondaryBone] ?? b0) : 0;
  const w0 = secondaryBone ? primaryWeight : 1.0;
  const w1 = secondaryBone ? 1.0 - primaryWeight : 0.0;
  for (let i = 0; i < count; i++) {
    skinIndices[i * 4] = b0;
    skinIndices[i * 4 + 1] = b1;
    skinWeights[i * 4] = w0;
    skinWeights[i * 4 + 1] = w1;
  }
  g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(skinIndices, 4));
  g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(skinWeights, 4));
  return g;
}

function transformGeo(geo, tx = 0, ty = 0, tz = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) {
  const m = new THREE.Matrix4().compose(
    new THREE.Vector3(tx, ty, tz),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)),
    new THREE.Vector3(sx, sy, sz)
  );
  geo.applyMatrix4(m);
  return geo;
}

function buildBodySkinnedMesh(spec, skeleton, mats) {
  // Build unified multi-material SkinnedMesh across Legs, Shoes, Torso, Jacket/Kurta/Shawl, Neck, Arms & 5-Finger Hands
  const isSlim = spec.bodyBuild === 'slim' || spec.bodyBuild === 'youth';
  const isStocky = spec.bodyBuild === 'comedy-stocky';
  const torsoWidth = isSlim ? 0.92 : isStocky ? 1.18 : 1.04;
  const hipX = isSlim ? 0.105 : 0.125;
  const shX = isSlim ? 0.21 : isStocky ? 0.27 : 0.245;

  const partsByMat = new Map();
  const pushPart = (matIdx, geo, boneName, secBone = null, w = 1) => {
    const skinnedGeo = attachSkinAttributes(geo, boneName, secBone, w);
    if (!partsByMat.has(matIdx)) partsByMat.set(matIdx, []);
    partsByMat.get(matIdx).push(skinnedGeo);
  };

  // Legs + Shoes (in world coordinates matching neutral bind pose)
  for (const [side, ulBone, llBone, fBone] of [
    [-1, 'LeftUpperLeg', 'LeftLowerLeg', 'LeftFoot'],
    [1, 'RightUpperLeg', 'RightLowerLeg', 'RightFoot'],
  ]) {
    const x = side * hipX;
    pushPart(mats.pantsIdx, transformGeo(new THREE.CapsuleGeometry(0.072, 0.26, 8, 14), x, 0.66, 0), ulBone);
    pushPart(mats.pantsIdx, transformGeo(new THREE.CapsuleGeometry(0.058, 0.26, 8, 14), x, 0.28, 0), llBone);
    pushPart(
      mats.shoeIdx,
      transformGeo(new THREE.SphereGeometry(0.068, 14, 12), x, 0.055, 0.04, 0, 0, 0, 1.0, 0.62, 1.6),
      fBone
    );
    pushPart(
      mats.accentIdx,
      transformGeo(new THREE.CylinderGeometry(0.068, 0.072, 0.02, 14), x, 0.012, 0.04, 0, 0, 0, 1.0, 1.0, 1.55),
      fBone
    );
  }

  // Pelvis / Hips
  pushPart(
    mats.pantsIdx,
    transformGeo(new THREE.SphereGeometry(0.185, 20, 16), 0, 0.88, 0, 0, 0, 0, torsoWidth * 0.96, 0.68, 0.72),
    'Hips'
  );

  // Inner shirt/kurta torso sculpted with LatheGeometry
  const profile = spec.id === 'siya'
    ? [
        new THREE.Vector2(0.0, 0.0),
        new THREE.Vector2(0.21, 0.02),
        new THREE.Vector2(0.175, 0.19),
        new THREE.Vector2(0.185, 0.34),
        new THREE.Vector2(0.20, 0.48),
        new THREE.Vector2(0.11, 0.56),
        new THREE.Vector2(0.0, 0.56),
      ]
    : [
        new THREE.Vector2(0.0, 0.0),
        new THREE.Vector2(0.2, 0.02),
        new THREE.Vector2(isStocky ? 0.25 : 0.21, 0.18),
        new THREE.Vector2(0.23, 0.36),
        new THREE.Vector2(0.22, 0.49),
        new THREE.Vector2(0.11, 0.56),
        new THREE.Vector2(0.0, 0.56),
      ];
  const innerTorso = transformGeo(
    new THREE.LatheGeometry(profile, 28),
    0,
    0.88,
    0,
    0,
    0,
    0,
    torsoWidth,
    1.0,
    0.72
  );
  const innerMatIdx =
    spec.id === 'aarav' || spec.id === 'bablu' || spec.id === 'rudra'
      ? mats.innerIdx
      : mats.outfitIdx;
  pushPart(innerMatIdx, innerTorso, 'Chest', 'Spine', 0.68);

  // Character-specific layered outer garments on torso!
  if (spec.id === 'aarav') {
    // Blue Denim Jacket open panels + folded collar + buttons + white hoodie hood
    for (const side of [-1, 1]) {
      const panel = transformGeo(
        new THREE.CylinderGeometry(0.19, 0.195, 0.48, 18, 1, false, side < 0 ? 0.45 : -Math.PI + 0.45, Math.PI * 0.72),
        side * 0.032,
        1.14,
        0.015,
        0,
        0,
        0,
        torsoWidth * 1.03,
        1.0,
        0.78
      );
      pushPart(mats.outfitIdx, panel, 'Chest', 'Spine', 0.72);
      // Pocket flap
      const pocket = transformGeo(new THREE.BoxGeometry(0.08, 0.07, 0.02), side * 0.11, 1.21, 0.175);
      pushPart(mats.outfitIdx, pocket, 'Chest');
      const btn = transformGeo(new THREE.CylinderGeometry(0.01, 0.01, 0.012, 10), side * 0.11, 1.22, 0.19, Math.PI / 2);
      pushPart(mats.accentIdx, btn, 'Chest');
    }
    // White hoodie collar / hood resting behind neck
    const hood = transformGeo(
      new THREE.TorusGeometry(0.145, 0.048, 12, 22, Math.PI * 1.2),
      0,
      1.42,
      -0.04,
      Math.PI / 2 + 0.3,
      0,
      Math.PI * 0.9
    );
    pushPart(mats.innerIdx, hood, 'Chest', 'Neck', 0.75);
  } else if (spec.id === 'siya') {
    // Traditional embroidered kurti flared hem + pink draped dupatta + gold pendant necklace
    const skirt = transformGeo(new THREE.CylinderGeometry(0.195, 0.275, 0.26, 26), 0, 0.84, 0, 0, 0, 0, torsoWidth, 1.0, 0.78);
    pushPart(mats.outfitIdx, skirt, 'Hips', 'Spine', 0.75);
    const dupattaCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.18, 0.94, -0.14),
      new THREE.Vector3(-0.17, 1.26, -0.11),
      new THREE.Vector3(-0.14, 1.43, 0.02),
      new THREE.Vector3(-0.07, 1.28, 0.16),
      new THREE.Vector3(0.07, 1.08, 0.17),
    ]);
    pushPart(
      mats.innerIdx,
      transformGeo(new THREE.TubeGeometry(dupattaCurve, 22, 0.036, 10, false), 0, 0, 0, 0, 0, 0, 1.15, 1.0, 0.45),
      'Chest'
    );
    const chain = transformGeo(
      new THREE.TorusGeometry(0.095, 0.006, 8, 22, Math.PI * 1.1),
      0,
      1.44,
      0.03,
      Math.PI / 2 + 0.35,
      0,
      Math.PI - 0.2
    );
    pushPart(mats.goldIdx, chain, 'Neck');
    pushPart(mats.goldIdx, transformGeo(new THREE.OctahedronGeometry(0.015, 0), 0, 1.38, 0.125), 'Chest');
  } else if (spec.id === 'bablu') {
    // Colorful open floral overshirt panels over yellow tee + thin neck cord
    for (const side of [-1, 1]) {
      const panel = transformGeo(
        new THREE.CylinderGeometry(0.22, 0.23, 0.48, 18, 1, false, side < 0 ? 0.48 : -Math.PI + 0.48, Math.PI * 0.72),
        side * 0.035,
        1.14,
        0.014,
        0,
        0,
        0,
        torsoWidth * 1.03,
        1.0,
        0.78
      );
      pushPart(mats.outfitIdx, panel, 'Chest', 'Spine', 0.7);
    }
    const cord = transformGeo(
      new THREE.TorusGeometry(0.095, 0.005, 8, 20, Math.PI * 1.15),
      0,
      1.42,
      0.03,
      Math.PI / 2 + 0.35,
      0,
      Math.PI - 0.22
    );
    pushPart(mats.shoeIdx, cord, 'Neck');
  } else if (spec.id === 'dadaji') {
    // Cream kurta placket + red/cream patterned traditional shawl draped cleanly over both shoulders
    const shawlMatIdx = mats.shawlIdx ?? mats.accentIdx;
    for (const side of [-1, 1]) {
      const drapeCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(side * 0.12, 0.96, 0.17),
        new THREE.Vector3(side * 0.15, 1.24, 0.16),
        new THREE.Vector3(side * 0.16, 1.44, 0.01),
        new THREE.Vector3(side * 0.14, 1.22, -0.15),
        new THREE.Vector3(side * 0.11, 0.98, -0.15),
      ]);
      pushPart(
        shawlMatIdx,
        transformGeo(new THREE.TubeGeometry(drapeCurve, 22, 0.056, 10, false), 0, 0, 0, 0, 0, 0, 1.25, 1.0, 0.42),
        'Chest',
        'Spine',
        0.75
      );
    }
  } else if (spec.id === 'rudra') {
    // Black leather biker jacket lapels + silver zippers + prominent silver Om medallion pendant!
    for (const side of [-1, 1]) {
      const panel = transformGeo(
        new THREE.CylinderGeometry(0.205, 0.205, 0.48, 18, 1, false, side < 0 ? 0.42 : -Math.PI + 0.42, Math.PI * 0.74),
        side * 0.032,
        1.14,
        0.015,
        0,
        0,
        0,
        torsoWidth * 1.03,
        1.0,
        0.78
      );
      pushPart(mats.outfitIdx, panel, 'Chest', 'Spine', 0.72);
      const zip = transformGeo(new THREE.BoxGeometry(0.012, 0.34, 0.016), side * 0.08, 1.13, 0.175, 0, 0, side * 0.06);
      pushPart(mats.accentIdx, zip, 'Chest');
    }
    const chain = transformGeo(
      new THREE.TorusGeometry(0.1, 0.0055, 8, 22, Math.PI * 1.18),
      0,
      1.42,
      0.03,
      Math.PI / 2 + 0.35,
      0,
      Math.PI - 0.25
    );
    pushPart(mats.accentIdx, chain, 'Neck');
    // Silver Om coin medallion
    pushPart(
      mats.accentIdx,
      transformGeo(new THREE.CylinderGeometry(0.034, 0.034, 0.008, 18), 0, 1.32, 0.168, Math.PI / 2),
      'Chest'
    );
    pushPart(
      mats.outfitIdx,
      transformGeo(new THREE.TorusGeometry(0.015, 0.004, 8, 16), 0, 1.32, 0.173),
      'Chest'
    );
  }

  // Neck
  pushPart(mats.skinIdx, transformGeo(new THREE.CylinderGeometry(0.065, 0.078, 0.15, 16), 0, 1.49, 0.005), 'Neck', 'Chest', 0.7);

  // Arms + 5-Finger Stylized Hands
  const sleeveMatIdx = spec.id === 'siya' ? mats.outfitIdx : mats.outfitIdx;
  for (const [side, uaBone, faBone, hBone] of [
    [-1, 'LeftUpperArm', 'LeftForearm', 'LeftHand'],
    [1, 'RightUpperArm', 'RightForearm', 'RightHand'],
  ]) {
    const armX = side * shX;
    // Rounded shoulder cap blended with Chest so overhead dance poses never detach the arm
    const shoulderCap = transformGeo(
      new THREE.SphereGeometry(0.066, 14, 12),
      armX,
      1.41,
      0,
      0,
      0,
      0,
      1.05,
      0.98,
      1.0
    );
    pushPart(sleeveMatIdx, shoulderCap, uaBone, 'Chest', 0.65);

    const ua = transformGeo(new THREE.CapsuleGeometry(0.056, 0.19, 8, 14), armX + side * 0.015, 1.29, 0, 0, 0, side * 0.12);
    pushPart(sleeveMatIdx, ua, uaBone);

    const fa = transformGeo(
      new THREE.CapsuleGeometry(0.046, 0.17, 8, 14),
      armX + side * 0.035,
      1.04,
      0.01,
      0,
      0,
      side * 0.06
    );
    pushPart(spec.id === 'siya' ? mats.skinIdx : sleeveMatIdx, fa, faBone);

    const hx = armX + side * 0.045;
    const hy = 0.88;
    const hz = 0.025;
    pushPart(
      mats.skinIdx,
      transformGeo(new THREE.SphereGeometry(0.045, 12, 10), hx, hy, hz, 0, 0, 0, 0.9, 1.05, 0.85),
      hBone
    );
    // Thumb + 4 fingers
    pushPart(
      mats.skinIdx,
      transformGeo(new THREE.CapsuleGeometry(0.012, 0.032, 6, 8), hx - side * 0.038, hy + 0.005, hz + 0.02, 0.2, 0, side * 0.6),
      hBone
    );
    for (let f = 0; f < 4; f++) {
      const fx = hx + (f - 1.5) * 0.019;
      pushPart(
        mats.skinIdx,
        transformGeo(new THREE.CapsuleGeometry(0.009, 0.034, 6, 8), fx, hy - 0.048, hz + 0.015, 0.18),
        hBone
      );
    }
  }

  // Merge per material index, then merge with groups into a single clean SkinnedMesh!
  const matIndices = Array.from(partsByMat.keys()).sort((a, b) => a - b);
  const perMatGeos = [];
  const usedMaterials = [];
  for (const mIdx of matIndices) {
    const mergedSub = BufferGeometryUtils.mergeGeometries(partsByMat.get(mIdx), false);
    perMatGeos.push(mergedSub);
    usedMaterials.push(mats.list[mIdx]);
  }
  const finalGeo = BufferGeometryUtils.mergeGeometries(perMatGeos, true);
  finalGeo.computeBoundingBox();
  finalGeo.computeBoundingSphere();

  const skinnedBody = new THREE.SkinnedMesh(finalGeo, usedMaterials);
  skinnedBody.name = `${spec.name}_BodySkinnedMesh`;
  skinnedBody.bind(skeleton);
  return skinnedBody;
}

// ---------------------------------------------------------------------------
// Sculpted Morph-Target Head SkinnedMesh (22 Facial Blendshapes!)
// ---------------------------------------------------------------------------
function buildHeadMorphSkinnedMesh(spec, skeleton, skinMat, lipMat, browMat, lidMat) {
  // Base head sphere centered to match Head bone world position (0, 1.70, 0.01) + cy (0.02) = (0, 1.72, 0.01)
  const headCenter = new THREE.Vector3(0, 1.72, 0.01);
  const baseSphere = new THREE.SphereGeometry(0.245, 32, 24);
  const posAttr = baseSphere.attributes.position;

  for (let i = 0; i < posAttr.count; i++) {
    let x = posAttr.getX(i);
    let y = posAttr.getY(i);
    let z = posAttr.getZ(i);
    const nx = x / 0.245;
    const ny = y / 0.245;
    const nz = z / 0.245;

    // Cheek fullness
    const cheekF = Math.exp(-Math.pow((ny + 0.12) * 2.6, 2));
    x *= 1 + cheekF * (spec.id === 'bablu' ? 0.14 : 0.08);

    // Orbital eye socket recesses
    if (nz > 0.35) {
      const lDist = Math.hypot(nx + 0.34, ny - 0.13);
      const rDist = Math.hypot(nx - 0.34, ny - 0.13);
      const indent = Math.exp(-Math.pow(lDist * 4.2, 2)) + Math.exp(-Math.pow(rDist * 4.2, 2));
      z -= indent * 0.022;
    }

    // Brow ridge & contoured jawline
    if (ny < -0.3) {
      const chinT = Math.min(1, (-ny - 0.3) / 0.7);
      x *= 1 - chinT * (spec.gender === 'female' ? 0.25 : 0.16);
      y -= chinT * 0.022;
      if (nz > 0) z += chinT * 0.018;
    }
    if (spec.gender === 'female') {
      x *= 0.93;
      y *= 1.03;
    } else if (spec.isElder) {
      y *= 1.05;
    } else if (spec.id === 'rudra') {
      x *= 0.96;
      y *= 1.05;
    }

    posAttr.setXYZ(i, x + headCenter.x, y + headCenter.y, z + headCenter.z);
  }
  baseSphere.computeVertexNormals();
  const faceGeo = attachSkinAttributes(baseSphere, 'Head');

  // Sculpted Upper & Lower Lip curves + Eyelids + Brows merged into HeadMorphMesh so ALL morph targets deform them cleanly!
  const upperLipGeo = attachSkinAttributes(
    transformGeo(new THREE.TorusGeometry(0.052, 0.011, 10, 20, Math.PI), 0, headCenter.y - 0.095, headCenter.z + 0.228, 0.12, 0, 0, 1.15, 0.42, 1.0),
    'Head'
  );
  const lowerLipGeo = attachSkinAttributes(
    transformGeo(new THREE.TorusGeometry(0.05, 0.012, 10, 20, Math.PI), 0, headCenter.y - 0.104, headCenter.z + 0.226, 0.12, 0, Math.PI, 1.1, 0.45, 1.0),
    'Jaw',
    'Head',
    0.75
  );
  const leftLidGeo = attachSkinAttributes(
    transformGeo(
      new THREE.SphereGeometry(0.058, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.34),
      -0.075,
      headCenter.y + 0.035,
      headCenter.z + 0.192,
      -0.08,
      0,
      0,
      1.0,
      1.06,
      0.88
    ),
    'Head'
  );
  const rightLidGeo = attachSkinAttributes(
    transformGeo(
      new THREE.SphereGeometry(0.058, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.34),
      0.075,
      headCenter.y + 0.035,
      headCenter.z + 0.192,
      -0.08,
      0,
      0,
      1.0,
      1.06,
      0.88
    ),
    'Head'
  );
  const browR = spec.gender === 'female' ? 0.008 : 0.013;
  const browCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.045, -0.006, -0.012),
    new THREE.Vector3(0, 0.012, 0.006),
    new THREE.Vector3(0.045, -0.008, -0.012),
  ]);
  const leftBrowGeo = attachSkinAttributes(
    transformGeo(new THREE.TubeGeometry(browCurve, 14, browR, 8, false), -0.078, headCenter.y + 0.112, headCenter.z + 0.236, 0, 0, spec.id === 'rudra' ? -0.14 : 0.06),
    'Head'
  );
  const rightBrowGeo = attachSkinAttributes(
    transformGeo(new THREE.TubeGeometry(browCurve, 14, browR, 8, false), 0.078, headCenter.y + 0.112, headCenter.z + 0.236, 0, 0, spec.id === 'rudra' ? 0.14 : -0.06),
    'Head'
  );

  // Assign part tags per vertex so morph deltas target exact facial regions cleanly!
  const partGeos = [faceGeo, upperLipGeo, lowerLipGeo, leftLidGeo, rightLidGeo, leftBrowGeo, rightBrowGeo];
  const partTagOffsets = [];
  let cursor = 0;
  for (let p = 0; p < partGeos.length; p++) {
    const cnt = partGeos[p].attributes.position.count;
    partTagOffsets.push({ part: p, start: cursor, end: cursor + cnt });
    cursor += cnt;
  }

  const headMerged = BufferGeometryUtils.mergeGeometries(partGeos, true);
  const pos = headMerged.attributes.position;
  const vCount = pos.count;
  const baseArr = new Float32Array(pos.array);

  const partOf = new Uint8Array(vCount);
  for (const seg of partTagOffsets) {
    partOf.fill(seg.part, seg.start, seg.end);
  }

  const morphBuffers = MORPH_TARGET_NAMES.map(() => new Float32Array(baseArr));

  for (let i = 0; i < vCount; i++) {
    const x = baseArr[i * 3];
    const y = baseArr[i * 3 + 1];
    const z = baseArr[i * 3 + 2];
    const lx = x - headCenter.x;
    const ly = y - headCenter.y;
    const lz = z - headCenter.z;
    const part = partOf[i];

    const mouthProximity =
      Math.exp(-Math.pow((ly + 0.1) * 14, 2)) *
      Math.exp(-Math.pow(lx * 10, 2)) *
      THREE.MathUtils.smoothstep(lz, 0.08, 0.23);
    const lowerJawMask =
      THREE.MathUtils.smoothstep(-ly, 0.03, 0.22) * THREE.MathUtils.smoothstep(lz, -0.02, 0.18);
    const cheekMask =
      Math.exp(-Math.pow((ly + 0.04) * 11, 2)) *
      THREE.MathUtils.smoothstep(Math.abs(lx), 0.05, 0.2) *
      THREE.MathUtils.smoothstep(lz, 0.02, 0.2);

    const setDelta = (targetName, dx, dy, dz) => {
      const mIdx = MORPH_TARGET_NAMES.indexOf(targetName);
      if (mIdx < 0) return;
      morphBuffers[mIdx][i * 3] = x + dx;
      morphBuffers[mIdx][i * 3 + 1] = y + dy;
      morphBuffers[mIdx][i * 3 + 2] = z + dz;
    };

    // 1. jawOpen & viseme_aa
    if (part === 2 || part === 0) {
      const drop = part === 2 ? -0.058 : -lowerJawMask * 0.052;
      setDelta('jawOpen', 0, drop, -lowerJawMask * 0.008);
      setDelta('viseme_aa', lx * 0.04 * mouthProximity, drop * 0.96, 0);
    }

    // 2. mouthClose / viseme_PP
    if (part === 1 || part === 2) {
      const squeeze = part === 1 ? -0.01 : 0.01;
      setDelta('mouthClose', 0, squeeze, -0.004);
      setDelta('viseme_PP', 0, squeeze * 1.15, -0.005);
    }

    // 3. mouthSmile / viseme_E / exprHappy
    if (part === 0 || part === 1 || part === 2) {
      const cornerLift = Math.max(0, Math.abs(lx) - 0.018) * 0.45 * (part === 0 ? mouthProximity : 1.0);
      const widen = lx * (part === 0 ? mouthProximity * 0.14 + cheekMask * 0.12 : 0.18);
      const cheekLift = cheekMask * 0.022;
      setDelta('mouthSmile', widen, cornerLift + cheekLift, cheekMask * 0.012);
      setDelta('viseme_E', widen * 0.92, cornerLift * 0.65 - (part === 2 ? 0.016 : 0), 0);
      setDelta('exprHappy', widen * 1.05, cornerLift * 1.2 + cheekLift, cheekMask * 0.014);
    }

    // 4. mouthFrown / exprSad
    if (part === 0 || part === 1 || part === 2) {
      const cornerDrop = -Math.max(0, Math.abs(lx) - 0.015) * 0.48 * (part === 0 ? mouthProximity : 1.0);
      setDelta('mouthFrown', -lx * 0.05, cornerDrop, 0);
      setDelta('exprSad', -lx * 0.05, cornerDrop * 1.1, 0);
    }

    // 5. viseme_I
    if (part === 0 || part === 1 || part === 2) {
      setDelta('viseme_I', lx * 0.1 * (part === 0 ? mouthProximity : 1), part === 2 ? -0.024 : 0.008 * mouthProximity, 0);
    }

    // 6. viseme_O & viseme_U
    if (part === 0 || part === 1 || part === 2) {
      const pucker = part === 0 ? mouthProximity : 1.0;
      setDelta('viseme_O', -lx * 0.24 * pucker, part === 2 ? -0.042 : part === 1 ? 0.014 : -lowerJawMask * 0.032, 0.022 * pucker);
      setDelta('viseme_U', -lx * 0.34 * pucker, part === 2 ? -0.014 : 0.005 * pucker, 0.03 * pucker);
    }

    // 7. viseme_FF
    if (part === 1 || part === 2) {
      setDelta('viseme_FF', 0, part === 1 ? 0.01 : 0.012, part === 2 ? -0.014 : 0.006);
    }

    // 8. Eye blinking (Left / Right Upper Lids lower cleanly)
    if (part === 3) {
      setDelta('eyeBlinkLeft', 0, -0.056, 0.012);
    }
    if (part === 4) {
      setDelta('eyeBlinkRight', 0, -0.056, 0.012);
    }
    if (part === 3 || part === 4) {
      setDelta('exprSurprise', 0, 0.018, -0.008);
      setDelta('exprAngry', 0, -0.014, 0.006);
      setDelta('exprSad', 0, -0.01, 0.004);
    }

    // 9. Eye look (subtle brow/lid follow on eyeLookIn / eyeLookOut)
    if (part === 3 || part === 4) {
      const inward = lx < 0 ? 0.006 : -0.006;
      setDelta('eyeLookIn', inward, 0, 0);
      setDelta('eyeLookOut', -inward, 0, 0);
    }

    // 10. Brows & full expressions (browInnerUp, browDownLeft, browDownRight, exprSad, exprAngry, exprSurprise)
    if (part === 5 || part === 6) {
      const innerFactor = 1 - THREE.MathUtils.clamp((Math.abs(lx) - 0.04) / 0.08, 0, 1);
      setDelta('browInnerUp', 0, 0.022 * innerFactor + 0.008, 0.004);
      setDelta('exprSurprise', 0, 0.028, 0.006);
      setDelta('exprSad', 0, 0.018 * innerFactor - 0.006, 0.004);
      setDelta('exprHappy', 0, 0.014, 0.003);
      setDelta('exprAngry', 0, -0.018 * innerFactor - 0.006, 0.008);
      if (part === 5) setDelta('browDownLeft', 0, -0.022 * innerFactor - 0.006, 0.008);
      if (part === 6) setDelta('browDownRight', 0, -0.022 * innerFactor - 0.006, 0.008);
    }
    if ((part === 0 || part === 2) && part !== 1) {
      // Surprise jaw drop
      const drop = part === 2 ? -0.046 : -lowerJawMask * 0.042;
      setDelta('exprSurprise', 0, drop, 0);
    }
  }

  headMerged.morphTargetsRelative = false;
  headMerged.morphAttributes.position = morphBuffers.map(
    (arr) => new THREE.BufferAttribute(arr, 3)
  );
  headMerged.computeBoundingBox();
  headMerged.computeBoundingSphere();

  const headMaterials = [skinMat, lipMat, lipMat, lidMat, lidMat, browMat, browMat];
  const headSkinned = new THREE.SkinnedMesh(headMerged, headMaterials);
  headSkinned.name = 'HeadMorphMesh';
  headSkinned.morphTargetDictionary = Object.fromEntries(
    MORPH_TARGET_NAMES.map((name, idx) => [name, idx])
  );
  headSkinned.morphTargetInfluences = new Array(MORPH_TARGET_NAMES.length).fill(0);
  headSkinned.bind(skeleton);
  return headSkinned;
}

// ---------------------------------------------------------------------------
// Bone-Attached Facial Details, Hair, Eyes, Glasses, Accessories
// ---------------------------------------------------------------------------
function populateHeadAndBoneFeatures(spec, bones, mats) {
  const headBone = bones.Head;
  const jawBone = bones.Jaw;
  const leftEyeBone = bones.LeftEye;
  const rightEyeBone = bones.RightEye;

  const skinMat = mats.list[mats.skinIdx];
  const hairMat = mats.list[mats.hairIdx];
  const accentMat = mats.list[mats.accentIdx];
  const goldMat = mats.list[mats.goldIdx];

  // Local offset from Head bone (0, 1.76, 0.01) -> sphere center (0, 0.02, 0)
  const cy = 0.02;

  // Ears
  for (const side of [-1, 1]) {
    const ear = new THREE.Mesh(new THREE.SphereGeometry(0.052, 14, 12), skinMat);
    ear.scale.set(0.48, 1.05, 0.8);
    ear.position.set(side * 0.242, cy - 0.01, -0.01);
    headBone.add(ear);

    if (spec.id === 'siya') {
      // Gold Jhumka bell earrings
      const stud = new THREE.Mesh(new THREE.SphereGeometry(0.012, 10, 8), goldMat);
      stud.position.set(side * 0.252, cy - 0.052, 0.008);
      const bell = new THREE.Mesh(new THREE.ConeGeometry(0.024, 0.036, 14), goldMat);
      bell.position.set(side * 0.254, cy - 0.082, 0.008);
      headBone.add(stud, bell);
    }
  }

  // Sculpted Nose
  const noseScale = spec.isElder ? 1.15 : spec.gender === 'female' ? 0.86 : 1.0;
  const noseTip = new THREE.Mesh(new THREE.SphereGeometry(0.025 * noseScale, 14, 12), skinMat);
  noseTip.position.set(0, cy - 0.018, 0.242);
  noseTip.scale.set(1.05, 0.9, 1.12);
  const noseBridge = new THREE.Mesh(new THREE.CapsuleGeometry(0.014 * noseScale, 0.04, 6, 10), skinMat);
  noseBridge.position.set(0, cy + 0.006, 0.236);
  noseBridge.rotation.x = -0.32;
  headBone.add(noseTip, noseBridge);

  // Expressive Eyes mounted on LeftEye & RightEye bones (so eye saccades & tracking rotate the irises!)
  const scleraMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.1, metalness: 0.0 });
  const irisMat = new THREE.MeshStandardMaterial({ map: mats.irisTex, roughness: 0.12, metalness: 0.04 });
  for (const eyeBone of [leftEyeBone, rightEyeBone]) {
    const sclera = new THREE.Mesh(new THREE.SphereGeometry(0.054, 20, 16), scleraMat);
    sclera.scale.set(1.0, 1.06, 0.85);
    eyeBone.add(sclera);

    const iris = new THREE.Mesh(new THREE.CircleGeometry(0.036, 24), irisMat);
    iris.position.set(0, 0, 0.047);
    eyeBone.add(iris);
  }

  // Teeth + Tongue mounted on Jaw bone + Upper Teeth on Head bone
  const teethMat = new THREE.MeshStandardMaterial({ color: 0xfefcf6, roughness: 0.22 });
  const tongueMat = new THREE.MeshStandardMaterial({ color: 0xe66a78, roughness: 0.45 });
  const cavityMat = new THREE.MeshStandardMaterial({ color: 0x380a16, roughness: 0.9 });

  const cavity = new THREE.Mesh(new THREE.SphereGeometry(0.048, 14, 10), cavityMat);
  cavity.scale.set(1.15, 0.45, 0.65);
  cavity.position.set(0, cy - 0.1, 0.185);
  headBone.add(cavity);

  const upperTeeth = new THREE.Mesh(
    new THREE.CylinderGeometry(0.04, 0.04, 0.015, 14, 1, true, -Math.PI * 0.35, Math.PI * 0.7),
    teethMat
  );
  upperTeeth.position.set(0, cy - 0.088, 0.172);
  headBone.add(upperTeeth);

  const lowerTeeth = new THREE.Mesh(
    new THREE.CylinderGeometry(0.037, 0.037, 0.013, 14, 1, true, -Math.PI * 0.3, Math.PI * 0.6),
    teethMat
  );
  lowerTeeth.position.set(0, -0.025, 0.092);
  jawBone.add(lowerTeeth);

  const tongue = new THREE.Mesh(new THREE.SphereGeometry(0.028, 12, 10), tongueMat);
  tongue.scale.set(1.05, 0.42, 0.95);
  tongue.position.set(0, -0.032, 0.105);
  jawBone.add(tongue);

  // Character-specific Hair, Bindi, Headband, Moustache, Beard & Spectacles
  const hairCap = new THREE.Mesh(
    new THREE.SphereGeometry(
      spec.isElder ? 0.262 : 0.264,
      26,
      20,
      0,
      Math.PI * 2,
      0,
      Math.PI * (spec.isElder ? 0.48 : spec.hairVariant === 'long-wavy' ? 0.54 : 0.52)
    ),
    hairMat
  );
  hairCap.rotation.x = spec.isElder ? -0.68 : spec.hairVariant === 'long-wavy' ? -0.56 : -0.58;
  hairCap.position.set(0, cy + (spec.isElder ? 0.022 : 0.024), spec.isElder ? -0.02 : -0.018);
  headBone.add(hairCap);

  if (spec.hairVariant === 'voluminous-swept') {
    // Aarav: thick voluminous wavy swept tufts
    const tuftSpecs = [
      [-0.1, 0.24, 0.08, 0.28, 0.35],
      [0.0, 0.265, 0.1, 0.32, 0.0],
      [0.11, 0.24, 0.08, 0.28, -0.35],
      [-0.18, 0.17, 0.02, 0.1, 0.55],
      [0.18, 0.17, 0.02, 0.1, -0.55],
      [0.0, 0.22, -0.08, -0.25, 0],
    ];
    for (const [tx, ty, tz, rx, rz] of tuftSpecs) {
      const tuft = new THREE.Mesh(new THREE.CapsuleGeometry(0.068, 0.13, 8, 12), hairMat);
      tuft.position.set(tx, cy + ty, tz);
      tuft.rotation.set(rx, 0, rz);
      headBone.add(tuft);
    }
  } else if (spec.hairVariant === 'long-wavy') {
    // Siya: long flowing dark wavy hair + red bindi
    const backHair = new THREE.Mesh(new THREE.CapsuleGeometry(0.21, 0.32, 10, 18), hairMat);
    backHair.scale.set(1.16, 1.0, 0.58);
    backHair.position.set(0, cy - 0.15, -0.13);
    headBone.add(backHair);
    for (const side of [-1, 1]) {
      const lockCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(side * 0.15, cy + 0.18, 0.06),
        new THREE.Vector3(side * 0.23, cy + 0.04, 0.04),
        new THREE.Vector3(side * 0.22, cy - 0.14, 0.06),
        new THREE.Vector3(side * 0.19, cy - 0.3, 0.08),
      ]);
      headBone.add(new THREE.Mesh(new THREE.TubeGeometry(lockCurve, 20, 0.052, 10, false), hairMat));
    }
    const bindiMat = new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.25 });
    const bindi = new THREE.Mesh(new THREE.SphereGeometry(0.011, 12, 10), bindiMat);
    bindi.scale.set(1, 1.2, 0.35);
    bindi.position.set(0, cy + 0.098, 0.248);
    headBone.add(bindi);
  } else if (spec.hairVariant === 'curly-afro') {
    // Bablu: curly afro puffs + red/white/blue striped headband + thick curved black moustache
    const puffGeo = new THREE.SphereGeometry(0.072, 14, 12);
    const puffs = [
      [-0.17, 0.19, 0.05],
      [-0.08, 0.25, 0.08],
      [0.05, 0.26, 0.08],
      [0.17, 0.19, 0.05],
      [-0.14, 0.23, -0.08],
      [0.14, 0.23, -0.08],
      [0.0, 0.26, -0.04],
    ];
    for (const [px, py, pz] of puffs) {
      const puff = new THREE.Mesh(puffGeo, hairMat);
      puff.position.set(px, cy + py, pz);
      headBone.add(puff);
    }
    const headbandMat = new THREE.MeshStandardMaterial({ map: mats.headbandTex, roughness: 0.72 });
    const headband = new THREE.Mesh(new THREE.CylinderGeometry(0.258, 0.252, 0.052, 28, 1, true), headbandMat);
    headband.position.set(0, cy + 0.165, -0.008);
    headband.rotation.x = -0.32;
    headBone.add(headband);
  } else if (spec.hairVariant === 'swept-white') {
    // Dadaji: swept silver hair + sideburns + full white beard + moustache + round spectacles
    const sweepCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.15, cy + 0.19, 0.08),
      new THREE.Vector3(0, cy + 0.255, 0.1),
      new THREE.Vector3(0.14, cy + 0.21, 0.07),
    ]);
    headBone.add(new THREE.Mesh(new THREE.TubeGeometry(sweepCurve, 14, 0.04, 10, false), hairMat));
    for (const side of [-1, 1]) {
      const sb = new THREE.Mesh(new THREE.CapsuleGeometry(0.03, 0.1, 6, 10), hairMat);
      sb.position.set(side * 0.22, cy + 0.02, 0.04);
      headBone.add(sb);
    }
    // Round thin-framed wire spectacles
    const frameMat = new THREE.MeshStandardMaterial({ color: 0x374151, roughness: 0.25, metalness: 0.8 });
    const lensMat = new THREE.MeshStandardMaterial({
      color: 0xe0f2fe,
      transparent: true,
      opacity: 0.22,
      roughness: 0.06,
    });
    for (const side of [-1, 1]) {
      const rim = new THREE.Mesh(new THREE.TorusGeometry(0.062, 0.0055, 10, 24), frameMat);
      rim.position.set(side * 0.078, cy + 0.035, 0.262);
      const lens = new THREE.Mesh(new THREE.CircleGeometry(0.059, 20), lensMat);
      lens.position.set(side * 0.078, cy + 0.035, 0.262);
      const armCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(side * 0.14, cy + 0.038, 0.256),
        new THREE.Vector3(side * 0.24, cy + 0.038, 0.08),
        new THREE.Vector3(side * 0.24, cy + 0.01, -0.04),
      ]);
      const arm = new THREE.Mesh(new THREE.TubeGeometry(armCurve, 12, 0.004, 6, false), frameMat);
      headBone.add(rim, lens, arm);
    }
    const bridge = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.004, 0.04, 8), frameMat);
    bridge.rotation.z = Math.PI / 2;
    bridge.position.set(0, cy + 0.042, 0.263);
    headBone.add(bridge);
  } else if (spec.hairVariant === 'styled-tousled') {
    // Rudra: thick styled tousled dark hair sweeping up cleanly from the hairline
    const tufts = [
      [-0.1, 0.23, 0.06, 0.35, 0.32],
      [0.01, 0.26, 0.075, 0.4, -0.08],
      [0.11, 0.225, 0.055, 0.3, -0.34],
      [-0.165, 0.16, 0.0, 0.14, 0.52],
      [0.165, 0.16, 0.0, 0.14, -0.52],
      [0.0, 0.21, -0.075, -0.32, 0],
    ];
    for (const [tx, ty, tz, rx, rz] of tufts) {
      const tuft = new THREE.Mesh(new THREE.CapsuleGeometry(0.066, 0.125, 8, 12), hairMat);
      tuft.position.set(tx, cy + ty, tz);
      tuft.rotation.set(rx, 0, rz);
      headBone.add(tuft);
    }
  }

  // Facial Hair (Bablu moustache, Dadaji white beard+moustache, Rudra stubble beard+moustache)
  if (spec.facialHair === 'curved-moustache' || spec.facialHair === 'white-beard-moustache') {
    const stacheRadius = spec.facialHair === 'curved-moustache' ? 0.018 : 0.016;
    for (const side of [-1, 1]) {
      const curve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(side * 0.004, cy - 0.062, 0.232),
        new THREE.Vector3(side * 0.045, cy - 0.056, 0.228),
        new THREE.Vector3(side * 0.092, cy - 0.07, 0.205),
        new THREE.Vector3(side * 0.118, cy - 0.052, 0.19),
      ]);
      headBone.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 16, stacheRadius, 8, false), hairMat));
    }
  }
  if (spec.facialHair === 'white-beard-moustache') {
    const beard = new THREE.Mesh(new THREE.SphereGeometry(0.145, 18, 16), hairMat);
    beard.scale.set(1.05, 1.02, 0.72);
    beard.position.set(0, -0.105, 0.065);
    jawBone.add(beard);
  } else if (spec.facialHair === 'stubble-beard-moustache') {
    const stubbleMat = new THREE.MeshStandardMaterial({ color: 0x262124, roughness: 0.85 });
    const beardJaw = new THREE.Mesh(new THREE.SphereGeometry(0.15, 18, 14, 0, Math.PI, Math.PI * 0.45, Math.PI * 0.5), stubbleMat);
    beardJaw.scale.set(0.94, 0.8, 0.72);
    beardJaw.position.set(0, -0.042, 0.036);
    jawBone.add(beardJaw);
    for (const side of [-1, 1]) {
      const stache = new THREE.Mesh(new THREE.CapsuleGeometry(0.0085, 0.038, 4, 8), stubbleMat);
      stache.rotation.z = Math.PI / 2 - side * 0.2;
      stache.position.set(side * 0.025, cy - 0.068, 0.238);
      headBone.add(stache);
    }
  }
}

// ---------------------------------------------------------------------------
// 4 Embedded Keyframe AnimationClips (Idle, APose, TPose, TalkTest)
// ---------------------------------------------------------------------------
function buildCharacterAnimationClips(bones) {
  const clips = [];

  // 1. APose (Bind Pose)
  const qIdentity = [0, 0, 0, 1];
  clips.push(
    new THREE.AnimationClip('APose', 0.5, [
      new THREE.QuaternionKeyframeTrack('Hips.quaternion', [0, 0.5], [...qIdentity, ...qIdentity]),
      new THREE.QuaternionKeyframeTrack('Head.quaternion', [0, 0.5], [...qIdentity, ...qIdentity]),
    ])
  );

  // 2. TPose (Arms horizontal out to sides for standard humanoid inspection)
  const qLArmT = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, -1.42));
  const qRArmT = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, 1.42));
  clips.push(
    new THREE.AnimationClip('TPose', 0.5, [
      new THREE.QuaternionKeyframeTrack(
        'LeftUpperArm.quaternion',
        [0, 0.5],
        [...qLArmT.toArray(), ...qLArmT.toArray()]
      ),
      new THREE.QuaternionKeyframeTrack(
        'RightUpperArm.quaternion',
        [0, 0.5],
        [...qRArmT.toArray(), ...qRArmT.toArray()]
      ),
    ])
  );

  // 3. Idle (3.2s looping breathing + subtle head motion + natural automatic eye blink)
  const tIdle = [0, 0.8, 1.6, 2.4, 3.2];
  const chestS0 = [1, 1, 1];
  const chestS1 = [1.022, 1.025, 1.02];
  const qH0 = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, 0)).toArray();
  const qH1 = new THREE.Quaternion().setFromEuler(new THREE.Euler(0.03, 0.06, 0.02)).toArray();
  const qH2 = new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.02, -0.06, -0.02)).toArray();

  // Morph track for blinking during Idle (requires full weight array size = MORPH_TARGET_NAMES.length per keyframe)
  const blinkIdxL = MORPH_TARGET_NAMES.indexOf('eyeBlinkLeft');
  const blinkIdxR = MORPH_TARGET_NAMES.indexOf('eyeBlinkRight');
  const morphLen = MORPH_TARGET_NAMES.length;
  const idleMorphTimes = [0, 1.35, 1.45, 1.55, 3.2];
  const idleMorphVals = [];
  for (let k = 0; k < idleMorphTimes.length; k++) {
    const arr = new Array(morphLen).fill(0);
    if (k === 2) {
      arr[blinkIdxL] = 1.0;
      arr[blinkIdxR] = 1.0;
    }
    idleMorphVals.push(...arr);
  }

  clips.push(
    new THREE.AnimationClip('Idle', 3.2, [
      new THREE.VectorKeyframeTrack('Chest.scale', tIdle, [...chestS0, ...chestS1, ...chestS0, ...chestS1, ...chestS0]),
      new THREE.QuaternionKeyframeTrack('Head.quaternion', tIdle, [...qH0, ...qH1, ...qH0, ...qH2, ...qH0]),
      new THREE.NumberKeyframeTrack('HeadMorphMesh.morphTargetInfluences', idleMorphTimes, idleMorphVals),
    ])
  );

  // 4. TalkTest (2.4s demonstration lip-sync + expression test clip)
  const talkTimes = [0, 0.4, 0.8, 1.2, 1.6, 2.0, 2.4];
  const talkVals = [];
  const idxJaw = MORPH_TARGET_NAMES.indexOf('jawOpen');
  const idxAA = MORPH_TARGET_NAMES.indexOf('viseme_aa');
  const idxO = MORPH_TARGET_NAMES.indexOf('viseme_O');
  const idxE = MORPH_TARGET_NAMES.indexOf('viseme_E');
  const idxSmile = MORPH_TARGET_NAMES.indexOf('mouthSmile');
  for (let k = 0; k < talkTimes.length; k++) {
    const arr = new Array(morphLen).fill(0);
    if (k === 1) {
      arr[idxJaw] = 0.75;
      arr[idxAA] = 0.85;
    } else if (k === 2) {
      arr[idxO] = 0.8;
      arr[idxJaw] = 0.45;
    } else if (k === 3) {
      arr[idxE] = 0.85;
      arr[idxSmile] = 0.65;
    } else if (k === 4) {
      arr[idxJaw] = 0.65;
      arr[idxAA] = 0.6;
    } else if (k === 5) {
      arr[idxSmile] = 0.9;
    }
    talkVals.push(...arr);
  }
  const qJawClosed = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, 0)).toArray();
  const qJawOpen = new THREE.Quaternion().setFromEuler(new THREE.Euler(0.22, 0, 0)).toArray();
  const qJawMid = new THREE.Quaternion().setFromEuler(new THREE.Euler(0.14, 0, 0)).toArray();
  clips.push(
    new THREE.AnimationClip('TalkTest', 2.4, [
      new THREE.NumberKeyframeTrack('HeadMorphMesh.morphTargetInfluences', talkTimes, talkVals),
      new THREE.QuaternionKeyframeTrack('Jaw.quaternion', talkTimes, [
        ...qJawClosed,
        ...qJawOpen,
        ...qJawMid,
        ...qJawClosed,
        ...qJawOpen,
        ...qJawClosed,
        ...qJawClosed,
      ]),
    ])
  );

  return clips;
}

// ---------------------------------------------------------------------------
// Export Single Character Scene -> .glb Binary
// ---------------------------------------------------------------------------
function buildAndExportCharacter(spec, outDir) {
  const scene = new THREE.Scene();
  scene.name = `${spec.name}_Scene`;

  const root = new THREE.Group();
  root.name = `${spec.name}_CharacterRoot`;
  scene.add(root);

  const { hips, bones, skeleton } = createBoneHierarchy(spec);
  root.add(hips);

  // PBR Textures & Materials
  const skinTex = createSkinDataTexture(spec.skinColor, spec.cheekColor, spec.isElder);
  const irisTex = createIrisDataTexture(spec.eyeColor);
  const hairTex = createHairDataTexture(spec.hairColor, spec.isElder);
  const outfitTex = createOutfitTexture(spec);
  const shawlTex = spec.id === 'dadaji' ? createShawlPatternTexture() : null;
  const headbandTex = spec.id === 'bablu' ? createHeadbandStripeTexture() : null;

  const skinMat = new THREE.MeshStandardMaterial({ map: skinTex, roughness: 0.56, metalness: 0.02 });
  const outfitMat = new THREE.MeshStandardMaterial({
    map: outfitTex,
    roughness: spec.textureStyle === 'leather' ? 0.34 : 0.72,
    metalness: spec.textureStyle === 'leather' ? 0.18 : 0.04,
  });
  const innerMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(spec.innerShirtColor),
    roughness: 0.78,
    metalness: 0.02,
  });
  const accentMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(spec.outfitAccent),
    roughness: spec.id === 'rudra' ? 0.2 : 0.42,
    metalness: spec.id === 'rudra' || spec.id === 'aarav' ? 0.8 : 0.12,
  });
  const pantsMat = new THREE.MeshStandardMaterial({ color: new THREE.Color(spec.pantsColor), roughness: 0.76 });
  const shoeMat = new THREE.MeshStandardMaterial({ color: new THREE.Color(spec.shoeColor), roughness: 0.42, metalness: 0.1 });
  const hairMat = new THREE.MeshStandardMaterial({ map: hairTex, roughness: 0.48, metalness: 0.06 });
  const goldMat = new THREE.MeshStandardMaterial({ color: 0xf4c44e, roughness: 0.22, metalness: 0.88 });
  const shawlMat = shawlTex ? new THREE.MeshStandardMaterial({ map: shawlTex, roughness: 0.78 }) : accentMat;
  const lipMat = new THREE.MeshStandardMaterial({ color: new THREE.Color(spec.lipColor), roughness: 0.38 });
  const lidMat = new THREE.MeshStandardMaterial({ map: skinTex, roughness: 0.54 });
  const browMat = new THREE.MeshStandardMaterial({ map: hairTex, roughness: 0.5 });

  const mats = {
    list: [skinMat, outfitMat, innerMat, accentMat, pantsMat, shoeMat, hairMat, goldMat, shawlMat],
    skinIdx: 0,
    outfitIdx: 1,
    innerIdx: 2,
    accentIdx: 3,
    pantsIdx: 4,
    shoeIdx: 5,
    hairIdx: 6,
    goldIdx: 7,
    shawlIdx: 8,
    irisTex,
    headbandTex,
  };

  const bodySkinned = buildBodySkinnedMesh(spec, skeleton, mats);
  const headSkinned = buildHeadMorphSkinnedMesh(spec, skeleton, skinMat, lipMat, browMat, lidMat);
  populateHeadAndBoneFeatures(spec, bones, mats);

  root.add(bodySkinned);
  root.add(headSkinned);

  const clips = buildCharacterAnimationClips(bones);
  root.animations = clips;

  return new Promise((resolve, reject) => {
    const exporter = new GLTFExporter();
    exporter.parse(
      root,
      (result) => {
        if (!(result instanceof ArrayBuffer)) {
          reject(new Error(`Expected binary ArrayBuffer for ${spec.filename}`));
          return;
        }
        const outPath = path.join(outDir, spec.filename);
        fs.writeFileSync(outPath, Buffer.from(result));
        resolve({
          id: spec.id,
          name: spec.name,
          outPath,
          bytes: result.byteLength,
          bones: BONE_NAMES.length,
          morphTargets: MORPH_TARGET_NAMES.length,
          clips: clips.map((c) => c.name),
        });
      },
      reject,
      { binary: true, animations: clips }
    );
  });
}

async function main() {
  installNodeGltfShims();
  const outDir = path.resolve(process.cwd(), 'public', 'models');
  fs.mkdirSync(outDir, { recursive: true });

  const results = [];
  for (const spec of FIVE_CHARACTER_SPECS) {
    const info = await buildAndExportCharacter(spec, outDir);
    results.push(info);
    console.log(
      `Generated ${info.outPath} (${(info.bytes / 1024).toFixed(1)} KB, ${info.bones} bones, ${info.morphTargets} morph targets, clips: ${info.clips.join(', ')})`
    );
  }
  return results;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
