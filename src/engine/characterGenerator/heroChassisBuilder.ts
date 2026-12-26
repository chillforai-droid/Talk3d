import type { CharacterAppearanceOverride, CharacterConfig, ReactionType } from '../../types/talk3d';
import type { TalkingRigHandle } from '../characterRig';
import { buildVeerHeroCharacter } from '../veerHeroRig';
import { buildMeeraHeroCharacter } from '../meeraHeroRig';
import { buildPandaHeroCharacter } from '../pandaHeroRig';
import type { CharacterSpec, GeneratorExpression } from './types';

function mapExpressionToReaction(expr: GeneratorExpression | undefined): ReactionType {
  switch (expr) {
    case 'sad':
      return 'sad';
    case 'angry':
      return 'angry';
    case 'surprised':
      return 'shocked';
    case 'happy':
      return 'laughing';
    default:
      return 'funny';
  }
}

function getBodyShapeAdjustments(shape: CharacterSpec['bodyShape']): {
  waist: number;
  shoulder: number;
  hip: number;
  head: number;
  height: number;
} {
  switch (shape) {
    case 'slim':
      return { waist: 0.9, shoulder: 0.94, hip: 0.92, head: 1.0, height: 1.04 };
    case 'athletic':
      return { waist: 0.96, shoulder: 1.12, hip: 1.0, head: 0.96, height: 1.05 };
    case 'stocky':
      return { waist: 1.16, shoulder: 1.14, hip: 1.12, head: 1.02, height: 0.96 };
    case 'cute-chibi':
      return { waist: 1.04, shoulder: 0.94, hip: 1.02, head: 1.2, height: 0.88 };
    default:
      return { waist: 1.0, shoulder: 1.0, hip: 1.0, head: 1.0, height: 1.0 };
  }
}

/**
 * Converts a CharacterSpec into a fully customized CharacterConfig targeting
 * TALK3D's new Hero 3D cartoon chassis:
 * - Male Human   -> Veer Hero Rig (sculpted Pixar face, zip denim jeans, bomber jacket, 5-finger hands)
 * - Female Human -> Meera Indian Female Hero Rig (kajal eyes, bindi, maang-tikka, gajra bun, zari lehenga-choli, dupatta)
 * - Animal       -> Bobo Panda Hero Rig (plush fur, hinged talking jaw, scarf with bell, backpack)
 */
export function buildHeroChassisConfig(
  spec: CharacterSpec,
  baseConfig?: Partial<CharacterConfig>
): CharacterConfig {
  const isAnimal = spec.kind === 'animal';
  const isFemale = spec.kind === 'human' && spec.gender === 'female';
  const shapeAdj = getBodyShapeAdjustments(spec.bodyShape);
  const reaction = mapExpressionToReaction(spec.expression);

  const skinColor = isAnimal ? spec.furColor : spec.skinTone;
  const hairColor = isAnimal ? spec.furSecondaryColor : spec.hairColor;
  const activeGlasses =
    spec.glassesStyle && spec.glassesStyle !== 'none'
      ? spec.glassesStyle
      : spec.accessory === 'glasses'
        ? 'round'
        : 'none';
  const activeHeadwear =
    spec.headwear && spec.headwear !== 'none'
      ? spec.headwear
      : spec.accessory === 'crown'
        ? 'crown'
        : spec.accessory === 'cap'
          ? 'cap'
          : 'none';

  const mergedOverride: CharacterAppearanceOverride = {
    ...(baseConfig?.appearanceOverride ?? {}),
    skinColor,
    hairColor,
    eyeColor: spec.eyeColor,
    outfitColor: spec.outfitColor,
    outfitAccent: spec.outfitAccent,
    ...(spec.bottomColor ? { bottomColor: spec.bottomColor } : {}),
    ...(spec.shoeColor ? { shoeColor: spec.shoeColor } : {}),
    glassesStyle: activeGlasses,
    hasGlasses: activeGlasses !== 'none',
    ...(spec.glassesColor ? { glassesColor: spec.glassesColor } : {}),
    headwear: activeHeadwear,
    showEarrings: Boolean(spec.showEarrings || spec.accessory === 'earrings'),
    showNecklace: Boolean(spec.showNecklace || spec.accessory === 'necklace'),
    showBindi: Boolean(spec.showBindi),
    showWatch: Boolean(spec.showWatch || spec.accessory === 'watch'),
    chestSize: spec.chestSize ?? 1.0,
    waistSize: Number(((spec.waistSize ?? 1.0) * shapeAdj.waist).toFixed(2)),
    hipSize: Number(((spec.hipSize ?? 1.0) * shapeAdj.hip).toFixed(2)),
    shoulderSize: Number(((spec.shoulderSize ?? 1.0) * shapeAdj.shoulder).toFixed(2)),
    heightScale: Number(((spec.heightScale ?? 1.0) * shapeAdj.height).toFixed(2)),
    headScale: Number(((baseConfig?.appearanceOverride?.headScale ?? 1.0) * shapeAdj.head).toFixed(2)),
  };

  return {
    id: spec.id,
    name: spec.name || (isAnimal ? 'Hero Panda' : isFemale ? 'Hero Girl' : 'Hero Boy'),
    emotion:
      reaction === 'sad'
        ? 'sad'
        : reaction === 'angry'
          ? 'angry'
          : reaction === 'shocked'
            ? 'shocked'
            : reaction === 'love'
              ? 'love'
              : 'funny',
    defaultReaction: reaction,
    archetype: isAnimal ? 'panda' : isFemale ? 'meera' : 'veer',
    speciesGroup: isAnimal ? 'animal' : 'human',
    emotionLabel: isAnimal
      ? 'Hero Animal · 3D'
      : isFemale
        ? 'Indian Hero · 3D'
        : 'Hero Male · 3D',
    tagline: baseConfig?.tagline ?? 'Custom character built on the new TALK3D Hero 3D cartoon chassis',
    description:
      baseConfig?.description ??
      spec.referenceNotes ??
      'Custom character sharing the signature TALK3D cartoon hero skeleton, lip-sync, and live outfit customization.',
    featured: false,
    planTier: 'free',
    accentColor: spec.outfitColor || '#7C3AED',
    stageBackdrop: isAnimal
      ? 'linear-gradient(155deg, #0F172A 0%, #334155 52%, #0EA5E9 100%)'
      : isFemale
        ? 'linear-gradient(155deg, #3B0764 0%, #9D174D 54%, #F43F5E 100%)'
        : 'linear-gradient(155deg, #0B1226 0%, #1D4ED8 54%, #7C3AED 100%)',
    skinColor,
    outfitColor: spec.outfitColor,
    outfitAccent: spec.outfitAccent,
    hairColor,
    eyeColor: spec.eyeColor,
    cheekColor: '#FB7185',
    source: 'custom',
    generatedSpec: spec,
    appearanceOverride: mergedOverride,
  };
}

/**
 * Single router that builds any new Hero-chassis CharacterSpec directly using
 * our flagship code-built cartoon rigs: Veer (male), Meera (female Indian), and Bobo Panda (animal).
 */
export function buildHeroChassisCharacter(
  spec: CharacterSpec,
  baseConfig?: Partial<CharacterConfig>,
  isSoftwareGl = false
): TalkingRigHandle {
  const cfg = buildHeroChassisConfig(spec, baseConfig);
  if (spec.kind === 'animal') {
    return buildPandaHeroCharacter(cfg, isSoftwareGl);
  }
  if (spec.gender === 'female') {
    return buildMeeraHeroCharacter(cfg, isSoftwareGl);
  }
  return buildVeerHeroCharacter(cfg, isSoftwareGl);
}
