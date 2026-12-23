import * as THREE from 'three';
import { CharacterPresetId } from './types';
import {
  createEyebrowGeometry,
  createJhumkaGeometry,
  createKangarooPocketGeometry,
  createMustacheWingGeometry,
  createPixarHeadGeometry,
  createSculptedHairLock,
  createSmileCavityGeometry,
  createStylizedHand,
  createTongueGeometry,
  createTorsoGeometry,
  createUpperTeethGeometry,
  HandRig,
} from './geometry';
import {
  createPoliceNameplateTexture,
  createSareeBorderTexture,
  createTalk3dLogoTexture,
  createTilakTexture,
} from './textures';
import {
  getSharedFabricBumpTexture,
  getSharedHairBumpTexture,
  getSharedSkinBumpTexture,
  getSharedSkinColorTexture,
  getSharedSoulfulEyeTexture,
} from './sharedTextures';

export interface CharacterRig {
  root: THREE.Group;
  bodyGroup: THREE.Group;
  torsoGroup: THREE.Group;
  neckGroup: THREE.Group;
  headGroup: THREE.Group;
  // Eyes & Brows
  leftEyePivot: THREE.Group;
  rightEyePivot: THREE.Group;
  leftUpperLid: THREE.Group;
  rightUpperLid: THREE.Group;
  leftLowerLid: THREE.Group;
  rightLowerLid: THREE.Group;
  leftBrow: THREE.Group;
  rightBrow: THREE.Group;
  // Cohesive Mouth Rig
  mouthGroup: THREE.Group;
  mouthCavityGroup: THREE.Group;
  upperTeethMesh: THREE.Mesh;
  tongueMesh: THREE.Mesh;
  closedMouthLine: THREE.Mesh;
  // Arms & Hands
  leftShoulder: THREE.Group;
  leftElbow: THREE.Group;
  leftHand: HandRig;
  rightShoulder: THREE.Group;
  rightElbow: THREE.Group;
  rightHand: HandRig;
  // Skin & outfit materials (exposed for universal live customization)
  skinMat: THREE.MeshPhysicalMaterial;
  skinBodyMat: THREE.MeshPhysicalMaterial;
  torsoMat: THREE.MeshPhysicalMaterial;
  sleeveMat: THREE.MeshPhysicalMaterial;
  cuffMat: THREE.MeshStandardMaterial;
  pantsMat: THREE.MeshStandardMaterial;
  shoeAccentMat: THREE.MeshStandardMaterial;
  hairMat: THREE.MeshPhysicalMaterial;
  // Preset-specific visibility groups
  presetGroups: Record<CharacterPresetId, THREE.Group[]>;
  applyPreset: (preset: CharacterPresetId) => void;
  dispose: () => void;
}

interface PresetAppearance {
  skinHex: string;
  blushHex: string;
  blushStrength: number;
  lipHex: string;
  hairHex: string;
  hairRoughness: number;
  browScale: number;
  irisHex: string;
  irisRimHex: string;
  torsoHex: string;
  sleeveHex: string;
  cuffHex: string;
  pantsHex: string;
  shoeAccentHex: string;
  headScale: number;
  eyeScale: number;
  lashScale: number;
}

const PRESET_APPEARANCES: Record<CharacterPresetId, PresetAppearance> = {
  host: {
    skinHex: '#dc9972',
    blushHex: '#d45450',
    blushStrength: 0.44,
    lipHex: '#b4534e',
    hairHex: '#181110',
    hairRoughness: 0.56,
    browScale: 1.24,
    irisHex: '#4f2812',
    irisRimHex: '#1e0b04',
    torsoHex: '#151428',
    sleeveHex: '#151428',
    cuffHex: '#0f0e1e',
    pantsHex: '#1a1e34',
    shoeAccentHex: '#8b5cf6',
    headScale: 1.02,
    eyeScale: 1.09,
    lashScale: 1.05,
  },
  indian: {
    skinHex: '#d69570',
    blushHex: '#d4545d',
    blushStrength: 0.52,
    lipHex: '#c14152',
    hairHex: '#1f1617',
    hairRoughness: 0.48,
    browScale: 0.88,
    irisHex: '#5c2e16',
    irisRimHex: '#200e04',
    torsoHex: '#b91c1c',
    sleeveHex: '#b91c1c',
    cuffHex: '#d97706',
    pantsHex: '#991b1b',
    shoeAccentHex: '#f59e0b',
    headScale: 0.98,
    eyeScale: 1.14,
    lashScale: 1.55,
  },
  mythology: {
    skinHex: '#ba7b54',
    blushHex: '#a44a3a',
    blushStrength: 0.28,
    lipHex: '#93483f',
    hairHex: '#1b1414',
    hairRoughness: 0.52,
    browScale: 1.25,
    irisHex: '#5e3218',
    irisRimHex: '#220f05',
    torsoHex: '#ad6f4a',
    sleeveHex: '#ba7b54',
    cuffHex: '#b45309',
    pantsHex: '#ea580c',
    shoeAccentHex: '#92400e',
    headScale: 0.98,
    eyeScale: 1.0,
    lashScale: 0.95,
  },
  teacher: {
    skinHex: '#dfa382',
    blushHex: '#cf6862',
    blushStrength: 0.36,
    lipHex: '#ab5a54',
    hairHex: '#dce3ec',
    hairRoughness: 0.72,
    browScale: 1.38,
    irisHex: '#543522',
    irisRimHex: '#28170c',
    torsoHex: '#e8edf4',
    sleeveHex: '#e8edf4',
    cuffHex: '#d5dde8',
    pantsHex: '#334155',
    shoeAccentHex: '#38bdf8',
    headScale: 1.03,
    eyeScale: 1.0,
    lashScale: 0.9,
  },
  cop: {
    skinHex: '#c48660',
    blushHex: '#ad5848',
    blushStrength: 0.3,
    lipHex: '#994c44',
    hairHex: '#1d1616',
    hairRoughness: 0.56,
    browScale: 1.32,
    irisHex: '#4f2c17',
    irisRimHex: '#200f06',
    torsoHex: '#947c50',
    sleeveHex: '#947c50',
    cuffHex: '#7e6840',
    pantsHex: '#75613d',
    shoeAccentHex: '#ca8a04',
    headScale: 0.99,
    eyeScale: 0.98,
    lashScale: 0.9,
  },
  comedy: {
    skinHex: '#e0a07c',
    blushHex: '#db6058',
    blushStrength: 0.5,
    lipHex: '#b8544e',
    hairHex: '#261a17',
    hairRoughness: 0.56,
    browScale: 1.15,
    irisHex: '#663418',
    irisRimHex: '#291206',
    torsoHex: '#eab308',
    sleeveHex: '#2563eb',
    cuffHex: '#1d4ed8',
    pantsHex: '#1e3a8a',
    shoeAccentHex: '#ef4444',
    headScale: 1.08,
    eyeScale: 1.16,
    lashScale: 1.02,
  },
};

export function buildCharacterRig(maxAnisotropy: number): CharacterRig {
  const disposables: Array<{ dispose: () => void }> = [];
  const track = <T extends { dispose: () => void }>(item: T): T => {
    disposables.push(item);
    return item;
  };

  // Shared cached PBR procedural textures (never tracked for disposal)
  const skinBumpTex = getSharedSkinBumpTexture(maxAnisotropy) ?? undefined;
  const hairBumpTex = getSharedHairBumpTexture(maxAnisotropy) ?? undefined;
  const fabricBumpTex = getSharedFabricBumpTexture(maxAnisotropy) ?? undefined;
  const talk3dLogoTex = track(createTalk3dLogoTexture(maxAnisotropy));
  const sareeBorderTex = track(createSareeBorderTexture(maxAnisotropy));
  const tilakTex = track(createTilakTexture(maxAnisotropy));
  const policeNameTex = track(createPoliceNameplateTexture(maxAnisotropy));

  const skinTextures: Record<CharacterPresetId, THREE.CanvasTexture | undefined> = {} as Record<
    CharacterPresetId,
    THREE.CanvasTexture | undefined
  >;
  const eyeTextures: Record<CharacterPresetId, THREE.CanvasTexture | undefined> = {} as Record<
    CharacterPresetId,
    THREE.CanvasTexture | undefined
  >;
  (Object.keys(PRESET_APPEARANCES) as CharacterPresetId[]).forEach((id) => {
    const app = PRESET_APPEARANCES[id];
    skinTextures[id] =
      getSharedSkinColorTexture(app.skinHex, app.blushHex, app.blushStrength, maxAnisotropy) ?? undefined;
    eyeTextures[id] =
      getSharedSoulfulEyeTexture(app.irisHex, maxAnisotropy, app.irisRimHex) ?? undefined;
  });

  // Soft warm Pixar matte-velvet skin (no harsh plastic white glare!)
  const skinMat = track(
    new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      map: skinTextures.host,
      bumpMap: skinBumpTex,
      bumpScale: 0.0014,
      roughness: 0.64,
      metalness: 0.0,
      sheen: 0.22,
      sheenRoughness: 0.85,
      sheenColor: new THREE.Color('#f7a98c'),
    })
  );

  // Matching warm skin material for neck, nose, ears, eyelids & hands
  const skinBodyMat = track(
    new THREE.MeshPhysicalMaterial({
      color: new THREE.Color(PRESET_APPEARANCES.host.skinHex),
      bumpMap: skinBumpTex,
      bumpScale: 0.0014,
      roughness: 0.64,
      metalness: 0.0,
      sheen: 0.22,
      sheenRoughness: 0.85,
      sheenColor: new THREE.Color('#f7a98c'),
    })
  );

  const lipMat = track(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color(PRESET_APPEARANCES.host.lipHex),
      roughness: 0.48,
      metalness: 0.0,
    })
  );

  // Soft sculpted clay/Pixar wavy hair (matte-satin, zero metallic purple shine!)
  const hairMat = track(
    new THREE.MeshPhysicalMaterial({
      color: new THREE.Color(PRESET_APPEARANCES.host.hairHex),
      bumpMap: hairBumpTex,
      bumpScale: 0.009,
      roughness: 0.58,
      metalness: 0.0,
      sheen: 0.35,
      sheenRoughness: 0.65,
      sheenColor: new THREE.Color('#664e44'),
    })
  );

  // Big bright glossy Pixar eyeballs
  const eyeMat = track(
    new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      map: eyeTextures.host,
      roughness: 0.05,
      metalness: 0.0,
      clearcoat: 1.0,
      clearcoatRoughness: 0.04,
      reflectivity: 0.95,
    })
  );

  const lashMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x160f0f,
      roughness: 0.72,
      metalness: 0.0,
    })
  );

  const torsoMat = track(
    new THREE.MeshPhysicalMaterial({
      color: new THREE.Color(PRESET_APPEARANCES.host.torsoHex),
      bumpMap: fabricBumpTex,
      bumpScale: 0.005,
      roughness: 0.9,
      metalness: 0.0,
      sheen: 0.42,
      sheenRoughness: 0.78,
      sheenColor: new THREE.Color('#474d7a'),
    })
  );

  const sleeveMat = track(
    new THREE.MeshPhysicalMaterial({
      color: new THREE.Color(PRESET_APPEARANCES.host.sleeveHex),
      bumpMap: fabricBumpTex,
      bumpScale: 0.005,
      roughness: 0.9,
      metalness: 0.0,
      sheen: 0.4,
      sheenRoughness: 0.78,
      sheenColor: new THREE.Color('#474d7a'),
    })
  );

  const cuffMat = track(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color(PRESET_APPEARANCES.host.cuffHex),
      bumpMap: fabricBumpTex,
      bumpScale: 0.007,
      roughness: 0.92,
      metalness: 0.0,
    })
  );

  const pantsMat = track(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color(PRESET_APPEARANCES.host.pantsHex),
      bumpMap: fabricBumpTex,
      bumpScale: 0.006,
      roughness: 0.92,
      metalness: 0.0,
    })
  );

  const shoeWhiteMat = track(
    new THREE.MeshStandardMaterial({ color: 0xeef1f7, roughness: 0.56, metalness: 0.0 })
  );
  const shoeAccentMat = track(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color(PRESET_APPEARANCES.host.shoeAccentHex),
      roughness: 0.42,
      metalness: 0.1,
    })
  );
  const shoeSoleMat = track(
    new THREE.MeshStandardMaterial({ color: 0x1b1e32, roughness: 0.78, metalness: 0.05 })
  );

  const goldMat = track(
    new THREE.MeshPhysicalMaterial({
      color: 0xf5b82e,
      metalness: 0.92,
      roughness: 0.18,
      clearcoat: 0.3,
    })
  );
  const silverMat = track(
    new THREE.MeshPhysicalMaterial({
      color: 0xe2e8f0,
      metalness: 0.94,
      roughness: 0.18,
    })
  );
  const whiteCottonMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xf1f5f9,
      bumpMap: fabricBumpTex,
      bumpScale: 0.004,
      roughness: 0.85,
      metalness: 0.0,
    })
  );

  const presetGroups: Record<CharacterPresetId, THREE.Group[]> = {
    host: [],
    indian: [],
    mythology: [],
    teacher: [],
    cop: [],
    comedy: [],
  };
  const registerPresetGroup = (preset: CharacterPresetId, g: THREE.Group) => {
    presetGroups[preset].push(g);
    return g;
  };

  // Root hierarchy anchored flush at y = 0
  const root = new THREE.Group();
  const bodyGroup = new THREE.Group();
  root.add(bodyGroup);

  // ================= LEGS & STYLIZED SNEAKERS =================
  const legGeo = track(new THREE.CapsuleGeometry(0.092, 0.44, 10, 20));
  const createLegWithShoe = (side: 'left' | 'right') => {
    const dir = side === 'left' ? 1 : -1;
    const legGroup = new THREE.Group();
    legGroup.position.set(dir * 0.138, 0, 0);

    const legMesh = new THREE.Mesh(legGeo, pantsMat);
    legMesh.position.set(0, 0.43, 0);
    legMesh.castShadow = true;
    legMesh.receiveShadow = true;
    legGroup.add(legMesh);

    const shoe = new THREE.Group();
    shoe.position.set(0, 0, 0.045);

    const soleGeo = track(new THREE.BoxGeometry(0.17, 0.048, 0.295));
    const sole = new THREE.Mesh(soleGeo, shoeSoleMat);
    sole.position.set(0, 0.024, 0.0);
    sole.castShadow = true;
    sole.receiveShadow = true;
    shoe.add(sole);

    const midSoleGeo = track(new THREE.BoxGeometry(0.168, 0.036, 0.29));
    const midSole = new THREE.Mesh(midSoleGeo, shoeWhiteMat);
    midSole.position.set(0, 0.062, 0.0);
    shoe.add(midSole);

    const upperGeo = track(new THREE.CapsuleGeometry(0.075, 0.145, 8, 16));
    upperGeo.rotateX(Math.PI * 0.5);
    const upper = new THREE.Mesh(upperGeo, shoeWhiteMat);
    upper.scale.set(1.04, 0.85, 1.0);
    upper.position.set(0, 0.095, 0.01);
    upper.castShadow = true;
    shoe.add(upper);

    const accentGeo = track(new THREE.BoxGeometry(0.172, 0.028, 0.12));
    const accent = new THREE.Mesh(accentGeo, shoeAccentMat);
    accent.position.set(0, 0.09, -0.02);
    shoe.add(accent);

    const collarGeo = track(new THREE.TorusGeometry(0.066, 0.024, 10, 20));
    collarGeo.rotateX(Math.PI * 0.5);
    const collar = new THREE.Mesh(collarGeo, shoeAccentMat);
    collar.position.set(0, 0.14, -0.06);
    shoe.add(collar);

    legGroup.add(shoe);
    return legGroup;
  };
  bodyGroup.add(createLegWithShoe('left'));
  bodyGroup.add(createLegWithShoe('right'));

  // ================= PELVIS =================
  const pelvisGeo = track(new THREE.SphereGeometry(0.245, 28, 20));
  pelvisGeo.scale(1.08, 0.65, 0.82);
  const pelvis = new THREE.Mesh(pelvisGeo, pantsMat);
  pelvis.position.set(0, 0.72, 0);
  pelvis.castShadow = true;
  pelvis.receiveShadow = true;
  bodyGroup.add(pelvis);

  // ================= TORSO GROUP =================
  const torsoGroup = new THREE.Group();
  torsoGroup.position.set(0, 1.08, 0);
  bodyGroup.add(torsoGroup);

  const torsoGeo = track(createTorsoGeometry());
  const torsoMesh = new THREE.Mesh(torsoGeo, torsoMat);
  torsoMesh.castShadow = true;
  torsoMesh.receiveShadow = true;
  torsoGroup.add(torsoMesh);

  // Ribbed bottom hem around waist
  const hemGeo = track(new THREE.TorusGeometry(0.252, 0.044, 12, 32));
  hemGeo.rotateX(Math.PI * 0.5);
  hemGeo.scale(1.06, 1.0, 0.81);
  const hemMesh = new THREE.Mesh(hemGeo, cuffMat);
  hemMesh.position.set(0, -0.32, 0);
  hemMesh.castShadow = true;
  torsoGroup.add(hemMesh);

  // ================= PRESET TORSO WARDROBE DETAILS =================

  // 1. HOST HOODIE (Cozy collar hood, curved TALK3D chest decal, drawstrings CLEAR of logo, beveled pocket)
  const hostTorsoGroup = registerPresetGroup('host', new THREE.Group());
  torsoGroup.add(hostTorsoGroup);

  const hoodCollarGeo = track(new THREE.TorusGeometry(0.195, 0.078, 18, 36));
  hoodCollarGeo.rotateX(Math.PI * 0.5 + 0.16);
  hoodCollarGeo.scale(1.08, 1.0, 0.94);
  const hoodCollar = new THREE.Mesh(hoodCollarGeo, torsoMat);
  hoodCollar.position.set(0, 0.30, -0.025);
  hoodCollar.castShadow = true;
  hostTorsoGroup.add(hoodCollar);

  // Beveled curved kangaroo pocket sitting cleanly PROUD of hoodie belly (zero cutout!)
  const pocketGeo = track(createKangarooPocketGeometry());
  const pocket = new THREE.Mesh(pocketGeo, cuffMat);
  pocket.position.set(0, -0.175, 0.220);
  hostTorsoGroup.add(pocket);

  // White drawstrings placed cleanly ABOVE logo
  [-1, 1].forEach((dir) => {
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(dir * 0.112, 0.27, 0.19),
      new THREE.Vector3(dir * 0.126, 0.19, 0.240),
      new THREE.Vector3(dir * 0.124, 0.125, 0.244),
    ]);
    const cordGeo = track(new THREE.TubeGeometry(curve, 12, 0.0085, 8, false));
    const cord = new THREE.Mesh(cordGeo, whiteCottonMat);
    cord.castShadow = true;
    hostTorsoGroup.add(cord);

    const agletGeo = track(new THREE.CylinderGeometry(0.0095, 0.0095, 0.024, 10));
    const aglet = new THREE.Mesh(agletGeo, silverMat);
    aglet.position.set(dir * 0.124, 0.115, 0.244);
    hostTorsoGroup.add(aglet);
  });

  // Curved TALK3D glowing logo decal centered cleanly on chest
  const logoGeo = track(new THREE.PlaneGeometry(0.255, 0.128, 10, 1));
  const lPos = logoGeo.attributes.position;
  for (let i = 0; i < lPos.count; i++) {
    const x = lPos.getX(i);
    lPos.setZ(i, -x * x * 1.35);
  }
  logoGeo.computeVertexNormals();
  const logoMat = track(
    new THREE.MeshBasicMaterial({
      map: talk3dLogoTex,
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
    })
  );
  const logoMesh = new THREE.Mesh(logoGeo, logoMat);
  logoMesh.position.set(0, 0.072, 0.262);
  logoMesh.rotation.x = -0.06;
  hostTorsoGroup.add(logoMesh);

  // 2. INDIAN FEMALE SAREE, PALLU DRAPE, NECKLACE
  const indianTorsoGroup = registerPresetGroup('indian', new THREE.Group());
  torsoGroup.add(indianTorsoGroup);

  const sareeMat = track(
    new THREE.MeshPhysicalMaterial({
      map: sareeBorderTex,
      bumpMap: fabricBumpTex,
      bumpScale: 0.005,
      roughness: 0.52,
      metalness: 0.18,
      sheen: 0.85,
      sheenRoughness: 0.4,
      sheenColor: new THREE.Color('#fde68a'),
    })
  );

  const palluCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.24, -0.32, 0.19),
    new THREE.Vector3(-0.08, -0.05, 0.255),
    new THREE.Vector3(0.08, 0.18, 0.22),
    new THREE.Vector3(0.16, 0.34, 0.02),
    new THREE.Vector3(0.16, 0.22, -0.20),
    new THREE.Vector3(0.02, -0.08, -0.23),
  ]);
  const palluGeo = track(new THREE.TubeGeometry(palluCurve, 32, 0.11, 14, false));
  palluGeo.scale(1.0, 1.0, 0.42);
  const pallu = new THREE.Mesh(palluGeo, sareeMat);
  pallu.position.z = 0.02;
  pallu.castShadow = true;
  indianTorsoGroup.add(pallu);

  const skirtGeo = track(new THREE.CylinderGeometry(0.275, 0.34, 0.72, 32));
  const skirt = new THREE.Mesh(skirtGeo, sareeMat);
  skirt.scale.set(1.05, 1.0, 0.85);
  skirt.position.set(0, -0.68, 0);
  skirt.castShadow = true;
  indianTorsoGroup.add(skirt);

  const neckChainGeo = track(new THREE.TorusGeometry(0.168, 0.015, 12, 36, Math.PI * 1.1));
  const neckChain = new THREE.Mesh(neckChainGeo, goldMat);
  neckChain.position.set(0, 0.32, 0.045);
  neckChain.rotation.set(Math.PI * 0.62, 0, Math.PI * 0.95);
  indianTorsoGroup.add(neckChain);

  const pendantGeo = track(new THREE.OctahedronGeometry(0.028, 0));
  pendantGeo.scale(1.0, 1.25, 0.5);
  const pendant = new THREE.Mesh(pendantGeo, goldMat);
  pendant.position.set(0, 0.21, 0.222);
  indianTorsoGroup.add(pendant);

  // 3. MYTHOLOGY SAFFRON DRAPE, RUDRAKSHA MALA & QUIVER
  const mythTorsoGroup = registerPresetGroup('mythology', new THREE.Group());
  torsoGroup.add(mythTorsoGroup);

  const saffronMat = track(
    new THREE.MeshPhysicalMaterial({
      color: 0xea580c,
      bumpMap: fabricBumpTex,
      bumpScale: 0.006,
      roughness: 0.78,
      metalness: 0.0,
      sheen: 0.6,
      sheenColor: new THREE.Color('#fdba74'),
    })
  );

  const sashCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.24, -0.25, 0.21),
    new THREE.Vector3(-0.08, -0.02, 0.26),
    new THREE.Vector3(0.09, 0.22, 0.21),
    new THREE.Vector3(0.18, 0.35, 0.0),
    new THREE.Vector3(0.18, 0.14, -0.22),
    new THREE.Vector3(-0.05, -0.25, -0.22),
  ]);
  const sashGeo = track(new THREE.TubeGeometry(sashCurve, 28, 0.092, 12, false));
  const sash = new THREE.Mesh(sashGeo, saffronMat);
  sash.castShadow = true;
  mythTorsoGroup.add(sash);

  const dhotiGeo = track(new THREE.CylinderGeometry(0.27, 0.32, 0.44, 28));
  const dhoti = new THREE.Mesh(dhotiGeo, saffronMat);
  dhoti.scale.set(1.06, 1.0, 0.84);
  dhoti.position.set(0, -0.50, 0);
  mythTorsoGroup.add(dhoti);

  const beadMat = track(
    new THREE.MeshStandardMaterial({ color: 0x5c2d16, roughness: 0.78, metalness: 0.05 })
  );
  const beadGeo = track(new THREE.SphereGeometry(0.022, 12, 10));
  const beadCount = 26;
  const mala = new THREE.InstancedMesh(beadGeo, beadMat, beadCount);
  const dummy = new THREE.Object3D();
  for (let i = 0; i < beadCount; i++) {
    const t = i / beadCount;
    const angle = t * Math.PI * 2;
    const bx = Math.sin(angle) * 0.19;
    const by = 0.16 + Math.cos(angle) * 0.19;
    const bz =
      Math.cos(angle) < 0
        ? 0.25 - Math.abs(Math.sin(angle)) * 0.03
        : -0.17 + (1 - Math.cos(angle)) * 0.16;
    dummy.position.set(bx, by, bz);
    dummy.scale.setScalar(0.92 + (i % 3) * 0.08);
    dummy.updateMatrix();
    mala.setMatrixAt(i, dummy.matrix);
  }
  mala.instanceMatrix.needsUpdate = true;
  mala.computeBoundingSphere();
  mythTorsoGroup.add(mala);

  const quiverGroup = new THREE.Group();
  quiverGroup.position.set(-0.22, 0.26, -0.23);
  quiverGroup.rotation.set(-0.18, 0.0, -0.45);
  const quiverMat = track(
    new THREE.MeshStandardMaterial({ color: 0x6b3a1d, roughness: 0.7, metalness: 0.08 })
  );
  const qCylGeo = track(new THREE.CylinderGeometry(0.075, 0.055, 0.56, 18));
  const qCyl = new THREE.Mesh(qCylGeo, quiverMat);
  qCyl.castShadow = true;
  quiverGroup.add(qCyl);

  const qRimGeo = track(new THREE.TorusGeometry(0.076, 0.012, 10, 20));
  qRimGeo.rotateX(Math.PI * 0.5);
  const qRim = new THREE.Mesh(qRimGeo, goldMat);
  qRim.position.y = 0.28;
  quiverGroup.add(qRim);

  const arrowShaftMat = track(new THREE.MeshStandardMaterial({ color: 0xb07d4f, roughness: 0.65 }));
  const featherMat = track(
    new THREE.MeshStandardMaterial({ color: 0xfef3c7, roughness: 0.85, side: THREE.DoubleSide })
  );
  const shaftGeo = track(new THREE.CylinderGeometry(0.008, 0.008, 0.34, 8));
  const finGeo = track(new THREE.PlaneGeometry(0.042, 0.11));
  [-0.032, 0.0, 0.032, 0.016].forEach((ox, idx) => {
    const oz = idx === 3 ? 0.025 : -0.012 * (idx - 1);
    const shaft = new THREE.Mesh(shaftGeo, arrowShaftMat);
    shaft.position.set(ox, 0.35 + idx * 0.022, oz);
    quiverGroup.add(shaft);
    const fin1 = new THREE.Mesh(finGeo, featherMat);
    fin1.position.set(ox, 0.48 + idx * 0.022, oz);
    fin1.rotation.y = idx * 0.6;
    quiverGroup.add(fin1);
    const fin2 = new THREE.Mesh(finGeo, featherMat);
    fin2.position.set(ox, 0.48 + idx * 0.022, oz);
    fin2.rotation.y = idx * 0.6 + Math.PI * 0.5;
    quiverGroup.add(fin2);
  });
  mythTorsoGroup.add(quiverGroup);

  // 4. TEACHER LAB COAT, SHIRT, TIE & POCKET PENS
  const teacherTorsoGroup = registerPresetGroup('teacher', new THREE.Group());
  torsoGroup.add(teacherTorsoGroup);

  const shirtBlueMat = track(new THREE.MeshStandardMaterial({ color: 0x38bdf8, roughness: 0.72 }));
  const tieMat = track(new THREE.MeshStandardMaterial({ color: 0x1e3a8a, roughness: 0.55 }));
  const vShirtGeo = track(new THREE.ConeGeometry(0.145, 0.42, 16));
  vShirtGeo.rotateX(Math.PI);
  const vShirt = new THREE.Mesh(vShirtGeo, shirtBlueMat);
  vShirt.scale.set(1.0, 1.0, 0.42);
  vShirt.position.set(0, 0.16, 0.21);
  teacherTorsoGroup.add(vShirt);

  const tieKnotGeo = track(new THREE.OctahedronGeometry(0.028, 0));
  const tieKnot = new THREE.Mesh(tieKnotGeo, tieMat);
  tieKnot.position.set(0, 0.25, 0.245);
  teacherTorsoGroup.add(tieKnot);

  const tieBodyGeo = track(new THREE.BoxGeometry(0.045, 0.24, 0.015));
  const tieBody = new THREE.Mesh(tieBodyGeo, tieMat);
  tieBody.position.set(0, 0.11, 0.246);
  teacherTorsoGroup.add(tieBody);

  [-1, 1].forEach((dir) => {
    const lapelGeo = track(new THREE.BoxGeometry(0.085, 0.32, 0.03));
    const lapel = new THREE.Mesh(lapelGeo, whiteCottonMat);
    lapel.position.set(dir * 0.11, 0.18, 0.23);
    lapel.rotation.z = dir * 0.3;
    teacherTorsoGroup.add(lapel);
  });

  const coatTailGeo = track(new THREE.CylinderGeometry(0.285, 0.315, 0.32, 28));
  const coatTail = new THREE.Mesh(coatTailGeo, whiteCottonMat);
  coatTail.scale.set(1.07, 1.0, 0.8);
  coatTail.position.set(0, -0.46, 0);
  teacherTorsoGroup.add(coatTail);

  const tPocketGeo = track(new THREE.BoxGeometry(0.095, 0.08, 0.02));
  const tPocket = new THREE.Mesh(tPocketGeo, cuffMat);
  tPocket.position.set(0.14, 0.08, 0.242);
  teacherTorsoGroup.add(tPocket);
  [0xef4444, 0x0ea5e9].forEach((col, i) => {
    const penMat = track(
      new THREE.MeshStandardMaterial({ color: col, roughness: 0.35, metalness: 0.2 })
    );
    const penGeo = track(new THREE.CylinderGeometry(0.008, 0.008, 0.075, 8));
    const pen = new THREE.Mesh(penGeo, penMat);
    pen.position.set(0.125 + i * 0.024, 0.125, 0.248);
    pen.rotation.z = (i - 0.5) * 0.12;
    teacherTorsoGroup.add(pen);
  });

  // 5. COP UNIFORM DETAILS
  const copTorsoGroup = registerPresetGroup('cop', new THREE.Group());
  torsoGroup.add(copTorsoGroup);

  const leatherMat = track(
    new THREE.MeshStandardMaterial({ color: 0x3b2314, roughness: 0.35, metalness: 0.12 })
  );
  const beltGeo = track(new THREE.TorusGeometry(0.258, 0.032, 10, 32));
  beltGeo.rotateX(Math.PI * 0.5);
  beltGeo.scale(1.06, 1.0, 0.81);
  const belt = new THREE.Mesh(beltGeo, leatherMat);
  belt.position.set(0, -0.27, 0);
  copTorsoGroup.add(belt);

  const buckleGeo = track(new THREE.BoxGeometry(0.085, 0.068, 0.03));
  const buckle = new THREE.Mesh(buckleGeo, goldMat);
  buckle.position.set(0, -0.27, 0.228);
  copTorsoGroup.add(buckle);

  const starGeo = track(new THREE.OctahedronGeometry(0.015, 0));
  [-1, 1].forEach((dir) => {
    const epGeo = track(new THREE.BoxGeometry(0.14, 0.025, 0.065));
    const ep = new THREE.Mesh(epGeo, cuffMat);
    ep.position.set(dir * 0.22, 0.33, 0);
    ep.rotation.z = dir * -0.22;
    copTorsoGroup.add(ep);

    [-0.036, 0.0, 0.036].forEach((sx) => {
      const star = new THREE.Mesh(starGeo, goldMat);
      star.position.set(dir * 0.22 + sx * 0.9, 0.35, 0);
      copTorsoGroup.add(star);
    });
  });

  [-0.125, 0.125].forEach((px) => {
    const cPocketGeo = track(new THREE.BoxGeometry(0.11, 0.11, 0.025));
    const cPocket = new THREE.Mesh(cPocketGeo, cuffMat);
    cPocket.position.set(px, 0.09, 0.24);
    copTorsoGroup.add(cPocket);
  });

  const plateGeo = track(new THREE.PlaneGeometry(0.11, 0.031));
  const plateMat = track(
    new THREE.MeshBasicMaterial({ map: policeNameTex, polygonOffset: true, polygonOffsetFactor: -1 })
  );
  const plate = new THREE.Mesh(plateGeo, plateMat);
  plate.position.set(-0.125, 0.165, 0.254);
  copTorsoGroup.add(plate);

  [-1, 1].forEach((dir) => {
    const colGeo = track(new THREE.BoxGeometry(0.09, 0.06, 0.05));
    const col = new THREE.Mesh(colGeo, cuffMat);
    col.position.set(dir * 0.085, 0.33, 0.12);
    col.rotation.set(0.3, dir * 0.45, dir * -0.35);
    copTorsoGroup.add(col);
  });

  // 6. COMEDY COLORBLOCK HOODIE
  const comedyTorsoGroup = registerPresetGroup('comedy', new THREE.Group());
  torsoGroup.add(comedyTorsoGroup);

  const royalBlueMat = track(
    new THREE.MeshPhysicalMaterial({
      color: 0x2563eb,
      bumpMap: fabricBumpTex,
      bumpScale: 0.005,
      roughness: 0.88,
      sheen: 0.45,
      sheenColor: new THREE.Color('#60a5fa'),
    })
  );
  const cHood = new THREE.Mesh(hoodCollarGeo, royalBlueMat);
  cHood.position.set(0, 0.30, -0.025);
  comedyTorsoGroup.add(cHood);

  const cPocket = new THREE.Mesh(pocketGeo, royalBlueMat);
  cPocket.position.set(0, -0.175, 0.220);
  comedyTorsoGroup.add(cPocket);

  [-1, 1].forEach((dir) => {
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(dir * 0.08, 0.26, 0.19),
      new THREE.Vector3(dir * 0.09, 0.16, 0.24),
      new THREE.Vector3(dir * 0.085, 0.07, 0.242),
    ]);
    const cordGeo = track(new THREE.TubeGeometry(curve, 12, 0.009, 8, false));
    const cord = new THREE.Mesh(cordGeo, whiteCottonMat);
    comedyTorsoGroup.add(cord);
  });

  // ================= BLENDED SMOOTH ARMS & HANDS =================
  const upperArmGeo = track(new THREE.CapsuleGeometry(0.082, 0.21, 10, 20));
  const forearmGeo = track(new THREE.CapsuleGeometry(0.070, 0.19, 10, 20));
  const cuffRingGeo = track(new THREE.TorusGeometry(0.064, 0.020, 10, 20));
  cuffRingGeo.rotateX(Math.PI * 0.5);

  const createArm = (side: 'left' | 'right') => {
    const dir = side === 'left' ? 1 : -1;
    const shoulder = new THREE.Group();
    // Tucked smoothly inside the rounded hoodie torso silhouette (no exposed floating ball!)
    shoulder.position.set(dir * 0.275, 0.225, 0);

    const upperArm = new THREE.Mesh(upperArmGeo, sleeveMat);
    upperArm.position.set(dir * 0.012, -0.125, 0);
    upperArm.castShadow = true;
    shoulder.add(upperArm);

    const elbow = new THREE.Group();
    elbow.position.set(dir * 0.015, -0.265, 0);
    shoulder.add(elbow);

    const forearm = new THREE.Mesh(forearmGeo, sleeveMat);
    forearm.position.set(0, -0.115, 0);
    forearm.castShadow = true;
    elbow.add(forearm);

    const cuff = new THREE.Mesh(cuffRingGeo, cuffMat);
    cuff.position.set(0, -0.198, 0);
    elbow.add(cuff);

    const hand = createStylizedHand(side, skinBodyMat);
    hand.root.position.set(0, -0.245, 0);
    hand.root.rotation.x = Math.PI;
    elbow.add(hand.root);

    torsoGroup.add(shoulder);
    return { shoulder, elbow, hand };
  };

  const leftArm = createArm('left');
  const rightArm = createArm('right');

  // ================= NECK & HEAD GROUP =================
  const neckGroup = new THREE.Group();
  neckGroup.position.set(0, 0.34, 0);
  torsoGroup.add(neckGroup);

  const neckGeo = track(new THREE.CylinderGeometry(0.092, 0.118, 0.16, 24));
  const neckMesh = new THREE.Mesh(neckGeo, skinBodyMat);
  neckMesh.position.set(0, 0.06, 0);
  neckMesh.castShadow = true;
  neckGroup.add(neckMesh);

  const headGroup = new THREE.Group();
  headGroup.position.set(0, 0.31, 0.01);
  neckGroup.add(headGroup);

  const headGeo = track(createPixarHeadGeometry());
  const headMesh = new THREE.Mesh(headGeo, skinMat);
  headMesh.castShadow = true;
  headMesh.receiveShadow = true;
  headGroup.add(headMesh);

  // Soft sculpted ears
  const earGeo = track(new THREE.SphereGeometry(0.066, 20, 16));
  earGeo.scale(0.45, 1.0, 0.72);
  const innerEarGeo = track(new THREE.SphereGeometry(0.038, 14, 12));
  innerEarGeo.scale(0.35, 0.82, 0.58);
  const innerEarMat = track(
    new THREE.MeshStandardMaterial({ color: 0xbd6e58, roughness: 0.72 })
  );

  [-1, 1].forEach((dir) => {
    const earGroup = new THREE.Group();
    earGroup.position.set(dir * 0.298, 0.008, -0.004);
    earGroup.rotation.z = dir * -0.14;
    earGroup.rotation.y = dir * 0.24;

    const outer = new THREE.Mesh(earGeo, skinBodyMat);
    outer.castShadow = true;
    earGroup.add(outer);

    const inner = new THREE.Mesh(innerEarGeo, innerEarMat);
    inner.position.set(dir * 0.013, 0.0, 0.014);
    earGroup.add(inner);

    headGroup.add(earGroup);
  });

  // Cute softly upturned Pixar button nose (slightly narrower & sculpted)
  const noseGroup = new THREE.Group();
  noseGroup.position.set(0, -0.042, 0.304);
  const noseTipGeo = track(new THREE.SphereGeometry(0.038, 24, 20));
  noseTipGeo.scale(1.04, 0.80, 0.96);
  const noseTip = new THREE.Mesh(noseTipGeo, skinBodyMat);
  noseTip.castShadow = true;
  noseGroup.add(noseTip);

  const noseBridgeGeo = track(new THREE.CapsuleGeometry(0.019, 0.046, 6, 12));
  const noseBridge = new THREE.Mesh(noseBridgeGeo, skinBodyMat);
  noseBridge.position.set(0, 0.032, -0.018);
  noseBridge.rotation.x = -0.35;
  noseGroup.add(noseBridge);
  headGroup.add(noseGroup);

  // ================= BIG BRIGHT WIDE-OPEN PIXAR EYES =================
  const eyeBallGeo = track(new THREE.SphereGeometry(0.078, 40, 32));
  // Rotate so (u=0.5, v=0.5) faces directly +Z!
  eyeBallGeo.rotateY(-Math.PI * 0.5);

  const upperLidGeo = track(
    new THREE.SphereGeometry(0.0825, 32, 18, 0, Math.PI * 2, 0, Math.PI * 0.50)
  );
  const lowerLidGeo = track(
    new THREE.SphereGeometry(0.082, 32, 16, 0, Math.PI * 2, Math.PI * 0.52, Math.PI * 0.48)
  );
  const lashArcGeo = track(new THREE.TorusGeometry(0.0805, 0.0068, 8, 28, Math.PI * 0.78));

  const createEyeUnit = (side: 'left' | 'right') => {
    const dir = side === 'left' ? 1 : -1;
    const socket = new THREE.Group();
    socket.position.set(dir * 0.108, 0.042, 0.224);

    const eyePivot = new THREE.Group();
    const eyeBall = new THREE.Mesh(eyeBallGeo, eyeMat);
    eyePivot.add(eyeBall);
    socket.add(eyePivot);

    // Upper eyelid tilted cleanly UP behind brow; thin dark lash hugs the eye arch!
    const upperLid = new THREE.Group();
    const uLidMesh = new THREE.Mesh(upperLidGeo, skinBodyMat);
    upperLid.add(uLidMesh);

    const lash = new THREE.Mesh(lashArcGeo, lashMat);
    lash.rotation.set(Math.PI * 0.5, 0, Math.PI * 0.11);
    lash.position.set(0, -0.006, 0.004);
    upperLid.add(lash);
    upperLid.rotation.x = -1.28;
    socket.add(upperLid);

    // Lower eyelid tucked cleanly below eye
    const lowerLid = new THREE.Group();
    const lLidMesh = new THREE.Mesh(lowerLidGeo, skinBodyMat);
    lowerLid.add(lLidMesh);
    lowerLid.rotation.x = 0.92;
    socket.add(lowerLid);

    headGroup.add(socket);
    return { socket, eyePivot, upperLid, lowerLid, lash };
  };

  const leftEye = createEyeUnit('left');
  const rightEye = createEyeUnit('right');

  // ================= SCULPTED EXPRESSIVE EYEBROWS =================
  const browGeo = track(createEyebrowGeometry(0.125, 0.032, 0.025));
  const createBrow = (side: 'left' | 'right') => {
    const dir = side === 'left' ? 1 : -1;
    const group = new THREE.Group();
    group.position.set(dir * 0.112, 0.155, 0.285);
    const mesh = new THREE.Mesh(browGeo, hairMat);
    if (side === 'right') mesh.scale.x = -1;
    mesh.castShadow = true;
    group.add(mesh);
    headGroup.add(group);
    return group;
  };
  const leftBrow = createBrow('left');
  const rightBrow = createBrow('right');

  // ================= SEAMLESS COHESIVE D-SMILE MOUTH RIG =================
  const mouthGroup = new THREE.Group();
  mouthGroup.position.set(0, -0.148, 0.280);
  headGroup.add(mouthGroup);

  const mouthCavityGroup = new THREE.Group();
  mouthGroup.add(mouthCavityGroup);

  const cavityMat = track(
    new THREE.MeshStandardMaterial({ color: 0x45121e, roughness: 0.9, metalness: 0.0 })
  );
  const teethMat = track(
    new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      roughness: 0.14,
      clearcoat: 0.7,
    })
  );
  const tongueMat = track(
    new THREE.MeshStandardMaterial({ color: 0xe36b73, roughness: 0.55 })
  );

  const cavityGeo = track(createSmileCavityGeometry());
  const cavityMesh = new THREE.Mesh(cavityGeo, cavityMat);
  mouthCavityGroup.add(cavityMesh);

  const teethGeo = track(createUpperTeethGeometry());
  const upperTeethMesh = new THREE.Mesh(teethGeo, teethMat);
  upperTeethMesh.position.z = 0.004;
  mouthCavityGroup.add(upperTeethMesh);

  const tongueGeo = track(createTongueGeometry());
  const tongueMesh = new THREE.Mesh(tongueGeo, tongueMat);
  tongueMesh.position.z = 0.004;
  mouthCavityGroup.add(tongueMesh);

  // Subtle closed lip curve used for Thinking / Sad closed-mouth poses
  const closedCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.075, 0.006, -0.006),
    new THREE.Vector3(0.0, -0.012, 0.012),
    new THREE.Vector3(0.075, 0.006, -0.006),
  ]);
  const closedGeo = track(new THREE.TubeGeometry(closedCurve, 18, 0.011, 10, false));
  const closedMouthLine = new THREE.Mesh(closedGeo, lipMat);
  mouthGroup.add(closedMouthLine);

  // ================= PRESET HAIRSTYLES (ZERO FOREHEAD MASKING!) =================

  /**
   * Clean back/crown hair cap tilted BACKWARD so the front hairline stays cleanly
   * ABOVE the forehead (never clipping across eyebrows or eyes!).
   */
  const makeBackHairCap = (mat: THREE.Material) => {
    const capGeo = track(
      new THREE.SphereGeometry(0.324, 40, 28, 0, Math.PI * 2, 0, Math.PI * 0.45)
    );
    const cap = new THREE.Mesh(capGeo, mat);
    cap.scale.set(0.98, 1.03, 0.99);
    cap.rotation.x = -0.52; // tilts back cleanly behind the forehead!
    cap.position.set(0, 0.055, -0.048);
    cap.castShadow = true;
    return cap;
  };

  // --- 1. HOST / CREATOR: Dense Lush Curly Dark-Espresso Pixar Hair (ZERO visible cap edge!) ---
  const hostHair = registerPresetGroup('host', new THREE.Group());
  hostHair.add(makeBackHairCap(hairMat));

  // Soft overlapping curly volume puffs tucked across crown & temples so zero gaps appear
  const hostCurlPuffs: Array<[number, number, number, number, number, number]> = [
    [0.0, 0.34, 0.03, 0.15, 0.11, 0.14],
    [-0.13, 0.32, 0.08, 0.13, 0.11, 0.13],
    [0.13, 0.32, 0.08, 0.13, 0.11, 0.13],
    [-0.22, 0.25, 0.04, 0.12, 0.11, 0.12],
    [0.22, 0.25, 0.04, 0.12, 0.11, 0.12],
    [-0.14, 0.29, -0.09, 0.14, 0.12, 0.13],
    [0.14, 0.29, -0.09, 0.14, 0.12, 0.13],
    [0.0, 0.28, -0.17, 0.16, 0.13, 0.14],
    [-0.08, 0.27, 0.17, 0.11, 0.08, 0.10],
    [0.08, 0.27, 0.17, 0.11, 0.08, 0.10],
    [-0.19, 0.25, 0.14, 0.10, 0.08, 0.10],
    [0.19, 0.25, 0.14, 0.10, 0.08, 0.10],
  ];
  const curlPuffGeo = track(new THREE.SphereGeometry(1, 20, 16));
  hostCurlPuffs.forEach(([x, y, z, sx, sy, sz]) => {
    const p = new THREE.Mesh(curlPuffGeo, hairMat);
    p.position.set(x, y, z);
    p.scale.set(sx, sy, sz);
    p.castShadow = true;
    hostHair.add(p);
  });

  const lockSpecs: Array<[Array<[number, number, number]>, number, number]> = [
    // Sweeping front-left lush curly bangs hiding cap edge completely
    [[[0.01, 0.27, 0.18], [-0.08, 0.34, 0.26], [-0.20, 0.28, 0.26], [-0.28, 0.18, 0.19]], 0.096, 0.044],
    [[[-0.02, 0.30, 0.14], [-0.10, 0.42, 0.22], [-0.22, 0.39, 0.22], [-0.30, 0.27, 0.16]], 0.106, 0.046],
    [[[0.02, 0.32, 0.10], [0.11, 0.43, 0.18], [0.23, 0.37, 0.19], [0.30, 0.24, 0.14]], 0.102, 0.044],
    // Playful right sweeping bangs
    [[[0.01, 0.28, 0.19], [0.11, 0.31, 0.27], [0.22, 0.24, 0.23], [0.29, 0.14, 0.15]], 0.092, 0.040],
    [[[-0.04, 0.27, 0.21], [-0.12, 0.24, 0.29], [-0.20, 0.19, 0.27]], 0.072, 0.032],
    [[[0.06, 0.27, 0.21], [0.15, 0.23, 0.28], [0.21, 0.18, 0.25]], 0.068, 0.030],
    // Top bouncy curls
    [[[-0.10, 0.32, 0.02], [-0.18, 0.44, 0.06], [-0.26, 0.38, 0.12]], 0.098, 0.040],
    [[[0.05, 0.34, 0.0], [0.13, 0.46, 0.02], [0.22, 0.38, 0.08]], 0.098, 0.040],
    [[[-0.02, 0.34, -0.05], [0.02, 0.47, -0.01], [0.07, 0.40, 0.10]], 0.102, 0.040],
    // Side framing waves (leaving cute rounded ears slightly peeking!)
    [[[-0.22, 0.24, 0.05], [-0.32, 0.19, 0.08], [-0.31, 0.08, 0.06]], 0.080, 0.034],
    [[[-0.24, 0.21, -0.07], [-0.34, 0.13, -0.06], [-0.32, 0.0, -0.07]], 0.088, 0.036],
    [[[-0.18, 0.25, -0.16], [-0.30, 0.17, -0.21], [-0.30, 0.02, -0.21]], 0.095, 0.040],
    [[[0.22, 0.24, 0.05], [0.32, 0.19, 0.08], [0.31, 0.08, 0.06]], 0.080, 0.034],
    [[[0.24, 0.21, -0.07], [0.34, 0.13, -0.06], [0.32, 0.0, -0.07]], 0.088, 0.036],
    [[[0.18, 0.25, -0.16], [0.30, 0.17, -0.21], [0.30, 0.02, -0.21]], 0.095, 0.040],
    // Full back wavy silhouette
    [[[-0.12, 0.24, -0.20], [-0.16, 0.09, -0.32], [-0.14, -0.10, -0.29]], 0.104, 0.042],
    [[[0.0, 0.26, -0.22], [0.0, 0.07, -0.34], [0.0, -0.11, -0.29]], 0.112, 0.044],
    [[[0.12, 0.24, -0.20], [0.16, 0.09, -0.32], [0.14, -0.10, -0.29]], 0.104, 0.042],
  ];

  lockSpecs.forEach(([pts, w0, w1]) => {
    const geo = track(
      createSculptedHairLock(
        pts.map((p) => new THREE.Vector3(p[0], p[1], p[2])),
        w0,
        w1,
        0.72,
        18,
        12
      )
    );
    const lock = new THREE.Mesh(geo, hairMat);
    lock.castShadow = true;
    hostHair.add(lock);
  });
  headGroup.add(hostHair);

  // --- 2. INDIAN FEMALE: Long Flowing Parted Waves, Bindi & Gold Jhumkas ---
  const indianHair = registerPresetGroup('indian', new THREE.Group());
  indianHair.add(makeBackHairCap(hairMat));

  const longLocks: Array<[Array<[number, number, number]>, number, number]> = [
    [[[0.0, 0.34, 0.10], [-0.16, 0.30, 0.18], [-0.31, 0.10, 0.14], [-0.33, -0.24, 0.09], [-0.29, -0.52, 0.05]], 0.098, 0.044],
    [[[0.0, 0.34, 0.10], [0.16, 0.30, 0.18], [0.31, 0.10, 0.14], [0.33, -0.24, 0.09], [0.29, -0.52, 0.05]], 0.098, 0.044],
    [[[-0.12, 0.30, -0.04], [-0.30, 0.16, -0.08], [-0.36, -0.18, -0.12], [-0.32, -0.55, -0.12]], 0.108, 0.048],
    [[[0.12, 0.30, -0.04], [0.30, 0.16, -0.08], [0.36, -0.18, -0.12], [0.32, -0.55, -0.12]], 0.108, 0.048],
    [[[-0.14, 0.24, -0.20], [-0.18, -0.06, -0.32], [-0.18, -0.42, -0.28]], 0.12, 0.055],
    [[[0.0, 0.26, -0.22], [0.0, -0.08, -0.34], [0.0, -0.46, -0.29]], 0.13, 0.058],
    [[[0.14, 0.24, -0.20], [0.18, -0.06, -0.32], [0.18, -0.42, -0.28]], 0.12, 0.055],
  ];
  longLocks.forEach(([pts, w0, w1]) => {
    const geo = track(
      createSculptedHairLock(
        pts.map((p) => new THREE.Vector3(p[0], p[1], p[2])),
        w0,
        w1,
        0.62,
        20,
        10
      )
    );
    const mesh = new THREE.Mesh(geo, hairMat);
    mesh.castShadow = true;
    indianHair.add(mesh);
  });

  const bindiMat = track(
    new THREE.MeshBasicMaterial({ color: 0xdc2626, polygonOffset: true, polygonOffsetFactor: -1 })
  );
  const bindiGeo = track(new THREE.CircleGeometry(0.017, 20));
  const bindi = new THREE.Mesh(bindiGeo, bindiMat);
  bindi.position.set(0, 0.175, 0.284);
  bindi.rotation.x = -0.34;
  indianHair.add(bindi);

  const jhumkaGeo = track(createJhumkaGeometry());
  const jBeadGeo = track(new THREE.SphereGeometry(0.0085, 8, 8));
  [-1, 1].forEach((dir) => {
    const jGroup = new THREE.Group();
    jGroup.position.set(dir * 0.295, -0.075, -0.012);
    const bell = new THREE.Mesh(jhumkaGeo, goldMat);
    bell.position.y = -0.055;
    bell.castShadow = true;
    jGroup.add(bell);
    for (let k = 0; k < 6; k++) {
      const a = (k / 6) * Math.PI * 2;
      const bead = new THREE.Mesh(jBeadGeo, goldMat);
      bead.position.set(Math.cos(a) * 0.032, -0.062, Math.sin(a) * 0.032);
      jGroup.add(bead);
    }
    indianHair.add(jGroup);
  });
  headGroup.add(indianHair);

  // --- 3. MYTHOLOGY: Top-Knot Jata Bun & Sacred Tilak ---
  const mythHair = registerPresetGroup('mythology', new THREE.Group());
  mythHair.add(makeBackHairCap(hairMat));

  const bunGeo = track(new THREE.SphereGeometry(0.115, 24, 20));
  bunGeo.scale(1.0, 0.92, 1.0);
  const bun = new THREE.Mesh(bunGeo, hairMat);
  bun.position.set(0, 0.39, -0.04);
  bun.castShadow = true;
  mythHair.add(bun);

  const bunBandGeo = track(new THREE.TorusGeometry(0.088, 0.018, 10, 24));
  bunBandGeo.rotateX(Math.PI * 0.5);
  const bunBand = new THREE.Mesh(bunBandGeo, saffronMat);
  bunBand.position.set(0, 0.34, -0.04);
  mythHair.add(bunBand);

  [
    [[[-0.20, 0.24, -0.06], [-0.32, 0.06, -0.10], [-0.34, -0.22, -0.08], [-0.28, -0.44, -0.06]], 0.09, 0.038],
    [[[0.20, 0.24, -0.06], [0.32, 0.06, -0.10], [0.34, -0.22, -0.08], [0.28, -0.44, -0.06]], 0.09, 0.038],
    [[[-0.12, 0.26, -0.20], [-0.16, 0.02, -0.32], [-0.16, -0.38, -0.26]], 0.11, 0.046],
    [[[0.12, 0.26, -0.20], [0.16, 0.02, -0.32], [0.16, -0.38, -0.26]], 0.11, 0.046],
    [[[0.0, 0.28, -0.22], [0.0, -0.02, -0.35], [0.0, -0.42, -0.28]], 0.12, 0.05],
  ].forEach(([pts, w0, w1]) => {
    const geo = track(
      createSculptedHairLock(
        (pts as Array<[number, number, number]>).map((p) => new THREE.Vector3(p[0], p[1], p[2])),
        w0 as number,
        w1 as number,
        0.62,
        18,
        10
      )
    );
    mythHair.add(new THREE.Mesh(geo, hairMat));
  });

  const tilakGeo = track(new THREE.PlaneGeometry(0.068, 0.105));
  const tilakMat = track(
    new THREE.MeshBasicMaterial({
      map: tilakTex,
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    })
  );
  const tilak = new THREE.Mesh(tilakGeo, tilakMat);
  tilak.position.set(0, 0.195, 0.275);
  tilak.rotation.x = -0.44;
  mythHair.add(tilak);
  headGroup.add(mythHair);

  // --- 4. TEACHER: Fluffy White Hair, Mustache & Round Spectacles ---
  const teacherHair = registerPresetGroup('teacher', new THREE.Group());
  const whiteHairMat = track(
    new THREE.MeshPhysicalMaterial({
      color: 0xe6eaf2,
      bumpMap: hairBumpTex,
      bumpScale: 0.012,
      roughness: 0.78,
      sheen: 0.5,
      sheenColor: new THREE.Color('#ffffff'),
    })
  );
  const puffPositions: Array<[number, number, number, number]> = [
    [-0.28, 0.22, -0.05, 0.14],
    [0.28, 0.22, -0.05, 0.14],
    [-0.33, 0.10, -0.07, 0.13],
    [0.33, 0.10, -0.07, 0.13],
    [-0.24, 0.30, -0.10, 0.13],
    [0.24, 0.30, -0.10, 0.13],
    [0.0, 0.32, -0.15, 0.16],
    [-0.16, 0.20, -0.24, 0.14],
    [0.16, 0.20, -0.24, 0.14],
    [0.0, 0.14, -0.28, 0.15],
  ];
  const puffGeo = track(new THREE.SphereGeometry(1, 20, 16));
  puffPositions.forEach(([x, y, z, r]) => {
    const puff = new THREE.Mesh(puffGeo, whiteHairMat);
    puff.position.set(x, y, z);
    puff.scale.set(r * 1.15, r * 0.95, r * 1.0);
    puff.castShadow = true;
    teacherHair.add(puff);
  });

  const tStacheL = new THREE.Mesh(track(createMustacheWingGeometry(false, 0.042)), whiteHairMat);
  const tStacheR = new THREE.Mesh(track(createMustacheWingGeometry(true, 0.042)), whiteHairMat);
  tStacheL.position.set(0, -0.095, 0.295);
  tStacheR.position.set(0, -0.095, 0.295);
  teacherHair.add(tStacheL, tStacheR);

  const glassRimGeo = track(new THREE.TorusGeometry(0.092, 0.0085, 12, 32));
  const lensGeo = track(new THREE.CircleGeometry(0.088, 28));
  const lensMat = track(
    new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.14,
      roughness: 0.04,
      clearcoat: 1.0,
      depthWrite: false,
    })
  );
  [-1, 1].forEach((dir) => {
    const rim = new THREE.Mesh(glassRimGeo, silverMat);
    rim.position.set(dir * 0.108, 0.042, 0.312);
    teacherHair.add(rim);

    const lens = new THREE.Mesh(lensGeo, lensMat);
    lens.position.set(dir * 0.108, 0.042, 0.312);
    teacherHair.add(lens);

    const armGeo = track(new THREE.CylinderGeometry(0.005, 0.005, 0.32, 8));
    armGeo.rotateX(Math.PI * 0.5);
    const arm = new THREE.Mesh(armGeo, silverMat);
    arm.position.set(dir * 0.20, 0.048, 0.15);
    arm.rotation.y = dir * 0.26;
    teacherHair.add(arm);
  });
  const bridgeGeo = track(new THREE.TorusGeometry(0.024, 0.007, 8, 16, Math.PI));
  const bridge = new THREE.Mesh(bridgeGeo, silverMat);
  bridge.position.set(0, 0.048, 0.315);
  teacherHair.add(bridge);
  headGroup.add(teacherHair);

  // --- 5. COP: Peaked Khaki Officer Cap & Handlebar Mustache ---
  const copHair = registerPresetGroup('cop', new THREE.Group());
  copHair.add(makeBackHairCap(hairMat));

  const khakiCapMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x9c8254,
      bumpMap: fabricBumpTex,
      bumpScale: 0.005,
      roughness: 0.78,
    })
  );
  const darkVisorMat = track(
    new THREE.MeshPhysicalMaterial({ color: 0x181312, roughness: 0.16, metalness: 0.15, clearcoat: 0.9 })
  );

  const capGroup = new THREE.Group();
  capGroup.position.set(0, 0.25, -0.015);
  capGroup.rotation.x = -0.14;

  const bandGeo = track(new THREE.CylinderGeometry(0.305, 0.295, 0.095, 36));
  const band = new THREE.Mesh(bandGeo, khakiCapMat);
  band.castShadow = true;
  capGroup.add(band);

  const redBandGeo = track(new THREE.CylinderGeometry(0.308, 0.304, 0.028, 36));
  const redBandMat = track(new THREE.MeshStandardMaterial({ color: 0x7f1d1d, roughness: 0.7 }));
  const redBand = new THREE.Mesh(redBandGeo, redBandMat);
  redBand.position.y = -0.022;
  capGroup.add(redBand);

  const crownGeo = track(new THREE.CylinderGeometry(0.37, 0.30, 0.15, 36));
  const crown = new THREE.Mesh(crownGeo, khakiCapMat);
  crown.position.set(0, 0.10, -0.01);
  crown.rotation.x = -0.06;
  crown.castShadow = true;
  capGroup.add(crown);

  const visorGeo = track(
    new THREE.CylinderGeometry(0.30, 0.36, 0.024, 32, 1, false, -Math.PI * 0.44, Math.PI * 0.88)
  );
  const visor = new THREE.Mesh(visorGeo, darkVisorMat);
  visor.position.set(0, -0.045, 0.11);
  visor.rotation.x = 0.26;
  capGroup.add(visor);

  const emblemGeo = track(new THREE.OctahedronGeometry(0.048, 0));
  emblemGeo.scale(0.85, 1.15, 0.35);
  const emblem = new THREE.Mesh(emblemGeo, silverMat);
  emblem.position.set(0, 0.085, 0.325);
  capGroup.add(emblem);
  copHair.add(capGroup);

  const cStacheL = new THREE.Mesh(track(createMustacheWingGeometry(false, 0.046)), hairMat);
  const cStacheR = new THREE.Mesh(track(createMustacheWingGeometry(true, 0.046)), hairMat);
  cStacheL.position.set(0, -0.095, 0.298);
  cStacheR.position.set(0, -0.095, 0.298);
  copHair.add(cStacheL, cStacheR);
  headGroup.add(copHair);

  // --- 6. COMEDY: Red & Blue Sideways Baseball Cap ---
  const comedyHair = registerPresetGroup('comedy', new THREE.Group());
  comedyHair.add(makeBackHairCap(hairMat));

  const redCapMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xef4444,
      bumpMap: fabricBumpTex,
      bumpScale: 0.005,
      roughness: 0.72,
    })
  );
  const bCapGroup = new THREE.Group();
  bCapGroup.position.set(0, 0.185, -0.02);
  bCapGroup.rotation.set(-0.26, 0.36, -0.06);

  const bDomeGeo = track(new THREE.SphereGeometry(0.325, 36, 22, 0, Math.PI * 2, 0, Math.PI * 0.48));
  const bDome = new THREE.Mesh(bDomeGeo, redCapMat);
  bDome.scale.set(0.98, 0.88, 1.0);
  bDome.castShadow = true;
  bCapGroup.add(bDome);

  const bBtnGeo = track(new THREE.SphereGeometry(0.025, 14, 12));
  const bBtn = new THREE.Mesh(bBtnGeo, royalBlueMat);
  bBtn.position.set(0, 0.285, 0);
  bCapGroup.add(bBtn);

  const bBrimGeo = track(
    new THREE.CylinderGeometry(0.28, 0.36, 0.024, 28, 1, false, -Math.PI * 0.42, Math.PI * 0.84)
  );
  const bBrim = new THREE.Mesh(bBrimGeo, royalBlueMat);
  bBrim.position.set(0, 0.015, 0.14);
  bBrim.rotation.x = 0.08;
  bBrim.castShadow = true;
  bCapGroup.add(bBrim);
  comedyHair.add(bCapGroup);

  [
    [[[-0.22, 0.18, 0.12], [-0.32, 0.11, 0.17], [-0.31, 0.02, 0.16]], 0.068, 0.024],
    [[[0.22, 0.18, 0.12], [0.32, 0.12, 0.17], [0.31, 0.02, 0.16]], 0.068, 0.024],
  ].forEach(([pts, w0, w1]) => {
    const geo = track(
      createSculptedHairLock(
        (pts as Array<[number, number, number]>).map((p) => new THREE.Vector3(p[0], p[1], p[2])),
        w0 as number,
        w1 as number,
        0.65,
        14,
        8
      )
    );
    comedyHair.add(new THREE.Mesh(geo, hairMat));
  });
  headGroup.add(comedyHair);

  const applyPreset = (preset: CharacterPresetId) => {
    const app = PRESET_APPEARANCES[preset];
    skinMat.map = skinTextures[preset] ?? null;
    skinMat.needsUpdate = true;
    skinBodyMat.color.set(app.skinHex);
    lipMat.color.set(app.lipHex);
    hairMat.color.set(app.hairHex);
    hairMat.roughness = app.hairRoughness;
    eyeMat.map = eyeTextures[preset] ?? null;
    eyeMat.needsUpdate = true;
    torsoMat.color.set(app.torsoHex);
    sleeveMat.color.set(app.sleeveHex);
    cuffMat.color.set(app.cuffHex);
    pantsMat.color.set(app.pantsHex);
    shoeAccentMat.color.set(app.shoeAccentHex);

    headGroup.scale.setScalar(app.headScale);
    leftEye.socket.scale.setScalar(app.eyeScale);
    rightEye.socket.scale.setScalar(app.eyeScale);
    leftEye.lash.scale.set(1.0, app.lashScale, 1.0);
    rightEye.lash.scale.set(1.0, app.lashScale, 1.0);
    leftBrow.scale.set(1.0, app.browScale, 1.0);
    rightBrow.scale.set(1.0, app.browScale, 1.0);

    (Object.keys(presetGroups) as CharacterPresetId[]).forEach((id) => {
      const visible = id === preset;
      presetGroups[id].forEach((g) => {
        g.visible = visible;
      });
    });
  };

  applyPreset('host');

  return {
    root,
    bodyGroup,
    torsoGroup,
    neckGroup,
    headGroup,
    leftEyePivot: leftEye.eyePivot,
    rightEyePivot: rightEye.eyePivot,
    leftUpperLid: leftEye.upperLid,
    rightUpperLid: rightEye.upperLid,
    leftLowerLid: leftEye.lowerLid,
    rightLowerLid: rightEye.lowerLid,
    leftBrow,
    rightBrow,
    mouthGroup,
    mouthCavityGroup,
    upperTeethMesh,
    tongueMesh,
    closedMouthLine,
    leftShoulder: leftArm.shoulder,
    leftElbow: leftArm.elbow,
    leftHand: leftArm.hand,
    rightShoulder: rightArm.shoulder,
    rightElbow: rightArm.elbow,
    rightHand: rightArm.hand,
    skinMat,
    skinBodyMat,
    torsoMat,
    sleeveMat,
    cuffMat,
    pantsMat,
    shoeAccentMat,
    hairMat,
    presetGroups,
    applyPreset,
    dispose: () => {
      disposables.forEach((d) => d.dispose());
    },
  };
}
