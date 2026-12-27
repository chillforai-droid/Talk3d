import type { CharacterSpec } from '../engine/characterGenerator/types';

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

export type TalkingMotionIntensity = 'auto' | 'off' | 'normal' | 'expressive';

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
  | 'frog'
  | 'snake'
  | 'donkey'
  | 'panda'
  | 'snake-hero'
  | 'monkey-hero'
  | 'fox'
  | 'funny-frog'
  | 'funny-goat'
  | 'funny-rooster'
  | 'funny-pig'
  | 'funny-donkey'
  | 'funny-duck'
  | 'funny-camel'
  | 'funny-squirrel'
  | 'funny-gorilla'
  | 'funny-cat';

export type HumanArchetype =
  | 'veer'
  | 'meera'
  | 'krishna'
  | 'shiva'
  | 'hanuman'
  | 'ganesha'
  | 'ram'
  | 'school-kid'
  | 'doctor'
  | 'boss'
  | 'aunty'
  | 'robot'
  | 'santa'
  | 'chaiwala'
  | 'bodybuilder'
  | 'autowala'
  | 'inspector'
  | 'swag-hero'
  | 'studio-host'
  | 'studio-indian'
  | 'studio-mythology'
  | 'studio-teacher'
  | 'studio-cop'
  | 'studio-comedy'
  | 'aarav'
  | 'siya'
  | 'bablu'
  | 'dadaji'
  | 'rudra'
  | 'sad'
  | 'funny'
  | 'angry'
  | 'love'
  | 'shocked'
  | 'girl'
  | 'grandma'
  | 'grandpa'
  | 'doom';

export type CharacterArchetype = HumanArchetype | AnimalArchetype;

export type CharacterSpeciesGroup = 'human' | 'animal';

export type CharacterFilterId =
  | 'all'
  | 'human'
  | 'animal'
  | 'hero'
  | 'favorites'
  | 'style-stars'
  | EmotionCategory
  | CharacterArchetype;

export interface ReactionPreset {
  id: ReactionType;
  label: string;
  hindiLabel: string;
  baseEmotion: EmotionCategory;
  accentColor: string;
  shortDesc: string;
}

export type ActionType =
  | 'stand'
  | 'sit'
  | 'standup'
  | 'walk'
  | 'run'
  | 'dance'
  | 'wave'
  | 'jump'
  | 'work-dig'
  | 'work-chop'
  | 'work-sweep'
  | 'work-cook'
  | 'work-swing'
  | 'lie-relax'
  | 'drive'
  | 'sip-drink'
  | 'use-phone'
  | 'type-laptop'
  | 'clap'
  | 'facepalm'
  | 'point-explain';

export type LightingMoodId = 'auto' | 'day' | 'sunset' | 'cozy' | 'neon' | 'studio';

export type CameraBehaviorMode = 'smooth-auto' | 'podcast-cut' | 'static';

export interface RecentExportItem {
  id: string;
  title: string;
  characterName: string;
  backgroundId: string;
  aspectRatio: AspectRatio;
  format: string;
  durationSec: number;
  sizeMb: number;
  createdAtMs: number;
}

export interface ActionPreset {
  id: ActionType;
  label: string;
  hindiLabel: string;
  shortDesc: string;
  requiresSubscription?: boolean;
}

export type CameraShotType = 'medium' | 'closeup' | 'fullbody' | 'dynamic';

export interface CameraShotPreset {
  id: CameraShotType;
  label: string;
  hindiLabel: string;
}

export type VoiceEffectType = 'original' | 'cartoon' | 'cute' | 'deep' | 'chipmunk';

export interface VoiceEffectPreset {
  id: VoiceEffectType;
  label: string;
  hindiLabel: string;
  playbackRate: number;
}

export interface CustomBackgroundConfig {
  url: string;
  name: string;
  image: HTMLImageElement;
  fit: 'cover' | 'contain';
  blurPx: number;
  dimOpacity: number;
}

export interface TimelineCue {
  id: string;
  timeSec: number;
  action: ActionType;
  reaction: ReactionType;
  cameraShot: CameraShotType;
}

export type PropType =
  | 'none'
  | 'sunglasses'
  | 'crown'
  | 'cap'
  | 'news-mic'
  | 'chai-cup'
  | 'spade-fawda'
  | 'sickle-hasia'
  | 'wood-axe'
  | 'hammer'
  | 'broom-jhadu'
  | 'cooking-ladle'
  | 'cricket-bat'
  | 'walking-stick'
  | 'doctor-kit'
  | 'wrench-pana'
  | 'smartphone'
  | 'coffee-mug'
  | 'mini-laptop'
  | 'bouquet'
  | 'mic-stand';

export interface PropPreset {
  id: PropType;
  label: string;
  hindiLabel: string;
  category?: 'wearable' | 'hand-tool';
  recommendedAction?: ActionType;
  requiresSubscription?: boolean;
}

export type MemeSfxType =
  | 'laugh'
  | 'vine-boom'
  | 'sad-violin'
  | 'drum-roll'
  | 'scratch'
  | 'airhorn';

export interface MemeSfxPreset {
  id: MemeSfxType;
  label: string;
  hindiLabel: string;
  durationSec: number;
}

export interface SfxEvent {
  id: string;
  timeSec: number;
  sfx: MemeSfxType;
}

export type OverlayMode = 'none' | 'breaking-news' | 'shayari-card' | 'sad-status';

export interface ViralOverlayConfig {
  mode: OverlayMode;
  headline: string;
  subline?: string;
}

export interface IntroCardConfig {
  enabled: boolean;
  title: string;
  subtitle?: string;
  durationSec: number;
}

export interface ScriptIdeaPreset {
  id: string;
  category: 'comedy' | 'bhakti' | 'podcast' | 'motivation' | 'school';
  title: string;
  text: string;
  suggestedAction?: ActionType;
  suggestedProp?: PropType;
  suggestedReaction?: ReactionType;
}

export type DuetSpeakerMode = 'auto-alternate' | 'left' | 'right' | 'both';

export interface DuetDialogueSpan {
  id: string;
  speaker: 'left' | 'right';
  startSec: number;
  endSec: number;
  text?: string;
}

export interface DuetDialogueTurn {
  id: string;
  speaker: 'left' | 'right';
  rawBlob: Blob;
  rawBuffer: AudioBuffer;
  voiceEffect: VoiceEffectType;
  durationSec: number;
  label: string;
  transcriptText?: string;
}

export interface DuetConfig {
  enabled: boolean;
  partnerCharacterId: string;
  partnerReaction: ReactionType;
  partnerAction: ActionType;
  partnerProp: PropType;
  speakerMode: DuetSpeakerMode;
  turnIntervalSec: number;
  /** Exact per-dialogue speaker timeline when separate dialogues are recorded for Model 1 & Model 2 */
  dialogueSpans?: DuetDialogueSpan[];
}

export type SubtitleStyle = 'classic' | 'karaoke' | 'bold-reel';

export interface ViralTemplatePreset {
  id: string;
  title: string;
  hindiTitle: string;
  tagline: string;
  suggestedScript: string;
  characterId?: string;
  reaction: ReactionType;
  action: ActionType;
  prop: PropType;
  cameraShot: CameraShotType;
  backgroundId: string;
  musicMood: MusicMood;
  voiceEffect?: VoiceEffectType;
  subtitleStyle: SubtitleStyle;
  overlay: ViralOverlayConfig;
  duet?: Partial<DuetConfig>;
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
  | 'transparent'
  | 'neon-stage'
  | 'podcast-lounge'
  | 'newsroom-live'
  | 'diwali-lights'
  | 'golden-beach'
  | 'sakura-garden'
  | 'royal-palace'
  | 'aurora-night'
  | 'street-urban'
  | 'pastel-creator'
  | 'village-chabutra'
  | 'village-farm'
  | 'home-interior'
  | 'village-charpai'
  | 'bedroom-palang'
  | 'tea-stall'
  | 'school-classroom'
  | 'temple-courtyard'
  | 'jungle-river'
  | 'market-street'
  | 'coffee-shop'
  | 'podcast-studio'
  | 'restaurant-dinner'
  | 'modern-office'
  | 'park-bench'
  | 'living-sofa'
  | 'train-seat'
  | 'desi-dhaba'
  | 'talk-show'
  | 'rooftop-evening';

export type SeatingMode =
  | 'both-sit'
  | 'both-stand'
  | 'left-sit-right-stand'
  | 'left-stand-right-sit';

export type ImageTo3DRigMode = 'photo-3d' | 'stylized-3d';

export interface NormalizedBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

export type CustomOutfitType =
  | 'tshirt'
  | 'hoodie'
  | 'shirt'
  | 'jacket'
  | 'dress'
  | 'suit'
  | 'sportswear'
  | 'kurta';

export type CustomOutfitPattern =
  | 'solid'
  | 'horizontal_stripes'
  | 'vertical_stripes'
  | 'plaid'
  | 'denim'
  | 'colorblock';

export type CustomHeadwearType =
  | 'none'
  | 'cap'
  | 'beanie'
  | 'hat'
  | 'helmet'
  | 'hood'
  | 'crown';

export type CustomFaceShape = 'oval' | 'round' | 'square' | 'heart' | 'long';

export type CustomBeardStyle = 'none' | 'stubble' | 'short_beard' | 'full_beard' | 'goatee';

export type CustomHairPreset =
  | 'short_side_part'
  | 'quiff'
  | 'buzz'
  | 'curly'
  | 'long_straight'
  | 'long_wavy'
  | 'bob'
  | 'bun'
  | 'ponytail'
  | 'bald';

export type CustomCharacterGender = 'female' | 'male';

export type CustomSubjectKind = 'human' | 'animal' | 'object';

export interface CustomRigTraits {
  subjectKind?: CustomSubjectKind;
  objectLabel?: string;
  gender?: CustomCharacterGender;
  hairStyle: 'short' | 'long' | 'bun' | 'spiky' | 'bald';
  hairPreset?: CustomHairPreset;
  faceShape?: CustomFaceShape;
  beardStyle?: CustomBeardStyle;
  jawSquareness?: number;
  browThickness?: number;
  noseWidth?: number;
  noseLength?: number;
  lipFullness?: number;
  eyeScale?: number;
  eyeTilt?: number;
  hasGlasses: boolean;
  hasMoustache: boolean;
  hasBeard: boolean;
  defaultReaction: ReactionType;
  animalArchetype?: AnimalArchetype;
  outfitType?: CustomOutfitType;
  outfitPattern?: CustomOutfitPattern;
  sleeveStyle?: 'short' | 'long' | 'sleeveless';
  headwear?: CustomHeadwearType;
  bodyBuild?: 'slim' | 'average' | 'athletic' | 'broad';
  detectedRealOutfitId?: RealOutfitId;
  useOriginalCutout?: boolean;
}

export interface CustomRigPalette {
  skinColor: string;
  hairColor: string;
  browColor?: string;
  beardColor?: string;
  outfitColor: string;
  outfitSecondaryColor?: string;
  outfitAccent: string;
  pantsColor: string;
  eyeColor: string;
  cheekColor: string;
  shoeColor: string;
  headwearColor?: string;
  lipColor?: string;
}

export interface CustomRigProportions {
  headScale: number;
  torsoWidth: number;
  torsoHeight: number;
  limbThickness: number;
}

export interface CustomRigModel {
  id: string;
  name: string;
  createdAtMs: number;
  mode: ImageTo3DRigMode;
  species: 'human' | 'animal';
  cutoutImageDataUrl: string;
  originalImageDataUrl: string;
  faceCropDataUrl?: string;
  thumbnailDataUrl?: string;
  bgRemovalEnabled: boolean;
  bgTolerance: number;
  subjectBox: NormalizedBox;
  headBox: NormalizedBox;
  mouthSplitY: number;
  eyeY: number;
  proportions: CustomRigProportions;
  palette: CustomRigPalette;
  traits: CustomRigTraits;
  analysisSource: 'ai-vision' | 'local-canvas';
  analysisSummary?: string;
  realOutfitId?: RealOutfitId;
}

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
  /** Optional preview thumbnail URL (e.g. sibling image next to remote GitHub GLB) */
  thumbnailUrl?: string;
  /** Origin of character entry */
  source?: 'builtin' | 'custom' | 'github';
  /** Relative repository path when loaded from external GitHub catalog */
  sourcePath?: string;
  /** Optional layered real 3D outfit preset */
  realOutfitId?: RealOutfitId;
  /** Optional custom Image-to-3D auto-rigged model spec */
  customRig?: CustomRigModel;
  /** Optional procedural Character Generator spec (real SkinnedMesh + 14 morphs + 5-finger hands) */
  generatedSpec?: CharacterSpec;
  /** Optional universal appearance customization applied across all built-in rigs */
  appearanceOverride?: CharacterAppearanceOverride;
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
  style?: SubtitleStyle;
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

export type FeedbackCategory =
  | 'video-quality'
  | 'lip-sync'
  | 'duet-mode'
  | 'new-model'
  | 'bug'
  | 'praise';

export type FeedbackSource = 'page' | 'post-export';

export interface FeedbackEntry {
  id: string;
  ownerId: string;
  rating: number;
  category: FeedbackCategory;
  authorName: string;
  message: string;
  quickTags: string[];
  source: FeedbackSource;
  projectTitle: string;
  characterName: string;
  createdAtMs: number;
}

export interface FeedbackSubmitPayload {
  rating: number;
  category: FeedbackCategory;
  authorName: string;
  message: string;
  quickTags: string[];
  source: FeedbackSource;
  projectTitle?: string;
  characterName?: string;
}

export interface ExportFeedbackContext {
  projectId: string;
  projectTitle: string;
  characterName: string;
  aspectRatio: AspectRatio;
  format: 'mp4' | 'webm' | 'audio';
  durationSec: number;
  isDuet: boolean;
}

export type CreditOperationType = 'video_generation' | 'image_to_3d';

export interface CreditTransactionItem {
  id: string;
  actorKey: string;
  uid?: string | null;
  guestId?: string | null;
  jobId?: string;
  orderId?: string;
  paymentId?: string;
  planId?: string;
  type:
    | 'initial_grant'
    | 'guest_grant'
    | 'daily_reset'
    | 'monthly_reset'
    | 'reserve'
    | 'commit'
    | 'refund'
    | 'subscription_credit'
    | 'subscription_renewal'
    | 'subscription_cycle_reset'
    | 'subscription_expired'
    | 'subscription_cancelled'
    | 'guest_migration';
  operation?: CreditOperationType;
  amount: number;
  spentCredits?: number;
  forfeitedUnusedCredits?: number;
  forfeitedPaidCredits?: number;
  balanceAfter: number;
  periodKey?: string;
  reason: string;
  createdAtMs: number;
}

export interface SubscriptionRecord {
  planId: 'monthly' | 'yearly';
  status: 'active' | 'expired' | 'cancelled';
  startedAtMs: number;
  expiresAtMs: number;
  currentCycleIndex?: number;
  currentCycleEndMs?: number;
  renewalCount?: number;
  renewalType: 'manual';
  lastPaymentId: string | null;
  lastOrderId: string | null;
}

export interface CreditWalletState {
  walletId: string;
  ownerType: 'user' | 'guest';
  uid: string | null;
  guestId: string | null;
  accountTier: 'guest' | 'free' | 'paid';
  planId: 'guest' | 'free' | 'monthly' | 'yearly';
  planName: string;
  availableCredits: number;
  reservedCredits: number;
  creditsUsedInPeriod: number;
  lifetimeUsedCredits: number;
  periodType: 'daily' | 'monthly' | 'subscription';
  periodKey: string;
  resetDescription: string;
  nextResetAtIso: string | null;
  costs: {
    videoGeneration: number;
    imageTo3d: number;
  };
  subscription: SubscriptionRecord | null;
}

export interface BillingPlanInfo {
  id: 'monthly' | 'yearly';
  name: string;
  amountPaise: number;
  amountInr: number;
  currency: 'INR';
  durationDays: number;
  creditsAllowance: number;
  creditsPerCycle?: number;
  creditResetDays?: number;
  billingCycle: 'monthly' | 'yearly';
  renewalType: 'manual';
}

export interface PublicPlansResponse {
  razorpayConfigured: boolean;
  razorpayMode: 'test' | 'live' | 'unconfigured';
  webhookConfigured?: boolean;
  keyId: string | null;
  currency: 'INR';
  storageMode?: 'upstash-redis' | 'unconfigured' | 'ephemeral-tmp' | 'local-file';
  storagePersistent?: boolean;
  storageError?: string | null;
  isServerless?: boolean;
  costs: {
    videoGeneration: number;
    imageTo3d: number;
  };
  freeDailyCredits: number;
  guestMonthlyCredits: number;
  plans: BillingPlanInfo[];
}

export interface PaymentOrderRecord {
  orderId: string;
  uid: string;
  email: string;
  planId: 'monthly' | 'yearly';
  amountPaise: number;
  currency: 'INR';
  receipt: string;
  status: 'created' | 'pending' | 'paid' | 'failed' | 'refunded';
  mode: string;
  razorpayPaymentId?: string;
  failureReason?: string;
  createdAtMs: number;
  updatedAtMs: number;
  paidAtMs?: number;
}

export interface CreateOrderResponse {
  orderId: string;
  amount: number;
  currency: 'INR';
  receipt: string;
  keyId: string;
  mode: 'test' | 'live' | 'unconfigured';
  plan: BillingPlanInfo;
}

export interface VerifyPaymentResponse {
  verified: boolean;
  alreadyProcessed: boolean;
  subscription: SubscriptionRecord;
  wallet: CreditWalletState;
}

export interface ReserveCreditsResult {
  idempotent: boolean;
  job: {
    jobId: string;
    operation: CreditOperationType;
    cost: number;
    status: 'reserved' | 'completed' | 'released';
  };
  wallet: CreditWalletState;
  guestToken?: string | null;
}

// #2 Custom Channel Branding & Watermark System
export type WatermarkCorner = 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right';

export interface ChannelBrandingConfig {
  removeWatermark: boolean;
  handleText: string;
  logoDataUrl: string | null;
  corner: WatermarkCorner;
  opacity: number;
}

// #3 Pro Video Effects (Color Filters, Particle VFX Overlays & Dynamic Camera FX)
export type VideoColorFilter =
  | 'none'
  | 'cinematic'
  | 'vibrant'
  | 'warm-podcast'
  | 'moody-dark'
  | 'vintage';

export type ParticleEffectType =
  | 'none'
  | 'sparkles'
  | 'hearts'
  | 'confetti'
  | 'snow'
  | 'gold-dust';

export interface CameraFxConfig {
  colorFilter: VideoColorFilter;
  particleEffect: ParticleEffectType;
  cameraShake: boolean;
  punchZoom: boolean;
}

// #4 1-Click HD Thumbnail / Poster Maker
export interface ThumbnailOverlayConfig {
  aspectRatio: AspectRatio;
  headline: string;
  badgeText: string;
  showCharacterName: boolean;
}

// #5 Live Wardrobe & Appearance Customizer
export type RealOutfitId =
  | 'default'
  | 'kurta-pajama'
  | 'saree-drape'
  | 'lehenga-choli'
  | 'sherwani'
  | 'denim-hoodie'
  | 'business-suit'
  | 'police-uniform'
  | 'doctor-coat'
  | 'sports-jersey'
  | 'farmer-dhoti';

export interface RealOutfitPreset {
  id: RealOutfitId;
  label: string;
  hindiLabel: string;
  shortDesc: string;
  primaryColor: string;
  secondaryColor: string;
  accentColor: string;
  pantsColor: string;
  recommendedGender?: CustomCharacterGender;
  requiresSubscription: boolean;
}

export interface CharacterAppearanceOverride {
  outfitColor?: string;
  outfitAccent?: string;
  bottomColor?: string;
  shoeColor?: string;
  hairColor?: string;
  skinColor?: string;
  eyeColor?: string;
  gender?: CustomCharacterGender;
  outfitType?: CustomOutfitType;
  realOutfitId?: RealOutfitId;
  hairPreset?: CustomHairPreset;
  hasGlasses?: boolean;
  glassesStyle?: 'none' | 'round' | 'square' | 'aviator' | 'sunglasses';
  glassesColor?: string;
  headwear?: 'none' | 'cap' | 'crown' | 'dupatta';
  showEarrings?: boolean;
  showNecklace?: boolean;
  showBindi?: boolean;
  showWatch?: boolean;
  chestSize?: number;
  waistSize?: number;
  hipSize?: number;
  shoulderSize?: number;
  heightScale?: number;
  headScale?: number;
}

// #6 Cloud Save & "My Scene Presets"
export interface ScenePresetRecord {
  id: string;
  ownerId: string;
  name: string;
  characterId: string;
  reaction: ReactionType;
  action: ActionType;
  prop: PropType;
  cameraShot: CameraShotType;
  backgroundId: string;
  musicMood: MusicMood;
  voiceEffect: VoiceEffectType;
  cameraFx: CameraFxConfig;
  viralOverlay: ViralOverlayConfig;
  appearanceOverride?: CharacterAppearanceOverride;
  partnerCharacterId?: string;
  duetEnabled?: boolean;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface TtsVoiceItem {
  id: string;
  name: string;
  language: string;
  languageCode: string;
  gender: string;
}

export interface TtsHealthResponse {
  ok: boolean;
  service: string;
  runtime: string;
  ttsProvider: string;
  premiumGate: boolean;
  maxTextChars: number;
  activeJobs: number;
  maxConcurrent: number;
}

export interface TtsSynthesizeRequest {
  text: string;
  voice: string;
  rate: number;
  pitch: number;
  volume: number;
}

// Story Mode — Vehicles, Home/Village Drag-and-Drop Objects & Multi-Scene Stories
export type StageObjectCategory = 'vehicle' | 'furniture' | 'home' | 'village';

export type StageObjectType =
  | 'bike'
  | 'scooter'
  | 'car'
  | 'tractor'
  | 'auto-rickshaw'
  | 'bicycle'
  | 'chair'
  | 'sofa'
  | 'table'
  | 'bed-palang'
  | 'charpai'
  | 'tv-set'
  | 'fridge'
  | 'chulha-stove'
  | 'cupboard'
  | 'lamp'
  | 'tree'
  | 'well-pot'
  | 'stool-box'
  | 'bucket';

export interface StageObjectPreset {
  id: StageObjectType;
  label: string;
  hindiLabel: string;
  category: StageObjectCategory;
  isVehicle: boolean;
  isSeatable: boolean;
  defaultScale: number;
  defaultColor: string;
  seatOffset: { x: number; y: number; z: number };
  seatScale?: number;
  seatAction: ActionType;
  recommendedRotY?: number;
}

export interface StageObjectPlacement {
  id: string;
  type: StageObjectType;
  x: number;
  z: number;
  rotationY: number;
  scale: number;
  color?: string;
  driving?: boolean;
}

export interface CharacterStagePlacement {
  x: number;
  y?: number;
  z: number;
  rotY: number;
  scale?: number;
  offsetX?: number;
  offsetY?: number;
  offsetZ?: number;
  mountedObjectId?: string | null;
  isDriving?: boolean;
}

export type StoryDialogueAudioSource = 'tts' | 'record' | 'upload';

export type StoryKeyframeTargetType = 'actor' | 'object' | 'camera';

export type StoryKeyframeEasing = 'linear' | 'easeInOut' | 'easeOut' | 'hold';

export interface StoryKeyframe {
  id: string;
  targetType: StoryKeyframeTargetType;
  /** 'lead' | 'partner' | extraActor.id | object.id | 'camera' */
  targetId: string;
  timeSec: number;
  easing: StoryKeyframeEasing;
  x?: number;
  y?: number;
  z?: number;
  rotY?: number;
  scale?: number;
  action?: ActionType;
  reaction?: ReactionType;
  cameraShot?: CameraShotType;
  driving?: boolean;
}

export interface StoryExtraActor {
  id: string;
  label?: string;
  characterId: string;
  realOutfitId?: RealOutfitId;
  prop: PropType;
  action: ActionType;
  reaction: ReactionType;
  placement: CharacterStagePlacement;
}

export interface StoryDialogueLine {
  id: string;
  speaker: 'left' | 'right';
  /** Optional extended speaker id ('lead' | 'partner' | extraActor.id) for 3-6 actor scenes */
  speakerId?: string;
  text: string;
  voiceId: string;
  audioSource: StoryDialogueAudioSource;
  audioLabel?: string;
  durationSec?: number;
  reaction: ReactionType;
  action: ActionType;
  voiceEffect: VoiceEffectType;
}

export interface StoryScene {
  id: string;
  title: string;
  backgroundId: string;
  customBgDataUrl?: string | null;
  customBgName?: string | null;
  cameraShot: CameraShotType;
  transition: 'cut' | 'fade';
  musicMood: MusicMood;
  leadCharacterId: string;
  leadRealOutfitId?: RealOutfitId;
  leadProp: PropType;
  leadAction: ActionType;
  leadReaction: ReactionType;
  leadPlacement: CharacterStagePlacement;
  partnerEnabled: boolean;
  partnerCharacterId: string;
  partnerRealOutfitId?: RealOutfitId;
  partnerProp: PropType;
  partnerAction: ActionType;
  partnerReaction: ReactionType;
  partnerPlacement: CharacterStagePlacement;
  /** Additional characters (3rd, 4th, 5th, 6th) in this scene for full cartoon casts */
  extraActors?: StoryExtraActor[];
  /** Per-actor, per-object, and camera keyframe animation timeline */
  keyframes?: StoryKeyframe[];
  /** Optional explicit duration in seconds (for silent walking/driving scenes or extended holds) */
  sceneDurationSec?: number;
  objects: StageObjectPlacement[];
  dialogues: StoryDialogueLine[];
}

export interface StoryProject {
  id: string;
  title: string;
  aspectRatio: AspectRatio;
  quality: ExportQuality;
  subtitlesEnabled: boolean;
  subtitleStyle: SubtitleStyle;
  updatedAtMs: number;
  scenes: StoryScene[];
}


