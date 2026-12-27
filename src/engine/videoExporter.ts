import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { Muxer, ArrayBufferTarget } from 'mp4-muxer';
import type {
  ActionType,
  AspectRatio,
  BackgroundPreset,
  CameraBehaviorMode,
  CameraFxConfig,
  CameraShotType,
  ChannelBrandingConfig,
  CharacterAppearanceOverride,
  CharacterConfig,
  CustomBackgroundConfig,
  DuetConfig,
  ExportQuality,
  IntroCardConfig,
  LightingMoodId,
  MusicMood,
  PropType,
  ReactionType,
  SfxEvent,
  SubtitleSegment,
  SubtitleSettings,
  TalkingMotionIntensity,
  TimelineCue,
  ViralOverlayConfig,
  VisemeFrame,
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
import { createRestVisemes, sampleVisemeTimeline } from './lipSyncEngine';
import { mixVoiceAndMusic } from './backgroundMusic';
import { mixSfxEventsIntoAudioBuffer } from './memeSfxEngine';
import { mixSceneAmbienceIntoAudioBuffer } from './sceneAmbience';
import { detectSoftwareWebGL } from './webglDetect';
import { disposeThumbnailRenderer } from './thumbnailRenderer';
import {
  applyAutoCameraMovement,
  applyPodcastAutoCutPose,
  computeCameraShotPose,
  getDuetExtraZ,
  getScenicExtraZ,
  resolveDirectorStateAtTime,
} from './actionAnimator';
import { resolveActingCueAtTime } from './dialogueReactionEngine';
import { createSceneEnvironment3D } from './sceneEnvironment3D';
import {
  computeProCameraFxTransform,
  drawChannelBrandingOnCanvas,
  drawIntroCardOnCanvas,
  drawParticlesOnCanvas,
  drawViralOverlayOnCanvas,
  drawViralSubtitlesOnCanvas,
  getVideoColorFilterCss,
  resolveDuetActiveSpeaker,
} from './viralOverlayRenderer';

const ANIMATED_EXPORT_BG_TYPES = new Set([
  'funny',
  'romantic',
  'sad',
  'neon-stage',
  'newsroom-live',
  'diwali-lights',
  'golden-beach',
  'sakura-garden',
  'aurora-night',
  'train-seat',
  'coffee-shop',
  'restaurant-dinner',
]);

export interface VideoExportOptions {
  character: CharacterConfig;
  reaction?: ReactionType;
  action?: ActionType;
  prop?: PropType;
  talkingMotionIntensity?: TalkingMotionIntensity;
  autoDialogueReactions?: boolean;
  manualReactionOverride?: boolean;
  duet?: DuetConfig;
  partnerAppearanceOverride?: CharacterAppearanceOverride | null;
  viralOverlay?: ViralOverlayConfig;
  introCard?: IntroCardConfig;
  sfxEvents?: SfxEvent[];
  cameraShot?: CameraShotType;
  autoCameraMovement?: boolean;
  cameraBehaviorMode?: CameraBehaviorMode;
  lightingMood?: LightingMoodId;
  sceneAmbienceEnabled?: boolean;
  timelineCues?: TimelineCue[];
  cameraFx?: CameraFxConfig;
  channelBranding?: ChannelBrandingConfig;
  isPaidUser?: boolean;
  customBackground?: CustomBackgroundConfig | null;
  customGlbUrl?: string;
  background: BackgroundPreset;
  voiceBuffer: AudioBuffer;
  visemeTimeline: VisemeFrame[];
  aspectRatio: AspectRatio;
  quality: ExportQuality;
  subtitles: SubtitleSegment[];
  subtitleSettings: SubtitleSettings;
  musicMood: MusicMood;
  signal?: AbortSignal;
  onProgress?: (pct: number, stageLabel: string) => void;
}

export interface VideoExportResult {
  blob: Blob;
  mimeType: string;
  extension: 'mp4' | 'webm';
  width: number;
  height: number;
  durationSec: number;
  pipeline: 'webcodecs-mp4' | 'mediarecorder-mp4' | 'mediarecorder-webm';
}

export class VideoExportCancelledError extends Error {
  constructor() {
    super('Video generation was cancelled.');
    this.name = 'VideoExportCancelledError';
  }
}

export function isMobileOrLowMemoryDevice(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  const isMobileUa = /Android|iPhone|iPad|iPod|Mobile|Opera Mini|IEMobile/i.test(ua);
  const deviceMem = (navigator as Navigator & { deviceMemory?: number }).deviceMemory;
  const lowMem = typeof deviceMem === 'number' && deviceMem > 0 && deviceMem <= 4;
  const lowCores = typeof navigator.hardwareConcurrency === 'number' && navigator.hardwareConcurrency <= 4;
  return isMobileUa || lowMem || lowCores;
}

export function getExportDimensions(
  aspectRatio: AspectRatio,
  quality: ExportQuality
): { width: number; height: number } {
  const is1080 = quality === '1080p';
  if (aspectRatio === '9:16') {
    return is1080 ? { width: 1080, height: 1920 } : { width: 720, height: 1280 };
  }
  if (aspectRatio === '1:1') {
    return is1080 ? { width: 1080, height: 1080 } : { width: 720, height: 720 };
  }
  return is1080 ? { width: 1920, height: 1080 } : { width: 1280, height: 720 };
}

// Subtitle and Viral Overlay rendering is handled by ./viralOverlayRenderer.ts for 100% live/export parity.

function throwIfAborted(signal?: AbortSignal): void {
  if (signal?.aborted) {
    throw new VideoExportCancelledError();
  }
}

async function waitForEncoderQueue(
  encoder: VideoEncoder | AudioEncoder,
  maxQueue: number,
  getError: () => Error | null,
  signal?: AbortSignal
): Promise<void> {
  while (encoder.encodeQueueSize >= maxQueue) {
    throwIfAborted(signal);
    const err = getError();
    if (err) throw err;

    await new Promise<void>((resolve) => {
      let settled = false;
      const done = () => {
        if (settled) return;
        settled = true;
        encoder.removeEventListener('dequeue', done);
        window.clearTimeout(timer);
        resolve();
      };
      encoder.addEventListener('dequeue', done, { once: true });
      const timer = window.setTimeout(done, 18);
    });
  }
}

async function createExportScene(
  character: CharacterConfig,
  duet: DuetConfig | undefined,
  partnerAppearanceOverride: CharacterAppearanceOverride | null | undefined,
  customGlbUrl: string | undefined,
  width: number,
  height: number,
  aspectRatio: AspectRatio,
  useLowMemoryGl: boolean,
  backgroundId?: string,
  lightingMood: LightingMoodId = 'auto'
) {
  const isSoftwareGl = detectSoftwareWebGL();
  const webglCanvas = document.createElement('canvas');
  webglCanvas.width = width;
  webglCanvas.height = height;

  let contextLost = false;
  const onContextLost = (e: Event) => {
    e.preventDefault();
    contextLost = true;
  };
  webglCanvas.addEventListener('webglcontextlost', onContextLost);

  // Do NOT enable preserveDrawingBuffer — we copy synchronously right after renderer.render(),
  // saving ~40% GPU memory bandwidth and avoiding mobile OOM crashes.
  let renderer: THREE.WebGLRenderer;
  try {
    renderer = new THREE.WebGLRenderer({
      canvas: webglCanvas,
      antialias: !isSoftwareGl && !useLowMemoryGl,
      alpha: true,
      preserveDrawingBuffer: false,
      powerPreference: useLowMemoryGl ? 'default' : 'high-performance',
    });
  } catch (err) {
    webglCanvas.removeEventListener('webglcontextlost', onContextLost);
    webglCanvas.width = 0;
    webglCanvas.height = 0;
    throw new Error(
      err instanceof Error
        ? `Could not initialize 3D export canvas: ${err.message}`
        : 'Could not initialize 3D export canvas on this device.'
    );
  }

  renderer.setPixelRatio(1);
  renderer.setSize(width, height, false);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.08;
  renderer.setClearColor(0x000000, 0);

  const scene = new THREE.Scene();
  const sceneEnv = createSceneEnvironment3D(scene);

  const pmrem = new THREE.PMREMGenerator(renderer);
  const roomEnv = new RoomEnvironment();
  const envTex = pmrem.fromScene(roomEnv, 0.04).texture;
  roomEnv.dispose();
  scene.environment = envTex;
  pmrem.dispose();

  const moodParams = resolveLightingMoodParams(backgroundId, lightingMood);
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

  if (character.customRig?.cutoutImageDataUrl) {
    await preloadCutoutImage(character.customRig.cutoutImageDataUrl).catch(() => {});
  }
  if (character.customRig?.faceCropDataUrl) {
    await preloadCutoutImage(character.customRig.faceCropDataUrl).catch(() => {});
  }
  const basePartnerChar = duet?.enabled ? getCharacterById(duet.partnerCharacterId) : null;
  const partnerChar = basePartnerChar
    ? applyAppearanceOverride(basePartnerChar, partnerAppearanceOverride)
    : null;
  if (partnerChar?.customRig?.cutoutImageDataUrl) {
    await preloadCutoutImage(partnerChar.customRig.cutoutImageDataUrl).catch(() => {});
  }
  if (partnerChar?.customRig?.faceCropDataUrl) {
    await preloadCutoutImage(partnerChar.customRig.faceCropDataUrl).catch(() => {});
  }

  let rig: TalkingRigHandle;
  const effectiveGlbUrl = customGlbUrl ?? character.glbUrl;
  try {
    if (effectiveGlbUrl) {
      try {
        rig = await loadCustomGlbCharacter(effectiveGlbUrl);
      } catch (glbErr) {
        if (customGlbUrl) throw glbErr;
        console.warn('Built-in GLB export load failed, falling back to procedural rig:', glbErr);
        rig = buildTalkingCharacter(character, isSoftwareGl || useLowMemoryGl);
      }
    } else {
      rig = buildTalkingCharacter(character, isSoftwareGl || useLowMemoryGl);
    }
  } catch (err) {
    sceneEnv.dispose();
    envTex.dispose();
    renderer.dispose();
    renderer.forceContextLoss();
    webglCanvas.removeEventListener('webglcontextlost', onContextLost);
    webglCanvas.width = 0;
    webglCanvas.height = 0;
    throw err;
  }
  scene.add(rig.root);

  let partnerRig: TalkingRigHandle | null = null;
  if (duet?.enabled && partnerChar) {
    if (partnerChar.glbUrl) {
      try {
        partnerRig = await loadCustomGlbCharacter(partnerChar.glbUrl);
      } catch {
        partnerRig = buildTalkingCharacter(partnerChar, isSoftwareGl || useLowMemoryGl);
      }
    } else {
      partnerRig = buildTalkingCharacter(partnerChar, isSoftwareGl || useLowMemoryGl);
    }
    rig.root.position.set(-0.68, 0, 0);
    rig.root.rotation.y = 0.24;
    partnerRig.root.position.set(0.68, 0, 0);
    partnerRig.root.rotation.y = -0.24;
    scene.add(partnerRig.root);
  }

  const camera = new THREE.PerspectiveCamera(34, width / height, 0.1, 40);
  if (aspectRatio === '9:16') {
    camera.position.set(0, 1.44, 5.78);
  } else if (aspectRatio === '1:1') {
    camera.position.set(0, 1.44, 3.92);
  } else {
    camera.position.set(0, 1.44, 3.22);
  }
  camera.lookAt(0, 1.24, 0);
  camera.updateProjectionMatrix();

  return {
    webglCanvas,
    renderer,
    scene,
    sceneEnv,
    camera,
    rig,
    partnerRig,
    isContextLost: () => contextLost,
    dispose: () => {
      try {
        webglCanvas.removeEventListener('webglcontextlost', onContextLost);
        scene.remove(rig.root);
        rig.dispose();
        if (partnerRig) {
          scene.remove(partnerRig.root);
          partnerRig.dispose();
        }
        sceneEnv.dispose();
        envTex.dispose();
        renderer.dispose();
        renderer.forceContextLoss();
      } catch {
        // Ignore cleanup errors
      }
      webglCanvas.width = 0;
      webglCanvas.height = 0;
    },
  };
}

async function probeWebCodecsMp4Support(
  width: number,
  height: number,
  fps: number,
  sampleRate: number
): Promise<{ videoCodec: string; audioCodec: string; bitrate: number } | null> {
  if (
    typeof VideoEncoder === 'undefined' ||
    typeof AudioEncoder === 'undefined' ||
    typeof VideoFrame === 'undefined' ||
    typeof AudioData === 'undefined'
  ) {
    return null;
  }

  // Match H.264 level strictly to pixel count so 1080p never tries Level 3.1 (which crashes!)
  const isHighRes = width * height > 1280 * 720;
  const videoCodecs = isHighRes
    ? ['avc1.64002a', 'avc1.640028', 'avc1.4d002a', 'avc1.4d0028', 'avc1.42e028']
    : ['avc1.64001f', 'avc1.4d001f', 'avc1.42e01f', 'avc1.42001f', 'avc1.640028'];
  const bitrate = isHighRes ? 4_200_000 : 2_400_000;

  let matchedVideo: string | null = null;
  for (const codec of videoCodecs) {
    try {
      const support = await VideoEncoder.isConfigSupported({
        codec,
        width,
        height,
        bitrate,
        framerate: fps,
      });
      if (support.supported) {
        matchedVideo = codec;
        break;
      }
    } catch {
      // Try next H.264 profile/level
    }
  }
  if (!matchedVideo) return null;

  try {
    const audioSupport = await AudioEncoder.isConfigSupported({
      codec: 'mp4a.40.2',
      sampleRate,
      numberOfChannels: 2,
      bitrate: 128_000,
    });
    if (!audioSupport.supported) return null;
  } catch {
    return null;
  }

  return { videoCodec: matchedVideo, audioCodec: 'mp4a.40.2', bitrate };
}

/**
 * Generates a real downloadable video containing synchronized 3D character animation,
 * original user voice audio (+ optional background music), custom background, and subtitles.
 * Uses strict encoder backpressure, memory-safe WebGL lifecycle, and automatic MediaRecorder fallback
 * so export never crashes mobile or desktop browsers.
 */
export async function exportTalkingAvatarVideo(
  options: VideoExportOptions
): Promise<VideoExportResult> {
  const {
    character,
    reaction,
    action = 'stand',
    prop = 'none',
    talkingMotionIntensity = 'auto',
    autoDialogueReactions = true,
    manualReactionOverride = false,
    duet,
    partnerAppearanceOverride,
    viralOverlay,
    introCard,
    sfxEvents,
    cameraShot = 'medium',
    autoCameraMovement = true,
    cameraBehaviorMode,
    lightingMood = 'auto',
    sceneAmbienceEnabled = true,
    timelineCues,
    cameraFx,
    channelBranding,
    isPaidUser = false,
    customBackground = null,
    customGlbUrl,
    background,
    voiceBuffer,
    visemeTimeline,
    aspectRatio,
    quality,
    subtitles,
    subtitleSettings,
    musicMood,
    signal,
    onProgress,
  } = options;

  throwIfAborted(signal);

  // Release any cached thumbnail WebGL context first so GPU memory & context slots stay clear
  disposeThumbnailRenderer();

  // Preload custom channel logo if configured
  let brandLogoImg: HTMLImageElement | null = null;
  if (isPaidUser && channelBranding?.logoDataUrl) {
    brandLogoImg = await new Promise<HTMLImageElement | null>((resolve) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => resolve(null);
      img.src = channelBranding.logoDataUrl!;
    });
  }

  const isSoftwareGl = detectSoftwareWebGL();
  const isLowMemory = isMobileOrLowMemoryDevice();

  // Safely cap resolution on mobile/low-RAM/software-GL devices to eliminate GPU OOM tab crashes
  const effectiveQuality: ExportQuality = isSoftwareGl || isLowMemory ? '720p' : quality;
  let { width, height } = getExportDimensions(aspectRatio, effectiveQuality);
  // Ensure even dimensions required by H.264 encoders
  width = width - (width % 2);
  height = height - (height % 2);

  // 24fps on low-memory/software devices cuts GPU & encoder memory load by 20% while staying smooth
  const fps = isSoftwareGl || isLowMemory ? 24 : 30;
  const durationSec = Math.max(0.5, voiceBuffer.duration);

  onProgress?.(4, 'Preparing voice, music & meme SFX...');
  const voiceAndMusic = await mixVoiceAndMusic(voiceBuffer, musicMood);
  const mixedAudio = await mixSfxEventsIntoAudioBuffer(voiceAndMusic, sfxEvents);
  mixSceneAmbienceIntoAudioBuffer(mixedAudio, background.id, sceneAmbienceEnabled, 1);
  throwIfAborted(signal);

  onProgress?.(10, 'Preparing 3D studio stage...');
  const exportScene = await createExportScene(
    character,
    duet,
    partnerAppearanceOverride,
    customGlbUrl,
    width,
    height,
    aspectRatio,
    isLowMemory,
    background.id,
    lightingMood
  );

  // Snap export camera & rigs to the starting cue's pose and scene seating immediately
  const isDuet = Boolean(duet?.enabled && exportScene.partnerRig);
  const duetExtraZ = isDuet ? getDuetExtraZ(aspectRatio) : 0;
  const baseReaction: ReactionType = reaction ?? character.defaultReaction ?? character.emotion;
  const initialDirector = resolveDirectorStateAtTime(0, action, baseReaction, cameraShot, timelineCues);
  const initLeadPose = resolveSceneCharacterPlacement(background.id, isDuet, 'left', initialDirector.action);
  exportScene.rig.root.position.set(initLeadPose.x, initLeadPose.y, initLeadPose.z);
  exportScene.rig.root.rotation.y = initLeadPose.rotY;
  if (isDuet && exportScene.partnerRig && duet) {
    const initRightPose = resolveSceneCharacterPlacement(background.id, true, 'right', duet.partnerAction);
    exportScene.partnerRig.root.position.set(initRightPose.x, initRightPose.y, initRightPose.z);
    exportScene.partnerRig.root.rotation.y = initRightPose.rotY;
  }
  const initCam = computeCameraShotPose(initialDirector.cameraShot, aspectRatio, initialDirector.action, 0);
  const initScenicExtraZ = getScenicExtraZ(
    aspectRatio,
    isScenicEnvironmentBackground(background.id),
    isDuet,
    initialDirector.cameraShot
  );
  exportScene.camera.position.set(initCam.posX, initCam.posY, initCam.posZ + duetExtraZ + initScenicExtraZ);
  let camTargetY = initCam.targetY;
  exportScene.camera.lookAt(0, camTargetY, 0);

  const compositeCanvas = document.createElement('canvas');
  compositeCanvas.width = width;
  compositeCanvas.height = height;
  const ctx = compositeCanvas.getContext('2d', { alpha: false });
  if (!ctx) {
    exportScene.dispose();
    throw new Error('Could not create 2D video compositing canvas.');
  }

  let cachedStaticBgCanvas: HTMLCanvasElement | null = null;
  if (
    customBackground ||
    (background.type !== 'transparent' &&
      !ANIMATED_EXPORT_BG_TYPES.has(background.type) &&
      action !== 'walk' &&
      action !== 'run' &&
      (!timelineCues || timelineCues.length === 0))
  ) {
    cachedStaticBgCanvas = document.createElement('canvas');
    cachedStaticBgCanvas.width = width;
    cachedStaticBgCanvas.height = height;
    const bgCacheCtx = cachedStaticBgCanvas.getContext('2d', { alpha: false });
    if (bgCacheCtx) {
      drawBackgroundTo2DContext(bgCacheCtx, width, height, background, 0, customBackground, action);
    }
  }

  const renderCompositeFrame = (timeSec: number, dt: number) => {
    if (exportScene.isContextLost()) {
      throw new Error('3D graphics context was lost during export. Please retry in 720p mode.');
    }

    const frameSample = sampleVisemeTimeline(visemeTimeline, timeSec);
    const isSpeaking = timeSec < durationSec && frameSample.isSpeech;
    const director = resolveDirectorStateAtTime(timeSec, action, baseReaction, cameraShot, timelineCues);
    const activeSpeaker = resolveDuetActiveSpeaker(duet, timeSec);
    exportScene.sceneEnv.update(background.id, timeSec, background.type === 'transparent', isDuet);

    // Smooth cinematic camera shot transitions + Auto Camera / Podcast Auto-Cut during export!
    const effectiveCamMode: CameraBehaviorMode =
      cameraBehaviorMode ?? (autoCameraMovement ? 'smooth-auto' : 'static');
    const baseCam = computeCameraShotPose(director.cameraShot, aspectRatio, director.action, timeSec);
    const camOpts = {
      enabled: effectiveCamMode !== 'static',
      shot: director.cameraShot,
      aspectRatio,
      timeSec,
      isDuet,
      activeSpeaker,
      isSpeaking,
      energy: frameSample.energy,
    };
    const targetCam =
      effectiveCamMode === 'podcast-cut'
        ? applyPodcastAutoCutPose(baseCam, camOpts)
        : applyAutoCameraMovement(baseCam, camOpts);
    const legacySpeakerFocusX =
      effectiveCamMode === 'static' && isDuet && director.cameraShot === 'dynamic'
        ? activeSpeaker === 'left'
          ? aspectRatio === '9:16' ? -0.14 : -0.22
          : activeSpeaker === 'right'
            ? aspectRatio === '9:16' ? 0.14 : 0.22
            : 0
        : 0;
    const camDamp = effectiveCamMode === 'podcast-cut' ? 9.5 : 5.5;
    exportScene.camera.position.x = THREE.MathUtils.damp(
      exportScene.camera.position.x,
      targetCam.posX + legacySpeakerFocusX,
      camDamp,
      dt
    );
    const frameScenicExtraZ = getScenicExtraZ(
      aspectRatio,
      isScenicEnvironmentBackground(background.id),
      isDuet,
      director.cameraShot
    );
    exportScene.camera.position.y = THREE.MathUtils.damp(exportScene.camera.position.y, targetCam.posY, camDamp, dt);
    exportScene.camera.position.z = THREE.MathUtils.damp(
      exportScene.camera.position.z,
      targetCam.posZ + duetExtraZ + frameScenicExtraZ,
      camDamp,
      dt
    );
    camTargetY = THREE.MathUtils.damp(camTargetY, targetCam.targetY, camDamp, dt);
    exportScene.camera.lookAt(0, camTargetY, 0);

    // Align solo & duet characters cleanly to scenic chairs/sofas/benches or safe standing positions
    const leadScenePose = resolveSceneCharacterPlacement(background.id, isDuet, 'left', director.action);
    exportScene.rig.root.position.x = THREE.MathUtils.damp(exportScene.rig.root.position.x, leadScenePose.x, 14, dt);
    exportScene.rig.root.position.y = THREE.MathUtils.damp(exportScene.rig.root.position.y, leadScenePose.y, 14, dt);
    exportScene.rig.root.position.z = THREE.MathUtils.damp(exportScene.rig.root.position.z, leadScenePose.z, 14, dt);
    exportScene.rig.root.rotation.y = THREE.MathUtils.damp(exportScene.rig.root.rotation.y, leadScenePose.rotY, 14, dt);
    if (isDuet && exportScene.partnerRig && duet) {
      const rightScenePose = resolveSceneCharacterPlacement(background.id, true, 'right', duet.partnerAction);
      exportScene.partnerRig.root.position.x = THREE.MathUtils.damp(exportScene.partnerRig.root.position.x, rightScenePose.x, 14, dt);
      exportScene.partnerRig.root.position.y = THREE.MathUtils.damp(exportScene.partnerRig.root.position.y, rightScenePose.y, 14, dt);
      exportScene.partnerRig.root.position.z = THREE.MathUtils.damp(exportScene.partnerRig.root.position.z, rightScenePose.z, 14, dt);
      exportScene.partnerRig.root.rotation.y = THREE.MathUtils.damp(exportScene.partnerRig.root.rotation.y, rightScenePose.rotY, 14, dt);
    }

    const leftSpeaking = !isDuet || activeSpeaker === 'left' || activeSpeaker === 'both';
    const leadCue = resolveActingCueAtTime({
      timeSec,
      speaker: 'left',
      baseReaction: director.reaction,
      enabled: autoDialogueReactions,
      manualOverride: manualReactionOverride,
      subtitles,
      duet,
      timelineCues,
      isDuet,
      activeSpeaker,
      seed: 1,
    });
    exportScene.rig.update(
      {
        timeSec,
        isSpeaking: leftSpeaking && isSpeaking,
        energy: leftSpeaking ? frameSample.energy : frameSample.energy * 0.15,
        onsetStrength: leftSpeaking ? frameSample.onsetStrength : 0,
        visemes: leftSpeaking ? frameSample.weights : createRestVisemes(),
        reaction: leadCue.effectiveReaction,
        action: director.action,
        prop,
        talkingMotionIntensity,
        backgroundId: background.id,
        lookAtYaw: isDuet ? (leftSpeaking ? 0.08 : 0.24) : 0,
        actingCue: {
          variationIndex: leadCue.variationIndex,
          isNeutral: leadCue.isNeutral,
          isNamaste: leadCue.isNamaste,
          isQuestion: leadCue.isQuestion,
          isSentenceEnd: leadCue.isSentenceEnd,
          isStressed: leadCue.isStressed,
        },
      },
      dt
    );

    if (isDuet && exportScene.partnerRig && duet) {
      const rightSpeaking = activeSpeaker === 'right' || activeSpeaker === 'both';
      const partnerCue = resolveActingCueAtTime({
        timeSec,
        speaker: 'right',
        baseReaction: duet.partnerReaction,
        enabled: autoDialogueReactions,
        manualOverride: manualReactionOverride,
        subtitles,
        duet,
        isDuet: true,
        activeSpeaker,
        seed: 2,
      });
      exportScene.partnerRig.update(
        {
          timeSec: timeSec + 0.35,
          isSpeaking: rightSpeaking && isSpeaking,
          energy: rightSpeaking ? frameSample.energy : frameSample.energy * 0.15,
          onsetStrength: rightSpeaking ? frameSample.onsetStrength : 0,
          visemes: rightSpeaking ? frameSample.weights : createRestVisemes(),
          reaction: partnerCue.effectiveReaction,
          action: duet.partnerAction,
          prop: duet.partnerProp,
          talkingMotionIntensity,
          backgroundId: background.id,
          lookAtYaw: rightSpeaking ? -0.08 : -0.24,
          actingCue: {
            variationIndex: partnerCue.variationIndex,
            isNeutral: partnerCue.isNeutral,
            isNamaste: partnerCue.isNamaste,
            isQuestion: partnerCue.isQuestion,
            isSentenceEnd: partnerCue.isSentenceEnd,
            isStressed: partnerCue.isStressed,
          },
        },
        dt
      );
    }

    exportScene.renderer.render(exportScene.scene, exportScene.camera);

    const fxTransform = computeProCameraFxTransform(
      cameraFx,
      timeSec,
      frameSample.energy,
      frameSample.onsetStrength,
      sfxEvents
    );
    const filterCss = getVideoColorFilterCss(cameraFx?.colorFilter);
    const hasFxTransform =
      fxTransform.zoomMul !== 1 ||
      fxTransform.shakeXRatio !== 0 ||
      fxTransform.shakeYRatio !== 0 ||
      fxTransform.shakeRad !== 0;

    ctx.save();
    if (filterCss !== 'none') {
      ctx.filter = filterCss;
    }
    if (hasFxTransform) {
      ctx.translate(
        width / 2 + fxTransform.shakeXRatio * width,
        height / 2 + fxTransform.shakeYRatio * height
      );
      if (fxTransform.shakeRad !== 0) {
        ctx.rotate(fxTransform.shakeRad);
      }
      ctx.scale(fxTransform.zoomMul, fxTransform.zoomMul);
      ctx.translate(-width / 2, -height / 2);
    }

    // Paint custom uploaded image or procedural background (dark matte behind transparent preset)
    if (!customBackground && background.type === 'transparent') {
      ctx.fillStyle = '#0F172A';
      ctx.fillRect(0, 0, width, height);
    } else if (cachedStaticBgCanvas && director.action !== 'walk' && director.action !== 'run') {
      ctx.drawImage(cachedStaticBgCanvas, 0, 0);
    } else {
      drawBackgroundTo2DContext(ctx, width, height, background, timeSec, customBackground, director.action);
    }
    ctx.drawImage(exportScene.webglCanvas, 0, 0, width, height);
    ctx.restore();

    // Draw crisp Particles VFX, Broadcast Overlays, Karaoke Subtitles & Channel Branding without blur/filter distortion
    drawParticlesOnCanvas(ctx, width, height, timeSec, cameraFx?.particleEffect);
    drawViralOverlayOnCanvas(ctx, width, height, timeSec, viralOverlay);
    drawIntroCardOnCanvas(ctx, width, height, timeSec, introCard);
    const hasBottomTicker = viralOverlay?.mode === 'breaking-news';
    drawViralSubtitlesOnCanvas(
      ctx,
      width,
      height,
      timeSec,
      subtitles,
      subtitleSettings,
      hasBottomTicker
    );
    drawChannelBrandingOnCanvas(
      ctx,
      width,
      height,
      channelBranding,
      isPaidUser,
      brandLogoImg,
      hasBottomTicker
    );
  };

  try {
    // 1. Primary pipeline: Genuine MP4 via WebCodecs H.264 + AAC + mp4-muxer (with strict backpressure!)
    const codecs = await probeWebCodecsMp4Support(width, height, fps, mixedAudio.sampleRate);
    if (codecs) {
      let videoEncoder: VideoEncoder | null = null;
      let audioEncoder: AudioEncoder | null = null;
      try {
        throwIfAborted(signal);
        onProgress?.(16, `Encoding MP4 (${width}×${height})...`);

        const target = new ArrayBufferTarget();
        const muxer = new Muxer({
          target,
          video: {
            codec: 'avc',
            width,
            height,
          },
          audio: {
            codec: 'aac',
            numberOfChannels: 2,
            sampleRate: mixedAudio.sampleRate,
          },
          fastStart: 'in-memory',
        });

        let encoderError: Error | null = null;

        videoEncoder = new VideoEncoder({
          output: (chunk, meta) => muxer.addVideoChunk(chunk, meta),
          error: (e) => {
            encoderError = e instanceof Error ? e : new Error(String(e));
          },
        });
        videoEncoder.configure({
          codec: codecs.videoCodec,
          width,
          height,
          bitrate: codecs.bitrate,
          framerate: fps,
        });

        audioEncoder = new AudioEncoder({
          output: (chunk, meta) => muxer.addAudioChunk(chunk, meta),
          error: (e) => {
            encoderError = e instanceof Error ? e : new Error(String(e));
          },
        });
        audioEncoder.configure({
          codec: codecs.audioCodec,
          sampleRate: mixedAudio.sampleRate,
          numberOfChannels: 2,
          bitrate: 128_000,
        });

        // Encode original voice + music audio in paced planar Float32 chunks with backpressure
        const leftCh = mixedAudio.getChannelData(0);
        const rightCh = mixedAudio.numberOfChannels > 1 ? mixedAudio.getChannelData(1) : leftCh;
        const chunkFrames = 4096;
        let audioChunksFed = 0;

        for (let offset = 0; offset < mixedAudio.length; offset += chunkFrames) {
          throwIfAborted(signal);
          if (encoderError) throw encoderError;

          await waitForEncoderQueue(audioEncoder, 8, () => encoderError, signal);

          const count = Math.min(chunkFrames, mixedAudio.length - offset);
          const planar = new Float32Array(count * 2);
          planar.set(leftCh.subarray(offset, offset + count), 0);
          planar.set(rightCh.subarray(offset, offset + count), count);

          const audioData = new AudioData({
            format: 'f32-planar',
            sampleRate: mixedAudio.sampleRate,
            numberOfFrames: count,
            numberOfChannels: 2,
            timestamp: Math.round((offset / mixedAudio.sampleRate) * 1_000_000),
            data: planar,
          });
          try {
            audioEncoder.encode(audioData);
          } finally {
            audioData.close();
          }

          audioChunksFed++;
          if (audioChunksFed % 16 === 0) {
            await new Promise((r) => window.setTimeout(r, 0));
          }
        }

        // Flush audio early to free audio encoder memory before heavy video frame encoding
        await audioEncoder.flush();
        if (encoderError) throw encoderError;

        // Render & encode every frame deterministically with strict VideoEncoder queue cap (<= 3 frames!)
        const totalFrames = Math.max(1, Math.ceil(durationSec * fps));
        const frameDurationUs = Math.round(1_000_000 / fps);
        const maxVideoQueue = isLowMemory ? 2 : 3;

        for (let f = 0; f < totalFrames; f++) {
          throwIfAborted(signal);
          if (encoderError) throw encoderError;

          // CRITICAL: Backpressure keeps raw uncompressed GPU VideoFrames bounded so browser never OOMs!
          await waitForEncoderQueue(videoEncoder, maxVideoQueue, () => encoderError, signal);

          const timeSec = f / fps;
          renderCompositeFrame(timeSec, 1 / fps);

          const frame = new VideoFrame(compositeCanvas, {
            timestamp: f * frameDurationUs,
            duration: frameDurationUs,
          });
          try {
            videoEncoder.encode(frame, { keyFrame: f % (fps * 2) === 0 });
          } finally {
            frame.close();
          }

          // Yield frequently so mobile browsers stay responsive and GC can reclaim buffers
          if (f % 3 === 0 || f === totalFrames - 1) {
            const pct = 18 + Math.round(((f + 1) / totalFrames) * 74);
            onProgress?.(pct, `Rendering 3D frames (${f + 1}/${totalFrames})...`);
            await new Promise((r) => window.setTimeout(r, 0));
          }
        }

        throwIfAborted(signal);
        onProgress?.(94, 'Finalizing MP4 video...');
        await videoEncoder.flush();
        if (encoderError) throw encoderError;

        videoEncoder.close();
        audioEncoder.close();
        videoEncoder = null;
        audioEncoder = null;

        muxer.finalize();

        const blob = new Blob([target.buffer], { type: 'video/mp4' });
        if (blob.size < 512) {
          throw new Error('Encoded MP4 output was empty.');
        }

        onProgress?.(100, 'MP4 video ready!');
        return {
          blob,
          mimeType: 'video/mp4',
          extension: 'mp4',
          width,
          height,
          durationSec,
          pipeline: 'webcodecs-mp4',
        };
      } catch (webCodecsErr) {
        // Always clean up encoders immediately
        try {
          if (videoEncoder && videoEncoder.state !== 'closed') videoEncoder.close();
        } catch {
          // Ignore
        }
        try {
          if (audioEncoder && audioEncoder.state !== 'closed') audioEncoder.close();
        } catch {
          // Ignore
        }

        // Re-throw immediately if user cancelled or WebGL context died
        if (webCodecsErr instanceof VideoExportCancelledError || signal?.aborted) {
          throw new VideoExportCancelledError();
        }
        if (exportScene.isContextLost()) {
          throw webCodecsErr;
        }

        console.warn(
          '[videoExporter] WebCodecs MP4 failed, switching seamlessly to MediaRecorder fallback:',
          webCodecsErr
        );
        onProgress?.(16, 'Switching to compatible video recorder...');
      }
    }

    // 2. Reliable Automatic Fallback Pipeline: MediaRecorder + Canvas Capture + Real-Time Web Audio Stream
    throwIfAborted(signal);
    if (typeof MediaRecorder === 'undefined') {
      throw new Error(
        'This browser does not support in-browser video recording. Please try Chrome, Edge, or Safari.'
      );
    }

    onProgress?.(18, 'Recording synchronized video stream...');
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const audioCtx = new AudioCtx();
    let videoStream: MediaStream | null = null;
    let audioSource: AudioBufferSourceNode | null = null;

    try {
      if (audioCtx.state === 'suspended') {
        await audioCtx.resume();
      }

      const dest = audioCtx.createMediaStreamDestination();
      audioSource = audioCtx.createBufferSource();
      audioSource.buffer = mixedAudio;
      audioSource.connect(dest);

      videoStream = compositeCanvas.captureStream(fps);
      const combinedStream = new MediaStream([
        ...videoStream.getVideoTracks(),
        ...dest.stream.getAudioTracks(),
      ]);

      const preferredTypes = [
        'video/mp4;codecs=avc1.42E01E,mp4a.40.2',
        'video/mp4',
        'video/webm;codecs=vp9,opus',
        'video/webm;codecs=vp8,opus',
        'video/webm',
      ];
      let chosenMime = '';
      for (const t of preferredTypes) {
        if (MediaRecorder.isTypeSupported(t)) {
          chosenMime = t;
          break;
        }
      }

      const targetBitrate = width * height > 1280 * 720 ? 3_800_000 : 2_200_000;
      let recorder: MediaRecorder;
      try {
        recorder = chosenMime
          ? new MediaRecorder(combinedStream, {
              mimeType: chosenMime,
              videoBitsPerSecond: targetBitrate,
            })
          : new MediaRecorder(combinedStream, { videoBitsPerSecond: targetBitrate });
      } catch {
        // Fallback to browser defaults if bitrate/mime options are rejected
        recorder = new MediaRecorder(combinedStream);
      }

      const finalMime = recorder.mimeType || chosenMime || 'video/webm';
      const chunks: Blob[] = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) chunks.push(ev.data);
      };

      const donePromise = new Promise<Blob>((resolve, reject) => {
        recorder.onstop = () => {
          resolve(new Blob(chunks, { type: finalMime }));
        };
        recorder.onerror = (ev) => {
          const recErr = (ev as Event & { error?: DOMException }).error;
          reject(new Error(recErr?.message || 'Browser video recorder encountered an error.'));
        };
      });

      // Draw initial frame before starting capture
      renderCompositeFrame(0, 1 / fps);
      recorder.start(250);
      const startPerf = performance.now();
      audioSource.start(0);

      // Resilient frame driver using setTimeout so background throttling or mobile rAF pauses never stall
      const frameIntervalMs = Math.round(1000 / fps);
      await new Promise<void>((resolve, reject) => {
        let lastT = 0;
        let timerId = 0;
        let finished = false;

        const finish = (err?: unknown) => {
          if (finished) return;
          finished = true;
          window.clearTimeout(timerId);
          if (err) reject(err);
          else resolve();
        };

        const stepFrame = () => {
          if (finished) return;
          if (signal?.aborted) {
            finish(new VideoExportCancelledError());
            return;
          }

          try {
            const elapsedSec = (performance.now() - startPerf) / 1000;
            const dt = Math.min(0.08, Math.max(0.008, elapsedSec - lastT));
            lastT = elapsedSec;
            renderCompositeFrame(Math.min(elapsedSec, durationSec), dt);

            const pct = 20 + Math.min(76, Math.round((elapsedSec / durationSec) * 76));
            onProgress?.(
              pct,
              `Capturing video (${Math.min(elapsedSec, durationSec).toFixed(1)}s / ${durationSec.toFixed(1)}s)...`
            );

            if (elapsedSec < durationSec + 0.1) {
              timerId = window.setTimeout(stepFrame, frameIntervalMs);
            } else {
              finish();
            }
          } catch (err) {
            finish(err);
          }
        };

        timerId = window.setTimeout(stepFrame, frameIntervalMs);
      });

      if (recorder.state !== 'inactive') {
        recorder.stop();
      }
      try {
        audioSource.stop();
      } catch {
        // Already ended
      }

      const blob = await donePromise;
      throwIfAborted(signal);

      if (blob.size < 256) {
        throw new Error('Recorded video was empty. Please try again in 720p mode.');
      }

      const isMp4 = finalMime.toLowerCase().includes('mp4');
      onProgress?.(100, isMp4 ? 'MP4 video ready!' : 'WebM video ready!');
      return {
        blob,
        mimeType: finalMime,
        extension: isMp4 ? 'mp4' : 'webm',
        width,
        height,
        durationSec,
        pipeline: isMp4 ? 'mediarecorder-mp4' : 'mediarecorder-webm',
      };
    } finally {
      try {
        audioSource?.stop();
      } catch {
        // Ignore
      }
      videoStream?.getTracks().forEach((t) => t.stop());
      await audioCtx.close().catch(() => {});
    }
  } finally {
    exportScene.dispose();
    if (cachedStaticBgCanvas) {
      cachedStaticBgCanvas.width = 0;
      cachedStaticBgCanvas.height = 0;
    }
    compositeCanvas.width = 0;
    compositeCanvas.height = 0;
  }
}
