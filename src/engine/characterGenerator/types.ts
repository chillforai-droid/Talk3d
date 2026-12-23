import type { TalkingRigHandle } from '../characterRig';
import type * as THREE from 'three';

export type GeneratorKind = 'human' | 'animal';
export type GeneratorGender = 'male' | 'female';
export type GeneratorChassis = 'hero-studio' | 'classic-skinned';
export type GeneratorAnimalSpecies =
  | 'donkey'
  | 'monkey'
  | 'panda'
  | 'fox'
  | 'lion'
  | 'cat'
  | 'dog'
  | 'cow'
  | 'goat';

export type GeneratorBodyShape = 'slim' | 'average' | 'athletic' | 'stocky' | 'cute-chibi';
export type GeneratorFaceShape = 'oval' | 'round' | 'heart' | 'square';
export type GeneratorHairStyle =
  | 'short-styled'
  | 'long-flowing'
  | 'ponytail'
  | 'curly'
  | 'bun'
  | 'bob'
  | 'spiky';
export type GeneratorOutfitStyle =
  | 'hoodie'
  | 'kurta'
  | 'saree'
  | 'shirt'
  | 'tshirt'
  | 'croptop'
  | 'blouse'
  | 'jacket'
  | 'dress'
  | 'none';
export type GeneratorBottomStyle =
  | 'auto'
  | 'jeans'
  | 'pants'
  | 'shorts'
  | 'skirt'
  | 'lehenga'
  | 'saree-drape'
  | 'dhoti'
  | 'none';
export type GeneratorGlassesStyle = 'none' | 'round' | 'square' | 'aviator' | 'sunglasses';
export type GeneratorShoeStyle = 'sneakers' | 'boots' | 'heels' | 'sandals';
export type GeneratorHeadwear = 'none' | 'cap' | 'crown' | 'dupatta';
export type GeneratorAccessory =
  | 'none'
  | 'glasses'
  | 'earrings'
  | 'necklace'
  | 'watch'
  | 'crown'
  | 'cap';
export type GeneratorHandGesture =
  | 'rest'
  | 'wave'
  | 'point'
  | 'open-palm'
  | 'thumbs-up'
  | 'talking';
export type GeneratorExpression = 'neutral' | 'happy' | 'sad' | 'angry' | 'surprised';

export const REQUIRED_MORPH_TARGETS = [
  'viseme_aa',
  'viseme_E',
  'viseme_I',
  'viseme_O',
  'viseme_U',
  'viseme_FF',
  'viseme_PP',
  'viseme_TH',
  'jawOpen',
  'mouthOpen',
  'mouthClose',
  'mouthSmile',
  'mouthFunnel',
  'mouthPucker',
] as const;

export type RequiredMorphName = (typeof REQUIRED_MORPH_TARGETS)[number];

export interface CharacterSpec {
  id: string;
  name: string;
  kind: GeneratorKind;
  gender: GeneratorGender;
  /** 'hero-studio' builds on the new Veer (male) / Female Hero / Bobo Panda (animal) chassis */
  chassis?: GeneratorChassis;
  species: GeneratorAnimalSpecies;
  bodyShape: GeneratorBodyShape;
  faceShape: GeneratorFaceShape;
  skinTone: string;
  furColor: string;
  furSecondaryColor: string;
  hairStyle: GeneratorHairStyle;
  hairColor: string;
  eyeColor: string;
  outfitStyle: GeneratorOutfitStyle;
  outfitColor: string;
  outfitAccent: string;
  /** Independent lower-body garment (defaults to 'auto' to match legacy outfitStyle) */
  bottomStyle?: GeneratorBottomStyle;
  bottomColor?: string;
  shoeStyle?: GeneratorShoeStyle;
  shoeColor?: string;
  /** Independent eyewear style & frame color (stackable with other accessories) */
  glassesStyle?: GeneratorGlassesStyle;
  glassesColor?: string;
  /** Independent stackable fashion accessories */
  showEarrings?: boolean;
  showNecklace?: boolean;
  showBindi?: boolean;
  showWatch?: boolean;
  headwear?: GeneratorHeadwear;
  /** Live body & female fashion proportion sliders (1.0 = default) */
  chestSize?: number;
  waistSize?: number;
  hipSize?: number;
  shoulderSize?: number;
  heightScale?: number;
  accessory: GeneratorAccessory;
  expression: GeneratorExpression;
  handGesture: GeneratorHandGesture;
  referenceNotes?: string;
}

export type ValidationStatus = 'PASS' | 'FAIL' | 'NOT_TESTED';

export interface ValidationCheckItem {
  id: string;
  label: string;
  status: ValidationStatus;
  detail: string;
}

export interface CharacterValidationReport {
  characterId: string;
  characterName: string;
  timestamp: string;
  checks: ValidationCheckItem[];
  summary: {
    passed: number;
    failed: number;
    notTested: number;
  };
}

export interface GeneratorBoneMap {
  hips: THREE.Bone;
  spine: THREE.Bone;
  chest: THREE.Bone;
  neck: THREE.Bone;
  head: THREE.Bone;
  jaw: THREE.Bone;
  leftEye: THREE.Bone;
  rightEye: THREE.Bone;
  leftShoulder: THREE.Bone;
  leftUpperArm: THREE.Bone;
  leftForeArm: THREE.Bone;
  leftHand: THREE.Bone;
  rightShoulder: THREE.Bone;
  rightUpperArm: THREE.Bone;
  rightForeArm: THREE.Bone;
  rightHand: THREE.Bone;
  leftUpperLeg: THREE.Bone;
  leftLowerLeg: THREE.Bone;
  leftFoot: THREE.Bone;
  rightUpperLeg: THREE.Bone;
  rightLowerLeg: THREE.Bone;
  rightFoot: THREE.Bone;
  // Individual finger bones (5 per hand)
  leftThumb: THREE.Bone;
  leftIndex: THREE.Bone;
  leftMiddle: THREE.Bone;
  leftRing: THREE.Bone;
  leftPinky: THREE.Bone;
  rightThumb: THREE.Bone;
  rightIndex: THREE.Bone;
  rightMiddle: THREE.Bone;
  rightRing: THREE.Bone;
  rightPinky: THREE.Bone;
  // Optional species-specific bones
  earLeft?: THREE.Bone;
  earRight?: THREE.Bone;
  tail?: THREE.Bone;
  tailTip?: THREE.Bone;
}

export interface GeneratedRigHandle extends TalkingRigHandle {
  spec: CharacterSpec;
  skeleton: THREE.Skeleton;
  bones: GeneratorBoneMap;
  skinnedMeshes: THREE.SkinnedMesh[];
  morphMeshes: THREE.Mesh[];
  upperLidL: THREE.Object3D;
  upperLidR: THREE.Object3D;
  lowerLidL: THREE.Object3D;
  lowerLidR: THREE.Object3D;
  browL: THREE.Object3D;
  browR: THREE.Object3D;
  applyExpression: (expr: GeneratorExpression) => void;
  applyGesture: (gesture: GeneratorHandGesture, timeSec?: number, energy?: number) => void;
}

export const GENERATOR_ANIMAL_LIST: Array<{
  id: GeneratorAnimalSpecies;
  label: string;
  hindi: string;
  defaultFur: string;
  defaultSecondary: string;
  defaultEye: string;
}> = [
  { id: 'donkey', label: 'Donkey', hindi: 'गधा', defaultFur: '#8E99A6', defaultSecondary: '#E5E7EB', defaultEye: '#451A03' },
  { id: 'monkey', label: 'Monkey', hindi: 'बंदर', defaultFur: '#8B522B', defaultSecondary: '#F2C99E', defaultEye: '#3B1F0E' },
  { id: 'panda', label: 'Panda', hindi: 'पांडा', defaultFur: '#F8FAFC', defaultSecondary: '#18181B', defaultEye: '#1E293B' },
  { id: 'fox', label: 'Fox', hindi: 'लोमड़ी', defaultFur: '#EA580C', defaultSecondary: '#FFF7ED', defaultEye: '#D97706' },
  { id: 'lion', label: 'Lion', hindi: 'शेर', defaultFur: '#EAB354', defaultSecondary: '#9A3412', defaultEye: '#B45309' },
  { id: 'cat', label: 'Cat', hindi: 'बिल्ली', defaultFur: '#FB923C', defaultSecondary: '#FFF7ED', defaultEye: '#10B981' },
  { id: 'dog', label: 'Dog', hindi: 'कुत्ता', defaultFur: '#D99B52', defaultSecondary: '#FFF3E0', defaultEye: '#451A03' },
  { id: 'cow', label: 'Cow', hindi: 'गाय', defaultFur: '#F8FAFC', defaultSecondary: '#1E293B', defaultEye: '#451A03' },
  { id: 'goat', label: 'Goat', hindi: 'बकरी', defaultFur: '#F5EFE6', defaultSecondary: '#A68A6E', defaultEye: '#B45309' },
];

export function createDefaultCharacterSpec(kind: GeneratorKind = 'human'): CharacterSpec {
  if (kind === 'animal') {
    return {
      id: `gen-animal-${Date.now()}`,
      name: 'TALK3D Panda',
      kind: 'animal',
      gender: 'male',
      species: 'panda',
      bodyShape: 'cute-chibi',
      faceShape: 'round',
      skinTone: '#F1C29F',
      furColor: '#F8FAFC',
      furSecondaryColor: '#18181B',
      hairStyle: 'short-styled',
      hairColor: '#1E1B18',
      eyeColor: '#2B1B12',
      outfitStyle: 'none',
      outfitColor: '#2563EB',
      outfitAccent: '#F59E0B',
      bottomStyle: 'none',
      bottomColor: '#1E293B',
      shoeStyle: 'sneakers',
      shoeColor: '#18181B',
      glassesStyle: 'none',
      glassesColor: '#18181B',
      showEarrings: false,
      showNecklace: false,
      showBindi: false,
      showWatch: false,
      headwear: 'none',
      chestSize: 1.0,
      waistSize: 1.0,
      hipSize: 1.0,
      shoulderSize: 1.0,
      heightScale: 1.0,
      accessory: 'none',
      expression: 'happy',
      handGesture: 'wave',
    };
  }
  return {
    id: `gen-human-${Date.now()}`,
    name: 'TALK3D Hero',
    kind: 'human',
    gender: 'male',
    species: 'donkey',
    bodyShape: 'average',
    faceShape: 'oval',
    skinTone: '#E8B692',
    furColor: '#8E99A6',
    furSecondaryColor: '#E5E7EB',
    hairStyle: 'short-styled',
    hairColor: '#1F1614',
    eyeColor: '#4B2816',
    outfitStyle: 'hoodie',
    outfitColor: '#2563EB',
    outfitAccent: '#F8FAFC',
    bottomStyle: 'jeans',
    bottomColor: '#2B4266',
    shoeStyle: 'sneakers',
    shoeColor: '#18181B',
    glassesStyle: 'none',
    glassesColor: '#18181B',
    showEarrings: false,
    showNecklace: false,
    showBindi: false,
    showWatch: false,
    headwear: 'none',
    chestSize: 1.0,
    waistSize: 1.0,
    hipSize: 1.0,
    shoulderSize: 1.0,
    heightScale: 1.0,
    accessory: 'none',
    expression: 'happy',
    handGesture: 'talking',
  };
}
