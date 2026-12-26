import * as THREE from 'three';
import type { CharacterAppearanceOverride, CharacterConfig } from '../types/talk3d';

type Disposable = { dispose: () => void };

export interface UniversalCustomizerAnchors {
  root: THREE.Group;
  headPivot: THREE.Object3D;
  bodyPivot?: THREE.Object3D | null;
  torsoGroup?: THREE.Object3D | null;
  leftHandPivot?: THREE.Object3D | null;
  rightHandPivot?: THREE.Object3D | null;
  eyeY?: number;
  eyeZ?: number;
  crownY?: number;
  headScale?: number;
  earX?: number;
  neckY?: number;
  neckZ?: number;
  isAnimal?: boolean;
  /** Optional material lists for instant bottom/shoe/outfit color customization */
  bottomMats?: Array<THREE.MeshStandardMaterial | THREE.MeshPhysicalMaterial>;
  shoeMats?: Array<THREE.MeshStandardMaterial | THREE.MeshPhysicalMaterial>;
  outfitMats?: Array<THREE.MeshStandardMaterial | THREE.MeshPhysicalMaterial>;
  accentMats?: Array<THREE.MeshStandardMaterial | THREE.MeshPhysicalMaterial>;
  skinMats?: Array<THREE.MeshStandardMaterial | THREE.MeshPhysicalMaterial>;
  hairMats?: Array<THREE.MeshStandardMaterial | THREE.MeshPhysicalMaterial>;
  eyeMats?: Array<THREE.MeshStandardMaterial | THREE.MeshPhysicalMaterial>;
}

/**
 * Returns the persisted heightScale multiplier set by applyUniversalCustomization.
 * Render/export loops multiply placement scale by this so Height Scale stays intact.
 */
export function getRigHeightScale(root: THREE.Object3D | null | undefined): number {
  const raw = root?.userData?.customHeightScale;
  if (typeof raw !== 'number' || !Number.isFinite(raw)) return 1;
  return THREE.MathUtils.clamp(raw, 0.84, 1.22);
}

export interface UniversalFitMultipliers {
  torsoX: number;
  torsoY: number;
  torsoZ: number;
}

export function resolveFitMultipliers(config?: CharacterConfig): UniversalFitMultipliers {
  const ov = config?.appearanceOverride;
  if (!ov) return { torsoX: 1, torsoY: 1, torsoZ: 1 };
  const chest = THREE.MathUtils.clamp(ov.chestSize ?? 1, 0.72, 1.45);
  const waist = THREE.MathUtils.clamp(ov.waistSize ?? 1, 0.72, 1.35);
  const shoulder = THREE.MathUtils.clamp(ov.shoulderSize ?? 1, 0.8, 1.3);
  const hip = THREE.MathUtils.clamp(ov.hipSize ?? 1, 0.76, 1.38);
  const torsoX = THREE.MathUtils.clamp(0.5 * shoulder + 0.3 * waist + 0.2 * hip, 0.76, 1.36);
  const torsoZ = THREE.MathUtils.clamp(0.68 * chest + 0.32 * waist, 0.74, 1.46);
  const torsoY = 1;
  return { torsoX, torsoY, torsoZ };
}

function safeHex(val: string | undefined, fallback: string): string {
  if (!val || typeof val !== 'string') return fallback;
  return /^#[0-9a-fA-F]{3,8}$/.test(val.trim()) ? val.trim() : fallback;
}

function attachGlasses(
  headPivot: THREE.Object3D,
  style: NonNullable<CharacterAppearanceOverride['glassesStyle']>,
  frameHex: string,
  eyeY: number,
  eyeZ: number,
  headScale: number,
  track: <T extends Disposable>(item: T) => T
) {
  if (style === 'none') return;
  const group = new THREE.Group();
  group.name = `Custom_Glasses_${style}`;
  group.position.set(0, eyeY, eyeZ);
  group.scale.setScalar(headScale);

  const isSunglasses = style === 'sunglasses';
  const isAviator = style === 'aviator';
  const frameMat = track(
    new THREE.MeshStandardMaterial({
      color: frameHex,
      roughness: isAviator ? 0.2 : 0.28,
      metalness: isAviator ? 0.88 : 0.35,
    })
  );
  const lensMat = track(
    new THREE.MeshPhysicalMaterial({
      color: isSunglasses ? '#090D16' : isAviator ? '#1E3A5F' : '#DBEAFE',
      roughness: isSunglasses ? 0.08 : 0.05,
      metalness: isSunglasses ? 0.68 : 0.12,
      transparent: !isSunglasses,
      opacity: isSunglasses ? 0.96 : isAviator ? 0.56 : 0.28,
      clearcoat: 1.0,
      clearcoatRoughness: 0.04,
      side: THREE.DoubleSide,
    })
  );

  const lensSpacing = 0.185;
  const rimR = style === 'round' ? 0.115 : style === 'aviator' ? 0.12 : 0.115;

  for (const side of [-1, 1] as const) {
    const cx = side * lensSpacing;
    if (style === 'square' || style === 'sunglasses') {
      const w = style === 'sunglasses' ? 0.24 : 0.21;
      const h = style === 'sunglasses' ? 0.15 : 0.145;
      const lens = new THREE.Mesh(track(new THREE.BoxGeometry(w - 0.025, h - 0.025, 0.016)), lensMat);
      lens.position.set(cx, 0, 0.004);
      group.add(lens);

      const topBar = new THREE.Mesh(track(new THREE.BoxGeometry(w, 0.026, 0.028)), frameMat);
      topBar.position.set(cx, h / 2 - 0.01, 0.008);
      group.add(topBar);
      const botBar = new THREE.Mesh(track(new THREE.BoxGeometry(w - 0.012, 0.02, 0.024)), frameMat);
      botBar.position.set(cx, -h / 2 + 0.01, 0.008);
      group.add(botBar);
      const outBar = new THREE.Mesh(track(new THREE.BoxGeometry(0.022, h, 0.026)), frameMat);
      outBar.position.set(cx + side * (w / 2 - 0.01), 0, 0.008);
      group.add(outBar);
      const inBar = new THREE.Mesh(track(new THREE.BoxGeometry(0.02, h, 0.024)), frameMat);
      inBar.position.set(cx - side * (w / 2 - 0.01), 0, 0.008);
      group.add(inBar);
    } else {
      const rim = new THREE.Mesh(track(new THREE.TorusGeometry(rimR, 0.015, 10, 28)), frameMat);
      rim.position.set(cx, 0, 0.008);
      if (isAviator) rim.scale.set(1.06, 0.88, 1);
      group.add(rim);

      const lens = new THREE.Mesh(track(new THREE.CircleGeometry(rimR - 0.008, 24)), lensMat);
      lens.position.set(cx, 0, 0.004);
      if (isAviator) lens.scale.set(1.04, 0.86, 1);
      group.add(lens);
    }

    // Side temple arms
    const templeLen = 0.34;
    const temple = new THREE.Mesh(track(new THREE.BoxGeometry(0.018, 0.018, templeLen)), frameMat);
    temple.position.set(side * (lensSpacing + rimR - 0.005), 0.025, -templeLen / 2 + 0.01);
    temple.rotation.y = side * -0.05;
    group.add(temple);
  }

  // Nose bridge
  const bridge = new THREE.Mesh(track(new THREE.BoxGeometry(0.15, 0.02, 0.022)), frameMat);
  bridge.position.set(0, isAviator ? 0.02 : 0.015, 0.012);
  group.add(bridge);

  if (isAviator) {
    const browBar = new THREE.Mesh(track(new THREE.BoxGeometry(0.32, 0.016, 0.018)), frameMat);
    browBar.position.set(0, rimR * 0.82, 0.016);
    group.add(browBar);
  }

  headPivot.add(group);
}

function attachHeadwear(
  headPivot: THREE.Object3D,
  headwear: NonNullable<CharacterAppearanceOverride['headwear']>,
  accentHex: string,
  outfitHex: string,
  crownY: number,
  headScale: number,
  isAnimal: boolean,
  track: <T extends Disposable>(item: T) => T
) {
  if (headwear === 'none') return;
  const group = new THREE.Group();
  group.name = `Custom_Headwear_${headwear}`;
  group.position.set(0, crownY, 0);
  group.scale.setScalar(headScale);

  if (headwear === 'cap') {
    const capMat = track(
      new THREE.MeshStandardMaterial({ color: outfitHex, roughness: 0.72, metalness: 0.04 })
    );
    const brimMat = track(
      new THREE.MeshStandardMaterial({ color: '#111827', roughness: 0.55, metalness: 0.08 })
    );
    const dome = new THREE.Mesh(
      track(new THREE.SphereGeometry(0.36, 26, 16, 0, Math.PI * 2, 0, Math.PI * 0.54)),
      capMat
    );
    dome.scale.set(1.04, 0.72, 1.08);
    dome.position.set(0, -0.04, -0.01);
    dome.castShadow = true;
    group.add(dome);

    const brim = new THREE.Mesh(track(new THREE.CylinderGeometry(0.28, 0.31, 0.024, 24, 1, false, -Math.PI * 0.42, Math.PI * 0.84)), brimMat);
    brim.position.set(0, -0.025, 0.22);
    brim.rotation.x = 0.08;
    brim.castShadow = true;
    group.add(brim);

    const button = new THREE.Mesh(track(new THREE.SphereGeometry(0.032, 12, 10)), brimMat);
    button.position.set(0, 0.22, -0.01);
    group.add(button);
  } else if (headwear === 'crown') {
    const goldMat = track(
      new THREE.MeshStandardMaterial({ color: '#FACC15', roughness: 0.18, metalness: 0.9 })
    );
    const rubyMat = track(
      new THREE.MeshStandardMaterial({ color: '#EF4444', emissive: '#7F1D1D', emissiveIntensity: 0.35, roughness: 0.14 })
    );
    const emeraldMat = track(
      new THREE.MeshStandardMaterial({ color: '#10B981', emissive: '#064E3B', emissiveIntensity: 0.35, roughness: 0.14 })
    );
    const band = new THREE.Mesh(track(new THREE.CylinderGeometry(0.24, 0.21, 0.11, 24, 1, true)), goldMat);
    band.material.side = THREE.DoubleSide;
    band.position.y = 0.045;
    group.add(band);

    const rim = new THREE.Mesh(track(new THREE.TorusGeometry(0.212, 0.022, 10, 28)), goldMat);
    rim.rotation.x = Math.PI / 2;
    rim.position.y = 0;
    group.add(rim);

    const spikes = 6;
    for (let i = 0; i < spikes; i++) {
      const a = (i / spikes) * Math.PI * 2;
      const sx = Math.sin(a) * 0.22;
      const sz = Math.cos(a) * 0.22;
      const spike = new THREE.Mesh(track(new THREE.ConeGeometry(0.056, 0.14, 10)), goldMat);
      spike.position.set(sx, 0.155, sz);
      spike.rotation.z = -sx * 0.5;
      spike.rotation.x = sz * 0.5;
      group.add(spike);

      const orb = new THREE.Mesh(track(new THREE.SphereGeometry(0.026, 10, 10)), goldMat);
      orb.position.set(sx * 1.07, 0.225, sz * 1.07);
      group.add(orb);

      const gem = new THREE.Mesh(
        track(new THREE.OctahedronGeometry(0.028, 0)),
        i % 2 === 0 ? rubyMat : emeraldMat
      );
      gem.position.set(Math.sin(a) * 0.23, 0.045, Math.cos(a) * 0.23);
      group.add(gem);
    }
  } else if (headwear === 'dupatta' && !isAnimal) {
    const dupMat = track(
      new THREE.MeshPhysicalMaterial({
        color: accentHex,
        roughness: 0.45,
        metalness: 0.08,
        transparent: true,
        opacity: 0.9,
        side: THREE.DoubleSide,
      })
    );
    const goldTrim = track(
      new THREE.MeshStandardMaterial({ color: '#FBBF24', roughness: 0.26, metalness: 0.78 })
    );
    const veil = new THREE.Mesh(
      track(new THREE.SphereGeometry(0.39, 26, 16, Math.PI * 0.06, Math.PI * 0.88, 0, Math.PI * 0.56)),
      dupMat
    );
    veil.rotation.y = Math.PI;
    veil.scale.set(1.06, 0.76, 1.06);
    veil.position.set(0, -0.05, -0.04);
    group.add(veil);

    const trim = new THREE.Mesh(track(new THREE.TorusGeometry(0.35, 0.015, 8, 28, Math.PI)), goldTrim);
    trim.position.set(0, -0.02, 0.05);
    trim.rotation.z = 0;
    trim.rotation.x = 0.22;
    group.add(trim);

    for (const side of [-1, 1] as const) {
      const drape = new THREE.Mesh(track(new THREE.CylinderGeometry(0.05, 0.095, 0.56, 12)), dupMat);
      drape.position.set(side * 0.34, -0.32, -0.08);
      drape.rotation.z = side * 0.14;
      group.add(drape);
    }
  } else if (headwear === 'dupatta' && isAnimal) {
    const dupMat = track(
      new THREE.MeshStandardMaterial({ color: accentHex, roughness: 0.52, side: THREE.DoubleSide })
    );
    const band = new THREE.Mesh(track(new THREE.TorusGeometry(0.24, 0.036, 10, 24)), dupMat);
    band.rotation.x = Math.PI / 2;
    band.position.y = -0.02;
    group.add(band);
  }

  headPivot.add(group);
}

/**
 * Universal customizer layered onto ANY existing TALK3D 3D character rig
 * (Veer, Bobo Panda, all 6 Studio Stars, all 14 Animals, Classic Humans, Iron Doom, Five Stars).
 * Handles bottom/shoe/outfit material tinting, real 3D glasses/headwear/jewelry, and grounded fit scaling.
 */
export function applyUniversalCustomization(
  config: CharacterConfig | undefined,
  anchors: UniversalCustomizerAnchors,
  track: <T extends Disposable>(item: T) => T
): UniversalFitMultipliers {
  const fit = resolveFitMultipliers(config);
  const ov = config?.appearanceOverride;
  if (!ov) return fit;

  // 1. Live material color overrides (pants/jeans, shoes, outfit, accent, skin, hair, eyes)
  // Clear baked albedo `.map` textures so the chosen color isn't darkened/multiplied by the old color!
  const applyFlatColor = (
    mats: Array<THREE.MeshStandardMaterial | THREE.MeshPhysicalMaterial> | undefined,
    rawHex: string | undefined,
    fallback: string
  ) => {
    if (!rawHex || !mats?.length) return;
    const col = safeHex(rawHex, fallback);
    mats.forEach((m) => {
      if (m.map) m.map = null;
      m.color.set(col);
      m.needsUpdate = true;
    });
  };
  applyFlatColor(anchors.bottomMats, ov.bottomColor, '#2B4266');
  applyFlatColor(anchors.shoeMats, ov.shoeColor, '#1E293B');
  applyFlatColor(anchors.outfitMats, ov.outfitColor, config?.outfitColor || '#7C3AED');
  applyFlatColor(anchors.accentMats, ov.outfitAccent, config?.outfitAccent || '#F59E0B');
  applyFlatColor(anchors.skinMats, ov.skinColor, config?.skinColor || '#E8B89A');
  applyFlatColor(anchors.hairMats, ov.hairColor, config?.hairColor || '#1F2937');
  applyFlatColor(anchors.eyeMats, ov.eyeColor, config?.eyeColor || '#3B82F6');

  // 2. Grounded Height & Head scale (safe, non-destructive multiplication + persisted metadata)
  if (ov.heightScale !== undefined && Number.isFinite(ov.heightScale)) {
    const h = THREE.MathUtils.clamp(ov.heightScale, 0.84, 1.22);
    anchors.root.scale.multiplyScalar(h);
    anchors.root.userData.customHeightScale = h;
  } else {
    anchors.root.userData.customHeightScale = 1;
  }
  if (ov.headScale !== undefined && Number.isFinite(ov.headScale)) {
    const hs = THREE.MathUtils.clamp(ov.headScale, 0.8, 1.28);
    anchors.headPivot.scale.multiplyScalar(hs);
  }
  if (anchors.torsoGroup && (ov.chestSize !== undefined || ov.waistSize !== undefined || ov.shoulderSize !== undefined || ov.hipSize !== undefined)) {
    anchors.torsoGroup.scale.set(fit.torsoX, fit.torsoY, fit.torsoZ);
  }

  const eyeY = anchors.eyeY ?? (anchors.isAnimal ? 0.14 : 0.08);
  const eyeZ = anchors.eyeZ ?? (anchors.isAnimal ? 0.44 : 0.38);
  const crownY = anchors.crownY ?? (anchors.isAnimal ? 0.42 : 0.42);
  const headScale = anchors.headScale ?? (anchors.isAnimal ? 0.92 : 0.82);
  const earX = anchors.earX ?? (anchors.isAnimal ? 0.36 : 0.38) * headScale;

  // 3. Eyewear (glassesStyle takes precedence over legacy hasGlasses)
  const resolvedGlasses =
    ov.glassesStyle ?? (ov.hasGlasses ? 'round' : 'none');
  if (resolvedGlasses !== 'none') {
    attachGlasses(
      anchors.headPivot,
      resolvedGlasses,
      safeHex(ov.glassesColor, resolvedGlasses === 'aviator' ? '#D4AF37' : '#111827'),
      eyeY,
      eyeZ,
      headScale,
      track
    );
  }

  // 4. Headwear (cap / crown / dupatta)
  if (ov.headwear && ov.headwear !== 'none') {
    attachHeadwear(
      anchors.headPivot,
      ov.headwear,
      safeHex(ov.outfitAccent, config?.outfitAccent || '#F59E0B'),
      safeHex(ov.outfitColor, config?.outfitColor || '#DC2626'),
      crownY,
      headScale,
      Boolean(anchors.isAnimal),
      track
    );
  }

  // 5. Stackable Jewelry & Fashion Extras
  const goldMat =
    ov.showEarrings || ov.showNecklace || ov.showWatch
      ? track(new THREE.MeshStandardMaterial({ color: '#FACC15', roughness: 0.2, metalness: 0.9 }))
      : null;

  if (ov.showEarrings && goldMat) {
    const earGroup = new THREE.Group();
    earGroup.name = 'Custom_Earrings';
    for (const side of [-1, 1] as const) {
      const hoop = new THREE.Mesh(track(new THREE.TorusGeometry(0.044 * headScale, 0.009 * headScale, 8, 20)), goldMat);
      hoop.position.set(side * earX, eyeY - 0.1 * headScale, 0.02);
      hoop.rotation.y = Math.PI / 2;
      earGroup.add(hoop);

      const bead = new THREE.Mesh(track(new THREE.SphereGeometry(0.018 * headScale, 10, 10)), goldMat);
      bead.position.set(side * earX, eyeY - 0.155 * headScale, 0.02);
      earGroup.add(bead);
    }
    anchors.headPivot.add(earGroup);
  }

  if (ov.showBindi) {
    const bindiMat = track(
      new THREE.MeshStandardMaterial({
        color: '#E11D48',
        emissive: '#881337',
        emissiveIntensity: 0.35,
        roughness: 0.16,
        metalness: 0.2,
      })
    );
    const bindi = new THREE.Mesh(track(new THREE.SphereGeometry(0.022 * headScale, 14, 12)), bindiMat);
    bindi.name = 'Custom_Bindi';
    bindi.scale.set(1, 1.18, 0.4);
    bindi.position.set(0, eyeY + 0.125 * headScale, eyeZ - 0.015 * headScale);
    anchors.headPivot.add(bindi);
  }

  if (ov.showNecklace && goldMat) {
    const neckParent = anchors.torsoGroup ?? anchors.bodyPivot ?? anchors.headPivot;
    const isOnHead = neckParent === anchors.headPivot;
    const neckGroup = new THREE.Group();
    neckGroup.name = 'Custom_Necklace';
    const ny = anchors.neckY ?? (isOnHead ? -0.32 * headScale : 0.44);
    const nz = anchors.neckZ ?? (isOnHead ? 0.06 : 0.05);
    neckGroup.position.set(0, ny, nz);

    const chainR = (isOnHead ? 0.24 : 0.18) * (anchors.isAnimal ? 1.18 : 1.0);
    const chain = new THREE.Mesh(track(new THREE.TorusGeometry(chainR, 0.014, 10, 28, Math.PI * 1.15)), goldMat);
    chain.rotation.x = Math.PI * 0.48;
    chain.rotation.z = -Math.PI * 0.075;
    neckGroup.add(chain);

    const rubyMat = track(
      new THREE.MeshStandardMaterial({ color: '#E11D48', emissive: '#881337', emissiveIntensity: 0.3, roughness: 0.16 })
    );
    const pendant = new THREE.Mesh(track(new THREE.OctahedronGeometry(0.036, 0)), rubyMat);
    pendant.position.set(0, -0.02, chainR + 0.012);
    neckGroup.add(pendant);
    neckParent.add(neckGroup);
  }

  if (ov.showWatch && goldMat && anchors.leftHandPivot) {
    const watchGroup = new THREE.Group();
    watchGroup.name = 'Custom_Watch';
    const strapMat = track(new THREE.MeshStandardMaterial({ color: '#1E293B', roughness: 0.42, metalness: 0.28 }));
    const strap = new THREE.Mesh(track(new THREE.TorusGeometry(0.068, 0.014, 8, 20)), strapMat);
    strap.rotation.x = Math.PI / 2;
    watchGroup.add(strap);

    const dial = new THREE.Mesh(track(new THREE.CylinderGeometry(0.034, 0.034, 0.016, 16)), goldMat);
    dial.position.set(0, 0.01, 0.065);
    dial.rotation.x = Math.PI / 2;
    watchGroup.add(dial);
    anchors.leftHandPivot.add(watchGroup);
  }

  return fit;
}
