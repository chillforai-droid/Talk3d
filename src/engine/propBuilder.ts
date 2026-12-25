import * as THREE from 'three';
import type { PropType } from '../types/talk3d';

export interface CharacterPropRig {
  update: (prop: PropType, timeSec: number, energy: number) => void;
  dispose: () => void;
}

export interface PropMountConfig {
  headPivot: THREE.Group;
  bodyPivot: THREE.Group;
  rightHandPivot?: THREE.Object3D | null;
  leftHandPivot?: THREE.Object3D | null;
  isAnimal: boolean;
  eyeY?: number;
  eyeZ?: number;
  crownY?: number;
  headScale?: number;
  handScale?: number;
}

/**
 * Builds rich, multi-part 3D PBR wearables & hand-held tools anchored directly
 * inside the character's right hand palm (`rightHandPivot`) when available,
 * with automatic fallback to `bodyPivot` for quadruped/animal rigs.
 */
export function createCharacterProps(config: PropMountConfig): CharacterPropRig {
  const {
    headPivot,
    bodyPivot,
    rightHandPivot,
    isAnimal,
    eyeY = isAnimal ? 0.14 : 0.12,
    eyeZ = isAnimal ? 0.45 : 0.56,
    crownY = isAnimal ? 0.49 : 0.62,
    headScale = isAnimal ? 0.96 : 1.04,
    handScale = 1.0,
  } = config;

  const disposables: Array<{ dispose: () => void }> = [];
  const track = <T extends { dispose: () => void }>(item: T): T => {
    disposables.push(item);
    return item;
  };

  // Shared PBR Materials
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
    new THREE.MeshStandardMaterial({ color: 0xb0bec5, roughness: 0.22, metalness: 0.88 })
  );
  const darkIronMat = track(
    new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.38, metalness: 0.72 })
  );
  const woodMat = track(
    new THREE.MeshStandardMaterial({ color: 0x854d0e, roughness: 0.72, metalness: 0.04 })
  );
  const darkWoodMat = track(
    new THREE.MeshStandardMaterial({ color: 0x451a03, roughness: 0.62, metalness: 0.06 })
  );
  const strawMat = track(
    new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.88, metalness: 0.02 })
  );
  const willowMat = track(
    new THREE.MeshStandardMaterial({ color: 0xfde68a, roughness: 0.64, metalness: 0.02 })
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

  // ================= HAND-MOUNT ROOT (GRIP INSIDE RIGHT HAND!) =================
  const hasHandPivot = Boolean(rightHandPivot);
  const handMount = new THREE.Group();
  handMount.name = 'RightHandToolMount';
  if (rightHandPivot) {
    handMount.position.set(0, -0.02, 0.04);
    handMount.scale.setScalar(handScale);
    rightHandPivot.add(handMount);
  } else {
    handMount.position.set(0.4, isAnimal ? 0.56 : 0.72, 0.5);
    bodyPivot.add(handMount);
  }

  // ================= 4. BROADCAST NEWS REPORTER MIC =================
  const micGroup = new THREE.Group();
  micGroup.name = 'Prop_NewsMic';
  micGroup.position.set(0, 0.14, 0.04);
  micGroup.rotation.set(0.32, 0, 0.16);
  micGroup.visible = false;

  const handle = new THREE.Mesh(track(new THREE.CylinderGeometry(0.03, 0.024, 0.42, 14)), jetFrameMat);
  handle.position.y = -0.14;
  micGroup.add(handle);

  const micRing = new THREE.Mesh(track(new THREE.CylinderGeometry(0.038, 0.038, 0.03, 14)), chromeMat);
  micRing.position.y = 0.08;
  micGroup.add(micRing);

  const flagCube = new THREE.Mesh(track(new THREE.BoxGeometry(0.14, 0.11, 0.14)), whiteMat);
  flagCube.position.y = -0.02;
  micGroup.add(flagCube);

  const flagBand = new THREE.Mesh(track(new THREE.BoxGeometry(0.145, 0.036, 0.145)), rubyMat);
  flagBand.position.y = -0.02;
  micGroup.add(flagBand);

  const foamHead = new THREE.Mesh(track(new THREE.SphereGeometry(0.08, 16, 14)), foamRedMat);
  foamHead.scale.set(0.95, 1.24, 0.95);
  foamHead.position.y = 0.17;
  micGroup.add(foamHead);
  handMount.add(micGroup);

  // ================= 5. STEAMING INDIAN CHAI CUP =================
  const chaiGroup = new THREE.Group();
  chaiGroup.name = 'Prop_ChaiCup';
  chaiGroup.position.set(0, 0.04, 0.12);
  chaiGroup.visible = false;

  const saucer = new THREE.Mesh(track(new THREE.CylinderGeometry(0.15, 0.095, 0.022, 20)), whiteMat);
  saucer.position.y = -0.085;
  chaiGroup.add(saucer);

  const cupOuter = new THREE.Mesh(track(new THREE.CylinderGeometry(0.1, 0.075, 0.16, 20)), whiteMat);
  chaiGroup.add(cupOuter);

  const cupGoldBand = new THREE.Mesh(track(new THREE.TorusGeometry(0.098, 0.008, 8, 22)), goldMat);
  cupGoldBand.rotation.x = Math.PI / 2;
  cupGoldBand.position.y = 0.072;
  chaiGroup.add(cupGoldBand);

  const cupHandle = new THREE.Mesh(track(new THREE.TorusGeometry(0.052, 0.015, 10, 16, Math.PI)), whiteMat);
  cupHandle.rotation.z = -Math.PI / 2;
  cupHandle.position.set(0.09, 0.0, 0);
  chaiGroup.add(cupHandle);

  const chaiLiquid = new THREE.Mesh(track(new THREE.CylinderGeometry(0.088, 0.088, 0.015, 18)), chaiLiquidMat);
  chaiLiquid.position.y = 0.065;
  chaiGroup.add(chaiLiquid);

  const steamGeo = track(new THREE.SphereGeometry(0.034, 10, 8));
  const steamPuffs: THREE.Mesh[] = [];
  for (let i = 0; i < 3; i++) {
    const puff = new THREE.Mesh(steamGeo, steamMat);
    puff.userData.phase = (i / 3) * Math.PI * 2;
    chaiGroup.add(puff);
    steamPuffs.push(puff);
  }
  handMount.add(chaiGroup);

  // ================= 6. SPADE / FAWDA (फावड़ा) =================
  const spadeGroup = new THREE.Group();
  spadeGroup.name = 'Prop_SpadeFawda';
  spadeGroup.rotation.set(Math.PI * 0.42, 0, -0.08);
  spadeGroup.visible = false;

  const spadeShaft = new THREE.Mesh(track(new THREE.CylinderGeometry(0.026, 0.028, 1.35, 12)), woodMat);
  spadeShaft.position.y = 0.35;
  spadeGroup.add(spadeShaft);

  const spadeCollar = new THREE.Mesh(track(new THREE.CylinderGeometry(0.042, 0.042, 0.09, 12)), darkIronMat);
  spadeCollar.position.y = 0.98;
  spadeGroup.add(spadeCollar);

  const spadeBlade = new THREE.Mesh(track(new THREE.BoxGeometry(0.32, 0.024, 0.28)), darkIronMat);
  spadeBlade.position.set(0, 1.02, 0.14);
  spadeBlade.rotation.x = 0.28;
  spadeGroup.add(spadeBlade);

  const spadeEdge = new THREE.Mesh(track(new THREE.BoxGeometry(0.325, 0.014, 0.045)), chromeMat);
  spadeEdge.position.set(0, 0.98, 0.27);
  spadeEdge.rotation.x = 0.28;
  spadeGroup.add(spadeEdge);
  handMount.add(spadeGroup);

  // ================= 7. SICKLE / HASIA (हँसिया) =================
  const sickleGroup = new THREE.Group();
  sickleGroup.name = 'Prop_SickleHasia';
  sickleGroup.rotation.set(Math.PI * 0.44, 0, 0);
  sickleGroup.visible = false;

  const sickleGrip = new THREE.Mesh(track(new THREE.CylinderGeometry(0.028, 0.024, 0.24, 12)), woodMat);
  sickleGrip.position.y = 0.02;
  sickleGroup.add(sickleGrip);

  const sickleFerrule = new THREE.Mesh(track(new THREE.CylinderGeometry(0.032, 0.032, 0.04, 12)), chromeMat);
  sickleFerrule.position.y = 0.14;
  sickleGroup.add(sickleFerrule);

  const sickleBlade = new THREE.Mesh(
    track(new THREE.TorusGeometry(0.18, 0.022, 8, 20, Math.PI * 1.15)),
    chromeMat
  );
  sickleBlade.position.set(0.08, 0.29, 0);
  sickleBlade.rotation.z = -Math.PI * 0.18;
  sickleBlade.scale.set(1.0, 1.0, 0.35);
  sickleGroup.add(sickleBlade);
  handMount.add(sickleGroup);

  // ================= 8. WOOD AXE (कुल्हाड़ी) =================
  const axeGroup = new THREE.Group();
  axeGroup.name = 'Prop_WoodAxe';
  axeGroup.rotation.set(Math.PI * 0.38, 0, 0);
  axeGroup.visible = false;

  const axeHandle = new THREE.Mesh(track(new THREE.CylinderGeometry(0.026, 0.032, 0.96, 12)), woodMat);
  axeHandle.position.y = 0.32;
  axeGroup.add(axeHandle);

  const axePoll = new THREE.Mesh(track(new THREE.BoxGeometry(0.09, 0.12, 0.24)), darkIronMat);
  axePoll.position.set(0, 0.76, 0.06);
  axeGroup.add(axePoll);

  const axeEdge = new THREE.Mesh(track(new THREE.BoxGeometry(0.028, 0.19, 0.12)), chromeMat);
  axeEdge.position.set(0, 0.76, 0.18);
  axeGroup.add(axeEdge);
  handMount.add(axeGroup);

  // ================= 9. CLAW HAMMER (हथौड़ा) =================
  const hammerGroup = new THREE.Group();
  hammerGroup.name = 'Prop_Hammer';
  hammerGroup.rotation.set(Math.PI * 0.4, 0, 0);
  hammerGroup.visible = false;

  const hGrip = new THREE.Mesh(track(new THREE.CylinderGeometry(0.024, 0.028, 0.56, 12)), woodMat);
  hGrip.position.y = 0.18;
  hammerGroup.add(hGrip);

  const hHead = new THREE.Mesh(track(new THREE.CylinderGeometry(0.048, 0.048, 0.2, 14)), darkIronMat);
  hHead.rotation.x = Math.PI / 2;
  hHead.position.set(0, 0.44, 0.02);
  hammerGroup.add(hHead);

  const hFace = new THREE.Mesh(track(new THREE.CylinderGeometry(0.052, 0.052, 0.03, 14)), chromeMat);
  hFace.rotation.x = Math.PI / 2;
  hFace.position.set(0, 0.44, 0.125);
  hammerGroup.add(hFace);
  handMount.add(hammerGroup);

  // ================= 10. BROOM / JHADU (झाड़ू) =================
  const broomGroup = new THREE.Group();
  broomGroup.name = 'Prop_BroomJhadu';
  broomGroup.rotation.set(Math.PI * 0.46, 0, 0);
  broomGroup.visible = false;

  const bHandle = new THREE.Mesh(track(new THREE.CylinderGeometry(0.024, 0.024, 0.85, 12)), woodMat);
  bHandle.position.y = 0.18;
  broomGroup.add(bHandle);

  const bBind = new THREE.Mesh(track(new THREE.CylinderGeometry(0.048, 0.056, 0.12, 14)), rubyMat);
  bBind.position.y = 0.58;
  broomGroup.add(bBind);

  const bBristles = new THREE.Mesh(track(new THREE.ConeGeometry(0.16, 0.52, 16)), strawMat);
  bBristles.position.y = 0.86;
  bBristles.scale.set(1.2, 1.0, 0.55);
  broomGroup.add(bBristles);
  handMount.add(broomGroup);

  // ================= 11. COOKING LADLE / KARACHUL (करछुल) =================
  const ladleGroup = new THREE.Group();
  ladleGroup.name = 'Prop_CookingLadle';
  ladleGroup.rotation.set(Math.PI * 0.4, 0, 0);
  ladleGroup.visible = false;

  const lGrip = new THREE.Mesh(track(new THREE.CylinderGeometry(0.026, 0.026, 0.18, 12)), darkWoodMat);
  lGrip.position.y = 0.0;
  ladleGroup.add(lGrip);

  const lStem = new THREE.Mesh(track(new THREE.CylinderGeometry(0.012, 0.012, 0.46, 10)), chromeMat);
  lStem.position.y = 0.28;
  ladleGroup.add(lStem);

  const lBowl = new THREE.Mesh(
    track(new THREE.SphereGeometry(0.095, 16, 12, 0, Math.PI * 2, Math.PI * 0.5, Math.PI * 0.5)),
    chromeMat
  );
  lBowl.position.set(0, 0.53, 0.04);
  lBowl.rotation.x = 0.35;
  ladleGroup.add(lBowl);
  handMount.add(ladleGroup);

  // ================= 12. CRICKET BAT (क्रिकेट बल्ला) =================
  const batGroup = new THREE.Group();
  batGroup.name = 'Prop_CricketBat';
  batGroup.rotation.set(Math.PI * 0.42, 0, 0);
  batGroup.visible = false;

  const batGrip = new THREE.Mesh(track(new THREE.CylinderGeometry(0.024, 0.026, 0.32, 12)), rubyMat);
  batGrip.position.y = 0.04;
  batGroup.add(batGrip);

  const batBlade = new THREE.Mesh(track(new THREE.BoxGeometry(0.16, 0.68, 0.055)), willowMat);
  batBlade.position.y = 0.53;
  batGroup.add(batBlade);

  const batSpine = new THREE.Mesh(track(new THREE.ConeGeometry(0.04, 0.64, 4)), willowMat);
  batSpine.position.set(0, 0.53, -0.028);
  batSpine.rotation.x = -Math.PI / 2;
  batSpine.scale.set(1.2, 0.9, 1);
  batGroup.add(batSpine);
  handMount.add(batGroup);

  // ================= 13. DESI WALKING STICK / LATHI (लाठी) =================
  const lathiGroup = new THREE.Group();
  lathiGroup.name = 'Prop_WalkingStick';
  lathiGroup.rotation.set(Math.PI * 0.48, 0, 0);
  lathiGroup.visible = false;

  const lathiShaft = new THREE.Mesh(track(new THREE.CylinderGeometry(0.025, 0.022, 1.38, 12)), darkWoodMat);
  lathiShaft.position.y = 0.25;
  lathiGroup.add(lathiShaft);

  const lathiBrass = new THREE.Mesh(track(new THREE.CylinderGeometry(0.028, 0.028, 0.07, 12)), goldMat);
  lathiBrass.position.y = -0.4;
  lathiGroup.add(lathiBrass);

  const lathiTip = new THREE.Mesh(track(new THREE.CylinderGeometry(0.024, 0.02, 0.08, 12)), chromeMat);
  lathiTip.position.y = 0.94;
  lathiGroup.add(lathiTip);
  handMount.add(lathiGroup);

  // ================= 14. DOCTOR BRIEFCASE (डॉक्टर बैग) =================
  const docKitGroup = new THREE.Group();
  docKitGroup.name = 'Prop_DoctorKit';
  docKitGroup.position.set(0, -0.22, 0);
  docKitGroup.visible = false;

  const kitHandle = new THREE.Mesh(track(new THREE.TorusGeometry(0.075, 0.015, 8, 16, Math.PI)), darkWoodMat);
  kitHandle.position.y = 0.14;
  docKitGroup.add(kitHandle);

  const kitBody = new THREE.Mesh(track(new THREE.BoxGeometry(0.14, 0.28, 0.38)), whiteMat);
  kitBody.position.y = 0.0;
  docKitGroup.add(kitBody);

  const kitCrossV = new THREE.Mesh(track(new THREE.BoxGeometry(0.148, 0.12, 0.04)), rubyMat);
  const kitCrossH = new THREE.Mesh(track(new THREE.BoxGeometry(0.148, 0.04, 0.12)), rubyMat);
  docKitGroup.add(kitCrossV, kitCrossH);
  handMount.add(docKitGroup);

  // ================= 15. STEEL WRENCH / PANA (पाना) =================
  const wrenchGroup = new THREE.Group();
  wrenchGroup.name = 'Prop_WrenchPana';
  wrenchGroup.rotation.set(Math.PI * 0.4, 0, 0);
  wrenchGroup.visible = false;

  const wBar = new THREE.Mesh(track(new THREE.BoxGeometry(0.032, 0.48, 0.055)), chromeMat);
  wBar.position.y = 0.2;
  wrenchGroup.add(wBar);

  const wJawHead = new THREE.Mesh(track(new THREE.TorusGeometry(0.068, 0.022, 8, 16, Math.PI * 1.45)), chromeMat);
  wJawHead.position.y = 0.46;
  wJawHead.rotation.y = Math.PI / 2;
  wJawHead.rotation.z = Math.PI * 0.28;
  wrenchGroup.add(wJawHead);
  handMount.add(wrenchGroup);

  // ================= 16. SMARTPHONE (फ़ोन) =================
  const phoneGroup = new THREE.Group();
  phoneGroup.name = 'Prop_Smartphone';
  phoneGroup.position.set(0, 0.05, 0.08);
  phoneGroup.rotation.set(-0.28, -0.15, 0.08);
  phoneGroup.visible = false;

  const phoneBody = new THREE.Mesh(track(new THREE.BoxGeometry(0.115, 0.22, 0.018)), jetFrameMat);
  phoneGroup.add(phoneBody);
  const phoneScreenMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: 0x0284c7,
      emissiveIntensity: 0.72,
      roughness: 0.12,
      metalness: 0.2,
    })
  );
  const phoneScreen = new THREE.Mesh(track(new THREE.BoxGeometry(0.1, 0.195, 0.006)), phoneScreenMat);
  phoneScreen.position.z = 0.009;
  phoneGroup.add(phoneScreen);
  const phoneCam = new THREE.Mesh(track(new THREE.BoxGeometry(0.04, 0.045, 0.008)), darkIronMat);
  phoneCam.position.set(-0.028, 0.072, -0.01);
  phoneGroup.add(phoneCam);
  const phoneNotch = new THREE.Mesh(track(new THREE.BoxGeometry(0.04, 0.01, 0.008)), jetFrameMat);
  phoneNotch.position.set(0, 0.085, 0.011);
  phoneGroup.add(phoneNotch);
  handMount.add(phoneGroup);

  // ================= 17. COFFEE MUG (कॉफ़ी मग) =================
  const coffeeGroup = new THREE.Group();
  coffeeGroup.name = 'Prop_CoffeeMug';
  coffeeGroup.position.set(0, 0.03, 0.1);
  coffeeGroup.visible = false;

  const mugCeramicMat = track(
    new THREE.MeshStandardMaterial({ color: 0xfef3c7, roughness: 0.28, metalness: 0.06 })
  );
  const coffeeTopMat = track(
    new THREE.MeshStandardMaterial({ color: 0x451a03, roughness: 0.25, metalness: 0.04 })
  );
  const mugSleeveMat = track(
    new THREE.MeshStandardMaterial({ color: 0xb45309, roughness: 0.85, metalness: 0.02 })
  );
  const mugOuter = new THREE.Mesh(track(new THREE.CylinderGeometry(0.095, 0.082, 0.19, 20)), mugCeramicMat);
  coffeeGroup.add(mugOuter);
  const mugSleeve = new THREE.Mesh(track(new THREE.CylinderGeometry(0.092, 0.087, 0.085, 20)), mugSleeveMat);
  mugSleeve.position.y = -0.01;
  coffeeGroup.add(mugSleeve);
  const mugHandle = new THREE.Mesh(track(new THREE.TorusGeometry(0.052, 0.016, 10, 16, Math.PI)), mugCeramicMat);
  mugHandle.rotation.z = -Math.PI / 2;
  mugHandle.position.set(0.088, 0.0, 0);
  coffeeGroup.add(mugHandle);
  const mugLiquid = new THREE.Mesh(track(new THREE.CylinderGeometry(0.082, 0.082, 0.015, 18)), coffeeTopMat);
  mugLiquid.position.y = 0.088;
  coffeeGroup.add(mugLiquid);
  const latteFoam = new THREE.Mesh(track(new THREE.SphereGeometry(0.03, 10, 8)), whiteMat);
  latteFoam.scale.set(1.2, 0.28, 0.9);
  latteFoam.position.set(0, 0.096, 0);
  coffeeGroup.add(latteFoam);
  const coffeeSteam: THREE.Mesh[] = [];
  for (let i = 0; i < 3; i++) {
    const puff = new THREE.Mesh(steamGeo, steamMat);
    coffeeGroup.add(puff);
    coffeeSteam.push(puff);
  }
  handMount.add(coffeeGroup);

  // ================= 18. MINI LAPTOP (लैपटॉप) =================
  const laptopGroup = new THREE.Group();
  laptopGroup.name = 'Prop_MiniLaptop';
  laptopGroup.position.set(-0.08, 0.02, 0.14);
  laptopGroup.rotation.set(0.16, 0.12, 0);
  laptopGroup.visible = false;

  const lapBase = new THREE.Mesh(track(new THREE.BoxGeometry(0.36, 0.018, 0.24)), chromeMat);
  laptopGroup.add(lapBase);
  const lapKeys = new THREE.Mesh(track(new THREE.BoxGeometry(0.31, 0.008, 0.14)), jetFrameMat);
  lapKeys.position.set(0, 0.012, -0.02);
  laptopGroup.add(lapKeys);
  const lapLidPivot = new THREE.Group();
  lapLidPivot.position.set(0, 0.01, -0.115);
  lapLidPivot.rotation.x = -0.35;
  const lapLid = new THREE.Mesh(track(new THREE.BoxGeometry(0.36, 0.24, 0.015)), chromeMat);
  lapLid.position.y = 0.12;
  lapLidPivot.add(lapLid);
  const lapScreenMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xe0f2fe,
      emissive: 0x38bdf8,
      emissiveIntensity: 0.45,
      roughness: 0.18,
    })
  );
  const lapScreen = new THREE.Mesh(track(new THREE.BoxGeometry(0.325, 0.205, 0.006)), lapScreenMat);
  lapScreen.position.set(0, 0.12, 0.009);
  lapLidPivot.add(lapScreen);
  laptopGroup.add(lapLidPivot);
  handMount.add(laptopGroup);

  // ================= 19. FLOWER BOUQUET (फूल) =================
  const bouquetGroup = new THREE.Group();
  bouquetGroup.name = 'Prop_Bouquet';
  bouquetGroup.position.set(0, 0.06, 0.08);
  bouquetGroup.rotation.set(0.24, 0, 0.14);
  bouquetGroup.visible = false;

  const wrapMat = track(new THREE.MeshStandardMaterial({ color: 0xfde68a, roughness: 0.85 }));
  const leafMat = track(new THREE.MeshStandardMaterial({ color: 0x16a34a, roughness: 0.72 }));
  const rosePinkMat = track(new THREE.MeshStandardMaterial({ color: 0xf43f5e, roughness: 0.55 }));
  const marigoldMat = track(new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.6 }));

  const wrapCone = new THREE.Mesh(track(new THREE.ConeGeometry(0.14, 0.34, 14, 1, false)), wrapMat);
  wrapCone.rotation.x = Math.PI;
  wrapCone.position.y = -0.02;
  bouquetGroup.add(wrapCone);
  const ribbon = new THREE.Mesh(track(new THREE.TorusGeometry(0.065, 0.016, 8, 16)), rubyMat);
  ribbon.rotation.x = Math.PI / 2;
  ribbon.position.y = -0.08;
  bouquetGroup.add(ribbon);
  const flowerGeo = track(new THREE.SphereGeometry(0.048, 10, 8));
  const flowerOffsets: Array<[number, number, number, THREE.Material]> = [
    [0, 0.19, 0.02, rubyMat],
    [-0.075, 0.165, 0.04, rosePinkMat],
    [0.075, 0.165, 0.04, marigoldMat],
    [-0.045, 0.21, -0.04, marigoldMat],
    [0.045, 0.21, -0.04, rosePinkMat],
    [0, 0.16, 0.08, rubyMat],
  ];
  flowerOffsets.forEach(([fx, fy, fz, fm]) => {
    const fl = new THREE.Mesh(flowerGeo, fm);
    fl.position.set(fx, fy, fz);
    bouquetGroup.add(fl);
  });
  for (let i = 0; i < 4; i++) {
    const ang = (i / 4) * Math.PI * 2;
    const leaf = new THREE.Mesh(track(new THREE.BoxGeometry(0.05, 0.09, 0.012)), leafMat);
    leaf.position.set(Math.cos(ang) * 0.11, 0.13, Math.sin(ang) * 0.11);
    leaf.rotation.z = -Math.cos(ang) * 0.65;
    leaf.rotation.x = Math.sin(ang) * 0.65;
    bouquetGroup.add(leaf);
  }
  handMount.add(bouquetGroup);

  // ================= 20. PODCAST MIC STAND (पॉडकास्ट माइक) =================
  const micStandGroup = new THREE.Group();
  micStandGroup.name = 'Prop_MicStand';
  micStandGroup.position.set(0, 0.08, 0.06);
  micStandGroup.rotation.set(0.28, 0, 0.1);
  micStandGroup.visible = false;

  const msStem = new THREE.Mesh(track(new THREE.CylinderGeometry(0.018, 0.022, 0.36, 12)), jetFrameMat);
  msStem.position.y = -0.06;
  micStandGroup.add(msStem);
  const msShock = new THREE.Mesh(track(new THREE.TorusGeometry(0.072, 0.01, 8, 20)), chromeMat);
  msShock.position.y = 0.14;
  micStandGroup.add(msShock);
  const msBody = new THREE.Mesh(track(new THREE.CylinderGeometry(0.044, 0.04, 0.18, 16)), darkIronMat);
  msBody.position.y = 0.16;
  micStandGroup.add(msBody);
  const msGrill = new THREE.Mesh(track(new THREE.CylinderGeometry(0.046, 0.046, 0.09, 16)), chromeMat);
  msGrill.position.y = 0.24;
  micStandGroup.add(msGrill);
  const msLed = new THREE.Mesh(
    track(new THREE.SphereGeometry(0.012, 8, 8)),
    track(new THREE.MeshStandardMaterial({ color: 0xef4444, emissive: 0xef4444, emissiveIntensity: 1.2 }))
  );
  msLed.position.set(0, 0.14, 0.045);
  micStandGroup.add(msLed);
  handMount.add(micStandGroup);

  function update(prop: PropType, timeSec: number, energy: number) {
    shadesGroup.visible = prop === 'sunglasses';
    crownGroup.visible = prop === 'crown';
    capGroup.visible = prop === 'cap';

    micGroup.visible = prop === 'news-mic';
    chaiGroup.visible = prop === 'chai-cup';
    spadeGroup.visible = prop === 'spade-fawda';
    sickleGroup.visible = prop === 'sickle-hasia';
    axeGroup.visible = prop === 'wood-axe';
    hammerGroup.visible = prop === 'hammer';
    broomGroup.visible = prop === 'broom-jhadu';
    ladleGroup.visible = prop === 'cooking-ladle';
    batGroup.visible = prop === 'cricket-bat';
    lathiGroup.visible = prop === 'walking-stick';
    docKitGroup.visible = prop === 'doctor-kit';
    wrenchGroup.visible = prop === 'wrench-pana';
    phoneGroup.visible = prop === 'smartphone';
    coffeeGroup.visible = prop === 'coffee-mug';
    laptopGroup.visible = prop === 'mini-laptop';
    bouquetGroup.visible = prop === 'bouquet';
    micStandGroup.visible = prop === 'mic-stand';

    if (crownGroup.visible) {
      crownGroup.rotation.y = Math.sin(timeSec * 1.4) * 0.06;
    }

    if (micGroup.visible) {
      if (hasHandPivot) {
        micGroup.rotation.z = 0.16 - energy * 0.12;
      } else {
        handMount.position.y = (isAnimal ? 0.56 : 0.72) + Math.sin(timeSec * 3.2) * 0.02 + energy * 0.04;
        micGroup.rotation.z = 0.34 - energy * 0.14;
      }
    }

    if (chaiGroup.visible) {
      chaiGroup.rotation.z = Math.sin(timeSec * 1.7) * 0.04;
      steamPuffs.forEach((puff, idx) => {
        const phase = (timeSec * 0.75 + idx * 0.33) % 1;
        puff.position.set(
          Math.sin(timeSec * 3 + idx * 2) * 0.032,
          0.11 + phase * 0.25,
          Math.cos(timeSec * 2.4 + idx) * 0.024
        );
        const s = Math.sin(phase * Math.PI) * (0.65 + phase * 0.75);
        puff.scale.setScalar(Math.max(0.01, s));
      });
    }

    if (coffeeGroup.visible) {
      coffeeGroup.rotation.z = Math.sin(timeSec * 1.5) * 0.035;
      coffeeSteam.forEach((puff, idx) => {
        const phase = (timeSec * 0.7 + idx * 0.33) % 1;
        puff.position.set(
          Math.sin(timeSec * 2.8 + idx * 2) * 0.03,
          0.12 + phase * 0.24,
          Math.cos(timeSec * 2.2 + idx) * 0.022
        );
        puff.scale.setScalar(Math.max(0.01, Math.sin(phase * Math.PI) * (0.6 + phase * 0.7)));
      });
    }

    if (phoneGroup.visible) {
      phoneScreenMat.emissiveIntensity = 0.65 + Math.sin(timeSec * 3.1) * 0.12 + energy * 0.18;
    }

    if (laptopGroup.visible) {
      lapScreenMat.emissiveIntensity = 0.4 + Math.sin(timeSec * 2.4) * 0.08 + energy * 0.14;
    }

    if (bouquetGroup.visible) {
      bouquetGroup.rotation.z = 0.14 + Math.sin(timeSec * 1.8) * 0.04;
    }

    if (micStandGroup.visible) {
      micStandGroup.rotation.z = 0.1 - energy * 0.08;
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
