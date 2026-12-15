import * as THREE from 'three';
import type { PropType } from '../types/talk3d';

export interface CharacterPropRig {
  update: (prop: PropType, timeSec: number, energy: number) => void;
  dispose: () => void;
}

export interface PropMountConfig {
  headPivot: THREE.Group;
  bodyPivot: THREE.Group;
  isAnimal: boolean;
  eyeY?: number;
  eyeZ?: number;
  crownY?: number;
  headScale?: number;
}

/**
 * Builds rich, multi-part 3D PBR accessories (Thug Life Sunglasses, Royal Gold Crown,
 * Swag Baseball Cap, Broadcast News Reporter Mic, and Steaming Indian Chai Cup) that
 * mount cleanly onto ALL 20 human & animal rigs with live animation and full disposal.
 */
export function createCharacterProps(config: PropMountConfig): CharacterPropRig {
  const {
    headPivot,
    bodyPivot,
    isAnimal,
    eyeY = isAnimal ? 0.14 : 0.12,
    eyeZ = isAnimal ? 0.45 : 0.56,
    crownY = isAnimal ? 0.49 : 0.62,
    headScale = isAnimal ? 0.96 : 1.04,
  } = config;

  const disposables: Array<{ dispose: () => void }> = [];
  const track = <T extends { dispose: () => void }>(item: T): T => {
    disposables.push(item);
    return item;
  };

  // Shared high-craft PBR materials
  const jetFrameMat = track(
    new THREE.MeshStandardMaterial({ color: 0x0b0f19, roughness: 0.22, metalness: 0.35 })
  );
  const darkLensMat = track(
    new THREE.MeshPhysicalMaterial({
      color: 0x090d16,
      roughness: 0.08,
      metalness: 0.65,
      clearcoat: 1.0,
      clearcoatRoughness: 0.06,
    })
  );
  const goldMat = track(
    new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.2, metalness: 0.88 })
  );
  const rubyMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xef4444,
      emissive: 0x7f1d1d,
      emissiveIntensity: 0.35,
      roughness: 0.15,
      metalness: 0.2,
    })
  );
  const emeraldMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x10b981,
      emissive: 0x064e3b,
      emissiveIntensity: 0.35,
      roughness: 0.15,
      metalness: 0.2,
    })
  );
  const capFabricMat = track(
    new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.72, metalness: 0.04 })
  );
  const capBrimMat = track(
    new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.55, metalness: 0.08 })
  );
  const whiteMat = track(
    new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.32, metalness: 0.05 })
  );
  const foamRedMat = track(
    new THREE.MeshStandardMaterial({ color: 0xe11d48, roughness: 0.88, metalness: 0.02 })
  );
  const chromeMat = track(
    new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.2, metalness: 0.9 })
  );
  const chaiLiquidMat = track(
    new THREE.MeshStandardMaterial({ color: 0xb45309, roughness: 0.18, metalness: 0.05 })
  );
  const steamMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.95,
      transparent: true,
      opacity: 0.55,
      depthWrite: false,
    })
  );

  // ================= 1. THUG LIFE SUNGLASSES =================
  const shadesGroup = new THREE.Group();
  shadesGroup.name = 'Prop_Sunglasses';
  shadesGroup.position.set(0, eyeY, eyeZ);
  shadesGroup.scale.setScalar(headScale);
  shadesGroup.visible = false;

  const lensGeo = track(new THREE.BoxGeometry(0.22, 0.135, 0.032));
  const rimGeo = track(new THREE.BoxGeometry(0.245, 0.16, 0.024));
  const glintGeo = track(new THREE.BoxGeometry(0.05, 0.024, 0.008));
  const templeGeo = track(new THREE.BoxGeometry(0.028, 0.038, 0.42));

  [-1, 1].forEach((side) => {
    const rim = new THREE.Mesh(rimGeo, jetFrameMat);
    rim.position.set(side * 0.16, 0, 0);
    shadesGroup.add(rim);

    const lens = new THREE.Mesh(lensGeo, darkLensMat);
    lens.position.set(side * 0.16, 0, 0.012);
    shadesGroup.add(lens);

    // Classic diagonal pixel-swag white specular glint on lenses
    const glint1 = new THREE.Mesh(glintGeo, whiteMat);
    glint1.position.set(side * 0.16 - 0.045, 0.028, 0.03);
    glint1.rotation.z = 0.65;
    shadesGroup.add(glint1);

    const glint2 = new THREE.Mesh(glintGeo, whiteMat);
    glint2.scale.set(0.6, 0.8, 1);
    glint2.position.set(side * 0.16 + 0.01, -0.012, 0.03);
    glint2.rotation.z = 0.65;
    shadesGroup.add(glint2);

    const temple = new THREE.Mesh(templeGeo, jetFrameMat);
    temple.position.set(side * 0.285, 0.02, -0.2);
    shadesGroup.add(temple);
  });

  const bridge = new THREE.Mesh(track(new THREE.BoxGeometry(0.11, 0.032, 0.03)), goldMat);
  bridge.position.set(0, 0.032, 0.008);
  shadesGroup.add(bridge);
  headPivot.add(shadesGroup);

  // ================= 2. ROYAL GOLD CROWN =================
  const crownGroup = new THREE.Group();
  crownGroup.name = 'Prop_Crown';
  crownGroup.position.set(0, crownY, -0.02);
  crownGroup.scale.setScalar(headScale);
  crownGroup.visible = false;

  const crownBase = new THREE.Mesh(
    track(new THREE.CylinderGeometry(0.28, 0.24, 0.13, 20, 1, true)),
    goldMat
  );
  crownGroup.add(crownBase);

  const crownRing = new THREE.Mesh(track(new THREE.TorusGeometry(0.25, 0.03, 10, 24)), goldMat);
  crownRing.rotation.x = Math.PI / 2;
  crownRing.position.y = -0.06;
  crownGroup.add(crownRing);

  const velvetCap = new THREE.Mesh(track(new THREE.SphereGeometry(0.21, 16, 12)), rubyMat);
  velvetCap.scale.set(1, 0.65, 1);
  velvetCap.position.y = 0.01;
  crownGroup.add(velvetCap);

  const spikeGeo = track(new THREE.ConeGeometry(0.065, 0.17, 6));
  const orbGeo = track(new THREE.SphereGeometry(0.028, 10, 8));
  const gemGeo = track(new THREE.OctahedronGeometry(0.034, 0));
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const spike = new THREE.Mesh(spikeGeo, goldMat);
    spike.position.set(Math.sin(a) * 0.25, 0.12, Math.cos(a) * 0.25);
    spike.rotation.z = -Math.sin(a) * 0.2;
    spike.rotation.x = Math.cos(a) * 0.2;
    crownGroup.add(spike);

    const orb = new THREE.Mesh(orbGeo, goldMat);
    orb.position.set(Math.sin(a) * 0.27, 0.21, Math.cos(a) * 0.27);
    crownGroup.add(orb);

    const gem = new THREE.Mesh(gemGeo, i % 2 === 0 ? rubyMat : emeraldMat);
    gem.position.set(Math.sin(a) * 0.27, -0.01, Math.cos(a) * 0.27);
    crownGroup.add(gem);
  }
  headPivot.add(crownGroup);

  // ================= 3. SWAG BASEBALL CAP =================
  const capGroup = new THREE.Group();
  capGroup.name = 'Prop_Cap';
  capGroup.position.set(0, crownY - 0.13, 0.02);
  capGroup.rotation.x = -0.14;
  capGroup.scale.setScalar(headScale);
  capGroup.visible = false;

  const dome = new THREE.Mesh(
    track(new THREE.SphereGeometry(0.42, 22, 14, 0, Math.PI * 2, 0, Math.PI * 0.56)),
    capFabricMat
  );
  dome.scale.set(1.02, 0.88, 1.06);
  capGroup.add(dome);

  const topButton = new THREE.Mesh(track(new THREE.SphereGeometry(0.042, 10, 8)), capBrimMat);
  topButton.position.set(0, 0.37, 0);
  capGroup.add(topButton);

  const visor = new THREE.Mesh(
    track(new THREE.CylinderGeometry(0.36, 0.4, 0.032, 20, 1, false, -Math.PI * 0.42, Math.PI * 0.84)),
    capBrimMat
  );
  visor.position.set(0, 0.04, 0.26);
  visor.rotation.x = 0.08;
  capGroup.add(visor);

  const frontBadge = new THREE.Mesh(track(new THREE.CylinderGeometry(0.08, 0.08, 0.02, 16)), goldMat);
  frontBadge.rotation.x = Math.PI / 2;
  frontBadge.position.set(0, 0.19, 0.42);
  capGroup.add(frontBadge);
  headPivot.add(capGroup);

  // ================= 4. BROADCAST NEWS REPORTER MIC =================
  const micGroup = new THREE.Group();
  micGroup.name = 'Prop_NewsMic';
  micGroup.position.set(0.36, isAnimal ? 0.66 : 0.86, 0.54);
  micGroup.rotation.set(0.28, -0.35, 0.34);
  micGroup.visible = false;

  const handle = new THREE.Mesh(track(new THREE.CylinderGeometry(0.032, 0.026, 0.46, 14)), jetFrameMat);
  handle.position.y = -0.22;
  micGroup.add(handle);

  const micRing = new THREE.Mesh(track(new THREE.CylinderGeometry(0.038, 0.038, 0.03, 14)), chromeMat);
  micRing.position.y = 0.02;
  micGroup.add(micRing);

  // Classic triangular/square TV Reporter "LIVE" cube flag
  const flagCube = new THREE.Mesh(track(new THREE.BoxGeometry(0.145, 0.115, 0.145)), whiteMat);
  flagCube.position.y = -0.09;
  micGroup.add(flagCube);

  const flagBand = new THREE.Mesh(track(new THREE.BoxGeometry(0.15, 0.038, 0.15)), rubyMat);
  flagBand.position.y = -0.09;
  micGroup.add(flagBand);

  const foamHead = new THREE.Mesh(track(new THREE.SphereGeometry(0.082, 16, 14)), foamRedMat);
  foamHead.scale.set(0.95, 1.24, 0.95);
  foamHead.position.y = 0.11;
  micGroup.add(foamHead);
  bodyPivot.add(micGroup);

  // ================= 5. STEAMING INDIAN CHAI CUP =================
  const chaiGroup = new THREE.Group();
  chaiGroup.name = 'Prop_ChaiCup';
  chaiGroup.position.set(0.44, isAnimal ? 0.46 : 0.64, 0.48);
  chaiGroup.visible = false;

  const saucer = new THREE.Mesh(track(new THREE.CylinderGeometry(0.16, 0.1, 0.025, 20)), whiteMat);
  saucer.position.y = -0.09;
  chaiGroup.add(saucer);

  const cupOuter = new THREE.Mesh(track(new THREE.CylinderGeometry(0.105, 0.078, 0.17, 20)), whiteMat);
  chaiGroup.add(cupOuter);

  const cupGoldBand = new THREE.Mesh(track(new THREE.TorusGeometry(0.103, 0.008, 8, 22)), goldMat);
  cupGoldBand.rotation.x = Math.PI / 2;
  cupGoldBand.position.y = 0.075;
  chaiGroup.add(cupGoldBand);

  const cupHandle = new THREE.Mesh(track(new THREE.TorusGeometry(0.055, 0.015, 10, 16, Math.PI)), whiteMat);
  cupHandle.rotation.z = -Math.PI / 2;
  cupHandle.position.set(0.095, 0.0, 0);
  chaiGroup.add(cupHandle);

  const chaiLiquid = new THREE.Mesh(track(new THREE.CylinderGeometry(0.092, 0.092, 0.015, 18)), chaiLiquidMat);
  chaiLiquid.position.y = 0.068;
  chaiGroup.add(chaiLiquid);

  // 3 Rising animated 3D steam puffs above hot chai!
  const steamGeo = track(new THREE.SphereGeometry(0.036, 10, 8));
  const steamPuffs: THREE.Mesh[] = [];
  for (let i = 0; i < 3; i++) {
    const puff = new THREE.Mesh(steamGeo, steamMat);
    puff.userData.phase = (i / 3) * Math.PI * 2;
    chaiGroup.add(puff);
    steamPuffs.push(puff);
  }
  bodyPivot.add(chaiGroup);

  function update(prop: PropType, timeSec: number, energy: number) {
    shadesGroup.visible = prop === 'sunglasses';
    crownGroup.visible = prop === 'crown';
    capGroup.visible = prop === 'cap';
    micGroup.visible = prop === 'news-mic';
    chaiGroup.visible = prop === 'chai-cup';

    if (crownGroup.visible) {
      crownGroup.rotation.y = Math.sin(timeSec * 1.4) * 0.06;
    }

    if (micGroup.visible) {
      // Reporter gently bobs microphone closer on loud words!
      micGroup.position.y = (isAnimal ? 0.66 : 0.86) + Math.sin(timeSec * 3.2) * 0.02 + energy * 0.04;
      micGroup.rotation.z = 0.34 - energy * 0.14;
    }

    if (chaiGroup.visible) {
      chaiGroup.position.y = (isAnimal ? 0.46 : 0.64) + Math.sin(timeSec * 2.1) * 0.025;
      chaiGroup.rotation.z = Math.sin(timeSec * 1.7) * 0.05;
      steamPuffs.forEach((puff, idx) => {
        const phase = (timeSec * 0.75 + idx * 0.33) % 1;
        puff.position.set(
          Math.sin(timeSec * 3 + idx * 2) * 0.035,
          0.11 + phase * 0.28,
          Math.cos(timeSec * 2.4 + idx) * 0.025
        );
        const s = Math.sin(phase * Math.PI) * (0.65 + phase * 0.75);
        puff.scale.setScalar(Math.max(0.01, s));
      });
    }
  }

  function dispose() {
    disposables.forEach((d) => {
      try {
        d.dispose();
      } catch {
        // Ignore already-disposed items
      }
    });
  }

  return { update, dispose };
}
