export type EmotionCategory = 'sad' | 'funny' | 'angry' | 'love' | 'shocked';

export type ReactionType =
  | 'funny'
  | 'sad'
  | 'laughing'
  | 'crying'
  | 'angry'
  | 'love'
  | 'shocked'
  | 'scared'
  | 'party'
  | 'sleepy';

export type AnimalArchetype =
  | 'rooster'
  | 'hen'
  | 'goat'
  | 'parrot'
  | 'mouse'
  | 'cat'
  | 'cow'
  | 'dog'
  | 'monkey'
  | 'lion'
  | 'elephant'
  | 'frog';

export type HumanArchetype =
  | 'sad'
  | 'funny'
  | 'angry'
  | 'love'
  | 'shocked'
  | 'girl'
  | 'grandma'
  | 'grandpa';

export type CharacterArchetype = HumanArchetype | AnimalArchetype;

export type CharacterSpeciesGroup = 'human' | 'animal';

export type CharacterFilterId = 'all' | 'animal' | 'human' | EmotionCategory | CharacterArchetype;

export interface ReactionPreset {
  id: ReactionType;
  label: string;
  hindiLabel: string;
  baseEmotion: EmotionCategory;
  accentColor: string;
  shortDesc: string;
}

export type VisemeName = 'rest' | 'AA' | 'EE' | 'IH' | 'OH' | 'OU' | 'FV' | 'MBP';

export type VisemeWeights = Record<VisemeName, number>;

export type AspectRatio = '9:16' | '1:1' | '16:9';

export type ExportQuality = '720p' | '1080p';

export type RenderQualityMode = 'auto' | 'high' | 'low';

export type SubtitlePosition = 'bottom' | 'center' | 'top';

export type SubtitleLanguage = 'auto' | 'en' | 'hi';

export type MusicMood = 'none' | 'comedy' | 'sad' | 'romantic' | 'dramatic';

export type BackgroundStyleType =
  | 'solid'
  | 'gradient'
  | 'studio'
  | 'funny'
  | 'romantic'
  | 'sad'
  | 'transparent';

export interface CharacterConfig {
  id: string;
  name: string;
  emotion: EmotionCategory;
  defaultReaction?: ReactionType;
  archetype: CharacterArchetype;
  speciesGroup?: CharacterSpeciesGroup;
  emotionLabel: string;
  tagline: string;
  description: string;
  featured: boolean;
  planTier: 'free' | 'premium';
  accentColor: string;
  stageBackdrop: string;
  skinColor: string;
  outfitColor: string;
  outfitAccent: string;
  hairColor: string;
  eyeColor: string;
  cheekColor: string;
  searchKeywords?: string[];
  /** Optional external GLB URL if using custom GLTF avatar override */
  glbUrl?: string;
}

export interface BackgroundPreset {
  id: string;
  name: string;
  type: BackgroundStyleType;
  planTier: 'free' | 'premium';
  primaryColor: string;
  secondaryColor: string;
  accentColor?: string;
  previewCss: string;
}

export interface SubtitleSegment {
  id: string;
  startSec: number;
  endSec: number;
  text: string;
}

export interface SubtitleSettings {
  enabled: boolean;
  language: SubtitleLanguage;
  color: string;
  backgroundColor: string;
  fontSize: 'sm' | 'md' | 'lg';
  position: SubtitlePosition;
}

export interface PlanDefinition {
  id: 'free' | 'premium';
  name: string;
  priceMonthly: string;
  maxRecordingSec: number;
  dailyExportLimit: number;
  allow1080p: boolean;
  allowPremiumBackgrounds: boolean;
  allowCustomGlb: boolean;
  features: string[];
}

export interface ProjectRecord {
  id: string;
  ownerId: string;
  title: string;
  characterId: string;
  emotion: EmotionCategory;
  durationSec: number;
  aspectRatio: AspectRatio;
  backgroundId: string;
  transcript: string;
  format: 'mp4' | 'webm' | 'audio';
  exported: boolean;
  downloaded: boolean;
  createdAtMs: number;
  updatedAtMs: number;
  hasLocalAudio?: boolean;
  hasLocalVideo?: boolean;
}

export interface UserProfileData {
  uid: string;
  displayName: string;
  email: string;
  photoURL?: string;
  plan: 'free' | 'premium';
  exportCount: number;
  favoriteCharacterIds: string[];
  recentCharacterIds: string[];
}

export interface VisemeFrame {
  timeSec: number;
  energy: number;
  viseme: VisemeName;
  weights: VisemeWeights;
  isSpeech: boolean;
  onsetStrength: number;
}
