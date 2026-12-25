import type {
  CameraFxConfig,
  ChannelBrandingConfig,
  DuetConfig,
  IntroCardConfig,
  ParticleEffectType,
  SfxEvent,
  SubtitleSegment,
  SubtitleSettings,
  VideoColorFilter,
  ViralOverlayConfig,
} from '../types/talk3d';

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

/**
 * Determines which character is actively speaking at timeSec in 2-Character Duet Mode.
 */
export function resolveDuetActiveSpeaker(
  duet: DuetConfig | undefined,
  timeSec: number
): 'left' | 'right' | 'both' | 'none' {
  if (!duet || !duet.enabled) return 'left';

  // Exact separate-dialogue timeline takes priority so Model 1 & Model 2 ONLY speak on their own turns!
  if (duet.dialogueSpans && duet.dialogueSpans.length > 0) {
    const t = Math.max(0, timeSec);
    const active = duet.dialogueSpans.find((span) => t >= span.startSec - 0.04 && t <= span.endSec + 0.04);
    return active ? active.speaker : 'none';
  }

  if (duet.speakerMode === 'left') return 'left';
  if (duet.speakerMode === 'right') return 'right';
  if (duet.speakerMode === 'both') return 'both';
  const interval = Math.max(1.2, duet.turnIntervalSec || 2.8);
  const turn = Math.floor(Math.max(0, timeSec) / interval);
  return turn % 2 === 0 ? 'left' : 'right';
}

/**
 * Computes active subtitle segment and currently spoken word index for bouncing karaoke highlight.
 */
export function getActiveSubtitleKaraoke(
  subtitles: SubtitleSegment[],
  timeSec: number
): { segment: SubtitleSegment; words: string[]; activeWordIndex: number; wordProgress: number } | null {
  const seg = subtitles.find((s) => timeSec >= s.startSec && timeSec <= s.endSec);
  if (!seg || !seg.text.trim()) return null;
  const words = seg.text.trim().split(/\s+/);
  if (words.length === 0) return null;
  const dur = Math.max(0.15, seg.endSec - seg.startSec);
  const ratio = Math.min(0.999, Math.max(0, (timeSec - seg.startSec) / dur));
  const exactPos = ratio * words.length;
  const activeWordIndex = Math.min(words.length - 1, Math.floor(exactPos));
  const wordProgress = exactPos - activeWordIndex;
  return { segment: seg, words, activeWordIndex, wordProgress };
}

const PUNCH_KEYWORDS = new Set([
  'भाई', 'वाह', 'अरे', 'सही', 'कमाल', 'जबरदस्त', 'धमाका', 'ब्रेकिंग', 'वायरल',
  'पैसा', 'सपना', 'दिल', 'सच', 'रोको', 'रुको', 'मज़ा', 'मजा', 'बवाल', 'खतरनाक',
  'wow', 'omg', 'stop', 'wait', 'live', 'breaking', 'free', 'secret', 'viral',
  'boom', 'epic', 'crazy', 'insane', 'bro', 'bhai', 'wah', 'are', 'kamaal',
  'zabardast', 'dhamaka', 'sach', 'paisa', 'sahi', 'bawaal', 'shocking',
]);

/**
 * Returns true if a subtitle word is an energetic Hindi/Hinglish/English punch word
 * or carries expressive punctuation ('!', '?') so captions highlight it automatically.
 */
export function isPunchKeyword(rawWord: string): boolean {
  const trimmed = rawWord.trim();
  if (!trimmed) return false;
  if (/[!?]/.test(trimmed)) return true;
  const cleaned = trimmed
    .toLowerCase()
    .replace(/^[("'“‘]+|[)"'”’.,।:;-]+$/g, '');
  return PUNCH_KEYWORDS.has(cleaned);
}

/**
 * Draws Reels-style Bouncing Karaoke, Bold Reel, or Classic subtitles directly onto a 2D canvas
 * (used for 100% consistent MP4/WebM export burn-in).
 */
export function drawViralSubtitlesOnCanvas(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  timeSec: number,
  subtitles: SubtitleSegment[],
  settings: SubtitleSettings,
  hasBottomTicker = false
): void {
  if (!settings.enabled || subtitles.length === 0) return;
  const karaoke = getActiveSubtitleKaraoke(subtitles, timeSec);
  if (!karaoke) return;

  const style = settings.style ?? 'karaoke';
  const { words, activeWordIndex, wordProgress } = karaoke;

  const baseSize = Math.round(
    Math.min(width, height) *
      (settings.fontSize === 'lg' ? 0.062 : settings.fontSize === 'sm' ? 0.04 : 0.05)
  );

  ctx.save();
  ctx.font = `800 ${baseSize}px "Plus Jakarta Sans", "Noto Sans Devanagari", system-ui, sans-serif`;
  ctx.textBaseline = 'middle';

  // Wrap words into crisp lines with word indices preserved for karaoke highlighting
  const maxWidth = width * 0.84;
  const spaceW = ctx.measureText(' ').width;
  type LineWord = { text: string; index: number; width: number };
  const lines: LineWord[][] = [];
  let currentLine: LineWord[] = [];
  let currentLineW = 0;

  words.forEach((word, index) => {
    const wWidth = ctx.measureText(word).width;
    const needed = currentLine.length > 0 ? currentLineW + spaceW + wWidth : wWidth;
    if (needed > maxWidth && currentLine.length > 0) {
      lines.push(currentLine);
      currentLine = [{ text: word, index, width: wWidth }];
      currentLineW = wWidth;
    } else {
      currentLine.push({ text: word, index, width: wWidth });
      currentLineW = needed;
    }
  });
  if (currentLine.length > 0) lines.push(currentLine);

  const lineHeight = baseSize * 1.38;
  const totalHeight = lines.length * lineHeight;
  const padX = baseSize * 0.65;
  const padY = baseSize * 0.4;

  let centerY = hasBottomTicker ? height * 0.72 : height * 0.82;
  if (settings.position === 'top') centerY = height * 0.17;
  else if (settings.position === 'center') centerY = height * 0.5;

  let maxLineW = 0;
  const lineWidths = lines.map((line) => {
    const lw =
      line.reduce((acc, item) => acc + item.width, 0) + Math.max(0, line.length - 1) * spaceW;
    maxLineW = Math.max(maxLineW, lw);
    return lw;
  });

  if (style === 'classic') {
    const boxW = Math.min(width * 0.92, maxLineW + padX * 2);
    const boxH = totalHeight + padY * 2;
    const boxX = (width - boxW) / 2;
    const boxY = centerY - boxH / 2;
    ctx.fillStyle = settings.backgroundColor || 'rgba(15, 23, 42, 0.8)';
    drawRoundedRect(ctx, boxX, boxY, boxW, boxH, Math.min(18, baseSize * 0.4));
    ctx.fill();

    ctx.textAlign = 'center';
    ctx.lineWidth = Math.max(2, baseSize * 0.08);
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.75)';
    ctx.fillStyle = settings.color || '#FFFFFF';
    lines.forEach((line, idx) => {
      const text = line.map((l) => l.text).join(' ');
      const y = boxY + padY + lineHeight * (idx + 0.5);
      ctx.strokeText(text, width / 2, y);
      ctx.fillText(text, width / 2, y);
    });
    ctx.restore();
    return;
  }

  // KARAOKE or BOLD-REEL: Bouncing active word pop + punch keyword accent highlight!
  const startY = centerY - totalHeight / 2;
  ctx.textAlign = 'left';

  lines.forEach((line, lineIdx) => {
    const lw = lineWidths[lineIdx];
    let cursorX = (width - lw) / 2;
    const y = startY + lineHeight * (lineIdx + 0.5);

    line.forEach((item) => {
      const isActive = item.index === activeWordIndex;
      const isSpoken = item.index < activeWordIndex;
      const isKeyword = !isActive && isPunchKeyword(item.text);
      const popBounce = isActive
        ? 1 + Math.sin(Math.min(1, wordProgress * 2.2) * Math.PI) * 0.18
        : isKeyword
          ? 1.06
          : 1.0;

      ctx.save();
      const wordCenterX = cursorX + item.width / 2;
      ctx.translate(wordCenterX, y - (isActive ? baseSize * 0.08 : 0));
      ctx.scale(popBounce, popBounce);

      if (isActive) {
        // High-contrast vibrant highlight pill behind spoken word (MrBeast / Reels viral look!)
        const pillPadX = baseSize * 0.24;
        const pillPadY = baseSize * 0.14;
        ctx.fillStyle = style === 'bold-reel' ? '#FF4D3D' : '#FACC15';
        drawRoundedRect(
          ctx,
          -item.width / 2 - pillPadX,
          -baseSize * 0.54 - pillPadY,
          item.width + pillPadX * 2,
          baseSize * 1.08 + pillPadY * 2,
          baseSize * 0.28
        );
        ctx.fill();
      }

      ctx.lineWidth = Math.max(3, baseSize * 0.14);
      ctx.lineJoin = 'round';
      ctx.strokeStyle = isActive && style === 'karaoke' ? 'rgba(15, 23, 42, 0.92)' : 'rgba(0, 0, 0, 0.9)';
      ctx.fillStyle = isActive
        ? style === 'bold-reel'
          ? '#FFFFFF'
          : '#0F172A'
        : isKeyword
          ? '#FDE047'
          : isSpoken
            ? settings.color || '#FFFFFF'
            : 'rgba(255, 255, 255, 0.88)';

      if (!(isActive && style === 'karaoke')) {
        ctx.strokeText(item.text, -item.width / 2, 0);
      }
      ctx.fillText(item.text, -item.width / 2, 0);
      ctx.restore();

      cursorX += item.width + spaceW;
    });
  });

  ctx.restore();
}

/**
 * Draws Viral Broadcast Overlays (Breaking News LIVE Ticker, Shayari/Swag Banner, Sad Vignette)
 * directly onto Canvas2D for exported videos!
 */
export function drawViralOverlayOnCanvas(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  timeSec: number,
  overlay?: ViralOverlayConfig | null
): void {
  if (!overlay || overlay.mode === 'none') return;

  ctx.save();

  if (overlay.mode === 'breaking-news') {
    const unit = Math.min(width, height);
    // Top-left pulsing LIVE badge
    const badgeW = unit * 0.25;
    const badgeH = unit * 0.068;
    const badgeX = width * 0.05;
    const badgeY = height * 0.045;
    ctx.fillStyle = '#DC2626';
    drawRoundedRect(ctx, badgeX, badgeY, badgeW, badgeH, unit * 0.015);
    ctx.fill();

    // Pulsing white/yellow dot
    const pulse = 0.55 + Math.abs(Math.sin(timeSec * 5)) * 0.45;
    ctx.fillStyle = `rgba(255,255,255,${pulse})`;
    ctx.beginPath();
    ctx.arc(badgeX + badgeH * 0.42, badgeY + badgeH * 0.5, badgeH * 0.16, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#FFFFFF';
    ctx.font = `800 ${Math.round(badgeH * 0.48)}px "Plus Jakarta Sans", sans-serif`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(overlay.subline || 'LIVE 24×7', badgeX + badgeH * 0.78, badgeY + badgeH * 0.52);

    // Bottom Breaking News Red/Yellow Ticker Bar
    const barH = Math.round(unit * 0.115);
    const barY = height - barH - height * 0.035;

    // Red Breaking Label on left
    const tagW = Math.round(width * 0.34);
    ctx.fillStyle = '#DC2626';
    ctx.fillRect(0, barY, tagW, barH);

    // Dark/Yellow ticker strip across right
    ctx.fillStyle = '#FEF08A';
    ctx.fillRect(tagW, barY, width - tagW, barH);

    // Top crimson accent line
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, barY, width, Math.max(2, Math.round(unit * 0.005)));

    // Tag text
    ctx.fillStyle = '#FFFFFF';
    ctx.font = `900 ${Math.round(barH * 0.36)}px "Plus Jakarta Sans", "Noto Sans Devanagari", sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('BREAKING', tagW * 0.5, barY + barH * 0.36);
    ctx.fillStyle = '#FEF08A';
    ctx.font = `800 ${Math.round(barH * 0.28)}px "Plus Jakarta Sans", "Noto Sans Devanagari", sans-serif`;
    ctx.fillText('ताज़ा ख़बर', tagW * 0.5, barY + barH * 0.72);

    // Scrolling headline inside yellow strip
    const headlineText = (overlay.headline || 'ताज़ा ख़बर · TALK3D LIVE REPORT').trim() + '   ★   ';
    ctx.save();
    ctx.beginPath();
    ctx.rect(tagW, barY, width - tagW, barH);
    ctx.clip();
    ctx.fillStyle = '#0F172A';
    ctx.font = `800 ${Math.round(barH * 0.42)}px "Plus Jakarta Sans", "Noto Sans Devanagari", sans-serif`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    const textW = Math.max(200, ctx.measureText(headlineText).width);
    const scrollPx = (timeSec * (unit * 0.22)) % textW;
    ctx.fillText(headlineText, tagW + 16 - scrollPx, barY + barH * 0.52);
    ctx.fillText(headlineText, tagW + 16 - scrollPx + textW, barY + barH * 0.52);
    ctx.restore();
  } else if (overlay.mode === 'shayari-card' && overlay.headline.trim()) {
    const unit = Math.min(width, height);
    const fontSize = Math.round(unit * 0.044);
    ctx.font = `800 ${fontSize}px "Plus Jakarta Sans", "Noto Sans Devanagari", sans-serif`;
    const textW = Math.min(width * 0.8, ctx.measureText(overlay.headline).width);
    const pillW = textW + fontSize * 1.5;
    const pillH = fontSize * 1.9;
    const px = (width - pillW) / 2;
    const py = height * 0.055;

    ctx.fillStyle = 'rgba(15, 23, 42, 0.78)';
    drawRoundedRect(ctx, px, py, pillW, pillH, pillH * 0.5);
    ctx.fill();
    ctx.lineWidth = Math.max(2, unit * 0.004);
    ctx.strokeStyle = 'rgba(250, 204, 21, 0.85)';
    ctx.stroke();

    ctx.fillStyle = '#FEF08A';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(overlay.headline, width / 2, py + pillH * 0.52, width * 0.82);
  } else if (overlay.mode === 'sad-status') {
    // Cinematic moody dark vignette around frame edges
    const vig = ctx.createRadialGradient(
      width * 0.5,
      height * 0.48,
      Math.min(width, height) * 0.28,
      width * 0.5,
      height * 0.5,
      Math.max(width, height) * 0.72
    );
    vig.addColorStop(0, 'rgba(15, 23, 42, 0)');
    vig.addColorStop(1, 'rgba(2, 6, 23, 0.62)');
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, width, height);

    if (overlay.headline.trim()) {
      const unit = Math.min(width, height);
      const fontSize = Math.round(unit * 0.042);
      ctx.font = `700 ${fontSize}px "Plus Jakarta Sans", "Noto Sans Devanagari", sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = 'rgba(226, 232, 240, 0.92)';
      ctx.shadowColor = 'rgba(0,0,0,0.85)';
      ctx.shadowBlur = 10;
      ctx.fillText(overlay.headline, width / 2, height * 0.08, width * 0.86);
    }
  }

  ctx.restore();
}

export function getVideoColorFilterCss(filter?: VideoColorFilter): string {
  switch (filter) {
    case 'cinematic':
      return 'contrast(1.12) saturate(1.16) brightness(0.97) sepia(0.08)';
    case 'vibrant':
      return 'contrast(1.08) saturate(1.38) brightness(1.04)';
    case 'warm-podcast':
      return 'contrast(1.06) saturate(1.18) sepia(0.18) brightness(1.02)';
    case 'moody-dark':
      return 'contrast(1.2) saturate(0.84) brightness(0.9)';
    case 'vintage':
      return 'contrast(0.96) saturate(0.82) sepia(0.32) brightness(1.03)';
    default:
      return 'none';
  }
}

export interface ProCameraFxTransform {
  zoomMul: number;
  shakeXRatio: number;
  shakeYRatio: number;
  shakeRad: number;
}

export function computeProCameraFxTransform(
  cameraFx: CameraFxConfig | undefined,
  timeSec: number,
  energy: number,
  onsetStrength: number,
  sfxEvents?: SfxEvent[]
): ProCameraFxTransform {
  if (!cameraFx || (!cameraFx.cameraShake && !cameraFx.punchZoom)) {
    return { zoomMul: 1, shakeXRatio: 0, shakeYRatio: 0, shakeRad: 0 };
  }

  let sfxImpact = 0;
  if (sfxEvents && sfxEvents.length > 0) {
    for (let i = 0; i < sfxEvents.length; i++) {
      const ev = sfxEvents[i];
      const dt = timeSec - ev.timeSec;
      if (dt >= 0 && dt <= 0.45) {
        const decay = 1 - dt / 0.45;
        const mult =
          ev.sfx === 'vine-boom' || ev.sfx === 'airhorn'
            ? 1.0
            : ev.sfx === 'drum-roll' || ev.sfx === 'scratch'
              ? 0.72
              : 0.45;
        sfxImpact = Math.max(sfxImpact, decay * mult);
      }
    }
  }

  const speechKick = Math.max(0, onsetStrength * 0.75 + Math.max(0, energy - 0.35) * 0.55);
  const combinedImpact = Math.min(1, Math.max(sfxImpact, speechKick));

  let zoomMul = 1;
  if (cameraFx.punchZoom) {
    const breathZoom = 0.012 * Math.sin(timeSec * 1.4);
    zoomMul = 1 + Math.max(0, breathZoom) + combinedImpact * 0.085;
  }

  let shakeXRatio = 0;
  let shakeYRatio = 0;
  let shakeRad = 0;
  if (cameraFx.cameraShake) {
    const shakeAmp = sfxImpact > 0.1 ? sfxImpact : Math.max(0.08, combinedImpact * 0.55);
    const t = timeSec * 28;
    shakeXRatio = (Math.sin(t * 1.7) * 0.65 + Math.cos(t * 2.9) * 0.35) * 0.012 * shakeAmp;
    shakeYRatio = (Math.cos(t * 2.1) * 0.65 + Math.sin(t * 3.3) * 0.35) * 0.012 * shakeAmp;
    shakeRad = Math.sin(t * 2.4) * 0.014 * shakeAmp;
    if (zoomMul < 1.035) {
      zoomMul = 1.035;
    }
  }

  return { zoomMul, shakeXRatio, shakeYRatio, shakeRad };
}

function hash01(seed: number): number {
  const x = Math.sin(seed * 127.1 + 311.7) * 43758.5453123;
  return x - Math.floor(x);
}

function drawHeartPath(ctx: CanvasRenderingContext2D, cx: number, cy: number, size: number): void {
  const r = size * 0.5;
  ctx.beginPath();
  ctx.moveTo(cx, cy + r * 0.72);
  ctx.bezierCurveTo(cx - r * 1.25, cy - r * 0.08, cx - r * 0.7, cy - r * 0.95, cx, cy - r * 0.32);
  ctx.bezierCurveTo(cx + r * 0.7, cy - r * 0.95, cx + r * 1.25, cy - r * 0.08, cx, cy + r * 0.72);
  ctx.closePath();
}

function drawFourPointStar(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number): void {
  ctx.beginPath();
  for (let i = 0; i < 8; i++) {
    const rad = i % 2 === 0 ? r : r * 0.28;
    const ang = (i * Math.PI) / 4;
    const px = cx + Math.cos(ang) * rad;
    const py = cy + Math.sin(ang) * rad;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
}

export function drawParticlesOnCanvas(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  timeSec: number,
  effect?: ParticleEffectType
): void {
  if (!effect || effect === 'none') return;

  const unit = Math.min(width, height);
  const count = effect === 'confetti' ? 36 : 26;
  const confettiColors = ['#FF4D3D', '#FACC15', '#38BDF8', '#4ADE80', '#EC4899', '#A855F7'];

  ctx.save();
  for (let i = 0; i < count; i++) {
    const r1 = hash01(i + 1);
    const r2 = hash01(i + 101);
    const r3 = hash01(i + 203);
    const r4 = hash01(i + 307);

    if (effect === 'confetti') {
      const speed = 0.22 + r2 * 0.28;
      const progress = (r1 + timeSec * speed) % 1;
      const x = ((r3 + Math.sin(timeSec * 2.2 + i) * 0.035 + 1) % 1) * width;
      const y = -height * 0.06 + progress * height * 1.12;
      const size = unit * (0.014 + r4 * 0.014);
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(timeSec * (2 + r2 * 4) + i);
      ctx.fillStyle = confettiColors[i % confettiColors.length];
      ctx.globalAlpha = 0.88;
      ctx.fillRect(-size * 0.65, -size * 0.3, size * 1.3, size * 0.6);
      ctx.restore();
    } else if (effect === 'snow') {
      const speed = 0.14 + r2 * 0.18;
      const progress = (r1 + timeSec * speed) % 1;
      const x = ((r3 + Math.sin(timeSec * 1.4 + i * 0.8) * 0.03 + 1) % 1) * width;
      const y = -height * 0.04 + progress * height * 1.08;
      const radius = unit * (0.005 + r4 * 0.009);
      ctx.fillStyle = 'rgba(255, 255, 255, 0.82)';
      ctx.beginPath();
      ctx.arc(x, y, radius, 0, Math.PI * 2);
      ctx.fill();
    } else if (effect === 'hearts') {
      const speed = 0.16 + r2 * 0.16;
      const progress = (r1 + timeSec * speed) % 1;
      const x = ((r3 + Math.sin(timeSec * 1.9 + i) * 0.03 + 1) % 1) * width;
      const y = height * 1.06 - progress * height * 1.12;
      const size = unit * (0.024 + r4 * 0.022);
      const fade = Math.sin(progress * Math.PI);
      ctx.fillStyle = i % 2 === 0 ? '#FB7185' : '#F43F5E';
      ctx.globalAlpha = Math.max(0, fade * 0.85);
      drawHeartPath(ctx, x, y, size);
      ctx.fill();
    } else if (effect === 'gold-dust') {
      const speed = 0.09 + r2 * 0.12;
      const progress = (r1 + timeSec * speed) % 1;
      const x = ((r3 + Math.sin(timeSec * 1.2 + i) * 0.025 + 1) % 1) * width;
      const y = height * 1.04 - progress * height * 1.08;
      const radius = unit * (0.006 + r4 * 0.012);
      const shimmer = 0.35 + 0.55 * Math.abs(Math.sin(timeSec * 2.8 + i * 1.3));
      ctx.fillStyle = i % 3 === 0 ? '#FDE047' : '#F59E0B';
      ctx.globalAlpha = shimmer * Math.sin(progress * Math.PI);
      ctx.beginPath();
      ctx.arc(x, y, radius, 0, Math.PI * 2);
      ctx.fill();
    } else if (effect === 'sparkles') {
      const speed = 0.12 + r2 * 0.15;
      const progress = (r1 + timeSec * speed) % 1;
      const x = ((r3 + Math.cos(timeSec * 1.6 + i) * 0.02 + 1) % 1) * width;
      const y = height * 1.02 - progress * height * 1.04;
      const pulse = 0.4 + 0.6 * Math.abs(Math.sin(timeSec * 3.8 + i * 1.7));
      const size = unit * (0.016 + r4 * 0.018) * pulse;
      ctx.fillStyle = i % 2 === 0 ? '#FEF08A' : '#BAE6FD';
      ctx.globalAlpha = Math.max(0.1, pulse * Math.sin(progress * Math.PI));
      drawFourPointStar(ctx, x, y, size);
      ctx.fill();
    }
  }
  ctx.restore();
}

export function drawChannelBrandingOnCanvas(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  branding: ChannelBrandingConfig | undefined,
  isPaidUser: boolean,
  logoImg?: HTMLImageElement | null,
  hasBottomTicker = false
): void {
  const unit = Math.min(width, height);
  const padX = Math.round(unit * 0.036);
  const padY = Math.round(unit * 0.034);
  const bottomOffset = hasBottomTicker ? Math.round(unit * 0.155) : padY;

  // Free / Guest creators always include a subtle talk3d.online corner mark
  if (!isPaidUser) {
    ctx.save();
    const fontSize = Math.max(12, Math.round(unit * 0.026));
    ctx.font = `700 ${fontSize}px "Plus Jakarta Sans", system-ui, sans-serif`;
    const label = 'talk3d.online';
    const textW = ctx.measureText(label).width;
    const pillH = Math.round(fontSize * 1.9);
    const pillW = Math.round(textW + fontSize * 1.5);
    const px = width - padX - pillW;
    const py = height - bottomOffset - pillH;

    ctx.globalAlpha = 0.86;
    ctx.fillStyle = 'rgba(15, 23, 42, 0.72)';
    drawRoundedRect(ctx, px, py, pillW, pillH, pillH * 0.5);
    ctx.fill();
    ctx.lineWidth = Math.max(1, unit * 0.0025);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.22)';
    ctx.stroke();

    ctx.fillStyle = '#FFFFFF';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, px + pillW / 2, py + pillH * 0.52);
    ctx.restore();
    return;
  }

  // Paid Creators: Watermark-free by default; optionally draw custom Handle / PNG Logo!
  const handle = (branding?.handleText || '').trim().slice(0, 32);
  const hasLogo = Boolean(logoImg && logoImg.complete && logoImg.naturalWidth > 0);
  if (!handle && !hasLogo) return;

  ctx.save();
  ctx.globalAlpha = Math.max(0.35, Math.min(1, branding?.opacity ?? 0.92));

  const fontSize = Math.max(13, Math.round(unit * 0.029));
  ctx.font = `800 ${fontSize}px "Plus Jakarta Sans", "Noto Sans Devanagari", system-ui, sans-serif`;
  const logoSize = hasLogo ? Math.round(fontSize * 1.7) : 0;
  const textW = handle ? ctx.measureText(handle).width : 0;
  const gap = hasLogo && handle ? Math.round(fontSize * 0.5) : 0;
  const innerPadX = Math.round(fontSize * 0.65);
  const pillH = Math.max(logoSize + Math.round(fontSize * 0.45), Math.round(fontSize * 2.05));
  const pillW = Math.round(innerPadX * 2 + logoSize + gap + textW);

  const corner = branding?.corner || 'bottom-right';
  const px =
    corner === 'top-left' || corner === 'bottom-left' ? padX : width - padX - pillW;
  const py =
    corner === 'top-left' || corner === 'top-right'
      ? padY
      : height - bottomOffset - pillH;

  ctx.fillStyle = 'rgba(15, 23, 42, 0.74)';
  drawRoundedRect(ctx, px, py, pillW, pillH, Math.min(16, pillH * 0.42));
  ctx.fill();
  ctx.lineWidth = Math.max(1, unit * 0.0025);
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.28)';
  ctx.stroke();

  let cursorX = px + innerPadX;
  if (hasLogo && logoImg) {
    const ly = py + (pillH - logoSize) / 2;
    ctx.save();
    drawRoundedRect(ctx, cursorX, ly, logoSize, logoSize, logoSize * 0.28);
    ctx.clip();
    ctx.drawImage(logoImg, cursorX, ly, logoSize, logoSize);
    ctx.restore();
    cursorX += logoSize + gap;
  }

  if (handle) {
    ctx.fillStyle = '#FFFFFF';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(handle, cursorX, py + pillH * 0.52);
  }
  ctx.restore();
}

/**
 * Draws a punchy, cinematic Hook Intro Card over the opening 1–2.5s of a Reel/Short
 * so viewers stop scrolling immediately. Used in both live preview & MP4/WebM export.
 */
export function drawIntroCardOnCanvas(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  timeSec: number,
  introCard?: IntroCardConfig | null
): void {
  if (!introCard?.enabled) return;
  const title = (introCard.title || '').trim();
  if (!title) return;
  const dur = Math.max(0.8, Math.min(3.5, introCard.durationSec || 1.6));
  if (timeSec < 0 || timeSec > dur) return;

  const fadeIn = Math.min(1, timeSec / 0.22);
  const fadeOut = timeSec > dur - 0.35 ? Math.max(0, (dur - timeSec) / 0.35) : 1;
  const alpha = Math.max(0, Math.min(1, fadeIn * fadeOut));
  if (alpha <= 0.01) return;

  const unit = Math.min(width, height);
  const scalePop = 0.92 + 0.08 * Math.min(1, timeSec / 0.22);

  ctx.save();
  ctx.globalAlpha = alpha;

  // Soft top-to-bottom cinematic vignette so headline pops crisply
  const bgGrad = ctx.createLinearGradient(0, 0, 0, height);
  bgGrad.addColorStop(0, 'rgba(15, 23, 42, 0.72)');
  bgGrad.addColorStop(0.5, 'rgba(15, 23, 42, 0.35)');
  bgGrad.addColorStop(1, 'rgba(15, 23, 42, 0.72)');
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, width, height);

  ctx.translate(width / 2, height * 0.44);
  ctx.scale(scalePop, scalePop);

  const cardW = Math.min(width * 0.88, unit * 0.9);
  const titleSize = Math.round(unit * 0.072);
  const subSize = Math.round(unit * 0.036);
  const sub = (introCard.subtitle || '').trim();

  ctx.font = `900 ${titleSize}px "Plus Jakarta Sans", "Noto Sans Devanagari", system-ui, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  // Wrap title up to 2 crisp lines
  const words = title.split(/\s+/);
  const lines: string[] = [];
  let cur = '';
  for (const w of words) {
    const next = cur ? `${cur} ${w}` : w;
    if (ctx.measureText(next).width > cardW * 0.86 && cur) {
      lines.push(cur);
      cur = w;
    } else {
      cur = next;
    }
  }
  if (cur) lines.push(cur);
  const drawLines = lines.slice(0, 2);

  const lineH = titleSize * 1.18;
  const totalH = drawLines.length * lineH + (sub ? subSize * 1.9 : 0) + unit * 0.08;
  const boxX = -cardW / 2;
  const boxY = -totalH / 2;

  ctx.fillStyle = 'rgba(15, 23, 42, 0.88)';
  drawRoundedRect(ctx, boxX, boxY, cardW, totalH, unit * 0.04);
  ctx.fill();
  ctx.lineWidth = Math.max(3, unit * 0.008);
  ctx.strokeStyle = '#FF4D3D';
  ctx.stroke();

  let y = boxY + unit * 0.04 + lineH * 0.52;
  ctx.fillStyle = '#FFFFFF';
  for (const l of drawLines) {
    ctx.fillText(l, 0, y);
    y += lineH;
  }

  if (sub) {
    ctx.font = `700 ${subSize}px "Plus Jakarta Sans", "Noto Sans Devanagari", system-ui, sans-serif`;
    ctx.fillStyle = '#FDE047';
    ctx.fillText(sub.slice(0, 48), 0, y + subSize * 0.45);
  }

  ctx.restore();
}


