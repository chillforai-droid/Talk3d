import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { buildCharacterRig, type CharacterRig } from '../engine/charStudio/characterBuilder';
import { createResilientWebGLRenderer, isWebGlAvailable, detectSoftwareWebGL } from '../engine/webglDetect';
import {
  AUTO_DEMO_DURATION_SEC,
  AUTO_TALKING_SEQUENCE,
  DEMO_EMOTION_MAP,
  DEMO_MOUTH_SHAPE_MAP,
  type AudioReactiveMetrics,
  type DemoEmotionId,
  type DemoMode,
  type DemoMouthShapeId,
} from '../config/lipSyncDemoConfig';

export interface LipSyncDemoCanvasProps {
  mode: DemoMode;
  isPlaying: boolean;
  restartTick: number;
  selectedEmotion: DemoEmotionId;
  selectedMouth: DemoMouthShapeId;
  reducedMotion: boolean;
  audioMetricsRef: React.MutableRefObject<AudioReactiveMetrics>;
  onAutoBeatChange?: (beatLabel: string, mouth: DemoMouthShapeId, emotion: DemoEmotionId) => void;
}

const DEFAULT_MOUTH_Y = -0.145;

/**
 * Illustrated SVG/CSS talking-avatar fallback when WebGL is unavailable or context is lost.
 * Continues responding live to every emotion and mouth-shape control.
 */
const StaticAvatarFallback: React.FC<{
  emotion: DemoEmotionId;
  mouth: DemoMouthShapeId;
  reason: string;
}> = ({ emotion, mouth, reason }) => {
  const m = DEMO_MOUTH_SHAPE_MAP[mouth];
  const e = DEMO_EMOTION_MAP[emotion];
  const browTilt = emotion === 'angry' ? 14 : emotion === 'sad' ? -14 : emotion === 'surprised' ? 0 : 0;
  const browOffset = emotion === 'surprised' ? -8 : emotion === 'angry' ? 6 : 0;
  const eyeScaleY = emotion === 'laughing' ? 0.25 : emotion === 'surprised' ? 1.2 : 1;

  return (
    <div className="relative flex h-full w-full flex-col items-center justify-center rounded-2xl bg-gradient-to-br from-[#0B1026] via-[#17214A] to-[#2B1A5A] p-6 text-center text-white">
      <svg
        viewBox="0 0 240 240"
        className="h-52 w-52 max-w-full drop-shadow-[0_18px_36px_rgba(56,189,248,0.22)] sm:h-64 sm:w-64"
        role="img"
        aria-label={`Animated talking avatar fallback showing ${e.label} expression and ${m.label} mouth`}
      >
        <defs>
          <radialGradient id="talk3dDemoAura" cx="50%" cy="45%" r="50%">
            <stop offset="0%" stopColor="#8B5CF6" stopOpacity="0.45" />
            <stop offset="100%" stopColor="#0EA5E9" stopOpacity="0" />
          </radialGradient>
        </defs>
        <circle cx="120" cy="120" r="108" fill="url(#talk3dDemoAura)" />
        {/* Hoodie shoulders */}
        <path d="M44 236 C48 184 82 172 120 172 C158 172 192 184 196 236 Z" fill="#151428" stroke="#38BDF8" strokeOpacity="0.45" strokeWidth="2" />
        {/* Hair back */}
        <ellipse cx="120" cy="98" rx="64" ry="62" fill="#1B1418" />
        {/* Head */}
        <ellipse cx="120" cy="116" rx="52" ry="58" fill="#DC9972" />
        {/* Hair fringe */}
        <path d="M68 96 C70 52 170 48 172 96 C158 76 138 78 122 88 C104 72 82 74 68 96 Z" fill="#1F1617" />
        {/* Eyebrows */}
        <line
          x1="82"
          y1={96 + browOffset}
          x2="108"
          y2={96 + browOffset + (emotion === 'angry' ? 6 : emotion === 'sad' ? -5 : 0)}
          stroke="#1B1418"
          strokeWidth="5"
          strokeLinecap="round"
          transform={`rotate(${browTilt} 95 96)`}
        />
        <line
          x1="132"
          y1={96 + browOffset + (emotion === 'angry' ? 6 : emotion === 'sad' ? -5 : 0)}
          x2="158"
          y2={96 + browOffset}
          stroke="#1B1418"
          strokeWidth="5"
          strokeLinecap="round"
          transform={`rotate(${-browTilt} 145 96)`}
        />
        {/* Eyes */}
        <ellipse cx="96" cy="114" rx="11" ry={12 * eyeScaleY} fill="#ffffff" />
        <ellipse cx="144" cy="114" rx="11" ry={12 * eyeScaleY} fill="#ffffff" />
        <circle cx="96" cy="115" r={emotion === 'laughing' ? 2 : 6} fill="#3B1E10" />
        <circle cx="144" cy="115" r={emotion === 'laughing' ? 2 : 6} fill="#3B1E10" />
        <circle cx="98" cy="112" r={emotion === 'laughing' ? 0 : 2.2} fill="#ffffff" />
        <circle cx="146" cy="112" r={emotion === 'laughing' ? 0 : 2.2} fill="#ffffff" />
        {/* Mouth */}
        {m.cavityOpen ? (
          <g transform={`translate(120 148) scale(${m.scaleX} ${Math.max(0.45, m.scaleY)})`}>
            <ellipse cx="0" cy="0" rx="22" ry="14" fill="#3B0B14" stroke="#B4534E" strokeWidth="3" />
            {m.showTeeth && <rect x="-14" y="-11" width="28" height="6" rx="3" fill="#FFFDF9" />}
            {m.showTongue && <ellipse cx="0" cy="8" rx="11" ry="6" fill="#F46C7E" />}
          </g>
        ) : (
          <path
            d={mouth === 'closed_lips' ? 'M100 148 Q120 148 140 148' : 'M98 146 Q120 158 142 146'}
            fill="none"
            stroke="#9D3F3B"
            strokeWidth="4.5"
            strokeLinecap="round"
          />
        )}
      </svg>
      <p className="mt-3 text-xs font-semibold text-sky-200">{e.label} · {m.label} ({m.visemeCode})</p>
      <p className="mt-1 max-w-xs text-[11px] text-slate-300">{reason}</p>
    </div>
  );
};

export const LipSyncDemoCanvas: React.FC<LipSyncDemoCanvasProps> = ({
  mode,
  isPlaying,
  restartTick,
  selectedEmotion,
  selectedMouth,
  reducedMotion,
  audioMetricsRef,
  onAutoBeatChange,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [fallbackReason, setFallbackReason] = useState<string | null>(null);

  // Store reactive React props in a ref so the 60fps Three.js loop never triggers re-renders
  const liveRef = useRef({
    mode,
    isPlaying,
    selectedEmotion,
    selectedMouth,
    reducedMotion,
    onAutoBeatChange,
  });
  liveRef.current = {
    mode,
    isPlaying,
    selectedEmotion,
    selectedMouth,
    reducedMotion,
    onAutoBeatChange,
  };

  const simTimeRef = useRef(0);
  const lastBeatLabelRef = useRef('');
  const pointerYawRef = useRef(0);
  const pointerPitchRef = useRef(0);

  useEffect(() => {
    simTimeRef.current = 0;
    lastBeatLabelRef.current = '';
  }, [restartTick]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    if (!isWebGlAvailable()) {
      setFallbackReason('WebGL is unavailable on this browser, showing lightweight animated fallback.');
      return;
    }

    let disposed = false;
    let rafId = 0;
    let renderer: THREE.WebGLRenderer | null = null;
    let envTex: THREE.Texture | null = null;
    let rig: CharacterRig | null = null;
    let pedestalGeo: THREE.BufferGeometry | null = null;
    let pedestalMat: THREE.Material | null = null;
    let ringGeo: THREE.BufferGeometry | null = null;
    let ringMat: THREE.Material | null = null;
    let ro: ResizeObserver | null = null;

    const cleanupContextLost = (e: Event) => {
      e.preventDefault();
      if (!disposed) {
        setFallbackReason('WebGL context paused by device, showing lightweight animated fallback.');
      }
    };

    try {
      const isSoftware = detectSoftwareWebGL();
      const width = Math.max(260, container.clientWidth || 420);
      const height = Math.max(300, container.clientHeight || 420);

      const created = createResilientWebGLRenderer({
        antialias: !isSoftware,
        alpha: true,
        powerPreference: 'default',
      });
      if (!created) {
        setFallbackReason('WebGL is unavailable on this device, showing lightweight animated fallback.');
        return;
      }
      renderer = created;
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, isSoftware ? 1 : 1.75));
      renderer.setSize(width, height, false);
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.12;
      renderer.setClearColor(0x000000, 0);
      renderer.domElement.style.width = '100%';
      renderer.domElement.style.height = '100%';
      renderer.domElement.style.display = 'block';
      renderer.domElement.addEventListener('webglcontextlost', cleanupContextLost, false);

      container.innerHTML = '';
      container.appendChild(renderer.domElement);

      const scene = new THREE.Scene();

      // Studio environment reflections (disposed cleanly on unmount)
      const pmrem = new THREE.PMREMGenerator(renderer);
      const roomEnv = new RoomEnvironment();
      envTex = pmrem.fromScene(roomEnv, 0.04).texture;
      scene.environment = envTex;
      roomEnv.dispose();
      pmrem.dispose();

      // Cinematic dark navy / blue / purple studio lighting rig
      const hemi = new THREE.HemisphereLight(0xc7d2fe, 0x1e1338, 0.95);
      scene.add(hemi);

      const keyLight = new THREE.DirectionalLight(0xfff1de, 2.25);
      keyLight.position.set(2.2, 3.2, 3.8);
      scene.add(keyLight);

      const fillLight = new THREE.DirectionalLight(0x93c5fd, 0.7);
      fillLight.position.set(-2.6, 1.4, 2.6);
      scene.add(fillLight);

      const rimCyan = new THREE.DirectionalLight(0x38bdf8, 1.75);
      rimCyan.position.set(-2.8, 2.1, -2.1);
      scene.add(rimCyan);

      const rimViolet = new THREE.DirectionalLight(0xa78bfa, 1.65);
      rimViolet.position.set(2.6, 1.9, -2.3);
      scene.add(rimViolet);

      // Subtle glowing floor ring anchor for grounded studio presence
      pedestalGeo = new THREE.CircleGeometry(1.15, 48);
      pedestalGeo.rotateX(-Math.PI / 2);
      pedestalMat = new THREE.MeshBasicMaterial({
        color: 0x1e1b4b,
        transparent: true,
        opacity: 0.48,
        depthWrite: false,
      });
      const pedestalDisc = new THREE.Mesh(pedestalGeo, pedestalMat);
      pedestalDisc.position.y = 0.002;
      scene.add(pedestalDisc);

      ringGeo = new THREE.RingGeometry(0.95, 1.0, 56);
      ringGeo.rotateX(-Math.PI / 2);
      ringMat = new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: 0.52,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      const glowRing = new THREE.Mesh(ringGeo, ringMat);
      glowRing.position.y = 0.008;
      scene.add(glowRing);

      // Reuse upgraded TALK3D Style Guide host rig (shared cached PBR textures, sculpted hair, hoodie & D-mouth)
      const builtRig = buildCharacterRig(isSoftware ? 1 : 4);
      builtRig.applyPreset('host');
      builtRig.root.scale.setScalar(0.98);
      scene.add(builtRig.root);
      rig = builtRig;

      const camera = new THREE.PerspectiveCamera(30, width / height, 0.1, 25);
      camera.position.set(0, 1.56, 2.48);
      camera.lookAt(0, 1.44, 0);

      ro = new ResizeObserver((entries) => {
        if (disposed || !renderer) return;
        const entry = entries[0];
        if (!entry) return;
        const w = Math.max(240, Math.round(entry.contentRect.width));
        const h = Math.max(280, Math.round(entry.contentRect.height));
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        renderer.setSize(w, h, false);
      });
      ro.observe(container);

      let blinkTimer = 1.9;
      let blinkPhase = 0;
      let lastTs = performance.now();

      const animate = (now: number) => {
        if (disposed || !renderer || !rig) return;
        const dt = Math.min(Math.max((now - lastTs) / 1000, 0.001), 0.05);
        lastTs = now;

        const cfg = liveRef.current;
        const audio = audioMetricsRef.current;

        if (!cfg.reducedMotion && (cfg.isPlaying || cfg.mode !== 'auto')) {
          simTimeRef.current += dt;
        }
        const t = simTimeRef.current;

        // Resolve active emotion, mouth shape & speaking energy for the current mode
        let targetEmotion: DemoEmotionId = cfg.selectedEmotion;
        let targetMouth: DemoMouthShapeId = cfg.selectedMouth;
        let isSpeaking = false;
        let speakEnergy = 0;
        let audioWideBias = 0;

        if (cfg.mode === 'auto') {
          const loopT = t % AUTO_DEMO_DURATION_SEC;
          const beat =
            AUTO_TALKING_SEQUENCE.find((b) => loopT >= b.startSec && loopT < b.endSec) ??
            AUTO_TALKING_SEQUENCE[0];
          targetEmotion = beat.emotion;
          targetMouth = beat.mouth;
          isSpeaking = cfg.isPlaying && beat.speaking;
          speakEnergy = isSpeaking ? beat.energy : 0;

          if (cfg.onAutoBeatChange && beat.label !== lastBeatLabelRef.current) {
            lastBeatLabelRef.current = beat.label;
            cfg.onAutoBeatChange(beat.label, beat.mouth, beat.emotion);
          }
        } else if (cfg.mode === 'emotion') {
          const em = DEMO_EMOTION_MAP[cfg.selectedEmotion];
          targetEmotion = em.id;
          targetMouth = em.defaultMouth;
          speakEnergy = em.id === 'laughing' ? 0.55 : em.id === 'surprised' ? 0.4 : 0.12;
          isSpeaking = em.id === 'laughing' || em.id === 'surprised';
        } else if (cfg.mode === 'mouth') {
          targetEmotion = cfg.selectedMouth === 'smile' ? 'happy' : 'happy';
          targetMouth = cfg.selectedMouth;
          isSpeaking = DEMO_MOUTH_SHAPE_MAP[targetMouth].cavityOpen;
          speakEnergy = DEMO_MOUTH_SHAPE_MAP[targetMouth].jawDrop * 0.7;
        } else if (cfg.mode === 'audio') {
          targetEmotion = cfg.selectedEmotion;
          if (audio.active && audio.energy > 0.06) {
            isSpeaking = true;
            speakEnergy = THREE.MathUtils.clamp(audio.energy * 1.45, 0, 1);
            if (audio.high > audio.low * 1.15 && audio.mid > 0.25) {
              targetMouth = 'wide_vowel';
              audioWideBias = 0.22;
            } else if (audio.low > audio.mid * 1.2 && audio.energy < 0.55) {
              targetMouth = 'rounded_o';
              audioWideBias = -0.18;
            } else if (audio.energy > 0.56) {
              targetMouth = 'wide_open';
            } else if (audio.energy > 0.24) {
              targetMouth = 'slightly_open';
            } else {
              targetMouth = 'narrow_vowel';
            }
          } else {
            targetMouth = 'neutral';
            speakEnergy = 0;
            isSpeaking = false;
          }
        }

        const em = DEMO_EMOTION_MAP[targetEmotion];
        const m = DEMO_MOUTH_SHAPE_MAP[targetMouth];

        // Natural breathing & torso pulse
        const breath = cfg.reducedMotion
          ? 0
          : Math.sin(t * 2.1) * 0.011 + (isSpeaking ? speakEnergy * 0.014 : 0);
        rig.torsoGroup.scale.set(1 + breath * 0.35, 1 + breath * 0.55, 1 + breath * 0.5);

        // Subtle head motion + pointer look-at
        const k = cfg.reducedMotion ? 22 : 10;
        const talkBob =
          cfg.reducedMotion || !isSpeaking ? 0 : Math.sin(t * 8.6) * (0.018 + speakEnergy * 0.025);
        const idleYaw = cfg.reducedMotion ? 0 : Math.sin(t * 0.8) * 0.05;
        const idleRoll = cfg.reducedMotion ? 0 : Math.sin(t * 1.1) * 0.02;
        rig.headGroup.rotation.x = THREE.MathUtils.damp(
          rig.headGroup.rotation.x,
          em.headTiltX + talkBob + pointerPitchRef.current,
          k,
          dt
        );
        rig.headGroup.rotation.y = THREE.MathUtils.damp(
          rig.headGroup.rotation.y,
          em.headTiltY + idleYaw + pointerYawRef.current,
          k,
          dt
        );
        rig.headGroup.rotation.z = THREE.MathUtils.damp(
          rig.headGroup.rotation.z,
          em.headTiltZ + idleRoll,
          k,
          dt
        );

        // Natural eye blinking
        let blinkW = 0;
        if (!cfg.reducedMotion) {
          blinkTimer -= dt;
          if (blinkTimer <= 0 && blinkPhase <= 0) {
            blinkPhase = 0.15;
            blinkTimer = 2.5 + Math.random() * 2.4;
          }
          if (blinkPhase > 0) {
            blinkPhase -= dt;
            blinkW = Math.sin((1 - Math.max(0, blinkPhase / 0.15)) * Math.PI);
          }
        }
        rig.leftUpperLid.rotation.x = THREE.MathUtils.damp(
          rig.leftUpperLid.rotation.x,
          THREE.MathUtils.lerp(em.upperLid, 0.02, blinkW),
          20,
          dt
        );
        rig.rightUpperLid.rotation.x = THREE.MathUtils.damp(
          rig.rightUpperLid.rotation.x,
          THREE.MathUtils.lerp(em.upperLid, 0.02, blinkW),
          20,
          dt
        );
        rig.leftLowerLid.rotation.x = THREE.MathUtils.damp(
          rig.leftLowerLid.rotation.x,
          THREE.MathUtils.lerp(em.lowerLid, 0.15, blinkW),
          20,
          dt
        );
        rig.rightLowerLid.rotation.x = THREE.MathUtils.damp(
          rig.rightLowerLid.rotation.x,
          THREE.MathUtils.lerp(em.lowerLid, 0.15, blinkW),
          20,
          dt
        );

        // Subtle eye saccade following pointer
        const gazeX = THREE.MathUtils.clamp(
          pointerYawRef.current * 0.55 + (cfg.reducedMotion ? 0 : Math.sin(t * 0.9) * 0.03),
          -0.2,
          0.2
        );
        rig.leftEyePivot.rotation.y = THREE.MathUtils.damp(rig.leftEyePivot.rotation.y, gazeX, 14, dt);
        rig.rightEyePivot.rotation.y = THREE.MathUtils.damp(rig.rightEyePivot.rotation.y, gazeX, 14, dt);

        // Expressive eyebrows lifted with talking energy
        const browLift = isSpeaking ? speakEnergy * 0.016 : 0;
        rig.leftBrow.position.y = THREE.MathUtils.damp(rig.leftBrow.position.y, em.browYL + browLift, k, dt);
        rig.rightBrow.position.y = THREE.MathUtils.damp(rig.rightBrow.position.y, em.browYR + browLift, k, dt);
        rig.leftBrow.rotation.z = THREE.MathUtils.damp(rig.leftBrow.rotation.z, em.browRotZL, k, dt);
        rig.rightBrow.rotation.z = THREE.MathUtils.damp(rig.rightBrow.rotation.z, em.browRotZR, k, dt);

        // Articulated curved D-mouth cavity + jaw bounce + teeth + tongue
        const syllableFlutter =
          cfg.mode === 'auto' && isSpeaking && !cfg.reducedMotion
            ? Math.sin(t * 15) * 0.12
            : 0;
        const targetOpen =
          m.cavityOpen || (cfg.mode === 'audio' && audio.active && audio.energy > 0.1);
        rig.mouthCavityGroup.visible = targetOpen;
        rig.closedMouthLine.visible = !targetOpen;

        rig.mouthGroup.position.y = THREE.MathUtils.damp(
          rig.mouthGroup.position.y,
          DEFAULT_MOUTH_Y + m.posYOffset,
          16,
          dt
        );
        if (targetOpen) {
          const sx = THREE.MathUtils.clamp(m.scaleX + audioWideBias, 0.42, 1.32);
          const syBase =
            cfg.mode === 'audio' && audio.active
              ? Math.max(0.28, m.scaleY * (0.6 + speakEnergy * 0.85))
              : m.scaleY + syllableFlutter;
          const sy = THREE.MathUtils.clamp(syBase, 0.24, 1.36);
          rig.mouthCavityGroup.scale.x = THREE.MathUtils.damp(rig.mouthCavityGroup.scale.x, sx, 20, dt);
          rig.mouthCavityGroup.scale.y = THREE.MathUtils.damp(rig.mouthCavityGroup.scale.y, sy, 20, dt);
          rig.upperTeethMesh.visible = m.showTeeth || sy > 0.42;
          rig.tongueMesh.visible = m.showTongue || sy > 0.72;
        } else {
          rig.closedMouthLine.scale.set(
            m.scaleX,
            THREE.MathUtils.clamp(m.closedFlipY, 0.08, 1.3),
            1.0
          );
        }

        // Expressive arm gestures matching emotion state
        const beat = cfg.reducedMotion
          ? 0
          : Math.sin(t * 3.4) * (isSpeaking ? 0.06 + speakEnergy * 0.08 : 0.025);
        let lShX = 0.06;
        let lShZ = 0.16;
        let lElX = -0.24;
        let rShX = -0.62 + beat;
        let rShZ = -0.18;
        let rElX = -0.52;
        let rHandX = Math.PI * 0.56;
        let rCurl = 0.18;

        if (em.armStyle === 'droop') {
          rShX = 0.1;
          rShZ = -0.1;
          rElX = -0.16;
          lShX = 0.1;
          rHandX = Math.PI;
          rCurl = 0.5;
        } else if (em.armStyle === 'assertive') {
          rShX = -0.82 + beat;
          rShZ = -0.22;
          rElX = -0.86;
          lShX = -0.18;
          lElX = -0.45;
          rCurl = 0.92;
        } else if (em.armStyle === 'surprise') {
          rShX = -0.95;
          rShZ = -0.46;
          rElX = -0.9;
          lShX = -0.95;
          lShZ = 0.46;
          lElX = -0.9;
          rCurl = 0.04;
        } else if (em.armStyle === 'thinking') {
          rShX = -1.16;
          rShZ = -0.08;
          rElX = -1.42;
          lShX = -0.12;
          lElX = -0.58;
          rCurl = 0.65;
        } else if (em.armStyle === 'laugh') {
          rShX = -0.8 + beat * 1.4;
          rShZ = -0.34;
          rElX = -0.62;
          lShX = -0.45 - beat;
          lShZ = 0.28;
          lElX = -0.58;
          rCurl = 0.12;
        }

        const ak = cfg.reducedMotion ? 20 : 8;
        rig.leftShoulder.rotation.x = THREE.MathUtils.damp(rig.leftShoulder.rotation.x, lShX, ak, dt);
        rig.leftShoulder.rotation.z = THREE.MathUtils.damp(rig.leftShoulder.rotation.z, lShZ, ak, dt);
        rig.leftElbow.rotation.x = THREE.MathUtils.damp(rig.leftElbow.rotation.x, lElX, ak, dt);
        rig.rightShoulder.rotation.x = THREE.MathUtils.damp(rig.rightShoulder.rotation.x, rShX, ak, dt);
        rig.rightShoulder.rotation.z = THREE.MathUtils.damp(rig.rightShoulder.rotation.z, rShZ, ak, dt);
        rig.rightElbow.rotation.x = THREE.MathUtils.damp(rig.rightElbow.rotation.x, rElX, ak, dt);
        rig.rightHand.root.rotation.x = THREE.MathUtils.damp(rig.rightHand.root.rotation.x, rHandX, ak, dt);
        rig.rightHand.fingers.forEach((f) => {
          f.rotation.x = THREE.MathUtils.damp(f.rotation.x, rCurl * 1.3, 12, dt);
        });

        // Subtle glow ring breathing synchronized with speech energy
        if (ringMat instanceof THREE.MeshBasicMaterial) {
          ringMat.opacity = 0.36 + (isSpeaking ? speakEnergy * 0.42 : 0.08);
          ringMat.color.set(em.accentHex);
        }

        renderer.render(scene, camera);
        rafId = requestAnimationFrame(animate);
      };

      rafId = requestAnimationFrame(animate);
    } catch {
      setFallbackReason('Could not start 3D WebGL preview on this device, showing animated fallback.');
    }

    return () => {
      disposed = true;
      cancelAnimationFrame(rafId);
      ro?.disconnect();
      if (renderer) {
        renderer.domElement.removeEventListener('webglcontextlost', cleanupContextLost);
        try {
          renderer.dispose();
          renderer.forceContextLoss();
        } catch {
          // Ignore teardown race
        }
      }
      envTex?.dispose();
      pedestalGeo?.dispose();
      pedestalMat?.dispose();
      ringGeo?.dispose();
      ringMat?.dispose();
      rig?.dispose();
    };
  }, [audioMetricsRef]);

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (liveRef.current.reducedMotion) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const nx = (e.clientX - rect.left) / Math.max(1, rect.width) - 0.5;
    const ny = (e.clientY - rect.top) / Math.max(1, rect.height) - 0.5;
    pointerYawRef.current = THREE.MathUtils.clamp(nx * 0.42, -0.22, 0.22);
    pointerPitchRef.current = THREE.MathUtils.clamp(ny * 0.2, -0.1, 0.1);
  };

  const handlePointerLeave = () => {
    pointerYawRef.current = 0;
    pointerPitchRef.current = 0;
  };

  if (fallbackReason) {
    return (
      <StaticAvatarFallback
        emotion={selectedEmotion}
        mouth={selectedMouth}
        reason={fallbackReason}
      />
    );
  }

  return (
    <div
      ref={containerRef}
      onPointerMove={handlePointerMove}
      onPointerLeave={handlePointerLeave}
      className="h-full w-full touch-pan-y select-none"
      aria-label="Interactive 3D talking avatar demonstration canvas"
    />
  );
};

export default LipSyncDemoCanvas;
