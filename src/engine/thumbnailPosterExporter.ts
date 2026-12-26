import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import type {
  ActionType,
  AspectRatio,
  BackgroundPreset,
  CameraFxConfig,
  CameraShotType,
  ChannelBrandingConfig,
  CharacterAppearanceOverride,
  CharacterConfig,
  CustomBackgroundConfig,
  DuetConfig,
  LightingMoodId,
  PropType,
  ReactionType,
  ThumbnailOverlayConfig,
  ViralOverlayConfig,
} from '../types/talk3d';
import {
  applyAppearanceOverride,
  getCharacterById,
  isScenicEnvironmentBackground,
  resolveLightingMoodParams,
  resolveSceneCharacterPlacement,
} from '../config/appConfig';
import { buildTalkingCharacter, type TalkingRigHandle } from './characterRig';
import { loadCustomGlbCharacter } from './gltfCharacterAdapter';
import { preloadCutoutImage } from './imageTo3dAnalyzer';
import { drawBackgroundTo2DContext } from './stageBackground';
import { createRestVisemes } from './lipSyncEngine';
import { detectSoftwareWebGL } from './webglDetect';
import { disposeThumbnailRenderer } from './thumbnailRenderer';
import { computeCameraShotPose, getDuetExtraZ, getScenicExtraZ } from './actionAnimator';
import { createSceneEnvironment3D, type SceneEnvironment3DHandle } from './sceneEnvironment3D';
import {
  drawChannelBrandingOnCanvas,
  drawParticlesOnCanvas,
  drawViralOverlayOnCanvas,
  getVideoColorFilterCss,
} from './viralOverlayRenderer';

export interface ThumbnailPosterOptions {
  character: CharacterConfig;
  reaction?: ReactionType;
  action?: ActionType;
  prop?: PropType;
  duet?: DuetConfig;
  partnerAppearanceOverride?: CharacterAppearanceOverride | null;
  cameraShot?: CameraShotType;
  cameraFx?: CameraFxConfig;
  viralOverlay?: ViralOverlayConfig;
  channelBranding?: ChannelBrandingConfig;
  isPaidUser?: boolean;
  background: BackgroundPreset;
  customBackground?: CustomBackgroundConfig | null;
  customGlbUrl?: string;
  lightingMood?: LightingMoodId;
  poster: ThumbnailOverlayConfig;
}

function getPosterDimensions(aspect: AspectRatio): { width: number; height: number } {
  if (aspect === '16:9') return { width: 1280, height: 720 };
  if (aspect === '1:1') return { width: 1080, height: 1080 };
  return { width: 1080, height: 1920 };
}

function drawRoundedBox(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.lineTo(x + w - rad, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
  ctx.lineTo(x + w, y + h - rad);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
  ctx.lineTo(x + rad, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
  ctx.lineTo(x, y + rad);
  ctx.quadraticCurveTo(x, y, x + rad, y);
  ctx.closePath();
}

export async function exportHdThumbnailPoster(
  options: ThumbnailPosterOptions
): Promise<{ blob: Blob; filename: string; width: number; height: number }> {
  const {
    character,
    reaction,
    action = 'stand',
    prop = 'none',
    duet,
    partnerAppearanceOverride,
    cameraShot = 'medium',
    cameraFx,
    viralOverlay,
    channelBranding,
    isPaidUser = false,
    background,
    customBackground = null,
    customGlbUrl,
    lightingMood = 'auto',
    poster,
  } = options;

  disposeThumbnailRenderer();

  const { width, height } = getPosterDimensions(poster.aspectRatio);
  const unit = Math.min(width, height);
  const isSoftwareGl = detectSoftwareWebGL();

  let brandLogoImg: HTMLImageElement | null = null;
  if (isPaidUser && channelBranding?.logoDataUrl) {
    brandLogoImg = await new Promise<HTMLImageElement | null>((resolve) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => resolve(null);
      img.src = channelBranding.logoDataUrl!;
    });
  }

  const webglCanvas = document.createElement('canvas');
  webglCanvas.width = width;
  webglCanvas.height = height;

  const renderer = new THREE.WebGLRenderer({
    canvas: webglCanvas,
    antialias: !isSoftwareGl,
    alpha: true,
    preserveDrawingBuffer: true,
    powerPreference: 'high-performance',
  });
  renderer.setPixelRatio(1);
  renderer.setSize(width, height, false);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.1;
  renderer.setClearColor(0x000000, 0);

  const scene = new THREE.Scene();
  const sceneEnv: SceneEnvironment3DHandle = createSceneEnvironment3D(scene);
  const pmrem = new THREE.PMREMGenerator(renderer);
  const roomEnv = new RoomEnvironment();
  const envTex = pmrem.fromScene(roomEnv, 0.04).texture;
  roomEnv.dispose();
  scene.environment = envTex;
  pmrem.dispose();

  const moodParams = resolveLightingMoodParams(background.id, lightingMood);
  const hemi = new THREE.HemisphereLight(moodParams.hemiSky, moodParams.hemiGround, moodParams.hemiInt);
  scene.add(hemi);
  const keyLight = new THREE.DirectionalLight(moodParams.keyColor, moodParams.keyInt);
  keyLight.position.set(2.4, 3.6, 3.8);
  scene.add(keyLight);
  const fillLight = new THREE.DirectionalLight(moodParams.fillColor, moodParams.fillInt);
  fillLight.position.set(-2.2, 1.3, 2.8);
  scene.add(fillLight);
  const rimLight = new THREE.DirectionalLight(moodParams.rimColor, moodParams.rimInt);
  rimLight.position.set(-2.8, 2.6, -2.5);
  scene.add(rimLight);

  let rig: TalkingRigHandle | null = null;
  let partnerRig: TalkingRigHandle | null = null;

  try {
    if (character.customRig?.cutoutImageDataUrl) {
      await preloadCutoutImage(character.customRig.cutoutImageDataUrl).catch(() => {});
    }
    if (character.customRig?.faceCropDataUrl) {
      await preloadCutoutImage(character.customRig.faceCropDataUrl).catch(() => {});
    }
    const basePartner = duet?.enabled ? getCharacterById(duet.partnerCharacterId) : null;
    const partnerChar = basePartner
      ? applyAppearanceOverride(basePartner, partnerAppearanceOverride)
      : null;
    if (partnerChar?.customRig?.cutoutImageDataUrl) {
      await preloadCutoutImage(partnerChar.customRig.cutoutImageDataUrl).catch(() => {});
    }
    if (partnerChar?.customRig?.faceCropDataUrl) {
      await preloadCutoutImage(partnerChar.customRig.faceCropDataUrl).catch(() => {});
    }

    const effectiveGlbUrl = customGlbUrl ?? character.glbUrl;
    if (effectiveGlbUrl) {
      try {
        rig = await loadCustomGlbCharacter(effectiveGlbUrl);
      } catch (glbErr) {
        if (customGlbUrl) throw glbErr;
        rig = buildTalkingCharacter(character, isSoftwareGl);
      }
    } else {
      rig = buildTalkingCharacter(character, isSoftwareGl);
    }
    scene.add(rig.root);

    const isDuet = Boolean(duet?.enabled && partnerChar);
    if (isDuet && partnerChar) {
      if (partnerChar.glbUrl) {
        try {
          partnerRig = await loadCustomGlbCharacter(partnerChar.glbUrl);
        } catch {
          partnerRig = buildTalkingCharacter(partnerChar, isSoftwareGl);
        }
      } else {
        partnerRig = buildTalkingCharacter(partnerChar, isSoftwareGl);
      }
      const leftPose = resolveSceneCharacterPlacement(background.id, true, 'left', action);
      rig.root.position.set(leftPose.x, leftPose.y, leftPose.z);
      rig.root.rotation.y = leftPose.rotY;
      const rightPose = resolveSceneCharacterPlacement(background.id, true, 'right', duet?.partnerAction);
      partnerRig.root.position.set(rightPose.x, rightPose.y, rightPose.z);
      partnerRig.root.rotation.y = rightPose.rotY;
      scene.add(partnerRig.root);
    } else {
      const soloPose = resolveSceneCharacterPlacement(background.id, false, 'left', action);
      rig.root.position.set(soloPose.x, soloPose.y, soloPose.z);
      rig.root.rotation.y = soloPose.rotY;
    }

    const baseReaction = reaction ?? character.defaultReaction ?? character.emotion;
    const sampleVisemes = {
      ...createRestVisemes(),
      rest: 0.45,
      AA: 0.55,
    };

    const poseTime = 1.45;
    sceneEnv.update(background.id, poseTime, background.type === 'transparent', isDuet);
    rig.update(
      {
        timeSec: poseTime,
        isSpeaking: true,
        energy: 0.6,
        onsetStrength: 0.4,
        visemes: sampleVisemes,
        reaction: baseReaction,
        action,
        prop,
        backgroundId: background.id,
        lookAtYaw: isDuet ? 0.12 : 0,
      },
      0.016
    );

    if (isDuet && partnerRig && duet) {
      partnerRig.update(
        {
          timeSec: poseTime + 0.35,
          isSpeaking: false,
          energy: 0.2,
          onsetStrength: 0,
          visemes: createRestVisemes(),
          reaction: duet.partnerReaction,
          action: duet.partnerAction,
          prop: duet.partnerProp,
          backgroundId: background.id,
          lookAtYaw: -0.14,
        },
        0.016
      );
    }

    const camera = new THREE.PerspectiveCamera(34, width / height, 0.1, 40);
    const camPose = computeCameraShotPose(cameraShot, poster.aspectRatio, action, poseTime);
    const duetExtraZ = isDuet ? getDuetExtraZ(poster.aspectRatio) : 0;
    const scenicExtraZ = getScenicExtraZ(
      poster.aspectRatio,
      isScenicEnvironmentBackground(background.id),
      isDuet,
      cameraShot
    );
    camera.position.set(camPose.posX, camPose.posY, camPose.posZ + duetExtraZ + scenicExtraZ);
    camera.lookAt(0, camPose.targetY, 0);
    camera.updateProjectionMatrix();

    renderer.render(scene, camera);

    const outCanvas = document.createElement('canvas');
    outCanvas.width = width;
    outCanvas.height = height;
    const ctx = outCanvas.getContext('2d', { alpha: false });
    if (!ctx) throw new Error('Could not create thumbnail canvas.');

    const filterCss = getVideoColorFilterCss(cameraFx?.colorFilter);
    ctx.save();
    if (filterCss !== 'none') ctx.filter = filterCss;
    if (!customBackground && background.type === 'transparent') {
      ctx.fillStyle = '#0F172A';
      ctx.fillRect(0, 0, width, height);
    } else {
      drawBackgroundTo2DContext(ctx, width, height, background, poseTime, customBackground, action);
    }
    ctx.drawImage(webglCanvas, 0, 0, width, height);
    ctx.restore();

    drawParticlesOnCanvas(ctx, width, height, poseTime, cameraFx?.particleEffect);
    drawViralOverlayOnCanvas(ctx, width, height, poseTime, viralOverlay);

    // Optional Poster Headline + Top Badge Overlay
    const headline = poster.headline.trim();
    const badge = poster.badgeText.trim();
    const hasBottomTicker = viralOverlay?.mode === 'breaking-news';

    if (headline || badge || poster.showCharacterName) {
      ctx.save();
      // Bottom vignette gradient so headline pops clearly
      if (headline && !hasBottomTicker) {
        const grad = ctx.createLinearGradient(0, height * 0.56, 0, height);
        grad.addColorStop(0, 'rgba(2, 6, 23, 0)');
        grad.addColorStop(1, 'rgba(2, 6, 23, 0.84)');
        ctx.fillStyle = grad;
        ctx.fillRect(0, height * 0.56, width, height * 0.44);
      }

      // Top-left Badge Pill
      if (badge) {
        const badgeSize = Math.round(unit * 0.036);
        ctx.font = `900 ${badgeSize}px "Plus Jakarta Sans", "Noto Sans Devanagari", system-ui, sans-serif`;
        const bw = ctx.measureText(badge).width + badgeSize * 1.4;
        const bh = badgeSize * 1.85;
        const bx = Math.round(width * 0.045);
        const by = Math.round(height * 0.045);
        ctx.fillStyle = '#FF4D3D';
        drawRoundedBox(ctx, bx, by, bw, bh, bh * 0.35);
        ctx.fill();
        ctx.fillStyle = '#FFFFFF';
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.fillText(badge, bx + badgeSize * 0.7, by + bh * 0.52);
      }

      if (poster.showCharacterName) {
        const tagText =
          duet?.enabled && partnerChar
            ? `${character.name} × ${partnerChar.name}`
            : character.name;
        const tagSize = Math.round(unit * 0.03);
        ctx.font = `800 ${tagSize}px "Plus Jakarta Sans", system-ui, sans-serif`;
        const tw = ctx.measureText(tagText).width + tagSize * 1.2;
        const th = tagSize * 1.75;
        const tx = Math.round(width * 0.045);
        const ty = Math.round(height * (badge ? 0.125 : 0.045));
        ctx.fillStyle = 'rgba(15, 23, 42, 0.78)';
        drawRoundedBox(ctx, tx, ty, tw, th, th * 0.4);
        ctx.fill();
        ctx.fillStyle = '#FEF08A';
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.fillText(tagText, tx + tagSize * 0.6, ty + th * 0.52);
      }

      if (headline) {
        const headSize = Math.round(unit * (poster.aspectRatio === '16:9' ? 0.088 : 0.074));
        ctx.font = `900 ${headSize}px "Plus Jakarta Sans", "Noto Sans Devanagari", system-ui, sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';

        const words = headline.split(/\s+/);
        const lines: string[] = [];
        let curr = '';
        const maxW = width * 0.86;
        for (const w of words) {
          const test = curr ? `${curr} ${w}` : w;
          if (ctx.measureText(test).width > maxW && curr) {
            lines.push(curr);
            curr = w;
          } else {
            curr = test;
          }
        }
        if (curr) lines.push(curr);
        const displayLines = lines.slice(0, 3);
        const lineH = headSize * 1.18;
        const baseBottom = hasBottomTicker ? height * 0.78 : height * 0.88;
        const startY = baseBottom - ((displayLines.length - 1) * lineH) / 2;

        ctx.lineJoin = 'round';
        ctx.lineWidth = Math.max(6, Math.round(headSize * 0.18));
        ctx.strokeStyle = 'rgba(2, 6, 23, 0.94)';
        ctx.shadowColor = 'rgba(0, 0, 0, 0.65)';
        ctx.shadowBlur = 14;
        ctx.shadowOffsetY = 4;

        displayLines.forEach((line, i) => {
          const y = startY + i * lineH;
          ctx.strokeText(line, width / 2, y, maxW);
          ctx.fillStyle = i === 0 ? '#FACC15' : '#FFFFFF';
          ctx.fillText(line, width / 2, y, maxW);
        });
      }
      ctx.restore();
    }

    drawChannelBrandingOnCanvas(
      ctx,
      width,
      height,
      channelBranding,
      isPaidUser,
      brandLogoImg,
      hasBottomTicker
    );

    const blob = await new Promise<Blob>((resolve, reject) => {
      outCanvas.toBlob((b) => {
        if (b) resolve(b);
        else reject(new Error('Could not encode thumbnail PNG.'));
      }, 'image/png');
    });

    outCanvas.width = 0;
    outCanvas.height = 0;

    const slug = (character.name || 'talk3d')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '');
    const filename = `talk3d-poster-${slug}-${width}x${height}.png`;
    return { blob, filename, width, height };
  } finally {
    try {
      if (rig) {
        scene.remove(rig.root);
        rig.dispose();
      }
      if (partnerRig) {
        scene.remove(partnerRig.root);
        partnerRig.dispose();
      }
      sceneEnv.dispose();
      envTex.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
    } catch {
      // Ignore WebGL cleanup error
    }
    webglCanvas.width = 0;
    webglCanvas.height = 0;
  }
}
