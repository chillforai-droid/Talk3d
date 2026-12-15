import * as THREE from 'three';
import type { BackgroundPreset } from '../types/talk3d';

/**
 * Generates high-resolution procedural CanvasTextures for backgrounds so that
 * live 3D previews and exported videos match seamlessly with zero external URLs.
 */
export function drawBackgroundTo2DContext(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  preset: BackgroundPreset,
  timeSec = 0
): void {
  ctx.clearRect(0, 0, width, height);

  if (preset.type === 'transparent') {
    return;
  }

  if (preset.type === 'solid') {
    ctx.fillStyle = preset.primaryColor;
    ctx.fillRect(0, 0, width, height);
    return;
  }

  if (preset.type === 'gradient') {
    const grad = ctx.createLinearGradient(0, 0, width * 0.35, height);
    grad.addColorStop(0, preset.primaryColor);
    grad.addColorStop(1, preset.secondaryColor);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);
    return;
  }

  if (preset.type === 'studio') {
    const grad = ctx.createRadialGradient(
      width * 0.5,
      height * 0.36,
      width * 0.05,
      width * 0.5,
      height * 0.5,
      Math.max(width, height) * 0.78
    );
    grad.addColorStop(0, '#3B4D6B');
    grad.addColorStop(0.55, '#1E293B');
    grad.addColorStop(1, '#0B1120');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);

    // Subtle studio floor horizon glow
    const floorGrad = ctx.createLinearGradient(0, height * 0.66, 0, height);
    floorGrad.addColorStop(0, 'rgba(56, 189, 248, 0.0)');
    floorGrad.addColorStop(0.5, 'rgba(56, 189, 248, 0.09)');
    floorGrad.addColorStop(1, 'rgba(15, 23, 42, 0.55)');
    ctx.fillStyle = floorGrad;
    ctx.fillRect(0, height * 0.66, width, height * 0.34);

    // Clean studio spotlight rings
    ctx.save();
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.09)';
    ctx.lineWidth = Math.max(1, width * 0.002);
    for (let i = 1; i <= 3; i++) {
      ctx.beginPath();
      ctx.arc(width * 0.5, height * 0.42, width * (0.2 + i * 0.14), 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
    return;
  }

  if (preset.type === 'funny') {
    const cx = width * 0.5;
    const cy = height * 0.45;
    const maxR = Math.hypot(width, height);
    const rays = 16;
    const rot = timeSec * 0.18;

    ctx.fillStyle = '#FEF08A';
    ctx.fillRect(0, 0, width, height);

    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(rot);
    for (let i = 0; i < rays; i++) {
      const startAngle = (i / rays) * Math.PI * 2;
      const endAngle = ((i + 0.5) / rays) * Math.PI * 2;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.arc(0, 0, maxR, startAngle, endAngle);
      ctx.closePath();
      ctx.fillStyle = i % 2 === 0 ? '#FACC15' : '#FB923C';
      ctx.globalAlpha = 0.52;
      ctx.fill();
    }
    ctx.restore();

    // Soft comic vignette center glow
    const glow = ctx.createRadialGradient(cx, cy, width * 0.05, cx, cy, width * 0.65);
    glow.addColorStop(0, 'rgba(255, 255, 255, 0.55)');
    glow.addColorStop(1, 'rgba(249, 115, 22, 0.15)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, width, height);
    return;
  }

  if (preset.type === 'romantic') {
    const grad = ctx.createLinearGradient(0, 0, width * 0.2, height);
    grad.addColorStop(0, '#500724');
    grad.addColorStop(0.5, '#9D174D');
    grad.addColorStop(1, '#F472B6');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);

    // Floating soft bokeh orbs
    ctx.save();
    for (let i = 0; i < 14; i++) {
      const seed = i * 1.713;
      const x = ((Math.sin(seed * 2.1 + timeSec * 0.15) * 0.5 + 0.5) * 0.9 + 0.05) * width;
      const y = (((i / 14 + timeSec * 0.03) % 1.15) - 0.08) * height;
      const r = (0.025 + (i % 4) * 0.018) * width;
      const orb = ctx.createRadialGradient(x, height - y, 0, x, height - y, r);
      orb.addColorStop(0, 'rgba(255, 228, 238, 0.42)');
      orb.addColorStop(1, 'rgba(255, 228, 238, 0)');
      ctx.fillStyle = orb;
      ctx.beginPath();
      ctx.arc(x, height - y, r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
    return;
  }

  if (preset.type === 'sad') {
    const grad = ctx.createLinearGradient(0, 0, 0, height);
    grad.addColorStop(0, '#0B1324');
    grad.addColorStop(0.6, '#172554');
    grad.addColorStop(1, '#1E293B');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);

    // Soft moonlight radial
    const moon = ctx.createRadialGradient(
      width * 0.5,
      height * 0.25,
      width * 0.02,
      width * 0.5,
      height * 0.3,
      width * 0.55
    );
    moon.addColorStop(0, 'rgba(147, 197, 253, 0.24)');
    moon.addColorStop(1, 'rgba(15, 23, 42, 0)');
    ctx.fillStyle = moon;
    ctx.fillRect(0, 0, width, height);

    // Gentle diagonal rain streaks
    ctx.save();
    ctx.strokeStyle = 'rgba(191, 219, 254, 0.26)';
    ctx.lineWidth = Math.max(1, width * 0.0022);
    ctx.lineCap = 'round';
    for (let i = 0; i < 42; i++) {
      const rx = ((i * 73.1 + timeSec * 12) % 100) / 100;
      const ry = ((i * 37.7 + timeSec * 55) % 110) / 100 - 0.05;
      const x = rx * width;
      const y = ry * height;
      const len = height * (0.03 + (i % 3) * 0.015);
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x - len * 0.14, y + len);
      ctx.stroke();
    }
    ctx.restore();
  }
}

export function createSceneBackgroundTexture(
  preset: BackgroundPreset,
  width = 512,
  height = 512
): THREE.CanvasTexture | null {
  if (preset.type === 'transparent') return null;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    drawBackgroundTo2DContext(ctx, width, height, preset, 0);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}
