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
import { resolveActingCueAtTime } from './dialogueReactionEngine';
import {
  getStorySceneDurationSec,
  resolveDialogueSpeakerId,
  resolveStorySceneFrame,
} from './storyKeyframeEngine';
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
  speakerId?: string;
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
    speakerId: string;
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
      // Hold silent scene for configured keyframe/scene duration (at least 2.6s)
      const silentDur =
        (input.scene.keyframes?.length ?? 0) > 0 || input.scene.sceneDurationSec
          ? getStorySceneDurationSec(input.scene)
          : 2.6;
      cursorSec += silentDur;
    } else {
      for (let li = 0; li < input.lineAudios.length; li++) {
        const la = input.lineAudios[li];
        const dur = Math.max(0.4, la.buffer.duration);
        const lStart = cursorSec;
        const lEnd = lStart + dur;
        lineSpans.push({
          lineId: la.lineId,
          speaker: la.speaker,
          speakerId: resolveDialogueSpeakerId(la),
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
      // If keyframes extend beyond dialogue audio, extend scene hold smoothly
      const maxKfEnd = (input.scene.keyframes ?? []).reduce((m, k) => Math.max(m, k.timeSec + 0.3), 0);
      if (maxKfEnd > cursorSec - sceneStart) {
        cursorSec = sceneStart + maxKfEnd;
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

  const rigs: {
    lead: TalkingRigHandle | null;
    partner: TalkingRigHandle | null;
    extras: Map<string, TalkingRigHandle>;
  } = {
    lead: null,
    partner: null,
    extras: new Map(),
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
    rigs.extras.forEach((rig) => {
      scene3d.remove(rig.root);
      rig.dispose();
    });
    rigs.extras.clear();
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

    for (const extra of sc.extraActors ?? []) {
      const baseExtra = getCharacterById(extra.characterId);
      const extraChar = applyAppearanceOverride(
        baseExtra,
        extra.realOutfitId && extra.realOutfitId !== 'default'
          ? { realOutfitId: extra.realOutfitId }
          : null
      );
      const extraRig = extraChar.glbUrl
        ? await loadCustomGlbCharacter(extraChar.glbUrl).catch(() =>
            buildTalkingCharacter(extraChar, isSoftware)
          )
        : buildTalkingCharacter(extraChar, isSoftware);
      rigs.extras.set(extra.id, extraRig);
      scene3d.add(extraRig.root);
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
      const localSceneT = Math.max(0, t - span.startSec);
      const storyFrame = (sc.keyframes?.length ?? 0) > 0
        ? resolveStorySceneFrame(sc, localSceneT)
        : null;
      const frameObjs = storyFrame ? storyFrame.objects : sc.objects;
      const frameShot = storyFrame ? storyFrame.cameraShot : sc.cameraShot;
      const bgPreset = getBackgroundById(sc.backgroundId);
      const sample = sampleVisemeTimeline(visemeTimeline, t);
      const activeLine = span.lineSpans.find((l) => t >= l.startSec && t <= l.endSec);
      const activeSpeakerId = activeLine?.speakerId ?? 'lead';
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
      stageObjs.sync(frameObjs, null);
      stageObjs.update(t, frameObjs);

      const camMode: CameraBehaviorMode =
        options.cameraBehaviorMode ?? ((options.autoCameraMovement ?? true) ? 'smooth-auto' : 'static');
      const leadActionForCam = storyFrame?.actors.lead?.action ?? sc.leadAction;
      const baseCamPose = computeCameraShotPose(frameShot, project.aspectRatio, leadActionForCam, t);
      const camOpts = {
        enabled: camMode !== 'static',
        shot: frameShot,
        aspectRatio: project.aspectRatio,
        timeSec: t,
        isDuet: sc.partnerEnabled || (sc.extraActors?.length ?? 0) > 0,
        activeSpeaker: activeLine?.speaker ?? ('none' as const),
        isSpeaking: sample.isSpeech,
        energy: sample.energy,
      };
      const camPose =
        camMode === 'podcast-cut'
          ? applyPodcastAutoCutPose(baseCamPose, camOpts)
          : applyAutoCameraMovement(baseCamPose, camOpts);
      const extraZ =
        (sc.partnerEnabled || (sc.extraActors?.length ?? 0) > 0 ? getDuetExtraZ(project.aspectRatio) + 0.25 : 0.35) +
        getScenicExtraZ(
          project.aspectRatio,
          isScenicEnvironmentBackground(bgPreset.id),
          sc.partnerEnabled,
          frameShot
        );
      camera.position.set(camPose.posX, camPose.posY, camPose.posZ + extraZ);
      camera.lookAt(0, camPose.targetY, 0);

      if (rigs.lead) {
        const mountedObj = sc.leadPlacement.mountedObjectId
          ? frameObjs.find((o) => o.id === sc.leadPlacement.mountedObjectId)
          : undefined;
        const leadHeightMul = getRigHeightScale(rigs.lead.root);
        const kfLead = storyFrame?.actors.lead;
        if (mountedObj) {
          const seat = computeMountedSeatTransform(mountedObj, sc.leadPlacement);
          rigs.lead.root.position.set(seat.x, seat.y, seat.z);
          rigs.lead.root.rotation.y = seat.rotY;
          rigs.lead.root.scale.setScalar(seat.scale * leadHeightMul);
        } else if (kfLead?.hasKeyframes) {
          rigs.lead.root.position.set(kfLead.x, kfLead.y, kfLead.z);
          rigs.lead.root.rotation.y = kfLead.rotY;
          rigs.lead.root.scale.setScalar(kfLead.scale * leadHeightMul);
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
        const speaking = activeSpeakerId === 'lead' && sample.isSpeech;
        const leadBaseReaction =
          activeSpeakerId === 'lead' && activeLine
            ? activeLine.reaction
            : (kfLead?.reaction ?? sc.leadReaction);
        const leadCue = activeSpeakerId === 'lead' && activeLine
          ? resolveActingCueAtTime({
              timeSec: t,
              speaker: 'left',
              baseReaction: leadBaseReaction,
              enabled: true,
              manualOverride: false,
              subtitles: subtitleSegments,
              activeSpeaker: 'left',
              seed: 1,
            })
          : null;
        rigs.lead.update(
          {
            timeSec: t,
            isSpeaking: speaking,
            energy: speaking ? sample.energy : 0,
            onsetStrength: speaking ? sample.onsetStrength : 0,
            visemes: speaking ? sample.weights : createRestVisemes(),
            reaction: leadCue ? leadCue.effectiveReaction : leadBaseReaction,
            action: activeSpeakerId === 'lead' && activeLine ? activeLine.action : (kfLead?.action ?? sc.leadAction),
            prop: sc.leadProp,
            talkingMotionIntensity: 'auto',
            backgroundId: bgPreset.id,
            hideStool: Boolean(mountedObj),
            actingCue: leadCue
              ? {
                  variationIndex: leadCue.variationIndex,
                  isNeutral: leadCue.isNeutral,
                  isNamaste: leadCue.isNamaste,
                  isQuestion: leadCue.isQuestion,
                  isSentenceEnd: leadCue.isSentenceEnd,
                  isStressed: leadCue.isStressed,
                }
              : undefined,
          },
          dt
        );
      }

      if (rigs.partner && sc.partnerEnabled) {
        const mountedObj = sc.partnerPlacement.mountedObjectId
          ? frameObjs.find((o) => o.id === sc.partnerPlacement.mountedObjectId)
          : undefined;
        const partnerHeightMul = getRigHeightScale(rigs.partner.root);
        const kfP = storyFrame?.actors.partner;
        if (mountedObj) {
          const seat = computeMountedSeatTransform(mountedObj, sc.partnerPlacement);
          rigs.partner.root.position.set(seat.x, seat.y, seat.z);
          rigs.partner.root.rotation.y = seat.rotY;
          rigs.partner.root.scale.setScalar(seat.scale * partnerHeightMul);
        } else if (kfP?.hasKeyframes) {
          rigs.partner.root.position.set(kfP.x, kfP.y, kfP.z);
          rigs.partner.root.rotation.y = kfP.rotY;
          rigs.partner.root.scale.setScalar(kfP.scale * partnerHeightMul);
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
        const speaking = (activeSpeakerId === 'partner' || (activeSpeaker === 'right' && !activeLine?.speakerId)) && sample.isSpeech;
        const partnerBaseReaction =
          speaking && activeLine ? activeLine.reaction : (kfP?.reaction ?? sc.partnerReaction);
        const partnerCue = speaking && activeLine
          ? resolveActingCueAtTime({
              timeSec: t,
              speaker: 'right',
              baseReaction: partnerBaseReaction,
              enabled: true,
              manualOverride: false,
              subtitles: subtitleSegments,
              activeSpeaker: 'right',
              seed: 2,
            })
          : null;
        rigs.partner.update(
          {
            timeSec: t + 0.3,
            isSpeaking: speaking,
            energy: speaking ? sample.energy : 0,
            onsetStrength: speaking ? sample.onsetStrength : 0,
            visemes: speaking ? sample.weights : createRestVisemes(),
            reaction: partnerCue ? partnerCue.effectiveReaction : partnerBaseReaction,
            action:
              speaking && activeLine ? activeLine.action : (kfP?.action ?? sc.partnerAction),
            prop: sc.partnerProp,
            talkingMotionIntensity: 'auto',
            backgroundId: bgPreset.id,
            hideStool: Boolean(mountedObj),
            actingCue: partnerCue
              ? {
                  variationIndex: partnerCue.variationIndex,
                  isNeutral: partnerCue.isNeutral,
                  isNamaste: partnerCue.isNamaste,
                  isQuestion: partnerCue.isQuestion,
                  isSentenceEnd: partnerCue.isSentenceEnd,
                  isStressed: partnerCue.isStressed,
                }
              : undefined,
          },
          dt
        );
      }

      // Render Extra Story Mode Actors (3rd, 4th, 5th, 6th characters)
      (sc.extraActors ?? []).forEach((extra, idx) => {
        const extraRig = rigs.extras.get(extra.id);
        if (!extraRig) return;
        const mountedObj = extra.placement.mountedObjectId
          ? frameObjs.find((o) => o.id === extra.placement.mountedObjectId)
          : undefined;
        const hMul = getRigHeightScale(extraRig.root);
        const kfExtra = storyFrame?.actors[extra.id];
        if (mountedObj) {
          const seat = computeMountedSeatTransform(mountedObj, extra.placement);
          extraRig.root.position.set(seat.x, seat.y, seat.z);
          extraRig.root.rotation.y = seat.rotY;
          extraRig.root.scale.setScalar(seat.scale * hMul);
        } else if (kfExtra?.hasKeyframes) {
          extraRig.root.position.set(kfExtra.x, kfExtra.y, kfExtra.z);
          extraRig.root.rotation.y = kfExtra.rotY;
          extraRig.root.scale.setScalar(kfExtra.scale * hMul);
        } else {
          extraRig.root.position.set(extra.placement.x, extra.placement.y ?? 0, extra.placement.z);
          extraRig.root.rotation.y = extra.placement.rotY;
          extraRig.root.scale.setScalar(
            Math.max(0.45, Math.min(2.0, extra.placement.scale ?? 1)) * hMul
          );
        }
        const speaking = activeSpeakerId === extra.id && sample.isSpeech;
        const extraBaseReaction =
          speaking && activeLine ? activeLine.reaction : (kfExtra?.reaction ?? extra.reaction);
        const extraCue = speaking && activeLine
          ? resolveActingCueAtTime({
              timeSec: t,
              speaker: 'right',
              baseReaction: extraBaseReaction,
              enabled: true,
              manualOverride: false,
              subtitles: subtitleSegments,
              activeSpeaker: 'right',
              seed: idx + 3,
            })
          : null;
        extraRig.update(
          {
            timeSec: t + (idx + 2) * 0.25,
            isSpeaking: speaking,
            energy: speaking ? sample.energy : 0,
            onsetStrength: speaking ? sample.onsetStrength : 0,
            visemes: speaking ? sample.weights : createRestVisemes(),
            reaction: extraCue ? extraCue.effectiveReaction : extraBaseReaction,
            action: speaking && activeLine ? activeLine.action : (kfExtra?.action ?? extra.action),
            prop: extra.prop,
            talkingMotionIntensity: 'auto',
            backgroundId: bgPreset.id,
            hideStool: Boolean(mountedObj),
            actingCue: extraCue
              ? {
                  variationIndex: extraCue.variationIndex,
                  isNeutral: extraCue.isNeutral,
                  isNamaste: extraCue.isNamaste,
                  isQuestion: extraCue.isQuestion,
                  isSentenceEnd: extraCue.isSentenceEnd,
                  isStressed: extraCue.isStressed,
                }
              : undefined,
          },
          dt
        );
      });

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
