import * as THREE from 'three';
import type { ReactionType } from '../types/talk3d';

export interface ReactionVfxHandle {
  group: THREE.Group;
  update: (
    reaction: ReactionType,
    t: number,
    smoothedEnergy: number,
    shockRecoil: number
  ) => void;
}

export interface ReactionVfxOptions {
  /** Horizontal offset of eyes for tear spawn (default 0.21) */
  eyeOffsetX?: number;
  /** Vertical offset of eyes for tear spawn (default 0.01) */
  eyeY?: number;
  /** Forward Z depth of face for tear & sweat spawn (default 0.56) */
  faceZ?: number;
  /** Radius around head for orbiting hearts/stars/steam (default 0.72) */
  orbitRadius?: number;
  /** Forehead position for anger vein (default [0.24, 0.34, 0.52]) */
  veinPos?: [number, number, number];
}

/**
 * Shared universal 3D Reaction VFX system for ALL TALK3D characters (animals & humans).
 * Pre-allocates lightweight geometries & toggles visibility dynamically with zero per-frame allocations.
 */
export function createUniversalReactionVfx(
  parent: THREE.Object3D,
  disposables: Array<{ dispose: () => void }>,
  opts: ReactionVfxOptions = {}
): ReactionVfxHandle {
  const eyeOffsetX = opts.eyeOffsetX ?? 0.21;
  const eyeY = opts.eyeY ?? 0.01;
  const faceZ = opts.faceZ ?? 0.56;
  const orbitRadius = opts.orbitRadius ?? 0.74;
  const veinPos = opts.veinPos ?? [0.24, 0.34, 0.52];

  const group = new THREE.Group();
  group.name = 'UniversalReactionVfx';
  parent.add(group);

  // 1. Shimmering 3D Tear Drops (sad & crying)
  const tearGroup = new THREE.Group();
  const tearGeo = new THREE.SphereGeometry(0.036, 10, 10);
  const tearMat = new THREE.MeshPhysicalMaterial({
    color: 0x38bdf8,
    roughness: 0.06,
    metalness: 0.05,
    clearcoat: 1.0,
    transparent: true,
    opacity: 0.88,
  });
  disposables.push(tearGeo, tearMat);

  const tearDrops: THREE.Mesh[] = [];
  for (let i = 0; i < 6; i++) {
    const tear = new THREE.Mesh(tearGeo, tearMat);
    tear.userData = {
      side: i % 2 === 0 ? -1 : 1,
      phase: Math.floor(i / 2) * 2.1 + (i % 2) * 0.9,
      cryingOnly: i >= 4,
    };
    tearGroup.add(tear);
    tearDrops.push(tear);
  }
  tearGroup.visible = false;
  group.add(tearGroup);

  // 2. Angry Steam Puffs + Forehead Anger Vein
  const angryGroup = new THREE.Group();
  const steamGeo = new THREE.SphereGeometry(0.078, 10, 10);
  const steamPuffs: THREE.Mesh[] = [];
  for (let i = 0; i < 6; i++) {
    const mat = new THREE.MeshStandardMaterial({
      color: 0xf1f5f9,
      roughness: 0.95,
      transparent: true,
      opacity: 0.75,
    });
    disposables.push(mat);
    const puff = new THREE.Mesh(steamGeo, mat);
    puff.userData = {
      side: i % 2 === 0 ? -1 : 1,
      phase: (i / 6) * Math.PI * 2,
    };
    angryGroup.add(puff);
    steamPuffs.push(puff);
  }
  disposables.push(steamGeo);

  const angerVein = new THREE.Group();
  const veinMat = new THREE.MeshStandardMaterial({
    color: 0xdc2626,
    roughness: 0.4,
    emissive: 0x7f1d1d,
    emissiveIntensity: 0.35,
  });
  const veinGeo = new THREE.TorusGeometry(0.042, 0.011, 8, 12, Math.PI * 0.72);
  disposables.push(veinMat, veinGeo);
  for (let i = 0; i < 4; i++) {
    const arc = new THREE.Mesh(veinGeo, veinMat);
    const angle = (i * Math.PI) / 2 + Math.PI / 4;
    arc.position.set(Math.cos(angle) * 0.042, Math.sin(angle) * 0.042, 0);
    arc.rotation.z = angle + Math.PI * 0.65;
    angerVein.add(arc);
  }
  angerVein.position.set(veinPos[0], veinPos[1], veinPos[2]);
  angryGroup.add(angerVein);
  angryGroup.visible = false;
  group.add(angryGroup);

  // 3. Orbiting 3D Sculpted Hearts (love)
  const loveGroup = new THREE.Group();
  const heartShape = new THREE.Shape();
  heartShape.moveTo(0, 0.04);
  heartShape.bezierCurveTo(0, 0.08, -0.075, 0.09, -0.075, 0.02);
  heartShape.bezierCurveTo(-0.075, -0.03, 0, -0.075, 0, -0.1);
  heartShape.bezierCurveTo(0, -0.075, 0.075, -0.03, 0.075, 0.02);
  heartShape.bezierCurveTo(0.075, 0.09, 0, 0.08, 0, 0.04);
  const heartGeo = new THREE.ExtrudeGeometry(heartShape, {
    depth: 0.028,
    bevelEnabled: true,
    bevelThickness: 0.01,
    bevelSize: 0.01,
    bevelSegments: 2,
  });
  heartGeo.center();
  const heartMat = new THREE.MeshPhysicalMaterial({
    color: 0xf43f5e,
    emissive: 0x9f1239,
    emissiveIntensity: 0.35,
    roughness: 0.2,
    clearcoat: 0.85,
  });
  disposables.push(heartGeo, heartMat);

  const floatingHearts: THREE.Mesh[] = [];
  for (let i = 0; i < 5; i++) {
    const heart = new THREE.Mesh(heartGeo, heartMat);
    heart.userData = {
      angleOffset: (i / 5) * Math.PI * 2,
      radius: orbitRadius * (0.95 + (i % 2) * 0.16),
      speed: 0.85 + (i % 3) * 0.25,
    };
    loveGroup.add(heart);
    floatingHearts.push(heart);
  }
  loveGroup.visible = false;
  group.add(loveGroup);

  // 4. Crackling 3D Electric Shock Bolts (shocked)
  const shockGroup = new THREE.Group();
  const boltGeo = new THREE.OctahedronGeometry(0.068, 0);
  boltGeo.scale(0.55, 1.8, 0.45);
  const boltMat = new THREE.MeshStandardMaterial({
    color: 0xfde047,
    emissive: 0xf59e0b,
    emissiveIntensity: 0.65,
    roughness: 0.22,
  });
  disposables.push(boltGeo, boltMat);

  const shockBolts: THREE.Mesh[] = [];
  for (let i = 0; i < 4; i++) {
    const bolt = new THREE.Mesh(boltGeo, boltMat);
    shockGroup.add(bolt);
    shockBolts.push(bolt);
  }
  shockGroup.visible = false;
  group.add(shockGroup);

  // 5. Scared Comic Sweat Drops (scared)
  const scaredGroup = new THREE.Group();
  const sweatGeo = new THREE.ConeGeometry(0.044, 0.13, 10);
  const sweatMat = new THREE.MeshPhysicalMaterial({
    color: 0x7dd3fc,
    emissive: 0x0284c7,
    emissiveIntensity: 0.18,
    roughness: 0.08,
    clearcoat: 1.0,
    transparent: true,
    opacity: 0.9,
  });
  disposables.push(sweatGeo, sweatMat);

  const sweatDrop = new THREE.Mesh(sweatGeo, sweatMat);
  const sweatBottom = new THREE.Mesh(tearGeo, sweatMat);
  sweatBottom.position.y = -0.055;
  sweatBottom.scale.setScalar(1.22);
  const sweatAssembly = new THREE.Group();
  sweatAssembly.add(sweatDrop, sweatBottom);
  scaredGroup.add(sweatAssembly);
  scaredGroup.visible = false;
  group.add(scaredGroup);

  // 6. Laughing / Party / Funny Sparkling Stars & Confetti
  const partyGroup = new THREE.Group();
  const starGeo = new THREE.OctahedronGeometry(0.06, 0);
  const partyColors = [0xfacc15, 0xf97316, 0xec4899, 0x38bdf8, 0x4ade80, 0xa855f7];
  const partyStars: THREE.Mesh[] = [];
  disposables.push(starGeo);

  for (let i = 0; i < 6; i++) {
    const mat = new THREE.MeshStandardMaterial({
      color: partyColors[i % partyColors.length],
      emissive: partyColors[i % partyColors.length],
      emissiveIntensity: 0.35,
      roughness: 0.25,
      metalness: 0.2,
    });
    disposables.push(mat);
    const star = new THREE.Mesh(starGeo, mat);
    star.userData = {
      angleOffset: (i / 6) * Math.PI * 2,
      radius: orbitRadius * (0.9 + (i % 2) * 0.22),
      speed: 1.35 + (i % 3) * 0.35,
    };
    partyGroup.add(star);
    partyStars.push(star);
  }
  partyGroup.visible = false;
  group.add(partyGroup);

  // 7. Sleepy Floating Dream Bubbles (sleepy)
  const sleepyGroup = new THREE.Group();
  const bubbleGeo = new THREE.SphereGeometry(0.065, 12, 12);
  const sleepBubbles: THREE.Mesh[] = [];
  disposables.push(bubbleGeo);
  for (let i = 0; i < 4; i++) {
    const mat = new THREE.MeshPhysicalMaterial({
      color: 0xc7d2fe,
      emissive: 0x6366f1,
      emissiveIntensity: 0.2,
      roughness: 0.1,
      clearcoat: 1.0,
      transparent: true,
      opacity: 0.78,
    });
    disposables.push(mat);
    const b = new THREE.Mesh(bubbleGeo, mat);
    b.userData = { phase: i * 1.55 };
    sleepyGroup.add(b);
    sleepBubbles.push(b);
  }
  sleepyGroup.visible = false;
  group.add(sleepyGroup);

  const boltPositions: Array<[number, number, number, number]> = [
    [-orbitRadius * 0.98, 0.44, 0.06, 0.55],
    [orbitRadius * 0.98, 0.44, 0.06, -0.55],
    [-orbitRadius * 0.78, 0.72, 0.0, 0.32],
    [orbitRadius * 0.78, 0.72, 0.0, -0.32],
  ];

  function update(
    reaction: ReactionType,
    t: number,
    smoothedEnergy: number,
    shockRecoil: number
  ) {
    const showTears = reaction === 'sad' || reaction === 'crying';
    const showAngry = reaction === 'angry';
    const showLove = reaction === 'love';
    const showShock = reaction === 'shocked';
    const showScared = reaction === 'scared';
    const showParty = reaction === 'laughing' || reaction === 'party';
    const showSleepy = reaction === 'sleepy';

    tearGroup.visible = showTears;
    angryGroup.visible = showAngry;
    loveGroup.visible = showLove;
    shockGroup.visible = showShock;
    scaredGroup.visible = showScared;
    partyGroup.visible = showParty;
    sleepyGroup.visible = showSleepy;

    if (showTears) {
      const isCrying = reaction === 'crying';
      const speed = isCrying ? 1.55 + smoothedEnergy * 0.8 : 0.75 + smoothedEnergy * 0.45;
      tearDrops.forEach((tear) => {
        if (!isCrying && tear.userData.cryingOnly) {
          tear.visible = false;
          return;
        }
        tear.visible = true;
        const side = tear.userData.side as number;
        const phase = tear.userData.phase as number;
        const progress = ((t * speed + phase) % (Math.PI * 2)) / (Math.PI * 2);
        const dropY = eyeY - progress * (isCrying ? 0.56 : 0.46);
        const outX = side * (eyeOffsetX + progress * (isCrying ? 0.14 : 0.08));
        const frontZ = faceZ + 0.02 - Math.pow(progress - 0.35, 2) * 0.14;
        tear.position.set(outX, dropY, frontZ);
        const s = Math.sin(progress * Math.PI) * (isCrying ? 1.25 : 0.92);
        tear.scale.set(0.65 * s, 1.35 * s, 0.65 * s);
      });
    }

    if (showAngry) {
      steamPuffs.forEach((puff) => {
        const side = puff.userData.side as number;
        const phase = puff.userData.phase as number;
        const speed = 1.25 + smoothedEnergy * 1.45;
        const progress = ((t * speed + phase) % (Math.PI * 2)) / (Math.PI * 2);
        puff.position.set(
          side * (orbitRadius * 0.82 + progress * 0.3),
          0.12 + progress * 0.64,
          -0.02 + Math.sin(progress * 6) * 0.04
        );
        const s = (0.42 + progress * 1.08) * (0.55 + smoothedEnergy * 0.65);
        puff.scale.setScalar(s);
        const mat = puff.material as THREE.MeshStandardMaterial;
        mat.opacity = Math.sin(progress * Math.PI) * (0.38 + smoothedEnergy * 0.52);
      });
      const throb = 0.78 + smoothedEnergy * 0.55 + Math.sin(t * 14) * 0.12;
      angerVein.scale.setScalar(throb);
    }

    if (showLove) {
      floatingHearts.forEach((heart) => {
        const angle = (heart.userData.angleOffset as number) + t * (heart.userData.speed as number);
        const r = heart.userData.radius as number;
        const bob = ((t * 0.35 + (heart.userData.angleOffset as number)) % 1.0) * 0.85;
        heart.position.set(Math.cos(angle) * r, -0.05 + bob, Math.sin(angle) * 0.34 - 0.08);
        heart.rotation.y = Math.sin(t * 2 + angle) * 0.45;
        const pulse =
          (0.68 + Math.sin(t * 4 + angle) * 0.15 + smoothedEnergy * 0.22) *
          Math.sin((bob / 0.85) * Math.PI);
        heart.scale.setScalar(Math.max(0.01, pulse));
      });
    }

    if (showShock) {
      shockBolts.forEach((bolt, i) => {
        const [bx, by, bz, rz] = boltPositions[i];
        const pop = 0.58 + shockRecoil * 0.78 + Math.abs(Math.sin(t * 6.5 + i * 1.4)) * 0.3;
        bolt.position.set(bx * (0.95 + shockRecoil * 0.14), by + shockRecoil * 0.1, bz);
        bolt.rotation.z = rz + Math.sin(t * 14 + i) * 0.08;
        bolt.scale.setScalar(pop);
      });
    }

    if (showScared) {
      const progress = (t * 0.85) % 1.0;
      sweatAssembly.position.set(
        eyeOffsetX + 0.16,
        eyeY + 0.28 - progress * 0.34,
        faceZ - 0.03
      );
      const s = Math.sin(progress * Math.PI);
      sweatAssembly.scale.set(0.85 * s, 1.1 * s, 0.85 * s);
    }

    if (showParty) {
      const isLaugh = reaction === 'laughing';
      partyStars.forEach((star, i) => {
        const angle =
          (star.userData.angleOffset as number) +
          t * (star.userData.speed as number) * (isLaugh ? 1.2 : 1.5);
        const r = star.userData.radius as number;
        const bob = ((t * 0.48 + i * 0.18) % 1.0) * 0.92;
        star.position.set(Math.cos(angle) * r, -0.05 + bob, Math.sin(angle) * 0.35);
        star.rotation.set(t * 3.5 + i, t * 2.8, t * 2.2);
        const s =
          (0.62 + smoothedEnergy * 0.42 + Math.sin(t * 6 + i) * 0.16) *
          Math.sin((bob / 0.92) * Math.PI);
        star.scale.setScalar(Math.max(0.01, s));
      });
    }

    if (showSleepy) {
      sleepBubbles.forEach((b) => {
        const phase = b.userData.phase as number;
        const progress = ((t * 0.35 + phase) % (Math.PI * 2)) / (Math.PI * 2);
        b.position.set(
          0.32 + Math.sin(progress * 5 + phase) * 0.12 + progress * 0.26,
          0.32 + progress * 0.65,
          0.16
        );
        const s = (0.35 + progress * 0.95) * Math.sin(progress * Math.PI);
        b.scale.setScalar(Math.max(0.01, s));
        const mat = b.material as THREE.MeshPhysicalMaterial;
        mat.opacity = Math.sin(progress * Math.PI) * 0.72;
      });
    }
  }

  return { group, update };
}
