import type {
  DuetConfig,
  SubtitleSegment,
  SubtitleSettings,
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

  // KARAOKE or BOLD-REEL: Bouncing active word pop + vibrant pill highlight!
  const startY = centerY - totalHeight / 2;
  ctx.textAlign = 'left';

  lines.forEach((line, lineIdx) => {
    const lw = lineWidths[lineIdx];
    let cursorX = (width - lw) / 2;
    const y = startY + lineHeight * (lineIdx + 0.5);

    line.forEach((item) => {
      const isActive = item.index === activeWordIndex;
      const isSpoken = item.index < activeWordIndex;
      const popBounce = isActive ? 1 + Math.sin(Math.min(1, wordProgress * 2.2) * Math.PI) * 0.18 : 1.0;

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
