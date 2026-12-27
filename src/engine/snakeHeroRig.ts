import * as THREE from 'three';
import type { ActionType, CharacterConfig, ReactionType, VisemeWeights } from '../types/talk3d';
import type { TalkingAnimationState, TalkingRigHandle } from './characterRig';
import { hasCustomSeatFurniture } from '../config/appConfig';
import { createActionSmoother, createStudioStool, updateActionPose } from './actionAnimator';
import { createCharacterProps } from './propBuilder';
import { createUniversalReactionVfx } from './reactionVfx';
import { createEyebrowGeometry } from './charStudio/geometry';
import { getSharedFabricBumpTexture, getSharedSoulfulEyeTexture } from './charStudio/sharedTextures';
import { applyUniversalCustomization } from './universalCustomizer';
import { createSpeechMotionTracker, updateNaturalSpeechMotion } from './naturalSpeechMotion';

interface SnakeReactionPose {
  upperLid: number;
  lowerLid: number;
  browYL: number;
  browYR: number;
  browRotZL: number;
  browRotZR: number;
  headTiltX: number;
  headTiltZ: number;
  hoodFlare: number;
  jawBias: number;
  mouthOpenDefault: boolean;
  tongueOutFreq: number;
  teethVisible: boolean;
  cheekOpacity: number;
}

const ZERO_VISEMES: VisemeWeights = {
  rest: 1,
  AA: 0,
  EE: 0,
  IH: 0,
  OH: 0,
  OU: 0,
  FV: 0,
  MBP: 0,
};

const BASE_BROW_Y = 0.142;

const SNAKE_REACTIONS: Record<ReactionType, SnakeReactionPose> = {
  funny: {
    upperLid: -1.24,
    lowerLid: 0.72,
    browYL: BASE_BROW_Y + 0.014,
    browYR: BASE_BROW_Y + 0.032,
    browRotZL: -0.08,
    browRotZR: 0.22,
    headTiltX: -0.04,
    headTiltZ: 0.1,
    hoodFlare: 1.08,
    jawBias: 0.14,
    mouthOpenDefault: false,
    tongueOutFreq: 1.0,
    teethVisible: true,
    cheekOpacity: 0.4,
  },
  laughing: {
    upperLid: -0.22,
    lowerLid: 0.26,
    browYL: BASE_BROW_Y + 0.032,
    browYR: BASE_BROW_Y + 0.032,
    browRotZL: 0.12,
    browRotZR: -0.12,
    headTiltX: -0.12,
    headTiltZ: 0.08,
    hoodFlare: 1.24,
    jawBias: 0.62,
    mouthOpenDefault: true,
    tongueOutFreq: 1.5,
    teethVisible: true,
    cheekOpacity: 0.58,
  },
  love: {
    upperLid: -1.0,
    lowerLid: 0.6,
    browYL: BASE_BROW_Y + 0.02,
    browYR: BASE_BROW_Y + 0.02,
    browRotZL: 0.12,
    browRotZR: -0.12,
    headTiltX: -0.05,
    headTiltZ: 0.12,
    hoodFlare: 1.04,
    jawBias: 0.06,
    mouthOpenDefault: false,
    tongueOutFreq: 0.8,
    teethVisible: false,
    cheekOpacity: 0.66,
  },
  party: {
    upperLid: -1.26,
    lowerLid: 0.78,
    browYL: BASE_BROW_Y + 0.028,
    browYR: BASE_BROW_Y + 0.028,
    browRotZL: -0.06,
    browRotZR: 0.06,
    headTiltX: -0.06,
    headTiltZ: 0.09,
    hoodFlare: 1.18,
    jawBias: 0.32,
    mouthOpenDefault: true,
    tongueOutFreq: 1.6,
    teethVisible: true,
    cheekOpacity: 0.5,
  },
  sad: {
    upperLid: -0.58,
    lowerLid: 0.42,
    browYL: BASE_BROW_Y - 0.008,
    browYR: BASE_BROW_Y - 0.008,
    browRotZL: 0.24,
    browRotZR: -0.24,
    headTiltX: 0.16,
    headTiltZ: -0.08,
    hoodFlare: 0.86,
    jawBias: 0,
    mouthOpenDefault: false,
    tongueOutFreq: 0.2,
    teethVisible: false,
    cheekOpacity: 0.16,
  },
  crying: {
    upperLid: -0.3,
    lowerLid: 0.24,
    browYL: BASE_BROW_Y - 0.012,
    browYR: BASE_BROW_Y - 0.012,
    browRotZL: 0.3,
    browRotZR: -0.3,
    headTiltX: 0.18,
    headTiltZ: 0.04,
    hoodFlare: 0.82,
    jawBias: 0.45,
    mouthOpenDefault: true,
    tongueOutFreq: 0,
    teethVisible: false,
    cheekOpacity: 0.28,
  },
  angry: {
    upperLid: -0.66,
    lowerLid: 0.52,
    browYL: BASE_BROW_Y - 0.022,
    browYR: BASE_BROW_Y - 0.022,
    browRotZL: -0.28,
    browRotZR: 0.28,
    headTiltX: 0.1,
    headTiltZ: 0,
    hoodFlare: 1.32,
    jawBias: 0.28,
    mouthOpenDefault: true,
    tongueOutFreq: 1.8,
    teethVisible: true,
    cheekOpacity: 0.14,
  },
  shocked: {
    upperLid: -1.34,
    lowerLid: 0.94,
    browYL: BASE_BROW_Y + 0.05,
    browYR: BASE_BROW_Y + 0.05,
    browRotZL: -0.04,
    browRotZR: 0.04,
    headTiltX: -0.1,
    headTiltZ: 0.02,
    hoodFlare: 1.36,
    jawBias: 0.72,
    mouthOpenDefault: true,
    tongueOutFreq: 0.6,
    teethVisible: true,
    cheekOpacity: 0.1,
  },
  scared: {
    upperLid: -1.28,
    lowerLid: 0.88,
    browYL: BASE_BROW_Y + 0.036,
    browYR: BASE_BROW_Y + 0.036,
    browRotZL: 0.26,
    browRotZR: -0.26,
    headTiltX: 0.08,
    headTiltZ: 0.06,
    hoodFlare: 0.9,
    jawBias: 0.36,
    mouthOpenDefault: true,
    tongueOutFreq: 0.3,
    teethVisible: true,
    cheekOpacity: 0.12,
  },
  sleepy: {
    upperLid: -0.24,
    lowerLid: 0.28,
    browYL: BASE_BROW_Y - 0.01,
    browYR: BASE_BROW_Y - 0.01,
    browRotZL: 0.08,
    browRotZR: -0.08,
    headTiltX: 0.14,
    headTiltZ: 0.14,
    hoodFlare: 0.84,
    jawBias: 0.1,
    mouthOpenDefault: false,
    tongueOutFreq: 0.1,
    teethVisible: false,
    cheekOpacity: 0.3,
  },
};

function createSnakeScaleTexture(baseHex: string, accentHex: string, anisotropy: number): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, size, size);

  const baseColor = new THREE.Color(baseHex);
  const darkHex = `#${baseColor.clone().multiplyScalar(0.68).getHexString()}`;
  const lightHex = `#${baseColor.clone().lerp(new THREE.Color('#D9F99D'), 0.38).getHexString()}`;

  // Overlapping glossy cartoon diamond scales
  const rows = 12;
  const cols = 10;
  const cw = size / cols;
  const rh = size / rows;
  for (let r = -1; r <= rows; r++) {
    for (let c = -1; c <= cols; c++) {
      const cx = (c + (r % 2 === 0 ? 0 : 0.5)) * cw;
      const cy = r * rh;
      const g = ctx.createRadialGradient(cx, cy - rh * 0.18, 2, cx, cy, cw * 0.6);
      g.addColorStop(0, lightHex);
      g.addColorStop(0.7, baseHex);
      g.addColorStop(1, darkHex);
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.ellipse(cx, cy, cw * 0.5, rh * 0.58, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(0,0,0,0.16)';
      ctx.lineWidth = 1.4;
      ctx.stroke();
    }
  }

  // Playful subtle spotted comedy chevrons along spine
  ctx.fillStyle = accentHex;
  ctx.globalAlpha = 0.24;
  for (let i = 0; i < 6; i++) {
    const y = (i / 6) * size + 20;
    ctx.beginPath();
    ctx.ellipse(size * 0.5, y, 28, 11, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 3);
  tex.anisotropy = anisotropy;
  return tex;
}

function createBellyScuteTexture(bellyHex: string, anisotropy: number): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.fillStyle = bellyHex;
  ctx.fillRect(0, 0, size, size);
  for (let y = 0; y < size; y += 16) {
    ctx.strokeStyle = 'rgba(120, 88, 22, 0.24)';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.quadraticCurveTo(size / 2, y + 6, size, y);
    ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1, 3);
  tex.anisotropy = anisotropy;
  return tex;
}

/**
 * Original TALK3D flagship Funny Snake 3D Hero rig ("Naagu · नागू").
 * Built 100% in code with iridescent emerald diamond scales, coiled springy body,
 * expressive flaring cobra hood with comedy spectacle marks, giant mismatched goofy Pixar eyes,
 * hinged talking jaw with silly cartoon fangs, flicking forked tongue, striped bow tie,
 * wagging rattle tail tip, and full universal live customization support.
 */
export function buildSnakeHeroCharacter(
  config: CharacterConfig,
  isSoftwareGl: boolean
): TalkingRigHandle {
  const disposables: Array<{ dispose: () => void }> = [];
  const track = <T extends { dispose: () => void }>(item: T): T => {
    disposables.push(item);
    return item;
  };

  const maxAnisotropy = isSoftwareGl ? 1 : 4;
  const root = new THREE.Group();
  root.name = `talk3d_snake_hero_${config.id}`;

  const bodyPivot = new THREE.Group();
  bodyPivot.name = 'naagu_body_pivot';
  root.add(bodyPivot);

  // Soft floor contact shadow grounded at y = 0
  const shadowGeo = track(new THREE.CircleGeometry(0.56, 36));
  shadowGeo.rotateX(-Math.PI / 2);
  const shadowMat = track(
    new THREE.MeshBasicMaterial({
      color: 0x050816,
      transparent: true,
      opacity: 0.36,
      depthWrite: false,
    })
  );
  const shadowMesh = new THREE.Mesh(shadowGeo, shadowMat);
  shadowMesh.position.y = 0.004;
  bodyPivot.add(shadowMesh);

  // Colors & procedural PBR textures
  const skinHex = config.skinColor || '#22C55E';
  const bellyHex = config.outfitAccent || '#FDE68A';
  const bowHex = config.outfitColor || '#EF4444';
  const markHex = '#FACC15';
  const eyeHex = config.eyeColor || '#B45309';

  const scaleTex = createSnakeScaleTexture(skinHex, markHex, maxAnisotropy);
  if (scaleTex) track(scaleTex);
  const bellyTex = createBellyScuteTexture(bellyHex, maxAnisotropy);
  if (bellyTex) track(bellyTex);
  const fabricBump = getSharedFabricBumpTexture(maxAnisotropy) ?? undefined;
  const eyeMap = getSharedSoulfulEyeTexture(eyeHex, maxAnisotropy) ?? undefined;

  const scaleMat = track(
    new THREE.MeshPhysicalMaterial({
      color: scaleTex ? 0xffffff : new THREE.Color(skinHex),
      ...(scaleTex ? { map: scaleTex } : {}),
      roughness: 0.36,
      metalness: 0.06,
      clearcoat: 0.58,
      clearcoatRoughness: 0.24,
      sheen: 0.3,
      sheenColor: new THREE.Color('#BEF264'),
    })
  );
  const bellyMat = track(
    new THREE.MeshStandardMaterial({
      color: bellyTex ? 0xffffff : new THREE.Color(bellyHex),
      ...(bellyTex ? { map: bellyTex } : {}),
      roughness: 0.62,
      metalness: 0.02,
    })
  );
  const bowMat = track(
    new THREE.MeshPhysicalMaterial({
      color: new THREE.Color(bowHex),
      ...(fabricBump ? { bumpMap: fabricBump, bumpScale: 0.005 } : {}),
      roughness: 0.64,
      metalness: 0.02,
      sheen: 0.45,
      sheenColor: new THREE.Color('#FECACA'),
    })
  );
  const markMat = track(
    new THREE.MeshStandardMaterial({
      color: markHex,
      emissive: '#CA8A04',
      emissiveIntensity: 0.25,
      roughness: 0.32,
      metalness: 0.15,
    })
  );
  const eyeMat = track(
    new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      ...(eyeMap ? { map: eyeMap } : {}),
      roughness: 0.05,
      metalness: 0.0,
      clearcoat: 1.0,
      clearcoatRoughness: 0.02,
    })
  );
  const browMat = track(
    new THREE.MeshStandardMaterial({
      color: '#14532D',
      roughness: 0.48,
      metalness: 0.05,
    })
  );
  const cavityMat = track(new THREE.MeshStandardMaterial({ color: '#4C0519', roughness: 0.92 }));
  const fangMat = track(
    new THREE.MeshPhysicalMaterial({
      color: '#FFFBEB',
      roughness: 0.16,
      metalness: 0.02,
      clearcoat: 0.7,
    })
  );
  const tongueMat = track(
    new THREE.MeshPhysicalMaterial({
      color: '#F43F5E',
      roughness: 0.32,
      metalness: 0.02,
      clearcoat: 0.4,
    })
  );
  const blushMat = track(
    new THREE.MeshBasicMaterial({
      color: config.cheekColor || '#FB7185',
      transparent: true,
      opacity: 0.4,
      depthWrite: false,
    })
  );
  const goldMat = track(
    new THREE.MeshStandardMaterial({
      color: '#F5C451',
      roughness: 0.26,
      metalness: 0.82,
    })
  );

  // ---------------- COILED SPRINGY SNAKE BASE (Grounded flat at y = 0!) ----------------
  const coilGroup = new THREE.Group();
  coilGroup.name = 'naagu_coil_base';
  bodyPivot.add(coilGroup);

  const coilBottom = new THREE.Mesh(track(new THREE.TorusGeometry(0.32, 0.115, 20, 48)), scaleMat);
  coilBottom.rotation.x = Math.PI / 2;
  coilBottom.position.y = 0.112;
  coilBottom.castShadow = true;
  coilBottom.receiveShadow = true;
  coilGroup.add(coilBottom);

  const coilMid = new THREE.Mesh(track(new THREE.TorusGeometry(0.235, 0.102, 18, 44)), scaleMat);
  coilMid.rotation.x = Math.PI / 2;
  coilMid.position.set(0.018, 0.275, -0.01);
  coilMid.castShadow = true;
  coilMid.receiveShadow = true;
  coilGroup.add(coilMid);

  const coilTop = new THREE.Mesh(track(new THREE.TorusGeometry(0.155, 0.088, 16, 36)), scaleMat);
  coilTop.rotation.x = Math.PI / 2;
  coilTop.position.set(-0.012, 0.415, 0.0);
  coilTop.castShadow = true;
  coilGroup.add(coilTop);

  // Cute wagging segmented rattle tail sticking out cheerfully to the right
  const rattlePivot = new THREE.Group();
  rattlePivot.name = 'naagu_rattle_tail';
  rattlePivot.position.set(0.38, 0.12, 0.12);
  rattlePivot.rotation.set(-0.18, 0.24, -0.35);
  const tailCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.08, -0.01, -0.06),
    new THREE.Vector3(0.04, 0.05, 0.02),
    new THREE.Vector3(0.14, 0.17, 0.06),
    new THREE.Vector3(0.17, 0.3, 0.04),
  ]);
  const tailStem = new THREE.Mesh(track(new THREE.TubeGeometry(tailCurve, 18, 0.046, 12, false)), scaleMat);
  tailStem.castShadow = true;
  rattlePivot.add(tailStem);
  for (let i = 0; i < 4; i++) {
    const bead = new THREE.Mesh(track(new THREE.SphereGeometry(0.036 - i * 0.0055, 12, 10)), markMat);
    bead.scale.set(1.0, 1.32, 1.0);
    bead.position.set(0.17, 0.33 + i * 0.042, 0.04);
    rattlePivot.add(bead);
  }
  coilGroup.add(rattlePivot);

  // ---------------- UPRIGHT SWAYING S-CURVE NECK & RIBBED BELLY ----------------
  const torsoGroup = new THREE.Group();
  torsoGroup.name = 'naagu_torso';
  torsoGroup.position.set(0, 0.42, 0);
  bodyPivot.add(torsoGroup);

  const spineCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0.0, 0.0),
    new THREE.Vector3(-0.028, 0.22, 0.04),
    new THREE.Vector3(0.022, 0.48, 0.065),
    new THREE.Vector3(0, 0.72, 0.02),
    new THREE.Vector3(0, 0.9, 0.015),
  ]);
  const neckTube = new THREE.Mesh(track(new THREE.TubeGeometry(spineCurve, 30, 0.118, 20, false)), scaleMat);
  neckTube.castShadow = true;
  neckTube.receiveShadow = true;
  torsoGroup.add(neckTube);

  // Cream ribbed front belly plate following the S-curve
  const bellyCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0.02, 0.068),
    new THREE.Vector3(-0.024, 0.22, 0.108),
    new THREE.Vector3(0.018, 0.48, 0.132),
    new THREE.Vector3(0, 0.72, 0.088),
    new THREE.Vector3(0, 0.86, 0.08),
  ]);
  const bellyTube = new THREE.Mesh(track(new THREE.TubeGeometry(bellyCurve, 26, 0.072, 16, false)), bellyMat);
  bellyTube.scale.set(1.06, 1.0, 0.72);
  torsoGroup.add(bellyTube);

  // Playful comedy red polka bow tie around throat!
  const bowGroup = new THREE.Group();
  bowGroup.name = 'naagu_bow_tie';
  bowGroup.position.set(0, 0.56, 0.165);
  const bowKnot = new THREE.Mesh(track(new THREE.SphereGeometry(0.032, 12, 10)), bowMat);
  bowKnot.scale.set(0.95, 0.88, 0.75);
  bowGroup.add(bowKnot);
  for (const s of [-1, 1] as const) {
    const wing = new THREE.Mesh(track(new THREE.ConeGeometry(0.062, 0.11, 14)), bowMat);
    wing.rotation.z = s * (Math.PI * 0.5);
    wing.scale.set(0.85, 1.0, 0.5);
    wing.position.set(s * 0.064, 0, -0.005);
    wing.castShadow = true;
    bowGroup.add(wing);

    const dot = new THREE.Mesh(track(new THREE.SphereGeometry(0.012, 8, 8)), goldMat);
    dot.position.set(s * 0.062, 0.01, 0.022);
    bowGroup.add(dot);
  }
  torsoGroup.add(bowGroup);

  // Invisible prop anchor pivots so hand-held studio props mount cleanly beside Naagu
  const leftAnchor = new THREE.Group();
  leftAnchor.position.set(-0.24, 0.58, 0.12);
  torsoGroup.add(leftAnchor);
  const rightAnchor = new THREE.Group();
  rightAnchor.position.set(0.24, 0.58, 0.12);
  torsoGroup.add(rightAnchor);

  // ---------------- EXPRESSIVE FLARING COBRA HOOD ----------------
  const headGroup = new THREE.Group();
  headGroup.name = 'naagu_head';
  headGroup.position.set(0, 0.94, 0.035);
  torsoGroup.add(headGroup);

  const hoodPivot = new THREE.Group();
  hoodPivot.name = 'naagu_cobra_hood';
  hoodPivot.position.set(0, -0.1, -0.075);
  headGroup.add(hoodPivot);

  const hoodShape = new THREE.Shape();
  hoodShape.moveTo(0, -0.28);
  hoodShape.bezierCurveTo(0.28, -0.24, 0.42, -0.02, 0.36, 0.2);
  hoodShape.bezierCurveTo(0.28, 0.36, 0.12, 0.4, 0, 0.38);
  hoodShape.bezierCurveTo(-0.12, 0.4, -0.28, 0.36, -0.36, 0.2);
  hoodShape.bezierCurveTo(-0.42, -0.02, -0.28, -0.24, 0, -0.28);
  const hoodGeo = track(
    new THREE.ExtrudeGeometry(hoodShape, {
      depth: 0.056,
      bevelEnabled: true,
      bevelThickness: 0.026,
      bevelSize: 0.024,
      bevelSegments: 4,
    })
  );
  hoodGeo.center();
  const hoodMesh = new THREE.Mesh(hoodGeo, scaleMat);
  hoodMesh.castShadow = true;
  hoodMesh.receiveShadow = true;
  hoodPivot.add(hoodMesh);

  // Soft cream inner cobra hood belly lining
  const innerHood = new THREE.Mesh(track(new THREE.SphereGeometry(0.27, 24, 18)), bellyMat);
  innerHood.scale.set(1.16, 0.98, 0.18);
  innerHood.position.set(0, -0.01, 0.038);
  hoodPivot.add(innerHood);

  // Iconic goofy golden spectacle U-markings on the BACK of the hood
  for (const s of [-1, 1] as const) {
    const specRing = new THREE.Mesh(track(new THREE.TorusGeometry(0.068, 0.015, 8, 22)), markMat);
    specRing.position.set(s * 0.125, 0.06, -0.054);
    hoodPivot.add(specRing);
    const specDot = new THREE.Mesh(track(new THREE.SphereGeometry(0.024, 10, 10)), browMat);
    specDot.position.set(s * 0.125, 0.06, -0.056);
    hoodPivot.add(specDot);
  }
  const specBridge = new THREE.Mesh(track(new THREE.TorusGeometry(0.088, 0.012, 8, 20, Math.PI)), markMat);
  specBridge.position.set(0, 0.035, -0.054);
  specBridge.rotation.z = Math.PI;
  hoodPivot.add(specBridge);

  // ---------------- GOOFY SCULPTED SNAKE HEAD, BIG EYES & HINGED FANGY JAW ----------------
  const skull = new THREE.Mesh(track(new THREE.SphereGeometry(0.195, 32, 24)), scaleMat);
  skull.scale.set(1.18, 0.9, 1.08);
  skull.castShadow = true;
  skull.receiveShadow = true;
  headGroup.add(skull);

  // Broad rounded goofy upper snout
  const snout = new THREE.Mesh(track(new THREE.SphereGeometry(0.15, 26, 20)), scaleMat);
  snout.scale.set(1.26, 0.66, 1.15);
  snout.position.set(0, -0.035, 0.145);
  snout.castShadow = true;
  headGroup.add(snout);

  // Cute tiny nostrils on top of snout
  const nostrilGeo = track(new THREE.SphereGeometry(0.016, 10, 8));
  for (const s of [-1, 1] as const) {
    const nostril = new THREE.Mesh(nostrilGeo, browMat);
    nostril.position.set(s * 0.052, -0.012, 0.292);
    nostril.scale.set(0.95, 0.72, 0.52);
    headGroup.add(nostril);
  }

  // Rosy comedy cheek blushes
  const blushGeo = track(new THREE.CircleGeometry(0.048, 18));
  for (const s of [-1, 1] as const) {
    const blush = new THREE.Mesh(blushGeo, blushMat);
    blush.scale.set(1.25, 0.72, 1);
    blush.position.set(s * 0.158, -0.036, 0.165);
    blush.rotation.y = s * 0.58;
    headGroup.add(blush);
  }

  // Giant goofy comedy Pixar eyes (slightly asymmetric scale for instant laugh-out-loud charm!)
  const eyeBallGeoL = track(new THREE.SphereGeometry(0.082, 32, 24));
  eyeBallGeoL.rotateY(-Math.PI * 0.5);
  const eyeBallGeoR = track(new THREE.SphereGeometry(0.072, 32, 24));
  eyeBallGeoR.rotateY(-Math.PI * 0.5);

  const createEyeUnit = (side: -1 | 1) => {
    const r = side === -1 ? 0.082 : 0.072;
    const socket = new THREE.Group();
    socket.position.set(side * 0.105, 0.088, 0.168);

    // Subtle proud eye-socket rim bump behind eyeball
    const rim = new THREE.Mesh(track(new THREE.SphereGeometry(r + 0.016, 18, 14)), scaleMat);
    rim.position.set(0, 0.004, -0.018);
    socket.add(rim);

    const eyePivot = new THREE.Group();
    eyePivot.add(new THREE.Mesh(side === -1 ? eyeBallGeoL : eyeBallGeoR, eyeMat));
    socket.add(eyePivot);

    const upperLid = new THREE.Group();
    upperLid.add(
      new THREE.Mesh(track(new THREE.SphereGeometry(r + 0.005, 24, 14, 0, Math.PI * 2, 0, Math.PI * 0.5)), scaleMat)
    );
    upperLid.rotation.x = -1.24;
    socket.add(upperLid);

    const lowerLid = new THREE.Group();
    lowerLid.add(
      new THREE.Mesh(track(new THREE.SphereGeometry(r + 0.0045, 22, 12, 0, Math.PI * 2, Math.PI * 0.52, Math.PI * 0.48)), scaleMat)
    );
    lowerLid.rotation.x = 0.72;
    socket.add(lowerLid);

    headGroup.add(socket);
    return { eyePivot, upperLid, lowerLid };
  };
  const leftEye = createEyeUnit(-1);
  const rightEye = createEyeUnit(1);

  // Expressive goofy eyebrows floating cleanly above the oversized eyes
  const browGeo = track(createEyebrowGeometry(0.115, 0.026, 0.02));
  const createBrow = (side: -1 | 1) => {
    const group = new THREE.Group();
    group.position.set(side * 0.108, BASE_BROW_Y + 0.05, 0.195);
    const mesh = new THREE.Mesh(browGeo, browMat);
    if (side === -1) mesh.scale.x = -1;
    mesh.castShadow = true;
    group.add(mesh);
    headGroup.add(group);
    return group;
  };
  const leftBrow = createBrow(-1);
  const rightBrow = createBrow(1);

  // Upper silly fangs peeking playfully below upper lip
  const fangGeo = track(new THREE.ConeGeometry(0.017, 0.058, 12));
  fangGeo.rotateX(Math.PI);
  for (const s of [-1, 1] as const) {
    const fang = new THREE.Mesh(fangGeo, fangMat);
    fang.position.set(s * 0.072, -0.105, 0.258);
    fang.rotation.z = s * 0.1;
    headGroup.add(fang);
  }

  // Hinged comedy talking lower jaw + inner cavity + flickering forked red tongue!
  const mouthCavity = new THREE.Mesh(track(new THREE.SphereGeometry(0.112, 20, 14)), cavityMat);
  mouthCavity.scale.set(1.22, 0.58, 0.85);
  mouthCavity.position.set(0, -0.098, 0.175);
  headGroup.add(mouthCavity);

  const jawPivot = new THREE.Group();
  jawPivot.name = 'naagu_jaw_pivot';
  jawPivot.position.set(0, -0.088, 0.055);
  const jawMesh = new THREE.Mesh(track(new THREE.SphereGeometry(0.145, 24, 16)), bellyMat);
  jawMesh.scale.set(1.16, 0.42, 1.15);
  jawMesh.position.set(0, -0.036, 0.11);
  jawMesh.castShadow = true;
  jawPivot.add(jawMesh);
  headGroup.add(jawPivot);

  // Flicking forked red comedy tongue!
  const tonguePivot = new THREE.Group();
  tonguePivot.name = 'naagu_forked_tongue';
  tonguePivot.position.set(0, -0.098, 0.235);
  const tongueStem = new THREE.Mesh(track(new THREE.BoxGeometry(0.032, 0.008, 0.14)), tongueMat);
  tongueStem.position.z = 0.068;
  tonguePivot.add(tongueStem);
  for (const s of [-1, 1] as const) {
    const fork = new THREE.Mesh(track(new THREE.ConeGeometry(0.014, 0.055, 8)), tongueMat);
    fork.rotation.x = Math.PI * 0.5;
    fork.rotation.z = s * 0.36;
    fork.position.set(s * 0.018, 0, 0.155);
    tonguePivot.add(fork);
  }
  headGroup.add(tonguePivot);

  // ---------------- STUDIO STOOL, PROPS, VFX & UNIVERSAL CUSTOMIZER ----------------
  const stool = createStudioStool(root, disposables, bowHex, 0.34);
  stool.scale.setScalar(0.0001);
  stool.visible = false;

  const props = createCharacterProps({
    headPivot: headGroup,
    bodyPivot,
    rightHandPivot: rightAnchor,
    leftHandPivot: leftAnchor,
    isAnimal: true,
    eyeY: 0.088,
    eyeZ: 0.25,
    crownY: 0.185,
    headScale: 0.72,
    handScale: 0.65,
  });

  const vfx = createUniversalReactionVfx(headGroup, disposables, {
    eyeOffsetX: 0.105,
    eyeY: 0.08,
    faceZ: 0.255,
    orbitRadius: 0.48,
    veinPos: [0.18, 0.2, 0.22],
  });

  const ov = config.appearanceOverride;
  if (ov?.skinColor) {
    scaleMat.map = null;
    scaleMat.color.set(ov.skinColor);
  }
  if (ov?.outfitAccent) {
    bellyMat.map = null;
    bellyMat.color.set(ov.outfitAccent);
  }
  const customFit = applyUniversalCustomization(
    config,
    {
      root,
      headPivot: headGroup,
      bodyPivot,
      torsoGroup,
      leftHandPivot: leftAnchor,
      rightHandPivot: rightAnchor,
      eyeY: 0.088,
      eyeZ: 0.242,
      crownY: 0.175,
      headScale: 0.78,
      earX: 0.24,
      neckY: 0.56,
      neckZ: 0.15,
      outfitMats: [bowMat],
      accentMats: [bellyMat],
      skinMats: [scaleMat],
      hairMats: [browMat],
    },
    track
  );

  const actionSmoother = createActionSmoother();
  const speechMotion = createSpeechMotionTracker(6);
  const mixer = new THREE.AnimationMixer(root);
  let blinkTimer = 1.9;
  let blinkPhase = 0;

  return {
    root,
    mixer,
    headMorphMesh: skull,
    update(state: TalkingAnimationState, dt: number) {
      const safeDt = Math.min(0.05, Math.max(0.001, dt));
      const t = state.timeSec;
      const energy = THREE.MathUtils.clamp(state.energy ?? 0, 0, 1);
      const vis = state.visemes ?? ZERO_VISEMES;
      const activeReaction: ReactionType = state.reaction ?? config.defaultReaction ?? 'funny';
      const activeAction: ActionType = state.action ?? 'stand';
      const hasCustomMotion = Boolean(state.customPoseOverride);

      const ap = updateActionPose(actionSmoother, activeAction, t, energy, safeDt, {
        hideStool: state.hideStool,
        customPoseOverride: state.customPoseOverride,
      });
      const hideStool = Boolean(state.hideStool) || hasCustomSeatFurniture(state.backgroundId);
      stool.visible = !hideStool && ap.stoolScale > 0.02;
      if (stool.visible) stool.scale.setScalar(ap.stoolScale);

      const sm = updateNaturalSpeechMotion(speechMotion, {
        timeSec: t,
        dt: safeDt,
        isSpeaking: state.isSpeaking,
        energy,
        onsetStrength: state.onsetStrength ?? 0,
        reaction: activeReaction,
        action: activeAction,
        intensity: state.talkingMotionIntensity,
        personality: 'lively',
        hasCustomMotion,
        seedOffset: 6.4,
        isAnimal: true,
        hasArms: false,
        variationIndex: state.actingCue?.variationIndex,
        isNeutral: state.actingCue?.isNeutral,
        isNamaste: state.actingCue?.isNamaste,
        isQuestion: state.actingCue?.isQuestion,
        isSentenceEnd: state.actingCue?.isSentenceEnd,
        isStressed: state.actingCue?.isStressed,
      });

      // Slithery happy cobra sway & bounce
      const sway = Math.sin(t * (activeAction === 'dance' ? 6.2 : 2.2)) * (activeAction === 'dance' ? 0.16 : 0.05) + sm.bodySwayZ * 1.1;
      const breath = Math.sin(t * 2.4) * 0.025 + sm.breathBoost * 1.3;
      bodyPivot.position.set(0, ap.bodyY + sm.bodyBounceY, ap.bodyZ);
      bodyPivot.rotation.set(
        ap.bodyRotX + sm.bodyLeanX,
        ap.bodyRotY + sm.bodyTwistY,
        sway * 0.4 + ap.bodyRotZ
      );

      torsoGroup.rotation.z = sway;
      torsoGroup.scale.set(
        (1 + breath * 0.35) * customFit.torsoX,
        (1 + breath * 0.5) * customFit.torsoY,
        (1 + breath * 0.35) * customFit.torsoZ
      );

      // Happy rattling tail shake!
      rattlePivot.rotation.z = -0.35 + Math.sin(t * (state.isSpeaking ? 26 : 12)) * (state.isSpeaking ? 0.14 : 0.06);

      const pose = SNAKE_REACTIONS[activeReaction] ?? SNAKE_REACTIONS.funny;
      blushMat.opacity = THREE.MathUtils.damp(blushMat.opacity, pose.cheekOpacity, 8, safeDt);

      // Flaring cobra hood breathes with emotion, speech & beat accents!
      const targetHoodX = pose.hoodFlare + sm.speakPresence * 0.06 + energy * 0.12 + sm.beatAccent * 0.1;
      hoodPivot.scale.x = THREE.MathUtils.damp(hoodPivot.scale.x, targetHoodX, 9, safeDt);
      hoodPivot.scale.y = THREE.MathUtils.damp(hoodPivot.scale.y, 1 + (targetHoodX - 1) * 0.35, 9, safeDt);

      if (hasCustomMotion) {
        headGroup.rotation.set(ap.headAddX, ap.headAddY + (state.lookAtYaw ?? 0), ap.headAddZ);
      } else {
        const headYaw = (state.lookAtYaw ?? 0) + Math.sin(t * 0.9) * 0.055 + sm.headYaw;
        const headPitch = pose.headTiltX + sm.headPitch + ap.headAddX;
        const headRoll = pose.headTiltZ + Math.sin(t * 1.4) * 0.032 + sm.headRoll + ap.headAddZ;
        headGroup.rotation.y = THREE.MathUtils.damp(headGroup.rotation.y, headYaw, 9, safeDt);
        headGroup.rotation.x = THREE.MathUtils.damp(headGroup.rotation.x, headPitch, 9, safeDt);
        headGroup.rotation.z = THREE.MathUtils.damp(headGroup.rotation.z, headRoll, 9, safeDt);
      }

      // Auto blink (slightly offset left/right for goofy charm)
      blinkTimer -= safeDt;
      if (blinkTimer <= 0 && blinkPhase === 0) {
        blinkPhase = 1;
        blinkTimer = 2.4 + Math.random() * 2.0;
      }
      let blinkAmount = 0;
      if (blinkPhase > 0) {
        blinkPhase += safeDt * 12;
        blinkAmount = blinkPhase < 2 ? blinkPhase - 1 : Math.max(0, 3 - blinkPhase);
        if (blinkPhase >= 3) blinkPhase = 0;
      }

      const targetUpper = THREE.MathUtils.lerp(pose.upperLid - sm.eyeWiden, 0.05, blinkAmount);
      const targetLower = THREE.MathUtils.lerp(pose.lowerLid + sm.eyeWiden * 0.25, 0.14, blinkAmount);
      leftEye.upperLid.rotation.x = THREE.MathUtils.damp(leftEye.upperLid.rotation.x, targetUpper, 16, safeDt);
      rightEye.upperLid.rotation.x = THREE.MathUtils.damp(rightEye.upperLid.rotation.x, targetUpper, 16, safeDt);
      leftEye.lowerLid.rotation.x = THREE.MathUtils.damp(leftEye.lowerLid.rotation.x, targetLower, 16, safeDt);
      rightEye.lowerLid.rotation.x = THREE.MathUtils.damp(rightEye.lowerLid.rotation.x, targetLower, 16, safeDt);

      const eyeGazeY = THREE.MathUtils.clamp((state.lookAtYaw ?? 0) * 0.35 + sm.gazeYaw, -0.24, 0.24);
      leftEye.eyePivot.rotation.set(sm.gazePitch, eyeGazeY, 0);
      rightEye.eyePivot.rotation.set(sm.gazePitch, eyeGazeY, 0);

      leftBrow.position.y = THREE.MathUtils.damp(leftBrow.position.y, pose.browYL + 0.05 + sm.browLift + sm.browAsym * 0.018, 10, safeDt);
      rightBrow.position.y = THREE.MathUtils.damp(rightBrow.position.y, pose.browYR + 0.05 + sm.browLift - sm.browAsym * 0.018, 10, safeDt);
      leftBrow.rotation.z = THREE.MathUtils.damp(leftBrow.rotation.z, pose.browRotZL + sm.browAsym * 0.45, 10, safeDt);
      rightBrow.rotation.z = THREE.MathUtils.damp(rightBrow.rotation.z, pose.browRotZR + sm.browAsym * 0.45, 10, safeDt);

      // Hinged jaw lip-sync
      const jawOpen = state.isSpeaking
        ? Math.min(1, vis.AA * 0.96 + vis.OH * 0.85 + vis.EE * 0.5 + vis.OU * 0.52 + energy * 0.4)
        : pose.jawBias;
      jawPivot.rotation.x = THREE.MathUtils.damp(jawPivot.rotation.x, jawOpen * 0.58, 16, safeDt);
      mouthCavity.visible = jawOpen > 0.08 || pose.mouthOpenDefault;

      // Playful darting forked tongue cycle!
      const flickWave = Math.sin(t * 2.8 * Math.max(0.4, pose.tongueOutFreq));
      const tongueVisible = !state.isSpeaking && pose.tongueOutFreq > 0 && flickWave > 0.55;
      const tongueTargetZ = tongueVisible ? 0.25 + Math.sin(t * 28) * 0.025 : 0.14;
      tonguePivot.visible = tongueVisible || jawOpen > 0.35;
      tonguePivot.position.z = THREE.MathUtils.damp(tonguePivot.position.z, state.isSpeaking ? 0.2 : tongueTargetZ, 18, safeDt);
      tonguePivot.rotation.x = state.isSpeaking ? 0.08 : Math.sin(t * 22) * 0.14;

      props.update(state.prop ?? 'none', t, energy);
      vfx.update(activeReaction, t, energy, state.onsetStrength ?? 0);
    },
    dispose() {
      props.dispose();
      mixer.stopAllAction();
      mixer.uncacheRoot(root);
      disposables.forEach((d) => d.dispose());
    },
  };
}
