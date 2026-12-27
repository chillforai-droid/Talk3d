import * as THREE from 'three';
import type { ActionType, CharacterConfig, ReactionType, VisemeWeights } from '../types/talk3d';
import type { TalkingAnimationState, TalkingRigHandle } from './characterRig';
import { hasCustomSeatFurniture } from '../config/appConfig';
import { createActionSmoother, createStudioStool, updateActionPose } from './actionAnimator';
import { createCharacterProps } from './propBuilder';
import { createUniversalReactionVfx } from './reactionVfx';
import { createSpeechMotionTracker, updateNaturalSpeechMotion } from './naturalSpeechMotion';
import { applyUniversalCustomization } from './universalCustomizer';

export type FunnyViralPackArchetype =
  | 'funny-frog'
  | 'funny-goat'
  | 'funny-rooster'
  | 'funny-pig'
  | 'funny-donkey'
  | 'funny-duck'
  | 'funny-camel'
  | 'funny-squirrel'
  | 'funny-gorilla'
  | 'funny-cat';

const FUNNY_VIRAL_SET = new Set<string>([
  'funny-frog',
  'funny-goat',
  'funny-rooster',
  'funny-pig',
  'funny-donkey',
  'funny-duck',
  'funny-camel',
  'funny-squirrel',
  'funny-gorilla',
  'funny-cat',
]);

export function isFunnyViralPackArchetype(archetype: string): archetype is FunnyViralPackArchetype {
  return FUNNY_VIRAL_SET.has(archetype);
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
  funny: { browYOffset: 0.018, browTilt: 0.14, eyeScaleY: 1.05, headTiltX: -0.02, headTiltZ: 0.06, jawBias: 0.14, cheekOpacity: 0.44 },
  sad: { browYOffset: -0.018, browTilt: -0.25, eyeScaleY: 0.8, headTiltX: 0.12, headTiltZ: -0.05, jawBias: 0.02, cheekOpacity: 0.18 },
  laughing: { browYOffset: 0.024, browTilt: 0.06, eyeScaleY: 0.54, headTiltX: -0.08, headTiltZ: 0.05, jawBias: 0.56, cheekOpacity: 0.6 },
  crying: { browYOffset: -0.022, browTilt: -0.32, eyeScaleY: 0.6, headTiltX: 0.16, headTiltZ: -0.04, jawBias: 0.34, cheekOpacity: 0.25 },
  angry: { browYOffset: -0.026, browTilt: 0.36, eyeScaleY: 0.88, headTiltX: 0.08, headTiltZ: 0, jawBias: 0.18, cheekOpacity: 0.5 },
  love: { browYOffset: 0.012, browTilt: -0.08, eyeScaleY: 0.94, headTiltX: -0.02, headTiltZ: 0.07, jawBias: 0.08, cheekOpacity: 0.64 },
  shocked: { browYOffset: 0.042, browTilt: 0, eyeScaleY: 1.24, headTiltX: -0.06, headTiltZ: 0, jawBias: 0.45, cheekOpacity: 0.32 },
  scared: { browYOffset: 0.028, browTilt: -0.28, eyeScaleY: 1.18, headTiltX: 0.04, headTiltZ: 0.03, jawBias: 0.28, cheekOpacity: 0.12 },
  party: { browYOffset: 0.022, browTilt: 0.08, eyeScaleY: 1.0, headTiltX: -0.04, headTiltZ: 0.08, jawBias: 0.24, cheekOpacity: 0.56 },
  sleepy: { browYOffset: -0.014, browTilt: -0.08, eyeScaleY: 0.32, headTiltX: 0.12, headTiltZ: 0.07, jawBias: 0.06, cheekOpacity: 0.2 },
};

function makeProcTex(
  kind: 'floral-blue' | 'camo' | 'denim' | 'tabby' | 'keffiyeh' | 'saddle' | 'medal' | 'fish-badge',
  track: <T extends { dispose: () => void }>(r: T) => T,
  symbol = '$'
): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d');
  if (!ctx) return null;

  if (kind === 'floral-blue') {
    ctx.fillStyle = '#2563EB';
    ctx.fillRect(0, 0, 256, 256);
    const drawFlower = (fx: number, fy: number, r: number) => {
      ctx.fillStyle = '#EFF6FF';
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * Math.PI * 2;
        ctx.beginPath();
        ctx.ellipse(fx + Math.cos(a) * r, fy + Math.sin(a) * r, r * 0.68, r * 0.44, a, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = '#FACC15';
      ctx.beginPath();
      ctx.arc(fx, fy, r * 0.42, 0, Math.PI * 2);
      ctx.fill();
    };
    const pts: Array<[number, number, number]> = [
      [48, 48, 16], [176, 52, 18], [116, 126, 20], [42, 198, 17], [198, 184, 16],
      [230, 108, 13], [16, 124, 13], [122, 234, 14],
    ];
    for (const [px, py, pr] of pts) drawFlower(px, py, pr);
  } else if (kind === 'camo') {
    ctx.fillStyle = '#4D6B2A';
    ctx.fillRect(0, 0, 256, 256);
    const patches = [
      { c: '#2F411B', x: 38, y: 50, rx: 52, ry: 28, rot: 0.4 },
      { c: '#869747', x: 158, y: 64, rx: 58, ry: 30, rot: -0.3 },
      { c: '#6B4F2A', x: 96, y: 146, rx: 64, ry: 28, rot: 0.2 },
      { c: '#2F411B', x: 210, y: 185, rx: 54, ry: 34, rot: -0.5 },
      { c: '#869747', x: 46, y: 212, rx: 46, ry: 26, rot: 0.6 },
      { c: '#6B4F2A', x: 196, y: 26, rx: 40, ry: 22, rot: -0.2 },
    ];
    for (const p of patches) {
      ctx.fillStyle = p.c;
      ctx.beginPath();
      ctx.ellipse(p.x, p.y, p.rx, p.ry, p.rot, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (kind === 'denim') {
    ctx.fillStyle = '#2563A6';
    ctx.fillRect(0, 0, 256, 256);
    ctx.strokeStyle = 'rgba(191,219,254,0.28)';
    ctx.lineWidth = 2;
    for (let i = -256; i < 512; i += 8) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i + 256, 256);
      ctx.stroke();
    }
    ctx.strokeStyle = '#FACC15';
    ctx.lineWidth = 3;
    ctx.setLineDash([8, 6]);
    ctx.strokeRect(12, 12, 232, 232);
  } else if (kind === 'tabby') {
    ctx.fillStyle = '#F59E0B';
    ctx.fillRect(0, 0, 256, 256);
    ctx.fillStyle = '#B45309';
    for (let y = 18; y < 256; y += 38) {
      ctx.beginPath();
      ctx.ellipse(128, y, 120, 10, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = '#FDE68A';
    ctx.globalAlpha = 0.25;
    for (let y = 36; y < 256; y += 38) {
      ctx.fillRect(0, y, 256, 8);
    }
    ctx.globalAlpha = 1;
  } else if (kind === 'keffiyeh') {
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, 256, 256);
    ctx.strokeStyle = '#DC2626';
    ctx.lineWidth = 10;
    for (let i = 0; i < 256; i += 32) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i, 256);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, i);
      ctx.lineTo(256, i);
      ctx.stroke();
    }
    ctx.fillStyle = '#991B1B';
    for (let x = 16; x < 256; x += 32) {
      for (let y = 16; y < 256; y += 32) {
        ctx.fillRect(x - 4, y - 4, 8, 8);
      }
    }
  } else if (kind === 'saddle') {
    ctx.fillStyle = '#B91C1C';
    ctx.fillRect(0, 0, 256, 256);
    ctx.strokeStyle = '#FACC15';
    ctx.lineWidth = 14;
    ctx.strokeRect(14, 14, 228, 228);
    ctx.strokeStyle = '#FEF08A';
    ctx.lineWidth = 5;
    ctx.strokeRect(36, 36, 184, 184);
    ctx.fillStyle = '#F59E0B';
    ctx.beginPath();
    ctx.moveTo(128, 62);
    ctx.lineTo(188, 128);
    ctx.lineTo(128, 194);
    ctx.lineTo(68, 128);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#7F1D1D';
    ctx.beginPath();
    ctx.arc(128, 128, 26, 0, Math.PI * 2);
    ctx.fill();
  } else if (kind === 'medal') {
    ctx.fillStyle = '#FACC15';
    ctx.fillRect(0, 0, 256, 256);
    ctx.strokeStyle = '#B45309';
    ctx.lineWidth = 14;
    ctx.beginPath();
    ctx.arc(128, 128, 108, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = '#78350F';
    ctx.font = 'bold 148px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(symbol, 128, 136);
  } else if (kind === 'fish-badge') {
    ctx.fillStyle = '#2563EB';
    ctx.fillRect(0, 0, 256, 256);
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.ellipse(122, 128, 52, 32, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(166, 128);
    ctx.lineTo(206, 98);
    ctx.lineTo(206, 158);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#1D4ED8';
    ctx.beginPath();
    ctx.arc(96, 120, 6, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return track(tex);
}

/**
 * Builds 10 highly-detailed stylized 3D funny animal viral characters:
 * Motu Mendhak, Bakra Bhai, Patla Murga, Chashmewala Suar, Gadha Guru,
 * Batakh Babu, Oont Pahalwan, Gilhari Rani, Pahalwan Gorilla, and Aalsi Billi.
 */
export function buildFunnyViralPackCharacter(
  config: CharacterConfig,
  isSoftwareGl: boolean
): TalkingRigHandle {
  const arch = (config.archetype ?? 'funny-frog') as FunnyViralPackArchetype;
  const isFrog = arch === 'funny-frog';
  const isGoat = arch === 'funny-goat';
  const isRooster = arch === 'funny-rooster';
  const isPig = arch === 'funny-pig';
  const isDonkey = arch === 'funny-donkey';
  const isDuck = arch === 'funny-duck';
  const isCamel = arch === 'funny-camel';
  const isSquirrel = arch === 'funny-squirrel';
  const isGorilla = arch === 'funny-gorilla';
  const isCat = arch === 'funny-cat';

  const root = new THREE.Group();
  root.name = `FunnyViral_${config.id}`;

  const disposables: Array<{ dispose: () => void }> = [];
  const track = <T extends { dispose: () => void }>(item: T): T => {
    disposables.push(item);
    return item;
  };

  // Materials
  const skinMat = track(
    new THREE.MeshPhysicalMaterial({
      color: new THREE.Color(config.skinColor),
      map: isCat ? makeProcTex('tabby', track) ?? undefined : undefined,
      roughness: isFrog ? 0.34 : isPig ? 0.42 : isDuck || isRooster ? 0.56 : 0.68,
      metalness: 0.02,
      clearcoat: isFrog ? 0.32 : isPig ? 0.18 : 0.06,
      sheen: isCat || isSquirrel || isGorilla ? 0.45 : 0.1,
    })
  );

  const outfitTex = isFrog
    ? makeProcTex('floral-blue', track)
    : null;
  const outfitMat = track(
    new THREE.MeshPhysicalMaterial({
      color: outfitTex ? 0xffffff : new THREE.Color(config.outfitColor),
      map: outfitTex ?? undefined,
      roughness: 0.58,
      metalness: 0.04,
      sheen: 0.25,
    })
  );

  const bottomTex = isGorilla
    ? makeProcTex('camo', track)
    : isGoat || isPig || isDonkey || isSquirrel
      ? makeProcTex('denim', track)
      : null;
  const bottomMat = track(
    new THREE.MeshStandardMaterial({
      color: bottomTex ? 0xffffff : new THREE.Color(config.outfitAccent),
      map: bottomTex ?? undefined,
      roughness: 0.72,
      metalness: 0.04,
    })
  );

  const accentMat = track(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color(config.outfitAccent),
      roughness: 0.55,
      metalness: 0.06,
    })
  );
  const hairMat = track(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color(config.hairColor),
      roughness: 0.74,
      metalness: 0.04,
    })
  );
  const goldMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xfacc15,
      roughness: 0.18,
      metalness: 0.9,
      emissive: 0x451a03,
      emissiveIntensity: 0.12,
    })
  );
  const creamMat = track(new THREE.MeshStandardMaterial({ color: 0xfef3c7, roughness: 0.65 }));
  const whiteMat = track(new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.36 }));
  const darkMat = track(new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.28, metalness: 0.24 }));
  const redMat = track(new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.42 }));
  const orangeMat = track(new THREE.MeshStandardMaterial({ color: 0xf97316, roughness: 0.42 }));
  const pinkMat = track(new THREE.MeshStandardMaterial({ color: 0xec4899, roughness: 0.36 }));
  const blueMat = track(new THREE.MeshStandardMaterial({ color: 0x2563eb, roughness: 0.38 }));
  const innerEarMat = track(new THREE.MeshStandardMaterial({ color: 0xfda4af, roughness: 0.64 }));
  const scleraMat = track(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.12 }));
  const irisMat = track(new THREE.MeshStandardMaterial({ color: new THREE.Color(config.eyeColor), roughness: 0.14 }));
  const mouthInsideMat = track(new THREE.MeshStandardMaterial({ color: 0x4c0519, roughness: 0.85 }));
  const tongueMat = track(new THREE.MeshStandardMaterial({ color: 0xf43f5e, roughness: 0.45 }));
  const cheekMat = track(
    new THREE.MeshBasicMaterial({
      color: new THREE.Color(config.cheekColor),
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
    })
  );

  // Distinct sneaker color matching reference image!
  const sneakerHex = isPig ? 0x9333ea : isDonkey ? 0xf59e0b : isSquirrel ? 0xec4899 : isCat ? 0x2563eb : 0xdc2626;
  const shoeMat = track(new THREE.MeshStandardMaterial({ color: sneakerHex, roughness: 0.38, metalness: 0.08 }));

  // Soft contact shadow
  const shadowDisc = new THREE.Mesh(
    track(new THREE.CircleGeometry(isGorilla || isFrog ? 0.52 : 0.44, 28)),
    track(new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.28, depthWrite: false }))
  );
  shadowDisc.rotation.x = -Math.PI / 2;
  shadowDisc.position.y = 0.008;
  root.add(shadowDisc);

  const modelScale = isSquirrel ? 0.92 : isCat ? 0.94 : isGorilla ? 1.06 : isRooster ? 1.04 : 1.0;
  const bodyPivot = new THREE.Group();
  bodyPivot.name = 'BodyPivot';
  bodyPivot.scale.setScalar(modelScale);
  root.add(bodyPivot);

  // Helper: Chunky stylized sneaker with white toe-cap, sole & laces!
  const addSneaker = (parent: THREE.Group, isWebbed = false) => {
    if (isWebbed) {
      const foot = new THREE.Mesh(track(new THREE.BoxGeometry(0.24, 0.055, 0.32)), orangeMat);
      foot.position.set(0, -0.02, 0.08);
      parent.add(foot);
      return;
    }
    const sole = new THREE.Mesh(track(new THREE.BoxGeometry(0.175, 0.036, 0.275)), whiteMat);
    sole.position.set(0, -0.042, 0.04);
    parent.add(sole);
    const upper = new THREE.Mesh(track(new THREE.BoxGeometry(0.158, 0.072, 0.22)), shoeMat);
    upper.position.set(0, 0.006, 0.02);
    parent.add(upper);
    const toeCap = new THREE.Mesh(track(new THREE.SphereGeometry(0.082, 12, 10)), whiteMat);
    toeCap.scale.set(0.96, 0.56, 0.85);
    toeCap.position.set(0, -0.008, 0.11);
    parent.add(toeCap);
    for (const lz of [-0.01, 0.035]) {
      const lace = new THREE.Mesh(track(new THREE.BoxGeometry(0.105, 0.014, 0.02)), whiteMat);
      lace.position.set(0, 0.046, lz);
      parent.add(lace);
    }
  };

  // Helper: Gold chain + medallion symbol
  const addGoldMedal = (parent: THREE.Group, y: number, z: number, r: number, symbol: string) => {
    const chain = new THREE.Mesh(track(new THREE.TorusGeometry(r, 0.02, 10, 26)), goldMat);
    chain.position.set(0, y + 0.11, z * 0.42);
    chain.rotation.x = Math.PI * 0.34;
    parent.add(chain);
    const medalTex = makeProcTex('medal', track, symbol);
    const medal = new THREE.Mesh(
      track(new THREE.CylinderGeometry(0.072, 0.072, 0.022, 18)),
      medalTex
        ? track(new THREE.MeshStandardMaterial({ map: medalTex, roughness: 0.22, metalness: 0.72 }))
        : goldMat
    );
    medal.rotation.x = Math.PI / 2;
    medal.position.set(0, y - 0.02, z + 0.02);
    parent.add(medal);
  };

  // ================= LEGS & FEET =================
  const hipBaseY = isFrog || isDuck || isCat ? 0.52 : isRooster ? 0.66 : 0.6;
  const legLen = isRooster ? 0.34 : isFrog || isDuck || isCat ? 0.24 : 0.28;
  const shinLen = isRooster ? 0.34 : isFrog || isDuck || isCat ? 0.22 : 0.26;
  const legSpacing = isFrog ? 0.2 : isGorilla ? 0.18 : isRooster ? 0.11 : 0.14;

  const makeLeg = (side: -1 | 1) => {
    const hipPivot = new THREE.Group();
    hipPivot.position.set(side * legSpacing, hipBaseY, 0);
    bodyPivot.add(hipPivot);

    const thighRadius = isRooster ? 0.03 : isCamel ? 0.056 : isGorilla ? 0.105 : isFrog ? 0.11 : 0.088;
    const thighMat = isRooster ? orangeMat : isDuck || isFrog || isCat || isCamel ? skinMat : bottomMat;
    const thigh = new THREE.Mesh(
      track(new THREE.CapsuleGeometry(thighRadius, legLen * 0.58, 8, 12)),
      thighMat
    );
    thigh.position.y = -legLen * 0.44;
    hipPivot.add(thigh);

    const kneePivot = new THREE.Group();
    kneePivot.position.set(0, -legLen, 0);
    hipPivot.add(kneePivot);

    const shinRadius = isRooster ? 0.024 : isCamel ? 0.048 : isGorilla ? 0.086 : isFrog ? 0.09 : 0.074;
    const shinMat = isRooster || isDuck ? orangeMat : isGorilla || isSquirrel ? skinMat : isCat ? skinMat : bottomMat;
    const shin = new THREE.Mesh(
      track(new THREE.CapsuleGeometry(shinRadius, shinLen * 0.54, 8, 12)),
      shinMat
    );
    shin.position.y = -shinLen * 0.42;
    kneePivot.add(shin);

    const footPivot = new THREE.Group();
    footPivot.position.set(0, -shinLen, 0.05);
    kneePivot.add(footPivot);
    addSneaker(footPivot, isDuck);

    return { hipPivot, kneePivot, footPivot };
  };

  const leftLeg = makeLeg(-1);
  const rightLeg = makeLeg(1);

  // ================= TORSO / OUTFIT =================
  const torsoGroup = new THREE.Group();
  torsoGroup.position.set(0, isFrog || isCat ? 0.84 : isRooster ? 0.94 : 0.9, 0);
  bodyPivot.add(torsoGroup);

  const bellyR = isFrog
    ? 0.42
    : isGorilla
      ? 0.39
      : isCat || isPig
        ? 0.34
        : isRooster
          ? 0.19
          : isCamel
            ? 0.24
            : isDuck
              ? 0.28
              : isSquirrel
                ? 0.22
                : 0.27;
  const torsoH = isFrog ? 0.26 : isRooster ? 0.34 : isGorilla ? 0.42 : 0.34;

  const torsoMesh = new THREE.Mesh(
    track(new THREE.CapsuleGeometry(bellyR, torsoH, 12, 22)),
    isFrog || isRooster || isCamel || isGorilla ? skinMat : outfitMat
  );
  torsoMesh.scale.set(isGorilla ? 1.16 : isFrog ? 1.08 : 1.0, 1.0, isFrog || isCat || isPig ? 0.95 : 0.84);
  torsoGroup.add(torsoMesh);

  // Character-specific outfits & signature silhouettes!
  if (isFrog) {
    // Huge plump cream frog belly + open blue floral Hawaiian shirt + peace medallion!
    const belly = new THREE.Mesh(track(new THREE.SphereGeometry(0.37, 20, 16)), creamMat);
    belly.scale.set(0.96, 1.05, 0.65);
    belly.position.set(0, -0.04, 0.2);
    torsoGroup.add(belly);
    [-1, 1].forEach((side) => {
      const flap = new THREE.Mesh(track(new THREE.BoxGeometry(0.24, 0.48, 0.32)), outfitMat);
      flap.position.set(side * 0.28, 0.04, 0.06);
      flap.rotation.z = -side * 0.14;
      torsoGroup.add(flap);
    });
    const backShirt = new THREE.Mesh(track(new THREE.BoxGeometry(0.68, 0.5, 0.32)), outfitMat);
    backShirt.position.set(0, 0.05, -0.14);
    torsoGroup.add(backShirt);
    addGoldMedal(torsoGroup, 0.14, 0.42, 0.22, '☮');
  }

  if (isGoat) {
    // Blue headphones resting around neck + yellow hoodie front pocket + denim shorts waist
    const neckPhones = new THREE.Mesh(track(new THREE.TorusGeometry(0.2, 0.025, 8, 22)), blueMat);
    neckPhones.rotation.x = Math.PI * 0.45;
    neckPhones.position.set(0, 0.26, 0.03);
    torsoGroup.add(neckPhones);
    [-1, 1].forEach((side) => {
      const cup = new THREE.Mesh(track(new THREE.CylinderGeometry(0.068, 0.068, 0.05, 14)), blueMat);
      cup.rotation.z = Math.PI / 2;
      cup.position.set(side * 0.2, 0.22, 0.12);
      torsoGroup.add(cup);
    });
    const pocket = new THREE.Mesh(track(new THREE.BoxGeometry(0.28, 0.14, 0.05)), outfitMat);
    pocket.position.set(0, -0.1, 0.22);
    torsoGroup.add(pocket);
    const pantsWaist = new THREE.Mesh(track(new THREE.CylinderGeometry(0.27, 0.28, 0.18, 18)), bottomMat);
    pantsWaist.position.set(0, -0.26, 0);
    torsoGroup.add(pantsWaist);
  }

  if (isRooster) {
    // Skinny feathered rooster with gold 'R' chain + tail feathers!
    addGoldMedal(torsoGroup, 0.14, 0.2, 0.15, 'R');
    for (let i = -1; i <= 1; i++) {
      const tailF = new THREE.Mesh(track(new THREE.ConeGeometry(0.055, 0.34, 8)), whiteMat);
      tailF.position.set(i * 0.06, -0.06, -0.24);
      tailF.rotation.x = -1.1;
      tailF.rotation.z = i * 0.25;
      torsoGroup.add(tailF);
    }
  }

  if (isPig) {
    // Purple varsity bomber jacket over white tee + gold '$' chain + denim waist!
    const tee = new THREE.Mesh(track(new THREE.BoxGeometry(0.22, 0.44, 0.1)), whiteMat);
    tee.position.set(0, 0.01, 0.25);
    torsoGroup.add(tee);
    const hem = new THREE.Mesh(track(new THREE.TorusGeometry(0.32, 0.036, 8, 22)), whiteMat);
    hem.rotation.x = Math.PI / 2;
    hem.position.set(0, -0.2, 0);
    torsoGroup.add(hem);
    addGoldMedal(torsoGroup, 0.12, 0.31, 0.2, '$');
  }

  if (isDonkey) {
    // Blue denim overalls bib + yellow brass buttons over bright green hoodie!
    const bib = new THREE.Mesh(track(new THREE.BoxGeometry(0.36, 0.34, 0.08)), bottomMat);
    bib.position.set(0, -0.04, 0.2);
    torsoGroup.add(bib);
    const lowerOveralls = new THREE.Mesh(track(new THREE.CylinderGeometry(0.28, 0.29, 0.22, 18)), bottomMat);
    lowerOveralls.position.set(0, -0.24, 0);
    torsoGroup.add(lowerOveralls);
    [-1, 1].forEach((side) => {
      const strap = new THREE.Mesh(track(new THREE.BoxGeometry(0.065, 0.32, 0.05)), bottomMat);
      strap.position.set(side * 0.13, 0.16, 0.18);
      torsoGroup.add(strap);
      const btn = new THREE.Mesh(track(new THREE.SphereGeometry(0.025, 10, 8)), goldMat);
      btn.position.set(side * 0.13, 0.1, 0.245);
      torsoGroup.add(btn);
    });
  }

  if (isDuck) {
    // Red hoodie with white drawstrings + gold 'D' chain + fluffy duck tail!
    [-1, 1].forEach((side) => {
      const cord = new THREE.Mesh(track(new THREE.CylinderGeometry(0.01, 0.01, 0.22, 6)), whiteMat);
      cord.position.set(side * 0.07, 0.12, 0.24);
      torsoGroup.add(cord);
    });
    const tailPuff = new THREE.Mesh(track(new THREE.ConeGeometry(0.11, 0.24, 10)), whiteMat);
    tailPuff.position.set(0, -0.14, -0.28);
    tailPuff.rotation.x = -1.2;
    torsoGroup.add(tailPuff);
    addGoldMedal(torsoGroup, 0.14, 0.26, 0.18, 'D');
  }

  if (isCamel) {
    // Iconic hump + red embroidered saddle rug with golden tassels + gold 'C' chain!
    const hump = new THREE.Mesh(track(new THREE.SphereGeometry(0.24, 16, 14)), skinMat);
    hump.scale.set(0.9, 1.15, 1.25);
    hump.position.set(0, 0.14, -0.24);
    torsoGroup.add(hump);
    const saddleTex = makeProcTex('saddle', track);
    const rug = new THREE.Mesh(
      track(new THREE.BoxGeometry(0.56, 0.28, 0.42)),
      saddleTex ? track(new THREE.MeshStandardMaterial({ map: saddleTex, roughness: 0.72 })) : redMat
    );
    rug.position.set(0, 0.16, -0.24);
    torsoGroup.add(rug);
    addGoldMedal(torsoGroup, 0.16, 0.24, 0.18, 'C');
  }

  if (isSquirrel) {
    // Cropped pink hoodie + blue denim shorts + GIANT fluffy curling squirrel tail!
    const shorts = new THREE.Mesh(track(new THREE.CylinderGeometry(0.23, 0.24, 0.22, 18)), bottomMat);
    shorts.position.set(0, -0.22, 0);
    torsoGroup.add(shorts);
    const tummy = new THREE.Mesh(track(new THREE.SphereGeometry(0.16, 12, 10)), creamMat);
    tummy.scale.set(0.95, 1.1, 0.55);
    tummy.position.set(0, -0.06, 0.16);
    torsoGroup.add(tummy);
  }

  if (isGorilla) {
    // Crisp white ribbed tank top + chunky gold 'G' chain + camo shorts waist!
    const tank = new THREE.Mesh(track(new THREE.CylinderGeometry(0.35, 0.31, 0.56, 22)), whiteMat);
    tank.scale.set(1.08, 1.0, 0.88);
    tank.position.set(0, 0.02, 0.02);
    torsoGroup.add(tank);
    const shorts = new THREE.Mesh(track(new THREE.CylinderGeometry(0.33, 0.35, 0.22, 18)), bottomMat);
    shorts.position.set(0, -0.28, 0);
    torsoGroup.add(shorts);
    addGoldMedal(torsoGroup, 0.18, 0.34, 0.24, 'G');
  }

  if (isCat) {
    // Fluffy orange tabby belly in cozy yellow hoodie + cute blue fish mug in left hand later!
    const cuff = new THREE.Mesh(track(new THREE.TorusGeometry(0.3, 0.036, 8, 22)), accentMat);
    cuff.rotation.x = Math.PI / 2;
    cuff.position.set(0, -0.2, 0);
    torsoGroup.add(cuff);
  }

  // Animated bushy tail for Squirrel & Cat!
  let tailPivot: THREE.Group | null = null;
  if (isSquirrel) {
    tailPivot = new THREE.Group();
    tailPivot.position.set(0, -0.14, -0.2);
    const t1 = new THREE.Mesh(track(new THREE.CapsuleGeometry(0.15, 0.42, 10, 14)), skinMat);
    t1.position.set(-0.08, 0.16, -0.18);
    t1.rotation.set(-0.35, 0, 0.16);
    tailPivot.add(t1);
    const t2 = new THREE.Mesh(track(new THREE.SphereGeometry(0.24, 16, 14)), skinMat);
    t2.scale.set(0.86, 1.25, 0.92);
    t2.position.set(-0.14, 0.46, -0.26);
    tailPivot.add(t2);
    const tTip = new THREE.Mesh(track(new THREE.SphereGeometry(0.15, 14, 12)), creamMat);
    tTip.position.set(-0.12, 0.66, -0.18);
    tailPivot.add(tTip);
    torsoGroup.add(tailPivot);
  } else if (isCat) {
    tailPivot = new THREE.Group();
    tailPivot.position.set(0, -0.18, -0.24);
    const tBody = new THREE.Mesh(track(new THREE.CapsuleGeometry(0.068, 0.44, 8, 12)), skinMat);
    tBody.rotation.x = -1.05;
    tBody.position.set(0.1, 0.08, -0.22);
    tailPivot.add(tBody);
    torsoGroup.add(tailPivot);
  }

  // ================= ARMS & HANDS =================
  const makeArm = (side: -1 | 1) => {
    const shoulder = new THREE.Group();
    shoulder.position.set(side * (bellyR + (isGorilla ? 0.1 : 0.05)), 0.14, 0);
    torsoGroup.add(shoulder);

    const upperR = isGorilla ? 0.135 : isRooster ? 0.048 : 0.072;
    const upperMat = isPig ? whiteMat : isFrog || isRooster || isCamel || isGorilla ? skinMat : outfitMat;
    const upper = new THREE.Mesh(track(new THREE.CapsuleGeometry(upperR, 0.18, 8, 12)), upperMat);
    upper.position.y = -0.12;
    shoulder.add(upper);

    const elbow = new THREE.Group();
    elbow.position.set(0, -0.23, 0);
    shoulder.add(elbow);

    const foreR = isGorilla ? 0.118 : isRooster ? 0.042 : 0.062;
    const foreMat = isPig ? whiteMat : isFrog || isRooster || isCamel || isGorilla ? skinMat : outfitMat;
    const forearm = new THREE.Mesh(track(new THREE.CapsuleGeometry(foreR, 0.16, 8, 12)), foreMat);
    forearm.position.y = -0.1;
    elbow.add(forearm);

    const handPivot = new THREE.Group();
    handPivot.position.set(0, -0.21, 0.02);
    elbow.add(handPivot);

    const hand = new THREE.Mesh(
      track(new THREE.SphereGeometry(isGorilla ? 0.1 : isRooster ? 0.06 : 0.07, 12, 10)),
      isRooster ? whiteMat : skinMat
    );
    handPivot.add(hand);

    return { shoulder, elbow, handPivot };
  };

  const leftArm = makeArm(-1);
  const rightArm = makeArm(1);

  // Aalsi Billi holds her signature blue coffee mug with white fish badge!
  if (isCat) {
    const fishTex = makeProcTex('fish-badge', track);
    const mug = new THREE.Mesh(
      track(new THREE.CylinderGeometry(0.065, 0.058, 0.12, 16)),
      fishTex ? track(new THREE.MeshStandardMaterial({ map: fishTex, roughness: 0.25 })) : blueMat
    );
    mug.position.set(0, 0.02, 0.08);
    leftArm.handPivot.add(mug);
    const handle = new THREE.Mesh(track(new THREE.TorusGeometry(0.04, 0.011, 8, 14)), blueMat);
    handle.position.set(-0.068, 0.02, 0.08);
    leftArm.handPivot.add(handle);
  }

  // ================= HEAD, EARS, HORNS, BEAKS, SNOUTS & SHADES =================
  const headPivot = new THREE.Group();
  headPivot.name = 'HeadPivot';
  headPivot.position.set(0, isFrog ? 0.36 : isCamel ? 0.62 : isRooster ? 0.44 : 0.4, isCamel ? 0.12 : 0);
  torsoGroup.add(headPivot);

  // Camel long curving neck!
  if (isCamel) {
    const neck = new THREE.Mesh(track(new THREE.CapsuleGeometry(0.105, 0.44, 10, 14)), skinMat);
    neck.position.set(0, 0.34, 0.08);
    neck.rotation.x = 0.22;
    torsoGroup.add(neck);
  }

  const headR = isFrog ? 0.36 : isPig ? 0.33 : isGorilla ? 0.32 : isRooster ? 0.23 : 0.3;
  const headMesh = new THREE.Mesh(track(new THREE.SphereGeometry(headR, 26, 22)), skinMat);
  headMesh.position.y = 0.12;
  headMesh.scale.set(isFrog ? 1.18 : 1.04, isFrog ? 0.88 : 1.04, isCamel || isDonkey ? 1.12 : 0.98);
  headPivot.add(headMesh);
  const headMorphMesh = headMesh;

  // Eyes (extra expressive! Frog eyes perch on top of head, Squirrel big emerald eyes, Cat sleepy lids!)
  const makeEye = (side: -1 | 1) => {
    const grp = new THREE.Group();
    const ex = isFrog ? side * 0.18 : side * 0.115;
    const ey = isFrog ? 0.34 : isCat ? 0.14 : 0.16;
    const ez = isFrog ? 0.2 : headR * 0.86;
    grp.position.set(ex, ey, ez);
    headPivot.add(grp);

    const er = isFrog ? 0.105 : isSquirrel ? 0.072 : 0.056;
    if (isFrog) {
      const socket = new THREE.Mesh(track(new THREE.SphereGeometry(er * 1.25, 16, 14)), skinMat);
      socket.position.set(0, 0, -0.04);
      grp.add(socket);
    }
    const sclera = new THREE.Mesh(track(new THREE.SphereGeometry(er, 16, 14)), scleraMat);
    grp.add(sclera);
    const iris = new THREE.Mesh(track(new THREE.SphereGeometry(er * 0.56, 12, 10)), irisMat);
    iris.position.z = er * 0.65;
    grp.add(iris);
    const glint = new THREE.Mesh(track(new THREE.SphereGeometry(er * 0.22, 8, 8)), whiteMat);
    glint.position.set(er * 0.22, er * 0.24, er * 0.98);
    grp.add(glint);

    // Cute sleepy droopy eyelids on Aalsi Billi!
    if (isCat) {
      const lid = new THREE.Mesh(
        track(new THREE.SphereGeometry(er * 1.08, 12, 10, 0, Math.PI * 2, 0, Math.PI * 0.55)),
        skinMat
      );
      lid.rotation.x = 0.22;
      grp.add(lid);
    }
    return grp;
  };
  const leftEye = makeEye(-1);
  const rightEye = makeEye(1);

  // Eyebrows
  const browGeo = track(new THREE.BoxGeometry(0.11, 0.024, 0.026));
  const leftBrow = new THREE.Mesh(browGeo, hairMat);
  const rightBrow = new THREE.Mesh(browGeo, hairMat);
  leftBrow.position.set(isFrog ? -0.18 : -0.115, isFrog ? 0.46 : 0.24, isFrog ? 0.22 : headR * 0.9);
  rightBrow.position.set(isFrog ? 0.18 : 0.115, isFrog ? 0.46 : 0.24, isFrog ? 0.22 : headR * 0.9);
  headPivot.add(leftBrow, rightBrow);

  // Cheeks
  const cheekGeo = track(new THREE.CircleGeometry(0.056, 16));
  const leftCheek = new THREE.Mesh(cheekGeo, cheekMat);
  const rightCheek = new THREE.Mesh(cheekGeo, cheekMat);
  leftCheek.position.set(-0.18, 0.07, headR * 0.85);
  rightCheek.position.set(0.18, 0.07, headR * 0.85);
  headPivot.add(leftCheek, rightCheek);

  // Lip-sync Jaw & Mouth!
  const jawPivot = new THREE.Group();
  jawPivot.position.set(0, isFrog ? 0.04 : 0.01, isRooster || isDuck ? headR * 1.02 : headR * 0.85);
  headPivot.add(jawPivot);

  const mouthBg = new THREE.Mesh(
    isDuck
      ? track(new THREE.BoxGeometry(0.24, 0.075, 0.18))
      : isRooster
        ? track(new THREE.ConeGeometry(0.085, 0.18, 10))
        : track(new THREE.CapsuleGeometry(isFrog ? 0.068 : 0.046, isFrog ? 0.22 : 0.1, 8, 12)),
    isDuck || isRooster ? orangeMat : mouthInsideMat
  );
  if (isRooster) mouthBg.rotation.x = Math.PI / 2;
  else if (!isDuck) mouthBg.rotation.z = Math.PI / 2;
  jawPivot.add(mouthBg);

  if (!isDuck && !isRooster) {
    const tongue = new THREE.Mesh(track(new THREE.SphereGeometry(0.048, 10, 8)), tongueMat);
    tongue.scale.set(1.25, 0.55, 0.72);
    tongue.position.set(0, -0.024, 0.02);
    jawPivot.add(tongue);
  }
  // Big goofy buck teeth for Donkey & Camel!
  if (isDonkey || isCamel) {
    const teeth = new THREE.Mesh(track(new THREE.BoxGeometry(0.125, 0.044, 0.028)), whiteMat);
    teeth.position.set(0, 0.048, headR * 0.94);
    headPivot.add(teeth);
  }

  // Character-specific headgear, horns, ears, snouts, sunglasses!
  if (isGoat) {
    [-1, 1].forEach((side) => {
      const horn = new THREE.Mesh(track(new THREE.TorusGeometry(0.14, 0.036, 10, 18, Math.PI * 1.15)), hairMat);
      horn.position.set(side * 0.18, 0.34, -0.04);
      horn.rotation.set(0.2, side * 0.4, side * 0.6);
      headPivot.add(horn);
      const ear = new THREE.Mesh(track(new THREE.CapsuleGeometry(0.06, 0.18, 8, 10)), skinMat);
      ear.rotation.z = side * 1.15;
      ear.position.set(side * 0.34, 0.16, 0);
      headPivot.add(ear);
    });
    // Backward red cap!
    const cap = new THREE.Mesh(track(new THREE.SphereGeometry(headR * 0.95, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.5)), redMat);
    cap.position.set(0, 0.22, -0.01);
    headPivot.add(cap);
    const brim = new THREE.Mesh(track(new THREE.BoxGeometry(0.28, 0.025, 0.18)), redMat);
    brim.position.set(0, 0.22, -0.28);
    headPivot.add(brim);
  }

  if (isRooster) {
    // Big bright red wavy comb & wattle + cool black shades!
    for (let i = -1; i <= 1; i++) {
      const puff = new THREE.Mesh(track(new THREE.SphereGeometry(0.09, 12, 10)), redMat);
      puff.position.set(0, 0.36 + (i === 0 ? 0.05 : 0), i * 0.08);
      headPivot.add(puff);
    }
    const wattle = new THREE.Mesh(track(new THREE.SphereGeometry(0.055, 10, 8)), redMat);
    wattle.position.set(0, -0.08, 0.22);
    headPivot.add(wattle);
    const shades = new THREE.Mesh(track(new THREE.BoxGeometry(0.32, 0.095, 0.04)), darkMat);
    shades.position.set(0, 0.16, headR * 0.98);
    headPivot.add(shades);
  }

  if (isPig) {
    // Cute big round snout + floppy ears + cool dark sunglasses!
    const snout = new THREE.Mesh(track(new THREE.CylinderGeometry(0.115, 0.125, 0.11, 18)), innerEarMat);
    snout.rotation.x = Math.PI / 2;
    snout.position.set(0, 0.08, headR * 0.98);
    headPivot.add(snout);
    [-1, 1].forEach((side) => {
      const nostril = new THREE.Mesh(track(new THREE.SphereGeometry(0.022, 8, 8)), mouthInsideMat);
      nostril.position.set(side * 0.042, 0.08, headR + 0.05);
      headPivot.add(nostril);
      const ear = new THREE.Mesh(track(new THREE.ConeGeometry(0.11, 0.2, 4)), skinMat);
      ear.position.set(side * 0.26, 0.32, 0.02);
      ear.rotation.z = -side * 0.95;
      headPivot.add(ear);
    });
    const shades = new THREE.Mesh(track(new THREE.BoxGeometry(0.42, 0.125, 0.045)), darkMat);
    shades.position.set(0, 0.19, headR * 0.95);
    headPivot.add(shades);
  }

  if (isDonkey) {
    // Iconic HUGE upright pink-lined donkey ears + dark mane tuft!
    [-1, 1].forEach((side) => {
      const ear = new THREE.Mesh(track(new THREE.CapsuleGeometry(0.072, 0.36, 8, 12)), skinMat);
      ear.position.set(side * 0.17, 0.5, -0.02);
      ear.rotation.z = -side * 0.24;
      headPivot.add(ear);
      const inner = new THREE.Mesh(track(new THREE.CapsuleGeometry(0.036, 0.26, 6, 10)), innerEarMat);
      inner.position.set(side * 0.17, 0.5, 0.03);
      inner.rotation.z = -side * 0.24;
      headPivot.add(inner);
    });
    const mane = new THREE.Mesh(track(new THREE.ConeGeometry(0.09, 0.2, 6)), hairMat);
    mane.position.set(0, 0.42, 0.06);
    headPivot.add(mane);
  }

  if (isDuck) {
    // Backward blue cap!
    const cap = new THREE.Mesh(track(new THREE.SphereGeometry(headR * 0.98, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.52)), blueMat);
    cap.position.set(0, 0.22, -0.02);
    headPivot.add(cap);
    const brim = new THREE.Mesh(track(new THREE.BoxGeometry(0.3, 0.025, 0.2)), blueMat);
    brim.position.set(0, 0.22, -0.3);
    headPivot.add(brim);
  }

  if (isCamel) {
    // Iconic red-white keffiyeh headscarf/turban!
    const kefTex = makeProcTex('keffiyeh', track);
    const kefMat = kefTex
      ? track(new THREE.MeshStandardMaterial({ map: kefTex, roughness: 0.72 }))
      : redMat;
    const drape = new THREE.Mesh(track(new THREE.SphereGeometry(headR * 1.06, 18, 14, 0, Math.PI * 2, 0, Math.PI * 0.58)), kefMat);
    drape.position.set(0, 0.2, -0.04);
    headPivot.add(drape);
    const band = new THREE.Mesh(track(new THREE.TorusGeometry(headR * 0.94, 0.028, 8, 22)), darkMat);
    band.rotation.x = Math.PI / 2;
    band.position.set(0, 0.34, -0.03);
    headPivot.add(band);
  }

  if (isSquirrel) {
    // Cute rounded squirrel ears + pink heart sunglasses perched on forehead!
    [-1, 1].forEach((side) => {
      const ear = new THREE.Mesh(track(new THREE.ConeGeometry(0.095, 0.2, 6)), skinMat);
      ear.position.set(side * 0.21, 0.38, -0.02);
      ear.rotation.z = -side * 0.22;
      headPivot.add(ear);
      const heartLens = new THREE.Mesh(track(new THREE.TorusGeometry(0.068, 0.018, 8, 18)), pinkMat);
      heartLens.position.set(side * 0.11, 0.36, 0.22);
      headPivot.add(heartLens);
    });
  }

  if (isGorilla) {
    // Backward red cap + proud brow ridge + broad cream gorilla muzzle!
    const muzzle = new THREE.Mesh(track(new THREE.SphereGeometry(0.19, 14, 12)), creamMat);
    muzzle.scale.set(1.15, 0.78, 0.78);
    muzzle.position.set(0, 0.04, 0.22);
    headPivot.add(muzzle);
    const cap = new THREE.Mesh(track(new THREE.SphereGeometry(headR * 0.98, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.5)), redMat);
    cap.position.set(0, 0.22, -0.01);
    headPivot.add(cap);
    const brim = new THREE.Mesh(track(new THREE.BoxGeometry(0.32, 0.026, 0.2)), redMat);
    brim.position.set(0, 0.22, -0.32);
    headPivot.add(brim);
  }

  if (isCat) {
    // Cute orange triangular ears with pink insides + whiskers!
    [-1, 1].forEach((side) => {
      const ear = new THREE.Mesh(track(new THREE.ConeGeometry(0.11, 0.22, 4)), skinMat);
      ear.position.set(side * 0.21, 0.36, -0.02);
      ear.rotation.z = -side * 0.28;
      headPivot.add(ear);
      const inner = new THREE.Mesh(track(new THREE.ConeGeometry(0.062, 0.14, 4)), innerEarMat);
      inner.position.set(side * 0.21, 0.35, 0.03);
      inner.rotation.z = -side * 0.28;
      headPivot.add(inner);
      for (const wy of [0.06, 0.02]) {
        const whisker = new THREE.Mesh(track(new THREE.CylinderGeometry(0.005, 0.005, 0.2, 6)), whiteMat);
        whisker.rotation.z = Math.PI / 2 + side * (wy === 0.06 ? 0.14 : -0.1);
        whisker.position.set(side * 0.24, wy, headR * 0.85);
        headPivot.add(whisker);
      }
    });
  }

  // Stool, Props, Reaction VFX & Universal Customizer
  const stoolGroup = createStudioStool(root, disposables, config.accentColor, 0.34);
  const propRig = createCharacterProps({
    headPivot,
    bodyPivot,
    rightHandPivot: rightArm.handPivot,
    leftHandPivot: leftArm.handPivot,
    isAnimal: true,
    eyeY: 0.16,
    eyeZ: headR * 0.94,
    crownY: isDonkey ? 0.64 : isFrog ? 0.46 : 0.44,
    headScale: 0.95,
    handScale: 0.9,
  });
  const reactionVfx = createUniversalReactionVfx(headPivot, disposables, {
    eyeOffsetX: 0.08,
    eyeY: 0.16,
    faceZ: headR * 0.94,
    orbitRadius: headR * 1.48,
    veinPos: [0.14, 0.3, headR * 0.9],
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
      eyeY: 0.16,
      eyeZ: headR * 0.94,
      crownY: isDonkey ? 0.64 : isFrog ? 0.46 : 0.44,
      headScale: 0.95,
      isAnimal: true,
      outfitMats: [outfitMat],
      accentMats: [accentMat],
      bottomMats: [bottomMat],
      shoeMats: [shoeMat],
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
      personality: isCat ? 'calm' : 'lively',
      hasRightProp: Boolean(state.prop && state.prop !== 'none'),
      hasCustomMotion: Boolean(state.customPoseOverride),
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

    leftLeg.hipPivot.rotation.x = pose.leftHipX + speech.leftHipAddX;
    rightLeg.hipPivot.rotation.x = pose.rightHipX + speech.rightHipAddX;
    leftLeg.kneePivot.rotation.x = pose.leftKneeX + speech.leftKneeAddX;
    rightLeg.kneePivot.rotation.x = pose.rightKneeX + speech.rightKneeAddX;
    leftLeg.footPivot.rotation.x = speech.leftFootAddX;
    rightLeg.footPivot.rotation.x = speech.rightFootAddX;

    const blend = pose.armOverrideBlend;
    leftArm.shoulder.rotation.set(
      pose.leftArmAddX + speech.leftShoulderAddX * (1 - blend * 0.7),
      speech.leftShoulderAddY,
      -0.14 + pose.leftArmAddZ + speech.leftShoulderAddZ
    );
    rightArm.shoulder.rotation.set(
      pose.rightArmAddX + speech.rightShoulderAddX * (1 - blend * 0.7),
      speech.rightShoulderAddY,
      0.14 + pose.rightArmAddZ + speech.rightShoulderAddZ
    );
    leftArm.elbow.rotation.x = -0.18 + pose.leftElbowAddX + speech.leftElbowAddX;
    rightArm.elbow.rotation.x = -0.18 + pose.rightElbowAddX + speech.rightElbowAddX;

    headPivot.rotation.set(
      rs.headTiltX + pose.headAddX + speech.headPitch,
      pose.headAddY + speech.headYaw,
      rs.headTiltZ + pose.headAddZ + speech.headRoll
    );

    const eyeClose = Math.max(speech.blinkAmount, speech.eyeDroop * 0.55);
    const blinkScale = Math.max(0.12, 1 - eyeClose * 0.92);
    void nextBlinkAt;
    void blinkProg;
    leftEye.scale.y = Math.max(0.12, rs.eyeScaleY * blinkScale);
    rightEye.scale.y = Math.max(0.12, rs.eyeScaleY * blinkScale);

    leftBrow.position.y = (isFrog ? 0.46 : 0.24) + rs.browYOffset + speech.browLift;
    rightBrow.position.y = (isFrog ? 0.46 : 0.24) + rs.browYOffset + speech.browLift;
    leftBrow.rotation.z = rs.browTilt + speech.browAsym;
    rightBrow.rotation.z = -rs.browTilt - speech.browAsym;
    cheekMat.opacity = rs.cheekOpacity;

    const mouthOpen = Math.min(
      1,
      v.AA * 1.0 + v.OH * 0.85 + v.EE * 0.55 + v.IH * 0.45 + v.OU * 0.6 + state.energy * 0.35 + rs.jawBias
    );
    const mouthWide = 1 + v.EE * 0.36 - v.OU * 0.32;
    jawPivot.scale.set(Math.max(0.7, mouthWide), Math.max(0.3, 0.34 + mouthOpen * 1.15), 1);

    if (tailPivot) {
      tailPivot.rotation.y = Math.sin(t * (isSquirrel ? 4.2 : 2.1)) * (isSquirrel ? 0.28 : 0.22);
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
        // Ignore disposed resources
      }
    });
  }

  return { root, mixer, headMorphMesh, update, dispose };
}
