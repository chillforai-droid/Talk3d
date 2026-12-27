import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { RotateCcw, AlertTriangle } from 'lucide-react';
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
  CharacterStagePlacement,
  CustomBackgroundConfig,
  DuetConfig,
  IntroCardConfig,
  LightingMoodId,
  PropType,
  ReactionType,
  RenderQualityMode,
  SfxEvent,
  StageObjectPlacement,
  StoryExtraActor,
  StoryScene,
  SubtitleSegment,
  SubtitleSettings,
  TalkingMotionIntensity,
  TimelineCue,
  ViralOverlayConfig,
  VisemeFrame,
} from '../types/talk3d';
import {
  applyAppearanceOverride,
  getCharacterAppearanceKey,
  getCharacterById,
} from '../config/appConfig';
import { buildTalkingCharacter, type TalkingRigHandle } from '../engine/characterRig';
import { getRigHeightScale } from '../engine/universalCustomizer';
import { loadCustomGlbCharacter } from '../engine/gltfCharacterAdapter';
import { preloadCutoutImage } from '../engine/imageTo3dAnalyzer';
import { drawBackgroundTo2DContext } from '../engine/stageBackground';
import { createRestVisemes, sampleVisemeTimeline } from '../engine/lipSyncEngine';
import {
  createResilientWebGLRenderer,
  detectSoftwareWebGL,
  isWebGlAvailable,
  scheduleAfterDraw,
} from '../engine/webglDetect';
import { disposeThumbnailRenderer } from '../engine/thumbnailRenderer';
import {
  applyAutoCameraMovement,
  applyPodcastAutoCutPose,
  computeCameraShotPose,
  getDuetExtraZ,
  getScenicExtraZ,
  resolveDirectorStateAtTime,
} from '../engine/actionAnimator';
import { resolveActingCueAtTime } from '../engine/dialogueReactionEngine';
import { resolveStorySceneFrame } from '../engine/storyKeyframeEngine';
import {
  isScenicEnvironmentBackground,
  resolveLightingMoodParams,
  resolveSceneCharacterPlacement,
} from '../config/appConfig';
import { createSceneEnvironment3D } from '../engine/sceneEnvironment3D';
import {
  computeMountedSeatTransform,
  createStageObjectsManager,
  type StageObjectsManager,
} from '../engine/stageObjects3D';
import {
  computeProCameraFxTransform,
  drawChannelBrandingOnCanvas,
  drawIntroCardOnCanvas,
  drawParticlesOnCanvas,
  drawViralOverlayOnCanvas,
  drawViralSubtitlesOnCanvas,
  getVideoColorFilterCss,
  resolveDuetActiveSpeaker,
} from '../engine/viralOverlayRenderer';

const ANIMATED_BG_TYPES = new Set([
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

export interface TalkingStage3DProps {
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
  cameraShot?: CameraShotType;
  autoCameraMovement?: boolean;
  cameraBehaviorMode?: CameraBehaviorMode;
  lightingMood?: LightingMoodId;
  fitFrame?: boolean;
  timelineCues?: TimelineCue[];
  cameraFx?: CameraFxConfig;
  channelBranding?: ChannelBrandingConfig;
  isPaidUser?: boolean;
  sfxEvents?: SfxEvent[];
  customBackground?: CustomBackgroundConfig | null;
  customGlbUrl?: string;
  background: BackgroundPreset;
  aspectRatio?: AspectRatio;
  qualityMode?: RenderQualityMode;
  isPlaying: boolean;
  isRecording?: boolean;
  recordingSpeaker?: 'left' | 'right';
  liveMicLevel?: number;
  getPlaybackTimeSec?: () => number;
  visemeTimeline?: VisemeFrame[];
  subtitles?: SubtitleSegment[];
  subtitleSettings?: SubtitleSettings;
  compact?: boolean;
  stageClassName?: string;
  paused?: boolean;
  stageObjects?: StageObjectPlacement[];
  interactiveObjects?: boolean;
  selectedObjectId?: string | null;
  leadPlacement?: CharacterStagePlacement | null;
  partnerPlacement?: CharacterStagePlacement | null;
  selectedActor?: 'lead' | 'partner' | null;
  selectedActorId?: string | null;
  extraActors?: StoryExtraActor[];
  storySceneForKeyframes?: StoryScene | null;
  storyScrubTimeSec?: number | null;
  activeSpeakerId?: string | null;
  onSelectActor?: (role: 'lead' | 'partner' | null) => void;
  onSelectExtraActor?: (actorId: string | null) => void;
  onMoveCharacterPlacement?: (role: 'lead' | 'partner', x: number, z: number) => void;
  onMoveExtraActor?: (actorId: string, x: number, z: number) => void;
  onSelectStageObject?: (id: string | null) => void;
  onMoveStageObject?: (id: string, x: number, z: number) => void;
  onRigReady?: (root: THREE.Group | null) => void;
}

export const TalkingStage3D: React.FC<TalkingStage3DProps> = ({
  character,
  reaction,
  action = 'stand',
  prop = 'none',
  talkingMotionIntensity = 'auto',
  autoDialogueReactions = true,
  manualReactionOverride = false,
  duet,
  partnerAppearanceOverride = null,
  viralOverlay,
  introCard,
  cameraShot = 'medium',
  autoCameraMovement = true,
  cameraBehaviorMode,
  lightingMood = 'auto',
  fitFrame = false,
  timelineCues,
  cameraFx,
  channelBranding,
  isPaidUser = false,
  sfxEvents,
  customBackground = null,
  customGlbUrl,
  background,
  aspectRatio = '9:16',
  qualityMode = 'auto',
  isPlaying,
  isRecording = false,
  recordingSpeaker = 'left',
  liveMicLevel = 0,
  getPlaybackTimeSec,
  visemeTimeline = [],
  subtitles = [],
  subtitleSettings,
  compact = false,
  stageClassName,
  paused = false,
  stageObjects,
  interactiveObjects = false,
  selectedObjectId = null,
  leadPlacement = null,
  partnerPlacement = null,
  selectedActor = null,
  selectedActorId = null,
  extraActors,
  storySceneForKeyframes = null,
  storyScrubTimeSec = null,
  activeSpeakerId = null,
  onSelectActor,
  onSelectExtraActor,
  onMoveCharacterPlacement,
  onMoveExtraActor,
  onSelectStageObject,
  onMoveStageObject,
  onRigReady,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const stageTransformRef = useRef<HTMLDivElement | null>(null);
  const bgCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const overlayCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const webglMountRef = useRef<HTMLDivElement | null>(null);
  const brandLogoImgRef = useRef<HTMLImageElement | null>(null);

  const [webglError, setWebglError] = useState<string | null>(null);
  const [modelNotice, setModelNotice] = useState<string | null>(null);
  const [activeVisemeLabel, setActiveVisemeLabel] = useState<string>('rest');

  // Preload custom channel logo image cleanly whenever logoDataUrl changes
  useEffect(() => {
    const src = channelBranding?.logoDataUrl;
    if (!src) {
      brandLogoImgRef.current = null;
      return;
    }
    const img = new Image();
    img.onload = () => {
      brandLogoImgRef.current = img;
    };
    img.onerror = () => {
      brandLogoImgRef.current = null;
    };
    img.src = src;
  }, [channelBranding?.logoDataUrl]);

  // Mutable refs so the WebGL loop never tears down on prop/state changes
  const stateRef = useRef({
    reaction,
    action,
    prop,
    talkingMotionIntensity,
    autoDialogueReactions,
    manualReactionOverride,
    duet,
    viralOverlay,
    introCard,
    cameraShot,
    autoCameraMovement,
    cameraBehaviorMode,
    lightingMood,
    timelineCues,
    cameraFx,
    channelBranding,
    isPaidUser,
    sfxEvents,
    customBackground,
    aspectRatio,
    paused,
    isPlaying,
    isRecording,
    recordingSpeaker,
    liveMicLevel,
    getPlaybackTimeSec,
    visemeTimeline,
    background,
    subtitles,
    subtitleSettings,
    stageObjects,
    interactiveObjects,
    selectedObjectId,
    leadPlacement,
    partnerPlacement,
    selectedActor,
    selectedActorId,
    extraActors,
    storySceneForKeyframes,
    storyScrubTimeSec,
    activeSpeakerId,
    onSelectActor,
    onSelectExtraActor,
    onMoveCharacterPlacement,
    onMoveExtraActor,
    onSelectStageObject,
    onMoveStageObject,
  });
  stateRef.current = {
    reaction,
    action,
    prop,
    talkingMotionIntensity,
    autoDialogueReactions,
    manualReactionOverride,
    duet,
    viralOverlay,
    introCard,
    cameraShot,
    autoCameraMovement,
    cameraBehaviorMode,
    lightingMood,
    timelineCues,
    cameraFx,
    channelBranding,
    isPaidUser,
    sfxEvents,
    customBackground,
    aspectRatio,
    paused,
    isPlaying,
    isRecording,
    recordingSpeaker,
    liveMicLevel,
    getPlaybackTimeSec,
    visemeTimeline,
    background,
    subtitles,
    subtitleSettings,
    stageObjects,
    interactiveObjects,
    selectedObjectId,
    leadPlacement,
    partnerPlacement,
    selectedActor,
    selectedActorId,
    extraActors,
    storySceneForKeyframes,
    storyScrubTimeSec,
    activeSpeakerId,
    onSelectActor,
    onSelectExtraActor,
    onMoveCharacterPlacement,
    onMoveExtraActor,
    onSelectStageObject,
    onMoveStageObject,
  };

  const sceneRef = useRef<THREE.Scene | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const controlsRef = useRef<OrbitControls | null>(null);
  const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
  const rigRef = useRef<TalkingRigHandle | null>(null);
  const partnerRigRef = useRef<TalkingRigHandle | null>(null);
  const extraRigsRef = useRef<Map<string, TalkingRigHandle>>(new Map());
  const stageObjsRef = useRef<StageObjectsManager | null>(null);
  const userOrbitingRef = useRef(false);
  const onRigReadyRef = useRef(onRigReady);
  onRigReadyRef.current = onRigReady;

  const [stageAspect, setStageAspect] = useState(1.25);

  const resetCamera = () => {
    userOrbitingRef.current = false;
    const cam = cameraRef.current;
    const ctrl = controlsRef.current;
    if (!cam || !ctrl) return;
    const shotPose = computeCameraShotPose(cameraShot, aspectRatio, action, 0);
    const isDuetNow = Boolean(duet?.enabled);
    const duetZoomOut = isDuetNow ? getDuetExtraZ(aspectRatio) : 0;
    const scenicZoomOut = getScenicExtraZ(
      aspectRatio,
      isScenicEnvironmentBackground(background.id),
      isDuetNow,
      cameraShot
    );
    cam.position.set(shotPose.posX, shotPose.posY, shotPose.posZ + duetZoomOut + scenicZoomOut);
    ctrl.target.set(0, shotPose.targetY, 0);
    ctrl.update();
  };

  // Initialize Three.js WebGLRenderer once
  useEffect(() => {
    const mount = webglMountRef.current;
    const container = containerRef.current;
    if (!mount || !container) return;

    // Free the offscreen thumbnail renderer first so constrained mobile GPUs (Mali/ANGLE)
    // never fail with "BindToCurrentSequence failed" due to concurrent WebGL contexts.
    disposeThumbnailRenderer();

    if (!isWebGlAvailable()) {
      setWebglError('WebGL is unavailable on this device. Try enabling hardware acceleration.');
      return;
    }

    const isSoftware = detectSoftwareWebGL();
    const useLowQuality = qualityMode === 'low' || isSoftware;

    const createdRenderer = createResilientWebGLRenderer({
      antialias: !useLowQuality,
      alpha: true,
      powerPreference: qualityMode === 'low' ? 'low-power' : 'default',
    });
    if (!createdRenderer) {
      setWebglError('WebGL could not start on this browser. Enable hardware acceleration or switch to Low Power mode.');
      return;
    }
    const renderer: THREE.WebGLRenderer = createdRenderer;
    setWebglError(null);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    renderer.setClearColor(0x000000, 0);
    renderer.shadowMap.enabled = !useLowQuality;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    const dprCap = qualityMode === 'low' ? 1 : isSoftware ? 1 : Math.min(window.devicePixelRatio || 1, 2);
    renderer.setPixelRatio(dprCap);

    const w = Math.max(1, container.clientWidth);
    const h = Math.max(1, container.clientHeight);
    renderer.setSize(w, h, false);
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.style.display = 'block';
    mount.innerHTML = '';
    mount.appendChild(renderer.domElement);
    rendererRef.current = renderer;

    const scene = new THREE.Scene();
    sceneRef.current = scene;
    const sceneEnv = createSceneEnvironment3D(scene);
    const stageObjs = createStageObjectsManager(scene);
    stageObjsRef.current = stageObjs;

    // Subtle selection ring for active dragged/selected character actor in Story Mode
    const actorRingGeo = new THREE.RingGeometry(0.42, 0.52, 32);
    const actorRingMat = new THREE.MeshBasicMaterial({
      color: 0x0ea5e9,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.9,
      depthWrite: false,
    });
    const actorSelectionRing = new THREE.Mesh(actorRingGeo, actorRingMat);
    actorSelectionRing.rotation.x = -Math.PI / 2;
    actorSelectionRing.position.y = 0.025;
    actorSelectionRing.visible = false;
    scene.add(actorSelectionRing);

    // Procedural Studio RoomEnvironment reflections
    const pmrem = new THREE.PMREMGenerator(renderer);
    const roomEnv = new RoomEnvironment();
    const envTex = pmrem.fromScene(roomEnv, 0.04).texture;
    roomEnv.dispose();
    scene.environment = envTex;
    pmrem.dispose();

    // 3-Point Warm/Cool Studio Lighting Rig
    const hemi = new THREE.HemisphereLight(0xdbeafe, 0x334155, 0.88);
    scene.add(hemi);

    const keyLight = new THREE.DirectionalLight(0xfff4e6, 1.9);
    keyLight.position.set(2.4, 3.6, 3.8);
    if (!useLowQuality) {
      keyLight.castShadow = true;
      keyLight.shadow.mapSize.set(1024, 1024);
      keyLight.shadow.bias = -0.0005;
      keyLight.shadow.normalBias = 0.02;
    }
    scene.add(keyLight);

    const fillLight = new THREE.DirectionalLight(0xffe4e6, 0.55);
    fillLight.position.set(-2.2, 1.3, 2.8);
    scene.add(fillLight);

    const rimLight = new THREE.DirectionalLight(0x93c5fd, 1.2);
    rimLight.position.set(-2.8, 2.6, -2.5);
    scene.add(rimLight);

    const camera = new THREE.PerspectiveCamera(34, w / h, 0.1, 40);
    camera.position.set(0, 1.46, 3.55);
    cameraRef.current = camera;

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.set(0, 1.32, 0);
    controls.enablePan = false;
    controls.enableZoom = true;
    controls.minDistance = 1.65;
    // Must stay above worst-case 9:16 Duet scenic pullback (~11.5m) so standing models never clip
    controls.maxDistance = 16;
    controls.minPolarAngle = Math.PI * 0.25;
    controls.maxPolarAngle = Math.PI * 0.64;
    controls.minAzimuthAngle = -Math.PI * 0.55;
    controls.maxAzimuthAngle = Math.PI * 0.55;
    controls.enableDamping = !isSoftware;
    controls.dampingFactor = 0.08;
    controls.addEventListener('start', () => {
      userOrbitingRef.current = true;
    });
    controls.update();
    controlsRef.current = controls;

    // Context lost/restored resilience
    const handleContextLost = (e: Event) => {
      e.preventDefault();
      setWebglError('3D graphics context paused. Tap Reset View or refresh to restore.');
    };
    const handleContextRestored = () => {
      setWebglError(null);
    };
    renderer.domElement.addEventListener('webglcontextlost', handleContextLost);
    renderer.domElement.addEventListener('webglcontextrestored', handleContextRestored);

    // Interactive Raycaster floor drag-and-drop for Story Mode characters, vehicles & home objects
    const raycaster = new THREE.Raycaster();
    const pointerNdc = new THREE.Vector2();
    const floorPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
    const hitPoint = new THREE.Vector3();
    let draggingId: string | null = null;
    let draggingActor: 'lead' | 'partner' | null = null;
    let draggingExtraActorId: string | null = null;
    const dragOffset = new THREE.Vector3();

    const updateNdc = (ev: PointerEvent) => {
      const rect = renderer.domElement.getBoundingClientRect();
      pointerNdc.x = ((ev.clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1;
      pointerNdc.y = -((ev.clientY - rect.top) / Math.max(1, rect.height)) * 2 + 1;
    };

    const resolveStageObjId = (obj: THREE.Object3D | null): string | null => {
      let cur = obj;
      while (cur) {
        if (typeof cur.userData?.stageObjectId === 'string') {
          return cur.userData.stageObjectId;
        }
        cur = cur.parent;
      }
      return null;
    };

    const resolveActorPick = (
      obj: THREE.Object3D | null
    ): { kind: 'lead' | 'partner' } | { kind: 'extra'; id: string } | null => {
      let cur = obj;
      while (cur) {
        if (cur.userData?.actorRole === 'lead' || cur.userData?.actorRole === 'partner') {
          return { kind: cur.userData.actorRole };
        }
        if (typeof cur.userData?.extraActorId === 'string') {
          return { kind: 'extra', id: cur.userData.extraActorId };
        }
        cur = cur.parent;
      }
      return null;
    };

    const onPointerDown = (ev: PointerEvent) => {
      const st = stateRef.current;
      if (!st.interactiveObjects) return;
      updateNdc(ev);
      raycaster.setFromCamera(pointerNdc, camera);

      // 1. Prioritize picking Lead, Partner, or Extra Story actors
      const actorTargets: THREE.Object3D[] = [];
      if (rigRef.current) actorTargets.push(rigRef.current.root);
      if (partnerRigRef.current && st.duet?.enabled) actorTargets.push(partnerRigRef.current.root);
      extraRigsRef.current.forEach((r) => actorTargets.push(r.root));
      if (actorTargets.length > 0) {
        const actorHits = raycaster.intersectObjects(actorTargets, true);
        if (actorHits.length > 0) {
          const picked = resolveActorPick(actorHits[0].object);
          if (picked && picked.kind === 'extra') {
            st.onSelectStageObject?.(null);
            st.onSelectActor?.(null);
            st.onSelectExtraActor?.(picked.id);
            const extraDef = st.extraActors?.find((a) => a.id === picked.id);
            const isMounted = Boolean(
              extraDef?.placement.mountedObjectId &&
                st.stageObjects?.some((o) => o.id === extraDef.placement.mountedObjectId)
            );
            if (!isMounted && raycaster.ray.intersectPlane(floorPlane, hitPoint)) {
              const curRig = extraRigsRef.current.get(picked.id);
              const curX = extraDef?.placement.x ?? curRig?.root.position.x ?? 0;
              const curZ = extraDef?.placement.z ?? curRig?.root.position.z ?? 0;
              draggingExtraActorId = picked.id;
              dragOffset.set(curX - hitPoint.x, 0, curZ - hitPoint.z);
              controls.enabled = false;
              renderer.domElement.setPointerCapture?.(ev.pointerId);
              renderer.domElement.style.cursor = 'grabbing';
              return;
            }
            if (isMounted) return;
          } else if (picked) {
            const role = picked.kind;
            st.onSelectStageObject?.(null);
            st.onSelectExtraActor?.(null);
            st.onSelectActor?.(role);
            const placement = role === 'lead' ? st.leadPlacement : st.partnerPlacement;
            const isMounted = Boolean(
              placement?.mountedObjectId &&
                st.stageObjects?.some((o) => o.id === placement.mountedObjectId)
            );
            // Drag free-standing characters directly across the floor
            if (!isMounted && raycaster.ray.intersectPlane(floorPlane, hitPoint)) {
              const curRig = role === 'lead' ? rigRef.current : partnerRigRef.current;
              const curX = placement?.x ?? curRig?.root.position.x ?? 0;
              const curZ = placement?.z ?? curRig?.root.position.z ?? 0;
              draggingActor = role;
              dragOffset.set(curX - hitPoint.x, 0, curZ - hitPoint.z);
              controls.enabled = false;
              renderer.domElement.setPointerCapture?.(ev.pointerId);
              renderer.domElement.style.cursor = 'grabbing';
              return;
            }
            if (isMounted) return;
          }
        }
      }

      // 2. Otherwise pick vehicles / furniture / home / village objects
      if (!st.stageObjects || st.stageObjects.length === 0) return;
      const hits = raycaster.intersectObjects(stageObjs.getPickableGroups(), true);
      if (hits.length > 0) {
        const id = resolveStageObjId(hits[0].object);
        if (id) {
          const item = st.stageObjects.find((o) => o.id === id);
          if (item && raycaster.ray.intersectPlane(floorPlane, hitPoint)) {
            draggingId = id;
            dragOffset.set(item.x - hitPoint.x, 0, item.z - hitPoint.z);
            controls.enabled = false;
            st.onSelectActor?.(null);
            st.onSelectExtraActor?.(null);
            st.onSelectStageObject?.(id);
            renderer.domElement.setPointerCapture?.(ev.pointerId);
            renderer.domElement.style.cursor = 'grabbing';
          }
        }
      }
    };

    const onPointerMove = (ev: PointerEvent) => {
      if (!draggingId && !draggingActor && !draggingExtraActorId) return;
      const st = stateRef.current;
      updateNdc(ev);
      raycaster.setFromCamera(pointerNdc, camera);
      if (raycaster.ray.intersectPlane(floorPlane, hitPoint)) {
        const nx = THREE.MathUtils.clamp(hitPoint.x + dragOffset.x, -3.8, 3.8);
        const nz = THREE.MathUtils.clamp(hitPoint.z + dragOffset.z, -2.6, 2.2);
        if (draggingExtraActorId) {
          st.onMoveExtraActor?.(draggingExtraActorId, Number(nx.toFixed(2)), Number(nz.toFixed(2)));
        } else if (draggingActor) {
          st.onMoveCharacterPlacement?.(draggingActor, Number(nx.toFixed(2)), Number(nz.toFixed(2)));
        } else if (draggingId) {
          st.onMoveStageObject?.(draggingId, Number(nx.toFixed(2)), Number(nz.toFixed(2)));
        }
      }
    };

    const onPointerUp = (ev: PointerEvent) => {
      if (!draggingId && !draggingActor && !draggingExtraActorId) return;
      draggingId = null;
      draggingActor = null;
      draggingExtraActorId = null;
      controls.enabled = true;
      renderer.domElement.releasePointerCapture?.(ev.pointerId);
      renderer.domElement.style.cursor = 'grab';
    };

    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    renderer.domElement.addEventListener('pointermove', onPointerMove);
    renderer.domElement.addEventListener('pointerup', onPointerUp);
    renderer.domElement.addEventListener('pointercancel', onPointerUp);

    // ResizeObserver for crisp layout across mobile/desktop & aspect ratio switches
    const updateSize = () => {
      if (!container) return;
      const cw = Math.max(1, container.clientWidth);
      const ch = Math.max(1, container.clientHeight);
      camera.aspect = cw / ch;
      camera.updateProjectionMatrix();
      setStageAspect(cw / ch);
      renderer.setSize(cw, ch, false);

      const bgCanvas = bgCanvasRef.current;
      if (bgCanvas) {
        bgCanvas.width = Math.min(cw, 960);
        bgCanvas.height = Math.min(ch, 960);
      }
      const ovCanvas = overlayCanvasRef.current;
      if (ovCanvas) {
        ovCanvas.width = Math.min(cw * Math.min(window.devicePixelRatio || 1, 2), 1280);
        ovCanvas.height = Math.min(ch * Math.min(window.devicePixelRatio || 1, 2), 1280);
      }
    };
    updateSize();
    const ro = new ResizeObserver(updateSize);
    ro.observe(container);

    // Main animation loop (pauses automatically when tab is hidden!)
    let rafId = 0;
    let timerId = 0;
    let disposed = false;
    let lastPerf = performance.now();
    let idleClock = 0;
    let lastUiSync = 0;
    const cachedBgCanvas = document.createElement('canvas');
    let cachedBgKey = '';

    const tick = () => {
      if (disposed) return;

      const now = performance.now();
      const dt = Math.min(0.08, Math.max(0.001, (now - lastPerf) / 1000));
      lastPerf = now;

      if (document.visibilityState === 'hidden' || stateRef.current.paused) {
        timerId = window.setTimeout(() => {
          lastPerf = performance.now();
          tick();
        }, 250);
        return;
      }

      const st = stateRef.current;
      idleClock += dt;

      // Determine exact talking state & 60fps viseme weights
      let timeSec = idleClock;
      let isSpeaking = false;
      let energy = 0;
      let onsetStrength = 0;
      let visemes = createRestVisemes();
      let visemeName = 'rest';

      if (st.isPlaying && st.getPlaybackTimeSec) {
        const audioT = st.getPlaybackTimeSec();
        timeSec = audioT;
        const sample = sampleVisemeTimeline(st.visemeTimeline, audioT);
        isSpeaking = sample.isSpeech;
        energy = sample.energy;
        onsetStrength = sample.onsetStrength;
        visemes = sample.weights;
        visemeName = sample.viseme;
      } else if (st.isRecording && st.liveMicLevel > 0.08) {
        // Subtle live mouth response while user speaks into microphone
        isSpeaking = true;
        energy = st.liveMicLevel;
        visemes = {
          ...createRestVisemes(),
          rest: Math.max(0, 1 - st.liveMicLevel),
          AA: st.liveMicLevel * 0.72,
          IH: st.liveMicLevel * 0.35,
        };
        visemeName = 'AA';
      }

      // Evaluate Story Mode keyframe timeline frame when scrubbing or playing a scene with keyframes
      const storyKfScene = st.storySceneForKeyframes;
      const hasStoryKeyframes = Boolean(storyKfScene && (storyKfScene.keyframes?.length ?? 0) > 0);
      const storyEvalTime = st.isPlaying
        ? timeSec
        : typeof st.storyScrubTimeSec === 'number'
          ? st.storyScrubTimeSec
          : 0;
      const storyFrame =
        storyKfScene && hasStoryKeyframes && (st.isPlaying || typeof st.storyScrubTimeSec === 'number')
          ? resolveStorySceneFrame(storyKfScene, storyEvalTime)
          : null;

      // Resolve active Director Cue (action + reaction + camera shot) when playing or previewing!
      const resolved = storyFrame
        ? {
            action: storyFrame.actors.lead?.action ?? st.action,
            reaction: storyFrame.actors.lead?.reaction ?? (st.reaction ?? character.defaultReaction ?? character.emotion),
            cameraShot: storyFrame.cameraShot,
          }
        : st.isPlaying
          ? resolveDirectorStateAtTime(
              timeSec,
              st.action,
              st.reaction ?? character.defaultReaction ?? character.emotion,
              st.cameraShot,
              st.timelineCues
            )
          : {
              action: st.action,
              reaction: st.reaction ?? character.defaultReaction ?? character.emotion,
              cameraShot: st.cameraShot,
            };

      const isDuet = Boolean(st.duet?.enabled && partnerRigRef.current);
      const activeSpeaker = st.isRecording
        ? isDuet
          ? st.recordingSpeaker
          : 'left'
        : resolveDuetActiveSpeaker(st.duet, timeSec);

      // Paint procedural or user-uploaded custom 2D stage background (cached offscreen when static)
      const bgCanvas = bgCanvasRef.current;
      if (bgCanvas) {
        const bgCtx = bgCanvas.getContext('2d');
        if (bgCtx) {
          const isAnimatedBg =
            !st.customBackground &&
            (ANIMATED_BG_TYPES.has(st.background.type) ||
              resolved.action === 'walk' ||
              resolved.action === 'run');
          if (isAnimatedBg) {
            drawBackgroundTo2DContext(
              bgCtx,
              bgCanvas.width,
              bgCanvas.height,
              st.background,
              timeSec,
              st.customBackground,
              resolved.action
            );
          } else {
            const bgKey = `${bgCanvas.width}x${bgCanvas.height}:${st.background.id}:${st.background.type}:${st.customBackground?.url?.slice(0, 64) ?? ''}:${st.customBackground?.fit ?? ''}`;
            if (bgKey !== cachedBgKey) {
              cachedBgCanvas.width = bgCanvas.width;
              cachedBgCanvas.height = bgCanvas.height;
              const cCtx = cachedBgCanvas.getContext('2d');
              if (cCtx) {
                drawBackgroundTo2DContext(
                  cCtx,
                  cachedBgCanvas.width,
                  cachedBgCanvas.height,
                  st.background,
                  0,
                  st.customBackground,
                  resolved.action
                );
                cachedBgKey = bgKey;
              }
            }
            bgCtx.clearRect(0, 0, bgCanvas.width, bgCanvas.height);
            bgCtx.drawImage(cachedBgCanvas, 0, 0);
          }
        }
      }

      // Sync grounded 3D furniture & scenic props with active background preset and Solo/Duet mode
      sceneEnv.update(st.background.id, timeSec, st.background.type === 'transparent', isDuet);

      // Sync & animate interactive Story Mode vehicles & home/village drag-and-drop objects (keyframed when active!)
      const objs = storyFrame ? storyFrame.objects : (st.stageObjects ?? []);
      stageObjs.sync(objs, st.selectedObjectId ?? null);
      stageObjs.update(timeSec, objs);

      // Smoothly adapt 3-point lighting rig to the selected Lighting Mood preset
      const mood = resolveLightingMoodParams(st.background.id, st.lightingMood ?? 'auto');
      hemi.color.lerp(new THREE.Color(mood.hemiSky), Math.min(1, dt * 6));
      hemi.groundColor.lerp(new THREE.Color(mood.hemiGround), Math.min(1, dt * 6));
      hemi.intensity = THREE.MathUtils.damp(hemi.intensity, mood.hemiInt, 6, dt);
      keyLight.color.lerp(new THREE.Color(mood.keyColor), Math.min(1, dt * 6));
      keyLight.intensity = THREE.MathUtils.damp(keyLight.intensity, mood.keyInt, 6, dt);
      fillLight.color.lerp(new THREE.Color(mood.fillColor), Math.min(1, dt * 6));
      fillLight.intensity = THREE.MathUtils.damp(fillLight.intensity, mood.fillInt, 6, dt);
      rimLight.color.lerp(new THREE.Color(mood.rimColor), Math.min(1, dt * 6));
      rimLight.intensity = THREE.MathUtils.damp(rimLight.intensity, mood.rimInt, 6, dt);

      // Smoothly damp camera to chosen Camera Shot + Auto Camera / Podcast Auto-Cut (+ auto zoom-out for 2-Character Duet!)
      const effectiveCamMode: CameraBehaviorMode =
        st.cameraBehaviorMode ?? ((st.autoCameraMovement ?? true) ? 'smooth-auto' : 'static');
      const autoCamOn = effectiveCamMode !== 'static';
      if (!userOrbitingRef.current || resolved.cameraShot === 'dynamic' || autoCamOn) {
        const baseCamPose = computeCameraShotPose(
          resolved.cameraShot,
          st.aspectRatio,
          resolved.action,
          timeSec
        );
        const camOpts = {
          enabled: autoCamOn,
          shot: resolved.cameraShot,
          aspectRatio: st.aspectRatio,
          timeSec,
          isDuet,
          activeSpeaker,
          isSpeaking,
          energy,
        };
        const camPose =
          effectiveCamMode === 'podcast-cut'
            ? applyPodcastAutoCutPose(baseCamPose, camOpts)
            : applyAutoCameraMovement(baseCamPose, camOpts);
        const duetExtraZ = isDuet ? getDuetExtraZ(st.aspectRatio) : 0;
        const scenicExtraZ = getScenicExtraZ(
          st.aspectRatio,
          isScenicEnvironmentBackground(st.background.id),
          isDuet,
          resolved.cameraShot
        );
        const legacyDynamicPanX =
          !autoCamOn && isDuet && resolved.cameraShot === 'dynamic'
            ? activeSpeaker === 'left'
              ? st.aspectRatio === '9:16' ? -0.14 : -0.22
              : activeSpeaker === 'right'
                ? st.aspectRatio === '9:16' ? 0.14 : 0.22
                : 0
            : 0;
        const camDamp = effectiveCamMode === 'podcast-cut' ? 9.5 : 5.5;
        if (!userOrbitingRef.current || resolved.cameraShot === 'dynamic') {
          camera.position.x = THREE.MathUtils.damp(camera.position.x, camPose.posX + legacyDynamicPanX, camDamp, dt);
          camera.position.y = THREE.MathUtils.damp(camera.position.y, camPose.posY, camDamp, dt);
          camera.position.z = THREE.MathUtils.damp(camera.position.z, camPose.posZ + duetExtraZ + scenicExtraZ, camDamp, dt);
          controls.target.y = THREE.MathUtils.damp(controls.target.y, camPose.targetY, camDamp, dt);
        }
      }

      // Update Primary 3D Character Rig (supports Story Mode mounted vehicle/seat, free X/Y/Z, or scenic seating alignment)
      if (rigRef.current) {
        const mountedLeadObj = st.leadPlacement?.mountedObjectId
          ? objs.find((o) => o.id === st.leadPlacement?.mountedObjectId)
          : undefined;
        const leadScenePose = resolveSceneCharacterPlacement(st.background.id, isDuet, 'left', resolved.action);
        let leftTargetX = leadScenePose.x;
        let leftTargetY = leadScenePose.y;
        let leftTargetZ = leadScenePose.z;
        let leftTargetRotY = leadScenePose.rotY;
        let leftTargetScale = 1;
        if (mountedLeadObj) {
          const seat = computeMountedSeatTransform(mountedLeadObj, st.leadPlacement);
          leftTargetX = seat.x;
          leftTargetY = seat.y;
          leftTargetZ = seat.z;
          leftTargetRotY = seat.rotY;
          leftTargetScale = seat.scale;
        } else if (storyFrame?.actors.lead?.hasKeyframes) {
          const kfLead = storyFrame.actors.lead;
          leftTargetX = kfLead.x;
          leftTargetY = kfLead.y;
          leftTargetZ = kfLead.z;
          leftTargetRotY = kfLead.rotY;
          leftTargetScale = kfLead.scale;
        } else if (st.leadPlacement) {
          leftTargetX = st.leadPlacement.x;
          leftTargetY = st.leadPlacement.y ?? 0;
          leftTargetZ = st.leadPlacement.z;
          leftTargetRotY = st.leadPlacement.rotY;
          leftTargetScale = Math.max(0.45, Math.min(2.0, st.leadPlacement.scale ?? 1));
        }
        rigRef.current.root.position.x = THREE.MathUtils.damp(rigRef.current.root.position.x, leftTargetX, 14, dt);
        rigRef.current.root.position.y = THREE.MathUtils.damp(rigRef.current.root.position.y, leftTargetY, 14, dt);
        rigRef.current.root.position.z = THREE.MathUtils.damp(rigRef.current.root.position.z, leftTargetZ, 14, dt);
        rigRef.current.root.rotation.y = THREE.MathUtils.damp(rigRef.current.root.rotation.y, leftTargetRotY, 14, dt);
        const leadHeightMul = getRigHeightScale(rigRef.current.root);
        const curLS = rigRef.current.root.scale.x || leadHeightMul;
        const nextLS = THREE.MathUtils.damp(curLS, leftTargetScale * leadHeightMul, 14, dt);
        rigRef.current.root.scale.setScalar(nextLS);

        const leftSpeaking = !isDuet || activeSpeaker === 'left' || activeSpeaker === 'both';
        const leadCue = st.isPlaying
          ? resolveActingCueAtTime({
              timeSec,
              speaker: 'left',
              baseReaction: resolved.reaction,
              enabled: Boolean(st.autoDialogueReactions),
              manualOverride: Boolean(st.manualReactionOverride),
              subtitles: st.subtitles,
              duet: st.duet,
              timelineCues: st.timelineCues,
              isDuet,
              activeSpeaker,
              seed: 1,
            })
          : null;
        rigRef.current.update(
          {
            timeSec,
            isSpeaking: leftSpeaking && isSpeaking,
            energy: leftSpeaking ? energy : energy * 0.15,
            onsetStrength: leftSpeaking ? onsetStrength : 0,
            visemes: leftSpeaking ? visemes : createRestVisemes(),
            reaction: leadCue ? leadCue.effectiveReaction : resolved.reaction,
            action: resolved.action,
            prop: st.prop,
            talkingMotionIntensity: st.talkingMotionIntensity ?? 'auto',
            backgroundId: st.background.id,
            hideStool: Boolean(mountedLeadObj),
            lookAtYaw: isDuet ? (leftSpeaking ? 0.08 : 0.24) : 0,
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

      // Update Partner 3D Character Rig in 2-Character Dialogue / Story Mode!
      if (isDuet && partnerRigRef.current && st.duet) {
        const mountedPartnerObj = st.partnerPlacement?.mountedObjectId
          ? objs.find((o) => o.id === st.partnerPlacement?.mountedObjectId)
          : undefined;
        const partnerScenePose = resolveSceneCharacterPlacement(st.background.id, true, 'right', st.duet.partnerAction);
        let rightTargetX = partnerScenePose.x;
        let rightTargetY = partnerScenePose.y;
        let rightTargetZ = partnerScenePose.z;
        let rightTargetRotY = partnerScenePose.rotY;
        let rightTargetScale = 1;
        if (mountedPartnerObj) {
          const seat = computeMountedSeatTransform(mountedPartnerObj, st.partnerPlacement);
          rightTargetX = seat.x;
          rightTargetY = seat.y;
          rightTargetZ = seat.z;
          rightTargetRotY = seat.rotY;
          rightTargetScale = seat.scale;
        } else if (storyFrame?.actors.partner?.hasKeyframes) {
          const kfP = storyFrame.actors.partner;
          rightTargetX = kfP.x;
          rightTargetY = kfP.y;
          rightTargetZ = kfP.z;
          rightTargetRotY = kfP.rotY;
          rightTargetScale = kfP.scale;
        } else if (st.partnerPlacement) {
          rightTargetX = st.partnerPlacement.x;
          rightTargetY = st.partnerPlacement.y ?? 0;
          rightTargetZ = st.partnerPlacement.z;
          rightTargetRotY = st.partnerPlacement.rotY;
          rightTargetScale = Math.max(0.45, Math.min(2.0, st.partnerPlacement.scale ?? 1));
        }
        partnerRigRef.current.root.position.x = THREE.MathUtils.damp(partnerRigRef.current.root.position.x, rightTargetX, 14, dt);
        partnerRigRef.current.root.position.y = THREE.MathUtils.damp(partnerRigRef.current.root.position.y, rightTargetY, 14, dt);
        partnerRigRef.current.root.position.z = THREE.MathUtils.damp(partnerRigRef.current.root.position.z, rightTargetZ, 14, dt);
        partnerRigRef.current.root.rotation.y = THREE.MathUtils.damp(partnerRigRef.current.root.rotation.y, rightTargetRotY, 14, dt);
        const partnerHeightMul = getRigHeightScale(partnerRigRef.current.root);
        const curPS = partnerRigRef.current.root.scale.x || partnerHeightMul;
        const nextPS = THREE.MathUtils.damp(curPS, rightTargetScale * partnerHeightMul, 14, dt);
        partnerRigRef.current.root.scale.setScalar(nextPS);

        const rightSpeaking = st.activeSpeakerId
          ? st.activeSpeakerId === 'partner'
          : activeSpeaker === 'right' || activeSpeaker === 'both';
        const partnerBaseReaction = storyFrame?.actors.partner?.reaction ?? st.duet.partnerReaction;
        const partnerAction = storyFrame?.actors.partner?.action ?? st.duet.partnerAction;
        const partnerCue = st.isPlaying
          ? resolveActingCueAtTime({
              timeSec,
              speaker: 'right',
              baseReaction: partnerBaseReaction,
              enabled: Boolean(st.autoDialogueReactions),
              manualOverride: Boolean(st.manualReactionOverride),
              subtitles: st.subtitles,
              duet: st.duet,
              isDuet: true,
              activeSpeaker,
              seed: 2,
            })
          : null;
        partnerRigRef.current.update(
          {
            timeSec: timeSec + 0.35,
            isSpeaking: rightSpeaking && isSpeaking,
            energy: rightSpeaking ? energy : energy * 0.15,
            onsetStrength: rightSpeaking ? onsetStrength : 0,
            visemes: rightSpeaking ? visemes : createRestVisemes(),
            reaction: partnerCue ? partnerCue.effectiveReaction : partnerBaseReaction,
            action: partnerAction,
            prop: st.duet.partnerProp,
            talkingMotionIntensity: st.talkingMotionIntensity ?? 'auto',
            backgroundId: st.background.id,
            hideStool: Boolean(mountedPartnerObj),
            lookAtYaw: rightSpeaking ? -0.08 : -0.24,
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

      // Update Extra Story Mode Characters (3rd, 4th, 5th, 6th actors)
      if (st.extraActors && st.extraActors.length > 0) {
        st.extraActors.forEach((extra, idx) => {
          const rig = extraRigsRef.current.get(extra.id);
          if (!rig) return;
          const mountedObj = extra.placement.mountedObjectId
            ? objs.find((o) => o.id === extra.placement.mountedObjectId)
            : undefined;
          const kfExtra = storyFrame?.actors[extra.id];
          let tx = extra.placement.x;
          let ty = extra.placement.y ?? 0;
          let tz = extra.placement.z;
          let trotY = extra.placement.rotY;
          let tScale = Math.max(0.45, Math.min(2.0, extra.placement.scale ?? 1));
          if (mountedObj) {
            const seat = computeMountedSeatTransform(mountedObj, extra.placement);
            tx = seat.x;
            ty = seat.y;
            tz = seat.z;
            trotY = seat.rotY;
            tScale = seat.scale;
          } else if (kfExtra?.hasKeyframes) {
            tx = kfExtra.x;
            ty = kfExtra.y;
            tz = kfExtra.z;
            trotY = kfExtra.rotY;
            tScale = kfExtra.scale;
          }
          rig.root.position.x = THREE.MathUtils.damp(rig.root.position.x, tx, 14, dt);
          rig.root.position.y = THREE.MathUtils.damp(rig.root.position.y, ty, 14, dt);
          rig.root.position.z = THREE.MathUtils.damp(rig.root.position.z, tz, 14, dt);
          rig.root.rotation.y = THREE.MathUtils.damp(rig.root.rotation.y, trotY, 14, dt);
          const hMul = getRigHeightScale(rig.root);
          const curS = rig.root.scale.x || hMul;
          rig.root.scale.setScalar(THREE.MathUtils.damp(curS, tScale * hMul, 14, dt));

          const extraSpeaking = Boolean(st.activeSpeakerId && st.activeSpeakerId === extra.id && isSpeaking);
          const extraBaseReaction = kfExtra?.reaction ?? extra.reaction;
          const extraCue =
            st.isPlaying && extraSpeaking
              ? resolveActingCueAtTime({
                  timeSec,
                  speaker: 'right',
                  baseReaction: extraBaseReaction,
                  enabled: Boolean(st.autoDialogueReactions),
                  manualOverride: Boolean(st.manualReactionOverride),
                  subtitles: st.subtitles,
                  isDuet: false,
                  activeSpeaker: 'right',
                  seed: idx + 3,
                })
              : null;
          rig.update(
            {
              timeSec: timeSec + (idx + 2) * 0.27,
              isSpeaking: extraSpeaking,
              energy: extraSpeaking ? energy : energy * 0.1,
              onsetStrength: extraSpeaking ? onsetStrength : 0,
              visemes: extraSpeaking ? visemes : createRestVisemes(),
              reaction: extraCue ? extraCue.effectiveReaction : extraBaseReaction,
              action: kfExtra?.action ?? extra.action,
              prop: extra.prop,
              talkingMotionIntensity: st.talkingMotionIntensity ?? 'auto',
              backgroundId: st.background.id,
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
      }

      // Sync actor selection ring underneath the active selected character
      const selectedRig =
        st.interactiveObjects && st.selectedActor === 'lead'
          ? rigRef.current
          : st.interactiveObjects && st.selectedActor === 'partner' && isDuet
            ? partnerRigRef.current
            : st.interactiveObjects && st.selectedActorId
              ? extraRigsRef.current.get(st.selectedActorId) ?? null
              : null;
      if (selectedRig) {
        actorSelectionRing.visible = true;
        actorSelectionRing.position.set(
          selectedRig.root.position.x,
          0.025,
          selectedRig.root.position.z
        );
        const ringScale = Math.max(0.65, selectedRig.root.scale.x || 1);
        actorSelectionRing.scale.setScalar(ringScale);
      } else {
        actorSelectionRing.visible = false;
      }

      controls.update();
      renderer.render(scene, camera);

      // Apply Live Pro Camera Shake / Punch Zoom + Color Filter directly via DOM style (zero React overhead)
      const stageWrap = stageTransformRef.current;
      if (stageWrap) {
        const fx = computeProCameraFxTransform(
          st.cameraFx,
          timeSec,
          energy,
          onsetStrength,
          st.sfxEvents
        );
        const cw = stageWrap.clientWidth || 1;
        const ch = stageWrap.clientHeight || 1;
        const tx = fx.shakeXRatio * cw;
        const ty = fx.shakeYRatio * ch;
        const hasTransform = fx.zoomMul !== 1 || tx !== 0 || ty !== 0 || fx.shakeRad !== 0;
        stageWrap.style.transform = hasTransform
          ? `translate3d(${tx.toFixed(2)}px, ${ty.toFixed(2)}px, 0) scale(${fx.zoomMul.toFixed(4)}) rotate(${fx.shakeRad.toFixed(4)}rad)`
          : 'none';
        const cssFilter = getVideoColorFilterCss(st.cameraFx?.colorFilter);
        stageWrap.style.filter = cssFilter;
      }

      // Paint Particles VFX + Viral Overlays + Bouncing Karaoke Subtitles + Channel Branding!
      const ovCanvas = overlayCanvasRef.current;
      if (ovCanvas) {
        const ovCtx = ovCanvas.getContext('2d');
        if (ovCtx) {
          ovCtx.clearRect(0, 0, ovCanvas.width, ovCanvas.height);
          drawParticlesOnCanvas(
            ovCtx,
            ovCanvas.width,
            ovCanvas.height,
            timeSec,
            st.cameraFx?.particleEffect
          );
          drawViralOverlayOnCanvas(ovCtx, ovCanvas.width, ovCanvas.height, timeSec, st.viralOverlay);
          drawIntroCardOnCanvas(
            ovCtx,
            ovCanvas.width,
            ovCanvas.height,
            st.isPlaying ? timeSec : 0.6,
            st.introCard
          );
          const hasBottomTicker = st.viralOverlay?.mode === 'breaking-news';
          if (st.subtitleSettings?.enabled && st.subtitles.length > 0 && st.isPlaying) {
            drawViralSubtitlesOnCanvas(
              ovCtx,
              ovCanvas.width,
              ovCanvas.height,
              timeSec,
              st.subtitles,
              st.subtitleSettings,
              hasBottomTicker
            );
          }
          if (!compact) {
            drawChannelBrandingOnCanvas(
              ovCtx,
              ovCanvas.width,
              ovCanvas.height,
              st.channelBranding,
              Boolean(st.isPaidUser),
              brandLogoImgRef.current,
              hasBottomTicker
            );
          }
        }
      }

      // Throttle React HUD viseme badge updates to ~15Hz so React never causes jank
      if (now - lastUiSync > 65) {
        lastUiSync = now;
        setActiveVisemeLabel((prev) => (prev === visemeName ? prev : visemeName));
      }

      if (isSoftware) {
        scheduleAfterDraw(renderer, tick, (id) => {
          timerId = id;
        }, 70);
      } else {
        rafId = requestAnimationFrame(tick);
      }
    };

    tick();

    return () => {
      disposed = true;
      cancelAnimationFrame(rafId);
      clearTimeout(timerId);
      ro.disconnect();
      controls.dispose();
      renderer.domElement.removeEventListener('webglcontextlost', handleContextLost);
      renderer.domElement.removeEventListener('webglcontextrestored', handleContextRestored);
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('pointermove', onPointerMove);
      renderer.domElement.removeEventListener('pointerup', onPointerUp);
      renderer.domElement.removeEventListener('pointercancel', onPointerUp);
      if (rigRef.current) {
        scene.remove(rigRef.current.root);
        rigRef.current.dispose();
        rigRef.current = null;
      }
      if (partnerRigRef.current) {
        scene.remove(partnerRigRef.current.root);
        partnerRigRef.current.dispose();
        partnerRigRef.current = null;
      }
      extraRigsRef.current.forEach((rig) => {
        scene.remove(rig.root);
        rig.dispose();
      });
      extraRigsRef.current.clear();
      stageObjs.dispose();
      stageObjsRef.current = null;
      scene.remove(actorSelectionRing);
      actorRingGeo.dispose();
      actorRingMat.dispose();
      sceneEnv.dispose();
      cachedBgCanvas.width = 0;
      cachedBgCanvas.height = 0;
      envTex.dispose();
      renderer.dispose();
      rendererRef.current = null;
      sceneRef.current = null;
      cameraRef.current = null;
      controlsRef.current = null;
    };
  }, [qualityMode]);

  const characterAppearanceKey = getCharacterAppearanceKey(character);
  const partnerAppearanceKey = partnerAppearanceOverride
    ? JSON.stringify(partnerAppearanceOverride)
    : '';

  // Swap 3D character cleanly whenever selected character, wardrobe appearance, or custom GLB URL changes
  useEffect(() => {
    const scene = sceneRef.current;
    if (!scene) return;

    let cancelled = false;
    const isSoftware = detectSoftwareWebGL();

    const swapRig = async () => {
      let nextRig: TalkingRigHandle;
      setModelNotice(null);
      const glbSource = customGlbUrl ?? character.glbUrl;
      if (glbSource) {
        try {
          nextRig = await loadCustomGlbCharacter(glbSource);
        } catch (err) {
          console.error('Failed to load GLB model, falling back to procedural rig:', err);
          if (customGlbUrl) {
            setModelNotice('Custom 3D GLB model could not be loaded — using built-in 3D character.');
          }
          nextRig = buildTalkingCharacter(character, isSoftware);
        }
      } else {
        if (character.customRig?.cutoutImageDataUrl) {
          await preloadCutoutImage(character.customRig.cutoutImageDataUrl).catch(() => {});
        }
        if (character.customRig?.faceCropDataUrl) {
          await preloadCutoutImage(character.customRig.faceCropDataUrl).catch(() => {});
        }
        if (cancelled) return;
        nextRig = buildTalkingCharacter(character, isSoftware);
      }

      if (cancelled) {
        nextRig.dispose();
        return;
      }

      // Snap new rig immediately to active placement / mounted seat so it never flies in from (0,0,0)
      const st = stateRef.current;
      const objs = st.stageObjects ?? [];
      const mountedObj = st.leadPlacement?.mountedObjectId
        ? objs.find((o) => o.id === st.leadPlacement?.mountedObjectId)
        : undefined;
      const leadHeightMul = getRigHeightScale(nextRig.root);
      if (mountedObj) {
        const seat = computeMountedSeatTransform(mountedObj, st.leadPlacement);
        nextRig.root.position.set(seat.x, seat.y, seat.z);
        nextRig.root.rotation.y = seat.rotY;
        nextRig.root.scale.setScalar(seat.scale * leadHeightMul);
      } else if (st.leadPlacement) {
        nextRig.root.position.set(st.leadPlacement.x, st.leadPlacement.y ?? 0, st.leadPlacement.z);
        nextRig.root.rotation.y = st.leadPlacement.rotY;
        nextRig.root.scale.setScalar(Math.max(0.45, Math.min(2.0, st.leadPlacement.scale ?? 1)) * leadHeightMul);
      } else if (st.duet?.enabled) {
        nextRig.root.position.set(-0.68, 0, 0);
        nextRig.root.rotation.y = 0.24;
        nextRig.root.scale.setScalar(leadHeightMul);
      }
      nextRig.root.userData.actorRole = 'lead';

      // Remove old rig ONLY after new rig is ready (prevents blank flash on swap)
      if (rigRef.current) {
        scene.remove(rigRef.current.root);
        rigRef.current.dispose();
      }
      rigRef.current = nextRig;
      scene.add(nextRig.root);
      onRigReadyRef.current?.(nextRig.root);
    };

    void swapRig();

    return () => {
      cancelled = true;
    };
  }, [characterAppearanceKey, customGlbUrl]);

  // Mount / dispose Partner 3D Character whenever 2-Character Duet Mode toggles, partner changes, or partner wardrobe edits!
  useEffect(() => {
    const scene = sceneRef.current;
    if (!scene) return;

    if (!duet?.enabled) {
      if (partnerRigRef.current) {
        scene.remove(partnerRigRef.current.root);
        partnerRigRef.current.dispose();
        partnerRigRef.current = null;
      }
      return;
    }

    let cancelled = false;
    const isSoftware = detectSoftwareWebGL();
    const basePartner = getCharacterById(duet.partnerCharacterId);
    const partnerChar = applyAppearanceOverride(basePartner, partnerAppearanceOverride);

    const mountPartner = async () => {
      if (partnerChar.customRig?.cutoutImageDataUrl) {
        await preloadCutoutImage(partnerChar.customRig.cutoutImageDataUrl).catch(() => {});
      }
      if (partnerChar.customRig?.faceCropDataUrl) {
        await preloadCutoutImage(partnerChar.customRig.faceCropDataUrl).catch(() => {});
      }
      if (cancelled) return;
      let partnerRig: TalkingRigHandle;
      if (partnerChar.glbUrl) {
        try {
          partnerRig = await loadCustomGlbCharacter(partnerChar.glbUrl);
        } catch (err) {
          console.error('Failed to load duet partner GLB model, using built-in rig:', err);
          partnerRig = buildTalkingCharacter(partnerChar, isSoftware);
        }
      } else {
        partnerRig = buildTalkingCharacter(partnerChar, isSoftware);
      }
      if (cancelled) {
        partnerRig.dispose();
        return;
      }

      // Snap partner immediately to active placement / mounted seat
      const st = stateRef.current;
      const objs = st.stageObjects ?? [];
      const mountedObj = st.partnerPlacement?.mountedObjectId
        ? objs.find((o) => o.id === st.partnerPlacement?.mountedObjectId)
        : undefined;
      const partnerHeightMul = getRigHeightScale(partnerRig.root);
      if (mountedObj) {
        const seat = computeMountedSeatTransform(mountedObj, st.partnerPlacement);
        partnerRig.root.position.set(seat.x, seat.y, seat.z);
        partnerRig.root.rotation.y = seat.rotY;
        partnerRig.root.scale.setScalar(seat.scale * partnerHeightMul);
      } else if (st.partnerPlacement) {
        partnerRig.root.position.set(
          st.partnerPlacement.x,
          st.partnerPlacement.y ?? 0,
          st.partnerPlacement.z
        );
        partnerRig.root.rotation.y = st.partnerPlacement.rotY;
        partnerRig.root.scale.setScalar(
          Math.max(0.45, Math.min(2.0, st.partnerPlacement.scale ?? 1)) * partnerHeightMul
        );
      } else {
        const snapPose = resolveSceneCharacterPlacement(st.background.id, true, 'right', st.duet?.partnerAction);
        partnerRig.root.position.set(snapPose.x, snapPose.y, snapPose.z);
        partnerRig.root.rotation.y = snapPose.rotY;
        partnerRig.root.scale.setScalar(partnerHeightMul);
      }
      partnerRig.root.userData.actorRole = 'partner';

      if (partnerRigRef.current) {
        scene.remove(partnerRigRef.current.root);
        partnerRigRef.current.dispose();
      }
      partnerRigRef.current = partnerRig;
      scene.add(partnerRig.root);
    };

    void mountPartner();

    return () => {
      cancelled = true;
    };
  }, [duet?.enabled, duet?.partnerCharacterId, partnerAppearanceKey, qualityMode]);

  // Mount & sync Extra Story Mode character rigs (3rd, 4th, 5th, 6th actors)
  const extraActorsRigKey = (extraActors ?? [])
    .map((a) => `${a.id}:${a.characterId}:${a.realOutfitId ?? 'default'}`)
    .join('|');
  useEffect(() => {
    const scene = sceneRef.current;
    if (!scene) return;
    const list = extraActors ?? [];
    const wantedIds = new Set(list.map((a) => a.id));

    // Remove deleted extra actors
    extraRigsRef.current.forEach((rig, id) => {
      if (!wantedIds.has(id)) {
        scene.remove(rig.root);
        rig.dispose();
        extraRigsRef.current.delete(id);
      }
    });

    if (list.length === 0) return;

    let cancelled = false;
    const isSoftware = detectSoftwareWebGL();
    const mountExtras = async () => {
      for (const extra of list) {
        const rigKey = `${extra.characterId}:${extra.realOutfitId ?? 'default'}`;
        const existing = extraRigsRef.current.get(extra.id);
        if (existing && existing.root.userData.rigKey === rigKey) continue;
        if (existing) {
          scene.remove(existing.root);
          existing.dispose();
          extraRigsRef.current.delete(extra.id);
        }
        const baseChar = getCharacterById(extra.characterId);
        const effChar = applyAppearanceOverride(
          baseChar,
          extra.realOutfitId && extra.realOutfitId !== 'default'
            ? { realOutfitId: extra.realOutfitId }
            : null
        );
        let nextRig: TalkingRigHandle;
        if (effChar.glbUrl) {
          nextRig = await loadCustomGlbCharacter(effChar.glbUrl).catch(() =>
            buildTalkingCharacter(effChar, isSoftware)
          );
        } else {
          nextRig = buildTalkingCharacter(effChar, isSoftware);
        }
        if (cancelled) {
          nextRig.dispose();
          return;
        }
        nextRig.root.userData.extraActorId = extra.id;
        nextRig.root.userData.rigKey = rigKey;
        const hMul = getRigHeightScale(nextRig.root);
        nextRig.root.position.set(extra.placement.x, extra.placement.y ?? 0, extra.placement.z);
        nextRig.root.rotation.y = extra.placement.rotY;
        nextRig.root.scale.setScalar(Math.max(0.45, Math.min(2.0, extra.placement.scale ?? 1)) * hMul);
        extraRigsRef.current.set(extra.id, nextRig);
        scene.add(nextRig.root);
      }
    };
    void mountExtras();
    return () => {
      cancelled = true;
    };
  }, [extraActorsRigKey, qualityMode]);

  // Re-engage smooth camera framing when user picks a new Aspect Ratio, Camera Shot, Action, Scene, or Duet mode
  useEffect(() => {
    userOrbitingRef.current = false;
  }, [aspectRatio, cameraShot, action, duet?.enabled, background.id]);

  return (
    <div
      ref={containerRef}
      className={`relative overflow-hidden rounded-2xl border border-slate-200/80 select-none ${
        fitFrame && !compact
          ? aspectRatio === '9:16'
            ? 'mx-auto aspect-[9/16] w-full max-w-[300px] sm:max-w-[320px]'
            : aspectRatio === '1:1'
              ? 'mx-auto aspect-square w-full max-w-[440px]'
              : 'mx-auto aspect-video w-full'
          : `w-full ${
              stageClassName ||
              (compact ? 'h-[320px] sm:h-[380px]' : 'h-[390px] sm:h-[470px] lg:h-[520px]')
            }`
      }`}
      style={
        background.type === 'transparent'
          ? {
              backgroundImage:
                'linear-gradient(45deg, #E2E8F0 25%, transparent 25%), linear-gradient(-45deg, #E2E8F0 25%, transparent 25%), linear-gradient(45deg, transparent 75%, #E2E8F0 75%), linear-gradient(-45deg, transparent 75%, #E2E8F0 75%)',
              backgroundSize: '20px 20px',
              backgroundPosition: '0 0, 0 10px, 10px -10px, -10px 0px',
              backgroundColor: '#F8FAFC',
            }
          : { backgroundColor: '#0F172A' }
      }
    >
      {/* Background & WebGL Wrapper for synchronized Color Filter + Camera Shake/Punch Zoom */}
      <div ref={stageTransformRef} className="absolute inset-0 h-full w-full will-change-transform">
        {/* Procedural Background Canvas */}
        <canvas
          ref={bgCanvasRef}
          className="pointer-events-none absolute inset-0 h-full w-full object-cover"
        />

        {/* Dedicated Isolated WebGL Mount Container */}
        <div
          ref={webglMountRef}
          className="absolute inset-0 h-full w-full cursor-grab active:cursor-grabbing"
        />
      </div>

      {/* Synchronized Particle VFX + Viral Overlay + Subtitles + Channel Branding Canvas */}
      <canvas
        ref={overlayCanvasRef}
        className="pointer-events-none absolute inset-0 z-10 h-full w-full"
      />

      {/* Live Export Safe-Frame Guide when preview box is wider than 9:16 / 1:1 export */}
      {!compact && (() => {
        const targetAspect = aspectRatio === '9:16' ? 9 / 16 : aspectRatio === '1:1' ? 1 : 16 / 9;
        if (stageAspect <= targetAspect + 0.04) return null;
        const sidePct = Math.max(0, Math.min(38, ((1 - targetAspect / stageAspect) / 2) * 100));
        return (
          <div className="pointer-events-none absolute inset-0 z-10" aria-hidden="true">
            <div
              className="absolute inset-y-0 left-0 border-r border-dashed border-white/55 bg-slate-950/32"
              style={{ width: `${sidePct}%` }}
            />
            <div
              className="absolute inset-y-0 right-0 border-l border-dashed border-white/55 bg-slate-950/32"
              style={{ width: `${sidePct}%` }}
            />
          </div>
        );
      })()}

      {/* Subtle Framing Guide Overlay in Studio Mode (Mobile-safe truncation) */}
      {!compact && (
        <div className="pointer-events-none absolute top-3 left-3 z-10 flex max-w-[calc(100%-64px)] items-center gap-1.5 overflow-hidden rounded-lg bg-slate-950/75 px-2.5 py-1.5 text-[11px] font-medium text-white sm:gap-2 sm:px-3 sm:text-xs">
          <span className="truncate">
            {duet?.enabled
              ? `${character.name} vs ${getCharacterById(duet.partnerCharacterId).name}`
              : character.name}
          </span>
          <span aria-hidden="true" className="hidden text-slate-400 sm:inline">
            ·
          </span>
          <span className="hidden shrink-0 text-slate-300 sm:inline">
            {duet?.enabled ? 'Duet' : character.emotionLabel}
          </span>
          <span aria-hidden="true" className="text-slate-400">
            ·
          </span>
          <span className="font-mono-tabular shrink-0 text-slate-300">{aspectRatio}</span>
          {isPlaying && (
            <>
              <span aria-hidden="true" className="hidden text-slate-400 sm:inline">
                ·
              </span>
              <span className="font-mono-tabular hidden shrink-0 text-amber-300 sm:inline">
                Lip: {activeVisemeLabel}
              </span>
            </>
          )}
        </div>
      )}

      {/* Reset Camera Control (No backdrop-blur over WebGL) */}
      <button
        type="button"
        onClick={resetCamera}
        title="Reset 3D camera"
        aria-label="Reset 3D camera"
        className="absolute top-3 right-3 z-10 flex h-10 w-10 items-center justify-center rounded-lg bg-slate-950/75 text-white transition-colors hover:bg-slate-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
      >
        <RotateCcw className="h-4 w-4" />
      </button>

      {/* Non-blocking 3D model fallback diagnostic */}
      {modelNotice && !webglError && (
        <div className="pointer-events-none absolute right-3 bottom-3 left-3 z-10 rounded-lg bg-amber-950/85 px-3 py-1.5 text-center text-xs font-medium text-amber-100">
          {modelNotice}
        </div>
      )}

      {/* WebGL Failure Graceful Fallback */}
      {webglError && (
        <div className="absolute inset-0 z-20 flex flex-col items-center justify-center bg-slate-900/95 p-6 text-center text-white">
          <AlertTriangle className="mb-3 h-8 w-8 text-amber-400" />
          <p className="text-sm font-semibold">{webglError}</p>
          <p className="mt-1 max-w-xs text-xs text-slate-300">
            Switch to Low Power mode in the studio toolbar or reload the page to retry WebGL.
          </p>
        </div>
      )}
    </div>
  );
};
