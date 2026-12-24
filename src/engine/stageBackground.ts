import * as THREE from 'three';
import type {
  ActionType,
  BackgroundPreset,
  CustomBackgroundConfig,
} from '../types/talk3d';

function drawWalkMotionFloor(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  timeSec: number,
  isRun: boolean
): void {
  const floorTop = height * 0.72;
  const floorH = height - floorTop;
  ctx.save();
  const floorGrad = ctx.createLinearGradient(0, floorTop, 0, height);
  floorGrad.addColorStop(0, 'rgba(15, 23, 42, 0.0)');
  floorGrad.addColorStop(0.35, 'rgba(15, 23, 42, 0.24)');
  floorGrad.addColorStop(1, 'rgba(15, 23, 42, 0.45)');
  ctx.fillStyle = floorGrad;
  ctx.fillRect(0, floorTop, width, floorH);

  // Subtle scrolling horizontal perspective stripes conveying real forward motion
  const speed = isRun ? 2.6 : 1.35;
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.22)';
  for (let i = 0; i < 6; i++) {
    const phase = (i / 6 + timeSec * speed) % 1;
    const persp = phase * phase;
    const y = floorTop + persp * floorH;
    ctx.lineWidth = Math.max(1, width * 0.002 + persp * 2.5);
    ctx.globalAlpha = Math.sin(phase * Math.PI) * 0.35;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(width, y);
    ctx.stroke();
  }
  ctx.restore();
}

/**
 * Generates high-resolution procedural CanvasTextures & renders custom user-uploaded
 * backgrounds so live 3D previews and exported videos match seamlessly.
 */
export function drawBackgroundTo2DContext(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  preset: BackgroundPreset,
  timeSec = 0,
  customBackground?: CustomBackgroundConfig | null,
  activeAction?: ActionType
): void {
  ctx.clearRect(0, 0, width, height);

  // 1. Custom User-Uploaded Background Image (with Fill/Fit, Blur & Studio Dim controls!)
  if (customBackground?.image && customBackground.image.complete && customBackground.image.naturalWidth > 0) {
    const img = customBackground.image;
    const imgW = img.naturalWidth;
    const imgH = img.naturalHeight;
    const scale =
      customBackground.fit === 'contain'
        ? Math.min(width / imgW, height / imgH)
        : Math.max(width / imgW, height / imgH);
    const drawW = imgW * scale;
    const drawH = imgH * scale;
    const dx = (width - drawW) / 2;
    const dy = (height - drawH) / 2;

    ctx.fillStyle = '#0F172A';
    ctx.fillRect(0, 0, width, height);

    ctx.save();
    if (customBackground.blurPx > 0) {
      ctx.filter = `blur(${Math.min(18, customBackground.blurPx)}px)`;
    }
    // Slight bleed when blurred so edges never vignette dark
    const pad = customBackground.blurPx > 0 ? customBackground.blurPx * 1.4 : 0;
    ctx.drawImage(img, dx - pad, dy - pad, drawW + pad * 2, drawH + pad * 2);
    ctx.restore();

    if (customBackground.dimOpacity > 0) {
      ctx.fillStyle = `rgba(15, 23, 42, ${Math.min(0.75, Math.max(0, customBackground.dimOpacity))})`;
      ctx.fillRect(0, 0, width, height);
    }

    if (activeAction === 'walk' || activeAction === 'run') {
      drawWalkMotionFloor(ctx, width, height, timeSec, activeAction === 'run');
    }
    return;
  }

  if (preset.type === 'transparent') {
    return;
  }

  if (preset.type === 'solid') {
    ctx.fillStyle = preset.primaryColor;
    ctx.fillRect(0, 0, width, height);
    if (activeAction === 'walk' || activeAction === 'run') {
      drawWalkMotionFloor(ctx, width, height, timeSec, activeAction === 'run');
    }
    return;
  }

  if (preset.type === 'gradient') {
    const grad = ctx.createLinearGradient(0, 0, width * 0.35, height);
    grad.addColorStop(0, preset.primaryColor);
    grad.addColorStop(1, preset.secondaryColor);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);
  } else if (preset.type === 'studio') {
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
  } else if (preset.type === 'funny') {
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
  } else if (preset.type === 'romantic') {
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
  } else if (preset.type === 'sad') {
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
  } else if (preset.type === 'neon-stage') {
    const sky = ctx.createLinearGradient(0, 0, 0, height);
    sky.addColorStop(0, '#070312');
    sky.addColorStop(0.55, '#1E1046');
    sky.addColorStop(0.7, '#3B0764');
    sky.addColorStop(1, '#090418');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, width, height);

    // Dual neon spotlight halos behind character
    for (const [cx, col] of [
      [width * 0.25, 'rgba(34, 211, 238, 0.26)'],
      [width * 0.75, 'rgba(236, 72, 153, 0.26)'],
    ] as Array<[number, string]>) {
      const halo = ctx.createRadialGradient(cx, height * 0.34, 0, cx, height * 0.34, width * 0.45);
      halo.addColorStop(0, col);
      halo.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = halo;
      ctx.fillRect(0, 0, width, height);
    }

    // Horizon neon glow bar
    const horY = height * 0.68;
    const horGlow = ctx.createLinearGradient(0, horY - height * 0.06, 0, horY + height * 0.08);
    horGlow.addColorStop(0, 'rgba(34, 211, 238, 0)');
    horGlow.addColorStop(0.5, 'rgba(34, 211, 238, 0.55)');
    horGlow.addColorStop(1, 'rgba(236, 72, 153, 0)');
    ctx.fillStyle = horGlow;
    ctx.fillRect(0, horY - height * 0.06, width, height * 0.14);

    // Synthwave perspective floor grid
    ctx.save();
    ctx.strokeStyle = 'rgba(34, 211, 238, 0.32)';
    ctx.lineWidth = Math.max(1, width * 0.0022);
    for (let i = -8; i <= 8; i++) {
      ctx.beginPath();
      ctx.moveTo(width * 0.5 + i * width * 0.04, horY);
      ctx.lineTo(width * 0.5 + i * width * 0.24, height);
      ctx.stroke();
    }
    const pulse = (timeSec * 0.4) % 1;
    for (let r = 0; r < 7; r++) {
      const p = ((r + pulse) / 7);
      const y = horY + p * p * (height - horY);
      ctx.globalAlpha = 0.2 + p * 0.45;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(width, y);
      ctx.stroke();
    }
    ctx.restore();
  } else if (preset.type === 'podcast-lounge') {
    const base = ctx.createLinearGradient(0, 0, 0, height);
    base.addColorStop(0, '#140B06');
    base.addColorStop(0.65, '#29170B');
    base.addColorStop(1, '#0F0704');
    ctx.fillStyle = base;
    ctx.fillRect(0, 0, width, height);

    // Vertical acoustic walnut wood slats
    const slatW = Math.max(12, Math.round(width / 26));
    for (let x = 0; x < width; x += slatW) {
      ctx.fillStyle = (Math.floor(x / slatW) % 2 === 0) ? 'rgba(120, 53, 15, 0.28)' : 'rgba(15, 7, 4, 0.45)';
      ctx.fillRect(x, 0, slatW * 0.68, height * 0.72);
    }

    // Warm studio overhead key light + amber LED strip glow
    const spot = ctx.createRadialGradient(
      width * 0.5,
      height * 0.3,
      width * 0.04,
      width * 0.5,
      height * 0.4,
      Math.max(width, height) * 0.68
    );
    spot.addColorStop(0, 'rgba(251, 191, 36, 0.32)');
    spot.addColorStop(0.5, 'rgba(217, 119, 6, 0.14)');
    spot.addColorStop(1, 'rgba(10, 5, 2, 0.72)');
    ctx.fillStyle = spot;
    ctx.fillRect(0, 0, width, height);

    // Subtle warm studio bookshelf accent light bars on flanks
    ctx.save();
    ctx.fillStyle = 'rgba(245, 158, 11, 0.45)';
    ctx.fillRect(width * 0.08, height * 0.18, width * 0.012, height * 0.42);
    ctx.fillRect(width * 0.908, height * 0.18, width * 0.012, height * 0.42);
    ctx.restore();
  } else if (preset.type === 'newsroom-live') {
    const bg = ctx.createLinearGradient(0, 0, width, height);
    bg.addColorStop(0, '#061124');
    bg.addColorStop(0.5, '#0F295C');
    bg.addColorStop(1, '#071329');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, width, height);

    // Broadcast globe arcs & studio tech grid
    ctx.save();
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.16)';
    ctx.lineWidth = Math.max(1, width * 0.002);
    for (let i = 1; i <= 4; i++) {
      ctx.beginPath();
      ctx.arc(width * 0.5, height * 0.42, width * (0.14 * i), 0, Math.PI * 2);
      ctx.stroke();
    }
    for (let y = height * 0.12; y < height * 0.72; y += height * 0.09) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(width, y);
      ctx.stroke();
    }

    // Sleek crimson & cyan broadcast studio light bars
    const sweep = Math.sin(timeSec * 0.8) * width * 0.06;
    ctx.fillStyle = 'rgba(239, 68, 68, 0.65)';
    ctx.fillRect(0, height * 0.67, width * 0.38 + sweep, height * 0.012);
    ctx.fillStyle = 'rgba(56, 189, 248, 0.72)';
    ctx.fillRect(width * 0.62 - sweep, height * 0.67, width * 0.38 + sweep, height * 0.012);

    const floorShade = ctx.createLinearGradient(0, height * 0.68, 0, height);
    floorShade.addColorStop(0, 'rgba(30, 58, 138, 0.38)');
    floorShade.addColorStop(1, 'rgba(2, 6, 23, 0.85)');
    ctx.fillStyle = floorShade;
    ctx.fillRect(0, height * 0.68, width, height * 0.32);
    ctx.restore();
  } else if (preset.type === 'diwali-lights') {
    const night = ctx.createRadialGradient(
      width * 0.5,
      height * 0.35,
      width * 0.04,
      width * 0.5,
      height * 0.48,
      Math.max(width, height) * 0.8
    );
    night.addColorStop(0, '#701A75');
    night.addColorStop(0.55, '#3B0764');
    night.addColorStop(1, '#140826');
    ctx.fillStyle = night;
    ctx.fillRect(0, 0, width, height);

    // Golden festive bokeh orbs & string lights
    ctx.save();
    for (let i = 0; i < 22; i++) {
      const gx = ((i * 0.173 + 0.07) % 0.92 + 0.04) * width;
      const gy = ((i * 0.237 + 0.05) % 0.68 + 0.04) * height;
      const twinkle = 0.55 + 0.45 * Math.sin(timeSec * 2.4 + i * 1.3);
      const r = (0.018 + (i % 4) * 0.012) * width;
      const orb = ctx.createRadialGradient(gx, gy, 0, gx, gy, r);
      orb.addColorStop(0, `rgba(254, 240, 138, ${0.85 * twinkle})`);
      orb.addColorStop(0.45, `rgba(251, 191, 36, ${0.42 * twinkle})`);
      orb.addColorStop(1, 'rgba(245, 158, 11, 0)');
      ctx.fillStyle = orb;
      ctx.beginPath();
      ctx.arc(gx, gy, r, 0, Math.PI * 2);
      ctx.fill();
    }

    // Hanging vertical fairy light strings along upper backdrop
    for (let s = 0; s < 9; s++) {
      const sx = ((s + 0.5) / 9) * width;
      const len = height * (0.22 + (s % 3) * 0.12);
      ctx.strokeStyle = 'rgba(251, 191, 36, 0.22)';
      ctx.lineWidth = Math.max(1, width * 0.0018);
      ctx.beginPath();
      ctx.moveTo(sx, 0);
      ctx.lineTo(sx, len);
      ctx.stroke();

      for (let b = 1; b <= 4; b++) {
        const by = (b / 4) * len;
        const glow = 0.5 + 0.5 * Math.sin(timeSec * 3.1 + s + b);
        ctx.fillStyle = `rgba(253, 224, 71, ${0.5 + 0.45 * glow})`;
        ctx.beginPath();
        ctx.arc(sx, by, width * 0.008, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
  } else if (preset.type === 'golden-beach') {
    // Sunset sky
    const sky = ctx.createLinearGradient(0, 0, 0, height * 0.64);
    sky.addColorStop(0, '#F43F5E');
    sky.addColorStop(0.45, '#FB923C');
    sky.addColorStop(1, '#FDE68A');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, width, height * 0.64);

    // Glowing golden sun near horizon
    const sun = ctx.createRadialGradient(
      width * 0.5,
      height * 0.56,
      width * 0.02,
      width * 0.5,
      height * 0.56,
      width * 0.28
    );
    sun.addColorStop(0, 'rgba(255, 251, 235, 0.96)');
    sun.addColorStop(0.35, 'rgba(253, 224, 71, 0.7)');
    sun.addColorStop(1, 'rgba(251, 146, 60, 0)');
    ctx.fillStyle = sun;
    ctx.fillRect(0, height * 0.2, width, height * 0.5);

    // Ocean band with shimmering ripples
    const sea = ctx.createLinearGradient(0, height * 0.63, 0, height * 0.78);
    sea.addColorStop(0, '#0284C7');
    sea.addColorStop(1, '#0EA5E9');
    ctx.fillStyle = sea;
    ctx.fillRect(0, height * 0.63, width, height * 0.16);

    ctx.save();
    for (let i = 0; i < 8; i++) {
      const y = height * (0.645 + i * 0.017);
      const wSpan = width * (0.28 - i * 0.02) + Math.sin(timeSec * 2 + i) * width * 0.025;
      ctx.fillStyle = 'rgba(254, 240, 138, 0.45)';
      ctx.fillRect(width * 0.5 - wSpan * 0.5, y, wSpan, Math.max(1.5, height * 0.004));
    }
    ctx.restore();

    // Warm sandy beach foreground
    const sand = ctx.createLinearGradient(0, height * 0.77, 0, height);
    sand.addColorStop(0, '#FDE68A');
    sand.addColorStop(0.35, '#E7C697');
    sand.addColorStop(1, '#C29B61');
    ctx.fillStyle = sand;
    ctx.fillRect(0, height * 0.77, width, height * 0.23);
  } else if (preset.type === 'sakura-garden') {
    const sky = ctx.createLinearGradient(0, 0, 0, height);
    sky.addColorStop(0, '#BAE6FD');
    sky.addColorStop(0.45, '#FCE7F3');
    sky.addColorStop(1, '#FBCFE8');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, width, height);

    // Soft sunlit bloom + drifting cherry blossom petals
    const bloom = ctx.createRadialGradient(width * 0.5, height * 0.25, 0, width * 0.5, height * 0.35, width * 0.65);
    bloom.addColorStop(0, 'rgba(255, 255, 255, 0.6)');
    bloom.addColorStop(1, 'rgba(244, 114, 182, 0.12)');
    ctx.fillStyle = bloom;
    ctx.fillRect(0, 0, width, height);

    ctx.save();
    for (let i = 0; i < 24; i++) {
      const px = ((i * 0.19 + timeSec * 0.035 + Math.sin(timeSec + i) * 0.03) % 1.1 - 0.05) * width;
      const py = ((i * 0.13 + timeSec * 0.055) % 1.1 - 0.05) * height;
      const size = (0.009 + (i % 3) * 0.004) * width;
      ctx.save();
      ctx.translate(px, py);
      ctx.rotate(timeSec * 0.8 + i);
      ctx.fillStyle = i % 2 === 0 ? 'rgba(244, 114, 182, 0.72)' : 'rgba(251, 207, 232, 0.85)';
      ctx.beginPath();
      ctx.ellipse(0, 0, size, size * 0.55, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    ctx.restore();
  } else if (preset.type === 'royal-palace') {
    const emerald = ctx.createRadialGradient(
      width * 0.5,
      height * 0.38,
      width * 0.05,
      width * 0.5,
      height * 0.48,
      Math.max(width, height) * 0.8
    );
    emerald.addColorStop(0, '#047857');
    emerald.addColorStop(0.52, '#064E3B');
    emerald.addColorStop(1, '#022C22');
    ctx.fillStyle = emerald;
    ctx.fillRect(0, 0, width, height);

    // Subtle ornate Mughal/Royal gold arch silhouette & shimmer
    ctx.save();
    ctx.strokeStyle = 'rgba(251, 191, 36, 0.38)';
    ctx.lineWidth = Math.max(2, width * 0.0045);
    ctx.beginPath();
    ctx.moveTo(width * 0.14, height * 0.85);
    ctx.lineTo(width * 0.14, height * 0.34);
    ctx.quadraticCurveTo(width * 0.16, height * 0.14, width * 0.5, height * 0.08);
    ctx.quadraticCurveTo(width * 0.84, height * 0.14, width * 0.86, height * 0.34);
    ctx.lineTo(width * 0.86, height * 0.85);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(253, 224, 71, 0.2)';
    ctx.lineWidth = Math.max(1, width * 0.002);
    ctx.strokeRect(width * 0.06, height * 0.04, width * 0.88, height * 0.92);
    ctx.restore();
  } else if (preset.type === 'aurora-night') {
    const sky = ctx.createLinearGradient(0, 0, 0, height);
    sky.addColorStop(0, '#020617');
    sky.addColorStop(0.65, '#0B132B');
    sky.addColorStop(1, '#0F172A');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, width, height);

    // Subtle twinkling arctic stars
    ctx.save();
    for (let i = 0; i < 32; i++) {
      const sx = ((i * 83.7) % 97) * 0.01 * width;
      const sy = ((i * 41.3) % 64) * 0.01 * height;
      const alpha = 0.35 + 0.55 * Math.abs(Math.sin(timeSec * 1.4 + i));
      ctx.fillStyle = `rgba(248, 250, 252, ${alpha})`;
      ctx.beginPath();
      ctx.arc(sx, sy, Math.max(1, width * 0.0022), 0, Math.PI * 2);
      ctx.fill();
    }

    // Sweeping emerald & violet aurora ribbons
    for (let band = 0; band < 2; band++) {
      const grad = ctx.createLinearGradient(0, height * 0.12, width, height * 0.52);
      if (band === 0) {
        grad.addColorStop(0, 'rgba(45, 212, 191, 0.04)');
        grad.addColorStop(0.5, 'rgba(20, 184, 166, 0.36)');
        grad.addColorStop(1, 'rgba(168, 85, 247, 0.16)');
      } else {
        grad.addColorStop(0, 'rgba(168, 85, 247, 0.12)');
        grad.addColorStop(0.5, 'rgba(56, 189, 248, 0.28)');
        grad.addColorStop(1, 'rgba(16, 185, 129, 0.06)');
      }
      ctx.fillStyle = grad;
      ctx.beginPath();
      const baseH = height * (0.24 + band * 0.1);
      ctx.moveTo(0, baseH);
      for (let x = 0; x <= width; x += width / 8) {
        const wave = Math.sin((x / width) * Math.PI * 2 + timeSec * 0.45 + band) * height * 0.055;
        ctx.lineTo(x, baseH + wave);
      }
      ctx.lineTo(width, baseH + height * 0.22);
      ctx.lineTo(0, baseH + height * 0.22);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  } else if (preset.type === 'street-urban') {
    ctx.fillStyle = '#18181B';
    ctx.fillRect(0, 0, width, height);

    // Subtle urban concrete / brick texture
    ctx.save();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.045)';
    ctx.lineWidth = 1;
    const rowH = Math.max(18, Math.round(height / 18));
    const brickW = rowH * 2.2;
    for (let y = 0, r = 0; y < height * 0.74; y += rowH, r++) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(width, y);
      ctx.stroke();
      const offset = (r % 2) * (brickW * 0.5);
      for (let x = offset; x < width; x += brickW) {
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x, y + rowH);
        ctx.stroke();
      }
    }

    // Coral & electric blue rim floodlights
    const leftRim = ctx.createRadialGradient(0, height * 0.42, 0, 0, height * 0.42, width * 0.65);
    leftRim.addColorStop(0, 'rgba(255, 77, 61, 0.36)');
    leftRim.addColorStop(1, 'rgba(255, 77, 61, 0)');
    ctx.fillStyle = leftRim;
    ctx.fillRect(0, 0, width, height);

    const rightRim = ctx.createRadialGradient(width, height * 0.42, 0, width, height * 0.42, width * 0.65);
    rightRim.addColorStop(0, 'rgba(56, 189, 248, 0.32)');
    rightRim.addColorStop(1, 'rgba(56, 189, 248, 0)');
    ctx.fillStyle = rightRim;
    ctx.fillRect(0, 0, width, height);
    ctx.restore();
  } else if (preset.type === 'pastel-creator') {
    ctx.fillStyle = '#F8FAFC';
    ctx.fillRect(0, 0, width, height);

    const mint = ctx.createRadialGradient(width * 0.22, height * 0.25, 0, width * 0.22, height * 0.25, width * 0.75);
    mint.addColorStop(0, 'rgba(153, 246, 228, 0.68)');
    mint.addColorStop(1, 'rgba(153, 246, 228, 0)');
    ctx.fillStyle = mint;
    ctx.fillRect(0, 0, width, height);

    const peach = ctx.createRadialGradient(width * 0.82, height * 0.35, 0, width * 0.82, height * 0.35, width * 0.72);
    peach.addColorStop(0, 'rgba(253, 186, 116, 0.46)');
    peach.addColorStop(1, 'rgba(253, 186, 116, 0)');
    ctx.fillStyle = peach;
    ctx.fillRect(0, 0, width, height);

    const lav = ctx.createRadialGradient(width * 0.5, height * 0.85, 0, width * 0.5, height * 0.85, width * 0.7);
    lav.addColorStop(0, 'rgba(199, 210, 254, 0.65)');
    lav.addColorStop(1, 'rgba(199, 210, 254, 0)');
    ctx.fillStyle = lav;
    ctx.fillRect(0, 0, width, height);
  } else if (preset.type === 'village-chabutra') {
    const sky = ctx.createLinearGradient(0, 0, 0, height * 0.62);
    sky.addColorStop(0, '#38BDF8');
    sky.addColorStop(0.55, '#BAE6FD');
    sky.addColorStop(1, '#FEF3C7');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, width, height * 0.62);

    // Distant village huts & trees silhouette
    ctx.fillStyle = '#65A30D';
    ctx.fillRect(0, height * 0.6, width, height * 0.14);
    ctx.fillStyle = '#78350F';
    ctx.beginPath();
    ctx.moveTo(width * 0.1, height * 0.6);
    ctx.lineTo(width * 0.18, height * 0.49);
    ctx.lineTo(width * 0.26, height * 0.6);
    ctx.fill();
    ctx.fillStyle = '#E7D4B5';
    ctx.fillRect(width * 0.12, height * 0.6, width * 0.12, height * 0.08);

    // Warm brick courtyard ground
    const ground = ctx.createLinearGradient(0, height * 0.7, 0, height);
    ground.addColorStop(0, '#D97706');
    ground.addColorStop(0.4, '#B45309');
    ground.addColorStop(1, '#78350F');
    ctx.fillStyle = ground;
    ctx.fillRect(0, height * 0.7, width, height * 0.3);
  } else if (preset.type === 'village-farm') {
    const sky = ctx.createLinearGradient(0, 0, 0, height * 0.56);
    sky.addColorStop(0, '#0EA5E9');
    sky.addColorStop(0.6, '#7DD3FC');
    sky.addColorStop(1, '#FEF9C3');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, width, height * 0.56);

    // Distant green hills
    ctx.fillStyle = '#15803D';
    ctx.beginPath();
    ctx.moveTo(0, height * 0.58);
    ctx.quadraticCurveTo(width * 0.28, height * 0.48, width * 0.55, height * 0.57);
    ctx.quadraticCurveTo(width * 0.82, height * 0.47, width, height * 0.56);
    ctx.lineTo(width, height * 0.66);
    ctx.lineTo(0, height * 0.66);
    ctx.fill();

    // Lush farm crops & soil rows
    const field = ctx.createLinearGradient(0, height * 0.58, 0, height);
    field.addColorStop(0, '#22C55E');
    field.addColorStop(0.45, '#166534');
    field.addColorStop(0.75, '#78350F');
    field.addColorStop(1, '#451A03');
    ctx.fillStyle = field;
    ctx.fillRect(0, height * 0.58, width, height * 0.42);
  } else if (preset.type === 'home-interior') {
    const wall = ctx.createLinearGradient(0, 0, 0, height * 0.7);
    wall.addColorStop(0, '#FEF3C7');
    wall.addColorStop(1, '#FDE68A');
    ctx.fillStyle = wall;
    ctx.fillRect(0, 0, width, height * 0.7);

    // Framed wall painting & sunlit window
    ctx.fillStyle = '#78350F';
    ctx.fillRect(width * 0.66, height * 0.14, width * 0.22, height * 0.22);
    ctx.fillStyle = '#BAE6FD';
    ctx.fillRect(width * 0.68, height * 0.16, width * 0.18, height * 0.18);
    ctx.fillStyle = '#92400E';
    ctx.fillRect(width * 0.14, height * 0.18, width * 0.16, height * 0.14);
    ctx.fillStyle = '#FDE047';
    ctx.fillRect(width * 0.155, height * 0.195, width * 0.13, height * 0.11);

    // Polished wooden floor
    const floor = ctx.createLinearGradient(0, height * 0.69, 0, height);
    floor.addColorStop(0, '#92400E');
    floor.addColorStop(1, '#451A03');
    ctx.fillStyle = floor;
    ctx.fillRect(0, height * 0.69, width, height * 0.31);
  } else if (preset.type === 'village-charpai') {
    const sky = ctx.createLinearGradient(0, 0, 0, height * 0.58);
    sky.addColorStop(0, '#38BDF8');
    sky.addColorStop(0.55, '#FDE68A');
    sky.addColorStop(1, '#FDBA74');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, width, height * 0.58);

    // Mud wall courtyard wall behind charpai
    ctx.fillStyle = '#D6C09E';
    ctx.fillRect(0, height * 0.5, width, height * 0.22);
    ctx.fillStyle = '#A16207';
    ctx.fillRect(0, height * 0.49, width, height * 0.02);

    // Courtyard mud floor
    const floor = ctx.createLinearGradient(0, height * 0.71, 0, height);
    floor.addColorStop(0, '#B47B44');
    floor.addColorStop(1, '#78350F');
    ctx.fillStyle = floor;
    ctx.fillRect(0, height * 0.71, width, height * 0.29);
  } else if (preset.type === 'bedroom-palang') {
    const wall = ctx.createLinearGradient(0, 0, 0, height * 0.7);
    wall.addColorStop(0, '#E2E8F0');
    wall.addColorStop(0.65, '#CBD5E1');
    wall.addColorStop(1, '#94A3B8');
    ctx.fillStyle = wall;
    ctx.fillRect(0, 0, width, height * 0.7);

    // Soft bedside curtain drape + warm window
    ctx.fillStyle = '#BE185D';
    ctx.fillRect(width * 0.05, 0, width * 0.14, height * 0.68);
    ctx.fillRect(width * 0.81, 0, width * 0.14, height * 0.68);

    const floor = ctx.createLinearGradient(0, height * 0.69, 0, height);
    floor.addColorStop(0, '#7C2D12');
    floor.addColorStop(1, '#451A03');
    ctx.fillStyle = floor;
    ctx.fillRect(0, height * 0.69, width, height * 0.31);
  } else if (preset.type === 'tea-stall') {
    const sky = ctx.createLinearGradient(0, 0, 0, height * 0.65);
    sky.addColorStop(0, '#FB923C');
    sky.addColorStop(0.6, '#FDE68A');
    sky.addColorStop(1, '#B45309');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, width, height * 0.65);

    // Roadside wooden tapri shed roof
    ctx.fillStyle = '#78350F';
    ctx.fillRect(0, 0, width, height * 0.16);
    ctx.fillStyle = '#16A34A';
    ctx.fillRect(width * 0.08, height * 0.22, width * 0.84, height * 0.44);

    const floor = ctx.createLinearGradient(0, height * 0.68, 0, height);
    floor.addColorStop(0, '#78350F');
    floor.addColorStop(1, '#29170B');
    ctx.fillStyle = floor;
    ctx.fillRect(0, height * 0.68, width, height * 0.32);
  } else if (preset.type === 'school-classroom') {
    ctx.fillStyle = '#FEF9C3';
    ctx.fillRect(0, 0, width, height * 0.7);
    ctx.fillStyle = '#14532D';
    ctx.fillRect(width * 0.16, height * 0.14, width * 0.68, height * 0.42);
    ctx.strokeStyle = '#92400E';
    ctx.lineWidth = Math.max(4, width * 0.015);
    ctx.strokeRect(width * 0.16, height * 0.14, width * 0.68, height * 0.42);

    ctx.fillStyle = '#B45309';
    ctx.fillRect(0, height * 0.7, width, height * 0.3);
  } else if (preset.type === 'temple-courtyard') {
    const sky = ctx.createLinearGradient(0, 0, 0, height * 0.62);
    sky.addColorStop(0, '#C2410C');
    sky.addColorStop(0.5, '#FB923C');
    sky.addColorStop(1, '#FDE047');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, width, height * 0.62);

    // Temple Shikhara silhouette
    ctx.fillStyle = '#9A3412';
    ctx.beginPath();
    ctx.moveTo(width * 0.26, height * 0.66);
    ctx.lineTo(width * 0.5, height * 0.18);
    ctx.lineTo(width * 0.74, height * 0.66);
    ctx.fill();

    ctx.fillStyle = '#7C2D12';
    ctx.fillRect(0, height * 0.68, width, height * 0.32);
  } else if (preset.type === 'jungle-river') {
    const sky = ctx.createLinearGradient(0, 0, 0, height * 0.54);
    sky.addColorStop(0, '#0284C7');
    sky.addColorStop(1, '#BAE6FD');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, width, height * 0.54);

    // Dense jungle foliage band
    ctx.fillStyle = '#14532D';
    ctx.fillRect(0, height * 0.42, width, height * 0.24);
    // Shimmering blue river water
    const river = ctx.createLinearGradient(0, height * 0.64, 0, height * 0.78);
    river.addColorStop(0, '#0284C7');
    river.addColorStop(1, '#38BDF8');
    ctx.fillStyle = river;
    ctx.fillRect(0, height * 0.64, width, height * 0.15);

    ctx.fillStyle = '#78350F';
    ctx.fillRect(0, height * 0.78, width, height * 0.22);
  } else if (preset.type === 'market-street') {
    const sky = ctx.createLinearGradient(0, 0, 0, height * 0.6);
    sky.addColorStop(0, '#0EA5E9');
    sky.addColorStop(1, '#FEF08A');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, width, height * 0.6);

    // Striped festive bazaar stalls
    const stripeW = width / 10;
    for (let i = 0; i < 10; i++) {
      ctx.fillStyle = i % 2 === 0 ? '#DC2626' : '#FACC15';
      ctx.fillRect(i * stripeW, height * 0.22, stripeW, height * 0.12);
    }
    ctx.fillStyle = '#57534E';
    ctx.fillRect(0, height * 0.68, width, height * 0.32);
  } else if (preset.type === 'coffee-shop') {
    const wall = ctx.createLinearGradient(0, 0, 0, height * 0.72);
    wall.addColorStop(0, '#2C1608');
    wall.addColorStop(0.55, '#5C2C0E');
    wall.addColorStop(1, '#3B1B08');
    ctx.fillStyle = wall;
    ctx.fillRect(0, 0, width, height * 0.72);

    // Warm sunlit arched window on back wall
    ctx.fillStyle = '#FDE68A';
    ctx.fillRect(width * 0.14, height * 0.14, width * 0.28, height * 0.36);
    ctx.fillStyle = 'rgba(255,244,214,0.35)';
    ctx.fillRect(width * 0.14, height * 0.14, width * 0.28, height * 0.36);
    ctx.strokeStyle = '#3B1B08';
    ctx.lineWidth = Math.max(3, width * 0.008);
    ctx.strokeRect(width * 0.14, height * 0.14, width * 0.28, height * 0.36);
    ctx.beginPath();
    ctx.moveTo(width * 0.28, height * 0.14);
    ctx.lineTo(width * 0.28, height * 0.5);
    ctx.moveTo(width * 0.14, height * 0.32);
    ctx.lineTo(width * 0.42, height * 0.32);
    ctx.stroke();

    // Chalkboard cafe menu + shelves on right
    ctx.fillStyle = '#1C1917';
    ctx.fillRect(width * 0.54, height * 0.14, width * 0.34, height * 0.28);
    ctx.strokeStyle = '#92400E';
    ctx.lineWidth = Math.max(3, width * 0.008);
    ctx.strokeRect(width * 0.54, height * 0.14, width * 0.34, height * 0.28);
    ctx.fillStyle = '#FDE68A';
    for (let r = 0; r < 4; r++) {
      ctx.fillRect(width * 0.58, height * (0.2 + r * 0.05), width * (0.18 + (r % 2) * 0.05), height * 0.012);
    }

    // Hanging pendant Edison bulbs + warm glow bokeh
    for (const bx of [0.22, 0.5, 0.78]) {
      ctx.strokeStyle = '#1C1917';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(width * bx, 0);
      ctx.lineTo(width * bx, height * 0.13);
      ctx.stroke();
      const pulse = 0.24 + Math.sin(timeSec * 1.8 + bx * 5) * 0.05;
      const g = ctx.createRadialGradient(width * bx, height * 0.14, 2, width * bx, height * 0.14, width * 0.13);
      g.addColorStop(0, `rgba(254, 240, 138, ${pulse + 0.55})`);
      g.addColorStop(1, 'rgba(245, 158, 11, 0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(width * bx, height * 0.14, width * 0.13, 0, Math.PI * 2);
      ctx.fill();
    }

    const floor = ctx.createLinearGradient(0, height * 0.7, 0, height);
    floor.addColorStop(0, '#6B3410');
    floor.addColorStop(1, '#261206');
    ctx.fillStyle = floor;
    ctx.fillRect(0, height * 0.7, width, height * 0.3);
  } else if (preset.type === 'podcast-studio') {
    const bg = ctx.createLinearGradient(0, 0, width, height);
    bg.addColorStop(0, '#090D1F');
    bg.addColorStop(0.5, '#1E1B4B');
    bg.addColorStop(1, '#0F172A');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, width, height);

    // Acoustic foam grid panels
    ctx.fillStyle = 'rgba(30, 41, 59, 0.72)';
    const cols = 8;
    const panelW = width / cols;
    for (let c = 0; c < cols; c++) {
      for (let r = 0; r < 4; r++) {
        ctx.fillRect(c * panelW + 4, height * 0.08 + r * height * 0.14, panelW - 8, height * 0.12);
      }
    }

    // Dual neon accent light bars (magenta left, cyan right)
    const leftGlow = ctx.createLinearGradient(0, 0, width * 0.45, 0);
    leftGlow.addColorStop(0, 'rgba(236, 72, 153, 0.45)');
    leftGlow.addColorStop(1, 'rgba(236, 72, 153, 0)');
    ctx.fillStyle = leftGlow;
    ctx.fillRect(0, 0, width * 0.45, height * 0.72);
    const rightGlow = ctx.createLinearGradient(width, 0, width * 0.55, 0);
    rightGlow.addColorStop(0, 'rgba(6, 182, 212, 0.42)');
    rightGlow.addColorStop(1, 'rgba(6, 182, 212, 0)');
    ctx.fillStyle = rightGlow;
    ctx.fillRect(width * 0.55, 0, width * 0.45, height * 0.72);

    // Glowing ON-AIR vertical light tubes
    ctx.fillStyle = '#EC4899';
    ctx.fillRect(width * 0.1, height * 0.15, width * 0.012, height * 0.46);
    ctx.fillStyle = '#22D3EE';
    ctx.fillRect(width * 0.888, height * 0.15, width * 0.012, height * 0.46);

    ctx.fillStyle = '#0F172A';
    ctx.fillRect(0, height * 0.7, width, height * 0.3);
  } else if (preset.type === 'restaurant-dinner') {
    const wall = ctx.createLinearGradient(0, 0, 0, height * 0.72);
    wall.addColorStop(0, '#1C0A0A');
    wall.addColorStop(0.55, '#450A0A');
    wall.addColorStop(1, '#2B0808');
    ctx.fillStyle = wall;
    ctx.fillRect(0, 0, width, height * 0.72);

    // Velvet drapes on left & right edges
    ctx.fillStyle = '#7F1D1D';
    ctx.fillRect(0, 0, width * 0.16, height * 0.72);
    ctx.fillRect(width * 0.84, 0, width * 0.16, height * 0.72);

    // Night window bokeh lights in center
    ctx.fillStyle = '#0F172A';
    ctx.fillRect(width * 0.24, height * 0.12, width * 0.52, height * 0.4);
    ctx.strokeStyle = '#B45309';
    ctx.lineWidth = Math.max(3, width * 0.008);
    ctx.strokeRect(width * 0.24, height * 0.12, width * 0.52, height * 0.4);
    for (let i = 0; i < 16; i++) {
      const bx = width * (0.28 + ((i * 37) % 44) / 100);
      const by = height * (0.18 + ((i * 23) % 28) / 100);
      const twinkle = 0.25 + 0.25 * Math.sin(timeSec * 1.4 + i);
      ctx.fillStyle = `rgba(253, 224, 71, ${twinkle})`;
      ctx.beginPath();
      ctx.arc(bx, by, width * 0.015, 0, Math.PI * 2);
      ctx.fill();
    }

    const floor = ctx.createLinearGradient(0, height * 0.7, 0, height);
    floor.addColorStop(0, '#3B180B');
    floor.addColorStop(1, '#1A0B05');
    ctx.fillStyle = floor;
    ctx.fillRect(0, height * 0.7, width, height * 0.3);
  } else if (preset.type === 'modern-office') {
    // Glass skyscraper city skyline behind office wall
    const sky = ctx.createLinearGradient(0, 0, 0, height * 0.58);
    sky.addColorStop(0, '#0284C7');
    sky.addColorStop(1, '#BAE6FD');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, width, height * 0.62);

    ctx.fillStyle = '#475569';
    const blds = [
      [0.06, 0.28, 0.12],
      [0.2, 0.18, 0.14],
      [0.37, 0.25, 0.12],
      [0.52, 0.14, 0.16],
      [0.72, 0.24, 0.13],
      [0.87, 0.3, 0.1],
    ];
    for (const [bx, by, bw] of blds) {
      ctx.fillRect(width * bx, height * by, width * bw, height * 0.64 - height * by);
    }

    // Window mullions
    ctx.strokeStyle = '#E2E8F0';
    ctx.lineWidth = Math.max(4, width * 0.012);
    ctx.beginPath();
    ctx.moveTo(width * 0.33, 0);
    ctx.lineTo(width * 0.33, height * 0.62);
    ctx.moveTo(width * 0.67, 0);
    ctx.lineTo(width * 0.67, height * 0.62);
    ctx.moveTo(0, height * 0.58);
    ctx.lineTo(width, height * 0.58);
    ctx.stroke();

    // Clean modern light wall strip + wood-slate floor
    ctx.fillStyle = '#E2E8F0';
    ctx.fillRect(0, height * 0.58, width, height * 0.12);
    const floor = ctx.createLinearGradient(0, height * 0.7, 0, height);
    floor.addColorStop(0, '#64748B');
    floor.addColorStop(1, '#1E293B');
    ctx.fillStyle = floor;
    ctx.fillRect(0, height * 0.7, width, height * 0.3);
  } else if (preset.type === 'park-bench') {
    const sky = ctx.createLinearGradient(0, 0, 0, height * 0.56);
    sky.addColorStop(0, '#0EA5E9');
    sky.addColorStop(0.7, '#BAE6FD');
    sky.addColorStop(1, '#FEF9C3');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, width, height * 0.56);

    // Distant park trees canopy
    for (let i = 0; i < 6; i++) {
      ctx.fillStyle = i % 2 === 0 ? '#15803D' : '#166534';
      ctx.beginPath();
      ctx.arc(width * (0.08 + i * 0.17), height * (0.44 + (i % 2) * 0.04), width * 0.14, 0, Math.PI * 2);
      ctx.fill();
    }

    // Lush lawn & walking path
    const lawn = ctx.createLinearGradient(0, height * 0.54, 0, height * 0.72);
    lawn.addColorStop(0, '#22C55E');
    lawn.addColorStop(1, '#15803D');
    ctx.fillStyle = lawn;
    ctx.fillRect(0, height * 0.54, width, height * 0.18);
    ctx.fillStyle = '#D6D3D1';
    ctx.fillRect(0, height * 0.72, width, height * 0.28);
  } else if (preset.type === 'living-sofa') {
    const wall = ctx.createLinearGradient(0, 0, 0, height * 0.7);
    wall.addColorStop(0, '#F5F5F4');
    wall.addColorStop(1, '#E7E5E4');
    ctx.fillStyle = wall;
    ctx.fillRect(0, 0, width, height * 0.7);

    // Framed wall art triptych
    const artColors = ['#0F766E', '#F59E0B', '#0369A1'];
    artColors.forEach((col, i) => {
      const ax = width * (0.22 + i * 0.2);
      ctx.fillStyle = col;
      ctx.fillRect(ax, height * 0.16, width * 0.15, height * 0.24);
      ctx.strokeStyle = '#78350F';
      ctx.lineWidth = Math.max(3, width * 0.006);
      ctx.strokeRect(ax, height * 0.16, width * 0.15, height * 0.24);
    });

    // Warm baseboard & wooden living room floor
    ctx.fillStyle = '#D6D3D1';
    ctx.fillRect(0, height * 0.67, width, height * 0.03);
    const floor = ctx.createLinearGradient(0, height * 0.7, 0, height);
    floor.addColorStop(0, '#A16207');
    floor.addColorStop(1, '#451A03');
    ctx.fillStyle = floor;
    ctx.fillRect(0, height * 0.7, width, height * 0.3);
  } else if (preset.type === 'train-seat') {
    // Coach interior walls
    ctx.fillStyle = '#E0F2FE';
    ctx.fillRect(0, 0, width, height * 0.72);
    ctx.fillStyle = '#1E40AF';
    ctx.fillRect(0, height * 0.54, width, height * 0.18);

    // Wide panoramic train window with moving outdoor hills & trees!
    const winX = width * 0.12;
    const winY = height * 0.12;
    const winW = width * 0.76;
    const winH = height * 0.39;
    ctx.save();
    ctx.beginPath();
    ctx.rect(winX, winY, winW, winH);
    ctx.clip();

    const outSky = ctx.createLinearGradient(0, winY, 0, winY + winH);
    outSky.addColorStop(0, '#0EA5E9');
    outSky.addColorStop(0.65, '#BAE6FD');
    outSky.addColorStop(0.66, '#22C55E');
    outSky.addColorStop(1, '#15803D');
    ctx.fillStyle = outSky;
    ctx.fillRect(winX, winY, winW, winH);

    // Parallax scrolling trees & electric poles
    const scroll = (timeSec * width * 0.42) % (width * 0.3);
    for (let i = -1; i < 6; i++) {
      const tx = winX + i * width * 0.3 - scroll;
      ctx.fillStyle = '#14532D';
      ctx.beginPath();
      ctx.arc(tx, winY + winH * 0.62, width * 0.065, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#78350F';
      ctx.fillRect(tx - 4, winY + winH * 0.66, 8, winH * 0.25);
    }
    ctx.restore();

    ctx.strokeStyle = '#334155';
    ctx.lineWidth = Math.max(5, width * 0.012);
    ctx.strokeRect(winX, winY, winW, winH);

    ctx.fillStyle = '#334155';
    ctx.fillRect(0, height * 0.72, width, height * 0.28);
  } else if (preset.type === 'desi-dhaba') {
    // Evening twilight sky above rustic dhaba
    const sky = ctx.createLinearGradient(0, 0, 0, height * 0.62);
    sky.addColorStop(0, '#1E1B4B');
    sky.addColorStop(0.55, '#7C2D12');
    sky.addColorStop(1, '#D97706');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, width, height * 0.62);

    // Tin shed roof & warm brick dhaba wall
    ctx.fillStyle = '#451A03';
    ctx.fillRect(0, 0, width, height * 0.14);
    ctx.fillStyle = '#9A3412';
    ctx.fillRect(0, height * 0.42, width, height * 0.28);

    // String of warm glowing bulbs (jhalar)
    ctx.strokeStyle = '#1C1917';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, height * 0.16);
    ctx.quadraticCurveTo(width * 0.5, height * 0.26, width, height * 0.16);
    ctx.stroke();
    for (let i = 1; i <= 9; i++) {
      const t = i / 10;
      const bx = width * t;
      const by = height * (0.16 + 0.1 * (4 * t * (1 - t)));
      ctx.fillStyle = i % 2 === 0 ? '#FDE047' : '#FB923C';
      ctx.beginPath();
      ctx.arc(bx, by, width * 0.012, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.fillStyle = '#57534E';
    ctx.fillRect(0, height * 0.7, width, height * 0.3);
  } else if (preset.type === 'talk-show') {
    const bg = ctx.createLinearGradient(0, 0, 0, height * 0.72);
    bg.addColorStop(0, '#0F172A');
    bg.addColorStop(0.5, '#1E3A8A');
    bg.addColorStop(1, '#4C1D95');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, width, height * 0.72);

    // Giant LED backdrop screen with warm skyline graphic
    ctx.fillStyle = '#020617';
    ctx.fillRect(width * 0.12, height * 0.12, width * 0.76, height * 0.42);
    ctx.strokeStyle = '#FACC15';
    ctx.lineWidth = Math.max(3, width * 0.008);
    ctx.strokeRect(width * 0.12, height * 0.12, width * 0.76, height * 0.42);

    // Diagonal spotlight cones
    for (const [sx, col] of [
      [0.24, 'rgba(250,204,21,0.12)'],
      [0.76, 'rgba(192,132,252,0.14)'],
    ] as Array<[number, string]>) {
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.moveTo(width * sx, 0);
      ctx.lineTo(width * (sx - 0.18), height * 0.72);
      ctx.lineTo(width * (sx + 0.18), height * 0.72);
      ctx.closePath();
      ctx.fill();
    }

    const floor = ctx.createLinearGradient(0, height * 0.7, 0, height);
    floor.addColorStop(0, '#1E293B');
    floor.addColorStop(1, '#020617');
    ctx.fillStyle = floor;
    ctx.fillRect(0, height * 0.7, width, height * 0.3);
  } else if (preset.type === 'rooftop-evening') {
    const sky = ctx.createLinearGradient(0, 0, 0, height * 0.66);
    sky.addColorStop(0, '#0F172A');
    sky.addColorStop(0.45, '#4C1D95');
    sky.addColorStop(0.85, '#EA580C');
    sky.addColorStop(1, '#FDBA74');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, width, height * 0.66);

    // Glowing city skyline silhouettes & tiny lit windows
    const heights = [0.22, 0.32, 0.18, 0.28, 0.36, 0.2, 0.3, 0.24];
    heights.forEach((h, i) => {
      const bx = width * (i * 0.125);
      const bw = width * 0.12;
      const by = height * (0.66 - h);
      ctx.fillStyle = '#0F172A';
      ctx.fillRect(bx, by, bw, height * h);
      ctx.fillStyle = '#FDE047';
      for (let wy = by + 12; wy < height * 0.64; wy += 18) {
        if ((Math.floor(wy + i * 7) % 3) === 0) {
          ctx.fillRect(bx + bw * 0.25, wy, bw * 0.16, 6);
          ctx.fillRect(bx + bw * 0.6, wy + 4, bw * 0.16, 6);
        }
      }
    });

    // Overhead fairy string lights
    ctx.strokeStyle = 'rgba(253, 224, 71, 0.45)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, height * 0.12);
    ctx.quadraticCurveTo(width * 0.5, height * 0.24, width, height * 0.1);
    ctx.stroke();
    for (let i = 1; i <= 11; i++) {
      const t = i / 12;
      const lx = width * t;
      const ly = height * (0.12 - 0.02 * t + 0.12 * (4 * t * (1 - t)));
      ctx.fillStyle = '#FEF08A';
      ctx.beginPath();
      ctx.arc(lx, ly, width * 0.01, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.fillStyle = '#1E293B';
    ctx.fillRect(0, height * 0.66, width, height * 0.34);
  }

  if (activeAction === 'walk' || activeAction === 'run') {
    drawWalkMotionFloor(ctx, width, height, timeSec, activeAction === 'run');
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
