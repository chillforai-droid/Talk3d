import * as THREE from 'three';
import type { ActionType, CharacterConfig, ReactionType, VisemeWeights } from '../../types/talk3d';
import type { TalkingAnimationState } from '../characterRig';
import { createActionSmoother, createStudioStool, updateActionPose } from '../actionAnimator';
import { createCharacterProps } from '../propBuilder';
import { createUniversalReactionVfx } from '../reactionVfx';
import { createSpeechMotionTracker, updateNaturalSpeechMotion } from '../naturalSpeechMotion';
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
  const chestScale = THREE.MathUtils.clamp(spec.chestSize ?? 1.0, 0.72, 1.48);
  const waistScale = THREE.MathUtils.clamp(spec.waistSize ?? 1.0, 0.7, 1.38);
  const hipScale = THREE.MathUtils.clamp(spec.hipSize ?? 1.0, 0.76, 1.42);
  const shoulderScale = THREE.MathUtils.clamp(spec.shoulderSize ?? 1.0, 0.8, 1.32);
  const customHeight = THREE.MathUtils.clamp(spec.heightScale ?? 1.0, 0.84, 1.22);
  const totalHeightScale = mult.heightScale * customHeight;
  const radialSeg = isSoftwareGl ? 14 : 22;

  const hipY = 0.88 * totalHeightScale;
  const torsoH = 0.56 * totalHeightScale;
  const shoulderW = (isFemale ? 0.3 : 0.35) * mult.torsoW * shoulderScale;
  const upperArmLen = 0.28 * totalHeightScale;
  const foreArmLen = 0.26 * totalHeightScale;
  const legLen = 0.82 * totalHeightScale;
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
    // CRITICAL: BufferGeometry.applyMatrix4 does NOT transform morphAttributes!
    // When morphTargetsRelative === false (absolute positions), leaving morphAttributes
    // in bone-local space collapses the sculpted head toward the origin whenever any morph fires.
    if (geo.morphAttributes?.position) {
      const tmpV = new THREE.Vector3();
      for (const attr of geo.morphAttributes.position) {
        if (attr instanceof THREE.BufferAttribute) {
          for (let i = 0; i < attr.count; i++) {
            tmpV.fromBufferAttribute(attr, i).applyMatrix4(localToRoot);
            attr.setXYZ(i, tmpV.x, tmpV.y, tmpV.z);
          }
          attr.needsUpdate = true;
        }
      }
    }
    if (geo.morphAttributes?.normal) {
      const normalMat = new THREE.Matrix3().getNormalMatrix(localToRoot);
      const tmpN = new THREE.Vector3();
      for (const attr of geo.morphAttributes.normal) {
        if (attr instanceof THREE.BufferAttribute) {
          for (let i = 0; i < attr.count; i++) {
            tmpN.fromBufferAttribute(attr, i).applyMatrix3(normalMat).normalize();
            attr.setXYZ(i, tmpN.x, tmpN.y, tmpN.z);
          }
          attr.needsUpdate = true;
        }
      }
    }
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
      bumpScale: 0.0028,
      roughness: 0.84,
      metalness: 0.0,
      sheen: 0.06,
      sheenRoughness: 0.82,
      sheenColor: new THREE.Color(spec.hairColor).lerp(new THREE.Color('#6B4423'), 0.14),
      envMapIntensity: 0.42,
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

  const resolvedBottom =
    spec.bottomStyle && spec.bottomStyle !== 'auto'
      ? spec.bottomStyle
      : spec.outfitStyle === 'none'
        ? 'none'
        : spec.outfitStyle === 'saree'
          ? 'saree-drape'
          : spec.outfitStyle === 'dress'
            ? 'skirt'
            : 'pants';
  const bottomHex =
    spec.bottomColor ??
    (resolvedBottom === 'saree-drape' || resolvedBottom === 'lehenga' || resolvedBottom === 'skirt'
      ? spec.outfitColor
      : resolvedBottom === 'jeans'
        ? '#2B4266'
        : '#1E293B');

  const pantsMat = track(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color(bottomHex),
      bumpMap: fabricSet.bumpMap,
      bumpScale: resolvedBottom === 'jeans' ? 0.004 : 0.0022,
      roughness: resolvedBottom === 'jeans' ? 0.88 : resolvedBottom === 'lehenga' ? 0.55 : 0.82,
      metalness: resolvedBottom === 'lehenga' || resolvedBottom === 'saree-drape' ? 0.08 : 0.0,
    })
  );

  const resolvedShoeStyle = spec.shoeStyle ?? 'sneakers';
  const resolvedShoeHex =
    spec.shoeColor ??
    (isAnimal && (spec.species === 'donkey' || spec.species === 'cow' || spec.species === 'goat')
      ? '#26211e'
      : '#18181b');
  const shoeMat = track(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color(resolvedShoeHex),
      roughness: resolvedShoeStyle === 'heels' ? 0.2 : 0.34,
      metalness: resolvedShoeStyle === 'heels' ? 0.22 : 0.08,
    })
  );

  const goldMat = track(
    new THREE.MeshStandardMaterial({ color: 0xfbbf24, roughness: 0.22, metalness: 0.88 })
  );
  const steelMat = track(
    new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.24, metalness: 0.9 })
  );
  const darkCavityMat = track(new THREE.MeshStandardMaterial({ color: 0x2b0b12, roughness: 0.92 }));
  const teethMat = track(new THREE.MeshStandardMaterial({ color: 0xfffdf9, roughness: 0.22 }));
  const tongueMat = track(new THREE.MeshStandardMaterial({ color: 0xf43f5e, roughness: 0.34 }));
  const noseDarkMat = track(
    new THREE.MeshPhysicalMaterial({ color: 0x18181b, roughness: 0.14, clearcoat: 0.9 })
  );
  const pinkMat = track(new THREE.MeshStandardMaterial({ color: 0xf9a8d4, roughness: 0.6 }));

  const hasOutfit = spec.outfitStyle !== 'none';
  const isCroppedTop = hasOutfit && (spec.outfitStyle === 'croptop' || spec.outfitStyle === 'blouse');
  const isSleevelessDress = spec.outfitStyle === 'dress';
  const torsoMat = hasOutfit && !isCroppedTop ? outfitMat : bodySurfaceMat;
  const upperLegMat = resolvedBottom === 'none' ? bodySurfaceMat : pantsMat;
  const lowerLegMat =
    resolvedBottom === 'none' || resolvedBottom === 'shorts' || resolvedBottom === 'skirt'
      ? bodySurfaceMat
      : pantsMat;
  const armMat = hasOutfit && !isSleevelessDress ? outfitMat : bodySurfaceMat;

  // --- Torso (smooth rounded anatomical pelvis -> waist -> chest/bust -> shoulders LatheGeometry) ---
  {
    const wBottom = (isFemale ? 0.156 : 0.148) * mult.torsoW * hipScale;
    const wWaist = (isFemale ? 0.12 : 0.14) * mult.torsoW * waistScale;
    const wChest = (isFemale ? 0.164 : 0.186) * mult.torsoW * (0.68 + shoulderScale * 0.32);
    const bustAmt = isFemale
      ? Math.max(0.0, (chestScale - 0.7) * 0.095) * mult.torsoW
      : Math.max(0.0, (chestScale - 0.85) * 0.052) * mult.torsoW;

    const torsoPts = [
      new THREE.Vector2(0.002, -0.095),
      new THREE.Vector2(wBottom * 0.56, -0.092),
      new THREE.Vector2(wBottom * 0.88, -0.072),
      new THREE.Vector2(wBottom * 1.02, -0.032),
      new THREE.Vector2(wBottom * 1.02, torsoH * 0.12),
      new THREE.Vector2(wWaist, torsoH * 0.36),
      new THREE.Vector2(wChest * 0.94, torsoH * 0.62),
      new THREE.Vector2(wChest, torsoH * 0.78),
      new THREE.Vector2(wChest * 0.96, torsoH * 0.9),
      new THREE.Vector2(wChest * 0.68, torsoH * 0.985),
      new THREE.Vector2(0.078, torsoH * 1.02),
      new THREE.Vector2(0.002, torsoH * 1.03),
    ];

    const sculptTorso = (geo: THREE.BufferGeometry, radialPad = 0) => {
      const pos = geo.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < pos.count; i++) {
        let x = pos.getX(i);
        const y = pos.getY(i);
        let z = pos.getZ(i);
        const ny = y / torsoH;
        const r = Math.hypot(x, z);
        if (radialPad > 0 && r > 0.01) {
          x *= (r + radialPad) / r;
          z *= (r + radialPad) / r;
        }
        // Subtle front bust / chest curve driven live by chestSize slider
        if (z > 0 && ny > 0.42 && ny < 0.9) {
          const vBand = Math.exp(-Math.pow((ny - 0.68) / 0.15, 2));
          if (isFemale) {
            const lobe =
              Math.exp(-Math.pow((Math.abs(x) - wChest * 0.36) / (wChest * 0.28), 2)) * 0.92 +
              Math.exp(-Math.pow(x / (wChest * 0.3), 2)) * 0.28;
            z += vBand * lobe * bustAmt;
          } else {
            const pec = Math.exp(-Math.pow(Math.abs(x) / (wChest * 0.78), 2));
            z += vBand * pec * bustAmt;
          }
        }
        // Gentle female hip curve in back
        if (isFemale && z < 0 && ny < 0.25 && ny > -0.14) {
          const glute = Math.exp(-Math.pow((ny - 0.02) / 0.14, 2));
          z -= glute * (hipScale - 0.75) * 0.036;
        }
        pos.setXYZ(i, x, y, z * 0.74);
      }
      geo.computeVertexNormals();
    };

    const torsoGeo = new THREE.LatheGeometry(torsoPts, radialSeg + 8);
    sculptTorso(torsoGeo, 0);
    torsoGeo.translate(0, hipY, 0);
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

    // Cropped top / saree blouse shell (leaves tasteful midriff skin cleanly visible!)
    if (isCroppedTop) {
      const cropMinY = spec.outfitStyle === 'blouse' ? torsoH * 0.44 : torsoH * 0.4;
      const cropPts = [
        new THREE.Vector2(wWaist * 1.04, cropMinY),
        new THREE.Vector2(wChest * 0.96, torsoH * 0.62),
        new THREE.Vector2(wChest * 1.01, torsoH * 0.78),
        new THREE.Vector2(wChest * 0.97, torsoH * 0.9),
        new THREE.Vector2(wChest * 0.69, torsoH * 0.985),
        new THREE.Vector2(0.08, torsoH * 1.015),
      ];
      const cropGeo = new THREE.LatheGeometry(cropPts, radialSeg + 8);
      sculptTorso(cropGeo, 0.008);
      cropGeo.translate(0, hipY, 0);
      bindGeometryDualBoneY(cropGeo, boneIndex.get('Hips')!, boneIndex.get('Chest')!, hipY, hipY + torsoH * 0.75);
      const cropMesh = new THREE.SkinnedMesh(cropGeo, outfitMat);
      cropMesh.name = 'Outfit_CropTop';
      cropMesh.castShadow = true;
      cropMesh.bind(skeleton);
      cropMesh.frustumCulled = false;
      root.add(cropMesh);
      skinnedMeshes.push(cropMesh);
      track(cropGeo);

      const trimGeo = new THREE.TorusGeometry(wWaist * 1.06, 0.009, 8, radialSeg + 4);
      trimGeo.rotateX(Math.PI / 2);
      trimGeo.scale(1.0, 1.0, 0.76);
      trimGeo.translate(0, cropMinY - torsoH * 0.56, 0);
      attachSkinned('Outfit_CropTrim', trimGeo, outfitAccentMat, 'Chest');
    }

    // Bottom garment overlays (waistband, jeans front zipper fly, skirt, lehenga, saree drape, dhoti)
    if (resolvedBottom !== 'none' && !isAnimal) {
      // Sleek waistband hugging hips cleanly
      const wbGeo = new THREE.TorusGeometry(wBottom * 1.0, 0.015, 10, radialSeg + 4);
      wbGeo.rotateX(Math.PI / 2);
      wbGeo.scale(1.0, 1.0, 0.75);
      wbGeo.translate(0, -0.005, 0);
      attachSkinned(
        'Outfit_WaistHem',
        wbGeo,
        resolvedBottom === 'lehenga' || resolvedBottom === 'saree-drape' ? outfitAccentMat : pantsMat,
        'Hips'
      );

      // Authentic men's/women's jeans front zipper fly, brass button & stitched seams
      if (resolvedBottom === 'jeans') {
        const frontZ = wBottom * 0.75;
        const flyGeo = new THREE.BoxGeometry(0.028, 0.1, 0.01);
        flyGeo.translate(0, -0.055, frontZ);
        attachSkinned('Jeans_FlyPlacket', flyGeo, pantsMat, 'Hips');

        const zipStripGeo = new THREE.BoxGeometry(0.007, 0.088, 0.008);
        zipStripGeo.translate(0, -0.056, frontZ + 0.005);
        attachSkinned('Jeans_ZipperTrack', zipStripGeo, steelMat, 'Hips');

        const pullGeo = new THREE.BoxGeometry(0.012, 0.02, 0.008);
        pullGeo.translate(0, -0.02, frontZ + 0.008);
        attachSkinned('Jeans_ZipperPull', pullGeo, steelMat, 'Hips');

        const btnGeo = new THREE.CylinderGeometry(0.011, 0.011, 0.008, 12);
        btnGeo.rotateX(Math.PI / 2);
        btnGeo.translate(0, -0.004, frontZ + 0.007);
        attachSkinned('Jeans_Button', btnGeo, goldMat, 'Hips');
      }
    }

    if (resolvedBottom === 'skirt' || resolvedBottom === 'lehenga' || resolvedBottom === 'saree-drape' || resolvedBottom === 'dhoti') {
      const lenRatio =
        resolvedBottom === 'lehenga'
          ? 0.94
          : resolvedBottom === 'saree-drape'
            ? 0.9
            : resolvedBottom === 'dhoti'
              ? 0.76
              : 0.46;
      const flare =
        resolvedBottom === 'lehenga'
          ? 1.92
          : resolvedBottom === 'skirt'
            ? 1.56
            : resolvedBottom === 'dhoti'
              ? 1.38
              : 1.44;
      const skirtGeo = new THREE.CylinderGeometry(wBottom * 1.0, wBottom * flare, legLen * lenRatio, radialSeg + 4);
      skirtGeo.scale(1.0, 1.0, resolvedBottom === 'lehenga' ? 0.92 : 0.8);
      skirtGeo.translate(0, -(legLen * lenRatio * 0.5) + 0.02, 0);
      attachSkinned('Outfit_Skirt', skirtGeo, pantsMat, 'Hips');

      if (resolvedBottom === 'lehenga' || resolvedBottom === 'saree-drape') {
        const borderGeo = new THREE.TorusGeometry(wBottom * flare * 0.98, 0.018, 8, radialSeg + 6);
        borderGeo.rotateX(Math.PI / 2);
        borderGeo.scale(1.0, 1.0, resolvedBottom === 'lehenga' ? 0.92 : 0.8);
        borderGeo.translate(0, -(legLen * lenRatio) + 0.04, 0);
        attachSkinned('Outfit_ZariBorder', borderGeo, outfitAccentMat, 'Hips');
      }
    }

    // Top-specific accents
    if (hasOutfit && (spec.outfitStyle === 'saree' || spec.headwear === 'dupatta')) {
      const palluGeo = new THREE.TorusGeometry(wChest * 0.88, 0.032, 10, 24);
      palluGeo.rotateY(0.55);
      palluGeo.rotateX(0.45);
      palluGeo.translate(0.02, torsoH * 0.08, 0.02);
      attachSkinned('Outfit_SareePallu', palluGeo, outfitAccentMat, 'Chest');
    } else if (hasOutfit && spec.outfitStyle === 'hoodie') {
      const hoodGeo = new THREE.TorusGeometry(0.095 * mult.torsoW, 0.028, 12, 24);
      hoodGeo.rotateX(Math.PI / 2 - 0.14);
      hoodGeo.scale(1.08, 1.0, 0.92);
      hoodGeo.translate(0, torsoH * 0.33, -0.012);
      attachSkinned('Outfit_HoodieCollar', hoodGeo, outfitAccentMat, 'Chest');
    } else if (hasOutfit && spec.outfitStyle === 'jacket') {
      const zipGeo = new THREE.BoxGeometry(0.016, torsoH * 0.68, 0.02);
      zipGeo.translate(0, torsoH * 0.02, wChest * 0.72 + bustAmt * 0.65);
      attachSkinned('Outfit_JacketZipper', zipGeo, goldMat, 'Chest');
    } else if (hasOutfit && spec.outfitStyle === 'kurta') {
      const placketGeo = new THREE.BoxGeometry(0.034, torsoH * 0.32, 0.02);
      placketGeo.translate(0, torsoH * 0.14, wChest * 0.73 + bustAmt * 0.65);
      attachSkinned('Outfit_KurtaPlacket', placketGeo, outfitAccentMat, 'Chest');
    } else if (hasOutfit && (spec.outfitStyle === 'shirt' || spec.outfitStyle === 'tshirt')) {
      const collarGeo = new THREE.TorusGeometry(0.088 * mult.torsoW, spec.outfitStyle === 'tshirt' ? 0.012 : 0.018, 10, 22);
      collarGeo.rotateX(Math.PI / 2 - 0.12);
      collarGeo.translate(0, torsoH * 0.33, 0.0);
      attachSkinned('Outfit_ShirtCollar', collarGeo, outfitAccentMat, 'Chest');
    }
  }

  // Belly patch on animals
  if (isAnimal) {
    const bellyGeo = new THREE.SphereGeometry(0.13 * mult.torsoW, 16, 14);
    bellyGeo.scale(0.85, 1.35, 0.55);
    bellyGeo.translate(0, -0.02, 0.105);
    attachSkinned('Animal_BellyPatch', bellyGeo, secondaryFurMat, 'Spine');
  }

  // --- Neck (seated seamlessly from inside upper chest up into head base) ---
  {
    const neckTopY = 0.085 + headRadius * 0.62;
    const neckLen = neckTopY + 0.04;
    const neckGeo = buildOrganicLimbGeometry(
      0.064 * mult.limbScale,
      0.060 * mult.limbScale,
      0.072 * mult.limbScale,
      neckLen,
      16
    );
    neckGeo.translate(0, neckTopY, 0);
    attachSkinned('Character_Neck', neckGeo, bodySurfaceMat, 'Neck');
  }

  // --- Arms, Rounded Deltoid Caps, Palms & Individual 5 Articulated Fingers per Hand ---
  const buildArm = (side: 'Left' | 'Right') => {
    const s = side === 'Left' ? 1 : -1;
    // Rounded deltoid / sleeve shoulder cap bridging chest and upper arm seamlessly
    const deltoidGeo = new THREE.SphereGeometry(0.072 * mult.limbScale, 16, 12);
    deltoidGeo.scale(1.06, 1.0, 0.96);
    deltoidGeo.translate(-s * 0.016, 0.0, 0);
    attachSkinned(`${side}_ShoulderCap`, deltoidGeo, armMat, `${side}UpperArm`);

    const uaGeo = buildOrganicLimbGeometry(
      0.066 * mult.limbScale,
      0.056 * mult.limbScale,
      0.049 * mult.limbScale,
      upperArmLen,
      16
    );
    attachSkinned(`${side}_UpperArm`, uaGeo, armMat, `${side}UpperArm`);

    const faGeo = buildOrganicLimbGeometry(
      0.049 * mult.limbScale,
      0.045 * mult.limbScale,
      0.038 * mult.limbScale,
      foreArmLen,
      16
    );
    attachSkinned(`${side}_ForeArm`, faGeo, bodySurfaceMat, `${side}ForeArm`);

    // Snug rounded wrist/sleeve trim hugging the bottom of the upper-arm sleeve
    if (hasOutfit && spec.outfitStyle !== 'dress') {
      const cuffGeo = new THREE.TorusGeometry(0.050 * mult.limbScale, 0.011 * mult.limbScale, 10, 20);
      cuffGeo.rotateX(Math.PI / 2);
      cuffGeo.translate(0, -upperArmLen + 0.022, 0);
      attachSkinned(`${side}_SleeveCuff`, cuffGeo, outfitMat, `${side}UpperArm`);
    }

    // Rounded sculpted palm
    const palmGeo = new THREE.CapsuleGeometry(0.032, 0.048, 6, 12);
    palmGeo.scale(1.2, 1.0, 0.62);
    palmGeo.translate(0, -0.042, 0);
    attachSkinned(`${side}_Palm`, palmGeo, bodySurfaceMat, `${side}Hand`);

    // Watch accessory on left wrist (stackable!)
    if (!isAnimal && side === 'Left' && (spec.showWatch || spec.accessory === 'watch')) {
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
  };
  buildArm('Left');
  buildArm('Right');

  // --- Legs & Stylized Multi-Part Sneakers / Hooves ---
  const soleMat = track(
    new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.58, metalness: 0.04 })
  );
  const isHoofed = isAnimal && (spec.species === 'donkey' || spec.species === 'cow' || spec.species === 'goat');
  const buildLeg = (side: 'Left' | 'Right') => {
    const ulGeo = buildOrganicLimbGeometry(
      0.088 * mult.limbScale,
      0.074 * mult.limbScale,
      0.062 * mult.limbScale,
      legLen * 0.52,
      16
    );
    attachSkinned(`${side}_UpperLeg`, ulGeo, upperLegMat, `${side}UpperLeg`);

    const llGeo = buildOrganicLimbGeometry(
      0.063 * mult.limbScale,
      0.055 * mult.limbScale,
      0.048 * mult.limbScale,
      legLen * 0.48,
      16
    );
    attachSkinned(`${side}_LowerLeg`, llGeo, lowerLegMat, `${side}LowerLeg`);

    if (isHoofed) {
      const hoofGeo = new THREE.CylinderGeometry(0.05, 0.064, 0.08, 16);
      hoofGeo.translate(0, 0.0, 0.02);
      attachSkinned(`${side}_Foot`, hoofGeo, shoeMat, `${side}Foot`);
    } else {
      // Multi-part rounded stylized sneaker grounded cleanly at floor y = 0
      const shoeUpperGeo = new THREE.CapsuleGeometry(0.048, 0.088, 6, 14);
      shoeUpperGeo.rotateX(Math.PI / 2);
      shoeUpperGeo.scale(1.06, 0.86, 1.08);
      shoeUpperGeo.translate(0, 0.008, 0.042);
      attachSkinned(`${side}_Foot`, shoeUpperGeo, shoeMat, `${side}Foot`);

      const toeCapGeo = new THREE.SphereGeometry(0.046, 14, 10);
      toeCapGeo.scale(1.05, 0.62, 1.15);
      toeCapGeo.translate(0, -0.008, 0.095);
      attachSkinned(`${side}_ToeCap`, toeCapGeo, soleMat, `${side}Foot`);

      const soleGeo = new THREE.CapsuleGeometry(0.051, 0.096, 4, 12);
      soleGeo.rotateX(Math.PI / 2);
      soleGeo.scale(1.12, 0.34, 1.14);
      soleGeo.translate(0, -0.022, 0.044);
      attachSkinned(`${side}_ShoeSole`, soleGeo, soleMat, `${side}Foot`);

      const ankleGeo = new THREE.CylinderGeometry(
        0.05,
        0.052,
        resolvedShoeStyle === 'boots' ? 0.12 : resolvedShoeStyle === 'sandals' ? 0.022 : 0.042,
        14
      );
      ankleGeo.translate(0, resolvedShoeStyle === 'boots' ? 0.072 : 0.036, 0.0);
      attachSkinned(`${side}_ShoeCollar`, ankleGeo, resolvedShoeStyle === 'boots' ? shoeMat : outfitAccentMat, `${side}Foot`);
      if (resolvedShoeStyle === 'heels') {
        const heelGeo = new THREE.CylinderGeometry(0.012, 0.008, 0.048, 8);
        heelGeo.translate(0, -0.02, -0.018);
        attachSkinned(`${side}_ShoeHeel`, heelGeo, shoeMat, `${side}Foot`);
      }
    }
  };
  buildLeg('Left');
  buildLeg('Right');

  // --- Sculpted Head with ALL 14 REAL VERTEX-DEFORMING MORPH TARGETS ---
  const hasSnout =
    isAnimal &&
    ['donkey', 'fox', 'dog', 'lion', 'cow', 'goat', 'monkey', 'panda', 'cat'].includes(spec.species);
  const snoutLen = !isAnimal
    ? 0
    : spec.species === 'donkey'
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

  // Interpolate exact front surface Z at any Y from local head vertices BEFORE attachSkinned translates geometry to root-space!
  const sampleLocalHeadFrontZ = (targetY: number, halfX: number): number => {
    const hp = headGeo.attributes.position as THREE.BufferAttribute;
    let bestAboveY = Infinity;
    let bestAboveZ = -Infinity;
    let bestBelowY = -Infinity;
    let bestBelowZ = -Infinity;
    for (let i = 0; i < hp.count; i++) {
      const x = hp.getX(i);
      const y = hp.getY(i);
      const z = hp.getZ(i);
      if (z <= 0 || Math.abs(x) > halfX) continue;
      if (y >= targetY) {
        if (y < bestAboveY - 0.003) {
          bestAboveY = y;
          bestAboveZ = z;
        } else if (Math.abs(y - bestAboveY) <= 0.003 && z > bestAboveZ) {
          bestAboveZ = z;
        }
      }
      if (y <= targetY) {
        if (y > bestBelowY + 0.003) {
          bestBelowY = y;
          bestBelowZ = z;
        } else if (Math.abs(y - bestBelowY) <= 0.003 && z > bestBelowZ) {
          bestBelowZ = z;
        }
      }
    }
    if (bestAboveZ > -Infinity && bestBelowZ > -Infinity && bestAboveY > bestBelowY) {
      const t = (targetY - bestBelowY) / (bestAboveY - bestBelowY);
      return bestBelowZ + (bestAboveZ - bestBelowZ) * t;
    }
    if (bestAboveZ > -Infinity) return bestAboveZ;
    if (bestBelowZ > -Infinity) return bestBelowZ;
    return headRadius * 0.92;
  };

  const mouthAnchorY = isAnimal ? -headRadius * 0.34 : -headRadius * 0.325;
  const upperLipAnchorY = mouthAnchorY + headRadius * (isAnimal ? 0.056 : 0.068);
  const lowerLipAnchorY = mouthAnchorY - headRadius * (isAnimal ? 0.056 : 0.068);
  const noseAnchorY = isAnimal ? -headRadius * 0.14 : -headRadius * 0.095;

  const mouthSampleHalfX = headRadius * 0.18;
  const measuredMouthZ = sampleLocalHeadFrontZ(mouthAnchorY, mouthSampleHalfX);
  const measuredUpperLipZ = sampleLocalHeadFrontZ(upperLipAnchorY, mouthSampleHalfX);
  const measuredLowerLipZ = sampleLocalHeadFrontZ(lowerLipAnchorY, mouthSampleHalfX);
  const measuredNoseZ = sampleLocalHeadFrontZ(noseAnchorY, headRadius * 0.14);

  // Measure monkey cream muzzle mask BEFORE attachSkinned translates headGeo into root space!
  const monkeyMaskOffset = isAnimal && spec.species === 'monkey' ? 0.012 : 0;
  const maskCenterY = -headRadius * 0.24;
  const maskRadiusZ = headRadius * 0.26;
  const maskFrontZ =
    isAnimal && spec.species === 'monkey'
      ? sampleLocalHeadFrontZ(maskCenterY, mouthSampleHalfX) + monkeyMaskOffset
      : 0;

  const headMesh = attachSkinned('Character_Head_Morph', headGeo, bodySurfaceMat, 'Head');
  headMesh.updateMorphTargets();
  morphMeshes.push(headMesh);

  // Subtle face details mounted directly on the Head bone so they ride every nod, tilt & turn
  const headGroup = bones.head;

  // --- Sculpted Face Features (mounted cleanly proud of the EXACT measured head/snout surface) ---
  // Monkey cream muzzle mask is positioned just proud of the lower snout; mouth/nose sit cleanly in front of it
  const mouthSurfaceZ = isAnimal
    ? Math.max(measuredMouthZ, maskFrontZ * 0.995) + 0.004
    : headRadius * 0.945;
  const upperLipSurfaceZ = isAnimal
    ? Math.max(measuredUpperLipZ, maskFrontZ * 0.995) + 0.008
    : mouthSurfaceZ + 0.018;
  const lowerLipSurfaceZ = isAnimal
    ? Math.max(measuredLowerLipZ, maskFrontZ * 0.995) + 0.006
    : mouthSurfaceZ + 0.014;

  // Inner dark mouth opening seated flush on front surface (back tucks into snout; front stays clearly visible!)
  const cavityGeo = track(new THREE.SphereGeometry(headRadius * (isAnimal ? 0.20 : 0.175), 16, 12));
  cavityGeo.scale(1.26, 0.72, 0.34);
  const cavityMesh = new THREE.Mesh(cavityGeo, darkCavityMat);
  cavityMesh.name = 'Face_MouthCavity';
  cavityMesh.position.set(0, mouthAnchorY, mouthSurfaceZ + (isAnimal ? 0.002 : 0));
  cavityMesh.scale.set(0.88, isAnimal ? 0.28 : 0.24, 1.0);
  headGroup.add(cavityMesh);

  // Clean white upper teeth arch peeking neatly inside the smiling/talking mouth
  const upperTeethGeo = track(new THREE.BoxGeometry(headRadius * (isAnimal ? 0.26 : 0.24), headRadius * 0.056, 0.018));
  const upperTeeth = new THREE.Mesh(upperTeethGeo, teethMat);
  upperTeeth.name = 'Face_UpperTeeth';
  upperTeeth.position.set(0, mouthAnchorY + headRadius * 0.044, mouthSurfaceZ + 0.015);
  headGroup.add(upperTeeth);

  // Plump rounded coral tongue nestled cleanly inside lower mouth opening
  const tongueGeo = track(new THREE.SphereGeometry(headRadius * (isAnimal ? 0.12 : 0.105), 14, 10));
  tongueGeo.scale(1.18, 0.44, 0.85);
  const tongueMesh = new THREE.Mesh(tongueGeo, tongueMat);
  tongueMesh.name = 'Face_Tongue';
  tongueMesh.position.set(0, mouthAnchorY - headRadius * 0.045, mouthSurfaceZ + 0.013);
  headGroup.add(tongueMesh);

  // Sculpted upper & lower stylized lips clearly proud of the face/snout surface
  const lipColor = isAnimal
    ? new THREE.Color(spec.furColor).multiplyScalar(0.28).lerp(new THREE.Color('#4B1E20'), 0.48)
    : new THREE.Color(spec.skinTone).lerp(new THREE.Color('#C85A68'), isFemale ? 0.62 : 0.44);
  const lipMat = track(new THREE.MeshStandardMaterial({ color: lipColor, roughness: 0.44 }));
  let lowerLipMesh: THREE.Mesh | null = null;
  {
    const upperLipGeo = track(new THREE.CapsuleGeometry(headRadius * (isAnimal ? 0.025 : 0.028), headRadius * (isAnimal ? 0.23 : 0.20), 6, 12));
    upperLipGeo.rotateZ(Math.PI / 2);
    const upperLip = new THREE.Mesh(upperLipGeo, lipMat);
    upperLip.name = 'Face_UpperLip';
    upperLip.scale.set(1.0, 0.86, 0.72);
    upperLip.position.set(0, upperLipAnchorY, upperLipSurfaceZ + 0.012);
    headGroup.add(upperLip);

    const lowerLipGeo = track(new THREE.CapsuleGeometry(headRadius * (isAnimal ? 0.028 : 0.032), headRadius * (isAnimal ? 0.19 : 0.17), 6, 12));
    lowerLipGeo.rotateZ(Math.PI / 2);
    lowerLipMesh = new THREE.Mesh(lowerLipGeo, lipMat);
    lowerLipMesh.name = 'Face_LowerLip';
    lowerLipMesh.scale.set(1.0, 0.92, 0.78);
    lowerLipMesh.position.set(0, lowerLipAnchorY, lowerLipSurfaceZ + 0.010);
    headGroup.add(lowerLipMesh);
  }

  if (!isAnimal) {
    // Subtle soft rosy cheek blush pads on outer cheeks
    const blushMat = track(
      new THREE.MeshBasicMaterial({
        color: '#F48C8C',
        transparent: true,
        opacity: isFemale ? 0.22 : 0.12,
        depthWrite: false,
      })
    );
    for (const s of [-1, 1]) {
      const blush = new THREE.Mesh(track(new THREE.SphereGeometry(headRadius * 0.135, 12, 8)), blushMat);
      blush.scale.set(1.18, 0.72, 0.26);
      blush.position.set(s * headRadius * 0.49, -headRadius * 0.11, headRadius * 0.86);
      blush.rotation.y = s * 0.48;
      headGroup.add(blush);
    }

    // Sculpted side ears seated flush against head
    for (const s of [-1, 1]) {
      const earGeo = track(new THREE.SphereGeometry(headRadius * 0.21, 14, 12));
      earGeo.scale(0.55, 1.15, 0.72);
      const ear = new THREE.Mesh(earGeo, bodySurfaceMat);
      ear.position.set(s * headRadius * 0.91, -headRadius * 0.02, -headRadius * 0.02);
      headGroup.add(ear);
    }
  }

  // Cute sculpted human nose (bridge + rounded tip + nostrils) / animal wet button nose mounted on EXACT snout tip
  if (isAnimal) {
    const noseGeo = track(new THREE.SphereGeometry(headRadius * 0.145, 16, 12));
    noseGeo.scale(1.26, 0.84, 0.9);
    const nose = new THREE.Mesh(noseGeo, spec.species === 'cow' || spec.species === 'cat' ? pinkMat : noseDarkMat);
    nose.name = 'Face_AnimalNose';
    nose.position.set(0, noseAnchorY, Math.max(measuredNoseZ, maskFrontZ * 0.96) + 0.014);
    headGroup.add(nose);
  } else {
    const noseShadeMat = track(
      new THREE.MeshStandardMaterial({
        color: new THREE.Color(spec.skinTone).multiplyScalar(0.94),
        roughness: 0.56,
      })
    );
    const noseBridge = new THREE.Mesh(
      track(new THREE.CapsuleGeometry(headRadius * 0.044, headRadius * 0.145, 6, 12)),
      noseShadeMat
    );
    noseBridge.position.set(0, 0.005 * headRadius, headRadius * 0.995);
    noseBridge.rotation.x = -0.26;

    const noseTip = new THREE.Mesh(
      track(new THREE.SphereGeometry(headRadius * 0.082, 16, 14)),
      noseShadeMat
    );
    noseTip.scale.set(1.16, 0.88, 1.04);
    noseTip.position.set(0, -0.095 * headRadius, headRadius * 1.055);

    const nostrilPitMat = track(
      new THREE.MeshStandardMaterial({
        color: new THREE.Color(spec.skinTone).multiplyScalar(0.45),
        roughness: 0.82,
      })
    );
    headGroup.add(noseBridge, noseTip);
    for (const s of [-1, 1]) {
      const wing = new THREE.Mesh(track(new THREE.SphereGeometry(headRadius * 0.048, 12, 10)), noseShadeMat);
      wing.scale.set(1.05, 0.82, 0.9);
      wing.position.set(s * headRadius * 0.068, -0.118 * headRadius, headRadius * 1.015);
      headGroup.add(wing);

      const pit = new THREE.Mesh(track(new THREE.SphereGeometry(headRadius * 0.020, 8, 8)), nostrilPitMat);
      pit.scale.set(1.1, 0.65, 0.7);
      pit.position.set(s * headRadius * 0.044, -0.132 * headRadius, headRadius * 1.042);
      headGroup.add(pit);
    }
  }

  // Panda eye patches / Monkey cream muzzle mask (seated just behind the mouth/nose features)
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
    const maskGeo = track(new THREE.SphereGeometry(maskRadiusZ, 20, 16));
    maskGeo.scale(2.15, 1.48, 1.0);
    const mask = new THREE.Mesh(maskGeo, secondaryFurMat);
    mask.name = 'Face_MonkeyMask';
    mask.position.set(0, maskCenterY, maskFrontZ - maskRadiusZ);
    headGroup.add(mask);
  }

  // Expressive Eyes (sclera + radial iris + twin glossy catchlights + eyelids + lash rim)
  const scleraMat = track(
    new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.1, clearcoat: 0.88 })
  );
  const irisMat = track(
    new THREE.MeshPhysicalMaterial({ map: irisTex, roughness: 0.12, clearcoat: 0.9 })
  );
  const lashMat = track(new THREE.MeshStandardMaterial({ color: 0x1e1614, roughness: 0.72 }));
  const eyeRadius = headRadius * (isAnimal ? 0.2 : 0.18);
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

    const upperLidGeo = track(new THREE.SphereGeometry(eyeRadius * 1.09, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.5));
    const upperLid = new THREE.Mesh(upperLidGeo, bodySurfaceMat);
    upperLid.rotation.x = -0.98;
    parent.add(upperLid);

    // Clean upper eyelash line hugging the eye arch
    const lashGeo = track(new THREE.TorusGeometry(eyeRadius * 1.06, eyeRadius * 0.09, 6, 16, Math.PI * 0.86));
    lashGeo.rotateZ(Math.PI * 0.07);
    const lash = new THREE.Mesh(lashGeo, lashMat);
    lash.position.set(0, eyeRadius * 0.12, eyeRadius * 0.32);
    lash.rotation.x = -0.25;
    parent.add(lash);

    const lowerLidGeo = track(new THREE.SphereGeometry(eyeRadius * 1.08, 16, 10, 0, Math.PI * 2, Math.PI * 0.52, Math.PI * 0.48));
    const lowerLid = new THREE.Mesh(lowerLidGeo, bodySurfaceMat);
    lowerLid.rotation.x = 0.84;
    parent.add(lowerLid);

    return { upperLid, lowerLid };
  };
  const leftEyeParts = makeEye(bones.leftEye);
  const rightEyeParts = makeEye(bones.rightEye);

  // Expressive sculpted curved Eyebrows seated cleanly proud of forehead surface (darker shade on animals for readable expressions)
  const browMat = isAnimal
    ? track(new THREE.MeshStandardMaterial({ color: new THREE.Color(spec.furColor).multiplyScalar(0.45), roughness: 0.75 }))
    : hairMat;
  const browGeo = track(new THREE.CapsuleGeometry(headRadius * 0.032, headRadius * 0.24, 4, 10));
  browGeo.rotateZ(Math.PI / 2);
  const browL = new THREE.Mesh(browGeo, browMat);
  browL.position.set(headRadius * 0.34, headRadius * 0.41, headRadius * 0.965);
  const browR = new THREE.Mesh(browGeo, browMat);
  browR.position.set(-headRadius * 0.34, headRadius * 0.41, headRadius * 0.965);
  headGroup.add(browL, browR);

  // --- Human Layered Hairstyles (tilted BACK cleanly above eyebrows so face is 100% visible) ---
  if (!isAnimal) {
    // Upper/back skull hair dome tilted back (-0.36 rad) so forehead, brows & eyes stay completely unobstructed
    const capGeo = track(new THREE.SphereGeometry(headRadius * 1.04, 24, 18, 0, Math.PI * 2, 0, Math.PI * 0.52));
    capGeo.scale(0.97, 1.06, 1.02);
    const hairCap = new THREE.Mesh(capGeo, hairMat);
    hairCap.position.set(0, headRadius * 0.14, -headRadius * 0.04);
    hairCap.rotation.x = -0.36;
    headGroup.add(hairCap);

    // Back nape cover so rear view looks full and sculpted
    const backGeo = track(new THREE.SphereGeometry(headRadius * 0.96, 18, 14, 0, Math.PI * 2, 0, Math.PI * 0.55));
    const backHair = new THREE.Mesh(backGeo, hairMat);
    backHair.position.set(0, headRadius * 0.02, -headRadius * 0.16);
    backHair.rotation.x = -1.18;
    headGroup.add(backHair);

    // Subtle side temple framing strands (outside eye X coordinates!)
    for (const s of [-1, 1]) {
      const sideGeo = track(new THREE.CapsuleGeometry(headRadius * 0.13, headRadius * 0.36, 5, 10));
      const side = new THREE.Mesh(sideGeo, hairMat);
      side.position.set(s * headRadius * 0.84, headRadius * 0.24, headRadius * 0.06);
      side.rotation.z = s * 0.18;
      side.rotation.x = 0.08;
      headGroup.add(side);
    }

    if (spec.hairStyle === 'short-styled') {
      // Swept top quiff volume cleanly above the forehead hairline
      const quiff = new THREE.Mesh(track(new THREE.CapsuleGeometry(headRadius * 0.22, headRadius * 0.52, 6, 12)), hairMat);
      quiff.rotation.z = Math.PI * 0.44;
      quiff.rotation.y = -0.18;
      quiff.position.set(headRadius * 0.06, headRadius * 0.88, headRadius * 0.34);
      headGroup.add(quiff);
    } else if (spec.hairStyle === 'long-flowing' || spec.hairStyle === 'bob') {
      const len = spec.hairStyle === 'long-flowing' ? headRadius * 2.05 : headRadius * 1.05;
      const drapeGeo = track(new THREE.CylinderGeometry(headRadius * 0.98, headRadius * 1.12, len, 20, 1, false, Math.PI * 0.55, Math.PI * 0.9));
      drapeGeo.rotateY(Math.PI);
      const drape = new THREE.Mesh(drapeGeo, hairMat);
      drape.position.set(0, -len * 0.32, -headRadius * 0.14);
      headGroup.add(drape);
    } else if (spec.hairStyle === 'ponytail') {
      const ponyGeo = track(new THREE.CapsuleGeometry(headRadius * 0.22, headRadius * 0.85, 6, 12));
      ponyGeo.rotateX(Math.PI * 0.22);
      const pony = new THREE.Mesh(ponyGeo, hairMat);
      pony.position.set(0, -headRadius * 0.12, -headRadius * 1.02);
      headGroup.add(pony);
    } else if (spec.hairStyle === 'bun') {
      const bunGeo = track(new THREE.SphereGeometry(headRadius * 0.42, 16, 14));
      const bun = new THREE.Mesh(bunGeo, hairMat);
      bun.position.set(0, headRadius * 0.62, -headRadius * 0.84);
      headGroup.add(bun);
    } else if (spec.hairStyle === 'curly') {
      for (let i = 0; i < 10; i++) {
        const a = (i / 10) * Math.PI * 2;
        const puffGeo = track(new THREE.SphereGeometry(headRadius * 0.28, 12, 10));
        const puff = new THREE.Mesh(puffGeo, hairMat);
        puff.position.set(Math.cos(a) * headRadius * 0.72, headRadius * 0.78, Math.sin(a) * headRadius * 0.58 - headRadius * 0.1);
        headGroup.add(puff);
      }
    } else if (spec.hairStyle === 'spiky') {
      for (let i = -2; i <= 2; i++) {
        const spikeGeo = track(new THREE.ConeGeometry(headRadius * 0.21, headRadius * 0.56, 8));
        const spike = new THREE.Mesh(spikeGeo, hairMat);
        spike.position.set(i * headRadius * 0.25, headRadius * 1.06, headRadius * 0.08);
        spike.rotation.z = -i * 0.22;
        spike.rotation.x = 0.26;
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

  // --- Stackable Eyewear, Fashion Jewelry, Bindi & Headwear ---
  const activeGlasses =
    spec.glassesStyle && spec.glassesStyle !== 'none'
      ? spec.glassesStyle
      : spec.accessory === 'glasses'
        ? 'round'
        : 'none';
  if (activeGlasses !== 'none') {
    const frameHex = spec.glassesColor ?? (activeGlasses === 'aviator' ? '#D4AF37' : '#18181B');
    const frameMat = track(
      new THREE.MeshStandardMaterial({
        color: new THREE.Color(frameHex),
        roughness: 0.24,
        metalness: 0.82,
      })
    );
    const lensMat = track(
      new THREE.MeshPhysicalMaterial({
        color: activeGlasses === 'sunglasses' ? 0x0f172a : 0xbae6fd,
        transparent: true,
        opacity: activeGlasses === 'sunglasses' ? 0.84 : 0.22,
        roughness: 0.06,
        clearcoat: 1.0,
      })
    );
    const gZ = headRadius * 1.01;
    const gY = headRadius * 0.14;
    for (const s of [-1, 1]) {
      const gx = s * headRadius * 0.34;
      if (activeGlasses === 'square' || activeGlasses === 'sunglasses') {
        const boxFrame = new THREE.Mesh(
          track(new THREE.BoxGeometry(eyeRadius * 2.5, eyeRadius * 1.8, 0.016)),
          frameMat
        );
        boxFrame.position.set(gx, gY, gZ);
        headGroup.add(boxFrame);
        const lens = new THREE.Mesh(
          track(new THREE.PlaneGeometry(eyeRadius * 2.15, eyeRadius * 1.45)),
          lensMat
        );
        lens.position.set(gx, gY, gZ + 0.01);
        headGroup.add(lens);
      } else {
        const ring = new THREE.Mesh(
          track(new THREE.TorusGeometry(eyeRadius * (activeGlasses === 'aviator' ? 1.38 : 1.28), 0.01, 8, 24)),
          frameMat
        );
        ring.position.set(gx, gY, gZ);
        if (activeGlasses === 'aviator') ring.scale.set(1.06, 0.92, 1.0);
        headGroup.add(ring);
        const lens = new THREE.Mesh(
          track(new THREE.CircleGeometry(eyeRadius * (activeGlasses === 'aviator' ? 1.32 : 1.2), 20)),
          lensMat
        );
        lens.position.set(gx, gY, gZ + 0.002);
        if (activeGlasses === 'aviator') lens.scale.set(1.06, 0.92, 1.0);
        headGroup.add(lens);
      }
      // Subtle side temples reaching ears
      const arm = new THREE.Mesh(track(new THREE.BoxGeometry(0.01, 0.012, headRadius * 0.92)), frameMat);
      arm.position.set(s * headRadius * 0.68, gY + 0.01, gZ - headRadius * 0.45);
      headGroup.add(arm);
    }
    const bridge = new THREE.Mesh(track(new THREE.BoxGeometry(headRadius * 0.28, 0.014, 0.018)), frameMat);
    bridge.position.set(0, gY + 0.02, gZ);
    headGroup.add(bridge);
    if (activeGlasses === 'aviator') {
      const browBar = new THREE.Mesh(track(new THREE.BoxGeometry(headRadius * 0.42, 0.01, 0.014)), frameMat);
      browBar.position.set(0, gY + eyeRadius * 1.12, gZ);
      headGroup.add(browBar);
    }
  }

  if (spec.showNecklace || spec.accessory === 'necklace') {
    const neckRing = new THREE.Mesh(track(new THREE.TorusGeometry(0.112, 0.011, 8, 24)), goldMat);
    neckRing.rotateX(Math.PI / 2 - 0.18);
    neckRing.position.set(0, 0.148, 0.032);
    bones.chest.add(neckRing);
    if (isFemale) {
      const pendant = new THREE.Mesh(track(new THREE.SphereGeometry(0.016, 10, 10)), outfitAccentMat);
      pendant.position.set(0, 0.115, 0.132);
      bones.chest.add(pendant);
    }
  }

  if (spec.showEarrings || spec.accessory === 'earrings') {
    for (const s of [-1, 1]) {
      const stud = new THREE.Mesh(track(new THREE.SphereGeometry(isFemale ? 0.018 : 0.016, 10, 10)), goldMat);
      stud.position.set(s * headRadius * 1.0, -headRadius * 0.08, 0.01);
      headGroup.add(stud);
      if (isFemale) {
        const hoop = new THREE.Mesh(track(new THREE.TorusGeometry(0.022, 0.005, 8, 16)), goldMat);
        hoop.position.set(s * headRadius * 1.01, -headRadius * 0.2, 0.01);
        hoop.rotation.y = Math.PI / 2;
        headGroup.add(hoop);
      }
    }
  }

  if (spec.showBindi && !isAnimal) {
    const bindiMat = track(new THREE.MeshStandardMaterial({ color: '#DC2626', roughness: 0.35 }));
    const bindi = new THREE.Mesh(track(new THREE.CircleGeometry(headRadius * 0.055, 16)), bindiMat);
    bindi.position.set(0, headRadius * 0.44, headRadius * 0.99);
    headGroup.add(bindi);
  }

  const activeHeadwear =
    spec.headwear && spec.headwear !== 'none'
      ? spec.headwear
      : spec.accessory === 'crown'
        ? 'crown'
        : spec.accessory === 'cap'
          ? 'cap'
          : 'none';
  if (activeHeadwear === 'crown') {
    const crownGeo = track(new THREE.CylinderGeometry(headRadius * 0.72, headRadius * 0.62, headRadius * 0.38, 12));
    const crown = new THREE.Mesh(crownGeo, goldMat);
    crown.position.set(0, headRadius * 1.08, 0);
    headGroup.add(crown);
  } else if (activeHeadwear === 'cap') {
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
  const speechMotion = createSpeechMotionTracker(13);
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
    let lidTop = -0.98;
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
        lidTop = -0.58;
        break;
      case 'angry':
        smile = 0;
        browLPos = -0.024;
        browRPos = -0.024;
        browRot = -0.26;
        lidTop = -0.66;
        break;
      case 'surprised':
        smile = 0.1;
        browLPos = 0.042;
        browRPos = 0.042;
        lidTop = -1.16;
        jawBase = 0.42;
        break;
      case 'neutral':
      default:
        break;
    }
    setMorph('mouthSmile', smile);
    setMorph('jawOpen', jawBase);
    setMorph('mouthOpen', jawBase * 0.9);
    browL.position.y = headRadius * 0.40 + browLPos;
    browR.position.y = headRadius * 0.40 + browRPos;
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
      smoothedVisemes.AA * 0.72 +
        smoothedVisemes.OH * 0.56 +
        smoothedVisemes.EE * 0.36 +
        smoothedVisemes.IH * 0.28 +
        smoothedVisemes.OU * 0.24 +
        smoothedEnergy * 0.1,
      0,
      0.78
    );

    // Real vertex-deforming morph targets driven cleanly without excessive additive stacking
    setMorph('viseme_aa', smoothedVisemes.AA * 0.65);
    setMorph('viseme_E', smoothedVisemes.EE * 0.65);
    setMorph('viseme_I', smoothedVisemes.IH * 0.65);
    setMorph('viseme_O', smoothedVisemes.OH * 0.55);
    setMorph('viseme_U', smoothedVisemes.OU * 0.55);
    setMorph('viseme_FF', smoothedVisemes.FV * 0.65);
    setMorph('viseme_PP', smoothedVisemes.MBP * 0.65);
    setMorph('viseme_TH', smoothedVisemes.IH * 0.38);
    setMorph('jawOpen', jawOpen * 0.65);
    setMorph('mouthOpen', jawOpen * 0.32);
    setMorph('mouthClose', smoothedVisemes.MBP * 0.65);
    setMorph('mouthFunnel', smoothedVisemes.OH * 0.30);
    setMorph('mouthPucker', smoothedVisemes.OU * 0.30);
    const rx = state.reaction ?? expressionToReaction(currentExpr);
    const smileVal =
      rx === 'funny' || rx === 'laughing' || rx === 'love' || rx === 'party'
        ? 0.58
        : currentExpr === 'happy'
          ? 0.55
          : 0.08;
    setMorph('mouthSmile', smileVal * (1 - smoothedVisemes.OU * 0.5));

    // Real physical Jaw bone rotation + clean surface-mounted cavity/teeth/tongue/lower lip motion
    bones.jaw.rotation.x = jawOpen * 0.36;
    cavityMesh.scale.set(
      0.86 + smoothedVisemes.EE * 0.22 - smoothedVisemes.OU * 0.36 - smoothedVisemes.OH * 0.18,
      (isAnimal ? 0.24 : 0.16) + jawOpen * 0.92,
      1.0
    );
    upperTeeth.visible = jawOpen > 0.14;
    tongueMesh.visible = jawOpen > 0.12;
    tongueMesh.position.y = mouthAnchorY - headRadius * (0.032 + jawOpen * 0.055);
    if (lowerLipMesh) {
      lowerLipMesh.position.y = lowerLipAnchorY - headRadius * jawOpen * 0.11;
      lowerLipMesh.scale.x = 1.0 - smoothedVisemes.OU * 0.22 + smoothedVisemes.EE * 0.12;
    }

    // Automatic eye blinking
    const blinkCycle = t % 3.6;
    const blinkAmt =
      blinkCycle > 3.42 ? Math.sin(((blinkCycle - 3.42) / 0.18) * Math.PI) : 0;
    const baseLid = currentExpr === 'sad' ? -0.58 : currentExpr === 'angry' ? -0.66 : currentExpr === 'surprised' ? -1.16 : -0.98;
    leftEyeParts.upperLid.rotation.x = THREE.MathUtils.lerp(baseLid, 0.14, blinkAmt);
    rightEyeParts.upperLid.rotation.x = THREE.MathUtils.lerp(baseLid, 0.14, blinkAmt);

    // Subtle eye gaze
    const gazeYaw = (state.lookAtYaw ?? 0) * 0.25 + Math.sin(t * 0.85) * 0.06;
    bones.leftEye.rotation.y = gazeYaw;
    bones.rightEye.rotation.y = gazeYaw;

    // Full-body action locomotion (walk, run, dance, sit, jump, work tools)
    const activeAction: ActionType = state.action ?? 'stand';
    const hasCustomMotion = Boolean(state.customPoseOverride);
    const ap = updateActionPose(actionSmoother, activeAction, t, smoothedEnergy, dt, {
      hideStool: isAnimal || state.hideStool,
      backgroundId: state.backgroundId,
      customPoseOverride: state.customPoseOverride,
    });
    const sm = updateNaturalSpeechMotion(speechMotion, {
      timeSec: t,
      dt,
      isSpeaking: state.isSpeaking,
      energy: smoothedEnergy,
      onsetStrength: state.onsetStrength ?? 0,
      reaction: rx,
      action: activeAction,
      intensity: state.talkingMotionIntensity,
      personality: isAnimal ? 'animal' : 'calm',
      hasCustomMotion,
      hasRightProp: Boolean(state.prop && state.prop !== 'none'),
      seedOffset: 13.5,
      isAnimal,
      variationIndex: state.actingCue?.variationIndex,
      isNeutral: state.actingCue?.isNeutral,
      isNamaste: state.actingCue?.isNamaste,
      isQuestion: state.actingCue?.isQuestion,
      isSentenceEnd: state.actingCue?.isSentenceEnd,
      isStressed: state.actingCue?.isStressed,
    });

    bones.leftEye.rotation.set(-sm.gazePitch * 0.7, gazeYaw + sm.gazeYaw * 0.7, 0);
    bones.rightEye.rotation.set(-sm.gazePitch * 0.7, gazeYaw + sm.gazeYaw * 0.7, 0);
    leftEyeParts.upperLid.rotation.x -= sm.eyeWiden * 0.65;
    rightEyeParts.upperLid.rotation.x -= sm.eyeWiden * 0.65;
    browL.position.y = headRadius * 0.40 + sm.browLift + sm.browAsym * 0.014;
    browR.position.y = headRadius * 0.40 + sm.browLift - sm.browAsym * 0.014;
    browL.rotation.z = sm.browAsym * 0.35;
    browR.rotation.z = sm.browAsym * 0.35;

    bones.hips.position.set(0, hipY + ap.bodyY + sm.bodyBounceY, ap.bodyZ);
    bones.hips.rotation.set(
      ap.bodyRotX + sm.bodyLeanX,
      ap.bodyRotY + sm.bodyTwistY,
      ap.bodyRotZ + sm.bodySwayZ
    );
    bones.leftUpperLeg.rotation.x = ap.leftHipX + sm.leftHipAddX;
    bones.rightUpperLeg.rotation.x = ap.rightHipX + sm.rightHipAddX;
    bones.leftUpperLeg.rotation.z = sm.leftHipAddZ;
    bones.rightUpperLeg.rotation.z = sm.rightHipAddZ;
    bones.leftLowerLeg.rotation.x = ap.leftKneeX + sm.leftKneeAddX;
    bones.rightLowerLeg.rotation.x = ap.rightKneeX + sm.rightKneeAddX;
    bones.leftFoot.rotation.x = sm.leftFootAddX;
    bones.rightFoot.rotation.x = sm.rightFootAddX;

    // Head talk bounce + natural speech nod/tilt/turn
    if (hasCustomMotion) {
      bones.head.rotation.set(ap.headAddX, ap.headAddY + (state.lookAtYaw ?? 0) * 0.4, ap.headAddZ);
    } else {
      bones.head.rotation.set(
        ap.headAddX + sm.headPitch,
        ap.headAddY + (state.lookAtYaw ?? 0) * 0.4 + sm.headYaw,
        ap.headAddZ + sm.headRoll
      );
    }

    // Hand gestures & talking animation layered with natural phrase follow-through
    const gestureToUse: GeneratorHandGesture =
      activeAction === 'wave'
        ? 'wave'
        : active
          ? currentGesture === 'rest'
            ? 'talking'
            : currentGesture
          : currentGesture;
    applyHandGestureToBones(bones, gestureToUse, t, smoothedEnergy);
    if (!hasCustomMotion && activeAction !== 'wave') {
      bones.leftUpperArm.rotation.x += sm.leftShoulderAddX * 0.65;
      bones.leftUpperArm.rotation.z += sm.leftShoulderAddZ * 0.65;
      bones.leftForeArm.rotation.x += sm.leftElbowAddX * 0.65;
      bones.rightUpperArm.rotation.x += sm.rightShoulderAddX * 0.65;
      bones.rightUpperArm.rotation.z += sm.rightShoulderAddZ * 0.65;
      bones.rightForeArm.rotation.x += sm.rightElbowAddX * 0.65;
    }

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
