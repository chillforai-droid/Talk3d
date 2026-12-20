import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import type { CharacterConfig } from '../types/talk3d';
import { buildTalkingCharacter } from './characterRig';
import { createRestVisemes } from './lipSyncEngine';
import { detectSoftwareWebGL, isWebGlAvailable } from './webglDetect';

const snapshotCache = new Map<string, string>();
let sharedRenderer: THREE.WebGLRenderer | null = null;
let sharedEnv: THREE.Texture | null = null;

export function getCachedCharacterSnapshot(characterId: string): string | null {
  return snapshotCache.get(characterId) ?? null;
}

export function invalidateCharacterSnapshot(characterId: string): void {
  snapshotCache.delete(characterId);
}

function ensureRenderer(): { renderer: THREE.WebGLRenderer; env: THREE.Texture } | null {
  if (!isWebGlAvailable()) return null;
  if (!sharedRenderer) {
    try {
      const isSoftware = detectSoftwareWebGL();
      const canvas = document.createElement('canvas');
      canvas.width = 400;
      canvas.height = 440;
      sharedRenderer = new THREE.WebGLRenderer({
        canvas,
        antialias: !isSoftware,
        alpha: true,
        preserveDrawingBuffer: true,
        powerPreference: 'default',
      });
      sharedRenderer.setSize(400, 440, false);
      sharedRenderer.setPixelRatio(1);
      sharedRenderer.outputColorSpace = THREE.SRGBColorSpace;
      sharedRenderer.toneMapping = THREE.ACESFilmicToneMapping;
      sharedRenderer.toneMappingExposure = 1.1;
      sharedRenderer.setClearColor(0x000000, 0);

      const pmrem = new THREE.PMREMGenerator(sharedRenderer);
      const roomEnv = new RoomEnvironment();
      sharedEnv = pmrem.fromScene(roomEnv, 0.04).texture;
      roomEnv.dispose();
      pmrem.dispose();
    } catch (err) {
      console.warn('[thumbnailRenderer] WebGL thumbnail initialization failed:', err);
      disposeThumbnailRenderer();
      return null;
    }
  }
  return sharedRenderer && sharedEnv ? { renderer: sharedRenderer, env: sharedEnv } : null;
}

export function disposeThumbnailRenderer(): void {
  try {
    sharedEnv?.dispose();
  } catch {
    // Ignore
  }
  sharedEnv = null;
  if (sharedRenderer) {
    try {
      sharedRenderer.dispose();
      sharedRenderer.forceContextLoss();
    } catch {
      // Ignore
    }
    sharedRenderer = null;
  }
}

/**
 * Renders a crisp, genuine 3D WebGL portrait of a character using a single shared
 * offscreen renderer so mobile browsers never run out of WebGL contexts.
 */
export function renderCharacter3DSnapshot(config: CharacterConfig): string | null {
  const cached = snapshotCache.get(config.id);
  if (cached) return cached;

  const ctx = ensureRenderer();
  if (!ctx) return null;

  const { renderer, env } = ctx;
  const isSoftware = detectSoftwareWebGL();
  const scene = new THREE.Scene();
  scene.environment = env;

  const hemi = new THREE.HemisphereLight(0xc4d4ff, 0x262040, 0.95);
  scene.add(hemi);

  const key = new THREE.DirectionalLight(0xfff0dc, 2.05);
  key.position.set(2.4, 3.6, 3.8);
  scene.add(key);

  const fill = new THREE.DirectionalLight(0xd6d3ff, 0.58);
  fill.position.set(-2.3, 1.4, 2.9);
  scene.add(fill);

  // Dual-glow TALK3D Style Guide rim lights (cool sky left + soft violet right)
  const rimCyan = new THREE.DirectionalLight(0x38bdf8, 1.35);
  rimCyan.position.set(-2.8, 2.3, -2.2);
  scene.add(rimCyan);

  const rimViolet = new THREE.DirectionalLight(0xa78bfa, 1.15);
  rimViolet.position.set(2.6, 2.0, -2.4);
  scene.add(rimViolet);

  const rig = buildTalkingCharacter(config, isSoftware);
  scene.add(rig.root);

  const archetype = config.archetype ?? config.emotion;
  const poseReaction = config.defaultReaction ?? config.emotion;
  const isAnimal = config.speciesGroup === 'animal';
  // Pose each character with an expressive signature thumbnail moment
  const poseVisemes = createRestVisemes();
  if (archetype === 'funny' || poseReaction === 'funny' || poseReaction === 'laughing') {
    poseVisemes.rest = 0.2;
    poseVisemes.AA = 0.6;
    poseVisemes.EE = 0.5;
  } else if (archetype === 'shocked' || poseReaction === 'shocked') {
    poseVisemes.rest = 0.2;
    poseVisemes.OH = 0.8;
  } else if (archetype === 'angry' || poseReaction === 'angry') {
    poseVisemes.rest = 0.4;
    poseVisemes.EE = 0.35;
  } else if (archetype === 'girl' || archetype === 'grandma' || isAnimal) {
    poseVisemes.rest = 0.45;
    poseVisemes.EE = 0.42;
    poseVisemes.IH = 0.24;
  } else if (archetype === 'grandpa') {
    poseVisemes.rest = 0.55;
    poseVisemes.IH = 0.28;
  }

  rig.update(
    {
      timeSec: 1.15,
      isSpeaking:
        isAnimal ||
        archetype === 'funny' ||
        archetype === 'shocked' ||
        archetype === 'girl' ||
        archetype === 'grandma',
      energy:
        archetype === 'funny'
          ? 0.65
          : archetype === 'shocked'
            ? 0.72
            : isAnimal
              ? 0.42
              : archetype === 'girl' || archetype === 'grandma'
                ? 0.36
                : 0.25,
      onsetStrength: archetype === 'shocked' ? 0.6 : 0,
      visemes: poseVisemes,
      reaction: poseReaction,
    },
    0.05
  );

  // Three-quarter angle so beaks, horns, ears, elephant trunk, lion mane, hair bun, iron mask & medallions read clearly
  rig.root.rotation.y =
    archetype === 'rooster' || archetype === 'parrot' || archetype === 'elephant'
      ? -0.28
      : archetype === 'love' || archetype === 'girl'
        ? -0.18
        : archetype === 'grandma'
          ? -0.22
          : archetype === 'doom'
            ? 0.08
            : archetype === 'angry' || archetype === 'grandpa' || archetype === 'goat' || archetype === 'cow'
              ? 0.2
              : 0.14;

  const isStudioHero = archetype.startsWith('studio-');
  const camera = new THREE.PerspectiveCamera(32, 400 / 440, 0.1, 30);
  if (isStudioHero) {
    camera.position.set(0, 1.54, 2.85);
    camera.lookAt(0, 1.36, 0);
  } else {
    camera.position.set(0, 1.46, isAnimal ? 3.55 : 3.38);
    camera.lookAt(0, isAnimal ? 1.24 : 1.32, 0);
  }

  renderer.render(scene, camera);
  const url = renderer.domElement.toDataURL('image/png');

  rig.dispose();
  snapshotCache.set(config.id, url);
  return url;
}
