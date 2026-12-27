import * as THREE from 'three';
import type { ActionType, CharacterConfig, ReactionType, VisemeWeights } from '../types/talk3d';
import type { TalkingAnimationState, TalkingRigHandle } from './characterRig';
import { hasCustomSeatFurniture } from '../config/appConfig';
import { createActionSmoother, createStudioStool, updateActionPose } from './actionAnimator';
import { createCharacterProps } from './propBuilder';
import { createUniversalReactionVfx } from './reactionVfx';
import { createSpeechMotionTracker, updateNaturalSpeechMotion } from './naturalSpeechMotion';
import { applyUniversalCustomization } from './universalCustomizer';

export type CommunityArchetype =
  | 'ganesha'
  | 'ram'
  | 'school-kid'
  | 'doctor'
  | 'boss'
  | 'aunty'
  | 'robot'
  | 'santa'
  | 'chaiwala'
  | 'bodybuilder'
  | 'autowala'
  | 'inspector'
  | 'swag-hero'
  | 'fox';

const COMMUNITY_SET = new Set<string>([
  'ganesha',
  'ram',
  'school-kid',
  'doctor',
  'boss',
  'aunty',
  'robot',
  'santa',
  'chaiwala',
  'bodybuilder',
  'autowala',
  'inspector',
  'swag-hero',
  'fox',
]);

export function isCommunityArchetype(archetype: string): archetype is CommunityArchetype {
  return COMMUNITY_SET.has(archetype);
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

interface ReactionStyle {
  browYOffset: number;
  browTilt: number;
  eyeScaleY: number;
  headTiltX: number;
  headTiltZ: number;
  jawBias: number;
  cheekOpacity: number;
}

const REACTION_STYLES: Record<ReactionType, ReactionStyle> = {
  funny: { browYOffset: 0.015, browTilt: 0.14, eyeScaleY: 1.04, headTiltX: -0.02, headTiltZ: 0.06, jawBias: 0.12, cheekOpacity: 0.4 },
  sad: { browYOffset: -0.018, browTilt: -0.24, eyeScaleY: 0.82, headTiltX: 0.12, headTiltZ: -0.05, jawBias: 0.02, cheekOpacity: 0.18 },
  laughing: { browYOffset: 0.022, browTilt: 0.06, eyeScaleY: 0.56, headTiltX: -0.08, headTiltZ: 0.04, jawBias: 0.55, cheekOpacity: 0.58 },
  crying: { browYOffset: -0.02, browTilt: -0.32, eyeScaleY: 0.62, headTiltX: 0.16, headTiltZ: -0.04, jawBias: 0.34, cheekOpacity: 0.25 },
  angry: { browYOffset: -0.024, browTilt: 0.34, eyeScaleY: 0.88, headTiltX: 0.08, headTiltZ: 0, jawBias: 0.18, cheekOpacity: 0.5 },
  love: { browYOffset: 0.01, browTilt: -0.08, eyeScaleY: 0.94, headTiltX: -0.02, headTiltZ: 0.07, jawBias: 0.08, cheekOpacity: 0.62 },
  shocked: { browYOffset: 0.04, browTilt: 0, eyeScaleY: 1.24, headTiltX: -0.06, headTiltZ: 0, jawBias: 0.45, cheekOpacity: 0.32 },
  scared: { browYOffset: 0.028, browTilt: -0.28, eyeScaleY: 1.18, headTiltX: 0.04, headTiltZ: 0.03, jawBias: 0.28, cheekOpacity: 0.12 },
  party: { browYOffset: 0.022, browTilt: 0.08, eyeScaleY: 1.0, headTiltX: -0.04, headTiltZ: 0.08, jawBias: 0.24, cheekOpacity: 0.56 },
  sleepy: { browYOffset: -0.015, browTilt: -0.1, eyeScaleY: 0.34, headTiltX: 0.14, headTiltZ: 0.08, jawBias: 0.12, cheekOpacity: 0.2 },
};

/**
 * Builds 8 distinct, high-demand stylized 3D characters:
 * Lord Ganesha, Lord Shri Ram, Chintu (School Kid), Doctor Sahab,
 * Sethji / Boss, Padosi Aunty, Cute Robot, and Clever Fox (Lomdi).
 */
export function buildCommunityCastCharacter(
  config: CharacterConfig,
  isSoftwareGl: boolean
): TalkingRigHandle {
  const arch = (config.archetype ?? 'boss') as CommunityArchetype;
  const isGanesha = arch === 'ganesha';
  const isRam = arch === 'ram';
  const isKid = arch === 'school-kid';
  const isDoctor = arch === 'doctor';
  const isBoss = arch === 'boss';
  const isAunty = arch === 'aunty';
  const isRobot = arch === 'robot';
  const isSanta = arch === 'santa';
  const isChaiwala = arch === 'chaiwala';
  const isBodybuilder = arch === 'bodybuilder';
  const isAutowala = arch === 'autowala';
  const isInspector = arch === 'inspector';
  const isSwagHero = arch === 'swag-hero';
  const isFox = arch === 'fox';
  const isDivine = isGanesha || isRam;

  const root = new THREE.Group();
  root.name = `CommunityCharacter_${config.id}`;

  const disposables: Array<{ dispose: () => void }> = [];
  const track = <T extends { dispose: () => void }>(item: T): T => {
    disposables.push(item);
    return item;
  };

  const skinColor = new THREE.Color(config.skinColor);
  const outfitColor = new THREE.Color(config.outfitColor);
  const accentColor = new THREE.Color(config.outfitAccent);
  const hairColor = new THREE.Color(config.hairColor);
  const eyeColor = new THREE.Color(config.eyeColor);
  const cheekColor = new THREE.Color(config.cheekColor);

  const skinMat = track(
    new THREE.MeshPhysicalMaterial({
      color: skinColor,
      roughness: isRobot ? 0.18 : isFox ? 0.72 : 0.46,
      metalness: isRobot ? 0.55 : 0.02,
      clearcoat: isRobot ? 0.9 : 0.12,
    })
  );
  const outfitMat = track(
    new THREE.MeshPhysicalMaterial({
      color: outfitColor,
      roughness: isRobot ? 0.22 : 0.62,
      metalness: isRobot ? 0.48 : 0.04,
      sheen: isDivine || isAunty ? 0.5 : 0.15,
    })
  );
  const accentMat = track(
    new THREE.MeshStandardMaterial({
      color: accentColor,
      roughness: isDivine ? 0.34 : 0.52,
      metalness: isDivine ? 0.22 : 0.08,
    })
  );
  const hairMat = track(
    new THREE.MeshStandardMaterial({
      color: hairColor,
      roughness: 0.68,
      metalness: 0.05,
    })
  );
  const goldMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xfacc15,
      roughness: 0.2,
      metalness: 0.88,
      emissive: isDivine ? 0x78350f : 0x000000,
      emissiveIntensity: isDivine ? 0.22 : 0,
    })
  );
  const creamMat = track(
    new THREE.MeshStandardMaterial({ color: 0xfffbeb, roughness: 0.56, metalness: 0.02 })
  );
  const darkMat = track(
    new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.32, metalness: 0.3 })
  );
  const whiteMat = track(
    new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.25, metalness: 0.06 })
  );
  const scleraMat = track(
    new THREE.MeshStandardMaterial({
      color: isRobot ? 0x0b1220 : 0xffffff,
      roughness: 0.14,
      metalness: 0.02,
    })
  );
  const irisMat = track(
    new THREE.MeshStandardMaterial({
      color: eyeColor,
      emissive: isRobot ? 0x38bdf8 : 0x000000,
      emissiveIntensity: isRobot ? 1.35 : 0,
      roughness: 0.18,
    })
  );
  const mouthInsideMat = track(
    new THREE.MeshStandardMaterial({ color: 0x450a0a, roughness: 0.85 })
  );
  const tongueMat = track(
    new THREE.MeshStandardMaterial({ color: 0xf43f5e, roughness: 0.48 })
  );
  const cheekMat = track(
    new THREE.MeshBasicMaterial({
      color: cheekColor,
      transparent: true,
      opacity: 0.38,
      depthWrite: false,
    })
  );
  const cyanGlowMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: 0x0ea5e9,
      emissiveIntensity: 1.25,
      roughness: 0.18,
    })
  );

  // Subtle grounded contact shadow
  const shadowGeo = track(new THREE.CircleGeometry(0.46, 28));
  const shadowMat = track(
    new THREE.MeshBasicMaterial({
      color: 0x000000,
      transparent: true,
      opacity: 0.28,
      depthWrite: false,
    })
  );
  const shadowDisc = new THREE.Mesh(shadowGeo, shadowMat);
  shadowDisc.rotation.x = -Math.PI / 2;
  shadowDisc.position.y = 0.008;
  root.add(shadowDisc);

  // Overall proportional scale
  const modelScale = isKid ? 0.86 : isFox ? 0.94 : 1.0;
  const bodyPivot = new THREE.Group();
  bodyPivot.name = 'BodyPivot';
  bodyPivot.scale.setScalar(modelScale);
  root.add(bodyPivot);

  // ================= DIVINE HALO (GANESHA & RAM) =================
  let haloGroup: THREE.Group | null = null;
  if (isDivine) {
    haloGroup = new THREE.Group();
    haloGroup.position.set(0, 1.48, -0.26);
    const haloRing = new THREE.Mesh(track(new THREE.TorusGeometry(0.48, 0.028, 12, 36)), goldMat);
    haloGroup.add(haloRing);
    const haloInner = new THREE.Mesh(
      track(new THREE.TorusGeometry(0.36, 0.014, 10, 28)),
      track(
        new THREE.MeshStandardMaterial({
          color: 0xfef08a,
          emissive: 0xf59e0b,
          emissiveIntensity: 0.9,
          transparent: true,
          opacity: 0.85,
        })
      )
    );
    haloGroup.add(haloInner);
    const rayGeo = track(new THREE.ConeGeometry(0.032, 0.16, 4));
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      const ray = new THREE.Mesh(rayGeo, goldMat);
      ray.position.set(Math.cos(a) * 0.56, Math.sin(a) * 0.56, 0);
      ray.rotation.z = a - Math.PI / 2;
      haloGroup.add(ray);
    }
    bodyPivot.add(haloGroup);
  }

  // ================= LEGS & FEET (ARTICULATED FOR WALK/SIT/TAP) =================
  const hipBaseY = 0.62;
  const legLen = 0.3;
  const shinLen = 0.28;

  const baseUpperMat = isKid
    ? skinMat
    : isFox || isSanta
      ? outfitMat
      : isDivine || isAunty
        ? outfitMat
        : accentMat;
  const bottomMat = track(
    isBoss || isDoctor || isRobot || isChaiwala || isBodybuilder || isAutowala || isInspector || isSwagHero
      ? accentMat.clone()
      : isSanta
        ? darkMat.clone()
        : baseUpperMat.clone()
  );
  const baseShoeMat = isDivine ? goldMat : isFox ? creamMat : darkMat;
  const footwearMat = track(baseShoeMat.clone());

  const makeLeg = (side: -1 | 1) => {
    const hipPivot = new THREE.Group();
    hipPivot.position.set(side * (isGanesha ? 0.17 : isBodybuilder ? 0.12 : 0.14), hipBaseY, 0);
    bodyPivot.add(hipPivot);

    const upperMat =
      isBoss || isDoctor || isRobot || isChaiwala || isBodybuilder || isAutowala || isInspector || isSwagHero
        ? bottomMat
        : baseUpperMat;
    const thighRadius = isGanesha || isSanta ? 0.112 : isBodybuilder ? 0.056 : 0.088;
    const thigh = new THREE.Mesh(
      track(new THREE.CapsuleGeometry(thighRadius, legLen * 0.62, 8, 12)),
      upperMat
    );
    thigh.position.y = -legLen * 0.45;
    hipPivot.add(thigh);

    const kneePivot = new THREE.Group();
    kneePivot.position.set(0, -legLen, 0);
    hipPivot.add(kneePivot);

    if (isRobot) {
      const kneeRing = new THREE.Mesh(track(new THREE.TorusGeometry(0.075, 0.015, 8, 18)), cyanGlowMat);
      kneeRing.rotation.x = Math.PI / 2;
      kneePivot.add(kneeRing);
    }

    const shinMat = isKid
      ? whiteMat
      : isSanta
        ? bottomMat
        : isFox
          ? darkMat
          : isBodybuilder
            ? skinMat
            : isDivine
              ? skinMat
              : upperMat;
    const shinRadius = isGanesha || isSanta ? 0.098 : isBodybuilder ? 0.048 : 0.076;
    const shin = new THREE.Mesh(
      track(new THREE.CapsuleGeometry(shinRadius, shinLen * 0.55, 8, 12)),
      shinMat
    );
    shin.position.y = -shinLen * 0.42;
    kneePivot.add(shin);

    // Santa fluffy white boot fur cuff
    if (isSanta) {
      const bootCuff = new THREE.Mesh(track(new THREE.TorusGeometry(0.102, 0.032, 10, 18)), whiteMat);
      bootCuff.rotation.x = Math.PI / 2;
      bootCuff.position.y = -0.02;
      kneePivot.add(bootCuff);
    }

    const footPivot = new THREE.Group();
    footPivot.position.set(0, -shinLen, 0.05);
    kneePivot.add(footPivot);

    const shoe = new THREE.Mesh(
      track(new THREE.BoxGeometry(isGanesha || isSanta ? 0.18 : 0.145, 0.085, 0.24)),
      footwearMat
    );
    shoe.position.set(0, -0.02, 0.03);
    footPivot.add(shoe);

    return { hipPivot, kneePivot, footPivot };
  };

  const leftLeg = makeLeg(-1);
  const rightLeg = makeLeg(1);

  // ================= TORSO / CHEST / OUTFIT =================
  const torsoGroup = new THREE.Group();
  torsoGroup.position.set(0, 0.92, 0);
  bodyPivot.add(torsoGroup);

  const bellyRadius = isGanesha
    ? 0.36
    : isBodybuilder
      ? 0.39
      : isSanta
        ? 0.34
        : isBoss || isInspector
          ? 0.31
          : isAunty
            ? 0.28
            : isFox
              ? 0.23
              : 0.25;
  const torsoHeight = isGanesha ? 0.34 : isKid ? 0.28 : isBodybuilder ? 0.42 : 0.38;

  const torsoMesh = new THREE.Mesh(
    track(new THREE.CapsuleGeometry(bellyRadius, torsoHeight, 12, 20)),
    isDivine ? skinMat : outfitMat
  );
  torsoMesh.scale.set(
    isBodybuilder ? 1.18 : 1.0,
    isBodybuilder ? 0.96 : 1.0,
    isGanesha || isSanta ? 0.96 : isBodybuilder ? 0.88 : 0.78
  );
  torsoGroup.add(torsoMesh);

  // Dhoti / Saree skirt wrap for Divine & Aunty
  if (isDivine || isAunty) {
    const skirt = new THREE.Mesh(
      track(new THREE.CylinderGeometry(bellyRadius * 0.92, bellyRadius * 1.16, 0.42, 20)),
      outfitMat
    );
    skirt.position.set(0, -0.26, 0);
    torsoGroup.add(skirt);
    const border = new THREE.Mesh(
      track(new THREE.TorusGeometry(bellyRadius * 1.1, 0.018, 8, 28)),
      goldMat
    );
    border.rotation.x = Math.PI / 2;
    border.position.set(0, -0.44, 0);
    torsoGroup.add(border);
  }

  // Sacred Janeu thread for Ganesha & Ram
  if (isDivine) {
    const janeu = new THREE.Mesh(
      track(new THREE.TorusGeometry(bellyRadius * 0.92, 0.012, 6, 26)),
      whiteMat
    );
    janeu.position.set(0, 0.04, 0.04);
    janeu.rotation.set(0.32, 0.2, 0.78);
    torsoGroup.add(janeu);
  }

  // Doctor: open lab coat flaps + stethoscope
  if (isDoctor) {
    const innerShirt = new THREE.Mesh(track(new THREE.BoxGeometry(0.18, 0.44, 0.1)), accentMat);
    innerShirt.position.set(0, 0.02, 0.17);
    torsoGroup.add(innerShirt);
    const stethLoop = new THREE.Mesh(track(new THREE.TorusGeometry(0.17, 0.016, 8, 24)), darkMat);
    stethLoop.position.set(0, 0.16, 0.08);
    stethLoop.rotation.x = Math.PI * 0.36;
    torsoGroup.add(stethLoop);
    const stethDisc = new THREE.Mesh(track(new THREE.CylinderGeometry(0.042, 0.042, 0.018, 16)), whiteMat);
    stethDisc.rotation.x = Math.PI / 2;
    stethDisc.position.set(0.08, -0.02, 0.22);
    torsoGroup.add(stethDisc);
  }

  // Boss & School Kid: crisp shirt collar + tie
  if (isBoss || isKid) {
    const shirtV = new THREE.Mesh(track(new THREE.BoxGeometry(0.14, 0.28, 0.08)), whiteMat);
    shirtV.position.set(0, 0.1, 0.18);
    torsoGroup.add(shirtV);
    const tie = new THREE.Mesh(
      track(new THREE.ConeGeometry(0.042, 0.24, 4)),
      isBoss
        ? track(new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.4 }))
        : accentMat
    );
    tie.rotation.z = Math.PI;
    tie.position.set(0, 0.06, 0.22);
    torsoGroup.add(tie);
  }
  if (isBoss) {
    const goldChain = new THREE.Mesh(track(new THREE.TorusGeometry(0.15, 0.012, 8, 20)), goldMat);
    goldChain.position.set(0, 0.16, 0.12);
    goldChain.rotation.x = Math.PI * 0.35;
    torsoGroup.add(goldChain);
  }
  if (isKid) {
    // Backpack peeking behind shoulders
    const pack = new THREE.Mesh(track(new THREE.BoxGeometry(0.32, 0.36, 0.16)), accentMat);
    pack.position.set(0, 0.02, -0.22);
    torsoGroup.add(pack);
  }
  if (isAunty) {
    // Diagonal saree pallu drape
    const pallu = new THREE.Mesh(track(new THREE.BoxGeometry(0.18, 0.62, 0.05)), accentMat);
    pallu.position.set(-0.08, 0.04, 0.2);
    pallu.rotation.z = -0.45;
    torsoGroup.add(pallu);
  }
  if (isRobot) {
    const chestPanel = new THREE.Mesh(track(new THREE.BoxGeometry(0.24, 0.18, 0.04)), darkMat);
    chestPanel.position.set(0, 0.06, 0.21);
    torsoGroup.add(chestPanel);
    const coreDot = new THREE.Mesh(track(new THREE.CircleGeometry(0.05, 16)), cyanGlowMat);
    coreDot.position.set(0, 0.06, 0.235);
    torsoGroup.add(coreDot);
  }
  if (isFox) {
    const chestFur = new THREE.Mesh(track(new THREE.SphereGeometry(0.18, 14, 12)), creamMat);
    chestFur.scale.set(0.95, 1.25, 0.6);
    chestFur.position.set(0, 0.02, 0.13);
    torsoGroup.add(chestFur);
  }
  // Santa Claus: fluffy white coat trim, black leather belt with golden buckle, coat skirt hem & festive gift sack!
  if (isSanta) {
    const furStrip = new THREE.Mesh(track(new THREE.BoxGeometry(0.1, 0.56, 0.08)), whiteMat);
    furStrip.position.set(0, 0.02, 0.31);
    torsoGroup.add(furStrip);

    const collarFur = new THREE.Mesh(track(new THREE.TorusGeometry(0.22, 0.048, 10, 22)), whiteMat);
    collarFur.rotation.x = Math.PI / 2;
    collarFur.position.set(0, 0.32, 0.02);
    torsoGroup.add(collarFur);

    const coatSkirt = new THREE.Mesh(
      track(new THREE.CylinderGeometry(bellyRadius * 0.98, bellyRadius * 1.14, 0.26, 22)),
      outfitMat
    );
    coatSkirt.position.set(0, -0.22, 0);
    torsoGroup.add(coatSkirt);

    const hemFur = new THREE.Mesh(track(new THREE.TorusGeometry(bellyRadius * 1.12, 0.048, 10, 26)), whiteMat);
    hemFur.rotation.x = Math.PI / 2;
    hemFur.position.set(0, -0.34, 0);
    torsoGroup.add(hemFur);

    // Black leather belt + shiny golden buckle
    const belt = new THREE.Mesh(track(new THREE.TorusGeometry(bellyRadius * 0.99, 0.042, 10, 26)), darkMat);
    belt.rotation.x = Math.PI / 2;
    belt.scale.set(1.0, 0.96, 1.0);
    belt.position.set(0, -0.05, 0.01);
    torsoGroup.add(belt);

    const buckle = new THREE.Mesh(track(new THREE.BoxGeometry(0.16, 0.125, 0.05)), goldMat);
    buckle.position.set(0, -0.05, 0.345);
    torsoGroup.add(buckle);
    const buckleInner = new THREE.Mesh(track(new THREE.BoxGeometry(0.088, 0.068, 0.056)), darkMat);
    buckleInner.position.set(0, -0.05, 0.348);
    torsoGroup.add(buckleInner);

    // Festive toy sack behind back with green ribbon & golden tie
    const sackMat = track(new THREE.MeshStandardMaterial({ color: 0x92400e, roughness: 0.82 }));
    const greenMat = track(new THREE.MeshStandardMaterial({ color: 0x16a34a, roughness: 0.45 }));
    const sack = new THREE.Mesh(track(new THREE.SphereGeometry(0.26, 16, 14)), sackMat);
    sack.scale.set(1.0, 1.25, 0.86);
    sack.position.set(-0.14, 0.08, -0.34);
    torsoGroup.add(sack);
    const sackTop = new THREE.Mesh(track(new THREE.ConeGeometry(0.1, 0.16, 10)), sackMat);
    sackTop.position.set(-0.18, 0.42, -0.32);
    sackTop.rotation.z = 0.25;
    torsoGroup.add(sackTop);
    const sackTie = new THREE.Mesh(track(new THREE.TorusGeometry(0.085, 0.018, 8, 16)), goldMat);
    sackTie.rotation.x = Math.PI / 2;
    sackTie.position.set(-0.16, 0.36, -0.32);
    torsoGroup.add(sackTie);
    const giftPeek = new THREE.Mesh(track(new THREE.BoxGeometry(0.13, 0.13, 0.12)), greenMat);
    giftPeek.position.set(-0.04, 0.35, -0.31);
    giftPeek.rotation.z = -0.22;
    torsoGroup.add(giftPeek);
  }

  // Pappu Chaiwala: white tea apron + iconic checkered red gamcha towel across shoulders!
  if (isChaiwala) {
    const apron = new THREE.Mesh(track(new THREE.BoxGeometry(0.32, 0.42, 0.05)), whiteMat);
    apron.position.set(0, -0.1, 0.21);
    torsoGroup.add(apron);
    const gamchaWrap = new THREE.Mesh(track(new THREE.TorusGeometry(0.24, 0.048, 8, 22)), accentMat);
    gamchaWrap.rotation.x = Math.PI * 0.42;
    gamchaWrap.position.set(0, 0.25, 0.02);
    torsoGroup.add(gamchaWrap);
    const gamchaTail = new THREE.Mesh(track(new THREE.BoxGeometry(0.1, 0.36, 0.036)), accentMat);
    gamchaTail.position.set(0.15, 0.04, 0.215);
    gamchaTail.rotation.z = 0.08;
    torsoGroup.add(gamchaTail);
    const stripe = new THREE.Mesh(track(new THREE.BoxGeometry(0.104, 0.04, 0.04)), whiteMat);
    stripe.position.set(0.15, -0.06, 0.216);
    torsoGroup.add(stripe);
  }

  // Bholu Bodybuilder: huge muscular pecs + gym stringer straps + chunky gold flex chain!
  if (isBodybuilder) {
    [-1, 1].forEach((side) => {
      const pec = new THREE.Mesh(track(new THREE.SphereGeometry(0.19, 14, 12)), outfitMat);
      pec.scale.set(1.05, 0.82, 0.65);
      pec.position.set(side * 0.16, 0.1, 0.25);
      torsoGroup.add(pec);
    });
    const absBelt = new THREE.Mesh(track(new THREE.TorusGeometry(0.29, 0.045, 8, 24)), darkMat);
    absBelt.rotation.x = Math.PI / 2;
    absBelt.position.set(0, -0.22, 0.01);
    torsoGroup.add(absBelt);
    const gymChain = new THREE.Mesh(track(new THREE.TorusGeometry(0.2, 0.018, 8, 22)), goldMat);
    gymChain.position.set(0, 0.24, 0.18);
    gymChain.rotation.x = Math.PI * 0.34;
    torsoGroup.add(gymChain);
  }

  // Raju Autowala: bright auto-green neck scarf + shirt pocket with red pen!
  if (isAutowala) {
    const scarf = new THREE.Mesh(track(new THREE.TorusGeometry(0.2, 0.036, 8, 22)), accentMat);
    scarf.rotation.x = Math.PI * 0.44;
    scarf.position.set(0, 0.28, 0.03);
    torsoGroup.add(scarf);
    const scarfEnd = new THREE.Mesh(track(new THREE.BoxGeometry(0.08, 0.22, 0.03)), accentMat);
    scarfEnd.position.set(-0.08, 0.12, 0.21);
    scarfEnd.rotation.z = 0.14;
    torsoGroup.add(scarfEnd);
    const pocket = new THREE.Mesh(track(new THREE.BoxGeometry(0.095, 0.095, 0.03)), creamMat);
    pocket.position.set(0.11, 0.08, 0.21);
    torsoGroup.add(pocket);
    const pen = new THREE.Mesh(
      track(new THREE.CylinderGeometry(0.012, 0.012, 0.11, 8)),
      track(new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.35 }))
    );
    pen.position.set(0.13, 0.14, 0.22);
    torsoGroup.add(pen);
  }

  // Inspector Golmaal: khaki belt, brass buckle, shoulder epaulettes, shiny star badge & red whistle cord!
  if (isInspector) {
    const belt = new THREE.Mesh(track(new THREE.TorusGeometry(bellyRadius * 0.99, 0.038, 8, 24)), darkMat);
    belt.rotation.x = Math.PI / 2;
    belt.position.set(0, -0.1, 0.01);
    torsoGroup.add(belt);
    const buckle = new THREE.Mesh(track(new THREE.BoxGeometry(0.12, 0.09, 0.04)), goldMat);
    buckle.position.set(0, -0.1, 0.265);
    torsoGroup.add(buckle);
    const badge = new THREE.Mesh(track(new THREE.OctahedronGeometry(0.055, 0)), goldMat);
    badge.position.set(0.13, 0.12, 0.24);
    torsoGroup.add(badge);
    const cord = new THREE.Mesh(
      track(new THREE.TorusGeometry(0.12, 0.012, 8, 18, Math.PI * 1.15)),
      track(new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.45 }))
    );
    cord.position.set(-0.14, 0.2, 0.18);
    cord.rotation.z = Math.PI;
    torsoGroup.add(cord);
    [-1, 1].forEach((side) => {
      const epaulette = new THREE.Mesh(track(new THREE.BoxGeometry(0.12, 0.035, 0.09)), accentMat);
      epaulette.position.set(side * 0.24, 0.32, 0);
      torsoGroup.add(epaulette);
    });
  }

  // Munna Swag: open maroon blazer over white vest + oversized chunky gold dollar medallion!
  if (isSwagHero) {
    const innerVest = new THREE.Mesh(track(new THREE.BoxGeometry(0.22, 0.48, 0.11)), accentMat);
    innerVest.position.set(0, 0.01, 0.165);
    torsoGroup.add(innerVest);
    const collar = new THREE.Mesh(track(new THREE.TorusGeometry(0.22, 0.035, 8, 22, Math.PI * 1.3)), outfitMat);
    collar.rotation.x = Math.PI * 0.45;
    collar.rotation.z = Math.PI * 0.85;
    collar.position.set(0, 0.28, 0.03);
    torsoGroup.add(collar);
    const bigChain = new THREE.Mesh(track(new THREE.TorusGeometry(0.18, 0.02, 10, 24)), goldMat);
    bigChain.position.set(0, 0.18, 0.14);
    bigChain.rotation.x = Math.PI * 0.34;
    torsoGroup.add(bigChain);
    const medallion = new THREE.Mesh(track(new THREE.CylinderGeometry(0.068, 0.068, 0.022, 16)), goldMat);
    medallion.rotation.x = Math.PI / 2;
    medallion.position.set(0, 0.01, 0.24);
    torsoGroup.add(medallion);
  }

  // Shri Ram: Iconic Kodanda golden bow & quiver across back!
  if (isRam) {
    const bow = new THREE.Mesh(
      track(new THREE.TorusGeometry(0.46, 0.026, 10, 28, Math.PI * 1.15)),
      goldMat
    );
    bow.position.set(-0.14, 0.08, -0.24);
    bow.rotation.set(0.1, 0.2, Math.PI * 0.45);
    torsoGroup.add(bow);
    const quiver = new THREE.Mesh(track(new THREE.CylinderGeometry(0.065, 0.05, 0.42, 12)), accentMat);
    quiver.position.set(0.18, 0.08, -0.22);
    quiver.rotation.z = -0.35;
    torsoGroup.add(quiver);
  }

  // Fox bushy animated tail!
  let tailPivot: THREE.Group | null = null;
  if (isFox) {
    tailPivot = new THREE.Group();
    tailPivot.position.set(0, -0.18, -0.18);
    const tailBody = new THREE.Mesh(track(new THREE.CapsuleGeometry(0.11, 0.36, 10, 14)), outfitMat);
    tailBody.rotation.x = -0.78;
    tailBody.position.set(0, 0.08, -0.2);
    tailPivot.add(tailBody);
    const tailTip = new THREE.Mesh(track(new THREE.ConeGeometry(0.11, 0.22, 12)), creamMat);
    tailTip.rotation.x = -Math.PI * 0.72;
    tailTip.position.set(0, 0.24, -0.4);
    tailPivot.add(tailTip);
    torsoGroup.add(tailPivot);
  }

  // ================= ARMS, ELBOWS & HAND PIVOTS =================
  const makeArm = (side: -1 | 1) => {
    const shoulder = new THREE.Group();
    shoulder.position.set(side * (bellyRadius + 0.06), 0.16, 0);
    torsoGroup.add(shoulder);

    const upperArmMat =
      isDivine || isFox || isBodybuilder ? (isFox ? outfitMat : skinMat) : outfitMat;
    const upperRadius = isBodybuilder ? 0.125 : 0.072;
    const upper = new THREE.Mesh(
      track(new THREE.CapsuleGeometry(upperRadius, 0.18, 8, 12)),
      upperArmMat
    );
    upper.position.y = -0.12;
    shoulder.add(upper);

    const elbow = new THREE.Group();
    elbow.position.set(0, -0.24, 0);
    shoulder.add(elbow);

    const forearmRadius = isBodybuilder ? 0.095 : 0.062;
    const forearm = new THREE.Mesh(
      track(new THREE.CapsuleGeometry(forearmRadius, 0.16, 8, 12)),
      isRobot
        ? whiteMat
        : isFox
          ? darkMat
          : isSanta || isSwagHero
            ? outfitMat
            : isDoctor || isBoss || isKid
              ? whiteMat
              : skinMat
    );
    forearm.position.y = -0.1;
    elbow.add(forearm);

    if (isSanta) {
      const cuff = new THREE.Mesh(track(new THREE.TorusGeometry(0.068, 0.024, 8, 16)), whiteMat);
      cuff.rotation.x = Math.PI / 2;
      cuff.position.y = -0.17;
      elbow.add(cuff);
    }

    const handPivot = new THREE.Group();
    handPivot.position.set(0, -0.22, 0.02);
    elbow.add(handPivot);

    const hand = new THREE.Mesh(
      track(new THREE.SphereGeometry(isBodybuilder ? 0.088 : 0.068, 12, 10)),
      isRobot ? cyanGlowMat : isFox ? creamMat : skinMat
    );
    handPivot.add(hand);

    if (isAunty) {
      const bangle = new THREE.Mesh(track(new THREE.TorusGeometry(0.066, 0.011, 8, 16)), goldMat);
      bangle.rotation.x = Math.PI / 2;
      bangle.position.y = -0.14;
      elbow.add(bangle);
    }

    return { shoulder, elbow, handPivot };
  };

  const leftArm = makeArm(-1);
  const rightArm = makeArm(1);

  // Ganesha holds a golden Modak bowl in his left hand!
  if (isGanesha) {
    const bowl = new THREE.Mesh(
      track(new THREE.CylinderGeometry(0.11, 0.065, 0.065, 16)),
      goldMat
    );
    bowl.position.set(0, 0.04, 0.06);
    leftArm.handPivot.add(bowl);
    const modak = new THREE.Mesh(track(new THREE.ConeGeometry(0.055, 0.08, 12)), creamMat);
    modak.position.set(0, 0.09, 0.06);
    leftArm.handPivot.add(modak);
  }

  // ================= HEAD & FACE =================
  const headPivot = new THREE.Group();
  headPivot.name = 'HeadPivot';
  headPivot.position.set(0, 0.42, 0);
  torsoGroup.add(headPivot);

  const headR = isKid ? 0.34 : isGanesha ? 0.33 : isRobot ? 0.3 : 0.295;
  const headMesh = new THREE.Mesh(
    isRobot
      ? track(new THREE.BoxGeometry(0.56, 0.46, 0.44))
      : track(new THREE.SphereGeometry(headR, 26, 22)),
    isRobot ? whiteMat : skinMat
  );
  headMesh.position.y = 0.12;
  if (!isRobot) headMesh.scale.set(1.02, 1.06, 0.96);
  headPivot.add(headMesh);

  // Dummy morph mesh for TalkingRigHandle compatibility
  const headMorphMesh = headMesh;

  // Robot dark visor screen
  if (isRobot) {
    const visor = new THREE.Mesh(track(new THREE.BoxGeometry(0.46, 0.3, 0.04)), darkMat);
    visor.position.set(0, 0.12, 0.215);
    headPivot.add(visor);
    const antStem = new THREE.Mesh(track(new THREE.CylinderGeometry(0.015, 0.018, 0.18, 8)), darkMat);
    antStem.position.set(0, 0.42, 0);
    headPivot.add(antStem);
    const antBulb = new THREE.Mesh(track(new THREE.SphereGeometry(0.045, 12, 10)), cyanGlowMat);
    antBulb.position.set(0, 0.52, 0);
    headPivot.add(antBulb);
  }

  // Eyes (with blinkable scaling)
  const makeEye = (side: -1 | 1) => {
    const eyeGrp = new THREE.Group();
    eyeGrp.position.set(side * 0.115, 0.15, isRobot ? 0.24 : headR * 0.85);
    headPivot.add(eyeGrp);

    const sclera = new THREE.Mesh(
      isRobot ? track(new THREE.CircleGeometry(0.062, 18)) : track(new THREE.SphereGeometry(0.056, 14, 12)),
      scleraMat
    );
    eyeGrp.add(sclera);

    const iris = new THREE.Mesh(
      track(new THREE.SphereGeometry(0.032, 12, 10)),
      irisMat
    );
    iris.position.z = isRobot ? 0.01 : 0.036;
    eyeGrp.add(iris);

    if (!isRobot) {
      const glint = new THREE.Mesh(track(new THREE.SphereGeometry(0.012, 8, 8)), whiteMat);
      glint.position.set(0.012, 0.014, 0.058);
      eyeGrp.add(glint);
    }

    return eyeGrp;
  };
  const leftEye = makeEye(-1);
  const rightEye = makeEye(1);

  // Expressive eyebrows
  const browGeo = track(new THREE.BoxGeometry(0.11, 0.022, 0.026));
  const browMat = isRobot ? cyanGlowMat : hairMat;
  const leftBrow = new THREE.Mesh(browGeo, browMat);
  const rightBrow = new THREE.Mesh(browGeo, browMat);
  leftBrow.position.set(-0.115, 0.23, isRobot ? 0.24 : headR * 0.9);
  rightBrow.position.set(0.115, 0.23, isRobot ? 0.24 : headR * 0.9);
  headPivot.add(leftBrow, rightBrow);

  // Doctor glasses
  if (isDoctor) {
    const rimGeo = track(new THREE.TorusGeometry(0.072, 0.01, 8, 22));
    [-1, 1].forEach((side) => {
      const rim = new THREE.Mesh(rimGeo, goldMat);
      rim.position.set(side * 0.115, 0.15, headR * 0.92);
      headPivot.add(rim);
    });
    const bridge = new THREE.Mesh(track(new THREE.BoxGeometry(0.09, 0.012, 0.012)), goldMat);
    bridge.position.set(0, 0.15, headR * 0.92);
    headPivot.add(bridge);
  }

  // Cheeks
  const cheekGeo = track(new THREE.CircleGeometry(0.052, 16));
  const leftCheek = new THREE.Mesh(cheekGeo, cheekMat);
  const rightCheek = new THREE.Mesh(cheekGeo, cheekMat);
  leftCheek.position.set(-0.165, 0.07, headR * 0.84);
  rightCheek.position.set(0.165, 0.07, headR * 0.84);
  if (!isRobot) headPivot.add(leftCheek, rightCheek);

  // Lip-sync Jaw & Mouth!
  const jawPivot = new THREE.Group();
  jawPivot.position.set(0, 0.01, isRobot ? 0.24 : headR * 0.78);
  headPivot.add(jawPivot);

  const mouthBg = new THREE.Mesh(
    track(new THREE.CapsuleGeometry(0.044, 0.09, 8, 12)),
    isRobot ? cyanGlowMat : mouthInsideMat
  );
  mouthBg.rotation.z = Math.PI / 2;
  jawPivot.add(mouthBg);

  const tongue = new THREE.Mesh(track(new THREE.SphereGeometry(0.036, 10, 8)), tongueMat);
  tongue.scale.set(1.2, 0.55, 0.7);
  tongue.position.set(0, -0.02, 0.015);
  if (!isRobot) jawPivot.add(tongue);

  // Boss Handlebar Moustache!
  if (isBoss) {
    [-1, 1].forEach((side) => {
      const stache = new THREE.Mesh(
        track(new THREE.CapsuleGeometry(0.026, 0.11, 8, 10)),
        hairMat
      );
      stache.rotation.z = side * 1.25;
      stache.position.set(side * 0.075, 0.068, headR * 0.92);
      headPivot.add(stache);
    });
  }

  // Divine Mukut Crown & Tilak (Ganesha & Ram)
  if (isDivine) {
    const crownBase = new THREE.Mesh(
      track(new THREE.CylinderGeometry(0.22, 0.25, 0.14, 18)),
      goldMat
    );
    crownBase.position.set(0, 0.42, -0.02);
    headPivot.add(crownBase);
    const crownTop = new THREE.Mesh(track(new THREE.ConeGeometry(0.18, 0.28, 14)), goldMat);
    crownTop.position.set(0, 0.62, -0.02);
    headPivot.add(crownTop);
    const jewel = new THREE.Mesh(
      track(new THREE.OctahedronGeometry(0.045, 0)),
      track(new THREE.MeshStandardMaterial({ color: 0xe11d48, emissive: 0x9f1239, emissiveIntensity: 0.4 }))
    );
    jewel.position.set(0, 0.44, 0.22);
    headPivot.add(jewel);
    const tilak = new THREE.Mesh(track(new THREE.BoxGeometry(0.028, 0.1, 0.015)), whiteMat);
    tilak.position.set(0, 0.27, headR * 0.93);
    headPivot.add(tilak);
  }

  // Ganesha: Flapping Ears, Curved Trunk & Ekdanta Tusks!
  let leftEarPivot: THREE.Group | null = null;
  let rightEarPivot: THREE.Group | null = null;
  let trunkPivot: THREE.Group | null = null;
  if (isGanesha) {
    const makeEar = (side: -1 | 1) => {
      const grp = new THREE.Group();
      grp.position.set(side * 0.3, 0.16, -0.04);
      const ear = new THREE.Mesh(track(new THREE.SphereGeometry(0.26, 18, 14)), skinMat);
      ear.scale.set(0.24, 1.05, 0.92);
      ear.position.x = side * 0.12;
      grp.add(ear);
      headPivot.add(grp);
      return grp;
    };
    leftEarPivot = makeEar(-1);
    rightEarPivot = makeEar(1);

    trunkPivot = new THREE.Group();
    trunkPivot.position.set(0, 0.08, headR * 0.85);
    const seg1 = new THREE.Mesh(track(new THREE.CapsuleGeometry(0.082, 0.16, 10, 14)), skinMat);
    seg1.rotation.x = 0.25;
    seg1.position.set(0, -0.08, 0.06);
    trunkPivot.add(seg1);
    const seg2 = new THREE.Mesh(track(new THREE.CapsuleGeometry(0.062, 0.16, 10, 14)), skinMat);
    seg2.rotation.x = 0.55;
    seg2.position.set(0.02, -0.22, 0.14);
    trunkPivot.add(seg2);
    const curl = new THREE.Mesh(track(new THREE.SphereGeometry(0.056, 12, 10)), skinMat);
    curl.position.set(0.06, -0.27, 0.24);
    trunkPivot.add(curl);
    headPivot.add(trunkPivot);

    // Full right tusk + shorter broken left tusk (Ekdanta)
    const rightTusk = new THREE.Mesh(track(new THREE.ConeGeometry(0.032, 0.19, 10)), creamMat);
    rightTusk.position.set(-0.11, -0.04, headR * 0.96);
    rightTusk.rotation.x = 1.1;
    headPivot.add(rightTusk);
    const leftTusk = new THREE.Mesh(track(new THREE.ConeGeometry(0.028, 0.1, 10)), creamMat);
    leftTusk.position.set(0.11, -0.02, headR * 0.94);
    leftTusk.rotation.x = 1.15;
    headPivot.add(leftTusk);
  }

  // Fox: Perked ears + slender snout!
  if (isFox) {
    [-1, 1].forEach((side) => {
      const ear = new THREE.Mesh(track(new THREE.ConeGeometry(0.12, 0.28, 4)), outfitMat);
      ear.position.set(side * 0.2, 0.38, -0.02);
      ear.rotation.z = -side * 0.26;
      headPivot.add(ear);
    });
    const snout = new THREE.Mesh(track(new THREE.ConeGeometry(0.13, 0.28, 12)), creamMat);
    snout.rotation.x = Math.PI / 2;
    snout.position.set(0, 0.06, headR * 0.98);
    headPivot.add(snout);
    const nose = new THREE.Mesh(track(new THREE.SphereGeometry(0.036, 10, 8)), darkMat);
    nose.position.set(0, 0.075, headR + 0.13);
    headPivot.add(nose);
  }

  // Santa Claus: fluffy white beard (below lip-sync mouth!), curly moustache, rosy nose & drooping animated hat!
  let santaHatTipPivot: THREE.Group | null = null;
  if (isSanta) {
    // Rosy round nose
    const santaNose = new THREE.Mesh(
      track(new THREE.SphereGeometry(0.048, 14, 12)),
      track(new THREE.MeshStandardMaterial({ color: 0xf43f5e, roughness: 0.32 }))
    );
    santaNose.position.set(0, 0.108, headR * 0.99);
    headPivot.add(santaNose);

    // Bushy white handlebar moustache seated nicely above the talking jaw
    [-1, 1].forEach((side) => {
      const stache = new THREE.Mesh(
        track(new THREE.CapsuleGeometry(0.036, 0.11, 8, 12)),
        whiteMat
      );
      stache.rotation.z = side * 1.24;
      stache.position.set(side * 0.078, 0.068, headR * 0.92);
      headPivot.add(stache);
    });

    // Multi-puff fluffy white beard framing the cheeks and chin (keeps lip-sync mouth visible!)
    const beardCenter = new THREE.Mesh(track(new THREE.SphereGeometry(0.165, 16, 14)), whiteMat);
    beardCenter.scale.set(1.15, 0.92, 0.72);
    beardCenter.position.set(0, -0.12, headR * 0.68);
    headPivot.add(beardCenter);

    [-1, 1].forEach((side) => {
      const beardSide = new THREE.Mesh(track(new THREE.SphereGeometry(0.11, 12, 10)), whiteMat);
      beardSide.position.set(side * 0.155, -0.02, headR * 0.54);
      headPivot.add(beardSide);
    });

    // Iconic red Santa hat with fluffy white brim & animated drooping pom-pom tip
    const hatBrim = new THREE.Mesh(track(new THREE.TorusGeometry(headR * 0.94, 0.068, 12, 26)), whiteMat);
    hatBrim.rotation.x = Math.PI / 2;
    hatBrim.position.set(0, 0.31, -0.01);
    headPivot.add(hatBrim);

    const hatBase = new THREE.Mesh(track(new THREE.ConeGeometry(headR * 0.88, 0.32, 18)), outfitMat);
    hatBase.position.set(0, 0.45, -0.02);
    hatBase.rotation.z = -0.14;
    headPivot.add(hatBase);

    santaHatTipPivot = new THREE.Group();
    santaHatTipPivot.position.set(0.06, 0.56, -0.02);
    headPivot.add(santaHatTipPivot);

    const hatDroop = new THREE.Mesh(track(new THREE.ConeGeometry(0.13, 0.32, 14)), outfitMat);
    hatDroop.position.set(0.14, -0.04, -0.04);
    hatDroop.rotation.z = -1.18;
    santaHatTipPivot.add(hatDroop);

    const pomPom = new THREE.Mesh(track(new THREE.SphereGeometry(0.088, 14, 12)), whiteMat);
    pomPom.position.set(0.28, -0.1, -0.05);
    santaHatTipPivot.add(pomPom);
  }

  // Funny viral character headgear, moustaches, teeth & shades!
  if (isChaiwala) {
    // Tilted white roadside tapri/Gandhi cap
    const cap = new THREE.Mesh(track(new THREE.BoxGeometry(0.24, 0.15, 0.44)), whiteMat);
    cap.position.set(0.03, 0.39, -0.02);
    cap.rotation.z = -0.2;
    headPivot.add(cap);
    // Cute goofy buck tooth sticking above the lip-sync mouth
    const buckTooth = new THREE.Mesh(track(new THREE.BoxGeometry(0.062, 0.044, 0.02)), whiteMat);
    buckTooth.position.set(0, 0.038, headR * 0.9);
    headPivot.add(buckTooth);
    [-1, 1].forEach((side) => {
      const stache = new THREE.Mesh(track(new THREE.CapsuleGeometry(0.02, 0.085, 8, 10)), hairMat);
      stache.rotation.z = side * 1.28;
      stache.position.set(side * 0.068, 0.068, headR * 0.92);
      headPivot.add(stache);
    });
  }

  if (isBodybuilder) {
    // Red gym sweatband around forehead + spiky hair
    const band = new THREE.Mesh(
      track(new THREE.TorusGeometry(headR * 0.96, 0.032, 10, 24)),
      track(new THREE.MeshStandardMaterial({ color: 0xef4444, roughness: 0.72 }))
    );
    band.rotation.x = Math.PI / 2;
    band.position.set(0, 0.27, 0);
    headPivot.add(band);
    for (let i = -2; i <= 2; i++) {
      const spike = new THREE.Mesh(track(new THREE.ConeGeometry(0.065, 0.16, 6)), hairMat);
      spike.position.set(i * 0.085, 0.42, 0.02);
      spike.rotation.z = -i * 0.16;
      headPivot.add(spike);
    }
  }

  if (isAutowala) {
    // Tilted khaki auto-driver cap with visor brim + thick curved moustache
    const capCrown = new THREE.Mesh(track(new THREE.CylinderGeometry(0.24, 0.26, 0.14, 18)), outfitMat);
    capCrown.position.set(0, 0.37, -0.02);
    capCrown.rotation.z = 0.14;
    headPivot.add(capCrown);
    const visor = new THREE.Mesh(track(new THREE.BoxGeometry(0.32, 0.025, 0.18)), darkMat);
    visor.position.set(0.02, 0.31, 0.22);
    visor.rotation.x = 0.16;
    visor.rotation.z = 0.14;
    headPivot.add(visor);
    [-1, 1].forEach((side) => {
      const stache = new THREE.Mesh(track(new THREE.CapsuleGeometry(0.026, 0.1, 8, 10)), hairMat);
      stache.rotation.z = side * 1.24;
      stache.position.set(side * 0.078, 0.068, headR * 0.92);
      headPivot.add(stache);
    });
  }

  if (isInspector) {
    // Oversized Bollywood comedy khaki peak cap + gold star + mega curled moustache + aviators!
    const copTop = new THREE.Mesh(track(new THREE.CylinderGeometry(0.34, 0.27, 0.18, 20)), outfitMat);
    copTop.position.set(0, 0.42, -0.02);
    headPivot.add(copTop);
    const band = new THREE.Mesh(track(new THREE.TorusGeometry(0.27, 0.026, 8, 24)), darkMat);
    band.rotation.x = Math.PI / 2;
    band.position.set(0, 0.34, -0.01);
    headPivot.add(band);
    const peak = new THREE.Mesh(track(new THREE.BoxGeometry(0.42, 0.028, 0.22)), darkMat);
    peak.position.set(0, 0.32, 0.24);
    peak.rotation.x = 0.2;
    headPivot.add(peak);
    const star = new THREE.Mesh(track(new THREE.OctahedronGeometry(0.052, 0)), goldMat);
    star.position.set(0, 0.42, 0.31);
    headPivot.add(star);
    [-1, 1].forEach((side) => {
      const bigStache = new THREE.Mesh(track(new THREE.CapsuleGeometry(0.032, 0.145, 8, 10)), hairMat);
      bigStache.rotation.z = side * 1.18;
      bigStache.position.set(side * 0.095, 0.065, headR * 0.93);
      headPivot.add(bigStache);
      const curl = new THREE.Mesh(track(new THREE.SphereGeometry(0.034, 10, 8)), hairMat);
      curl.position.set(side * 0.175, 0.105, headR * 0.92);
      headPivot.add(curl);
      const lens = new THREE.Mesh(
        track(new THREE.CircleGeometry(0.072, 16)),
        track(new THREE.MeshStandardMaterial({ color: 0x0f172a, metalness: 0.8, roughness: 0.15 }))
      );
      lens.position.set(side * 0.115, 0.15, headR * 0.94);
      headPivot.add(lens);
      const frame = new THREE.Mesh(track(new THREE.TorusGeometry(0.075, 0.01, 8, 22)), goldMat);
      frame.position.set(side * 0.115, 0.15, headR * 0.945);
      headPivot.add(frame);
    });
    const bridge = new THREE.Mesh(track(new THREE.BoxGeometry(0.09, 0.014, 0.012)), goldMat);
    bridge.position.set(0, 0.16, headR * 0.95);
    headPivot.add(bridge);
  }

  if (isSwagHero) {
    // Wild spiky neon hair + funky tinted visor shades!
    for (let i = -2; i <= 2; i++) {
      const spike = new THREE.Mesh(track(new THREE.ConeGeometry(0.085, 0.24, 6)), hairMat);
      spike.position.set(i * 0.095, 0.44, 0.04 - Math.abs(i) * 0.02);
      spike.rotation.z = -i * 0.22;
      spike.rotation.x = 0.22;
      headPivot.add(spike);
    }
    const shadeBar = new THREE.Mesh(
      track(new THREE.BoxGeometry(0.39, 0.115, 0.04)),
      track(
        new THREE.MeshStandardMaterial({
          color: 0xec4899,
          emissive: 0xbe185d,
          emissiveIntensity: 0.45,
          metalness: 0.65,
          roughness: 0.18,
          transparent: true,
          opacity: 0.88,
        })
      )
    );
    shadeBar.position.set(0, 0.15, headR * 0.95);
    headPivot.add(shadeBar);
    const goldTop = new THREE.Mesh(track(new THREE.BoxGeometry(0.41, 0.018, 0.048)), goldMat);
    goldTop.position.set(0, 0.205, headR * 0.955);
    headPivot.add(goldTop);
  }

  // Human Hair / Bun / Aunty Bindi & Jhumkas
  if (!isRobot && !isFox && !isGanesha && !isSanta && !isInspector && !isSwagHero) {
    const hairCap = new THREE.Mesh(
      track(new THREE.SphereGeometry(headR * 1.04, 22, 14, 0, Math.PI * 2, 0, Math.PI * 0.56)),
      hairMat
    );
    hairCap.position.set(0, 0.15, -0.02);
    headPivot.add(hairCap);
  }
  if (isKid) {
    const tuft = new THREE.Mesh(track(new THREE.ConeGeometry(0.08, 0.16, 8)), hairMat);
    tuft.position.set(0.04, 0.44, 0.12);
    tuft.rotation.x = 0.45;
    headPivot.add(tuft);
  }
  if (isAunty) {
    const bun = new THREE.Mesh(track(new THREE.SphereGeometry(0.14, 14, 12)), hairMat);
    bun.position.set(0, 0.28, -0.28);
    headPivot.add(bun);
    const bindi = new THREE.Mesh(
      track(new THREE.CircleGeometry(0.02, 12)),
      track(new THREE.MeshBasicMaterial({ color: 0xdc2626 }))
    );
    bindi.position.set(0, 0.23, headR * 0.98);
    headPivot.add(bindi);
    [-1, 1].forEach((side) => {
      const jhumka = new THREE.Mesh(track(new THREE.ConeGeometry(0.04, 0.09, 10)), goldMat);
      jhumka.position.set(side * 0.3, 0.02, 0.04);
      headPivot.add(jhumka);
    });
  }

  // Studio Stool & Props & VFX
  const stoolGroup = createStudioStool(root, disposables, config.accentColor, 0.34);
  const propRig = createCharacterProps({
    headPivot,
    bodyPivot,
    rightHandPivot: rightArm.handPivot,
    leftHandPivot: leftArm.handPivot,
    isAnimal: isFox,
    eyeY: 0.15,
    eyeZ: headR * 0.94,
    crownY: 0.44,
    headScale: 0.96,
    handScale: 0.92,
  });
  const reactionVfx = createUniversalReactionVfx(headPivot, disposables, {
    eyeOffsetX: 0.08,
    eyeY: 0.15,
    faceZ: headR * 0.94,
    orbitRadius: headR * 1.45,
    veinPos: [0.14, 0.28, headR * 0.9],
  });
  applyUniversalCustomization(
    config,
    {
      root,
      headPivot,
      bodyPivot,
      torsoGroup,
      leftHandPivot: leftArm.handPivot,
      rightHandPivot: rightArm.handPivot,
      eyeY: 0.15,
      eyeZ: headR * 0.94,
      crownY: isSanta ? 0.58 : 0.44,
      headScale: 0.96,
      isAnimal: isFox,
      outfitMats: [outfitMat],
      accentMats: [accentMat],
      bottomMats: [bottomMat],
      shoeMats: [footwearMat],
      skinMats: [skinMat],
      hairMats: [hairMat],
      eyeMats: [irisMat],
    },
    track
  );
  const actionSmoother = createActionSmoother();
  const speechTracker = createSpeechMotionTracker(config.id.length);
  const mixer = new THREE.AnimationMixer(root);

  let nextBlinkAt = 2.4;
  let blinkProg = 0;

  function update(state: TalkingAnimationState, dt: number) {
    const safeDt = Math.min(0.05, Math.max(0.001, dt || 0.016));
    const t = state.timeSec;
    const v = state.visemes ?? ZERO_VISEMES;
    const rx: ReactionType = state.reaction ?? config.defaultReaction ?? 'funny';
    const act: ActionType = state.action ?? 'stand';
    const rs = REACTION_STYLES[rx];

    const hideStool = Boolean(state.hideStool) || hasCustomSeatFurniture(state.backgroundId);
    const pose = updateActionPose(actionSmoother, act, t, state.energy, safeDt, {
      hideStool,
      customPoseOverride: state.customPoseOverride,
    });

    const speech = updateNaturalSpeechMotion(speechTracker, {
      timeSec: t,
      dt: safeDt,
      isSpeaking: state.isSpeaking,
      energy: state.energy,
      onsetStrength: state.onsetStrength,
      action: act,
      reaction: rx,
      intensity: state.talkingMotionIntensity ?? 'auto',
      personality: isDivine ? 'divine' : isFox ? 'animal' : isKid || isRobot ? 'lively' : 'calm',
      hasRightProp: Boolean(state.prop && state.prop !== 'none'),
      hasCustomMotion: Boolean(state.customPoseOverride),
      isAnimal: isFox,
      variationIndex: state.actingCue?.variationIndex,
      isNeutral: state.actingCue?.isNeutral,
      isNamaste: state.actingCue?.isNamaste,
      isQuestion: state.actingCue?.isQuestion,
      isSentenceEnd: state.actingCue?.isSentenceEnd,
      isStressed: state.actingCue?.isStressed,
    });

    bodyPivot.position.set(0, pose.bodyY + speech.bodyBounceY, pose.bodyZ);
    bodyPivot.rotation.set(
      pose.bodyRotX + speech.bodyLeanX,
      pose.bodyRotY + speech.bodyTwistY + (state.lookAtYaw ?? 0),
      pose.bodyRotZ + speech.bodySwayZ
    );

    if (pose.stoolScale > 0.02 && !hideStool) {
      stoolGroup.visible = true;
      stoolGroup.scale.setScalar(pose.stoolScale);
    } else {
      stoolGroup.visible = false;
    }

    // Legs & feet
    leftLeg.hipPivot.rotation.x = pose.leftHipX + speech.leftHipAddX;
    rightLeg.hipPivot.rotation.x = pose.rightHipX + speech.rightHipAddX;
    leftLeg.kneePivot.rotation.x = pose.leftKneeX + speech.leftKneeAddX;
    rightLeg.kneePivot.rotation.x = pose.rightKneeX + speech.rightKneeAddX;
    leftLeg.footPivot.rotation.x = speech.leftFootAddX;
    rightLeg.footPivot.rotation.x = speech.rightFootAddX;

    // Arms & elbows
    const blend = pose.armOverrideBlend;
    leftArm.shoulder.rotation.set(
      pose.leftArmAddX + speech.leftShoulderAddX * (1 - blend * 0.7),
      speech.leftShoulderAddY,
      -0.12 + pose.leftArmAddZ + speech.leftShoulderAddZ
    );
    rightArm.shoulder.rotation.set(
      pose.rightArmAddX + speech.rightShoulderAddX * (1 - blend * 0.7),
      speech.rightShoulderAddY,
      0.12 + pose.rightArmAddZ + speech.rightShoulderAddZ
    );
    leftArm.elbow.rotation.x = -0.18 + pose.leftElbowAddX + speech.leftElbowAddX;
    rightArm.elbow.rotation.x = -0.18 + pose.rightElbowAddX + speech.rightElbowAddX;

    // Head
    headPivot.rotation.set(
      rs.headTiltX + pose.headAddX + speech.headPitch,
      pose.headAddY + speech.headYaw,
      rs.headTiltZ + pose.headAddZ + speech.headRoll
    );

    // Eyes blink (deterministic 2-6s rhythm synced across preview & export)
    const eyeClose = Math.max(speech.blinkAmount, speech.eyeDroop * 0.55);
    const blinkScale = Math.max(0.12, 1 - eyeClose * 0.92);
    void nextBlinkAt;
    void blinkProg;
    leftEye.scale.y = Math.max(0.12, rs.eyeScaleY * blinkScale);
    rightEye.scale.y = Math.max(0.12, rs.eyeScaleY * blinkScale);

    // Eyebrows & cheeks
    leftBrow.position.y = 0.23 + rs.browYOffset + speech.browLift;
    rightBrow.position.y = 0.23 + rs.browYOffset + speech.browLift;
    leftBrow.rotation.z = rs.browTilt + speech.browAsym;
    rightBrow.rotation.z = -rs.browTilt - speech.browAsym;
    cheekMat.opacity = rs.cheekOpacity;

    // Lip-sync jaw opening from visemes + energy!
    const mouthOpen =
      Math.min(
        1,
        v.AA * 1.0 + v.OH * 0.85 + v.EE * 0.55 + v.IH * 0.45 + v.OU * 0.6 + state.energy * 0.35 + rs.jawBias
      );
    const mouthWide = 1 + v.EE * 0.38 - v.OU * 0.35;
    jawPivot.scale.set(Math.max(0.7, mouthWide), Math.max(0.28, 0.32 + mouthOpen * 1.15), 1);

    // Signature animations
    if (haloGroup) haloGroup.rotation.z = t * 0.22;
    if (leftEarPivot && rightEarPivot) {
      const flap = Math.sin(t * 2.1) * 0.14;
      leftEarPivot.rotation.y = -0.15 + flap;
      rightEarPivot.rotation.y = 0.15 - flap;
    }
    if (trunkPivot) {
      trunkPivot.rotation.z = Math.sin(t * 1.45) * 0.1;
      trunkPivot.rotation.x = Math.sin(t * 1.1) * 0.08 + state.energy * 0.06;
    }
    if (tailPivot) {
      tailPivot.rotation.y = Math.sin(t * 3.8) * 0.32;
    }
    if (santaHatTipPivot) {
      santaHatTipPivot.rotation.z = Math.sin(t * 2.8) * 0.12 - state.energy * 0.18;
      santaHatTipPivot.rotation.x = Math.cos(t * 2.2) * 0.08;
    }

    propRig.update(state.prop ?? 'none', t, state.energy);
    reactionVfx.update(rx, t, state.energy, rx === 'shocked' ? 1 : 0);
    if (!isSoftwareGl) mixer.update(safeDt);
  }

  function dispose() {
    propRig.dispose();
    disposables.forEach((d) => {
      try {
        d.dispose();
      } catch {
        // Ignore already disposed
      }
    });
  }

  return { root, mixer, headMorphMesh, update, dispose };
}
