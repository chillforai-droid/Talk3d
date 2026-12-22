import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import {
  Crown,
  Download,
  Film,
  FlipHorizontal2,
  Lock,
  Pause,
  Play,
  RotateCcw,
  Sparkles,
  Trash2,
  Upload,
  Video,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import {
  BACKGROUND_PRESETS,
  CHARACTERS,
  customRigToCharacterConfig,
  isSubscriptionActive,
} from '../config/appConfig';
import type {
  AspectRatio,
  CameraShotType,
  CharacterConfig,
  CreditWalletState,
  CustomRigModel,
  ReactionType,
  VisemeFrame,
} from '../types/talk3d';
import { buildTalkingCharacter, type TalkingRigHandle } from '../engine/characterRig';
import { loadCustomGlbCharacter } from '../engine/gltfCharacterAdapter';
import { createSceneEnvironment3D } from '../engine/sceneEnvironment3D';
import { createSceneBackgroundTexture } from '../engine/stageBackground';
import { computeCameraShotPose } from '../engine/actionAnimator';
import { createRestVisemes, sampleVisemeTimeline } from '../engine/lipSyncEngine';
import { createResilientWebGLRenderer, detectSoftwareWebGL } from '../engine/webglDetect';
import { disposeThumbnailRenderer } from '../engine/thumbnailRenderer';
import {
  createDemoMotionClip,
  sampleMotionClip,
  type ExtractedMotionClip,
  type MotionStyleType,
  type PoseLandmarkPoint,
} from '../engine/motionRetargeter';
import {
  extractAudioVisemesFromVideo,
  extractMotionFromVideo,
} from '../engine/videoPoseExtractor';
import {
  deleteMotionClip,
  loadSavedMotionClips,
  saveMotionClip,
} from '../engine/motionClipStore';

interface MotionMimicViewProps {
  customModels: CustomRigModel[];
  remoteModels?: CharacterConfig[];
  wallet: CreditWalletState | null;
  onOpenPlans: () => void;
  onOpenStudio?: (char: CharacterConfig) => void;
}

const SKELETON_EDGES: Array<[number, number]> = [
  [11, 12], [11, 13], [13, 15], [12, 14], [14, 16],
  [11, 23], [12, 24], [23, 24],
  [23, 25], [25, 27], [24, 26], [26, 28],
  [7, 0], [8, 0],
];

const ASPECT_OPTIONS: Array<{ id: AspectRatio; label: string; w: number; h: number }> = [
  { id: '9:16', label: '9:16 Reels', w: 720, h: 1280 },
  { id: '1:1', label: '1:1 Square', w: 720, h: 720 },
  { id: '16:9', label: '16:9 YouTube', w: 1280, h: 720 },
];

const REACTION_CHIPS: Array<{ id: ReactionType; label: string }> = [
  { id: 'funny', label: 'Happy' },
  { id: 'laughing', label: 'Laughing' },
  { id: 'party', label: 'Party' },
  { id: 'shocked', label: 'Shocked' },
  { id: 'angry', label: 'Angry' },
  { id: 'sad', label: 'Sad' },
];

function drawSkeletonOverlay(
  canvas: HTMLCanvasElement | null,
  landmarks: PoseLandmarkPoint[] | null,
  mirrorX: boolean
) {
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  if (!landmarks || landmarks.length < 25) return;

  const px = (lm: PoseLandmarkPoint) => (mirrorX ? 1 - lm.x : lm.x) * canvas.width;
  const py = (lm: PoseLandmarkPoint) => lm.y * canvas.height;

  ctx.lineWidth = 3;
  ctx.strokeStyle = '#FF4D3D';
  ctx.lineCap = 'round';
  for (const [a, b] of SKELETON_EDGES) {
    const la = landmarks[a];
    const lb = landmarks[b];
    if (!la || !lb) continue;
    if ((la.visibility ?? 1) < 0.25 || (lb.visibility ?? 1) < 0.25) continue;
    ctx.beginPath();
    ctx.moveTo(px(la), py(la));
    ctx.lineTo(px(lb), py(lb));
    ctx.stroke();
  }

  ctx.fillStyle = '#FFFFFF';
  ctx.strokeStyle = '#111827';
  ctx.lineWidth = 1.5;
  for (const idx of [0, 11, 12, 13, 14, 15, 16, 23, 24, 25, 26, 27, 28]) {
    const lm = landmarks[idx];
    if (!lm || (lm.visibility ?? 1) < 0.25) continue;
    ctx.beginPath();
    ctx.arc(px(lm), py(lm), 4, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }
}

export const MotionMimicView: React.FC<MotionMimicViewProps> = ({
  customModels,
  remoteModels = [],
  wallet,
  onOpenPlans,
}) => {
  const isSubscribed = isSubscriptionActive(wallet);

  const allCharacters = useMemo(() => {
    const customs = customModels.map((m) => customRigToCharacterConfig(m));
    return [...customs, ...remoteModels, ...CHARACTERS];
  }, [customModels, remoteModels]);

  const demoDance = useMemo(() => createDemoMotionClip('dance'), []);
  const demoActing = useMemo(() => createDemoMotionClip('acting'), []);

  const [selectedCharId, setSelectedCharId] = useState<string>(() => {
    const aarav = CHARACTERS.find((c) => c.id === 'aarav-boy' || c.archetype === 'aarav');
    return aarav?.id || CHARACTERS[0].id;
  });
  const selectedChar = useMemo(
    () => allCharacters.find((c) => c.id === selectedCharId) ?? allCharacters[0],
    [allCharacters, selectedCharId]
  );

  const [backgroundId, setBackgroundId] = useState<string>(
    () => BACKGROUND_PRESETS[0]?.id ?? 'cartoon-studio'
  );
  const [cameraShot, setCameraShot] = useState<CameraShotType>('fullbody');
  const [aspectRatio, setAspectRatio] = useState<AspectRatio>('9:16');
  const [reaction, setReaction] = useState<ReactionType>('party');
  const [motionType, setMotionType] = useState<MotionStyleType>('dance');
  const [mirrorX, setMirrorX] = useState<boolean>(false);
  const [smoothing, setSmoothing] = useState<number>(0.42);
  const [motionStrength, setMotionStrength] = useState<number>(1.0);
  const [playbackSpeed, setPlaybackSpeed] = useState<number>(1.0);
  const [loop, setLoop] = useState<boolean>(true);
  const [isPlaying, setIsPlaying] = useState<boolean>(true);
  const [playTimeSec, setPlayTimeSec] = useState<number>(0);
  const [useVideoAudio, setUseVideoAudio] = useState<boolean>(true);

  const [activeClip, setActiveClip] = useState<ExtractedMotionClip>(demoDance);
  const [savedClips, setSavedClips] = useState<ExtractedMotionClip[]>([]);

  const [uploadedFile, setUploadedFile] = useState<File | null>(null);
  const [uploadedVideoUrl, setUploadedVideoUrl] = useState<string | null>(null);
  const [uploadedDuration, setUploadedDuration] = useState<number>(0);
  const [clipNameInput, setClipNameInput] = useState<string>('');
  const [trimStartSec, setTrimStartSec] = useState<number>(0);
  const [trimLengthSec, setTrimLengthSec] = useState<number>(15);

  const [processing, setProcessing] = useState<boolean>(false);
  const [processPct, setProcessPct] = useState<number>(0);
  const [processStage, setProcessStage] = useState<string>('');
  const [processError, setProcessError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const [audioVisemes, setAudioVisemes] = useState<VisemeFrame[] | null>(null);
  const [decodedAudioBuffer, setDecodedAudioBuffer] = useState<AudioBuffer | null>(null);

  const [exporting, setExporting] = useState<boolean>(false);
  const [exportPct, setExportPct] = useState<number>(0);
  const [exportNotice, setExportNotice] = useState<string | null>(null);

  const [showSubPrompt, setShowSubPrompt] = useState<boolean>(false);
  const [sceneVersion, setSceneVersion] = useState<number>(0);
  const [rigLoading, setRigLoading] = useState<boolean>(false);
  const [webglError, setWebglError] = useState<string | null>(null);
  const [videoError, setVideoError] = useState<string | null>(null);
  const [videoLoaded, setVideoLoaded] = useState<boolean>(false);

  const stageHostRef = useRef<HTMLDivElement | null>(null);
  const activeVideoUrlRef = useRef<string | null>(null);
  const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
  const sceneRef = useRef<THREE.Scene | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const rigRef = useRef<TalkingRigHandle | null>(null);
  const envRef = useRef<ReturnType<typeof createSceneEnvironment3D> | null>(null);
  const bgTexRef = useRef<THREE.Texture | null>(null);
  const videoPreviewRef = useRef<HTMLVideoElement | null>(null);
  const skeletonCanvasRef = useRef<HTMLCanvasElement | null>(null);

  const stateRef = useRef({
    activeClip,
    isPlaying,
    loop,
    playbackSpeed,
    backgroundId,
    cameraShot,
    aspectRatio,
    reaction,
    audioVisemes,
    uploadedVideoUrl,
    trimStartSec,
    playTimeSec: 0,
  });

  stateRef.current.activeClip = activeClip;
  stateRef.current.isPlaying = isPlaying;
  stateRef.current.loop = loop;
  stateRef.current.playbackSpeed = playbackSpeed;
  stateRef.current.backgroundId = backgroundId;
  stateRef.current.cameraShot = cameraShot;
  stateRef.current.aspectRatio = aspectRatio;
  stateRef.current.reaction = reaction;
  stateRef.current.audioVisemes = audioVisemes;
  stateRef.current.uploadedVideoUrl = uploadedVideoUrl;
  stateRef.current.trimStartSec = trimStartSec;

  // Load saved custom motion clips from IndexedDB
  useEffect(() => {
    void loadSavedMotionClips().then(setSavedClips);
  }, []);

  // Only revoke active blob URL and cancel pose tracking on true unmount
  useEffect(() => {
    return () => {
      abortRef.current?.abort();
      if (activeVideoUrlRef.current) {
        URL.revokeObjectURL(activeVideoUrlRef.current);
        activeVideoUrlRef.current = null;
      }
    };
  }, []);

  // Initialize Three.js WebGL stage ONCE (never tear down when uploading video or scrubbing)
  useEffect(() => {
    const host = stageHostRef.current;
    if (!host) return;

    disposeThumbnailRenderer();
    const isSwGl = detectSoftwareWebGL();
    const createdRenderer = createResilientWebGLRenderer({
      antialias: !isSwGl,
      alpha: false,
      preserveDrawingBuffer: true,
      powerPreference: 'default',
    });
    if (!createdRenderer) {
      setWebglError('3D WebGL preview is unavailable in this browser. Try Chrome or enable hardware acceleration.');
      return;
    }
    const renderer: THREE.WebGLRenderer = createdRenderer;
    setWebglError(null);

    const initW = Math.max(240, host.clientWidth || 340);
    const initH = Math.max(300, host.clientHeight || 480);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.12;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, isSwGl ? 1 : 2));
    renderer.setSize(initW, initH, false);
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.style.display = 'block';
    const onContextLost = (ev: Event) => {
      ev.preventDefault();
      setWebglError('3D preview paused (browser freed GPU memory). Tap Reload below to resume.');
    };
    const onContextRestored = () => {
      setWebglError(null);
      setSceneVersion((v) => v + 1);
    };
    renderer.domElement.addEventListener('webglcontextlost', onContextLost, false);
    renderer.domElement.addEventListener('webglcontextrestored', onContextRestored, false);
    host.appendChild(renderer.domElement);
    rendererRef.current = renderer;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#334155');
    sceneRef.current = scene;

    const camera = new THREE.PerspectiveCamera(34, initW / Math.max(1, initH), 0.1, 60);
    camera.position.set(0, 1.18, 4.4);
    camera.lookAt(0, 1.0, 0);
    cameraRef.current = camera;

    // Procedural Studio RoomEnvironment reflections (keeps dark hair, jackets, eyes & metals crisp)
    const pmrem = new THREE.PMREMGenerator(renderer);
    const roomEnv = new RoomEnvironment();
    const envTex = pmrem.fromScene(roomEnv, 0.04).texture;
    roomEnv.dispose();
    scene.environment = envTex;
    pmrem.dispose();

    // Bright, flattering 3-point warm/cool studio lighting matching TalkingStage3D
    const hemi = new THREE.HemisphereLight('#E0F2FE', '#334155', 0.95);
    scene.add(hemi);
    const key = new THREE.DirectionalLight('#FFF4E6', 1.9);
    key.position.set(2.4, 3.6, 3.8);
    scene.add(key);
    const fill = new THREE.DirectionalLight('#FFE4E6', 0.6);
    fill.position.set(-2.2, 1.3, 2.8);
    scene.add(fill);
    const rim = new THREE.DirectionalLight('#93C5FD', 1.15);
    rim.position.set(-2.6, 2.5, -2.5);
    scene.add(rim);

    // Subtle ground disc
    const floorGeo = new THREE.CircleGeometry(3.2, 48);
    const floorMat = new THREE.MeshStandardMaterial({
      color: '#0F172A',
      roughness: 0.85,
      metalness: 0.05,
      transparent: true,
      opacity: 0.24,
    });
    const floor = new THREE.Mesh(floorGeo, floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -0.005;
    scene.add(floor);

    const env = createSceneEnvironment3D(scene);
    envRef.current = env;

    // Signal background & character effects that scene is ready
    setSceneVersion((v) => v + 1);

    const resizeObserver = new ResizeObserver(() => {
      if (!host || !rendererRef.current || !cameraRef.current) return;
      const w = Math.max(180, host.clientWidth);
      const h = Math.max(220, host.clientHeight);
      rendererRef.current.setSize(w, h, false);
      cameraRef.current.aspect = w / h;
      cameraRef.current.updateProjectionMatrix();
    });
    resizeObserver.observe(host);

    let rafId = 0;
    let lastMs = performance.now();
    let uiTickMs = 0;
    const restVisemes = createRestVisemes();

    const animate = (nowMs: number) => {
      rafId = requestAnimationFrame(animate);
      const dt = Math.min(0.05, Math.max(0.001, (nowMs - lastMs) / 1000));
      lastMs = nowMs;

      const s = stateRef.current;
      const dur = Math.max(0.2, s.activeClip.durationSec || 1);
      if (s.isPlaying) {
        s.playTimeSec += dt * s.playbackSpeed;
        if (s.loop) {
          s.playTimeSec %= dur;
        } else if (s.playTimeSec > dur) {
          s.playTimeSec = dur;
          setIsPlaying(false);
        }
      }

      if (nowMs - uiTickMs > 85) {
        uiTickMs = nowMs;
        setPlayTimeSec(s.playTimeSec);
      }

      // Sync side-by-side uploaded video preview softly when clip comes from uploaded video
      const vp = videoPreviewRef.current;
      if (vp && !s.activeClip.isDemo && s.uploadedVideoUrl && vp.readyState >= 1) {
        const targetVidTime = s.playTimeSec + s.trimStartSec;
        if (Math.abs(vp.currentTime - targetVidTime) > 0.28) {
          try {
            vp.currentTime = Math.min(Math.max(0, targetVidTime), Math.max(0, (vp.duration || 1) - 0.05));
          } catch {
            // Ignore seek race
          }
        }
      }

      const sampledPose = sampleMotionClip(s.activeClip, s.playTimeSec, s.loop);
      const visFrame =
        s.audioVisemes && !s.activeClip.isDemo
          ? sampleVisemeTimeline(s.audioVisemes, s.playTimeSec)
          : null;

      envRef.current?.update(s.backgroundId, s.playTimeSec, false);

      if (rigRef.current) {
        rigRef.current.update(
          {
            timeSec: s.playTimeSec,
            isSpeaking: Boolean(visFrame?.isSpeech),
            energy: visFrame?.energy ?? 0.08,
            onsetStrength: visFrame?.onsetStrength ?? 0,
            visemes: visFrame?.weights ?? restVisemes,
            reaction: s.reaction,
            action: 'stand',
            backgroundId: s.backgroundId,
            hideStool: true,
            customPoseOverride: sampledPose,
          },
          dt
        );
      }

      const camTarget = computeCameraShotPose(
        s.cameraShot,
        s.aspectRatio,
        'dance',
        s.playTimeSec
      );
      camera.position.x = THREE.MathUtils.damp(camera.position.x, camTarget.posX, 8, dt);
      camera.position.y = THREE.MathUtils.damp(camera.position.y, camTarget.posY, 8, dt);
      camera.position.z = THREE.MathUtils.damp(camera.position.z, camTarget.posZ, 8, dt);
      camera.lookAt(0, camTarget.targetY, 0);

      renderer.render(scene, camera);
    };

    rafId = requestAnimationFrame(animate);

    return () => {
      cancelAnimationFrame(rafId);
      resizeObserver.disconnect();
      rigRef.current?.dispose();
      rigRef.current = null;
      env.dispose();
      envRef.current = null;
      bgTexRef.current?.dispose();
      bgTexRef.current = null;
      floorGeo.dispose();
      floorMat.dispose();
      envTex.dispose();
      scene.environment = null;
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost, false);
      renderer.domElement.removeEventListener('webglcontextrestored', onContextRestored, false);
      renderer.dispose();
      if (renderer.domElement.parentNode === host) {
        host.removeChild(renderer.domElement);
      }
      rendererRef.current = null;
    };
  }, []);

  // Update background texture when backgroundId or scene mount changes
  useEffect(() => {
    const scene = sceneRef.current;
    if (!scene) return;
    const preset =
      BACKGROUND_PRESETS.find((b) => b.id === backgroundId) ?? BACKGROUND_PRESETS[0];
    const tex = createSceneBackgroundTexture(preset, 768, 768);
    if (bgTexRef.current) {
      bgTexRef.current.dispose();
      bgTexRef.current = null;
    }
    if (tex) {
      bgTexRef.current = tex;
      scene.background = tex;
    } else {
      scene.background = new THREE.Color('#334155');
    }
  }, [backgroundId, sceneVersion]);

  // Mount selected 3D character rig seamlessly (instant procedural rig first, then upgrade to GLB when ready)
  useEffect(() => {
    const scene = sceneRef.current;
    if (!scene) return;
    let cancelled = false;
    const isSwGl = detectSoftwareWebGL();

    const mountRig = (next: TalkingRigHandle) => {
      if (cancelled) {
        next.dispose();
        return;
      }
      if (rigRef.current) {
        scene.remove(rigRef.current.root);
        rigRef.current.dispose();
      }
      rigRef.current = next;
      scene.add(next.root);
    };

    // Always show the crisp, properly-aligned procedural character rig (matches Home cards!).
    // Only load external GLB files for user-uploaded custom GLB rigs, not built-in star rigs.
    const isExternalGlb = Boolean(selectedChar.glbUrl && !selectedChar.glbUrl.startsWith('/models/'));
    try {
      mountRig(buildTalkingCharacter(selectedChar, isSwGl));
      setRigLoading(isExternalGlb);
    } catch {
      setRigLoading(isExternalGlb);
    }

    if (isExternalGlb && selectedChar.glbUrl) {
      loadCustomGlbCharacter(selectedChar.glbUrl)
        .then((glbRig) => {
          if (!cancelled) {
            mountRig(glbRig);
            setRigLoading(false);
          } else {
            glbRig.dispose();
          }
        })
        .catch(() => {
          if (!cancelled) setRigLoading(false);
        });
    } else {
      setRigLoading(false);
    }

    return () => {
      cancelled = true;
    };
  }, [selectedChar, sceneVersion]);

  const handleVideoFileSelect = (file: File | null) => {
    if (!file) return;
    setProcessError(null);
    setExportNotice(null);
    setVideoError(null);
    setVideoLoaded(false);

    if (activeVideoUrlRef.current) {
      const prev = activeVideoUrlRef.current;
      // Delay revocation slightly so any in-flight <video> swap finishes cleanly
      window.setTimeout(() => URL.revokeObjectURL(prev), 1500);
    }
    const nextUrl = URL.createObjectURL(file);
    activeVideoUrlRef.current = nextUrl;

    setUploadedFile(file);
    setUploadedVideoUrl(nextUrl);
    setClipNameInput(file.name.replace(/\.[^.]+$/, '').slice(0, 40));
    setTrimStartSec(0);
    setAudioVisemes(null);
    setDecodedAudioBuffer(null);
    drawSkeletonOverlay(skeletonCanvasRef.current, null, mirrorX);
  };

  const handleProcessVideo = async () => {
    if (!uploadedFile) {
      setProcessError('Please upload a dance or acting video first.');
      return;
    }

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setProcessing(true);
    setProcessPct(2);
    setProcessStage('Preparing AI Pose Tracker...');
    setProcessError(null);
    setShowSubPrompt(false);

    try {
      const [clip, audioRes] = await Promise.all([
        extractMotionFromVideo({
          file: uploadedFile,
          clipName: clipNameInput || 'My Dance Motion',
          motionType,
          mirrorX,
          startSec: trimStartSec,
          maxDurationSec: trimLengthSec,
          sampleFps: 15,
          smoothing,
          motionStrength,
          signal: controller.signal,
          onProgress: (p) => {
            setProcessPct(p.pct);
            setProcessStage(p.stage);
          },
          onPreviewLandmarks: (lm) => {
            drawSkeletonOverlay(skeletonCanvasRef.current, lm, mirrorX);
          },
        }),
        useVideoAudio
          ? extractAudioVisemesFromVideo(uploadedFile)
          : Promise.resolve({ timeline: null, buffer: null }),
      ]);

      await saveMotionClip(clip);
      const updated = await loadSavedMotionClips();
      setSavedClips(updated);
      setAudioVisemes(audioRes.timeline);
      setDecodedAudioBuffer(audioRes.buffer);
      setActiveClip(clip);
      stateRef.current.playTimeSec = 0;
      setPlayTimeSec(0);
      setIsPlaying(true);
      setProcessStage('Done! Previewing on your 3D model.');
      drawSkeletonOverlay(skeletonCanvasRef.current, null, mirrorX);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Motion extraction failed.';
      if (msg !== 'Processing cancelled.') {
        setProcessError(msg);
      }
    } finally {
      setProcessing(false);
    }
  };

  const handleExportVideo = async () => {
    if (!isSubscribed) {
      setShowSubPrompt(true);
      return;
    }
    const renderer = rendererRef.current;
    if (!renderer || typeof MediaRecorder === 'undefined') {
      setExportNotice('Your browser does not support direct video recording. Try Chrome or Edge.');
      return;
    }

    setExporting(true);
    setExportPct(0);
    setExportNotice(null);

    const prevPlaying = isPlaying;
    const prevLoop = loop;
    setIsPlaying(true);
    setLoop(false);
    stateRef.current.playTimeSec = 0;
    setPlayTimeSec(0);

    let audioCtx: AudioContext | null = null;
    let audioSource: AudioBufferSourceNode | null = null;

    try {
      const canvas = renderer.domElement;
      const canvasStream = canvas.captureStream(30);
      const tracks: MediaStreamTrack[] = [...canvasStream.getVideoTracks()];

      // Attach original video audio when available & enabled
      if (useVideoAudio && decodedAudioBuffer && !activeClip.isDemo) {
        try {
          audioCtx = new AudioContext();
          const dest = audioCtx.createMediaStreamDestination();
          audioSource = audioCtx.createBufferSource();
          audioSource.buffer = decodedAudioBuffer;
          audioSource.connect(dest);
          const offset = Math.min(trimStartSec, Math.max(0, decodedAudioBuffer.duration - 0.1));
          audioSource.start(0, offset, activeClip.durationSec);
          tracks.push(...dest.stream.getAudioTracks());
        } catch {
          // Proceed video-only if audio graph fails
        }
      }

      const combinedStream = new MediaStream(tracks);
      const mimeType = MediaRecorder.isTypeSupported('video/mp4')
        ? 'video/mp4'
        : MediaRecorder.isTypeSupported('video/webm;codecs=vp9,opus')
          ? 'video/webm;codecs=vp9,opus'
          : 'video/webm';

      const recorder = new MediaRecorder(combinedStream, {
        mimeType,
        videoBitsPerSecond: 4_500_000,
      });

      const chunks: BlobPart[] = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) chunks.push(ev.data);
      };

      const donePromise = new Promise<Blob>((resolve) => {
        recorder.onstop = () => resolve(new Blob(chunks, { type: mimeType }));
      });

      recorder.start(200);
      const totalMs = Math.max(800, Math.round(activeClip.durationSec * 1000));
      const startMs = performance.now();

      await new Promise<void>((resolve) => {
        const tick = () => {
          const elapsed = performance.now() - startMs;
          setExportPct(Math.min(99, Math.round((elapsed / totalMs) * 100)));
          if (elapsed >= totalMs) {
            resolve();
            return;
          }
          window.setTimeout(tick, 120);
        };
        tick();
      });

      recorder.stop();
      const blob = await donePromise;
      const ext = mimeType.includes('mp4') ? 'mp4' : 'webm';
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `talk3d-${selectedChar.id}-${activeClip.motionType}.${ext}`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      window.setTimeout(() => URL.revokeObjectURL(url), 4000);

      setExportPct(100);
      setExportNotice(`Exported ${ext.toUpperCase()} (${Math.round(blob.size / 1024)} KB) successfully!`);
    } catch (err) {
      setExportNotice(err instanceof Error ? err.message : 'Export failed.');
    } finally {
      try {
        audioSource?.stop();
        await audioCtx?.close();
      } catch {
        // Ignore
      }
      setExporting(false);
      setIsPlaying(prevPlaying);
      setLoop(prevLoop);
    }
  };

  const handleDeleteSaved = async (id: string) => {
    await deleteMotionClip(id);
    const next = await loadSavedMotionClips();
    setSavedClips(next);
    if (activeClip.id === id) {
      setActiveClip(demoDance);
    }
  };

  const aspectClass =
    aspectRatio === '9:16'
      ? 'aspect-[9/16] max-h-[520px] mx-auto'
      : aspectRatio === '1:1'
        ? 'aspect-square max-h-[480px] mx-auto'
        : 'aspect-video w-full';

  const clipDuration = Math.max(0.2, activeClip.durationSec || 1);

  return (
    <div className="mx-auto w-full max-w-7xl overflow-x-clip px-4 pt-6 pb-28 sm:px-6 sm:pt-8 lg:px-8 lg:pb-16">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-bold tracking-wide text-[#FF4D3D] uppercase">
            On-Device AI Motion Mimic · Free Preview
          </p>
          <h1 className="mt-1 font-display text-2xl font-extrabold tracking-tight text-slate-900 sm:text-3xl dark:text-white">
            Video to 3D Dance &amp; Acting Mimic
          </h1>
          <p className="mt-1 max-w-2xl text-xs leading-relaxed text-slate-600 sm:text-sm dark:text-slate-300">
            Upload any front-facing dance or acting video—AI tracks the body right inside your
            browser so any of our {allCharacters.length} 3D models mimics the exact moves. Upload,
            process &amp; preview freely; subscribe only when you want to download HD video.
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {isSubscribed ? (
            <span className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-50 border border-emerald-200 px-3 py-2 text-xs font-bold text-emerald-700 dark:bg-emerald-500/10 dark:border-emerald-500/30 dark:text-emerald-300">
              <Crown className="h-3.5 w-3.5" />
              Pro Unlocked
            </span>
          ) : (
            <button
              type="button"
              onClick={onOpenPlans}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-slate-900 px-4 text-xs font-bold text-white hover:bg-slate-800 dark:bg-[#7C3AED] dark:hover:bg-[#6D28D9]"
            >
              <Crown className="h-3.5 w-3.5 text-[#FF4D3D]" />
              Export Plans (₹299/mo)
            </button>
          )}
        </div>
      </div>

      {/* Subscription Plan Purchase Modal (shown when free user clicks Download/Export) */}
      {showSubPrompt && !isSubscribed && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="motion-sub-modal-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs"
        >
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl dark:border-slate-800/80 dark:bg-[#131B31]">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#FF4D3D]/10 text-[#FF4D3D]">
                  <Crown className="h-5 w-5" />
                </span>
                <div>
                  <h2 id="motion-sub-modal-title" className="text-base font-extrabold text-slate-900 dark:text-white">
                    HD Download के लिए Plan चुनें
                  </h2>
                  <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                    Creator Subscription · Starting ₹299/month
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowSubPrompt(false)}
                aria-label="Close subscription dialog"
                className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 text-slate-500 hover:bg-slate-50 dark:border-slate-800/80 dark:text-slate-400 dark:hover:bg-[#18223D]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="mt-3 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
              आप किसी भी वीडियो को <strong>free में upload, process और 3D model पर live preview</strong>{' '}
              कर सकते हैं। तैयार हुए वीडियो को HD (MP4/WebM) में बिना watermark download करने के लिए
              Creator Plan activate करें।
            </p>
            <div className="mt-5 flex flex-col gap-2 sm:flex-row">
              <button
                type="button"
                onClick={() => {
                  setShowSubPrompt(false);
                  onOpenPlans();
                }}
                className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#FF4D3D] px-4 text-xs font-extrabold text-white hover:bg-[#EA3E2E]"
              >
                <Crown className="h-4 w-4" />
                View Plans &amp; Subscribe
              </button>
              <button
                type="button"
                onClick={() => setShowSubPrompt(false)}
                className="inline-flex min-h-[44px] items-center justify-center rounded-xl border border-slate-200 bg-white px-4 text-xs font-bold text-slate-700 hover:bg-slate-50 dark:border-slate-800/80 dark:bg-[#131B31] dark:text-slate-200 dark:hover:bg-[#18223D]"
              >
                Continue Preview
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Main Layout */}
      <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left: Live 3D Stage + Playback + Video Reference */}
        <div className="space-y-4 lg:col-span-7">
          <div className="rounded-2xl border border-slate-200 bg-white p-3 sm:p-4 dark:border-slate-800/80 dark:bg-[#131B31]">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="text-xs font-extrabold text-slate-900 dark:text-white">
                  {selectedChar.name}
                </span>
                <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-600 dark:bg-[#18223D] dark:text-slate-300">
                  {activeClip.name}
                </span>
              </div>
              <div className="flex items-center gap-1.5">
                {ASPECT_OPTIONS.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setAspectRatio(opt.id)}
                    className={`rounded-lg px-2.5 py-1 text-[11px] font-bold transition-colors ${
                      aspectRatio === opt.id
                        ? 'bg-slate-900 text-white dark:bg-[#7C3AED]'
                        : 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-800/80 dark:bg-[#131B31] dark:text-slate-300 dark:hover:bg-[#18223D]'
                    }`}
                  >
                    {opt.id}
                  </button>
                ))}
              </div>
            </div>

            {/* WebGL 3D Canvas (isolated host layer so React overlays never touch canvas DOM) */}
            <div
              className={`relative min-h-[340px] w-full overflow-hidden rounded-xl border border-slate-200 bg-slate-800 dark:border-slate-800/80 ${aspectClass}`}
            >
              <div ref={stageHostRef} className="absolute inset-0 h-full w-full" />
              {rigLoading && (
                <div className="pointer-events-none absolute top-2.5 left-2.5 z-10 rounded-lg bg-slate-950/70 px-2.5 py-1 text-[10px] font-bold text-white">
                  Upgrading HD 3D model...
                </div>
              )}
              {webglError && (
                <div className="absolute inset-0 z-20 flex flex-col items-center justify-center gap-3 bg-slate-900/95 p-6 text-center text-xs font-semibold text-white">
                  <p>{webglError}</p>
                  <button
                    type="button"
                    onClick={() => window.location.reload()}
                    className="rounded-xl bg-[#FF4D3D] px-4 py-2 text-xs font-bold text-white"
                  >
                    Reload 3D Preview
                  </button>
                </div>
              )}
            </div>

            {/* Transport Controls */}
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setIsPlaying((p) => !p)}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-slate-900 px-4 text-xs font-bold text-white hover:bg-slate-800 dark:bg-[#7C3AED] dark:hover:bg-[#6D28D9]"
              >
                {isPlaying ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
                {isPlaying ? 'Pause' : 'Play'}
              </button>
              <button
                type="button"
                onClick={() => {
                  stateRef.current.playTimeSec = 0;
                  setPlayTimeSec(0);
                }}
                aria-label="Restart motion"
                className="inline-flex h-[40px] w-[40px] items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-800/80 dark:bg-[#131B31] dark:text-slate-200 dark:hover:bg-[#18223D]"
              >
                <RotateCcw className="h-4 w-4" />
              </button>

              <input
                type="range"
                min={0}
                max={clipDuration}
                step={0.05}
                value={Math.min(playTimeSec, clipDuration)}
                onChange={(e) => {
                  const val = Number(e.target.value);
                  stateRef.current.playTimeSec = val;
                  setPlayTimeSec(val);
                }}
                aria-label="Motion timeline scrubber"
                className="min-w-[120px] flex-1 accent-[#FF4D3D]"
              />
              <span className="font-mono-tabular text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                {playTimeSec.toFixed(1)}s / {clipDuration.toFixed(1)}s
              </span>
            </div>

            {/* Instant Preview Demo Chips + Camera */}
            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3 dark:border-slate-800">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400">Demo Preview:</span>
                <button
                  type="button"
                  onClick={() => {
                    setActiveClip(demoDance);
                    setMotionType('dance');
                    stateRef.current.playTimeSec = 0;
                    setPlayTimeSec(0);
                    setIsPlaying(true);
                  }}
                  className={`rounded-lg px-2.5 py-1.5 text-[11px] font-bold ${
                    activeClip.id === demoDance.id
                      ? 'bg-[#FF4D3D] text-white'
                      : 'border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 dark:border-slate-800/80 dark:bg-[#0E1528] dark:text-slate-200 dark:hover:bg-[#1E293B]'
                  }`}
                >
                  Bollywood Groove
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setActiveClip(demoActing);
                    setMotionType('acting');
                    stateRef.current.playTimeSec = 0;
                    setPlayTimeSec(0);
                    setIsPlaying(true);
                  }}
                  className={`rounded-lg px-2.5 py-1.5 text-[11px] font-bold ${
                    activeClip.id === demoActing.id
                      ? 'bg-[#FF4D3D] text-white'
                      : 'border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 dark:border-slate-800/80 dark:bg-[#0E1528] dark:text-slate-200 dark:hover:bg-[#1E293B]'
                  }`}
                >
                  Acting &amp; Talk
                </button>
              </div>

              <div className="flex items-center gap-1">
                {(['fullbody', 'medium', 'closeup'] as CameraShotType[]).map((shot) => (
                  <button
                    key={shot}
                    type="button"
                    onClick={() => setCameraShot(shot)}
                    className={`rounded-lg px-2 py-1 text-[11px] font-semibold capitalize ${
                      cameraShot === shot
                        ? 'bg-slate-900 text-white dark:bg-[#7C3AED]'
                        : 'border border-slate-200 text-slate-600 hover:bg-slate-50 dark:border-slate-800/80 dark:text-slate-300 dark:hover:bg-[#18223D]'
                    }`}
                  >
                    {shot === 'fullbody' ? 'Full' : shot === 'closeup' ? 'Close' : 'Med'}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Export Card */}
          <div className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800/80 dark:bg-[#131B31]">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h2 className="text-sm font-extrabold text-slate-900 dark:text-white">
                  Export 3D Motion Video ({aspectRatio})
                </h2>
                <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-300">
                  {isSubscribed
                    ? 'Saves MP4/WebM directly on your device with original audio when available.'
                    : 'Preview is free — Creator Subscription is only required when you download HD video.'}
                </p>
              </div>
              <button
                type="button"
                disabled={exporting || processing}
                onClick={handleExportVideo}
                className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-[#FF4D3D] px-5 text-xs font-bold text-white transition-colors hover:bg-[#EA3E2E] disabled:opacity-60 shrink-0"
              >
                {isSubscribed ? (
                  <Download className="h-4 w-4" />
                ) : (
                  <Lock className="h-4 w-4" />
                )}
                {exporting ? `Exporting ${exportPct}%...` : isSubscribed ? 'Download HD Video' : 'Download HD (Pro)'}
              </button>
            </div>
            {exportNotice && (
              <p className="mt-2.5 rounded-xl bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-700 dark:bg-[#0E1528] dark:text-slate-200">
                {exportNotice}
              </p>
            )}
          </div>
        </div>

        {/* Right: Video Upload, AI Process, Model & Tuning Controls */}
        <div className="space-y-4 lg:col-span-5">
          {/* 1. Upload Dance / Acting Video */}
          <section className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800/80 dark:bg-[#131B31]">
            <div className="flex items-center justify-between">
              <h2 className="flex items-center gap-2 text-sm font-extrabold text-slate-900 dark:text-white">
                <Video className="h-4 w-4 text-[#FF4D3D]" />
                1. Upload Dance / Acting Video
              </h2>
              <span className="rounded-md bg-emerald-50 px-2 py-0.5 text-[10px] font-bold text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300">
                Private · On-Device
              </span>
            </div>

            <label className="mt-3 flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed border-slate-200 bg-slate-50 px-4 py-5 text-center transition-colors hover:border-[#FF4D3D] hover:bg-[#FF4D3D]/[0.03] dark:border-slate-800/80 dark:bg-[#0E1528]">
              <Upload className="h-6 w-6 text-[#FF4D3D]" />
              <span className="mt-1.5 text-xs font-bold text-slate-900 dark:text-white">
                {uploadedFile ? uploadedFile.name : 'Tap to upload MP4 / WebM / MOV video'}
              </span>
              <span className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                Front-facing, single person, clear lighting works best (up to 30s)
              </span>
              <input
                type="file"
                accept="video/mp4,video/webm,video/quicktime,video/*"
                className="sr-only"
                onChange={(e) => handleVideoFileSelect(e.target.files?.[0] ?? null)}
              />
            </label>

            {uploadedVideoUrl && (
              <div className="mt-3 space-y-2.5">
                <div className="relative overflow-hidden rounded-xl border border-slate-200 bg-slate-950 dark:border-slate-800/80">
                  <video
                    key={uploadedVideoUrl}
                    ref={videoPreviewRef}
                    src={uploadedVideoUrl}
                    controls
                    muted
                    playsInline
                    preload="auto"
                    onLoadedMetadata={(e) => {
                      const d = e.currentTarget.duration;
                      if (Number.isFinite(d) && d > 0) {
                        setUploadedDuration(d);
                        setTrimLengthSec(Math.min(15, Math.max(2, Math.round(d))));
                      }
                      setVideoError(null);
                    }}
                    onLoadedData={() => {
                      setVideoLoaded(true);
                      setVideoError(null);
                    }}
                    onError={() => {
                      setVideoLoaded(false);
                      setVideoError(
                        'यह वीडियो प्रीव्यू इस ब्राउज़र में नहीं चल पा रहा है (शायद H.265/HEVC या unsupported format है)। कृपया standard MP4 (H.264) वीडियो अपलोड करें।'
                      );
                    }}
                    className={`min-h-[180px] max-h-[320px] w-full object-contain ${mirrorX ? '-scale-x-100' : ''}`}
                  />
                  {!videoLoaded && !videoError && (
                    <div className="pointer-events-none absolute top-2 left-2 rounded-md bg-slate-900/80 px-2 py-0.5 text-[10px] font-semibold text-white">
                      Loading video preview...
                    </div>
                  )}
                  <canvas
                    ref={skeletonCanvasRef}
                    width={360}
                    height={320}
                    className="pointer-events-none absolute inset-0 h-full w-full object-contain"
                  />
                </div>
                {videoError && (
                  <p className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] font-semibold text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
                    {videoError}
                  </p>
                )}

                {uploadedDuration > 1 && (
                  <div className="grid grid-cols-2 gap-2.5 text-xs">
                    <label className="space-y-1">
                      <span className="font-semibold text-slate-700 dark:text-slate-200">
                        Start: {trimStartSec.toFixed(0)}s
                      </span>
                      <input
                        type="range"
                        min={0}
                        max={Math.max(0, Math.floor(uploadedDuration - 1))}
                        step={0.5}
                        value={trimStartSec}
                        onChange={(e) => setTrimStartSec(Number(e.target.value))}
                        className="w-full accent-[#FF4D3D]"
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="font-semibold text-slate-700 dark:text-slate-200">
                        Length: {trimLengthSec}s
                      </span>
                      <input
                        type="range"
                        min={2}
                        max={Math.min(30, Math.max(2, Math.ceil(uploadedDuration - trimStartSec)))}
                        step={1}
                        value={trimLengthSec}
                        onChange={(e) => setTrimLengthSec(Number(e.target.value))}
                        className="w-full accent-[#FF4D3D]"
                      />
                    </label>
                  </div>
                )}

                <input
                  type="text"
                  value={clipNameInput}
                  onChange={(e) => setClipNameInput(e.target.value)}
                  placeholder="Clip name (e.g. Bhangra Hook Step)"
                  className="min-h-[38px] w-full rounded-xl border border-slate-200 px-3 text-xs font-medium text-slate-900 focus:border-slate-900 focus:outline-none dark:border-slate-800/80 dark:text-white dark:focus:border-[#8B5CF6]"
                />
              </div>
            )}

            {/* Style + Mirror + Audio toggles */}
            <div className="mt-3 flex flex-wrap gap-1.5">
              {(['dance', 'acting'] as MotionStyleType[]).map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setMotionType(st)}
                  className={`rounded-lg px-3 py-1.5 text-xs font-bold capitalize ${
                    motionType === st
                      ? 'bg-slate-900 text-white dark:bg-[#7C3AED]'
                      : 'border border-slate-200 text-slate-700 hover:bg-slate-50 dark:border-slate-800/80 dark:text-slate-200 dark:hover:bg-[#18223D]'
                  }`}
                >
                  {st === 'dance' ? 'Dance Mode' : 'Acting Mode'}
                </button>
              ))}
              <button
                type="button"
                onClick={() => setMirrorX((m) => !m)}
                className={`inline-flex items-center gap-1 rounded-lg px-3 py-1.5 text-xs font-bold ${
                  mirrorX
                    ? 'bg-[#FF4D3D]/15 text-[#FF4D3D] border border-[#FF4D3D]/40'
                    : 'border border-slate-200 text-slate-700 hover:bg-slate-50 dark:border-slate-800/80 dark:text-slate-200 dark:hover:bg-[#18223D]'
                }`}
              >
                <FlipHorizontal2 className="h-3.5 w-3.5" />
                Mirror
              </button>
              <button
                type="button"
                onClick={() => setUseVideoAudio((v) => !v)}
                className={`inline-flex items-center gap-1 rounded-lg px-3 py-1.5 text-xs font-bold ${
                  useVideoAudio
                    ? 'bg-slate-900 text-white dark:bg-[#7C3AED]'
                    : 'border border-slate-200 text-slate-600 dark:border-slate-800/80 dark:text-slate-300'
                }`}
              >
                {useVideoAudio ? <Volume2 className="h-3.5 w-3.5" /> : <VolumeX className="h-3.5 w-3.5" />}
                Lip Sync Audio
              </button>
            </div>

            {/* Process CTA (Free Preview for Everyone) */}
            <div className="mt-4 flex gap-2">
              <button
                type="button"
                disabled={processing || !uploadedFile}
                onClick={handleProcessVideo}
                className="inline-flex min-h-[46px] flex-1 items-center justify-center gap-2 rounded-xl bg-[#FF4D3D] px-4 text-xs font-extrabold text-white transition-colors hover:bg-[#EA3E2E] disabled:opacity-50"
              >
                <Sparkles className="h-4 w-4" />
                {processing
                  ? `Processing ${processPct}%...`
                  : 'Process & Preview on 3D Model'}
              </button>
              {processing && (
                <button
                  type="button"
                  onClick={() => abortRef.current?.abort()}
                  className="rounded-xl border border-slate-200 bg-white px-3 text-xs font-bold text-slate-700 hover:bg-slate-50 dark:border-slate-800/80 dark:bg-[#131B31] dark:text-slate-200 dark:hover:bg-[#18223D]"
                >
                  Cancel
                </button>
              )}
            </div>

            {processing && (
              <div className="mt-2.5">
                <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-[#18223D]">
                  <div
                    className="h-full bg-[#FF4D3D] transition-all duration-200"
                    style={{ width: `${processPct}%` }}
                  />
                </div>
                <p className="mt-1 text-[11px] font-semibold text-slate-600 dark:text-slate-300">{processStage}</p>
              </div>
            )}

            {processError && (
              <p className="mt-2.5 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-semibold text-red-700 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-300">
                {processError}
              </p>
            )}
          </section>

          {/* 2. Choose 3D Model, Scene & Motion Tuning */}
          <section className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3.5 dark:border-slate-800/80 dark:bg-[#131B31]">
            <h2 className="text-sm font-extrabold text-slate-900 dark:text-white">
              2. Pick 3D Model &amp; Scene
            </h2>

            <div className="grid grid-cols-2 gap-2.5">
              <label className="space-y-1 text-xs">
                <span className="font-bold text-slate-700 dark:text-slate-200">3D Character ({allCharacters.length})</span>
                <select
                  value={selectedChar.id}
                  onChange={(e) => setSelectedCharId(e.target.value)}
                  className="min-h-[40px] w-full rounded-xl border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-900 dark:border-slate-800/80 dark:bg-[#131B31] dark:text-white"
                >
                  {allCharacters.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </label>

              <label className="space-y-1 text-xs">
                <span className="font-bold text-slate-700 dark:text-slate-200">Background</span>
                <select
                  value={backgroundId}
                  onChange={(e) => setBackgroundId(e.target.value)}
                  className="min-h-[40px] w-full rounded-xl border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-900 dark:border-slate-800/80 dark:bg-[#131B31] dark:text-white"
                >
                  {BACKGROUND_PRESETS.map((bg) => (
                    <option key={bg.id} value={bg.id}>
                      {bg.name}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <div>
              <span className="text-xs font-bold text-slate-700 dark:text-slate-200">Face Expression</span>
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {REACTION_CHIPS.map((r) => (
                  <button
                    key={r.id}
                    type="button"
                    onClick={() => setReaction(r.id)}
                    className={`rounded-lg px-2.5 py-1 text-[11px] font-bold ${
                      reaction === r.id
                        ? 'bg-slate-900 text-white dark:bg-[#7C3AED]'
                        : 'border border-slate-200 text-slate-600 hover:bg-slate-50 dark:border-slate-800/80 dark:text-slate-300 dark:hover:bg-[#18223D]'
                    }`}
                  >
                    {r.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-3 gap-2.5 text-[11px]">
              <label className="space-y-1">
                <span className="font-bold text-slate-700 dark:text-slate-200">Strength {motionStrength.toFixed(1)}x</span>
                <input
                  type="range"
                  min={0.5}
                  max={1.35}
                  step={0.05}
                  value={motionStrength}
                  onChange={(e) => setMotionStrength(Number(e.target.value))}
                  className="w-full accent-[#FF4D3D]"
                />
              </label>
              <label className="space-y-1">
                <span className="font-bold text-slate-700 dark:text-slate-200">Smooth {smoothing.toFixed(2)}</span>
                <input
                  type="range"
                  min={0.2}
                  max={0.8}
                  step={0.02}
                  value={smoothing}
                  onChange={(e) => setSmoothing(Number(e.target.value))}
                  className="w-full accent-[#FF4D3D]"
                />
              </label>
              <label className="space-y-1">
                <span className="font-bold text-slate-700 dark:text-slate-200">Speed {playbackSpeed.toFixed(1)}x</span>
                <input
                  type="range"
                  min={0.5}
                  max={1.5}
                  step={0.1}
                  value={playbackSpeed}
                  onChange={(e) => setPlaybackSpeed(Number(e.target.value))}
                  className="w-full accent-[#FF4D3D]"
                />
              </label>
            </div>
          </section>

          {/* 3. Saved Motions Library */}
          {savedClips.length > 0 && (
            <section className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800/80 dark:bg-[#131B31]">
              <h2 className="flex items-center gap-2 text-sm font-extrabold text-slate-900 dark:text-white">
                <Film className="h-4 w-4 text-[#FF4D3D]" />
                Saved Motions ({savedClips.length})
              </h2>
              <div className="mt-2.5 max-h-[210px] space-y-1.5 overflow-y-auto pr-1">
                {savedClips.map((clip) => (
                  <div
                    key={clip.id}
                    className={`flex items-center justify-between gap-2 rounded-xl border px-3 py-2 text-xs ${
                      activeClip.id === clip.id
                        ? 'border-[#FF4D3D] bg-[#FF4D3D]/[0.05]'
                        : 'border-slate-200 bg-slate-50 dark:border-slate-800/80 dark:bg-[#0E1528]'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        setActiveClip(clip);
                        setMotionType(clip.motionType);
                        stateRef.current.playTimeSec = 0;
                        setPlayTimeSec(0);
                        setIsPlaying(true);
                      }}
                      className="min-w-0 flex-1 text-left"
                    >
                      <p className="truncate font-bold text-slate-900 dark:text-white">{clip.name}</p>
                      <p className="text-[10px] text-slate-500 dark:text-slate-400">
                        {clip.motionType} · {clip.durationSec.toFixed(1)}s · {clip.frames.length} poses
                      </p>
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleDeleteSaved(clip.id)}
                      aria-label={`Delete ${clip.name}`}
                      className="flex h-7 w-7 items-center justify-center rounded-lg text-slate-400 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-500/15 dark:hover:text-red-400"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            </section>
          )}
        </div>
      </div>
    </div>
  );
};
