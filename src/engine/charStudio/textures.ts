import * as THREE from 'three';

function makeCanvas(width: number, height: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;
  return [canvas, ctx];
}

function finalizeTexture(
  canvas: HTMLCanvasElement,
  isColor: boolean,
  anisotropy: number,
  repeatX = 1,
  repeatY = 1
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.anisotropy = anisotropy;
  if (repeatX !== 1 || repeatY !== 1) {
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeatX, repeatY);
  }
  tex.needsUpdate = true;
  return tex;
}

/**
 * Silky-smooth Pixar-style soulful brown eye texture:
 * Clean bright sclera, smooth dark-chocolate to glowing golden-amber iris gradient,
 * deep velvety pupil, subtle upper-lid contact shadow, and crisp oval catchlights.
 */
export function createEyeTexture(
  irisHex: string,
  irisRimHex: string,
  anisotropy: number
): THREE.CanvasTexture {
  const size = 512;
  const [canvas, ctx] = makeCanvas(size, size);
  const cx = size * 0.5;
  const cy = size * 0.5;

  // Clean pure porcelain sclera with delicate outer corner warmth
  const scleraGrad = ctx.createRadialGradient(cx, cy, size * 0.16, cx, cy, size * 0.48);
  scleraGrad.addColorStop(0.0, '#ffffff');
  scleraGrad.addColorStop(0.55, '#fdfcfc');
  scleraGrad.addColorStop(0.82, '#f2e6e4');
  scleraGrad.addColorStop(1.0, '#dcc0bc');
  ctx.fillStyle = scleraGrad;
  ctx.fillRect(0, 0, size, size);

  // Delicate top shadow under upper lash line
  const shadowGrad = ctx.createLinearGradient(0, cy - size * 0.25, 0, cy - size * 0.06);
  shadowGrad.addColorStop(0, 'rgba(54, 30, 36, 0.26)');
  shadowGrad.addColorStop(1, 'rgba(54, 30, 36, 0.0)');
  ctx.fillStyle = shadowGrad;
  ctx.fillRect(0, 0, size, size);

  const irisR = size * 0.172;
  const pupilR = size * 0.092;

  // Subtle soft limbal feather into sclera
  const halo = ctx.createRadialGradient(cx, cy, irisR * 0.94, cx, cy, irisR * 1.1);
  halo.addColorStop(0, 'rgba(24, 10, 6, 0.5)');
  halo.addColorStop(1, 'rgba(24, 10, 6, 0)');
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(cx, cy, irisR * 1.1, 0, Math.PI * 2);
  ctx.fill();

  // Deep smooth chocolate-espresso to glowing amber iris
  const irisGrad = ctx.createRadialGradient(cx, cy + irisR * 0.24, pupilR * 0.5, cx, cy, irisR);
  irisGrad.addColorStop(0.0, irisHex);
  irisGrad.addColorStop(0.58, irisHex);
  irisGrad.addColorStop(0.88, irisRimHex);
  irisGrad.addColorStop(1.0, '#0f0604');
  ctx.fillStyle = irisGrad;
  ctx.beginPath();
  ctx.arc(cx, cy, irisR, 0, Math.PI * 2);
  ctx.fill();

  // Ultra-subtle silky fibers (blended softly so NO harsh white speckles!)
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, irisR * 0.94, 0, Math.PI * 2);
  ctx.clip();

  for (let i = 0; i < 96; i++) {
    const angle = (i / 96) * Math.PI * 2;
    const len = irisR * (0.72 + 0.22 * Math.abs(Math.sin(i * 5.7)));
    ctx.strokeStyle =
      i % 2 === 0 ? 'rgba(224, 145, 76, 0.085)' : 'rgba(18, 7, 3, 0.14)';
    ctx.lineWidth = 2.0;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(angle) * pupilR * 0.9, cy + Math.sin(angle) * pupilR * 0.9);
    ctx.lineTo(cx + Math.cos(angle) * len, cy + Math.sin(angle) * len);
    ctx.stroke();
  }

  // Soft warm amber glow crescent along bottom rim of iris
  const lowerGlow = ctx.createRadialGradient(
    cx,
    cy + irisR * 0.52,
    irisR * 0.05,
    cx,
    cy + irisR * 0.42,
    irisR * 0.55
  );
  lowerGlow.addColorStop(0, 'rgba(245, 168, 86, 0.48)');
  lowerGlow.addColorStop(1, 'rgba(245, 168, 86, 0)');
  ctx.fillStyle = lowerGlow;
  ctx.fillRect(cx - irisR, cy - irisR, irisR * 2, irisR * 2);

  // Soft dark upper dome inside iris for deep glassy refraction
  const upperShade = ctx.createLinearGradient(0, cy - irisR, 0, cy + irisR * 0.08);
  upperShade.addColorStop(0, 'rgba(6, 2, 2, 0.62)');
  upperShade.addColorStop(1, 'rgba(6, 2, 2, 0)');
  ctx.fillStyle = upperShade;
  ctx.fillRect(cx - irisR, cy - irisR, irisR * 2, irisR * 2);
  ctx.restore();

  // Deep velvety black pupil
  ctx.fillStyle = '#050203';
  ctx.beginPath();
  ctx.arc(cx, cy, pupilR, 0, Math.PI * 2);
  ctx.fill();

  // Primary crisp tilted studio oval catchlight (upper-left)
  ctx.fillStyle = 'rgba(255, 255, 255, 0.98)';
  ctx.beginPath();
  ctx.ellipse(
    cx - irisR * 0.34,
    cy - irisR * 0.32,
    irisR * 0.21,
    irisR * 0.16,
    -0.48,
    0,
    Math.PI * 2
  );
  ctx.fill();

  // Tiny secondary sparkle dot (lower-right)
  ctx.fillStyle = 'rgba(240, 248, 255, 0.88)';
  ctx.beginPath();
  ctx.arc(cx + irisR * 0.34, cy + irisR * 0.28, irisR * 0.075, 0, Math.PI * 2);
  ctx.fill();

  return finalizeTexture(canvas, true, anisotropy);
}

/**
 * Rich sunlit warm golden-peach Pixar skin albedo with rosy cheeks, warm nose tip,
 * and delicate temple/chin warmth matching the TALK3D reference portrait.
 */
export function createSkinColorTexture(
  baseHex: string,
  blushHex: string,
  blushStrength: number,
  anisotropy: number
): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(512, 512);
  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, 512, 512);

  const addRadialTint = (x: number, y: number, r: number, color: string, alpha: number) => {
    const grad = ctx.createRadialGradient(x, y, 2, x, y, r);
    grad.addColorStop(0, color);
    grad.addColorStop(1, 'rgba(210, 95, 82, 0)');
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  };

  // Rosy warm blush on rounded apples of cheeks
  addRadialTint(206, 270, 44, blushHex, blushStrength);
  addRadialTint(306, 270, 44, blushHex, blushStrength);

  // Cute warm coral tint across nose tip & bridge
  addRadialTint(256, 262, 26, blushHex, blushStrength * 0.72);

  // Soft warm forehead/temple & under-chin sculpting shadow
  addRadialTint(256, 172, 74, '#b86848', 0.16);
  addRadialTint(256, 330, 40, '#a85942', 0.18);

  return finalizeTexture(canvas, true, anisotropy);
}

export function createSkinBumpTexture(anisotropy: number): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(256, 256);
  ctx.fillStyle = '#808080';
  ctx.fillRect(0, 0, 256, 256);

  for (let i = 0; i < 1600; i++) {
    const x = (i * 97 + (i % 13) * 19) % 256;
    const y = (i * 53 + (i % 17) * 11) % 256;
    const v = 120 + ((i * 23) % 16);
    ctx.fillStyle = `rgb(${v},${v},${v})`;
    ctx.fillRect(x, y, 2, 2);
  }

  return finalizeTexture(canvas, false, anisotropy, 2, 2);
}

export function createHairBumpTexture(anisotropy: number): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(256, 256);
  ctx.fillStyle = '#808080';
  ctx.fillRect(0, 0, 256, 256);

  for (let i = 0; i < 200; i++) {
    const y = (i / 200) * 256;
    const tone = 98 + Math.floor(Math.sin(i * 2.1) * 26 + Math.cos(i * 0.65) * 18);
    ctx.strokeStyle = `rgb(${tone},${tone},${tone})`;
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.bezierCurveTo(85, y + Math.sin(i) * 3, 170, y - Math.cos(i) * 3, 256, y);
    ctx.stroke();
  }

  return finalizeTexture(canvas, false, anisotropy, 1, 2);
}

export function createFabricBumpTexture(anisotropy: number): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(256, 256);
  ctx.fillStyle = '#808080';
  ctx.fillRect(0, 0, 256, 256);

  ctx.strokeStyle = '#929292';
  ctx.lineWidth = 1;
  for (let y = 0; y < 256; y += 6) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(256, y);
    ctx.stroke();
  }
  ctx.strokeStyle = '#6e6e6e';
  for (let x = 0; x < 256; x += 6) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, 256);
    ctx.stroke();
  }

  return finalizeTexture(canvas, false, anisotropy, 4, 4);
}

export function createTalk3dLogoTexture(anisotropy: number): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(512, 256);
  ctx.clearRect(0, 0, 512, 256);

  const cx = 256;
  const cy = 76;
  const grad = ctx.createLinearGradient(cx - 42, cy - 36, cx + 44, cy + 36);
  grad.addColorStop(0, '#c084fc');
  grad.addColorStop(0.5, '#ec4899');
  grad.addColorStop(1, '#38bdf8');

  ctx.save();
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.strokeStyle = grad;
  ctx.lineWidth = 17;
  ctx.beginPath();
  ctx.moveTo(cx - 30, cy - 36);
  ctx.lineTo(cx + 40, cy);
  ctx.lineTo(cx - 30, cy + 36);
  ctx.closePath();
  ctx.stroke();
  ctx.fillStyle = 'rgba(18, 16, 40, 0.72)';
  ctx.fill();
  ctx.restore();

  ctx.font = '700 88px "Outfit", system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#ffffff';
  ctx.fillText('TALK3D', 256, 178);

  const lineGrad = ctx.createLinearGradient(125, 226, 387, 226);
  lineGrad.addColorStop(0, 'rgba(192, 132, 252, 0)');
  lineGrad.addColorStop(0.5, 'rgba(236, 72, 153, 0.95)');
  lineGrad.addColorStop(1, 'rgba(56, 189, 248, 0)');
  ctx.strokeStyle = lineGrad;
  ctx.lineWidth = 7;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(126, 226);
  ctx.quadraticCurveTo(256, 214, 386, 226);
  ctx.stroke();

  return finalizeTexture(canvas, true, anisotropy);
}

export function createSareeBorderTexture(anisotropy: number): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(512, 256);
  const grad = ctx.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0, '#f59e0b');
  grad.addColorStop(0.18, '#fbbf24');
  grad.addColorStop(0.5, '#facc15');
  grad.addColorStop(0.82, '#d97706');
  grad.addColorStop(1, '#b45309');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 256);

  ctx.fillStyle = '#991b1b';
  ctx.fillRect(0, 0, 512, 28);
  ctx.fillRect(0, 228, 512, 28);

  ctx.strokeStyle = '#fef3c7';
  ctx.fillStyle = '#fde68a';
  ctx.lineWidth = 3;
  for (let x = 24; x < 512; x += 64) {
    ctx.beginPath();
    ctx.moveTo(x, 12);
    ctx.lineTo(x + 12, 24);
    ctx.lineTo(x, 36);
    ctx.lineTo(x - 12, 24);
    ctx.closePath();
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(x, 220);
    ctx.lineTo(x + 12, 232);
    ctx.lineTo(x, 244);
    ctx.lineTo(x - 12, 232);
    ctx.closePath();
    ctx.fill();
  }

  return finalizeTexture(canvas, true, anisotropy, 2, 1);
}

export function createTilakTexture(anisotropy: number): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(128, 192);
  ctx.clearRect(0, 0, 128, 192);

  ctx.strokeStyle = '#fff9f0';
  ctx.lineWidth = 14;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(30, 32);
  ctx.quadraticCurveTo(32, 146, 64, 152);
  ctx.quadraticCurveTo(96, 146, 98, 32);
  ctx.stroke();

  ctx.strokeStyle = '#dc2626';
  ctx.lineWidth = 14;
  ctx.beginPath();
  ctx.moveTo(64, 34);
  ctx.lineTo(64, 126);
  ctx.stroke();

  return finalizeTexture(canvas, true, anisotropy);
}

export function createPoliceNameplateTexture(anisotropy: number): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(256, 72);
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(0, 0, 256, 72);
  ctx.strokeStyle = '#eab308';
  ctx.lineWidth = 6;
  ctx.strokeRect(4, 4, 248, 64);

  ctx.fillStyle = '#f8fafc';
  ctx.font = '700 32px "Outfit", system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('OFFICER', 128, 37);

  return finalizeTexture(canvas, true, anisotropy);
}

export function createContactShadowTexture(anisotropy: number): THREE.CanvasTexture {
  const size = 256;
  const [canvas, ctx] = makeCanvas(size, size);
  const grad = ctx.createRadialGradient(size / 2, size / 2, 10, size / 2, size / 2, size / 2);
  grad.addColorStop(0.0, 'rgba(3, 5, 16, 0.72)');
  grad.addColorStop(0.44, 'rgba(5, 8, 22, 0.36)');
  grad.addColorStop(0.76, 'rgba(5, 8, 22, 0.08)');
  grad.addColorStop(1.0, 'rgba(5, 8, 22, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  return finalizeTexture(canvas, true, anisotropy);
}

/**
 * Rich vibrant violet-left + bright electric blue/cyan-right backdrop directly echoing
 * the TALK3D Host reference card.
 */
export function createStudioBackdropTexture(
  leftGlow: string,
  centerBg: string,
  rightGlow: string,
  anisotropy: number
): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(1024, 1024);

  const vGrad = ctx.createLinearGradient(0, 0, 0, 1024);
  vGrad.addColorStop(0.0, '#090b22');
  vGrad.addColorStop(0.5, centerBg);
  vGrad.addColorStop(1.0, '#08091b');
  ctx.fillStyle = vGrad;
  ctx.fillRect(0, 0, 1024, 1024);

  // Vibrant left violet halo
  const lGlow = ctx.createRadialGradient(260, 470, 30, 260, 470, 420);
  lGlow.addColorStop(0, leftGlow);
  lGlow.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = lGlow;
  ctx.fillRect(0, 0, 1024, 1024);

  // Vibrant right sky-blue/cyan halo
  const rGlow = ctx.createRadialGradient(760, 480, 30, 760, 480, 440);
  rGlow.addColorStop(0, rightGlow);
  rGlow.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = rGlow;
  ctx.fillRect(0, 0, 1024, 1024);

  return finalizeTexture(canvas, true, anisotropy);
}

export function createPlinthTopTexture(anisotropy: number): THREE.CanvasTexture {
  const size = 512;
  const [canvas, ctx] = makeCanvas(size, size);
  const cx = size / 2;
  const cy = size / 2;

  const base = ctx.createRadialGradient(cx, cy, 12, cx, cy, size * 0.5);
  base.addColorStop(0, '#1c2040');
  base.addColorStop(0.7, '#111428');
  base.addColorStop(1, '#080a18');
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, size, size);

  ctx.strokeStyle = 'rgba(148, 163, 184, 0.08)';
  ctx.lineWidth = 1.5;
  for (let r = 38; r < 240; r += 20) {
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.stroke();
  }

  ctx.strokeStyle = 'rgba(139, 92, 246, 0.35)';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.arc(cx, cy, 224, 0, Math.PI * 2);
  ctx.stroke();

  return finalizeTexture(canvas, true, anisotropy);
}

export function createFloorFadeTexture(anisotropy: number): THREE.CanvasTexture {
  const size = 512;
  const [canvas, ctx] = makeCanvas(size, size);
  const grad = ctx.createRadialGradient(size / 2, size / 2, 20, size / 2, size / 2, size * 0.5);
  grad.addColorStop(0.0, 'rgba(14, 16, 36, 0.90)');
  grad.addColorStop(0.45, 'rgba(10, 12, 28, 0.60)');
  grad.addColorStop(0.78, 'rgba(8, 10, 22, 0.16)');
  grad.addColorStop(1.0, 'rgba(8, 10, 22, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  return finalizeTexture(canvas, true, anisotropy);
}
