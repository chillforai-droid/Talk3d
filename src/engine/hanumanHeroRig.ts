import * as THREE from 'three';
import type { ActionType, CharacterConfig, ReactionType, VisemeWeights } from '../types/talk3d';
import type { TalkingAnimationState, TalkingRigHandle } from './characterRig';
import { hasCustomSeatFurniture } from '../config/appConfig';
import { createActionSmoother, createStudioStool, updateActionPose } from './actionAnimator';
import { createCharacterProps } from './propBuilder';
import { createUniversalReactionVfx } from './reactionVfx';
import { createEyebrowGeometry } from './charStudio/geometry';
import {
  getSharedFabricBumpTexture,
  getSharedHairBumpTexture,
  getSharedSkinBumpTexture,
  getSharedSoulfulEyeTexture,
} from './charStudio/sharedTextures';
import { applyUniversalCustomization } from './universalCustomizer';
import { createSpeechMotionTracker, updateNaturalSpeechMotion } from './naturalSpeechMotion';

interface HanumanReactionPose {
  upperLid: number;
  lowerLid: number;
  browYL: number;
  browYR: number;
  browRotZL: number;
  browRotZR: number;
  headTiltX: number;
  headTiltZ: number;
  jawBias: number;
  mouthOpenDefault: boolean;
  teethVisible: boolean;
  tongueVisible: boolean;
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

const BASE_BROW_Y = 0.118;

const HANUMAN_REACTIONS: Record<ReactionType, HanumanReactionPose> = {
  love: {
    upperLid: -1.14,
    lowerLid: 0.68,
    browYL: BASE_BROW_Y + 0.008,
    browYR: BASE_BROW_Y + 0.008,
    browRotZL: 0.06,
    browRotZR: -0.06,
    headTiltX: -0.02,
    headTiltZ: 0.045,
    jawBias: 0.08,
    mouthOpenDefault: false,
    teethVisible: true,
    tongueVisible: false,
    cheekOpacity: 0.42,
  },
  funny: {
    upperLid: -1.2,
    lowerLid: 0.72,
    browYL: BASE_BROW_Y + 0.012,
    browYR: BASE_BROW_Y + 0.022,
    browRotZL: -0.04,
    browRotZR: 0.12,
    headTiltX: -0.03,
    headTiltZ: 0.06,
    jawBias: 0.16,
    mouthOpenDefault: false,
    teethVisible: true,
    tongueVisible: false,
    cheekOpacity: 0.4,
  },
  laughing: {
    upperLid: -0.32,
    lowerLid: 0.28,
    browYL: BASE_BROW_Y + 0.024,
    browYR: BASE_BROW_Y + 0.024,
    browRotZL: 0.08,
    browRotZR: -0.08,
    headTiltX: -0.07,
    headTiltZ: 0.03,
    jawBias: 0.56,
    mouthOpenDefault: true,
    teethVisible: true,
    tongueVisible: true,
    cheekOpacity: 0.52,
  },
  party: {
    upperLid: -1.22,
    lowerLid: 0.74,
    browYL: BASE_BROW_Y + 0.02,
    browYR: BASE_BROW_Y + 0.02,
    browRotZL: -0.04,
    browRotZR: 0.04,
    headTiltX: -0.04,
    headTiltZ: 0.05,
    jawBias: 0.28,
    mouthOpenDefault: true,
    teethVisible: true,
    tongueVisible: false,
    cheekOpacity: 0.44,
  },
  sad: {
    upperLid: -0.68,
    lowerLid: 0.44,
    browYL: BASE_BROW_Y - 0.008,
    browYR: BASE_BROW_Y - 0.008,
    browRotZL: 0.18,
    browRotZR: -0.18,
    headTiltX: 0.09,
    headTiltZ: -0.04,
    jawBias: 0,
    mouthOpenDefault: false,
    teethVisible: false,
    tongueVisible: false,
    cheekOpacity: 0.18,
  },
  crying: {
    upperLid: -0.34,
    lowerLid: 0.22,
    browYL: BASE_BROW_Y - 0.01,
    browYR: BASE_BROW_Y - 0.01,
    browRotZL: 0.24,
    browRotZR: -0.24,
    headTiltX: 0.12,
    headTiltZ: 0.02,
    jawBias: 0.42,
    mouthOpenDefault: true,
    teethVisible: false,
    tongueVisible: false,
    cheekOpacity: 0.26,
  },
  angry: {
    upperLid: -0.72,
    lowerLid: 0.54,
    browYL: BASE_BROW_Y - 0.024,
    browYR: BASE_BROW_Y - 0.024,
    browRotZL: -0.26,
    browRotZR: 0.26,
    headTiltX: 0.06,
    headTiltZ: 0,
    jawBias: 0.28,
    mouthOpenDefault: true,
    teethVisible: true,
    tongueVisible: false,
    cheekOpacity: 0.14,
  },
  shocked: {
    upperLid: -1.32,
    lowerLid: 0.92,
    browYL: BASE_BROW_Y + 0.04,
    browYR: BASE_BROW_Y + 0.04,
    browRotZL: -0.02,
    browRotZR: 0.02,
    headTiltX: -0.06,
    headTiltZ: 0,
    jawBias: 0.64,
    mouthOpenDefault: true,
    teethVisible: true,
    tongueVisible: true,
    cheekOpacity: 0.14,
  },
  scared: {
    upperLid: -1.24,
    lowerLid: 0.82,
    browYL: BASE_BROW_Y + 0.026,
    browYR: BASE_BROW_Y + 0.026,
    browRotZL: 0.2,
    browRotZR: -0.2,
    headTiltX: 0.04,
    headTiltZ: 0.03,
    jawBias: 0.24,
    mouthOpenDefault: false,
    teethVisible: true,
    tongueVisible: false,
    cheekOpacity: 0.14,
  },
  sleepy: {
    upperLid: -0.28,
    lowerLid: 0.3,
    browYL: BASE_BROW_Y - 0.008,
    browYR: BASE_BROW_Y - 0.008,
    browRotZL: 0.05,
    browRotZR: -0.05,
    headTiltX: 0.08,
    headTiltZ: 0.06,
    jawBias: 0.08,
    mouthOpenDefault: false,
    teethVisible: false,
    tongueVisible: false,
    cheekOpacity: 0.3,
  },
};

function createGoldenAuraTexture(anisotropy: number): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  const cx = size / 2;
  const cy = size / 2;
  const grad = ctx.createRadialGradient(cx, cy, 18, cx, cy, size * 0.5);
  grad.addColorStop(0, 'rgba(255, 240, 170, 0.88)');
  grad.addColorStop(0.45, 'rgba(251, 146, 60, 0.52)');
  grad.addColorStop(0.76, 'rgba(234, 88, 12, 0.16)');
  grad.addColorStop(1, 'rgba(234, 88, 12, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  ctx.save();
  ctx.translate(cx, cy);
  for (let i = 0; i < 16; i++) {
    ctx.rotate((Math.PI * 2) / 16);
    ctx.fillStyle = 'rgba(255, 244, 194, 0.24)';
    ctx.beginPath();
    ctx.moveTo(-6, 48);
    ctx.lineTo(0, 122);
    ctx.lineTo(6, 48);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = anisotropy;
  return tex;
}

function createDivineHand(
  side: -1 | 1,
  skinMat: THREE.Material,
  track: <T extends { dispose: () => void }>(item: T) => T
) {
  const root = new THREE.Group();
  root.name = side === -1 ? 'hanuman_hand_l' : 'hanuman_hand_r';

  const wrist = new THREE.Mesh(track(new THREE.SphereGeometry(0.034, 14, 12)), skinMat);
  wrist.scale.set(0.96, 1.0, 0.74);
  root.add(wrist);

  const palm = new THREE.Mesh(track(new THREE.SphereGeometry(0.042, 18, 14)), skinMat);
  palm.scale.set(0.98, 1.04, 0.58);
  palm.position.set(0, -0.033, 0.002);
  palm.castShadow = true;
  root.add(palm);

  const knuckle = new THREE.Mesh(track(new THREE.CapsuleGeometry(0.0175, 0.04, 6, 10)), skinMat);
  knuckle.rotation.z = Math.PI / 2;
  knuckle.scale.set(1.0, 1.0, 0.68);
  knuckle.position.set(0, -0.062, 0.002);
  root.add(knuckle);

  const fingers: THREE.Group[] = [];
  const fConfigs = [
    { x: 0.025, len: 0.046, r: 0.0088, fan: 0.08, curl: 0.28 },
    { x: 0.008, len: 0.052, r: 0.009, fan: 0.02, curl: 0.32 },
    { x: -0.008, len: 0.048, r: 0.0086, fan: -0.04, curl: 0.36 },
    { x: -0.024, len: 0.038, r: 0.0078, fan: -0.1, curl: 0.44 },
  ];
  for (const fc of fConfigs) {
    const fPivot = new THREE.Group();
    fPivot.position.set(fc.x * side, -0.062, 0.003);
    fPivot.rotation.z = fc.fan * side;
    fPivot.rotation.x = fc.curl;
    const fMesh = new THREE.Mesh(track(new THREE.CapsuleGeometry(fc.r, fc.len, 6, 10)), skinMat);
    fMesh.position.y = -fc.len * 0.5 - 0.003;
    fMesh.castShadow = true;
    fPivot.add(fMesh);
    root.add(fPivot);
    fingers.push(fPivot);
  }

  const thumb = new THREE.Group();
  thumb.position.set(0.034 * side, -0.029, 0.01);
  thumb.rotation.set(-0.22, 0, side * 0.56);
  const thumbMesh = new THREE.Mesh(track(new THREE.CapsuleGeometry(0.0096, 0.033, 6, 10)), skinMat);
  thumbMesh.position.y = -0.018;
  thumbMesh.castShadow = true;
  thumb.add(thumbMesh);
  root.add(thumb);

  return { root, fingers, thumb };
}

/**
 * Original TALK3D flagship Lord Hanuman 3D Hero rig ("Hanuman · श्री हनुमान जी").
 * Built 100% in code with radiant saffron-sindoori glow, rotating golden Prabhamandal aura,
 * noble Vanara face with crimson-gold tilak, royal golden Mukut crown with ruby/emerald jewels,
 * Kundal earrings, sacred Janeu thread, marigold garland, broad heroic chest, full floor-length
 * saffron Pitambar dhoti (legs completely covered), seamless muscular arms with bajuband & kangan,
 * heavy gleaming golden Gada (mace), sacred curved tail, and full universal live customization.
 */
export function buildHanumanHeroCharacter(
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
  root.name = `talk3d_hanuman_hero_${config.id}`;

  const bodyPivot = new THREE.Group();
  bodyPivot.name = 'hanuman_body_pivot';
  root.add(bodyPivot);

  // Floor contact shadow
  const shadowGeo = track(new THREE.CircleGeometry(0.52, 36));
  shadowGeo.rotateX(-Math.PI / 2);
  const shadowMat = track(
    new THREE.MeshBasicMaterial({
      color: 0x1e0f04,
      transparent: true,
      opacity: 0.36,
      depthWrite: false,
    })
  );
  const shadowMesh = new THREE.Mesh(shadowGeo, shadowMat);
  shadowMesh.position.y = 0.004;
  bodyPivot.add(shadowMesh);

  // Iconic colors & shared PBR textures
  const skinHex = config.skinColor || '#EA7327';
  const dhotiHex = config.outfitColor || '#F97316';
  const accentHex = config.outfitAccent || '#DC2626';
  const hairHex = config.hairColor || '#2B160C';
  const eyeHex = config.eyeColor || '#3B1808';

  const skinBump = getSharedSkinBumpTexture(maxAnisotropy) ?? undefined;
  const hairBump = getSharedHairBumpTexture(maxAnisotropy) ?? undefined;
  const fabricBump = getSharedFabricBumpTexture(maxAnisotropy) ?? undefined;
  const eyeMap = getSharedSoulfulEyeTexture(eyeHex, maxAnisotropy) ?? undefined;
  const haloTex = createGoldenAuraTexture(maxAnisotropy);
  if (haloTex) track(haloTex);

  const skinMat = track(
    new THREE.MeshPhysicalMaterial({
      color: new THREE.Color(skinHex),
      ...(skinBump ? { bumpMap: skinBump, bumpScale: 0.002 } : {}),
      roughness: 0.52,
      metalness: 0.02,
      sheen: 0.4,
      sheenRoughness: 0.62,
      sheenColor: new THREE.Color('#FED7AA'),
    })
  );
  const muzzleMat = track(
    new THREE.MeshPhysicalMaterial({
      color: new THREE.Color('#F5A266'),
      roughness: 0.58,
      metalness: 0.0,
    })
  );
  const dhotiMat = track(
    new THREE.MeshPhysicalMaterial({
      color: new THREE.Color(dhotiHex),
      ...(fabricBump ? { bumpMap: fabricBump, bumpScale: 0.006 } : {}),
      roughness: 0.5,
      metalness: 0.05,
      sheen: 0.6,
      sheenColor: new THREE.Color('#FEF08A'),
    })
  );
  const accentMat = track(
    new THREE.MeshPhysicalMaterial({
      color: new THREE.Color(accentHex),
      ...(fabricBump ? { bumpMap: fabricBump, bumpScale: 0.005 } : {}),
      roughness: 0.48,
      metalness: 0.06,
    })
  );
  const goldMat = track(
    new THREE.MeshStandardMaterial({
      color: '#F6C945',
      roughness: 0.18,
      metalness: 0.9,
      emissive: '#92400E',
      emissiveIntensity: 0.15,
    })
  );
  const hairMat = track(
    new THREE.MeshPhysicalMaterial({
      color: new THREE.Color(hairHex),
      ...(hairBump ? { bumpMap: hairBump, bumpScale: 0.007 } : {}),
      roughness: 0.46,
      metalness: 0.06,
    })
  );
  const eyeMat = track(
    new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      ...(eyeMap ? { map: eyeMap } : {}),
      roughness: 0.05,
      clearcoat: 1.0,
      clearcoatRoughness: 0.02,
    })
  );
  const rubyMat = track(
    new THREE.MeshStandardMaterial({
      color: '#E11D48',
      emissive: '#9F1239',
      emissiveIntensity: 0.25,
      roughness: 0.14,
      metalness: 0.4,
    })
  );
  const emeraldMat = track(new THREE.MeshStandardMaterial({ color: '#10B981', roughness: 0.18, metalness: 0.42 }));
  const tilakRedMat = track(
    new THREE.MeshStandardMaterial({
      color: '#DC2626',
      emissive: '#991B1B',
      emissiveIntensity: 0.3,
      roughness: 0.22,
    })
  );
  const janeuMat = track(new THREE.MeshStandardMaterial({ color: '#FEF3C7', roughness: 0.5 }));
  const marigoldMat = track(new THREE.MeshStandardMaterial({ color: '#F59E0B', roughness: 0.72 }));
  const cavityMat = track(new THREE.MeshStandardMaterial({ color: '#450A1B', roughness: 0.92 }));
  const teethMat = track(new THREE.MeshPhysicalMaterial({ color: '#FFFFFF', roughness: 0.18, clearcoat: 0.65 }));
  const tongueMat = track(new THREE.MeshStandardMaterial({ color: '#FB7185', roughness: 0.5 }));
  const blushMat = track(
    new THREE.MeshBasicMaterial({
      color: config.cheekColor || '#FB7185',
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
    })
  );

  // ---------------- FULL FLOOR-LENGTH SAFFRON PITAMBAR DHOTI (Legs completely covered!) ----------------
  const dhotiProfile = [
    new THREE.Vector2(0.001, 0.012),
    new THREE.Vector2(0.288, 0.012),
    new THREE.Vector2(0.282, 0.12),
    new THREE.Vector2(0.27, 0.3),
    new THREE.Vector2(0.252, 0.52),
    new THREE.Vector2(0.224, 0.72),
    new THREE.Vector2(0.175, 0.86),
  ];
  const dhotiMesh = new THREE.Mesh(track(new THREE.LatheGeometry(dhotiProfile, 42)), dhotiMat);
  dhotiMesh.name = 'hanuman_dhoti';
  dhotiMesh.scale.set(1.06, 1.0, 0.86);
  dhotiMesh.castShadow = true;
  dhotiMesh.receiveShadow = true;
  bodyPivot.add(dhotiMesh);

  // Center front draped silk pleat & golden zari border hugging exact outer surface
  const pleatCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0.855, 0.155),
    new THREE.Vector3(0, 0.72, 0.197),
    new THREE.Vector3(0, 0.52, 0.221),
    new THREE.Vector3(0, 0.3, 0.236),
    new THREE.Vector3(0, 0.036, 0.252),
  ]);
  bodyPivot.add(new THREE.Mesh(track(new THREE.TubeGeometry(pleatCurve, 26, 0.028, 10, false)), accentMat));

  const borderCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0.855, 0.18),
    new THREE.Vector3(0, 0.72, 0.222),
    new THREE.Vector3(0, 0.52, 0.246),
    new THREE.Vector3(0, 0.3, 0.261),
    new THREE.Vector3(0, 0.036, 0.277),
  ]);
  bodyPivot.add(new THREE.Mesh(track(new THREE.TubeGeometry(borderCurve, 26, 0.0095, 8, false)), goldMat));

  // Royal golden kamarbandh waist belt & double bottom zari borders
  const kamar = new THREE.Mesh(track(new THREE.TorusGeometry(0.178, 0.018, 10, 36)), goldMat);
  kamar.rotation.x = Math.PI / 2;
  kamar.position.y = 0.865;
  kamar.scale.set(1.06, 0.86, 1.0);
  bodyPivot.add(kamar);

  const hemGold = new THREE.Mesh(track(new THREE.TorusGeometry(0.286, 0.016, 10, 42)), goldMat);
  hemGold.rotation.x = Math.PI / 2;
  hemGold.position.y = 0.026;
  hemGold.scale.set(1.06, 0.86, 1.0);
  bodyPivot.add(hemGold);

  const hemUpper = new THREE.Mesh(track(new THREE.TorusGeometry(0.282, 0.0085, 8, 42)), goldMat);
  hemUpper.rotation.x = Math.PI / 2;
  hemUpper.position.y = 0.092;
  hemUpper.scale.set(1.06, 0.86, 1.0);
  bodyPivot.add(hemUpper);

  // Sacred curving tail peeking gracefully behind right side of dhoti
  const tailPivot = new THREE.Group();
  tailPivot.name = 'hanuman_tail';
  tailPivot.position.set(0.06, 0.68, -0.18);
  const tailCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(0.14, 0.08, -0.16),
    new THREE.Vector3(0.32, 0.34, -0.18),
    new THREE.Vector3(0.36, 0.68, -0.12),
    new THREE.Vector3(0.28, 0.82, -0.08),
  ]);
  const tailMesh = new THREE.Mesh(track(new THREE.TubeGeometry(tailCurve, 26, 0.032, 10, false)), skinMat);
  tailMesh.castShadow = true;
  tailPivot.add(tailMesh);
  const tailTip = new THREE.Mesh(track(new THREE.SphereGeometry(0.044, 12, 10)), hairMat);
  tailTip.position.set(0.28, 0.82, -0.08);
  tailPivot.add(tailTip);
  bodyPivot.add(tailPivot);

  // Hidden internal leg anchors (walk/dance compatible, fully covered)
  const buildLeg = (side: -1 | 1) => {
    const hip = new THREE.Group();
    hip.position.set(side * 0.09, 0.78, 0);
    hip.visible = false;
    const knee = new THREE.Group();
    knee.position.set(0, -0.34, 0);
    hip.add(knee);
    bodyPivot.add(hip);
    return { hip, knee };
  };
  const leftLeg = buildLeg(-1);
  const rightLeg = buildLeg(1);

  // ---------------- BROAD HEROIC CHEST, JANEU, MARIGOLD MALA & SEAMLESS ARMS ----------------
  const torsoGroup = new THREE.Group();
  torsoGroup.name = 'hanuman_torso';
  torsoGroup.position.set(0, 0.865, 0);
  bodyPivot.add(torsoGroup);

  const torsoProfile = [
    new THREE.Vector2(0.162, 0.0),
    new THREE.Vector2(0.188, 0.14),
    new THREE.Vector2(0.228, 0.3),
    new THREE.Vector2(0.218, 0.42),
    new THREE.Vector2(0.105, 0.468),
  ];
  const torsoMesh = new THREE.Mesh(track(new THREE.LatheGeometry(torsoProfile, 34)), skinMat);
  torsoMesh.scale.set(1.06, 1.0, 0.82);
  torsoMesh.castShadow = true;
  torsoMesh.receiveShadow = true;
  torsoGroup.add(torsoMesh);

  // Sacred white Janeu thread draped diagonally across heroic chest
  const janeuCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.115, 0.44, 0.095),
    new THREE.Vector3(-0.02, 0.25, 0.195),
    new THREE.Vector3(0.14, 0.04, 0.145),
    new THREE.Vector3(0.16, 0.24, -0.14),
    new THREE.Vector3(-0.115, 0.44, -0.06),
  ]);
  torsoGroup.add(new THREE.Mesh(track(new THREE.TubeGeometry(janeuCurve, 28, 0.009, 8, false)), janeuMat));

  // Royal golden Kanthi choker + festive saffron marigold garland (mala)
  const kanthi = new THREE.Mesh(track(new THREE.TorusGeometry(0.128, 0.014, 10, 32)), goldMat);
  kanthi.rotation.x = Math.PI * 0.46;
  kanthi.position.set(0, 0.445, 0.03);
  torsoGroup.add(kanthi);

  const malaCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.11, 0.44, 0.088),
    new THREE.Vector3(-0.125, 0.24, 0.188),
    new THREE.Vector3(0, 0.07, 0.205),
    new THREE.Vector3(0.125, 0.24, 0.188),
    new THREE.Vector3(0.11, 0.44, 0.088),
  ]);
  for (let i = 0; i <= 18; i++) {
    const bead = new THREE.Mesh(
      track(new THREE.SphereGeometry(0.022, 10, 8)),
      i % 2 === 0 ? marigoldMat : accentMat
    );
    bead.position.copy(malaCurve.getPoint(i / 18));
    torsoGroup.add(bead);
  }

  // Seamless muscular LatheGeometry arms + Bajuband + Kangan + Golden Gada!
  const upperArmProfile = [
    new THREE.Vector2(0.048, -0.235),
    new THREE.Vector2(0.055, -0.17),
    new THREE.Vector2(0.062, -0.095),
    new THREE.Vector2(0.064, -0.02),
    new THREE.Vector2(0.001, 0.01),
  ];
  const upperArmGeo = track(new THREE.LatheGeometry(upperArmProfile, 24));
  const elbowJointGeo = track(new THREE.SphereGeometry(0.048, 16, 14));
  const foreArmProfile = [
    new THREE.Vector2(0.034, -0.215),
    new THREE.Vector2(0.04, -0.155),
    new THREE.Vector2(0.048, -0.09),
    new THREE.Vector2(0.05, -0.04),
    new THREE.Vector2(0.048, 0.0),
    new THREE.Vector2(0.001, 0.01),
  ];
  const foreArmGeo = track(new THREE.LatheGeometry(foreArmProfile, 24));

  const buildArm = (side: -1 | 1) => {
    const shoulder = new THREE.Group();
    shoulder.position.set(side * 0.228, 0.398, 0);

    const sCap = new THREE.Mesh(track(new THREE.SphereGeometry(0.068, 18, 14)), skinMat);
    sCap.castShadow = true;
    shoulder.add(sCap);
    shoulder.add(new THREE.Mesh(upperArmGeo, skinMat));

    const bajuband = new THREE.Mesh(track(new THREE.TorusGeometry(0.061, 0.01, 8, 22)), goldMat);
    bajuband.rotation.x = Math.PI / 2;
    bajuband.position.y = -0.095;
    shoulder.add(bajuband);

    const elbow = new THREE.Group();
    elbow.position.set(0, -0.235, 0);
    shoulder.add(elbow);
    elbow.add(new THREE.Mesh(elbowJointGeo, skinMat));
    elbow.add(new THREE.Mesh(foreArmGeo, skinMat));

    const kangan = new THREE.Mesh(track(new THREE.TorusGeometry(0.038, 0.008, 8, 20)), goldMat);
    kangan.rotation.x = Math.PI / 2;
    kangan.position.y = -0.185;
    elbow.add(kangan);

    const hand = createDivineHand(side, skinMat, track);
    hand.root.position.set(0, -0.215, 0);
    elbow.add(hand.root);

    torsoGroup.add(shoulder);
    return { shoulder, elbow, hand };
  };
  const leftArm = buildArm(-1);
  const rightArm = buildArm(1);

  // Iconic heavy gleaming Golden Gada (Mace) held heroically in Hanuman's right hand!
  const gadaGroup = new THREE.Group();
  gadaGroup.name = 'hanuman_golden_gada';
  gadaGroup.position.set(0.025, 0.06, 0.04);
  gadaGroup.rotation.z = -0.18;
  const gadaShaft = new THREE.Mesh(track(new THREE.CylinderGeometry(0.02, 0.024, 0.68, 14)), goldMat);
  gadaShaft.position.y = 0.06;
  gadaShaft.castShadow = true;
  gadaGroup.add(gadaShaft);
  const gadaGrip = new THREE.Mesh(track(new THREE.CylinderGeometry(0.028, 0.028, 0.14, 14)), accentMat);
  gadaGrip.position.y = -0.08;
  gadaGroup.add(gadaGrip);
  const gadaHead = new THREE.Mesh(track(new THREE.SphereGeometry(0.118, 24, 20)), goldMat);
  gadaHead.scale.set(1.0, 1.15, 1.0);
  gadaHead.position.y = 0.44;
  gadaHead.castShadow = true;
  gadaGroup.add(gadaHead);
  const gadaBand = new THREE.Mesh(track(new THREE.TorusGeometry(0.118, 0.015, 8, 24)), goldMat);
  gadaBand.rotation.x = Math.PI / 2;
  gadaBand.position.y = 0.44;
  gadaGroup.add(gadaBand);
  const gadaFinial = new THREE.Mesh(track(new THREE.ConeGeometry(0.042, 0.12, 12)), goldMat);
  gadaFinial.position.y = 0.61;
  gadaGroup.add(gadaFinial);
  rightArm.hand.root.add(gadaGroup);

  // ---------------- NOBLE HEAD, HALO, TILAK, MUKUT, KUNDAL & DEVOTED HINGED JAW ----------------
  const neck = new THREE.Mesh(track(new THREE.CylinderGeometry(0.072, 0.088, 0.135, 18)), skinMat);
  neck.position.set(0, 0.505, -0.002);
  torsoGroup.add(neck);

  const headGroup = new THREE.Group();
  headGroup.name = 'hanuman_head';
  headGroup.position.set(0, 0.72, 0.018);
  torsoGroup.add(headGroup);

  const haloMat = track(
    new THREE.MeshBasicMaterial({
      color: 0xffffff,
      ...(haloTex ? { map: haloTex } : { color: '#FDE68A' }),
      transparent: true,
      opacity: 0.78,
      depthWrite: false,
      side: THREE.DoubleSide,
    })
  );
  const haloMesh = new THREE.Mesh(track(new THREE.PlaneGeometry(0.98, 0.98)), haloMat);
  haloMesh.name = 'hanuman_divine_halo';
  haloMesh.position.set(0, 0.06, -0.29);
  headGroup.add(haloMesh);

  const headMesh = new THREE.Mesh(track(new THREE.SphereGeometry(0.258, 36, 28)), skinMat);
  headMesh.scale.set(1.04, 0.98, 1.0);
  headMesh.castShadow = true;
  headMesh.receiveShadow = true;
  headGroup.add(headMesh);

  // Round ears & golden Kundal earrings
  for (const s of [-1, 1] as const) {
    const ear = new THREE.Mesh(track(new THREE.SphereGeometry(0.074, 18, 14)), skinMat);
    ear.scale.set(0.42, 0.98, 0.85);
    ear.position.set(s * 0.272, 0.01, -0.014);
    ear.castShadow = true;
    headGroup.add(ear);

    const kundal = new THREE.Mesh(track(new THREE.TorusGeometry(0.028, 0.009, 10, 22)), goldMat);
    kundal.position.set(s * 0.278, -0.068, -0.006);
    kundal.rotation.y = Math.PI * 0.42;
    headGroup.add(kundal);
  }

  // Soft rosy cheeks & bold vertical crimson-gold Tilak on spotless forehead
  const blushGeo = track(new THREE.CircleGeometry(0.048, 18));
  for (const s of [-1, 1] as const) {
    const blush = new THREE.Mesh(blushGeo, blushMat);
    blush.scale.set(1.22, 0.74, 1);
    blush.position.set(s * 0.145, -0.04, 0.21);
    blush.rotation.y = s * 0.46;
    headGroup.add(blush);
  }

  const tilakMain = new THREE.Mesh(track(new THREE.BoxGeometry(0.022, 0.068, 0.01)), tilakRedMat);
  tilakMain.position.set(0, 0.155, 0.236);
  headGroup.add(tilakMain);
  const tilakDot = new THREE.Mesh(track(new THREE.SphereGeometry(0.012, 10, 10)), goldMat);
  tilakDot.position.set(0, 0.132, 0.244);
  headGroup.add(tilakDot);

  // Soulful expressive eyes
  const eyeBallGeo = track(new THREE.SphereGeometry(0.062, 34, 26));
  eyeBallGeo.rotateY(-Math.PI * 0.5);
  const upperLidGeo = track(new THREE.SphereGeometry(0.066, 26, 14, 0, Math.PI * 2, 0, Math.PI * 0.5));
  const lowerLidGeo = track(new THREE.SphereGeometry(0.0655, 24, 14, 0, Math.PI * 2, Math.PI * 0.52, Math.PI * 0.48));
  const createEyeUnit = (side: -1 | 1) => {
    const socket = new THREE.Group();
    socket.position.set(side * 0.09, 0.036, 0.205);
    const eyePivot = new THREE.Group();
    eyePivot.add(new THREE.Mesh(eyeBallGeo, eyeMat));
    socket.add(eyePivot);

    const upperLid = new THREE.Group();
    upperLid.add(new THREE.Mesh(upperLidGeo, skinMat));
    upperLid.rotation.x = -1.16;
    socket.add(upperLid);

    const lowerLid = new THREE.Group();
    lowerLid.add(new THREE.Mesh(lowerLidGeo, skinMat));
    lowerLid.rotation.x = 0.7;
    socket.add(lowerLid);

    headGroup.add(socket);
    return { eyePivot, upperLid, lowerLid };
  };
  const leftEye = createEyeUnit(-1);
  const rightEye = createEyeUnit(1);

  const browGeo = track(createEyebrowGeometry(0.102, 0.024, 0.018));
  const createBrow = (side: -1 | 1) => {
    const group = new THREE.Group();
    group.position.set(side * 0.092, BASE_BROW_Y, 0.242);
    const mesh = new THREE.Mesh(browGeo, hairMat);
    if (side === -1) mesh.scale.x = -1;
    group.add(mesh);
    headGroup.add(group);
    return group;
  };
  const leftBrow = createBrow(-1);
  const rightBrow = createBrow(1);

  // Noble Vanara sculpted muzzle & hinged talking jaw with bright smile!
  const muzzleGroup = new THREE.Group();
  muzzleGroup.name = 'hanuman_muzzle';
  muzzleGroup.position.set(0, -0.072, 0.238);
  headGroup.add(muzzleGroup);

  const upperSnout = new THREE.Mesh(track(new THREE.SphereGeometry(0.118, 24, 18)), muzzleMat);
  upperSnout.scale.set(1.24, 0.68, 0.76);
  upperSnout.position.set(0, 0.01, 0.012);
  muzzleGroup.add(upperSnout);

  for (const s of [-1, 1] as const) {
    const nostril = new THREE.Mesh(track(new THREE.SphereGeometry(0.014, 10, 8)), hairMat);
    nostril.scale.set(0.95, 0.75, 0.5);
    nostril.position.set(s * 0.026, 0.04, 0.098);
    muzzleGroup.add(nostril);
  }

  const mouthInterior = new THREE.Group();
  mouthInterior.position.set(0, -0.024, 0.048);
  mouthInterior.visible = false;
  muzzleGroup.add(mouthInterior);

  const cavityMesh = new THREE.Mesh(track(new THREE.SphereGeometry(0.08, 18, 12)), cavityMat);
  cavityMesh.scale.set(1.16, 0.64, 0.62);
  mouthInterior.add(cavityMesh);
  const upperTeeth = new THREE.Mesh(track(new THREE.BoxGeometry(0.092, 0.024, 0.016)), teethMat);
  upperTeeth.position.set(0, 0.024, 0.032);
  mouthInterior.add(upperTeeth);
  const tongue = new THREE.Mesh(track(new THREE.SphereGeometry(0.038, 14, 10)), tongueMat);
  tongue.scale.set(1.16, 0.52, 1.0);
  tongue.position.set(0, -0.024, 0.024);
  mouthInterior.add(tongue);

  const jawPivot = new THREE.Group();
  jawPivot.name = 'hanuman_jaw_pivot';
  jawPivot.position.set(0, -0.026, -0.01);
  const chinMesh = new THREE.Mesh(track(new THREE.SphereGeometry(0.104, 22, 16)), muzzleMat);
  chinMesh.scale.set(1.08, 0.52, 0.8);
  chinMesh.position.set(0, -0.032, 0.038);
  jawPivot.add(chinMesh);
  muzzleGroup.add(jawPivot);

  // Dark curled back hair strictly behind forehead + gleaming royal Golden Mukut crown!
  const hairBack = new THREE.Mesh(
    track(new THREE.SphereGeometry(0.264, 34, 20, 0, Math.PI * 2, 0, Math.PI * 0.44)),
    hairMat
  );
  hairBack.rotation.x = -0.44;
  hairBack.position.set(0, 0.068, -0.066);
  headGroup.add(hairBack);

  const mukutGroup = new THREE.Group();
  mukutGroup.name = 'hanuman_mukut';
  mukutGroup.position.set(0, 0.222, 0.008);
  mukutGroup.rotation.x = -0.06;
  const crownBase = new THREE.Mesh(track(new THREE.CylinderGeometry(0.205, 0.242, 0.115, 28)), goldMat);
  crownBase.castShadow = true;
  mukutGroup.add(crownBase);
  const crownTier = new THREE.Mesh(track(new THREE.CylinderGeometry(0.118, 0.19, 0.15, 24)), goldMat);
  crownTier.position.y = 0.12;
  crownTier.castShadow = true;
  mukutGroup.add(crownTier);
  const crownFinial = new THREE.Mesh(track(new THREE.SphereGeometry(0.062, 18, 14)), goldMat);
  crownFinial.position.y = 0.215;
  mukutGroup.add(crownFinial);
  const crownRuby = new THREE.Mesh(track(new THREE.OctahedronGeometry(0.036, 0)), rubyMat);
  crownRuby.position.set(0, 0.024, 0.232);
  mukutGroup.add(crownRuby);
  for (const s of [-1, 1] as const) {
    const em = new THREE.Mesh(track(new THREE.SphereGeometry(0.024, 10, 10)), emeraldMat);
    em.position.set(s * 0.118, 0.014, 0.202);
    mukutGroup.add(em);
  }
  const crownBand = new THREE.Mesh(track(new THREE.TorusGeometry(0.242, 0.015, 8, 30)), goldMat);
  crownBand.rotation.x = Math.PI / 2;
  crownBand.position.y = -0.052;
  mukutGroup.add(crownBand);
  headGroup.add(mukutGroup);

  // ---------------- STUDIO STOOL, PROPS, VFX & UNIVERSAL CUSTOMIZER ----------------
  const stool = createStudioStool(root, disposables, dhotiHex, 0.34);
  stool.scale.setScalar(0.0001);
  stool.visible = false;

  const props = createCharacterProps({
    headPivot: headGroup,
    bodyPivot,
    rightHandPivot: rightArm.hand.root,
    leftHandPivot: leftArm.hand.root,
    isAnimal: false,
    eyeY: 0.036,
    eyeZ: 0.268,
    crownY: 0.36,
    headScale: 0.76,
    handScale: 0.7,
  });

  const vfx = createUniversalReactionVfx(headGroup, disposables, {
    eyeOffsetX: 0.09,
    eyeY: 0.03,
    faceZ: 0.268,
    orbitRadius: 0.5,
    veinPos: [0.18, 0.2, 0.24],
  });

  const customFit = applyUniversalCustomization(
    config,
    {
      root,
      headPivot: headGroup,
      bodyPivot,
      torsoGroup,
      leftHandPivot: leftArm.hand.root,
      rightHandPivot: rightArm.hand.root,
      eyeY: 0.036,
      eyeZ: 0.268,
      crownY: 0.23,
      headScale: 0.76,
      earX: 0.272,
      neckY: 0.45,
      neckZ: 0.04,
      outfitMats: [dhotiMat],
      accentMats: [accentMat],
      bottomMats: [dhotiMat],
      skinMats: [skinMat],
      hairMats: [hairMat],
    },
    track
  );

  const actionSmoother = createActionSmoother();
  const speechMotion = createSpeechMotionTracker(4);
  const mixer = new THREE.AnimationMixer(root);
  let blinkTimer = 2.6;
  let blinkPhase = 0;

  return {
    root,
    mixer,
    headMorphMesh: headMesh,
    update(state: TalkingAnimationState, dt: number) {
      const safeDt = Math.min(0.05, Math.max(0.001, dt));
      const t = state.timeSec;
      const energy = THREE.MathUtils.clamp(state.energy ?? 0, 0, 1);
      const vis = state.visemes ?? ZERO_VISEMES;
      const activeReaction: ReactionType = state.reaction ?? config.defaultReaction ?? 'love';
      const activeAction: ActionType = state.action ?? 'stand';
      const hasCustomMotion = Boolean(state.customPoseOverride);

      const ap = updateActionPose(actionSmoother, activeAction, t, energy, safeDt, {
        hideStool: state.hideStool,
        customPoseOverride: state.customPoseOverride,
      });
      const hideStool = Boolean(state.hideStool) || hasCustomSeatFurniture(state.backgroundId);
      stool.visible = !hideStool && ap.stoolScale > 0.02;
      if (stool.visible) stool.scale.setScalar(ap.stoolScale);

      gadaGroup.visible = !state.prop || state.prop === 'none';

      const sm = updateNaturalSpeechMotion(speechMotion, {
        timeSec: t,
        dt: safeDt,
        isSpeaking: state.isSpeaking,
        energy,
        onsetStrength: state.onsetStrength ?? 0,
        reaction: activeReaction,
        action: activeAction,
        intensity: state.talkingMotionIntensity,
        personality: 'divine',
        hasCustomMotion,
        hasRightProp: true,
        seedOffset: 4.1,
        variationIndex: state.actingCue?.variationIndex,
        isNeutral: state.actingCue?.isNeutral,
        isNamaste: state.actingCue?.isNamaste,
        isQuestion: state.actingCue?.isQuestion,
        isSentenceEnd: state.actingCue?.isSentenceEnd,
        isStressed: state.actingCue?.isStressed,
      });

      haloMesh.rotation.z = t * 0.18;
      haloMesh.scale.setScalar(0.98 + Math.sin(t * 1.9) * 0.03);
      tailPivot.rotation.z = Math.sin(t * 2.2) * 0.14 + sm.bodySwayZ * 0.8;

      bodyPivot.position.set(0, ap.bodyY + sm.bodyBounceY, ap.bodyZ);
      bodyPivot.rotation.set(
        ap.bodyRotX + sm.bodyLeanX,
        ap.bodyRotY + sm.bodyTwistY,
        ap.bodyRotZ + sm.bodySwayZ
      );

      leftLeg.hip.rotation.x = THREE.MathUtils.damp(leftLeg.hip.rotation.x, ap.leftHipX * 0.4 + sm.leftHipAddX * 0.55, 10, safeDt);
      rightLeg.hip.rotation.x = THREE.MathUtils.damp(rightLeg.hip.rotation.x, ap.rightHipX * 0.4 + sm.rightHipAddX * 0.55, 10, safeDt);
      leftLeg.hip.rotation.z = THREE.MathUtils.damp(leftLeg.hip.rotation.z, sm.leftHipAddZ * 0.55, 10, safeDt);
      rightLeg.hip.rotation.z = THREE.MathUtils.damp(rightLeg.hip.rotation.z, sm.rightHipAddZ * 0.55, 10, safeDt);

      const breath = Math.sin(t * 2.0) * 0.015 + sm.breathBoost;
      torsoGroup.scale.set(
        (1 + breath * 0.3) * customFit.torsoX,
        (1 + breath * 0.42) * customFit.torsoY,
        (1 + breath * 0.42) * customFit.torsoZ
      );

      const pose = HANUMAN_REACTIONS[activeReaction] ?? HANUMAN_REACTIONS.love;
      blushMat.opacity = THREE.MathUtils.damp(blushMat.opacity, pose.cheekOpacity, 8, safeDt);

      if (hasCustomMotion) {
        headGroup.rotation.set(ap.headAddX, ap.headAddY + (state.lookAtYaw ?? 0), ap.headAddZ);
      } else {
        const headYaw = (state.lookAtYaw ?? 0) + Math.sin(t * 0.7) * 0.035 + sm.headYaw;
        headGroup.rotation.y = THREE.MathUtils.damp(headGroup.rotation.y, headYaw, 9, safeDt);
        headGroup.rotation.x = THREE.MathUtils.damp(headGroup.rotation.x, pose.headTiltX + sm.headPitch + ap.headAddX, 9, safeDt);
        headGroup.rotation.z = THREE.MathUtils.damp(headGroup.rotation.z, pose.headTiltZ + Math.sin(t * 0.9) * 0.016 + sm.headRoll + ap.headAddZ, 9, safeDt);
      }

      blinkTimer -= safeDt;
      if (blinkTimer <= 0 && blinkPhase === 0) {
        blinkPhase = 1;
        blinkTimer = 2.6 + Math.random() * 2.2;
      }
      let blinkAmount = 0;
      if (blinkPhase > 0) {
        blinkPhase += safeDt * 12;
        blinkAmount = blinkPhase < 2 ? blinkPhase - 1 : Math.max(0, 3 - blinkPhase);
        if (blinkPhase >= 3) blinkPhase = 0;
      }

      const targetUpper = THREE.MathUtils.lerp(pose.upperLid - sm.eyeWiden, 0.04, blinkAmount);
      const targetLower = THREE.MathUtils.lerp(pose.lowerLid + sm.eyeWiden * 0.25, 0.14, blinkAmount);
      leftEye.upperLid.rotation.x = THREE.MathUtils.damp(leftEye.upperLid.rotation.x, targetUpper, 16, safeDt);
      rightEye.upperLid.rotation.x = THREE.MathUtils.damp(rightEye.upperLid.rotation.x, targetUpper, 16, safeDt);
      leftEye.lowerLid.rotation.x = THREE.MathUtils.damp(leftEye.lowerLid.rotation.x, targetLower, 16, safeDt);
      rightEye.lowerLid.rotation.x = THREE.MathUtils.damp(rightEye.lowerLid.rotation.x, targetLower, 16, safeDt);

      const eyeGazeY = THREE.MathUtils.clamp((state.lookAtYaw ?? 0) * 0.35 + sm.gazeYaw, -0.22, 0.22);
      leftEye.eyePivot.rotation.set(sm.gazePitch, eyeGazeY, 0);
      rightEye.eyePivot.rotation.set(sm.gazePitch, eyeGazeY, 0);

      leftBrow.position.y = THREE.MathUtils.damp(leftBrow.position.y, pose.browYL + sm.browLift + sm.browAsym * 0.015, 10, safeDt);
      rightBrow.position.y = THREE.MathUtils.damp(rightBrow.position.y, pose.browYR + sm.browLift - sm.browAsym * 0.015, 10, safeDt);
      leftBrow.rotation.z = THREE.MathUtils.damp(leftBrow.rotation.z, pose.browRotZL + sm.browAsym * 0.35, 10, safeDt);
      rightBrow.rotation.z = THREE.MathUtils.damp(rightBrow.rotation.z, pose.browRotZR + sm.browAsym * 0.35, 10, safeDt);

      const jawOpen = state.isSpeaking
        ? Math.min(1, vis.AA * 0.94 + vis.OH * 0.8 + vis.EE * 0.5 + vis.OU * 0.48 + energy * 0.36)
        : pose.jawBias;
      jawPivot.rotation.x = THREE.MathUtils.damp(jawPivot.rotation.x, jawOpen * 0.5, 16, safeDt);
      mouthInterior.visible = jawOpen > 0.08 || pose.mouthOpenDefault;
      upperTeeth.visible = mouthInterior.visible && (pose.teethVisible || jawOpen > 0.28);
      tongue.visible = mouthInterior.visible && (pose.tongueVisible || vis.AA > 0.3);

      const armBlend = hasCustomMotion ? 1.0 : THREE.MathUtils.clamp(ap.armOverrideBlend ?? 0, 0, 1);
      const armK = hasCustomMotion ? 16 : 9;

      leftArm.shoulder.rotation.x = THREE.MathUtils.damp(leftArm.shoulder.rotation.x, THREE.MathUtils.lerp(-0.2 + sm.leftShoulderAddX, ap.leftArmAddX, armBlend), armK, safeDt);
      leftArm.shoulder.rotation.y = THREE.MathUtils.damp(leftArm.shoulder.rotation.y, sm.leftShoulderAddY * (1 - armBlend), armK, safeDt);
      leftArm.shoulder.rotation.z = THREE.MathUtils.damp(leftArm.shoulder.rotation.z, THREE.MathUtils.lerp(-0.18 + sm.leftShoulderAddZ, ap.leftArmAddZ, armBlend), armK, safeDt);
      leftArm.elbow.rotation.x = THREE.MathUtils.damp(leftArm.elbow.rotation.x, THREE.MathUtils.lerp(-0.5 + sm.leftElbowAddX, (ap.leftElbowAddX ?? 0) - 0.3, armBlend), armK, safeDt);
      leftArm.elbow.rotation.z = THREE.MathUtils.damp(leftArm.elbow.rotation.z, sm.leftElbowAddZ * (1 - armBlend), armK, safeDt);
      leftArm.hand.root.rotation.x = THREE.MathUtils.damp(leftArm.hand.root.rotation.x, sm.leftWristAddX * (1 - armBlend), armK, safeDt);
      leftArm.hand.root.rotation.z = THREE.MathUtils.damp(leftArm.hand.root.rotation.z, sm.leftWristAddZ * (1 - armBlend), armK, safeDt);

      rightArm.shoulder.rotation.x = THREE.MathUtils.damp(rightArm.shoulder.rotation.x, THREE.MathUtils.lerp(-0.18 + sm.rightShoulderAddX, ap.rightArmAddX, armBlend), armK, safeDt);
      rightArm.shoulder.rotation.y = THREE.MathUtils.damp(rightArm.shoulder.rotation.y, sm.rightShoulderAddY * (1 - armBlend), armK, safeDt);
      rightArm.shoulder.rotation.z = THREE.MathUtils.damp(rightArm.shoulder.rotation.z, THREE.MathUtils.lerp(0.24 + sm.rightShoulderAddZ, ap.rightArmAddZ, armBlend), armK, safeDt);
      rightArm.elbow.rotation.x = THREE.MathUtils.damp(rightArm.elbow.rotation.x, THREE.MathUtils.lerp(-0.56 + sm.rightElbowAddX, (ap.rightElbowAddX ?? 0) - 0.3, armBlend), armK, safeDt);
      rightArm.elbow.rotation.z = THREE.MathUtils.damp(rightArm.elbow.rotation.z, sm.rightElbowAddZ * (1 - armBlend), armK, safeDt);

      const baseCurl = THREE.MathUtils.clamp(0.26 + sm.fingerCurlDelta, 0.08, 0.85);
      leftArm.hand.fingers.forEach((f, idx) => {
        f.rotation.x = THREE.MathUtils.damp(f.rotation.x, baseCurl + idx * 0.05, 10, safeDt);
      });
      rightArm.hand.fingers.forEach((f, idx) => {
        f.rotation.x = THREE.MathUtils.damp(f.rotation.x, 0.58 + idx * 0.04, 10, safeDt);
      });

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
