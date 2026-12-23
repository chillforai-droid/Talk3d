import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const ROOT = process.cwd();
const SRC_GLB = path.join(ROOT, 'talk3d_indian_saree_textured.glb');
const OUT_GLB = path.join(ROOT, 'public/models/indian-saree-woman.glb');

// Target normalized humanoid height (matches Aarav/Siya/Bablu/Dadaji/Rudra ~1.72m)
const TARGET_HEIGHT = 1.72;
// Raw mesh symmetry check confirms nose tip, lips, chin & forehead are centered at x = 0.0002 (no shift needed!)
const CENTER_SHIFT_X = 0.0;

// --- Pure Node PNG Encoder (zero external dependencies) ---
const CRC_TABLE = new Uint32Array(256);
for (let i = 0; i < 256; i++) {
  let c = i;
  for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
  CRC_TABLE[i] = c >>> 0;
}
function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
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
function encodePngRgba(width, height, rgba) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (stride + 1)] = 0; // filter None
    rgba.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
  }
  const idat = zlib.deflateSync(raw, { level: 6 });
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  return Buffer.concat([sig, pngChunk('IHDR', ihdr), pngChunk('IDAT', idat), pngChunk('IEND', Buffer.alloc(0))]);
}

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}
function smoothstep(e0, e1, x) {
  const t = clamp((x - e0) / (e1 - e0 || 1e-6), 0, 1);
  return t * t * (3 - 2 * t);
}
function lerp(a, b, t) {
  return a + (b - a) * t;
}
function blendPixel(buf, w, h, x, y, r, g, b, a) {
  if (x < 0 || y < 0 || x >= w || y >= h || a <= 0) return;
  const idx = (y * w + x) * 4;
  const k = clamp(a, 0, 1);
  buf[idx] = clamp(Math.round(buf[idx] * (1 - k) + r * k), 0, 255);
  buf[idx + 1] = clamp(Math.round(buf[idx + 1] * (1 - k) + g * k), 0, 255);
  buf[idx + 2] = clamp(Math.round(buf[idx + 2] * (1 - k) + b * k), 0, 255);
  buf[idx + 3] = 255;
}
function setPixel(buf, w, h, x, y, r, g, b, a = 255) {
  if (x < 0 || y < 0 || x >= w || y >= h) return;
  const idx = (y * w + x) * 4;
  buf[idx] = clamp(Math.round(r), 0, 255);
  buf[idx + 1] = clamp(Math.round(g), 0, 255);
  buf[idx + 2] = clamp(Math.round(b), 0, 255);
  buf[idx + 3] = a;
}
function pad4(buf, padByte = 0x00) {
  const rem = buf.length % 4;
  return rem === 0 ? buf : Buffer.concat([buf, Buffer.alloc(4 - rem, padByte)]);
}
function eulerToQuat(rx, ry, rz) {
  const c1 = Math.cos(rx / 2), s1 = Math.sin(rx / 2);
  const c2 = Math.cos(ry / 2), s2 = Math.sin(ry / 2);
  const c3 = Math.cos(rz / 2), s3 = Math.sin(rz / 2);
  return [
    s1 * c2 * c3 + c1 * s2 * s3,
    c1 * s2 * c3 - s1 * c2 * s3,
    c1 * c2 * s3 + s1 * s2 * c3,
    c1 * c2 * c3 - s1 * s2 * s3,
  ];
}

// Fast deterministic hash for subtle organic fabric/skin grain
function hash2(x, y) {
  const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
  return s - Math.floor(s);
}

/**
 * Generates a real 1024x1024 sRGB Albedo PNG + 512x512 MetallicRoughness PNG
 * divided into clean, non-overlapping UV islands:
 *   [0.00..0.50, 0.00..0.50] : Face Front (skin, blush, expressive eyes, kajal, brows, bindi, nose contour, rose-crimson lips)
 *   [0.50..1.00, 0.00..0.50] : Crimson Silk Saree & Blouse (woven twill texture, gold zari border, diamond motifs & scattered butis)
 *   [0.00..0.50, 0.50..0.75] : Dark Espresso Silk Hair (fine vertical strand streaks & warm glossy crown sheen)
 *   [0.50..0.75, 0.50..0.75] : Brushed Antique Gold Jewelry & Zari Trim (high metalness, fine filigree)
 *   [0.00..0.50, 0.75..1.00] : Arms / Hands / Neck / Feet Skin (smooth peach skin gradient + soft subtle grain)
 *   [0.50..0.75, 0.75..1.00] : Warm Brown Leather Sandals / Juttis (stitched leather grain & gold strap)
 *   [0.75..1.00, 0.50..1.00] : Blouse Embroidered Deep Crimson Accent (fine woven motif & gold border)
 */
function buildTextureAtlases() {
  const W = 1024;
  const H = 1024;
  const albedo = Buffer.alloc(W * H * 4);
  const mrW = 512;
  const mrH = 512;
  const mr = Buffer.alloc(mrW * mrH * 4); // glTF: G = roughness, B = metalness

  // Base fill: natural warm wheatish-peach skin, matte roughness
  for (let i = 0; i < W * H; i++) {
    albedo[i * 4] = 224; albedo[i * 4 + 1] = 172; albedo[i * 4 + 2] = 140; albedo[i * 4 + 3] = 255;
  }
  for (let i = 0; i < mrW * mrH; i++) {
    mr[i * 4] = 255; mr[i * 4 + 1] = 205; mr[i * 4 + 2] = 0; mr[i * 4 + 3] = 255;
  }

  // --- 1. FACE ISLAND: x=[0..512), y=[0..512) (centered symmetrically on raw X=0, y in [0.838,0.946]) ---
  const faceXToPx = (fx) => ((fx + 0.052) / 0.104) * 512;
  const faceYToPx = (fy) => ((0.946 - fy) / 0.108) * 512;

  for (let y = 0; y < 512; y++) {
    const fy = 0.946 - (y / 512) * 0.108;
    for (let x = 0; x < 512; x++) {
      const fx = -0.052 + (x / 512) * 0.104;
      const g = (hash2(x, y) - 0.5) * 2.2;

      // Soft natural Indian wheatish-peach skin with gentle symmetric contour
      const distCenter = Math.hypot(fx / 0.042, (fy - 0.892) / 0.052);
      const shade = 1 - smoothstep(0.35, 1.15, distCenter) * 0.15;
      let r = 229 * shade + g;
      let gr = 176 * shade + g * 0.8;
      let b = 144 * shade + g * 0.7;

      // Subtle under-chin & jawline warm depth
      const chinShade = smoothstep(0.856, 0.839, fy);
      r *= 1 - chinShade * 0.10;
      gr *= 1 - chinShade * 0.13;
      b *= 1 - chinShade * 0.15;

      // Soft symmetric cheek blush
      for (const s of [-1, 1]) {
        const dBlush = Math.hypot((fx - s * 0.023) / 0.014, (fy - 0.883) / 0.010);
        const blush = (1 - smoothstep(0.0, 1.0, dBlush)) * 0.16;
        r = lerp(r, 206, blush);
        gr = lerp(gr, 118, blush);
        b = lerp(b, 108, blush);
      }

      // Sculpted nose bridge highlight & soft side shadow aligned precisely to y=0.875..0.900
      const noseH = Math.exp(-Math.pow(fx / 0.0038, 2)) * Math.exp(-Math.pow((fy - 0.888) / 0.013, 2));
      r += noseH * 11; gr += noseH * 9; b += noseH * 6;
      for (const s of [-1, 1]) {
        const noseSide = Math.exp(-Math.pow((fx - s * 0.0075) / 0.0038, 2)) * Math.exp(-Math.pow((fy - 0.885) / 0.012, 2));
        r -= noseSide * 19; gr -= noseSide * 21; b -= noseSide * 19;
      }
      // Subtle nostrils right under nose tip peakZ (y=0.875)
      for (const s of [-1, 1]) {
        const dNos = Math.hypot((fx - s * 0.0052) / 0.0024, (fy - 0.874) / 0.0015);
        const nos = 1 - smoothstep(0.25, 1.0, dNos);
        r = lerp(r, 128, nos * 0.58);
        gr = lerp(gr, 80, nos * 0.58);
        b = lerp(b, 64, nos * 0.58);
      }
      // Soft philtrum shadow between nose and upper lip
      const phil = Math.exp(-Math.pow(fx / 0.0040, 2)) * Math.exp(-Math.pow((fy - 0.869) / 0.004, 2));
      r -= phil * 9; gr -= phil * 11; b -= phil * 10;

      // Clean symmetric hairline framing upper forehead & sculpted side bangs
      const topHairFade = smoothstep(0.931, 0.941, fy - Math.abs(fx) * 0.25);
      const templeLimit = fy > 0.905 ? 0.029 : 0.039;
      const sideHairFade = smoothstep(templeLimit - 0.003, templeLimit + 0.005, Math.abs(fx)) * smoothstep(0.848, 0.885, fy);
      const hairFade = Math.max(topHairFade, sideHairFade * 0.94);
      if (hairFade > 0) {
        r = lerp(r, 32, hairFade);
        gr = lerp(gr, 20, hairFade);
        b = lerp(b, 18, hairFade);
      }

      setPixel(albedo, W, H, x, y, r, gr, b, 255);
      if (x % 2 === 0 && y % 2 === 0) setPixel(mr, mrW, mrH, x >> 1, y >> 1, 255, Math.round(lerp(202, 136, hairFade)), 0, 255);
    }
  }

  // Paint delicate centered traditional maroon-gold Bindi at forehead (0, 0.923)
  {
    const bx = faceXToPx(0.0);
    const by = faceYToPx(0.923);
    for (let dy = -11; dy <= 11; dy++) {
      for (let dx = -11; dx <= 11; dx++) {
        const d = Math.hypot(dx, dy);
        if (d <= 7.6) blendPixel(albedo, W, H, Math.round(bx + dx), Math.round(by + dy), 196, 152, 60, 1 - smoothstep(6.2, 7.6, d));
        if (d <= 5.8) blendPixel(albedo, W, H, Math.round(bx + dx), Math.round(by + dy), 132, 16, 28, 1 - smoothstep(4.4, 5.8, d));
      }
    }
  }

  // Paint Soft Natural Feathered Eyebrows symmetrically around x=0
  for (const s of [-1, 1]) {
    for (let t = 0; t <= 1; t += 0.004) {
      const fx = s * lerp(0.0078, 0.0265, t);
      const arch = Math.sin(t * Math.PI) * 0.0036 - t * 0.0012;
      const fy = 0.9125 + arch;
      const thickness = lerp(4.0, 1.7, Math.pow(t, 1.3));
      const px = faceXToPx(fx);
      const py = faceYToPx(fy);
      for (let dy = -6; dy <= 6; dy++) {
        for (let dx = -4; dx <= 4; dx++) {
          const d = Math.hypot(dx, dy);
          if (d <= thickness) {
            blendPixel(albedo, W, H, Math.round(px + dx), Math.round(py + dy), 36, 22, 18, (1 - smoothstep(thickness - 1.6, thickness, d)) * 0.85);
          }
        }
      }
    }
  }

  // Paint Natural Almond Indian Eyes symmetrically centered at x=±0.0172, y=0.901
  for (const s of [-1, 1]) {
    const ecx = s * 0.0172;
    const ecy = 0.901;
    const rx = 0.0080;
    const ry = 0.0037;
    const x0 = Math.floor(faceXToPx(ecx - rx * 1.45));
    const x1 = Math.ceil(faceXToPx(ecx + rx * 1.45));
    const y0 = Math.floor(faceYToPx(ecy + ry * 2.0));
    const y1 = Math.ceil(faceYToPx(ecy - ry * 2.0));
    for (let py = y0; py <= y1; py++) {
      const fy = 0.946 - (py / 512) * 0.108;
      for (let px = x0; px <= x1; px++) {
        const fx = -0.052 + (px / 512) * 0.104;
        const nx = (fx - ecx) / rx;
        const ny = (fy - ecy) / ry;
        const almond = nx * nx + ny * ny * (1 + 0.18 * nx * nx);
        if (almond <= 1.0) {
          const topShade = smoothstep(0.05, 0.95, ny) * 0.24;
          const cornerShade = smoothstep(0.55, 1.0, Math.abs(nx)) * 0.16;
          let er = 232 * (1 - topShade - cornerShade * 0.5);
          let eg = 220 * (1 - topShade - cornerShade * 0.65);
          let eb = 212 * (1 - topShade - cornerShade * 0.72);

          const di = Math.hypot((fx - ecx) / 0.0037, (fy - ecy) / 0.0037);
          if (di < 1.0) {
            const rim = smoothstep(0.68, 1.0, di);
            er = lerp(74, 26, rim);
            eg = lerp(42, 16, rim);
            eb = lerp(24, 12, rim);
            const lowerGlow = Math.exp(-Math.pow((fy - (ecy - 0.0013)) / 0.0017, 2)) * (1 - smoothstep(0.25, 0.75, di));
            er += lowerGlow * 28; eg += lowerGlow * 16; eb += lowerGlow * 6;
          }
          if (di < 0.46) {
            er = 16; eg = 10; eb = 12;
          }
          const c1 = Math.hypot((fx - (ecx + s * 0.0011)) / 0.0010, (fy - (ecy + 0.0011)) / 0.0010);
          const catchA = (1 - smoothstep(0.35, 1.0, c1)) * 0.85;
          er = lerp(er, 248, catchA); eg = lerp(eg, 244, catchA); eb = lerp(eb, 240, catchA);

          blendPixel(albedo, W, H, px, py, er, eg, eb, 1 - smoothstep(0.80, 1.0, almond));
          if (px % 2 === 0 && py % 2 === 0) setPixel(mr, mrW, mrH, px >> 1, py >> 1, 255, 62, 0, 255);
        }

        const upperDist = Math.abs(ny - Math.sqrt(Math.max(0, 1 - Math.min(1, nx * nx * 0.92))));
        if (Math.abs(nx) <= 1.15 && ny > -0.1 && upperDist < 0.34) {
          blendPixel(albedo, W, H, px, py, 24, 16, 16, (1 - smoothstep(0.10, 0.34, upperDist)) * 0.86);
        }
        const lowerDist = Math.abs(ny + Math.sqrt(Math.max(0, 1 - Math.min(1, nx * nx * 0.95))));
        if (Math.abs(nx) <= 0.98 && ny < 0.0 && lowerDist < 0.22) {
          blendPixel(albedo, W, H, px, py, 44, 28, 24, (1 - smoothstep(0.06, 0.22, lowerDist)) * 0.50);
        }
      }
    }
  }

  // Paint Soft Natural Rose-Terracotta Lips dead-centered right on sculpted mouth ridge (x=0, y=0.863)
  {
    const mcy = 0.863;
    const x0 = Math.floor(faceXToPx(-0.016));
    const x1 = Math.ceil(faceXToPx(0.016));
    const y0 = Math.floor(faceYToPx(mcy + 0.008));
    const y1 = Math.ceil(faceYToPx(mcy - 0.008));
    for (let py = y0; py <= y1; py++) {
      const fy = 0.946 - (py / 512) * 0.108;
      for (let px = x0; px <= x1; px++) {
        const fx = -0.052 + (px / 512) * 0.104;
        const nx = fx / 0.0124;
        if (Math.abs(nx) > 1.04) continue;
        const smileCurve = nx * nx * 0.0007;
        const yRel = fy - (mcy + smileCurve);
        const bowDip = Math.exp(-Math.pow(nx / 0.28, 2)) * 0.0010;
        const upperTop = Math.max(0, (1 - nx * nx) * 0.0036 - bowDip);
        const lowerBot = -Math.max(0, Math.pow(Math.max(0, 1 - nx * nx), 0.78) * 0.0042);

        if (yRel <= upperTop && yRel >= lowerBot) {
          const isUpper = yRel >= 0;
          const sheen = isUpper ? 0.88 : 1.02 + Math.exp(-Math.pow((yRel + 0.0020) / 0.0013, 2)) * Math.exp(-Math.pow(nx / 0.5, 2)) * 0.18;
          const edge = Math.min(
            isUpper ? (upperTop - yRel) / 0.0012 : (yRel - lowerBot) / 0.0012,
            (1.02 - Math.abs(nx)) / 0.18
          );
          blendPixel(albedo, W, H, px, py, 166 * sheen, 66 * sheen, 68 * sheen, clamp(edge, 0, 1) * 0.88);
          if (px % 2 === 0 && py % 2 === 0) setPixel(mr, mrW, mrH, px >> 1, py >> 1, 255, 132, 0, 255);
        }
        const creaseDist = Math.abs(yRel);
        if (Math.abs(nx) < 0.90 && creaseDist < 0.00085) {
          blendPixel(albedo, W, H, px, py, 88, 30, 34, (1 - creaseDist / 0.00085) * 0.60);
        }
      }
    }
  }

  // --- 2. SAREE ISLAND: x=[512..1024), y=[0..512) (rich Banarasi crimson silk + refined antique gold zari hem border) ---
  for (let y = 0; y < 512; y++) {
    const v = y / 512; // 0 = waist/chest, 1 = bottom hem
    for (let x = 512; x < 1024; x++) {
      const u = (x - 512) / 512;
      const warp = Math.sin(x * 1.1) * 2.5 + Math.sin(y * 1.35) * 2.0;
      const pleatShade = 1 + Math.sin(u * Math.PI * 18) * 0.11 + Math.cos(u * Math.PI * 6) * 0.04;
      let r = 142 * pleatShade + warp;
      let gr = 14 * pleatShade + warp * 0.25;
      let b = 32 * pleatShade + warp * 0.35;
      let rough = 176; // soft natural woven silk sheen (not shiny plastic)
      let metal = 0;

      // Refined antique gold zari hem border ONLY at bottom hem (v in [0.83..1.00]) & thin top trim
      const inHem = v >= 0.83;
      const inTopTrim = v <= 0.032;
      if (inHem || inTopTrim) {
        const localV = inHem ? (v - 0.83) / 0.17 : v / 0.032;
        const stripe = localV < 0.09 || localV > 0.91 || (localV > 0.46 && localV < 0.54);
        const paisley = Math.abs(((u * 30) % 1) - 0.5) + Math.abs(((localV * 3.5) % 1) - 0.5) < 0.28;
        if (stripe || paisley) {
          r = 204 + warp;
          gr = 158 + warp * 0.75;
          b = 64 + warp * 0.35;
          rough = 104;
          metal = 170;
        } else {
          r = 98; gr = 10; b = 24;
          rough = 160; metal = 24;
        }
      } else {
        // Subtle tiny Banarasi jacquard micro-butis (very refined, never loud cartoon dots)
        const cellU = (u * 14) % 1 - 0.5;
        const cellV = (v * 11) % 1 - 0.5;
        const dButi = Math.abs(cellU) + Math.abs(cellV);
        if (dButi < 0.048) {
          r = 198; gr = 150; b = 66;
          rough = 112; metal = 155;
        }
      }
      setPixel(albedo, W, H, x, y, r, gr, b, 255);
      if (x % 2 === 0 && y % 2 === 0) setPixel(mr, mrW, mrH, x >> 1, y >> 1, 255, rough, metal, 255);
    }
  }

  // --- 3. HAIR ISLAND: x=[0..512), y=[512..768) (deep natural black-espresso silk strands) ---
  for (let y = 512; y < 768; y++) {
    const v = (y - 512) / 256;
    const crownHighlight = Math.exp(-Math.pow((v - 0.28) / 0.14, 2)) * 18;
    for (let x = 0; x < 512; x++) {
      const strand = Math.sin(x * 0.75) * 6 + Math.sin(x * 2.1 + v * 5) * 4 + (hash2(x, y) - 0.5) * 2.5;
      setPixel(
        albedo, W, H, x, y,
        34 + crownHighlight + strand,
        22 + crownHighlight * 0.7 + strand * 0.6,
        20 + crownHighlight * 0.55 + strand * 0.5,
        255
      );
      if (x % 2 === 0 && y % 2 === 0) setPixel(mr, mrW, mrH, x >> 1, y >> 1, 255, 134, 0, 255);
    }
  }

  // --- 4. GOLD JEWELRY / BANGLES ISLAND: x=[512..768), y=[512..768) ---
  for (let y = 512; y < 768; y++) {
    for (let x = 512; x < 768; x++) {
      const brush = Math.sin(x * 0.28 + y * 0.12) * 8 + (Math.abs((x % 16) - 8) + Math.abs((y % 16) - 8) < 4 ? 12 : 0);
      setPixel(albedo, W, H, x, y, 208 + brush, 160 + brush * 0.76, 62 + brush * 0.35, 255);
      if (x % 2 === 0 && y % 2 === 0) setPixel(mr, mrW, mrH, x >> 1, y >> 1, 255, 92, 190, 255);
    }
  }

  // --- 5. BLOUSE / DEEP CRIMSON SILK ISLAND: x=[768..1024), y=[512..1024) ---
  for (let y = 512; y < 1024; y++) {
    const v = (y - 512) / 512;
    for (let x = 768; x < 1024; x++) {
      const u = (x - 768) / 256;
      const warp = Math.sin(x * 1.15) * 2.5 + Math.cos(y * 1.25) * 2.0;
      let r = 128 + warp, gr = 12, b = 28, rough = 178, metal = 0;
      const border = v > 0.90 || v < 0.05;
      const motif = Math.hypot((u * 10 % 1) - 0.5, (v * 14 % 1) - 0.5) < 0.06;
      if (border || motif) {
        r = 200 + warp; gr = 152 + warp * 0.7; b = 62; rough = 104; metal = 165;
      }
      setPixel(albedo, W, H, x, y, r, gr, b, 255);
      if (x % 2 === 0 && y % 2 === 0) setPixel(mr, mrW, mrH, x >> 1, y >> 1, 255, rough, metal, 255);
    }
  }

  // --- 6. BODY SKIN ISLAND (neck, arms, hands, ankles, feet): x=[0..512), y=[768..1024) ---
  for (let y = 768; y < 1024; y++) {
    const v = (y - 768) / 256;
    for (let x = 0; x < 512; x++) {
      const g = (hash2(x, y) - 0.5) * 2.5;
      const warmth = 1 - v * 0.06;
      setPixel(albedo, W, H, x, y, 224 * warmth + g, 172 * warmth + g * 0.8, 140 * warmth + g * 0.7, 255);
      // Matte realistic skin (no oily doll reflection)
      if (x % 2 === 0 && y % 2 === 0) setPixel(mr, mrW, mrH, x >> 1, y >> 1, 255, 202, 0, 255);
    }
  }

  // --- 7. SANDALS / JUTTI ISLAND: x=[512..768), y=[768..1024) ---
  for (let y = 768; y < 1024; y++) {
    const v = (y - 768) / 256;
    for (let x = 512; x < 768; x++) {
      const grain = (hash2(x, y) - 0.5) * 6;
      const stitch = Math.abs(v - 0.5) < 0.025 && (x % 14) < 6;
      setPixel(
        albedo, W, H, x, y,
        stitch ? 206 : 122 + grain,
        stitch ? 158 : 74 + grain * 0.7,
        stitch ? 66 : 38 + grain * 0.4,
        255
      );
      if (x % 2 === 0 && y % 2 === 0) setPixel(mr, mrW, mrH, x >> 1, y >> 1, 255, stitch ? 96 : 162, stitch ? 160 : 8, 255);
    }
  }

  return {
    albedoPng: encodePngRgba(W, H, albedo),
    mrPng: encodePngRgba(mrW, mrH, mr),
  };
}

// Classify a triangle using 3D ANATOMICAL POSITION first (fixes miscolored dark-brown arms
// and peach-colored back/side hair inside the source talk3d_indian_saree_textured.glb!)
function classifyIsland(x, y, z, r, g, b) {
  const ax = Math.abs(x);

  // 1. Sandals / footwear at base of feet
  if (y < 0.068 && r > 110 && g > 65 && b < 95) return 'sandal';

  // 2. Head & flowing hair region (tightly hugs real sculpted hair bangs & back-of-head!)
  if (y >= 0.795 && ax <= 0.118) {
    // Top crown above forehead hairline
    if (y >= 0.936) return 'hair';
    // Entire back of head and flowing hair behind ears
    if (z < 0.012) return 'hair';
    // Protruding sculpted hair bangs framing temples (z jumps forward to 0.078+ at y>=0.905)
    if (y >= 0.905 && ax > 0.022 && z > 0.076) return 'hair';
    if (y >= 0.905 && ax > 0.030) return 'hair';
    // Side framing locks flanking cheeks (|x| > 0.040) & slender neck (|x| > 0.032)
    if (y >= 0.840 && ax > 0.040) return 'hair';
    if (y < 0.840 && ax > 0.032) return 'hair';
    // Clean centered oval face
    if (y >= 0.840) return 'face';
    // Slender front neck
    return 'skin';
  }

  // 3. Arms, sleeves & hands (overrides miscolored dark-brown vertex colors in source GLB!)
  if (ax > 0.105 && y >= 0.720 && y <= 0.825) {
    // Antique gold wrist bangles right at |x| in [0.235..0.285]
    if (ax >= 0.235 && ax <= 0.285 && y >= 0.752 && y <= 0.798 && r > 165 && g > 120) return 'gold';
    // Seal upper blouse shoulder sleeves cleanly up to |x|=0.142 (zero jagged skin/gold shoulder hole)
    if (ax <= 0.142 && y >= 0.745 && y <= 0.802) return 'blouse';
    if (ax > 0.132) return 'skin';
  }

  // 4. Gold jewelry / zari border on torso/necklace/hem
  if (r > 195 && g > 140 && b < 95 && y > 0.025) return 'gold';

  // 5. Bare midriff/feet/ankles skin
  if (r > 210 && g > 155) return 'skin';

  // 6. Upper crimson blouse (y >= 0.655)
  if (y >= 0.655 && r > 120 && g < 60) return 'blouse';

  // 7. Crimson silk saree skirt & drape
  return 'saree';
}

function projectUv(island, x, y, z) {
  switch (island) {
    case 'face': {
      const u = clamp((x + 0.052) / 0.104, 0.008, 0.992) * 0.5;
      const v = clamp((0.946 - y) / 0.108, 0.008, 0.992) * 0.5;
      return [u, v];
    }
    case 'saree': {
      const tAng = Math.abs(Math.atan2(x, z)) / Math.PI;
      const u = 0.5 + (0.015 + tAng * 0.97) * 0.5;
      const v = (0.02 + clamp((0.68 - y) / 0.56, 0, 1) * 0.96) * 0.5;
      return [u, v];
    }
    case 'blouse': {
      const tAng = Math.abs(Math.atan2(x, z)) / Math.PI;
      const u = 0.75 + (0.02 + tAng * 0.96) * 0.25;
      const v = 0.5 + (0.02 + clamp((0.80 - y) / 0.16, 0, 1) * 0.96) * 0.5;
      return [u, v];
    }
    case 'hair': {
      const tAng = Math.abs(Math.atan2(x, z)) / Math.PI;
      const u = (0.02 + tAng * 0.96) * 0.5;
      const v = 0.5 + (0.02 + clamp((1.0 - y) / 0.22, 0, 1) * 0.96) * 0.25;
      return [u, v];
    }
    case 'gold': {
      const u = 0.5 + (0.04 + clamp((x + 0.35) / 0.70, 0, 1) * 0.92) * 0.25;
      const v = 0.5 + (0.04 + clamp((0.82 - y) / 0.80, 0, 1) * 0.92) * 0.25;
      return [u, v];
    }
    case 'sandal': {
      const u = 0.5 + (0.04 + clamp((x + 0.14) / 0.28, 0, 1) * 0.92) * 0.25;
      const v = 0.75 + (0.04 + clamp((z + 0.12) / 0.24, 0, 1) * 0.92) * 0.25;
      return [u, v];
    }
    case 'skin':
    default: {
      const u = (0.02 + clamp((x + 0.35) / 0.70, 0, 1) * 0.96) * 0.5;
      const v = 0.75 + (0.02 + clamp((0.90 - y) / 0.90, 0, 1) * 0.96) * 0.25;
      return [u, v];
    }
  }
}

function main() {
  if (!fs.existsSync(SRC_GLB)) throw new Error(`Missing source file: ${SRC_GLB}`);
  const src = fs.readFileSync(SRC_GLB);
  const jsonLen = src.readUInt32LE(12);
  const gltf = JSON.parse(src.subarray(20, 20 + jsonLen).toString('utf8'));
  const binStart = 20 + jsonLen + 8;
  const binLen = src.readUInt32LE(binStart - 4);
  const srcBin = src.subarray(binStart, binStart + binLen);

  const prim = gltf.meshes[0].primitives[0];
  const getBuf = (accIdx) => {
    const acc = gltf.accessors[accIdx];
    const bv = gltf.bufferViews[acc.bufferView];
    const start = (bv.byteOffset || 0) + (acc.byteOffset || 0);
    return { acc, buf: srcBin.subarray(start, start + bv.byteLength - (acc.byteOffset || 0)) };
  };

  const posInfo = getBuf(prim.attributes.POSITION);
  const normInfo = getBuf(prim.attributes.NORMAL);
  const colInfo = getBuf(prim.attributes.COLOR_0);
  const idxInfo = getBuf(prim.indices);
  const srcTriCount = Math.floor(idxInfo.acc.count / 3);

  const readIdx = (i) =>
    idxInfo.acc.componentType === 5125
      ? idxInfo.buf.readUInt32LE(i * 4)
      : idxInfo.buf.readUInt16LE(i * 2);

  // Split vertices per UV island so ZERO triangles stretch across island seams!
  const outVerts = []; // { x, y, z, nx, ny, nz, u, v, ux, uy, uz } (ux/uy/uz = unscaled centered coords)
  const outIndices = [];
  const vertKeyMap = new Map();

  for (let t = 0; t < srcTriCount; t++) {
    const i0 = readIdx(t * 3);
    const i1 = readIdx(t * 3 + 1);
    const i2 = readIdx(t * 3 + 2);
    // Compute triangle centroid & average vertex color to assign ONE clean UV island
    const ids = [i0, i1, i2];
    let cx = 0, cy = 0, cz = 0, cr = 0, cg = 0, cb = 0;
    for (const id of ids) {
      cx += posInfo.buf.readFloatLE(id * 12) + CENTER_SHIFT_X;
      cy += posInfo.buf.readFloatLE(id * 12 + 4);
      cz += posInfo.buf.readFloatLE(id * 12 + 8);
      cr += colInfo.buf[id * 4];
      cg += colInfo.buf[id * 4 + 1];
      cb += colInfo.buf[id * 4 + 2];
    }
    const island = classifyIsland(cx / 3, cy / 3, cz / 3, cr / 3, cg / 3, cb / 3);

    for (const id of ids) {
      const key = `${id}:${island}`;
      let outId = vertKeyMap.get(key);
      if (outId === undefined) {
        const ux = posInfo.buf.readFloatLE(id * 12) + CENTER_SHIFT_X;
        const uy = posInfo.buf.readFloatLE(id * 12 + 4);
        const uz = posInfo.buf.readFloatLE(id * 12 + 8);
        const nx = normInfo.buf.readFloatLE(id * 12);
        const ny = normInfo.buf.readFloatLE(id * 12 + 4);
        const nz = normInfo.buf.readFloatLE(id * 12 + 8);
        const [u, v] = projectUv(island, ux, uy, uz);
        outId = outVerts.length;
        outVerts.push({
          x: ux * TARGET_HEIGHT,
          y: uy * TARGET_HEIGHT,
          z: uz * TARGET_HEIGHT,
          nx, ny, nz,
          u, v,
          ux, uy, uz,
        });
        vertKeyMap.set(key, outId);
      }
      outIndices.push(outId);
    }
  }

  const vertCount = outVerts.length;
  const posBuf = Buffer.alloc(vertCount * 12);
  const normBuf = Buffer.alloc(vertCount * 12);
  const uvBuf = Buffer.alloc(vertCount * 8);
  const minPos = [Infinity, Infinity, Infinity];
  const maxPos = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < vertCount; i++) {
    const v = outVerts[i];
    posBuf.writeFloatLE(v.x, i * 12);
    posBuf.writeFloatLE(v.y, i * 12 + 4);
    posBuf.writeFloatLE(v.z, i * 12 + 8);
    normBuf.writeFloatLE(v.nx, i * 12);
    normBuf.writeFloatLE(v.ny, i * 12 + 4);
    normBuf.writeFloatLE(v.nz, i * 12 + 8);
    uvBuf.writeFloatLE(v.u, i * 8);
    uvBuf.writeFloatLE(v.v, i * 8 + 4);
    if (v.x < minPos[0]) minPos[0] = v.x; if (v.x > maxPos[0]) maxPos[0] = v.x;
    if (v.y < minPos[1]) minPos[1] = v.y; if (v.y > maxPos[1]) maxPos[1] = v.y;
    if (v.z < minPos[2]) minPos[2] = v.z; if (v.z > maxPos[2]) maxPos[2] = v.z;
  }

  const idxBuf = Buffer.alloc(outIndices.length * 4);
  for (let i = 0; i < outIndices.length; i++) idxBuf.writeUInt32LE(outIndices[i], i * 4);

  // --- 22-Bone Standard Humanoid Skeleton (exact match to TALK3D EXPECTED_BONES) ---
  const S = TARGET_HEIGHT;
  const BONES = [
    { name: 'Hips',           parent: -1, pos: [ 0.000 * S, 0.520 * S,  0.006 * S] }, // 0
    { name: 'Spine',          parent:  0, pos: [ 0.000 * S, 0.610 * S,  0.006 * S] }, // 1
    { name: 'Chest',          parent:  1, pos: [ 0.000 * S, 0.710 * S,  0.006 * S] }, // 2
    { name: 'Neck',           parent:  2, pos: [ 0.000 * S, 0.810 * S,  0.006 * S] }, // 3
    { name: 'Head',           parent:  3, pos: [ 0.000 * S, 0.848 * S,  0.008 * S] }, // 4
    { name: 'Jaw',            parent:  4, pos: [ 0.000 * S, 0.866 * S,  0.048 * S] }, // 5
    { name: 'LeftEye',        parent:  4, pos: [ 0.020 * S, 0.903 * S,  0.056 * S] }, // 6
    { name: 'RightEye',       parent:  4, pos: [-0.020 * S, 0.903 * S,  0.056 * S] }, // 7
    { name: 'LeftShoulder',   parent:  2, pos: [ 0.055 * S, 0.778 * S,  0.006 * S] }, // 8
    { name: 'LeftUpperArm',   parent:  8, pos: [ 0.106 * S, 0.781 * S,  0.006 * S] }, // 9
    { name: 'LeftForearm',    parent:  9, pos: [ 0.212 * S, 0.781 * S,  0.006 * S] }, // 10
    { name: 'LeftHand',       parent: 10, pos: [ 0.295 * S, 0.781 * S,  0.007 * S] }, // 11
    { name: 'RightShoulder',  parent:  2, pos: [-0.055 * S, 0.778 * S,  0.006 * S] }, // 12
    { name: 'RightUpperArm',  parent: 12, pos: [-0.106 * S, 0.781 * S,  0.006 * S] }, // 13
    { name: 'RightForearm',   parent: 13, pos: [-0.212 * S, 0.781 * S,  0.006 * S] }, // 14
    { name: 'RightHand',      parent: 14, pos: [-0.295 * S, 0.781 * S,  0.007 * S] }, // 15
    { name: 'LeftUpperLeg',   parent:  0, pos: [ 0.054 * S, 0.490 * S,  0.006 * S] }, // 16
    { name: 'LeftLowerLeg',   parent: 16, pos: [ 0.054 * S, 0.275 * S,  0.006 * S] }, // 17
    { name: 'LeftFoot',       parent: 17, pos: [ 0.054 * S, 0.050 * S,  0.025 * S] }, // 18
    { name: 'RightUpperLeg',  parent:  0, pos: [-0.054 * S, 0.490 * S,  0.006 * S] }, // 19
    { name: 'RightLowerLeg',  parent: 19, pos: [-0.054 * S, 0.275 * S,  0.006 * S] }, // 20
    { name: 'RightFoot',      parent: 20, pos: [-0.054 * S, 0.050 * S,  0.025 * S] }, // 21
  ];

  // Smooth anatomical skinning weights (JOINTS_0 uint8 VEC4, WEIGHTS_0 float32 VEC4)
  const jointsBuf = Buffer.alloc(vertCount * 4);
  const weightsBuf = Buffer.alloc(vertCount * 16);
  const B_HIPS = 0, B_SPINE = 1, B_CHEST = 2, B_NECK = 3, B_HEAD = 4, B_JAW = 5;
  const B_LUA = 9, B_LFA = 10, B_LH = 11;
  const B_RUA = 13, B_RFA = 14, B_RH = 15;
  const B_LUL = 16, B_LLL = 17, B_LF = 18;
  const B_RUL = 19, B_RLL = 20, B_RF = 21;

  for (let i = 0; i < vertCount; i++) {
    const { ux, uy, uz } = outVerts[i];
    const ax = Math.abs(ux);
    const wMap = new Map();
    const addW = (b, w) => { if (w > 0.0001) wMap.set(b, (wMap.get(b) || 0) + w); };

    // Arms (clean horizontal T-pose at uy ≈ 0.781, |ux| > 0.10)
    const armYMask = smoothstep(0.735, 0.758, uy) * (1 - smoothstep(0.808, 0.828, uy));
    const armXMask = smoothstep(0.095, 0.125, ax);
    const armW = armYMask * armXMask;
    if (armW > 0.001) {
      const isLeft = ux >= 0;
      const tFA = smoothstep(0.19, 0.23, ax);
      const tH = smoothstep(0.28, 0.31, ax);
      addW(isLeft ? B_LUA : B_RUA, armW * (1 - tFA));
      addW(isLeft ? B_LFA : B_RFA, armW * tFA * (1 - tH));
      addW(isLeft ? B_LH : B_RH, armW * tH);
    }

    const bodyW = Math.max(0, 1 - armW);
    if (bodyW > 0.001) {
      if (uy < 0.515) {
        // Soft midline blend across saree skirt so walking/dancing stays cloth-smooth
        const leftFrac = smoothstep(-0.048, 0.048, ux);
        const hipBlend = smoothstep(0.45, 0.515, uy);
        const legW = bodyW * (1 - hipBlend * 0.55);
        addW(B_HIPS, bodyW - legW);
        const kneeT = smoothstep(0.24, 0.31, uy);
        const footT = smoothstep(0.035, 0.075, uy);
        addW(B_LUL, legW * leftFrac * kneeT);
        addW(B_LLL, legW * leftFrac * (1 - kneeT) * footT);
        addW(B_LF, legW * leftFrac * (1 - kneeT) * (1 - footT));
        addW(B_RUL, legW * (1 - leftFrac) * kneeT);
        addW(B_RLL, legW * (1 - leftFrac) * (1 - kneeT) * footT);
        addW(B_RF, legW * (1 - leftFrac) * (1 - kneeT) * (1 - footT));
      } else if (uy < 0.795) {
        const tSpine = smoothstep(0.54, 0.63, uy);
        const tChest = smoothstep(0.66, 0.74, uy);
        addW(B_HIPS, bodyW * (1 - tSpine));
        addW(B_SPINE, bodyW * tSpine * (1 - tChest));
        addW(B_CHEST, bodyW * tChest);
      } else {
        const tHead = smoothstep(0.808, 0.842, uy);
        const neckW = bodyW * (1 - tHead);
        const headTotal = bodyW * tHead;
        addW(B_NECK, neckW * 0.85);
        addW(B_CHEST, neckW * 0.15);

        // Lower jaw/chin weight on front face right below lips (y=0.862)
        const jawW =
          headTotal *
          smoothstep(0.038, 0.062, uz) *
          (1 - smoothstep(0.856, 0.868, uy)) *
          smoothstep(0.835, 0.846, uy) *
          (1 - smoothstep(0.022, 0.038, ax));
        addW(B_JAW, jawW);
        addW(B_HEAD, Math.max(0, headTotal - jawW));
      }
    }

    const sorted = Array.from(wMap.entries()).sort((a, b) => b[1] - a[1]).slice(0, 4);
    let sum = sorted.reduce((s, [, w]) => s + w, 0);
    if (sum <= 0.0001) {
      sorted.length = 0;
      sorted.push([B_HIPS, 1]);
      sum = 1;
    }
    for (let k = 0; k < 4; k++) {
      const p = sorted[k];
      jointsBuf.writeUInt8(p ? p[0] : 0, i * 4 + k);
      weightsBuf.writeFloatLE(p ? p[1] / sum : 0, i * 16 + k * 4);
    }
  }

  // --- All 22 Standard Facial Lip-Sync & Expression Morph Targets ---
  const MORPH_NAMES = [
    'jawOpen', 'mouthClose', 'mouthSmile', 'mouthFrown',
    'viseme_aa', 'viseme_E', 'viseme_I', 'viseme_O', 'viseme_U', 'viseme_FF', 'viseme_PP',
    'eyeBlinkLeft', 'eyeBlinkRight', 'eyeLookIn', 'eyeLookOut',
    'browInnerUp', 'browDownLeft', 'browDownRight',
    'exprHappy', 'exprSad', 'exprAngry', 'exprSurprise',
  ];

  const morphBuffers = MORPH_NAMES.map((name) => {
    const buf = Buffer.alloc(vertCount * 12);
    const minM = [Infinity, Infinity, Infinity];
    const maxM = [-Infinity, -Infinity, -Infinity];

    for (let i = 0; i < vertCount; i++) {
      const { ux, uy, uz } = outVerts[i];
      const ax = Math.abs(ux);
      const frontFace = smoothstep(0.032, 0.058, uz) * smoothstep(0.835, 0.848, uy) * (1 - smoothstep(0.945, 0.962, uy));

      // Calibrated strictly symmetric face landmark masks centered at x=0.000
      const mouthX = 1 - smoothstep(0.010, 0.024, ax);
      const mouthLower = smoothstep(0.838, 0.850, uy) * (1 - smoothstep(0.860, 0.866, uy)) * mouthX * frontFace;
      const mouthUpper = smoothstep(0.859, 0.864, uy) * (1 - smoothstep(0.871, 0.877, uy)) * mouthX * frontFace;
      const mouthCorner = Math.exp(-Math.pow((ax - 0.013) / 0.007, 2)) * Math.exp(-Math.pow((uy - 0.863) / 0.007, 2)) * frontFace;
      const mouthRing = Math.exp(-Math.pow((uy - 0.863) / 0.009, 2)) * mouthX * frontFace;
      const cheek = Math.exp(-Math.pow((ax - 0.024) / 0.014, 2)) * Math.exp(-Math.pow((uy - 0.883) / 0.012, 2)) * frontFace;

      const eyeL = Math.exp(-Math.pow((ux - 0.0172) / 0.011, 2)) * Math.exp(-Math.pow((uy - 0.901) / 0.008, 2)) * frontFace;
      const eyeR = Math.exp(-Math.pow((ux + 0.0172) / 0.011, 2)) * Math.exp(-Math.pow((uy - 0.901) / 0.008, 2)) * frontFace;
      const upperLidL = eyeL * smoothstep(0.896, 0.906, uy);
      const upperLidR = eyeR * smoothstep(0.896, 0.906, uy);

      const browL = Math.exp(-Math.pow((ux - 0.0175) / 0.012, 2)) * Math.exp(-Math.pow((uy - 0.914) / 0.008, 2)) * frontFace;
      const browR = Math.exp(-Math.pow((ux + 0.0175) / 0.012, 2)) * Math.exp(-Math.pow((uy - 0.914) / 0.008, 2)) * frontFace;
      const innerBrow = Math.exp(-Math.pow(ax / 0.014, 2)) * Math.exp(-Math.pow((uy - 0.915) / 0.008, 2)) * frontFace;

      let dx = 0, dy = 0, dz = 0;
      const s = S;
      switch (name) {
        case 'jawOpen':
          dy = -mouthLower * 0.013 * s;
          dz = -mouthLower * 0.003 * s;
          break;
        case 'mouthClose':
          dy = (mouthLower * 0.005 - mouthUpper * 0.004) * s;
          dz = mouthRing * 0.0015 * s;
          break;
        case 'mouthSmile':
          dy = (mouthCorner * 0.0065 + cheek * 0.002) * s;
          dx = Math.sign(ux) * mouthCorner * 0.0035 * s;
          dz = cheek * 0.0015 * s;
          break;
        case 'mouthFrown':
          dy = -mouthCorner * 0.006 * s;
          dx = -Math.sign(ux) * mouthCorner * 0.002 * s;
          break;
        case 'viseme_aa':
          dy = (-mouthLower * 0.015 + mouthUpper * 0.003) * s;
          dz = -mouthLower * 0.003 * s;
          break;
        case 'viseme_E':
          dy = (-mouthLower * 0.007 + mouthUpper * 0.0025) * s;
          dx = Math.sign(ux) * mouthCorner * 0.005 * s;
          break;
        case 'viseme_I':
          dy = (-mouthLower * 0.006 + mouthUpper * 0.0025) * s;
          dx = Math.sign(ux) * mouthCorner * 0.004 * s;
          break;
        case 'viseme_O':
          dy = (-mouthLower * 0.011 + mouthUpper * 0.003) * s;
          dx = -Math.sign(ux) * mouthCorner * 0.004 * s;
          dz = mouthRing * 0.006 * s;
          break;
        case 'viseme_U':
          dy = -mouthLower * 0.008 * s;
          dx = -Math.sign(ux) * mouthCorner * 0.005 * s;
          dz = mouthRing * 0.008 * s;
          break;
        case 'viseme_FF':
          dy = mouthLower * 0.004 * s;
          dz = -mouthLower * 0.004 * s + mouthUpper * 0.003 * s;
          break;
        case 'viseme_PP':
          dy = (mouthLower * 0.005 - mouthUpper * 0.004) * s;
          dz = -mouthRing * 0.003 * s;
          break;
        case 'eyeBlinkLeft':
          dy = -upperLidL * 0.007 * s;
          dz = upperLidL * 0.0015 * s;
          break;
        case 'eyeBlinkRight':
          dy = -upperLidR * 0.007 * s;
          dz = upperLidR * 0.0015 * s;
          break;
        case 'eyeLookIn':
          // Keep flat-painted eye look shift very gentle so eyes never distort or go cross-eyed
          dx = (-eyeL * 0.0016 + eyeR * 0.0016) * s;
          break;
        case 'eyeLookOut':
          dx = (eyeL * 0.0016 - eyeR * 0.0016) * s;
          break;
        case 'browInnerUp':
          dy = innerBrow * 0.0065 * s;
          break;
        case 'browDownLeft':
          dy = -browL * 0.0055 * s;
          break;
        case 'browDownRight':
          dy = -browR * 0.0055 * s;
          break;
        case 'exprHappy':
          dy = (mouthCorner * 0.007 + cheek * 0.0025 + (browL + browR) * 0.0025) * s;
          dx = Math.sign(ux) * mouthCorner * 0.0035 * s;
          break;
        case 'exprSad':
          dy = (-mouthCorner * 0.006 + innerBrow * 0.0055 - (browL + browR) * 0.002) * s;
          break;
        case 'exprAngry':
          dy = (-mouthCorner * 0.0045 - innerBrow * 0.006 - (browL + browR) * 0.0035) * s;
          break;
        case 'exprSurprise':
          dy = (-mouthLower * 0.012 + (browL + browR) * 0.007) * s;
          dz = mouthRing * 0.0035 * s;
          break;
      }

      buf.writeFloatLE(dx, i * 12);
      buf.writeFloatLE(dy, i * 12 + 4);
      buf.writeFloatLE(dz, i * 12 + 8);
      if (dx < minM[0]) minM[0] = dx; if (dx > maxM[0]) maxM[0] = dx;
      if (dy < minM[1]) minM[1] = dy; if (dy > maxM[1]) maxM[1] = dy;
      if (dz < minM[2]) minM[2] = dz; if (dz > maxM[2]) maxM[2] = dz;
    }
    return { name, buf, min: minM, max: maxM };
  });

  // --- Inverse Bind Matrices ---
  const ibmBuf = Buffer.alloc(BONES.length * 64);
  for (let i = 0; i < BONES.length; i++) {
    const [bx, by, bz] = BONES[i].pos;
    const m = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, -bx, -by, -bz, 1];
    for (let c = 0; c < 16; c++) ibmBuf.writeFloatLE(m[c], i * 64 + c * 4);
  }

  // --- Build Real UV PBR PNG Textures ---
  const { albedoPng, mrPng } = buildTextureAtlases();

  // --- Assemble BIN Buffer ---
  const parts = [];
  const bufferViews = [];
  const accessors = [];
  let cursor = 0;

  const pushBV = (raw, target) => {
    const padded = pad4(raw, 0x00);
    const bv = { buffer: 0, byteOffset: cursor, byteLength: raw.length };
    if (target !== undefined) bv.target = target;
    parts.push(padded);
    cursor += padded.length;
    const idx = bufferViews.length;
    bufferViews.push(bv);
    return idx;
  };
  const pushAcc = (bvIdx, componentType, count, type, min, max) => {
    const acc = { bufferView: bvIdx, componentType, count, type };
    if (min) acc.min = min;
    if (max) acc.max = max;
    const idx = accessors.length;
    accessors.push(acc);
    return idx;
  };

  const accPos = pushAcc(pushBV(posBuf, 34962), 5126, vertCount, 'VEC3', minPos, maxPos);
  const accNorm = pushAcc(pushBV(normBuf, 34962), 5126, vertCount, 'VEC3');
  const accUv = pushAcc(pushBV(uvBuf, 34962), 5126, vertCount, 'VEC2');
  const accIdx = pushAcc(pushBV(idxBuf, 34963), 5125, outIndices.length, 'SCALAR');
  const accJoints = pushAcc(pushBV(jointsBuf, 34962), 5121, vertCount, 'VEC4');
  const accWeights = pushAcc(pushBV(weightsBuf, 34962), 5126, vertCount, 'VEC4');
  const accIbm = pushAcc(pushBV(ibmBuf), 5126, BONES.length, 'MAT4');

  const morphTargets = morphBuffers.map((m) => ({
    POSITION: pushAcc(pushBV(m.buf, 34962), 5126, vertCount, 'VEC3', m.min, m.max),
  }));

  const bvAlbedo = pushBV(albedoPng);
  const bvMr = pushBV(mrPng);

  // --- Nodes: 0 = Root, 1 = SkinnedMesh (with 22 morph targets), 2..23 = 22 Bones ---
  const BONE_START = 2;
  const nodes = [
    { name: 'IndianSareeWoman_Rig', children: [1, BONE_START] },
    { name: 'IndianSareeWoman_SkinnedMesh', mesh: 0, skin: 0 },
  ];
  for (let i = 0; i < BONES.length; i++) {
    const b = BONES[i];
    const children = [];
    for (let j = 0; j < BONES.length; j++) if (BONES[j].parent === i) children.push(BONE_START + j);
    const parentPos = b.parent >= 0 ? BONES[b.parent].pos : [0, 0, 0];
    const node = {
      name: b.name,
      translation: [
        +(b.pos[0] - parentPos[0]).toFixed(5),
        +(b.pos[1] - parentPos[1]).toFixed(5),
        +(b.pos[2] - parentPos[2]).toFixed(5),
      ],
    };
    if (children.length > 0) node.children = children;
    nodes.push(node);
  }

  // --- Helper to encode AnimationClip samplers/channels ---
  const animations = [];
  const makeVecTrack = (times, values, type = 'VEC4') => {
    const tBuf = Buffer.alloc(times.length * 4);
    times.forEach((t, i) => tBuf.writeFloatLE(t, i * 4));
    const vBuf = Buffer.alloc(values.length * 4);
    values.forEach((v, i) => vBuf.writeFloatLE(v, i * 4));
    const inAcc = pushAcc(pushBV(tBuf), 5126, times.length, 'SCALAR', [times[0]], [times[times.length - 1]]);
    const outAcc = pushAcc(pushBV(vBuf), 5126, type === 'VEC4' ? values.length / 4 : values.length, type);
    return { inAcc, outAcc };
  };

  // Clip 1: TPose
  {
    const idQ = [0, 0, 0, 1];
    const t = makeVecTrack([0, 1], [...idQ, ...idQ], 'VEC4');
    animations.push({
      name: 'TPose',
      samplers: [{ input: t.inAcc, output: t.outAcc, interpolation: 'LINEAR' }],
      channels: [{ sampler: 0, target: { node: BONE_START + B_LUA, path: 'rotation' } }],
    });
  }

  // Clip 2: APose (natural relaxed arms lowered ~48° from horizontal T-pose)
  {
    const qL = eulerToQuat(0, 0, -0.84);
    const qR = eulerToQuat(0, 0, 0.84);
    const tL = makeVecTrack([0, 1], [...qL, ...qL], 'VEC4');
    const tR = makeVecTrack([0, 1], [...qR, ...qR], 'VEC4');
    animations.push({
      name: 'APose',
      samplers: [
        { input: tL.inAcc, output: tL.outAcc, interpolation: 'LINEAR' },
        { input: tR.inAcc, output: tR.outAcc, interpolation: 'LINEAR' },
      ],
      channels: [
        { sampler: 0, target: { node: BONE_START + B_LUA, path: 'rotation' } },
        { sampler: 1, target: { node: BONE_START + B_RUA, path: 'rotation' } },
      ],
    });
  }

  // Clip 3: Idle (gentle breathing chest/head sway + natural blink right at t=1.45s!)
  {
    const chestT = [0, 1.5, 3.0];
    const chestQ = [...eulerToQuat(0, 0, 0), ...eulerToQuat(0.025, 0.015, 0), ...eulerToQuat(0, 0, 0)];
    const headQ = [...eulerToQuat(0, 0, 0), ...eulerToQuat(-0.02, -0.025, 0.015), ...eulerToQuat(0, 0, 0)];
    const blinkTimes = [0, 1.32, 1.45, 1.58, 3.0];
    const blinkWeights = [];
    for (const bt of blinkTimes) {
      const bVal = bt === 1.45 ? 1.0 : 0.0;
      for (const mName of MORPH_NAMES) {
        blinkWeights.push(mName === 'eyeBlinkLeft' || mName === 'eyeBlinkRight' ? bVal : 0);
      }
    }
    const sChest = makeVecTrack(chestT, chestQ, 'VEC4');
    const sHead = makeVecTrack(chestT, headQ, 'VEC4');
    const sBlink = makeVecTrack(blinkTimes, blinkWeights, 'SCALAR');
    animations.push({
      name: 'Idle',
      samplers: [
        { input: sChest.inAcc, output: sChest.outAcc, interpolation: 'LINEAR' },
        { input: sHead.inAcc, output: sHead.outAcc, interpolation: 'LINEAR' },
        { input: sBlink.inAcc, output: sBlink.outAcc, interpolation: 'LINEAR' },
      ],
      channels: [
        { sampler: 0, target: { node: BONE_START + B_CHEST, path: 'rotation' } },
        { sampler: 1, target: { node: BONE_START + B_HEAD, path: 'rotation' } },
        { sampler: 2, target: { node: 1, path: 'weights' } },
      ],
    });
  }

  // Clip 4: TalkTest (nodding + smiling + live lip-sync viseme cycle)
  {
    const times = [0, 0.25, 0.5, 0.75, 1.0, 1.25, 1.5];
    const jawQ = times.map((_, i) => eulerToQuat(i % 2 === 1 ? 0.22 : 0.02, 0, 0)).flat();
    const headQ = times.map((t) => eulerToQuat(Math.sin(t * 4) * 0.04, Math.sin(t * 2.5) * 0.05, 0)).flat();
    const weights = [];
    times.forEach((_, i) => {
      for (const mName of MORPH_NAMES) {
        let w = 0;
        if (mName === 'viseme_aa' && (i === 1 || i === 5)) w = 0.85;
        if (mName === 'jawOpen' && (i === 1 || i === 3 || i === 5)) w = 0.65;
        if (mName === 'viseme_O' && i === 3) w = 0.8;
        if (mName === 'viseme_E' && i === 2) w = 0.6;
        if (mName === 'mouthSmile') w = 0.25;
        weights.push(w);
      }
    });
    const sJaw = makeVecTrack(times, jawQ, 'VEC4');
    const sHead = makeVecTrack(times, headQ, 'VEC4');
    const sW = makeVecTrack(times, weights, 'SCALAR');
    animations.push({
      name: 'TalkTest',
      samplers: [
        { input: sJaw.inAcc, output: sJaw.outAcc, interpolation: 'LINEAR' },
        { input: sHead.inAcc, output: sHead.outAcc, interpolation: 'LINEAR' },
        { input: sW.inAcc, output: sW.outAcc, interpolation: 'LINEAR' },
      ],
      channels: [
        { sampler: 0, target: { node: BONE_START + B_JAW, path: 'rotation' } },
        { sampler: 1, target: { node: BONE_START + B_HEAD, path: 'rotation' } },
        { sampler: 2, target: { node: 1, path: 'weights' } },
      ],
    });
  }

  const binBuf = Buffer.concat(parts);
  const outGltf = {
    asset: { version: '2.0', generator: 'TALK3D Indian Saree Rig & UV Pipeline v1.0' },
    scene: 0,
    scenes: [{ name: 'Scene', nodes: [0] }],
    nodes,
    skins: [
      {
        name: 'IndianSareeWomanSkeleton',
        skeleton: BONE_START,
        joints: BONES.map((_, i) => BONE_START + i),
        inverseBindMatrices: accIbm,
      },
    ],
    meshes: [
      {
        name: 'IndianSareeWomanMesh',
        extras: { targetNames: MORPH_NAMES },
        weights: MORPH_NAMES.map(() => 0),
        primitives: [
          {
            attributes: {
              POSITION: accPos,
              NORMAL: accNorm,
              TEXCOORD_0: accUv,
              JOINTS_0: accJoints,
              WEIGHTS_0: accWeights,
            },
            indices: accIdx,
            material: 0,
            targets: morphTargets,
          },
        ],
      },
    ],
    materials: [
      {
        name: 'IndianSareeSilkPBR',
        doubleSided: true,
        pbrMetallicRoughness: {
          baseColorTexture: { index: 0 },
          metallicRoughnessTexture: { index: 1 },
          metallicFactor: 1.0,
          roughnessFactor: 1.0,
        },
      },
    ],
    textures: [
      { sampler: 0, source: 0 },
      { sampler: 0, source: 1 },
    ],
    samplers: [{ magFilter: 9729, minFilter: 9987, wrapS: 33071, wrapT: 33071 }],
    images: [
      { bufferView: bvAlbedo, mimeType: 'image/png', name: 'IndianSareeAlbedo1024' },
      { bufferView: bvMr, mimeType: 'image/png', name: 'IndianSareeMetallicRoughness512' },
    ],
    animations,
    accessors,
    bufferViews,
    buffers: [{ byteLength: binBuf.length }],
  };

  const jsonBuf = pad4(Buffer.from(JSON.stringify(outGltf), 'utf8'), 0x20);
  const totalLen = 12 + 8 + jsonBuf.length + 8 + binBuf.length;
  const header = Buffer.alloc(12);
  header.writeUInt32LE(0x46546c67, 0);
  header.writeUInt32LE(2, 4);
  header.writeUInt32LE(totalLen, 8);
  const jHdr = Buffer.alloc(8);
  jHdr.writeUInt32LE(jsonBuf.length, 0);
  jHdr.writeUInt32LE(0x4e4f534a, 4);
  const bHdr = Buffer.alloc(8);
  bHdr.writeUInt32LE(binBuf.length, 0);
  bHdr.writeUInt32LE(0x004e4942, 4);

  const outBuf = Buffer.concat([header, jHdr, jsonBuf, bHdr, binBuf]);
  fs.mkdirSync(path.dirname(OUT_GLB), { recursive: true });
  fs.writeFileSync(OUT_GLB, outBuf);

  console.log(
    `Rigged indian-saree-woman.glb written: ${(outBuf.length / 1024).toFixed(1)} KB ` +
    `(verts=${vertCount}, tris=${srcTriCount}, bones=${BONES.length}, morphs=${MORPH_NAMES.length}, ` +
    `clips=${animations.length}, albedo=${(albedoPng.length / 1024).toFixed(1)} KB, mr=${(mrPng.length / 1024).toFixed(1)} KB)`
  );
}

main();
