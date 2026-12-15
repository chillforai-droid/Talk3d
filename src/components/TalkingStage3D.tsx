import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { RotateCcw, AlertTriangle } from 'lucide-react';
import type {
  AspectRatio,
  BackgroundPreset,
  CharacterConfig,
  ReactionType,
  RenderQualityMode,
  SubtitleSegment,
  SubtitleSettings,
  VisemeFrame,
} from '../types/talk3d';
import { buildTalkingCharacter, type TalkingRigHandle } from '../engine/characterRig';
import { loadCustomGlbCharacter } from '../engine/gltfCharacterAdapter';
import { drawBackgroundTo2DContext } from '../engine/stageBackground';
import { createRestVisemes, sampleVisemeTimeline } from '../engine/lipSyncEngine';
import { detectSoftwareWebGL, isWebGlAvailable, scheduleAfterDraw } from '../engine/webglDetect';

export interface TalkingStage3DProps {
  character: CharacterConfig;
  reaction?: ReactionType;
  customGlbUrl?: string;
  background: BackgroundPreset;
  aspectRatio?: AspectRatio;
  qualityMode?: RenderQualityMode;
  isPlaying: boolean;
  isRecording?: boolean;
  liveMicLevel?: number;
  getPlaybackTimeSec?: () => number;
  visemeTimeline?: VisemeFrame[];
  subtitles?: SubtitleSegment[];
  subtitleSettings?: SubtitleSettings;
  compact?: boolean;
  paused?: boolean;
  onRigReady?: (root: THREE.Group | null) => void;
}

export const TalkingStage3D: React.FC<TalkingStage3DProps> = ({
  character,
  reaction,
  customGlbUrl,
  background,
  aspectRatio = '9:16',
  qualityMode = 'auto',
  isPlaying,
  isRecording = false,
  liveMicLevel = 0,
  getPlaybackTimeSec,
  visemeTimeline = [],
  subtitles = [],
  subtitleSettings,
  compact = false,
  paused = false,
  onRigReady,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const bgCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const webglMountRef = useRef<HTMLDivElement | null>(null);

  const [webglError, setWebglError] = useState<string | null>(null);
  const [modelNotice, setModelNotice] = useState<string | null>(null);
  const [activeSubtitle, setActiveSubtitle] = useState<string>('');
  const [activeVisemeLabel, setActiveVisemeLabel] = useState<string>('rest');

  // Mutable refs so the WebGL loop never tears down on prop/state changes
  const stateRef = useRef({
    reaction,
    paused,
    isPlaying,
    isRecording,
    liveMicLevel,
    getPlaybackTimeSec,
    visemeTimeline,
    background,
    subtitles,
    subtitleSettings,
  });
  stateRef.current = {
    reaction,
    paused,
    isPlaying,
    isRecording,
    liveMicLevel,
    getPlaybackTimeSec,
    visemeTimeline,
    background,
    subtitles,
    subtitleSettings,
  };

  const sceneRef = useRef<THREE.Scene | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const controlsRef = useRef<OrbitControls | null>(null);
  const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
  const rigRef = useRef<TalkingRigHandle | null>(null);
  const onRigReadyRef = useRef(onRigReady);
  onRigReadyRef.current = onRigReady;

  const resetCamera = () => {
    const cam = cameraRef.current;
    const ctrl = controlsRef.current;
    if (!cam || !ctrl) return;
    const z = aspectRatio === '9:16' ? 3.9 : aspectRatio === '1:1' ? 3.5 : 3.25;
    cam.position.set(0, 1.46, z);
    ctrl.target.set(0, 1.32, 0);
    ctrl.update();
  };

  // Initialize Three.js WebGLRenderer once
  useEffect(() => {
    const mount = webglMountRef.current;
    const container = containerRef.current;
    if (!mount || !container) return;

    if (!isWebGlAvailable()) {
      setWebglError('WebGL is unavailable on this device. Try enabling hardware acceleration.');
      return;
    }

    const isSoftware = detectSoftwareWebGL();
    const useLowQuality = qualityMode === 'low' || isSoftware;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !useLowQuality,
        alpha: true,
        powerPreference: qualityMode === 'low' ? 'low-power' : 'high-performance',
      });
    } catch {
      setWebglError('WebGL could not start on this browser. Enable hardware acceleration or switch to Low Power mode.');
      return;
    }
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
    controls.minDistance = 2.1;
    controls.maxDistance = 5.4;
    controls.minPolarAngle = Math.PI * 0.28;
    controls.maxPolarAngle = Math.PI * 0.62;
    controls.minAzimuthAngle = -Math.PI * 0.45;
    controls.maxAzimuthAngle = Math.PI * 0.45;
    controls.enableDamping = !isSoftware;
    controls.dampingFactor = 0.08;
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

    // ResizeObserver for crisp layout across mobile/desktop & aspect ratio switches
    const updateSize = () => {
      if (!container) return;
      const cw = Math.max(1, container.clientWidth);
      const ch = Math.max(1, container.clientHeight);
      camera.aspect = cw / ch;
      camera.updateProjectionMatrix();
      renderer.setSize(cw, ch, false);

      const bgCanvas = bgCanvasRef.current;
      if (bgCanvas) {
        bgCanvas.width = Math.min(cw, 960);
        bgCanvas.height = Math.min(ch, 960);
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

      // Determine exact talking state & viseme weights
      let timeSec = idleClock;
      let isSpeaking = false;
      let energy = 0;
      let onsetStrength = 0;
      let visemes = createRestVisemes();
      let visemeName = 'rest';
      let currentSub = '';

      if (st.isPlaying && st.getPlaybackTimeSec) {
        const audioT = st.getPlaybackTimeSec();
        timeSec = audioT;
        const sample = sampleVisemeTimeline(st.visemeTimeline, audioT, 30);
        isSpeaking = sample.isSpeech;
        energy = sample.energy;
        onsetStrength = sample.onsetStrength;
        visemes = sample.weights;
        visemeName = sample.viseme;

        if (st.subtitleSettings?.enabled && st.subtitles.length > 0) {
          const found = st.subtitles.find((s) => audioT >= s.startSec && audioT <= s.endSec);
          currentSub = found?.text || '';
        }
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

      // Paint procedural 2D stage background
      const bgCanvas = bgCanvasRef.current;
      if (bgCanvas) {
        const bgCtx = bgCanvas.getContext('2d');
        if (bgCtx) {
          drawBackgroundTo2DContext(bgCtx, bgCanvas.width, bgCanvas.height, st.background, timeSec);
        }
      }

      // Update 3D character rig
      if (rigRef.current) {
        rigRef.current.update(
          {
            timeSec,
            isSpeaking,
            energy,
            onsetStrength,
            visemes,
            reaction: st.reaction,
          },
          dt
        );
      }

      controls.update();
      renderer.render(scene, camera);

      // Throttle React HUD subtitle/viseme updates to ~15Hz so React never causes jank
      if (now - lastUiSync > 65) {
        lastUiSync = now;
        setActiveSubtitle((prev) => (prev === currentSub ? prev : currentSub));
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
      if (rigRef.current) {
        scene.remove(rigRef.current.root);
        rigRef.current.dispose();
        rigRef.current = null;
      }
      envTex.dispose();
      renderer.dispose();
      rendererRef.current = null;
      sceneRef.current = null;
      cameraRef.current = null;
      controlsRef.current = null;
    };
  }, [qualityMode]);

  // Swap 3D character cleanly whenever selected character or custom GLB URL changes
  useEffect(() => {
    const scene = sceneRef.current;
    if (!scene) return;

    let cancelled = false;
    const isSoftware = detectSoftwareWebGL();

    const swapRig = async () => {
      if (rigRef.current) {
        scene.remove(rigRef.current.root);
        rigRef.current.dispose();
        rigRef.current = null;
      }

      let nextRig: TalkingRigHandle;
      setModelNotice(null);
      if (customGlbUrl) {
        try {
          nextRig = await loadCustomGlbCharacter(customGlbUrl);
        } catch (err) {
          console.error('Failed to load custom GLB, falling back to procedural rig:', err);
          setModelNotice('Custom 3D GLB model could not be loaded — using built-in 3D character.');
          nextRig = buildTalkingCharacter(character, isSoftware);
        }
      } else {
        nextRig = buildTalkingCharacter(character, isSoftware);
      }

      if (cancelled) {
        nextRig.dispose();
        return;
      }

      rigRef.current = nextRig;
      scene.add(nextRig.root);
      onRigReadyRef.current?.(nextRig.root);
    };

    void swapRig();

    return () => {
      cancelled = true;
    };
  }, [character, customGlbUrl]);

  // Adjust camera framing smoothly when aspectRatio changes
  useEffect(() => {
    resetCamera();
  }, [aspectRatio]);

  const subtitlePosClass =
    subtitleSettings?.position === 'top'
      ? 'top-5'
      : subtitleSettings?.position === 'center'
        ? 'top-1/2 -translate-y-1/2'
        : 'bottom-5';

  const subtitleFontClass =
    subtitleSettings?.fontSize === 'lg'
      ? 'text-lg sm:text-xl'
      : subtitleSettings?.fontSize === 'sm'
        ? 'text-xs sm:text-sm'
        : 'text-sm sm:text-base';

  return (
    <div
      ref={containerRef}
      className={`relative w-full overflow-hidden rounded-2xl border border-slate-200/80 select-none ${
        compact ? 'h-[320px] sm:h-[380px]' : 'h-[390px] sm:h-[470px] lg:h-[520px]'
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

      {/* Subtle Framing Guide Overlay in Studio Mode */}
      {!compact && (
        <div className="pointer-events-none absolute top-3 left-3 z-10 flex items-center gap-2 rounded-lg bg-slate-950/75 px-3 py-1.5 text-xs font-medium text-white">
          <span>{character.name}</span>
          <span aria-hidden="true" className="text-slate-400">
            ·
          </span>
          <span className="text-slate-300">{character.emotionLabel}</span>
          <span aria-hidden="true" className="text-slate-400">
            ·
          </span>
          <span className="font-mono-tabular text-slate-300">{aspectRatio}</span>
          {isPlaying && (
            <>
              <span aria-hidden="true" className="text-slate-400">
                ·
              </span>
              <span className="font-mono-tabular text-amber-300">Lip: {activeVisemeLabel}</span>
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

      {/* Live Synchronized Subtitle Overlay */}
      {subtitleSettings?.enabled && activeSubtitle && (
        <div
          className={`pointer-events-none absolute right-4 left-4 z-10 flex justify-center ${subtitlePosClass}`}
        >
          <div
            className={`max-w-[92%] rounded-xl px-4 py-2 text-center font-bold leading-snug shadow-sm ${subtitleFontClass}`}
            style={{
              color: subtitleSettings.color || '#FFFFFF',
              backgroundColor: subtitleSettings.backgroundColor || 'rgba(15, 23, 42, 0.8)',
              textShadow: '0 1px 3px rgba(0,0,0,0.65)',
            }}
          >
            {activeSubtitle}
          </div>
        </div>
      )}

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
