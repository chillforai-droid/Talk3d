import * as THREE from 'three';
import type { ActionType, CharacterConfig, ReactionType, VisemeWeights } from '../../types/talk3d';
import type { TalkingAnimationState } from '../characterRig';
import { createActionSmoother, createStudioStool, updateActionPose } from '../actionAnimator';
import { createCharacterProps } from '../propBuilder';
import { createUniversalReactionVfx } from '../reactionVfx';
import {
  bindGeometryDualBoneY,
  bindGeometrySingleBone,
  buildOrganicLimbGeometry,
  buildSculptedHeadGeometry,
} from './morphGeometry';
import {
  createAnimalFurPbrTextures,
  createDetailedIrisTexture,
  createFabricPbrTextures,
  createHairPbrTextures,
  createSkinPbrTextures,
} from './pbrTextures';
import { applyHandGestureToBones, createUniversalSkeleton } from './skeletonRig';
import type {
  CharacterSpec,
  GeneratedRigHandle,
  GeneratorExpression,
  GeneratorHandGesture,
} from './types';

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

function getBodyMultipliers(spec: CharacterSpec) {
  switch (spec.bodyShape) {
    case 'slim':
      return { torsoW: 0.88, limbScale: 0.88, headScale: 1.0, heightScale: 1.04 };
    case 'athletic':
      return { torsoW: 1.12, limbScale: 1.06, headScale: 0.96, heightScale: 1.05 };
    case 'stocky':
      return { torsoW: 1.24, limbScale: 1.14, headScale: 1.02, heightScale: 0.96 };
    case 'cute-chibi':
      return { torsoW: 1.04, limbScale: 0.96, headScale: 1.26, heightScale: 0.88 };
    case 'average':
    default:
      return { torsoW: 1.0, limbScale: 1.0, headScale: 1.0, heightScale: 1.0 };
  }
}

function expressionToReaction(expr: GeneratorExpression): ReactionType {
  switch (expr) {
    case 'happy':
      return 'funny';
    case 'sad':
      return 'sad';
    case 'angry':
      return 'angry';
    case 'surprised':
      return 'shocked';
    case 'neutral':
    default:
      return 'funny';
  }
}

/**
 * Core TALK3D Unified Procedural 3D Character Generator.
 * Produces genuine SkinnedMesh geometry, valid Skeleton & normalized weights,
 * all 14 real vertex-deforming ARKit/Oculus morph targets, individual 5-finger
 * articulated hands, layered PBR materials, and full TalkingRigHandle compatibility.
 */
export function buildGeneratedCharacter(
  spec: CharacterSpec,
  config?: Partial<CharacterConfig>,
  isSoftwareGl = false
): GeneratedRigHandle {
  const disposables: Array<{ dispose: () => void }> = [];
  const track = <T extends { dispose: () => void }>(item: T): T => {
    disposables.push(item);
    return item;
  };

  const isAnimal = spec.kind === 'animal';
  const isFemale = spec.kind === 'human' && spec.gender === 'female';
  const mult = getBodyMultipliers(spec);
  const radialSeg = isSoftwareGl ? 14 : 22;

  const hipY = 0.88 * mult.heightScale;
  const torsoH = 0.56 * mult.heightScale;
  const shoulderW = (isFemale ? 0.3 : 0.35) * mult.torsoW;
  const upperArmLen = 0.28 * mult.heightScale;
  const foreArmLen = 0.26 * mult.heightScale;
  const legLen = 0.82 * mult.heightScale;
  const headRadius = (isAnimal ? 0.24 : 0.215) * mult.headScale;

  const root = new THREE.Group();
  root.name = `TALK3D_Generated_${spec.id}`;

  // Contact shadow grounding disc
  const shadowGeo = track(new THREE.CircleGeometry(0.62, 28));
  shadowGeo.rotateX(-Math.PI / 2);
  const shadowMat = track(
    new THREE.MeshBasicMaterial({
      color: 0x090d16,
      transparent: true,
      opacity: 0.3,
      depthWrite: false,
    })
  );
  const shadowDisc = new THREE.Mesh(shadowGeo, shadowMat);
  shadowDisc.position.y = 0.01;
  root.add(shadowDisc);

  // Build real Bone + Skeleton hierarchy
  const skelBuild = createUniversalSkeleton({
    kind: spec.kind,
    hipY,
    torsoH,
    shoulderW,
    upperArmLen,
    foreArmLen,
    legLen,
    headRadius,
    hasEars: isAnimal,
    hasTail: isAnimal,
  });
  const { bones, boneIndex, skeleton } = skelBuild;
  root.add(bones.hips);

  const skinnedMeshes: THREE.SkinnedMesh[] = [];
  const morphMeshes: THREE.Mesh[] = [];

  const attachSkinned = (
    name: string,
    geo: THREE.BufferGeometry,
    mat: THREE.Material,
    boneName: string,
    castShadow = true
  ): THREE.SkinnedMesh => {
    const idx = boneIndex.get(boneName) ?? 0;
    const targetBone = skelBuild.bonesList[idx];
    // Transform geometry from bone-local coordinates into root-space bind pose before binding
    targetBone.updateWorldMatrix(true, false);
    const localToRoot = new THREE.Matrix4().copy(targetBone.matrixWorld);
    geo.applyMatrix4(localToRoot);
    bindGeometrySingleBone(geo, idx);

    const mesh = new THREE.SkinnedMesh(geo, mat);
    mesh.name = name;
    mesh.castShadow = castShadow;
    mesh.receiveShadow = true;
    mesh.bind(skeleton);
    mesh.frustumCulled = false;
    root.add(mesh);
    skinnedMeshes.push(mesh);
    track(geo);
    return mesh;
  };

  // --- PBR Materials ---
  const skinSet = isAnimal ? null : createSkinPbrTextures(spec.skinTone);
  const furSet = isAnimal
    ? createAnimalFurPbrTextures(spec.species, spec.furColor, spec.furSecondaryColor)
    : null;
  const hairSet = isAnimal ? null : createHairPbrTextures(spec.hairColor);
  const fabricSet = createFabricPbrTextures(
    spec.outfitColor,
    spec.outfitAccent,
    spec.outfitStyle === 'none' ? 'hoodie' : spec.outfitStyle
  );
  const irisTex = track(createDetailedIrisTexture(spec.eyeColor));

  [skinSet, furSet, hairSet, fabricSet].forEach((set) => {
    if (!set) return;
    track(set.map);
    track(set.bumpMap);
    track(set.roughnessMap);
  });

  const bodySurfaceMat = track(
    new THREE.MeshPhysicalMaterial({
      map: isAnimal ? furSet!.map : skinSet!.map,
      bumpMap: isAnimal ? furSet!.bumpMap : skinSet!.bumpMap,
      roughnessMap: isAnimal ? furSet!.roughnessMap : skinSet!.roughnessMap,
      bumpScale: isAnimal ? 0.005 : 0.0018,
      roughness: isAnimal ? 0.84 : 0.56,
      metalness: 0.0,
      sheen: isAnimal ? 0.36 : 0.24,
      sheenRoughness: isAnimal ? 0.62 : 0.78,
      sheenColor: new THREE.Color(isAnimal ? spec.furSecondaryColor : '#F7A98C'),
    })
  );

  const secondaryFurMat = track(
    new THREE.MeshPhysicalMaterial({
      color: new THREE.Color(spec.furSecondaryColor),
      bumpMap: furSet?.bumpMap,
      bumpScale: 0.004,
      roughness: 0.82,
      sheen: 0.3,
      sheenRoughness: 0.65,
    })
  );

  const hairMat = track(
    new THREE.MeshPhysicalMaterial({
      map: hairSet?.map,
      color: isAnimal ? new THREE.Color(spec.furSecondaryColor) : undefined,
      bumpMap: hairSet?.bumpMap,
      roughnessMap: hairSet?.roughnessMap,
      bumpScale: 0.0038,
      roughness: 0.52,
      sheen: 0.28,
      sheenRoughness: 0.58,
      sheenColor: new THREE.Color(spec.hairColor).lerp(new THREE.Color('#FFFFFF'), 0.28),
    })
  );

  const outfitMat = track(
    new THREE.MeshPhysicalMaterial({
      map: fabricSet.map,
      bumpMap: fabricSet.bumpMap,
      roughnessMap: fabricSet.roughnessMap,
      bumpScale: 0.0034,
      roughness: spec.outfitStyle === 'jacket' ? 0.46 : spec.outfitStyle === 'saree' ? 0.52 : 0.78,
      metalness: spec.outfitStyle === 'saree' ? 0.08 : 0.02,
      sheen: 0.22,
      sheenRoughness: 0.72,
    })
  );

  const outfitAccentMat = track(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color(spec.outfitAccent),
      roughness: 0.55,
      metalness: spec.outfitStyle === 'saree' ? 0.38 : 0.08,
    })
  );

  const pantsMat = track(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color(spec.outfitStyle === 'saree' ? spec.outfitColor : '#1E293B'),
      bumpMap: fabricSet.bumpMap,
      bumpScale: 0.002,
      roughness: 0.82,
    })
  );

  const shoeMat = track(
    new THREE.MeshStandardMaterial({
      color: isAnimal && (spec.species === 'donkey' || spec.species === 'cow' || spec.species === 'goat')
        ? 0x26211e
        : 0x18181b,
      roughness: 0.34,
      metalness: 0.08,
    })
  );

  const goldMat = track(
    new THREE.MeshStandardMaterial({ color: 0xfbbf24, roughness: 0.22, metalness: 0.88 })
  );
  const darkCavityMat = track(new THREE.MeshStandardMaterial({ color: 0x2b0b12, roughness: 0.92 }));
  const teethMat = track(new THREE.MeshStandardMaterial({ color: 0xfffdf9, roughness: 0.22 }));
  const tongueMat = track(new THREE.MeshStandardMaterial({ color: 0xf43f5e, roughness: 0.34 }));
  const noseDarkMat = track(
    new THREE.MeshPhysicalMaterial({ color: 0x18181b, roughness: 0.14, clearcoat: 0.9 })
  );
  const pinkMat = track(new THREE.MeshStandardMaterial({ color: 0xf9a8d4, roughness: 0.6 }));

  const hasOutfit = spec.outfitStyle !== 'none';
  const torsoMat = hasOutfit ? outfitMat : bodySurfaceMat;
  const legMat = hasOutfit ? pantsMat : bodySurfaceMat;
  const armMat = hasOutfit && spec.outfitStyle !== 'dress' ? outfitMat : bodySurfaceMat;

  // --- Torso (smooth dual-bone weighted LatheGeometry from Hips -> Chest) ---
  {
    const wBottom = (isFemale ? 0.16 : 0.15) * mult.torsoW;
    const wWaist = (isFemale ? 0.125 : 0.145) * mult.torsoW;
    const wChest = (isFemale ? 0.165 : 0.185) * mult.torsoW;
    const torsoPts = [
      new THREE.Vector2(0.004, -0.09),
      new THREE.Vector2(wBottom, -0.04),
      new THREE.Vector2(wBottom * 1.04, torsoH * 0.14),
      new THREE.Vector2(wWaist, torsoH * 0.38),
      new THREE.Vector2(wChest, torsoH * 0.72),
      new THREE.Vector2(wChest * 0.92, torsoH * 0.92),
      new THREE.Vector2(0.068, torsoH * 1.02),
      new THREE.Vector2(0.004, torsoH * 1.04),
    ];
    const torsoGeo = new THREE.LatheGeometry(torsoPts, radialSeg + 4);
    torsoGeo.scale(1.0, 1.0, 0.78);
    torsoGeo.translate(0, hipY, 0);
    torsoGeo.computeVertexNormals();
    bindGeometryDualBoneY(
      torsoGeo,
      boneIndex.get('Hips')!,
      boneIndex.get('Chest')!,
      hipY,
      hipY + torsoH * 0.75
    );
    const torsoMesh = new THREE.SkinnedMesh(torsoGeo, torsoMat);
    torsoMesh.name = 'Character_Torso_Skinned';
    torsoMesh.castShadow = true;
    torsoMesh.receiveShadow = true;
    torsoMesh.bind(skeleton);
    torsoMesh.frustumCulled = false;
    root.add(torsoMesh);
    skinnedMeshes.push(torsoMesh);
    track(torsoGeo);

    // Separate layered clothing accents (saree pallu, hoodie collar, jacket lapels, kurta placket)
    if (hasOutfit && (spec.outfitStyle === 'saree' || spec.outfitStyle === 'dress')) {
      const skirtGeo = new THREE.CylinderGeometry(
        wBottom * 0.95,
        wBottom * 1.48,
        spec.outfitStyle === 'saree' ? legLen * 0.9 : legLen * 0.52,
        radialSeg
      );
      attachSkinned('Outfit_Skirt', skirtGeo, outfitMat, 'Hips');
      if (spec.outfitStyle === 'saree') {
        const palluGeo = new THREE.TorusGeometry(wChest * 0.88, 0.036, 10, 24);
        palluGeo.rotateY(0.55);
        palluGeo.rotateX(0.45);
        palluGeo.translate(0.02, 0.04, 0.03);
        attachSkinned('Outfit_SareePallu', palluGeo, outfitAccentMat, 'Chest');
      }
    } else if (hasOutfit && spec.outfitStyle === 'hoodie') {
      const hoodGeo = new THREE.TorusGeometry(0.115, 0.036, 10, 20);
      hoodGeo.rotateX(Math.PI / 2 - 0.15);
      hoodGeo.translate(0, 0.16, -0.02);
      attachSkinned('Outfit_HoodieCollar', hoodGeo, outfitAccentMat, 'Chest');
    } else if (hasOutfit && spec.outfitStyle === 'jacket') {
      const zipGeo = new THREE.BoxGeometry(0.018, torsoH * 0.72, 0.025);
      zipGeo.translate(0, -0.08, wChest * 0.74);
      attachSkinned('Outfit_JacketZipper', zipGeo, goldMat, 'Chest');
    } else if (hasOutfit && spec.outfitStyle === 'kurta') {
      const placketGeo = new THREE.BoxGeometry(0.036, torsoH * 0.34, 0.022);
      placketGeo.translate(0, 0.05, wChest * 0.75);
      attachSkinned('Outfit_KurtaPlacket', placketGeo, outfitAccentMat, 'Chest');
    }
  }

  // Belly patch on animals
  if (isAnimal) {
    const bellyGeo = new THREE.SphereGeometry(0.13 * mult.torsoW, 16, 14);
    bellyGeo.scale(0.85, 1.35, 0.55);
    bellyGeo.translate(0, -0.05, 0.105);
    attachSkinned('Animal_BellyPatch', bellyGeo, secondaryFurMat, 'Spine');
  }

  // --- Neck ---
  {
    const neckGeo = buildOrganicLimbGeometry(0.068, 0.064, 0.078, headRadius * 0.95 + 0.05, 14);
    neckGeo.translate(0, headRadius * 0.95 + 0.05, 0);
    attachSkinned('Character_Neck', neckGeo, bodySurfaceMat, 'Neck');
  }

  // --- Arms, Palms & Individual 5 Articulated Fingers per Hand ---
  const buildArm = (side: 'Left' | 'Right') => {
    const s = side === 'Left' ? 1 : -1;
    const uaGeo = buildOrganicLimbGeometry(
      0.062 * mult.limbScale,
      0.054 * mult.limbScale,
      0.048 * mult.limbScale,
      upperArmLen,
      14
    );
    attachSkinned(`${side}_UpperArm`, uaGeo, armMat, `${side}UpperArm`);

    const faGeo = buildOrganicLimbGeometry(
      0.048 * mult.limbScale,
      0.044 * mult.limbScale,
      0.038 * mult.limbScale,
      foreArmLen,
      14
    );
    attachSkinned(`${side}_ForeArm`, faGeo, bodySurfaceMat, `${side}ForeArm`);

    // Sculpted palm
    const palmGeo = new THREE.BoxGeometry(0.076, 0.078, 0.036);
    palmGeo.translate(0, -0.04, 0);
    attachSkinned(`${side}_Palm`, palmGeo, bodySurfaceMat, `${side}Hand`);

    // Watch accessory on left wrist
    if (!isAnimal && side === 'Left' && spec.accessory === 'watch') {
      const watchBand = new THREE.TorusGeometry(0.042 * mult.limbScale, 0.008, 8, 18);
      watchBand.rotateX(Math.PI / 2);
      watchBand.translate(0, -foreArmLen + 0.02, 0);
      attachSkinned('Accessory_WatchBand', watchBand, goldMat, 'LeftForeArm');
    }

    // 5 Real individually rigged finger meshes bound to their own finger bones
    const fingerSpecs: Array<{ name: string; len: number; r: number }> = [
      { name: `${side}Thumb`, len: 0.048, r: 0.0115 },
      { name: `${side}Index`, len: 0.062, r: 0.0095 },
      { name: `${side}Middle`, len: 0.068, r: 0.01 },
      { name: `${side}Ring`, len: 0.062, r: 0.0095 },
      { name: `${side}Pinky`, len: 0.05, r: 0.0082 },
    ];
    for (const f of fingerSpecs) {
      const fGeo = new THREE.CapsuleGeometry(f.r, f.len * 0.65, 4, 8);
      fGeo.translate(0, -f.len * 0.5, 0);
      attachSkinned(`${f.name}_Mesh`, fGeo, bodySurfaceMat, f.name);
    }

    // Keep unused warning quiet
    void s;
  };
  buildArm('Left');
  buildArm('Right');

  // --- Legs & Feet / Hooves ---
  const buildLeg = (side: 'Left' | 'Right') => {
    const ulGeo = buildOrganicLimbGeometry(
      0.082 * mult.limbScale,
      0.072 * mult.limbScale,
      0.062 * mult.limbScale,
      legLen * 0.52,
      14
    );
    attachSkinned(`${side}_UpperLeg`, ulGeo, legMat, `${side}UpperLeg`);

    const llGeo = buildOrganicLimbGeometry(
      0.062 * mult.limbScale,
      0.054 * mult.limbScale,
      0.046 * mult.limbScale,
      legLen * 0.48,
      14
    );
    attachSkinned(`${side}_LowerLeg`, llGeo, legMat, `${side}LowerLeg`);

    const footGeo =
      isAnimal && (spec.species === 'donkey' || spec.species === 'cow' || spec.species === 'goat')
        ? new THREE.CylinderGeometry(0.05, 0.064, 0.075, 14)
        : new THREE.BoxGeometry(0.098, 0.068, 0.19);
    footGeo.translate(0, 0.01, 0.035);
    attachSkinned(`${side}_Foot`, footGeo, shoeMat, `${side}Foot`);
  };
  buildLeg('Left');
  buildLeg('Right');

  // --- Sculpted Head with ALL 14 REAL VERTEX-DEFORMING MORPH TARGETS ---
  const hasSnout =
    isAnimal &&
    ['donkey', 'fox', 'dog', 'lion', 'cow', 'goat', 'monkey', 'panda', 'cat'].includes(spec.species);
  const snoutLen =
    spec.species === 'donkey'
      ? 0.18
      : spec.species === 'fox'
        ? 0.165
        : spec.species === 'dog' || spec.species === 'cow'
          ? 0.135
          : spec.species === 'lion'
            ? 0.115
            : hasSnout
              ? 0.085
              : 0;

  const headGeo = buildSculptedHeadGeometry({
    radiusX: headRadius * (isAnimal ? 1.04 : 0.94),
    radiusY: headRadius * (isAnimal ? 0.96 : 1.06),
    radiusZ: headRadius * (isAnimal ? 1.0 : 0.98),
    faceShape: spec.faceShape,
    snoutLength: snoutLen,
    widthSegments: isSoftwareGl ? 24 : 32,
    heightSegments: isSoftwareGl ? 18 : 24,
  });
  const headMesh = attachSkinned('Character_Head_Morph', headGeo, bodySurfaceMat, 'Head');
  headMesh.updateMorphTargets();
  morphMeshes.push(headMesh);

  // Subtle face details mounted directly on the Head bone so they ride every nod, tilt & turn
  const headGroup = bones.head;

  // Inner mouth cavity + teeth + tongue (attached to head & jaw)
  const cavityGeo = track(new THREE.SphereGeometry(headRadius * 0.24, 14, 10));
  cavityGeo.scale(1.25, 0.72, 0.55);
  const cavityMesh = new THREE.Mesh(cavityGeo, darkCavityMat);
  cavityMesh.position.set(0, -headRadius * 0.34, headRadius * 0.68 + snoutLen * 0.72);
  cavityMesh.scale.setScalar(0.35);
  headGroup.add(cavityMesh);

  const upperTeethGeo = track(new THREE.BoxGeometry(headRadius * 0.32, headRadius * 0.075, 0.025));
  const upperTeeth = new THREE.Mesh(upperTeethGeo, teethMat);
  upperTeeth.position.set(0, -headRadius * 0.25, headRadius * 0.78 + snoutLen * 0.76);
  headGroup.add(upperTeeth);

  const tongueGeo = track(new THREE.SphereGeometry(headRadius * 0.14, 12, 10));
  tongueGeo.scale(1.15, 0.4, 1.35);
  const tongueMesh = new THREE.Mesh(tongueGeo, tongueMat);
  tongueMesh.position.set(0, -0.055, headRadius * 0.32 + snoutLen * 0.6);
  bones.jaw.add(tongueMesh);

  // Sculpted human nose / animal wet button nose
  if (isAnimal) {
    const noseGeo = track(new THREE.SphereGeometry(headRadius * 0.15, 16, 12));
    noseGeo.scale(1.25, 0.85, 0.9);
    const nose = new THREE.Mesh(noseGeo, spec.species === 'cow' || spec.species === 'cat' ? pinkMat : noseDarkMat);
    nose.position.set(0, -headRadius * 0.12, headRadius * 0.94 + snoutLen * 0.95);
    headGroup.add(nose);
  } else {
    const noseGeo = track(new THREE.ConeGeometry(headRadius * 0.11, headRadius * 0.22, 12));
    noseGeo.rotateX(Math.PI * 0.45);
    const nose = new THREE.Mesh(noseGeo, bodySurfaceMat);
    nose.position.set(0, -headRadius * 0.04, headRadius * 0.96);
    headGroup.add(nose);
  }

  // Panda eye patches / Monkey face mask
  if (isAnimal && spec.species === 'panda') {
    for (const s of [-1, 1]) {
      const patchGeo = track(new THREE.SphereGeometry(headRadius * 0.24, 16, 12));
      patchGeo.scale(1.0, 1.25, 0.45);
      const patch = new THREE.Mesh(patchGeo, secondaryFurMat);
      patch.position.set(s * headRadius * 0.36, headRadius * 0.14, headRadius * 0.82);
      patch.rotation.z = s * -0.22;
      headGroup.add(patch);
    }
  } else if (isAnimal && spec.species === 'monkey') {
    const maskGeo = track(new THREE.SphereGeometry(headRadius * 0.66, 16, 14));
    maskGeo.scale(1.0, 0.82, 0.56);
    const mask = new THREE.Mesh(maskGeo, secondaryFurMat);
    mask.position.set(0, -headRadius * 0.06, headRadius * 0.6);
    headGroup.add(mask);
  }

  // Expressive Eyes (sclera + radial iris + twin glossy catchlights + eyelids)
  const scleraMat = track(
    new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.1, clearcoat: 0.88 })
  );
  const irisMat = track(
    new THREE.MeshPhysicalMaterial({ map: irisTex, roughness: 0.12, clearcoat: 0.9 })
  );
  const eyeRadius = headRadius * (isAnimal ? 0.2 : 0.185);
  const makeEye = (parent: THREE.Bone) => {
    const scleraGeo = track(new THREE.SphereGeometry(eyeRadius, 18, 14));
    const sclera = new THREE.Mesh(scleraGeo, scleraMat);
    parent.add(sclera);

    const irisGeo = track(new THREE.SphereGeometry(eyeRadius * 0.62, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.52));
    irisGeo.rotateX(Math.PI / 2);
    const iris = new THREE.Mesh(irisGeo, irisMat);
    iris.position.z = eyeRadius * 0.58;
    parent.add(iris);

    const catchMat = track(new THREE.MeshBasicMaterial({ color: 0xffffff }));
    const c1 = new THREE.Mesh(track(new THREE.SphereGeometry(eyeRadius * 0.16, 8, 8)), catchMat);
    c1.position.set(eyeRadius * 0.22, eyeRadius * 0.22, eyeRadius * 0.98);
    const c2 = new THREE.Mesh(track(new THREE.SphereGeometry(eyeRadius * 0.08, 8, 8)), catchMat);
    c2.position.set(-eyeRadius * 0.14, -eyeRadius * 0.14, eyeRadius * 0.98);
    parent.add(c1, c2);

    const upperLidGeo = track(new THREE.SphereGeometry(eyeRadius * 1.1, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.52));
    const upperLid = new THREE.Mesh(upperLidGeo, bodySurfaceMat);
    upperLid.rotation.x = -0.88;
    parent.add(upperLid);

    const lowerLidGeo = track(new THREE.SphereGeometry(eyeRadius * 1.09, 16, 10, 0, Math.PI * 2, Math.PI * 0.48, Math.PI * 0.52));
    const lowerLid = new THREE.Mesh(lowerLidGeo, bodySurfaceMat);
    lowerLid.rotation.x = 0.72;
    parent.add(lowerLid);

    return { upperLid, lowerLid };
  };
  const leftEyeParts = makeEye(bones.leftEye);
  const rightEyeParts = makeEye(bones.rightEye);

  // Expressive Eyebrows
  const browGeo = track(new THREE.BoxGeometry(headRadius * 0.34, headRadius * 0.068, 0.036));
  const browL = new THREE.Mesh(browGeo, hairMat);
  browL.position.set(headRadius * 0.34, headRadius * 0.42, headRadius * 0.88);
  const browR = new THREE.Mesh(browGeo, hairMat);
  browR.position.set(-headRadius * 0.34, headRadius * 0.42, headRadius * 0.88);
  headGroup.add(browL, browR);

  // --- Human Layered Hairstyles ---
  if (!isAnimal) {
    const capGeo = track(new THREE.SphereGeometry(headRadius * 1.06, 24, 18, 0, Math.PI * 2, 0, Math.PI * 0.58));
    capGeo.scale(0.98, 1.04, 1.02);
    const hairCap = new THREE.Mesh(capGeo, hairMat);
    hairCap.position.y = headRadius * 0.06;
    hairCap.rotation.x = -0.18;
    headGroup.add(hairCap);

    if (spec.hairStyle === 'long-flowing' || spec.hairStyle === 'bob') {
      const len = spec.hairStyle === 'long-flowing' ? headRadius * 2.1 : headRadius * 1.1;
      const drapeGeo = track(new THREE.CylinderGeometry(headRadius * 1.0, headRadius * 1.14, len, 18, 1, false, Math.PI * 0.55, Math.PI * 0.9));
      drapeGeo.rotateY(Math.PI);
      const drape = new THREE.Mesh(drapeGeo, hairMat);
      drape.position.set(0, -len * 0.32, -headRadius * 0.1);
      headGroup.add(drape);
    } else if (spec.hairStyle === 'ponytail') {
      const ponyGeo = track(new THREE.ConeGeometry(headRadius * 0.32, headRadius * 1.35, 14));
      ponyGeo.rotateX(Math.PI * 0.82);
      const pony = new THREE.Mesh(ponyGeo, hairMat);
      pony.position.set(0, -headRadius * 0.15, -headRadius * 1.05);
      headGroup.add(pony);
    } else if (spec.hairStyle === 'bun') {
      const bunGeo = track(new THREE.SphereGeometry(headRadius * 0.44, 16, 14));
      const bun = new THREE.Mesh(bunGeo, hairMat);
      bun.position.set(0, headRadius * 0.55, -headRadius * 0.88);
      headGroup.add(bun);
    } else if (spec.hairStyle === 'curly') {
      for (let i = 0; i < 9; i++) {
        const a = (i / 9) * Math.PI * 2;
        const puffGeo = track(new THREE.SphereGeometry(headRadius * 0.3, 12, 10));
        const puff = new THREE.Mesh(puffGeo, hairMat);
        puff.position.set(Math.cos(a) * headRadius * 0.72, headRadius * 0.74, Math.sin(a) * headRadius * 0.64);
        headGroup.add(puff);
      }
    } else if (spec.hairStyle === 'spiky') {
      for (let i = -2; i <= 2; i++) {
        const spikeGeo = track(new THREE.ConeGeometry(headRadius * 0.22, headRadius * 0.62, 8));
        const spike = new THREE.Mesh(spikeGeo, hairMat);
        spike.position.set(i * headRadius * 0.26, headRadius * 1.08, headRadius * 0.12);
        spike.rotation.z = -i * 0.2;
        spike.rotation.x = 0.22;
        headGroup.add(spike);
      }
    }
  }

  // --- Species-Specific Animal Ears, Mane & Tail ---
  if (isAnimal && bones.earLeft && bones.earRight) {
    const buildEar = (parent: THREE.Bone, side: number) => {
      if (spec.species === 'donkey') {
        const earGeo = track(new THREE.CapsuleGeometry(headRadius * 0.16, headRadius * 0.78, 6, 12));
        earGeo.translate(0, headRadius * 0.46, 0);
        const ear = new THREE.Mesh(earGeo, bodySurfaceMat);
        ear.rotation.z = side * -0.18;
        parent.add(ear);
        const innerGeo = track(new THREE.CapsuleGeometry(headRadius * 0.085, headRadius * 0.56, 4, 8));
        innerGeo.translate(0, headRadius * 0.46, headRadius * 0.1);
        parent.add(new THREE.Mesh(innerGeo, pinkMat));
      } else if (spec.species === 'fox' || spec.species === 'cat' || spec.species === 'dog') {
        const earGeo = track(new THREE.ConeGeometry(headRadius * 0.24, headRadius * 0.56, 12));
        earGeo.translate(0, headRadius * 0.26, 0);
        const ear = new THREE.Mesh(earGeo, spec.species === 'fox' ? bodySurfaceMat : bodySurfaceMat);
        ear.rotation.z = side * -0.22;
        parent.add(ear);
      } else {
        // Round ears for Panda, Monkey, Lion, Cow, Goat
        const earGeo = track(new THREE.SphereGeometry(headRadius * 0.26, 14, 12));
        earGeo.scale(1.0, 1.0, 0.5);
        const ear = new THREE.Mesh(earGeo, spec.species === 'panda' ? secondaryFurMat : bodySurfaceMat);
        parent.add(ear);
      }
    };
    buildEar(bones.earLeft, 1);
    buildEar(bones.earRight, -1);

    if (spec.species === 'lion') {
      const maneMat = track(
        new THREE.MeshPhysicalMaterial({
          color: new THREE.Color(spec.furSecondaryColor),
          roughness: 0.85,
          sheen: 0.4,
        })
      );
      for (let i = 0; i < 14; i++) {
        const a = (i / 14) * Math.PI * 2;
        const tuft = new THREE.Mesh(track(new THREE.ConeGeometry(headRadius * 0.34, headRadius * 0.72, 10)), maneMat);
        tuft.position.set(Math.cos(a) * headRadius * 1.04, Math.sin(a) * headRadius * 1.02, -headRadius * 0.22);
        tuft.rotation.z = a - Math.PI / 2;
        headGroup.add(tuft);
      }
    }
  }

  if (isAnimal && bones.tail && bones.tailTip) {
    const tailLen = spec.species === 'fox' ? 0.52 : spec.species === 'monkey' ? 0.62 : 0.38;
    const tailRad = spec.species === 'fox' ? 0.088 : spec.species === 'panda' ? 0.065 : 0.042;
    const tailGeo = track(new THREE.CapsuleGeometry(tailRad, tailLen, 6, 12));
    tailGeo.rotateX(Math.PI * 0.45);
    tailGeo.translate(0, 0.02, -tailLen * 0.5);
    bones.tail.add(new THREE.Mesh(tailGeo, bodySurfaceMat));

    const tipGeo = track(new THREE.SphereGeometry(tailRad * (spec.species === 'fox' ? 1.15 : 1.3), 12, 10));
    bones.tailTip.add(new THREE.Mesh(tipGeo, secondaryFurMat));
  }

  // --- Human Accessories ---
  if (spec.accessory === 'glasses') {
    const frameMat = track(new THREE.MeshStandardMaterial({ color: 0x18181b, roughness: 0.28, metalness: 0.75 }));
    for (const s of [-1, 1]) {
      const ring = new THREE.Mesh(track(new THREE.TorusGeometry(eyeRadius * 1.28, 0.01, 8, 22)), frameMat);
      ring.position.set(s * headRadius * 0.34, headRadius * 0.14, headRadius * 0.98);
      headGroup.add(ring);
    }
    const bridge = new THREE.Mesh(track(new THREE.BoxGeometry(headRadius * 0.28, 0.014, 0.018)), frameMat);
    bridge.position.set(0, headRadius * 0.16, headRadius * 0.98);
    headGroup.add(bridge);
  } else if (spec.accessory === 'necklace') {
    const neckRing = new THREE.Mesh(track(new THREE.TorusGeometry(0.11, 0.012, 8, 24)), goldMat);
    neckRing.rotateX(Math.PI / 2 - 0.18);
    neckRing.position.set(0, 0.15, 0.03);
    bones.chest.add(neckRing);
  } else if (spec.accessory === 'earrings') {
    for (const s of [-1, 1]) {
      const stud = new THREE.Mesh(track(new THREE.SphereGeometry(0.022, 10, 10)), goldMat);
      stud.position.set(s * headRadius * 1.0, -headRadius * 0.08, 0.01);
      headGroup.add(stud);
    }
  } else if (spec.accessory === 'crown') {
    const crownGeo = track(new THREE.CylinderGeometry(headRadius * 0.72, headRadius * 0.62, headRadius * 0.38, 12));
    const crown = new THREE.Mesh(crownGeo, goldMat);
    crown.position.set(0, headRadius * 1.08, 0);
    headGroup.add(crown);
  } else if (spec.accessory === 'cap') {
    const capTop = new THREE.Mesh(
      track(new THREE.SphereGeometry(headRadius * 1.08, 20, 12, 0, Math.PI * 2, 0, Math.PI * 0.48)),
      outfitMat
    );
    capTop.position.set(0, headRadius * 0.14, 0);
    const visor = new THREE.Mesh(track(new THREE.BoxGeometry(headRadius * 1.25, 0.024, headRadius * 0.78)), outfitAccentMat);
    visor.position.set(0, headRadius * 0.38, headRadius * 0.85);
    visor.rotation.x = 0.18;
    headGroup.add(capTop, visor);
  }

  // --- Studio Props, Stool & Universal Reaction VFX ---
  const stoolProp = createStudioStool(root, disposables, '#38BDF8', 0.34);
  const headPropAnchor = new THREE.Group();
  headPropAnchor.name = 'HeadPropAnchor';
  headGroup.add(headPropAnchor);
  const propRig = createCharacterProps({
    headPivot: headPropAnchor,
    bodyPivot: root,
    rightHandPivot: bones.rightHand,
    leftHandPivot: bones.leftHand,
    isAnimal,
    handScale: 0.78,
    headScale: 0.46,
    eyeY: headRadius * 0.14,
    eyeZ: headRadius * 0.96,
    crownY: headRadius * 1.02,
  });
  const reactionVfx = createUniversalReactionVfx(headGroup, disposables, {
    eyeOffsetX: headRadius * 0.34,
    eyeY: headRadius * 0.12,
    faceZ: headRadius * 0.96,
    orbitRadius: headRadius * 2.2,
    veinPos: [headRadius * 0.56, headRadius * 0.65, headRadius * 0.72],
  });

  const mixer = new THREE.AnimationMixer(root);
  const actionSmoother = createActionSmoother();
  const smoothedVisemes: VisemeWeights = { ...ZERO_VISEMES };

  let currentExpr: GeneratorExpression = spec.expression;
  let currentGesture: GeneratorHandGesture = spec.handGesture;
  let smoothedEnergy = 0;

  const setMorph = (name: string, value: number) => {
    const dict = headMesh.morphTargetDictionary;
    const inf = headMesh.morphTargetInfluences;
    if (!dict || !inf) return;
    const idx = dict[name];
    if (typeof idx === 'number') inf[idx] = THREE.MathUtils.clamp(value, 0, 1);
  };

  function applyExpression(expr: GeneratorExpression) {
    currentExpr = expr;
    let smile = 0;
    let browLPos = 0;
    let browRPos = 0;
    let browRot = 0;
    let lidTop = -0.88;
    let jawBase = 0;
    switch (expr) {
      case 'happy':
        smile = 0.82;
        browLPos = 0.018;
        browRPos = 0.018;
        browRot = 0.06;
        break;
      case 'sad':
        smile = 0;
        browLPos = 0.015;
        browRPos = 0.015;
        browRot = 0.24;
        lidTop = -0.52;
        break;
      case 'angry':
        smile = 0;
        browLPos = -0.024;
        browRPos = -0.024;
        browRot = -0.26;
        lidTop = -0.62;
        break;
      case 'surprised':
        smile = 0.1;
        browLPos = 0.042;
        browRPos = 0.042;
        lidTop = -1.1;
        jawBase = 0.42;
        break;
      case 'neutral':
      default:
        break;
    }
    setMorph('mouthSmile', smile);
    setMorph('jawOpen', jawBase);
    setMorph('mouthOpen', jawBase * 0.9);
    browL.position.y = headRadius * 0.42 + browLPos;
    browR.position.y = headRadius * 0.42 + browRPos;
    browL.rotation.z = browRot;
    browR.rotation.z = -browRot;
    leftEyeParts.upperLid.rotation.x = lidTop;
    rightEyeParts.upperLid.rotation.x = lidTop;
  }

  function applyGesture(gesture: GeneratorHandGesture, timeSec = 0, energy = 0) {
    currentGesture = gesture;
    applyHandGestureToBones(bones, gesture, timeSec, energy);
  }

  applyExpression(spec.expression);
  applyGesture(spec.handGesture, 0, 0);

  function update(state: TalkingAnimationState, dt: number) {
    const t = state.timeSec;
    const active = state.isSpeaking && state.energy > 0.02;
    smoothedEnergy = THREE.MathUtils.damp(smoothedEnergy, active ? state.energy : 0, 14, dt);

    const v = active ? state.visemes : ZERO_VISEMES;
    (Object.keys(ZERO_VISEMES) as Array<keyof VisemeWeights>).forEach((k) => {
      smoothedVisemes[k] = THREE.MathUtils.damp(smoothedVisemes[k], v[k] ?? 0, 20, dt);
    });

    const jawOpen = THREE.MathUtils.clamp(
      smoothedVisemes.AA * 0.95 +
        smoothedVisemes.OH * 0.72 +
        smoothedVisemes.EE * 0.45 +
        smoothedVisemes.IH * 0.35 +
        smoothedVisemes.OU * 0.3 +
        smoothedEnergy * 0.14,
      0,
      1
    );

    // Real vertex-deforming morph targets driven every frame
    setMorph('viseme_aa', smoothedVisemes.AA);
    setMorph('viseme_E', smoothedVisemes.EE);
    setMorph('viseme_I', smoothedVisemes.IH);
    setMorph('viseme_O', smoothedVisemes.OH);
    setMorph('viseme_U', smoothedVisemes.OU);
    setMorph('viseme_FF', smoothedVisemes.FV);
    setMorph('viseme_PP', smoothedVisemes.MBP);
    setMorph('viseme_TH', smoothedVisemes.IH * 0.55);
    setMorph('jawOpen', jawOpen);
    setMorph('mouthOpen', jawOpen * 0.92);
    setMorph('mouthClose', smoothedVisemes.MBP);
    setMorph('mouthFunnel', smoothedVisemes.OH * 0.85);
    setMorph('mouthPucker', smoothedVisemes.OU * 0.9);
    const rx = state.reaction ?? expressionToReaction(currentExpr);
    const smileVal =
      rx === 'funny' || rx === 'laughing' || rx === 'love' || rx === 'party'
        ? 0.78
        : currentExpr === 'happy'
          ? 0.72
          : 0.08;
    setMorph('mouthSmile', smileVal * (1 - smoothedVisemes.OU * 0.5));

    // Real physical Jaw bone rotation + cavity reveal
    bones.jaw.rotation.x = jawOpen * 0.44;
    cavityMesh.scale.set(0.75 + jawOpen * 0.5, 0.18 + jawOpen * 0.95, 0.55);
    upperTeeth.visible = jawOpen > 0.16;

    // Automatic eye blinking
    const blinkCycle = t % 3.6;
    const blinkAmt =
      blinkCycle > 3.42 ? Math.sin(((blinkCycle - 3.42) / 0.18) * Math.PI) : 0;
    const baseLid = currentExpr === 'sad' ? -0.52 : currentExpr === 'angry' ? -0.62 : currentExpr === 'surprised' ? -1.08 : -0.88;
    leftEyeParts.upperLid.rotation.x = THREE.MathUtils.lerp(baseLid, 0.14, blinkAmt);
    rightEyeParts.upperLid.rotation.x = THREE.MathUtils.lerp(baseLid, 0.14, blinkAmt);

    // Subtle eye gaze
    const gazeYaw = (state.lookAtYaw ?? 0) * 0.25 + Math.sin(t * 0.85) * 0.06;
    bones.leftEye.rotation.y = gazeYaw;
    bones.rightEye.rotation.y = gazeYaw;

    // Full-body action locomotion (walk, run, dance, sit, jump, work tools)
    const activeAction: ActionType = state.action ?? 'stand';
    const ap = updateActionPose(actionSmoother, activeAction, t, smoothedEnergy, dt, {
      hideStool: isAnimal || state.hideStool,
      backgroundId: state.backgroundId,
      customPoseOverride: state.customPoseOverride,
    });

    bones.hips.position.set(0, hipY + ap.bodyY, ap.bodyZ);
    bones.hips.rotation.set(ap.bodyRotX, ap.bodyRotY, ap.bodyRotZ);
    bones.leftUpperLeg.rotation.x = ap.leftHipX;
    bones.rightUpperLeg.rotation.x = ap.rightHipX;
    bones.leftLowerLeg.rotation.x = ap.leftKneeX;
    bones.rightLowerLeg.rotation.x = ap.rightKneeX;

    // Head talk bounce + gentle idle sway
    const headPitch = active ? Math.sin(t * 5.4) * smoothedEnergy * 0.09 : Math.sin(t * 1.4) * 0.025;
    bones.head.rotation.set(ap.headAddX + headPitch, ap.headAddY + (state.lookAtYaw ?? 0) * 0.4, ap.headAddZ + Math.sin(t * 1.2) * 0.03);

    // Hand gestures & talking animation
    const gestureToUse: GeneratorHandGesture =
      activeAction === 'wave'
        ? 'wave'
        : active
          ? currentGesture === 'rest'
            ? 'talking'
            : currentGesture
          : currentGesture;
    applyHandGestureToBones(bones, gestureToUse, t, smoothedEnergy);

    // Animal ears & tail animation
    if (bones.earLeft && bones.earRight) {
      const earBob = Math.sin(t * (active ? 6.2 : 2.1)) * (active ? 0.14 + smoothedEnergy * 0.14 : 0.045);
      bones.earLeft.rotation.z = -earBob;
      bones.earRight.rotation.z = earBob;
    }
    if (bones.tail && bones.tailTip) {
      const wag = Math.sin(t * (active ? 7.5 : 3.1)) * (active ? 0.36 : 0.18);
      bones.tail.rotation.y = wag;
      bones.tailTip.rotation.y = wag * 0.65;
    }

    // Studio stool + props + reaction VFX
    stoolProp.visible = ap.stoolScale > 0.02;
    if (stoolProp.visible) stoolProp.scale.setScalar(Math.max(0.01, ap.stoolScale));
    propRig.update(state.prop ?? 'none', t, smoothedEnergy);
    reactionVfx.update(rx, t, smoothedEnergy, 0);

    // Avoid unused warning
    void config;
  }

  function dispose() {
    mixer.stopAllAction();
    propRig.dispose();
    disposables.forEach((d) => {
      try {
        d.dispose();
      } catch {
        // Ignore
      }
    });
  }

  return {
    root,
    mixer,
    headMorphMesh: headMesh,
    update,
    dispose,
    spec,
    skeleton,
    bones,
    skinnedMeshes,
    morphMeshes,
    upperLidL: leftEyeParts.upperLid,
    upperLidR: rightEyeParts.upperLid,
    lowerLidL: leftEyeParts.lowerLid,
    lowerLidR: rightEyeParts.lowerLid,
    browL,
    browR,
    applyExpression,
    applyGesture,
  };
}
