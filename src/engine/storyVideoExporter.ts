import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import type {
  CameraBehaviorMode,
  CustomBackgroundConfig,
  LightingMoodId,
  StoryProject,
  StoryScene,
  SubtitleSegment,
  SubtitleSettings,
  VisemeFrame,
} from '../types/talk3d';
import {
  applyAppearanceOverride,
  getBackgroundById,
  getCharacterById,
  isScenicEnvironmentBackground,
  resolveLightingMoodParams,
} from '../config/appConfig';
import { buildTalkingCharacter, type TalkingRigHandle } from './characterRig';
import { getRigHeightScale } from './universalCustomizer';
import { loadCustomGlbCharacter } from './gltfCharacterAdapter';
import { createSceneEnvironment3D } from './sceneEnvironment3D';
import { computeMountedSeatTransform, createStageObjectsManager } from './stageObjects3D';
import { drawBackgroundTo2DContext } from './stageBackground';
import {
  analyzeAudioBufferToVisemeTimeline,
  createRestVisemes,
  sampleVisemeTimeline,
} from './lipSyncEngine';
import {
  applyAutoCameraMovement,
  applyPodcastAutoCutPose,
  computeCameraShotPose,
  getDuetExtraZ,
  getScenicExtraZ,
} from './actionAnimator';
import { mixSceneAmbienceIntoAudioBuffer } from './sceneAmbience';
import { drawViralSubtitlesOnCanvas } from './viralOverlayRenderer';
import {
  getExportDimensions,
  VideoExportCancelledError,
  type VideoExportResult,
} from './videoExporter';
import { detectSoftwareWebGL } from './webglDetect';

export interface StoryRenderedLineAudio {
  lineId: string;
  speaker: 'left' | 'right';
  buffer: AudioBuffer;
  text: string;
  reaction: StoryScene['leadReaction'];
  action: StoryScene['leadAction'];
}

export interface StorySceneRenderInput {
  scene: StoryScene;
  lineAudios: StoryRenderedLineAudio[];
  customBgImage?: HTMLImageElement | null;
}

export interface ExportStoryVideoOptions {
  project: StoryProject;
  sceneInputs: StorySceneRenderInput[];
  autoCameraMovement?: boolean;
  cameraBehaviorMode?: CameraBehaviorMode;
  lightingMood?: LightingMoodId;
  sceneAmbienceEnabled?: boolean;
  signal?: AbortSignal;
  onProgress?: (pct: number, stageLabel: string) => void;
}

interface TimelineSpan {
  sceneIndex: number;
  scene: StoryScene;
  customBg: CustomBackgroundConfig | null;
  startSec: number;
  endSec: number;
  lineSpans: Array<{
    lineId: string;
    speaker: 'left' | 'right';
    startSec: number;
    endSec: number;
    text: string;
    reaction: StoryScene['leadReaction'];
    action: StoryScene['leadAction'];
  }>;
}

function pickRecorderMimeType(): { mimeType: string; extension: 'mp4' | 'webm' } {
  const candidates: Array<{ mime: string; ext: 'mp4' | 'webm' }> = [
    { mime: 'video/mp4;codecs=avc1.42E01E,mp4a.40.2', ext: 'mp4' },
    { mime: 'video/mp4', ext: 'mp4' },
    { mime: 'video/webm;codecs=vp9,opus', ext: 'webm' },
    { mime: 'video/webm;codecs=vp8,opus', ext: 'webm' },
    { mime: 'video/webm', ext: 'webm' },
  ];
  for (const c of candidates) {
    if (typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(c.mime)) {
      return { mimeType: c.mime, extension: c.ext };
    }
  }
  return { mimeType: 'video/webm', extension: 'webm' };
}

/**
 * Stitches all Story Mode scenes (audio dialogues, silent pauses, subtitle segments,
 * 3D vehicles, home objects, mounted riders & custom backgrounds) into ONE master video.
 */
export async function exportFullStoryVideo(
  options: ExportStoryVideoOptions
): Promise<VideoExportResult> {
  const { project, sceneInputs, signal, onProgress } = options;
  if (sceneInputs.length === 0) {
    throw new Error('Add at least one scene before exporting.');
  }

  const checkAbort = () => {
    if (signal?.aborted) throw new VideoExportCancelledError();
  };

  onProgress?.(5, 'Preparing story audio timeline…');
  checkAbort();

  const sampleRate = 48000;
  const spans: TimelineSpan[] = [];
  const subtitleSegments: SubtitleSegment[] = [];
  const copyJobs: Array<{ buffer: AudioBuffer; startSec: number }> = [];

  let cursorSec = 0;
  for (let si = 0; si < sceneInputs.length; si++) {
    const input = sceneInputs[si];
    const sceneStart = cursorSec;
    const lineSpans: TimelineSpan['lineSpans'] = [];

    if (input.lineAudios.length === 0) {
      // Hold silent scene for 2.6 seconds so users can still showcase vehicles/objects
      cursorSec += 2.6;
    } else {
      for (let li = 0; li < input.lineAudios.length; li++) {
        const la = input.lineAudios[li];
        const dur = Math.max(0.4, la.buffer.duration);
        const lStart = cursorSec;
        const lEnd = lStart + dur;
        lineSpans.push({
          lineId: la.lineId,
          speaker: la.speaker,
          startSec: lStart,
          endSec: lEnd,
          text: la.text,
          reaction: la.reaction,
          action: la.action,
        });
        copyJobs.push({ buffer: la.buffer, startSec: lStart });
        if (la.text.trim()) {
          subtitleSegments.push({
            id: la.lineId,
            startSec: lStart,
            endSec: lEnd,
            text: la.text.trim(),
          });
        }
        cursorSec = lEnd + (li < input.lineAudios.length - 1 ? 0.25 : 0.2);
      }
    }

    const customBg: CustomBackgroundConfig | null =
      input.scene.customBgDataUrl && input.customBgImage
        ? {
            url: input.scene.customBgDataUrl,
            name: input.scene.customBgName || 'Custom Background',
            image: input.customBgImage,
            fit: 'cover',
            blurPx: 0,
            dimOpacity: 0,
          }
        : null;

    spans.push({
      sceneIndex: si,
      scene: input.scene,
      customBg,
      startSec: sceneStart,
      endSec: cursorSec,
      lineSpans,
    });
    cursorSec += 0.15;
  }

  const totalDurationSec = Math.max(1.0, cursorSec);
  const totalSamples = Math.ceil(totalDurationSec * sampleRate);
  const offline = new OfflineAudioContext(2, totalSamples, sampleRate);

  for (const job of copyJobs) {
    const src = offline.createBufferSource();
    src.buffer = job.buffer;
    const gain = offline.createGain();
    const fade = Math.min(0.015, job.buffer.duration * 0.12);
    gain.gain.setValueAtTime(0.001, job.startSec);
    gain.gain.linearRampToValueAtTime(1, job.startSec + fade);
    gain.gain.setValueAtTime(1, Math.max(job.startSec + fade, job.startSec + job.buffer.duration - fade));
    gain.gain.linearRampToValueAtTime(0.001, job.startSec + job.buffer.duration);
    src.connect(gain);
    gain.connect(offline.destination);
    src.start(job.startSec);
  }

  const masterBuffer = await offline.startRendering();
  if (options.sceneAmbienceEnabled ?? true) {
    mixSceneAmbienceIntoAudioBuffer(
      masterBuffer,
      sceneInputs[0]?.scene.backgroundId,
      true,
      0.85
    );
  }
  checkAbort();

  onProgress?.(16, 'Analyzing lip-sync across scenes…');
  const visemeTimeline: VisemeFrame[] = analyzeAudioBufferToVisemeTimeline(
    masterBuffer,
    subtitleSegments,
    30
  );
  checkAbort();

  const { width, height } = getExportDimensions(project.aspectRatio, project.quality);
  const isSoftware = detectSoftwareWebGL();
  const fps = isSoftware ? 15 : 24;

  // Offscreen composite canvas + WebGL canvas
  const compositeCanvas = document.createElement('canvas');
  compositeCanvas.width = width;
  compositeCanvas.height = height;
  const ctx = compositeCanvas.getContext('2d')!;

  const glCanvas = document.createElement('canvas');
  glCanvas.width = width;
  glCanvas.height = height;
  const renderer = new THREE.WebGLRenderer({
    canvas: glCanvas,
    antialias: !isSoftware,
    alpha: true,
    preserveDrawingBuffer: true,
  });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.08;
  renderer.setPixelRatio(1);
  renderer.setSize(width, height, false);
  renderer.setClearColor(0x000000, 0);

  const scene3d = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  const roomEnv = new RoomEnvironment();
  const envTex = pmrem.fromScene(roomEnv, 0.04).texture;
  roomEnv.dispose();
  scene3d.environment = envTex;
  pmrem.dispose();

  const hemi = new THREE.HemisphereLight(0xdbeafe, 0x334155, 0.9);
  scene3d.add(hemi);
  const key = new THREE.DirectionalLight(0xfff4e6, 1.9);
  key.position.set(2.4, 3.6, 3.8);
  scene3d.add(key);
  const fill = new THREE.DirectionalLight(0xffe4e6, 0.55);
  fill.position.set(-2.2, 1.3, 2.8);
  scene3d.add(fill);
  const rim = new THREE.DirectionalLight(0x93c5fd, 1.2);
  rim.position.set(-2.8, 2.6, -2.5);
  scene3d.add(rim);

  const camera = new THREE.PerspectiveCamera(34, width / height, 0.1, 40);
  const sceneEnv = createSceneEnvironment3D(scene3d);
  const stageObjs = createStageObjectsManager(scene3d);

  const rigs: { lead: TalkingRigHandle | null; partner: TalkingRigHandle | null } = {
    lead: null,
    partner: null,
  };
  let mountedSceneIdx = -1;

  const disposeRigs = () => {
    if (rigs.lead) {
      scene3d.remove(rigs.lead.root);
      rigs.lead.dispose();
      rigs.lead = null;
    }
    if (rigs.partner) {
      scene3d.remove(rigs.partner.root);
      rigs.partner.dispose();
      rigs.partner = null;
    }
  };

  const mountSceneActors = async (span: TimelineSpan) => {
    disposeRigs();
    const sc = span.scene;
    const baseLead = getCharacterById(sc.leadCharacterId);
    const leadChar = applyAppearanceOverride(
      baseLead,
      sc.leadRealOutfitId && sc.leadRealOutfitId !== 'default'
        ? { realOutfitId: sc.leadRealOutfitId }
        : null
    );
    rigs.lead = leadChar.glbUrl
      ? await loadCustomGlbCharacter(leadChar.glbUrl).catch(() =>
          buildTalkingCharacter(leadChar, isSoftware)
        )
      : buildTalkingCharacter(leadChar, isSoftware);
    scene3d.add(rigs.lead.root);

    if (sc.partnerEnabled) {
      const basePartner = getCharacterById(sc.partnerCharacterId);
      const partnerChar = applyAppearanceOverride(
        basePartner,
        sc.partnerRealOutfitId && sc.partnerRealOutfitId !== 'default'
          ? { realOutfitId: sc.partnerRealOutfitId }
          : null
      );
      rigs.partner = partnerChar.glbUrl
        ? await loadCustomGlbCharacter(partnerChar.glbUrl).catch(() =>
            buildTalkingCharacter(partnerChar, isSoftware)
          )
        : buildTalkingCharacter(partnerChar, isSoftware);
      scene3d.add(rigs.partner.root);
    }

    stageObjs.sync(sc.objects, null);
    mountedSceneIdx = span.sceneIndex;
  };

  // Setup MediaRecorder with live AudioContext destination
  const audioCtx = new AudioContext({ sampleRate });
  const audioDest = audioCtx.createMediaStreamDestination();
  const videoStream = compositeCanvas.captureStream(fps);
  const combinedStream = new MediaStream([
    ...videoStream.getVideoTracks(),
    ...audioDest.stream.getAudioTracks(),
  ]);

  const { mimeType, extension } = pickRecorderMimeType();
  const recorder = new MediaRecorder(combinedStream, {
    mimeType,
    videoBitsPerSecond: project.quality === '1080p' ? 5_500_000 : 3_200_000,
  });

  const chunks: BlobPart[] = [];
  recorder.ondataavailable = (ev) => {
    if (ev.data && ev.data.size > 0) chunks.push(ev.data);
  };

  const subtitleSettings: SubtitleSettings = {
    enabled: project.subtitlesEnabled,
    language: 'hi',
    color: '#FFFFFF',
    backgroundColor: 'rgba(15,23,42,0.72)',
    fontSize: 'md',
    position: 'bottom',
    style: project.subtitleStyle,
  };

  const finishedPromise = new Promise<Blob>((resolve, reject) => {
    recorder.onstop = () => {
      resolve(new Blob(chunks, { type: mimeType }));
    };
    recorder.onerror = () => {
      reject(new Error('Failed while recording story video.'));
    };
  });

  try {
    onProgress?.(24, 'Recording full story video…');
    recorder.start(250);

    const srcNode = audioCtx.createBufferSource();
    srcNode.buffer = masterBuffer;
    srcNode.connect(audioDest);
    const startWallSec = audioCtx.currentTime;
    srcNode.start(startWallSec);

    const dt = 1 / fps;
    let t = 0;

    while (t < totalDurationSec) {
      checkAbort();
      const span =
        spans.find((s) => t >= s.startSec && t < s.endSec) ?? spans[spans.length - 1];
      if (span.sceneIndex !== mountedSceneIdx) {
        await mountSceneActors(span);
      }

      const sc = span.scene;
      const bgPreset = getBackgroundById(sc.backgroundId);
      const sample = sampleVisemeTimeline(visemeTimeline, t);
      const activeLine = span.lineSpans.find((l) => t >= l.startSec && t <= l.endSec);
      const activeSpeaker = activeLine?.speaker ?? 'left';

      const mood = resolveLightingMoodParams(bgPreset.id, options.lightingMood ?? 'auto');
      hemi.color.setHex(mood.hemiSky);
      hemi.groundColor.setHex(mood.hemiGround);
      hemi.intensity = mood.hemiInt;
      key.color.setHex(mood.keyColor);
      key.intensity = mood.keyInt;
      fill.color.setHex(mood.fillColor);
      fill.intensity = mood.fillInt;
      rim.color.setHex(mood.rimColor);
      rim.intensity = mood.rimInt;

      sceneEnv.update(bgPreset.id, t, bgPreset.type === 'transparent', sc.partnerEnabled);
      stageObjs.update(t, sc.objects);

      const camMode: CameraBehaviorMode =
        options.cameraBehaviorMode ?? ((options.autoCameraMovement ?? true) ? 'smooth-auto' : 'static');
      const baseCamPose = computeCameraShotPose(sc.cameraShot, project.aspectRatio, sc.leadAction, t);
      const camOpts = {
        enabled: camMode !== 'static',
        shot: sc.cameraShot,
        aspectRatio: project.aspectRatio,
        timeSec: t,
        isDuet: sc.partnerEnabled,
        activeSpeaker: activeLine?.speaker ?? ('none' as const),
        isSpeaking: sample.isSpeech,
        energy: sample.energy,
      };
      const camPose =
        camMode === 'podcast-cut'
          ? applyPodcastAutoCutPose(baseCamPose, camOpts)
          : applyAutoCameraMovement(baseCamPose, camOpts);
      const extraZ =
        (sc.partnerEnabled ? getDuetExtraZ(project.aspectRatio) + 0.15 : 0.35) +
        getScenicExtraZ(
          project.aspectRatio,
          isScenicEnvironmentBackground(bgPreset.id),
          sc.partnerEnabled,
          sc.cameraShot
        );
      camera.position.set(camPose.posX, camPose.posY, camPose.posZ + extraZ);
      camera.lookAt(0, camPose.targetY, 0);

      if (rigs.lead) {
        const mountedObj = sc.leadPlacement.mountedObjectId
          ? sc.objects.find((o) => o.id === sc.leadPlacement.mountedObjectId)
          : undefined;
        const leadHeightMul = getRigHeightScale(rigs.lead.root);
        if (mountedObj) {
          const seat = computeMountedSeatTransform(mountedObj, sc.leadPlacement);
          rigs.lead.root.position.set(seat.x, seat.y, seat.z);
          rigs.lead.root.rotation.y = seat.rotY;
          rigs.lead.root.scale.setScalar(seat.scale * leadHeightMul);
        } else {
          rigs.lead.root.position.set(
            sc.leadPlacement.x,
            sc.leadPlacement.y ?? 0,
            sc.leadPlacement.z
          );
          rigs.lead.root.rotation.y = sc.leadPlacement.rotY;
          rigs.lead.root.scale.setScalar(
            Math.max(0.45, Math.min(2.0, sc.leadPlacement.scale ?? 1)) * leadHeightMul
          );
        }
        const speaking = activeSpeaker === 'left' && sample.isSpeech;
        rigs.lead.update(
          {
            timeSec: t,
            isSpeaking: speaking,
            energy: speaking ? sample.energy : 0,
            onsetStrength: speaking ? sample.onsetStrength : 0,
            visemes: speaking ? sample.weights : createRestVisemes(),
            reaction: activeSpeaker === 'left' && activeLine ? activeLine.reaction : sc.leadReaction,
            action: activeSpeaker === 'left' && activeLine ? activeLine.action : sc.leadAction,
            prop: sc.leadProp,
            talkingMotionIntensity: 'auto',
            backgroundId: bgPreset.id,
            hideStool: Boolean(mountedObj),
          },
          dt
        );
      }

      if (rigs.partner && sc.partnerEnabled) {
        const mountedObj = sc.partnerPlacement.mountedObjectId
          ? sc.objects.find((o) => o.id === sc.partnerPlacement.mountedObjectId)
          : undefined;
        const partnerHeightMul = getRigHeightScale(rigs.partner.root);
        if (mountedObj) {
          const seat = computeMountedSeatTransform(mountedObj, sc.partnerPlacement);
          rigs.partner.root.position.set(seat.x, seat.y, seat.z);
          rigs.partner.root.rotation.y = seat.rotY;
          rigs.partner.root.scale.setScalar(seat.scale * partnerHeightMul);
        } else {
          rigs.partner.root.position.set(
            sc.partnerPlacement.x,
            sc.partnerPlacement.y ?? 0,
            sc.partnerPlacement.z
          );
          rigs.partner.root.rotation.y = sc.partnerPlacement.rotY;
          rigs.partner.root.scale.setScalar(
            Math.max(0.45, Math.min(2.0, sc.partnerPlacement.scale ?? 1)) * partnerHeightMul
          );
        }
        const speaking = activeSpeaker === 'right' && sample.isSpeech;
        rigs.partner.update(
          {
            timeSec: t + 0.3,
            isSpeaking: speaking,
            energy: speaking ? sample.energy : 0,
            onsetStrength: speaking ? sample.onsetStrength : 0,
            visemes: speaking ? sample.weights : createRestVisemes(),
            reaction:
              activeSpeaker === 'right' && activeLine ? activeLine.reaction : sc.partnerReaction,
            action:
              activeSpeaker === 'right' && activeLine ? activeLine.action : sc.partnerAction,
            prop: sc.partnerProp,
            talkingMotionIntensity: 'auto',
            backgroundId: bgPreset.id,
            hideStool: Boolean(mountedObj),
          },
          dt
        );
      }

      renderer.render(scene3d, camera);

      // Composite background -> 3D stage -> subtitles -> fade transition
      ctx.clearRect(0, 0, width, height);
      drawBackgroundTo2DContext(ctx, width, height, bgPreset, t, span.customBg, sc.leadAction);
      ctx.drawImage(glCanvas, 0, 0, width, height);

      if (project.subtitlesEnabled && subtitleSegments.length > 0) {
        drawViralSubtitlesOnCanvas(
          ctx,
          width,
          height,
          t,
          subtitleSegments,
          subtitleSettings,
          false
        );
      }

      // Smooth fade transition between scenes
      if (sc.transition === 'fade') {
        const localT = t - span.startSec;
        if (localT < 0.32) {
          ctx.fillStyle = `rgba(15, 23, 42, ${(1 - localT / 0.32) * 0.85})`;
          ctx.fillRect(0, 0, width, height);
        }
      }

      const pct = 24 + Math.round((t / totalDurationSec) * 70);
      onProgress?.(Math.min(94, pct), `Rendering Scene ${span.sceneIndex + 1} of ${spans.length}…`);

      // Wait in real time aligned with audio clock so MediaRecorder stays synced
      const targetWall = startWallSec + t + dt;
      const waitMs = Math.max(0, (targetWall - audioCtx.currentTime) * 1000);
      await new Promise((r) => window.setTimeout(r, waitMs));
      t += dt;
    }

    onProgress?.(96, 'Finalizing story video…');
    if (recorder.state !== 'inactive') {
      recorder.stop();
    }
    const blob = await finishedPromise;
    onProgress?.(100, 'Story video ready!');
    return {
      blob,
      mimeType,
      extension,
      width,
      height,
      durationSec: totalDurationSec,
      pipeline: extension === 'mp4' ? 'mediarecorder-mp4' : 'mediarecorder-webm',
    };
  } finally {
    try {
      if (recorder.state !== 'inactive') recorder.stop();
    } catch {
      // Ignore
    }
    disposeRigs();
    stageObjs.dispose();
    sceneEnv.dispose();
    envTex.dispose();
    renderer.dispose();
    void audioCtx.close().catch(() => {});
  }
}
